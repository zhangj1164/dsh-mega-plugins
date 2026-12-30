// @vitest-environment jsdom
import * as React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { RpcCaller } from '../src/client/controller.ts'
import { zh, type OpenWikiTranslate } from '../src/client/locales.ts'
import {
  OpenWikiRetrievalClient,
  type InterpretationSnapshot,
  type RetrievalHit,
} from '../src/client/retrieval.ts'
import { RetrievalPane } from '../src/client/RetrievalPane.tsx'

afterEach(() => { cleanup() })

const t: OpenWikiTranslate = (key, vars) => {
  let text: string = zh[key]
  if (vars !== undefined) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replace(new RegExp(`\\{${name}\\}`, 'gu'), String(value))
    }
  }
  return text
}

type HostEnvelope =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly code: string; readonly message: string }

interface RecordedCall {
  readonly endpoint: string
  readonly request: Record<string, unknown>
}

/** A tiny fake connection whose handlers answer one MCP Remote method each. */
function makeRpc(handlers: Record<string, (request: Record<string, unknown>) => HostEnvelope>) {
  const calls: RecordedCall[] = []
  const rpc: RpcCaller = {
    async call(_channel: string, endpoint: string, payload: unknown): Promise<unknown> {
      const args = (payload as Record<string, unknown>).args as Record<string, unknown>
      const request = args['request'] as Record<string, unknown>
      calls.push({ endpoint, request })
      const method = endpoint.startsWith('openwikiMcp/') ? endpoint.slice('openwikiMcp/'.length) : endpoint
      const handler = handlers[method]
      if (handler === undefined) {
        return { ok: false, error: { code: 'not-found', message: endpoint } }
      }
      return { ok: true, value: handler(request) }
    },
  }
  return { rpc, calls }
}

const READY_OVERVIEW = {
  workspace: {
    workspaceId: 'ws-1',
    path: 'E:\\repo',
    title: 'repo',
    registration: { state: 'registered', detail: 'openwiki_search, openwiki_read' },
    retrieval: { ready: true, detail: 'connected', tools: ['openwiki_search', 'openwiki_read'] },
  },
}

const NOT_READY_OVERVIEW = {
  workspace: {
    workspaceId: 'ws-1',
    path: 'E:\\repo',
    title: 'repo',
    registration: { state: 'failed', detail: 'The server is not reachable' },
    retrieval: { ready: false, detail: 'MCP server is not connected' },
  },
}

const HIT: RetrievalHit = {
  ref: 'openwiki/guide.md#install',
  page: 'openwiki/guide.md',
  anchor: 'install',
  title: 'Guide',
  section: 'Install',
  snippet: 'Run the installer.',
}

const HIT_TWO: RetrievalHit = {
  ref: 'openwiki/faq.md#billing',
  page: 'openwiki/faq.md',
  anchor: 'billing',
  title: 'FAQ',
  snippet: 'Billing questions.',
}

function host(value: unknown): HostEnvelope {
  return { ok: true, value }
}

function snapshot(state: InterpretationSnapshot['state'], text: string, failure?: {
  code: string
  message: string
}): HostEnvelope {
  return host({
    id: 'i1',
    state,
    text,
    ...(failure === undefined ? {} : { failure }),
  })
}

interface RenderOptions {
  readonly openMcpConfiguration?: () => boolean
  readonly pollIntervalMs?: number
}

function renderPane(
  handlers: Record<string, (request: Record<string, unknown>) => HostEnvelope>,
  options: RenderOptions = {},
) {
  const { rpc, calls } = makeRpc(handlers)
  const retrieval = new OpenWikiRetrievalClient(rpc, {
    sessionId: 's-1',
    pollIntervalMs: options.pollIntervalMs ?? 5,
  })
  const onOpenPage = vi.fn()
  render(
    <RetrievalPane
      retrieval={retrieval}
      t={t}
      onOpenPage={onOpenPage}
      {...(options.openMcpConfiguration === undefined ? {} : { openMcpConfiguration: options.openMcpConfiguration })}
    />,
  )
  return { retrieval, calls, onOpenPage }
}

describe('RetrievalPane guide', () => {
  it('explains a not-ready MCP server, shows its details, and opens the MCP configuration pane', async () => {
    const openMcpConfiguration = vi.fn(() => true)
    const { calls } = renderPane(
      { overview: () => host(NOT_READY_OVERVIEW) },
      { openMcpConfiguration },
    )
    expect(await screen.findByText(zh['retrieval.guide.title'])).toBeTruthy()
    expect(screen.getByText('The server is not reachable')).toBeTruthy()
    expect(screen.getByText('MCP server is not connected')).toBeTruthy()
    expect(screen.queryByRole('search')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: zh['retrieval.guide.open'] }))
    expect(openMcpConfiguration).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(zh['retrieval.guide.fallback'])).toBeNull()

    const before = calls.filter(call => call.endpoint === 'openwikiMcp/overview').length
    fireEvent.click(screen.getByRole('button', { name: zh['retrieval.retry'] }))
    await waitFor(() => {
      expect(calls.filter(call => call.endpoint === 'openwikiMcp/overview').length).toBeGreaterThan(before)
    })
  })

  it('falls back to a text hint when no MCP client service can reveal its configuration', async () => {
    renderPane({ overview: () => host(NOT_READY_OVERVIEW) })
    await screen.findByText(zh['retrieval.guide.title'])
    fireEvent.click(screen.getByRole('button', { name: zh['retrieval.guide.open'] }))
    expect(await screen.findByText(zh['retrieval.guide.fallback'])).toBeTruthy()
  })

  it('reports the missing optional dependency when the MCP host cannot be reached', async () => {
    renderPane({})
    expect(await screen.findByText(zh['retrieval.error.title'])).toBeTruthy()
    expect(screen.getByText(zh['retrieval.error.dependency'])).toBeTruthy()
    expect(screen.getByText(/not-found/)).toBeTruthy()
  })
})

describe('RetrievalPane ready state', () => {
  it('shows the bound workspace, searches, puts the AI answer above the results, and expands a citation inline', async () => {
    const { calls, onOpenPage } = renderPane({
      overview: () => host(READY_OVERVIEW),
      search: () => host({ status: 'results', results: [HIT, HIT_TWO] }),
      interpretStart: () => host({ id: 'i1', state: 'done', text: 'Install it [1]. See also [9].' }),
      read: () => host({
        page: HIT.page,
        sections: [{ section: HIT.anchor, content: 'Expanded section body' }],
      }),
    })
    const input = await screen.findByRole('searchbox', { name: zh['retrieval.search.label'] })
    expect(screen.getByText('工作区：repo')).toBeTruthy()
    expect(calls.find(call => call.endpoint === 'openwikiMcp/overview')?.request).toEqual({ sessionId: 's-1' })
    expect((screen.getByRole('button', { name: zh['retrieval.search.submit'] }) as HTMLButtonElement).disabled).toBe(true)

    fireEvent.change(input, { target: { value: 'how to install' } })
    fireEvent.click(screen.getByRole('button', { name: zh['retrieval.search.submit'] }))

    await screen.findByText('Guide')
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]!.textContent).toContain('Guide')
    expect(items[1]!.textContent).toContain('FAQ')

    const search = calls.find(call => call.endpoint === 'openwikiMcp/search')
    expect(search?.request).toEqual({ sessionId: 's-1', query: 'how to install' })
    const start = calls.find(call => call.endpoint === 'openwikiMcp/interpretStart')
    expect(start?.request).toEqual({
      sessionId: 's-1',
      query: 'how to install',
      evidence: [
        { page: HIT.page, anchor: HIT.anchor },
        { page: HIT_TWO.page, anchor: HIT_TWO.anchor },
      ],
    })

    const answer = screen.getByLabelText(zh['retrieval.answer.title'])
    expect(answer.textContent).toContain('Install it [1]. See also [9].')
    expect(answer.compareDocumentPosition(screen.getAllByRole('listitem')[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const citation = within(answer).getByRole('button', { name: 'Guide' })
    expect(citation.textContent).toBe('[1]')

    fireEvent.click(citation)
    expect(await screen.findByText('Expanded section body')).toBeTruthy()
    const read = calls.find(call => call.endpoint === 'openwikiMcp/read')
    expect(read?.request).toEqual({ sessionId: 's-1', page: HIT.page, sections: [HIT.anchor] })
    expect(screen.getAllByRole('listitem')[0]!.querySelector('.dsh-openwiki-hit')?.getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: zh['retrieval.read.openInReader'] }))
    expect(onOpenPage).toHaveBeenCalledWith(HIT.page)
  })

  it('surfaces the AI failure without hiding the ranked results', async () => {
    renderPane({
      overview: () => host(READY_OVERVIEW),
      search: () => host({ status: 'results', results: [HIT] }),
      interpretStart: () => snapshot('failed', '', { code: 'llm-unavailable', message: 'no route' }),
    })
    const input = await screen.findByRole('searchbox', { name: zh['retrieval.search.label'] })
    fireEvent.change(input, { target: { value: 'install' } })
    fireEvent.click(screen.getByRole('button', { name: zh['retrieval.search.submit'] }))
    expect(await screen.findByText('llm-unavailable: no route')).toBeTruthy()
    expect(screen.getByText('Guide')).toBeTruthy()
  })

  it('asks which linked workspace to search and retries the query after the choice', async () => {
    let searches = 0
    const { calls } = renderPane({
      overview: () => host(READY_OVERVIEW),
      search: () => {
        searches += 1
        return searches === 1
          ? host({
              status: 'workspace_required',
              workspaces: [{ id: 'ws-a', name: 'Alpha', wikiCount: 2 }, { id: 'ws-b', name: 'Beta' }],
            })
          : host({ status: 'results', results: [HIT] })
      },
      interpretStart: () => host({ id: 'i1', state: 'done', text: 'answer [1]' }),
    })
    const input = await screen.findByRole('searchbox', { name: zh['retrieval.search.label'] })
    fireEvent.change(input, { target: { value: 'billing' } })
    fireEvent.click(screen.getByRole('button', { name: zh['retrieval.search.submit'] }))

    expect(await screen.findByLabelText(zh['retrieval.workspaceRequired'])).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Alpha · 2 个知识库' })).toBeTruthy()
    expect(screen.queryByText('Guide')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Beta' }))
    expect(await screen.findByText('Guide')).toBeTruthy()
    const secondSearch = calls.filter(call => call.endpoint === 'openwikiMcp/search')[1]
    expect(secondSearch?.request).toEqual({ sessionId: 's-1', query: 'billing', workspace: 'ws-b' })
  })

  it('shows a no-result hint and renders no answer when the search has no matches', async () => {
    const { calls } = renderPane({
      overview: () => host(READY_OVERVIEW),
      search: () => host({ status: 'results', results: [] }),
    })
    const input = await screen.findByRole('searchbox', { name: zh['retrieval.search.label'] })
    fireEvent.change(input, { target: { value: 'nothing' } })
    fireEvent.click(screen.getByRole('button', { name: zh['retrieval.search.submit'] }))
    expect(await screen.findByText(zh['retrieval.noResults'])).toBeTruthy()
    expect(screen.queryByLabelText(zh['retrieval.answer.title'])).toBeNull()
    expect(calls.some(call => call.endpoint === 'openwikiMcp/interpretStart')).toBe(false)
  })
})
