import { describe, expect, it } from 'vitest'
import type { RpcCaller } from '../src/client/controller.ts'
import {
  callMcpRemote,
  failureText,
  normalizeMcpOverview,
  normalizeSearchOutcome,
  OpenWikiRetrievalClient,
  readinessDetails,
  readerPageId,
  type InterpretationSnapshot,
  type RetrievalHit,
} from '../src/client/retrieval.ts'

type HostEnvelope =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly code: string; readonly message: string }

type Handler = (request: Record<string, unknown>) => HostEnvelope | Promise<HostEnvelope>

interface RecordedCall {
  readonly channel: string
  readonly endpoint: string
  readonly payload: Record<string, unknown>
}

/** A fake connection rpc whose handlers answer the business payload of one Remote method. */
function makeRpc(handlers: Record<string, Handler>): { rpc: RpcCaller; calls: RecordedCall[] } {
  const calls: RecordedCall[] = []
  const rpc: RpcCaller = {
    async call(channel: string, endpoint: string, payload: unknown): Promise<unknown> {
      calls.push({ channel, endpoint, payload: payload as Record<string, unknown> })
      const method = endpoint.startsWith('openwikiMcp/') ? endpoint.slice('openwikiMcp/'.length) : endpoint
      const handler = handlers[method]
      if (handler === undefined) {
        return { ok: false, error: { code: 'not-found', message: endpoint } }
      }
      const args = (payload as Record<string, unknown>).args as Record<string, unknown>
      const value = await handler(args['request'] as Record<string, unknown>)
      return { ok: true, value }
    },
  }
  return { rpc, calls }
}

/** The request object that sits inside `{ args: { request } }` on the wire. */
function requestAt(call: RecordedCall): Record<string, unknown> {
  const args = call.payload['args'] as Record<string, unknown>
  return args['request'] as Record<string, unknown>
}

async function until(check: () => boolean, timeoutMs = 1500): Promise<void> {
  const started = Date.now()
  while (!check()) {
    if (Date.now() - started > timeoutMs) throw new Error('condition not met in time')
    await new Promise(resolve => { setTimeout(resolve, 2) })
  }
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

function snapshotEnvelope(
  id: string,
  state: InterpretationSnapshot['state'],
  text: string,
  failure?: { code: string; message: string },
): HostEnvelope {
  return {
    ok: true,
    value: { id, state, text, ...(failure === undefined ? {} : { failure }) },
  }
}

function resultsEnvelope(results: RetrievalHit[]): HostEnvelope {
  return { ok: true, value: { status: 'results', results } }
}

describe('callMcpRemote', () => {
  it('calls the MCP host namespace through the shared API channel and unwraps both envelopes', async () => {
    const { rpc, calls } = makeRpc({ overview: () => ({ ok: true, value: { answer: 1 } }) })
    const result = await callMcpRemote<{ answer: number }>(rpc, 'overview', { a: 1 })
    expect(result).toEqual({ ok: true, value: { answer: 1 } })
    expect(calls[0]).toMatchObject({ channel: '/api', endpoint: 'openwikiMcp/overview' })
    expect(calls[0]!.payload).toEqual({ args: { request: { a: 1 } } })
  })

  it('keeps the transport failure code and message when the host is not reachable', async () => {
    const { rpc } = makeRpc({})
    const result = await callMcpRemote(rpc, 'overview', {})
    expect(result).toEqual({
      ok: false,
      error: { code: 'not-found', message: 'openwikiMcp/overview' },
    })
  })

  it('reports a host business failure carried at the top level of the HostResult', async () => {
    const { rpc } = makeRpc({
      overview: () => ({ ok: false, code: 'not-configured', message: 'Set up the server first' }),
    })
    const result = await callMcpRemote(rpc, 'overview', {})
    expect(result).toEqual({
      ok: false,
      error: { code: 'not-configured', message: 'Set up the server first' },
    })
  })

  it('turns a thrown rpc call into a stable failure result', async () => {
    const { rpc } = makeRpc({
      overview: () => { throw new Error('connection dropped') },
    })
    const result = await callMcpRemote(rpc, 'overview', {})
    expect(result).toEqual({
      ok: false,
      error: { code: 'rpc-failure', message: 'connection dropped' },
    })
  })
})

describe('retrieval response normalization', () => {
  it('flattens the readiness fields out of the MCP overview', () => {
    const view = normalizeMcpOverview(READY_OVERVIEW)
    expect(view?.workspace).toMatchObject({
      workspaceId: 'ws-1',
      title: 'repo',
      registrationState: 'registered',
      registrationDetail: 'openwiki_search, openwiki_read',
      retrievalReady: true,
      retrievalAvailable: true,
      retrievalDetail: 'connected',
    })
  })

  it('treats an overview without a retrieval report as not ready', () => {
    const view = normalizeMcpOverview({
      workspace: { workspaceId: 'ws-1', path: 'E:\\repo', title: 'repo', registration: null },
    })
    expect(view?.workspace?.retrievalAvailable).toBe(false)
    expect(view?.workspace?.retrievalReady).toBe(false)
    expect(view?.workspace?.registrationState).toBeUndefined()
  })

  it('preserves a null workspace and its error so the guide can explain the problem', () => {
    const view = normalizeMcpOverview({ workspace: null, workspaceError: 'This session has no workspace' })
    expect(view?.workspace).toBeNull()
    expect(view?.workspaceError).toBe('This session has no workspace')
  })

  it('rejects malformed overviews and malformed search outcomes', () => {
    expect(normalizeMcpOverview(null)).toBeUndefined()
    expect(normalizeMcpOverview({})).toBeUndefined()
    expect(normalizeMcpOverview({ workspace: { workspaceId: 'ws-1' } })).toBeUndefined()
    expect(normalizeSearchOutcome({ status: 'results', results: [{ ref: 'x' }] })).toBeUndefined()
    expect(normalizeSearchOutcome({ status: 'workspace_required', workspaces: [{ id: 'a' }] })).toBeUndefined()
  })

  it('normalizes both result statuses and keeps the host order untouched', () => {
    expect(normalizeSearchOutcome(resultsEnvelope([HIT_TWO, HIT]).value)).toEqual({
      status: 'results',
      results: [HIT_TWO, HIT],
    })
    expect(normalizeSearchOutcome({
      status: 'workspace_required',
      wiki: { id: 'w', name: 'Wiki' },
      workspaces: [{ id: 'ws-a', name: 'Alpha', wikiCount: 2 }, { id: 'ws-b', name: 'Beta' }],
    })).toEqual({
      status: 'workspace_required',
      wiki: { id: 'w', name: 'Wiki' },
      workspaces: [{ id: 'ws-a', name: 'Alpha', wikiCount: 2 }, { id: 'ws-b', name: 'Beta' }],
    })
  })

  it('deduplicates readiness details and formats failures as code, message', () => {
    expect(readinessDetails({
      workspaceId: 'ws-1',
      path: 'E:\\repo',
      title: 'repo',
      registrationState: 'failed',
      registrationDetail: 'The server is not reachable',
      retrievalReady: false,
      retrievalAvailable: true,
      retrievalDetail: 'The server is not reachable',
    })).toEqual(['The server is not reachable'])
    expect(failureText({ code: 'llm-unavailable', message: 'no route' })).toBe('llm-unavailable: no route')
    expect(failureText({ code: 'llm-unavailable', message: '' })).toBe('llm-unavailable')
  })

  it('maps a search hit page onto the visualizer page id', () => {
    expect(readerPageId('openwiki/guide.md')).toBe('guide')
    expect(readerPageId('openwiki/nested/setup.md', 'E:\\repo\\openwiki')).toBe('nested/setup')
    expect(readerPageId('openwiki/guide.md', '/repo/docs/kb')).toBe('guide')
    expect(readerPageId('/openwiki/a.md')).toBe('a')
  })
})

describe('OpenWikiRetrievalClient readiness', () => {
  it('checks overview with the session id and becomes ready only when retrieval is ready', async () => {
    const { rpc, calls } = makeRpc({ overview: () => ({ ok: true, value: READY_OVERVIEW }) })
    const client = new OpenWikiRetrievalClient(rpc, { sessionId: 's-1' })
    const phases: string[] = []
    client.subscribe(() => { phases.push(client.getSnapshot().phase) })
    await client.refreshOverview()
    expect(client.getSnapshot().phase).toBe('ready')
    expect(client.getSnapshot().overview?.workspace?.workspaceId).toBe('ws-1')
    expect(phases[0]).toBe('checking')
    expect(phases.at(-1)).toBe('ready')
    expect(requestAt(calls[0]!)).toEqual({ sessionId: 's-1' })
  })

  it('stays not ready while the host reports a failed registration and lists both details', async () => {
    const { rpc } = makeRpc({ overview: () => ({ ok: true, value: NOT_READY_OVERVIEW }) })
    const client = new OpenWikiRetrievalClient(rpc)
    await client.refreshOverview()
    expect(client.getSnapshot().phase).toBe('not-ready')
    const workspace = client.getSnapshot().overview?.workspace
    expect(workspace?.retrievalReady).toBe(false)
    expect(readinessDetails(workspace!)).toEqual([
      'The server is not reachable',
      'MCP server is not connected',
    ])
  })

  it('reports the transport failure when the MCP plugin is absent', async () => {
    const { rpc } = makeRpc({})
    const client = new OpenWikiRetrievalClient(rpc)
    await client.refreshOverview()
    expect(client.getSnapshot().phase).toBe('error')
    expect(client.getSnapshot().message).toContain('not-found')
  })

  it('reports an overview with no bound workspace as an error with the host reason', async () => {
    const { rpc } = makeRpc({
      overview: () => ({ ok: true, value: { workspace: null, workspaceError: 'No workspace is bound' } }),
    })
    const client = new OpenWikiRetrievalClient(rpc)
    await client.refreshOverview()
    expect(client.getSnapshot().phase).toBe('error')
    expect(client.getSnapshot().message).toBe('No workspace is bound')
  })
})

describe('OpenWikiRetrievalClient search and interpretation', () => {
  it('searches, then interprets the ranked hits and polls until the answer is done', async () => {
    let polls = 0
    const { rpc, calls } = makeRpc({
      overview: () => ({ ok: true, value: READY_OVERVIEW }),
      search: () => resultsEnvelope([HIT, HIT_TWO]),
      interpretStart: () => snapshotEnvelope('i1', 'running', 'Answer '),
      interpretPoll: () => {
        polls += 1
        return polls === 1
          ? snapshotEnvelope('i1', 'running', 'Answer [1]')
          : snapshotEnvelope('i1', 'done', 'Answer [1] complete.')
      },
    })
    const client = new OpenWikiRetrievalClient(rpc, { sessionId: 's-1', pollIntervalMs: 1 })
    await client.refreshOverview()
    client.setQuery('  how to install  ')
    await client.submit()
    expect(client.getSnapshot().searching).toBe(false)
    expect(client.getSnapshot().submittedQuery).toBe('how to install')
    expect(client.getSnapshot().results.map(hit => hit.ref)).toEqual([HIT.ref, HIT_TWO.ref])
    expect(client.getSnapshot().answerState).toBe('running')
    await until(() => client.getSnapshot().answerState === 'done')
    expect(client.getSnapshot().answerText).toBe('Answer [1] complete.')
    expect(polls).toBe(2)

    const search = calls.find(call => call.endpoint === 'openwikiMcp/search')
    expect(requestAt(search!)).toEqual({ sessionId: 's-1', query: 'how to install' })
    const start = calls.find(call => call.endpoint === 'openwikiMcp/interpretStart')
    expect(requestAt(start!)).toEqual({
      sessionId: 's-1',
      query: 'how to install',
      evidence: [
        { page: HIT.page, anchor: HIT.anchor },
        { page: HIT_TWO.page, anchor: HIT_TWO.anchor },
      ],
    })
    expect(requestAt(calls.find(call => call.endpoint === 'openwikiMcp/interpretPoll')!)).toEqual({ id: 'i1' })
  })

  it('never calls the LLM for an empty query or an empty result list', async () => {
    const { rpc, calls } = makeRpc({
      search: () => resultsEnvelope([]),
    })
    const client = new OpenWikiRetrievalClient(rpc)
    client.setQuery('   ')
    await client.submit()
    expect(calls).toHaveLength(0)

    client.setQuery('nothing matches')
    await client.submit()
    expect(client.getSnapshot().submittedQuery).toBe('nothing matches')
    expect(client.getSnapshot().results).toEqual([])
    expect(client.getSnapshot().answerState).toBe('idle')
    expect(calls.filter(call => call.endpoint === 'openwikiMcp/interpretStart')).toHaveLength(0)
  })

  it('lets the user pick among linked workspaces and retries the same query there', async () => {
    let selected: unknown
    const { rpc, calls } = makeRpc({
      overview: () => ({ ok: true, value: READY_OVERVIEW }),
      search: (request) => {
        const workspace = request['workspace']
        if (workspace === undefined) {
          return {
            ok: true,
            value: {
              status: 'workspace_required',
              workspaces: [
                { id: 'ws-a', name: 'Alpha', wikiCount: 2 },
                { id: 'ws-b', name: 'Beta' },
              ],
            },
          }
        }
        selected = workspace
        return resultsEnvelope([])
      },
    })
    const client = new OpenWikiRetrievalClient(rpc, { sessionId: 's-1' })
    await client.refreshOverview()
    client.setQuery('billing flow')
    await client.submit()
    expect(client.getSnapshot().workspaceChoices.map(workspace => workspace.id)).toEqual(['ws-a', 'ws-b'])
    expect(client.getSnapshot().searching).toBe(false)
    expect(client.getSnapshot().answerState).toBe('idle')
    expect(calls.filter(call => call.endpoint === 'openwikiMcp/interpretStart')).toHaveLength(0)

    await client.chooseWorkspace('ws-b')
    expect(selected).toBe('ws-b')
    expect(client.getSnapshot().chosenWorkspace).toBe('ws-b')
    expect(client.getSnapshot().workspaceChoices).toEqual([])
    expect(client.getSnapshot().submittedQuery).toBe('billing flow')
    const searches = calls.filter(call => call.endpoint === 'openwikiMcp/search')
    expect(requestAt(searches[1]!)).toEqual({ sessionId: 's-1', query: 'billing flow', workspace: 'ws-b' })

    await client.submit()
    const last = calls.filter(call => call.endpoint === 'openwikiMcp/search').at(-1)!
    expect(requestAt(last)).toEqual({ sessionId: 's-1', query: 'billing flow', workspace: 'ws-b' })
  })

  it('reports a failed search without clearing the submitted query', async () => {
    const { rpc } = makeRpc({
      search: () => ({ ok: false, code: 'retrieval-failed', message: 'wiki unavailable' }),
    })
    const client = new OpenWikiRetrievalClient(rpc)
    client.setQuery('install')
    await client.submit()
    expect(client.getSnapshot().searching).toBe(false)
    expect(client.getSnapshot().searchError).toEqual({ code: 'retrieval-failed', message: 'wiki unavailable' })
    expect(client.getSnapshot().submittedQuery).toBe('install')
    expect(client.getSnapshot().results).toEqual([])
  })

  it('reads a hit section inline, collapses it again, and reports read failures', async () => {
    let fail = false
    const { rpc, calls } = makeRpc({
      read: () => fail
        ? { ok: false, code: 'read-failed', message: 'section missing' }
        : {
            ok: true,
            value: {
              page: HIT.page,
              sections: [{ section: HIT.anchor, content: 'Full section text' }],
            },
          },
    })
    const client = new OpenWikiRetrievalClient(rpc, { sessionId: 's-1' })
    await client.toggleHit(HIT)
    expect(requestAt(calls[0]!)).toEqual({
      sessionId: 's-1',
      page: HIT.page,
      sections: [HIT.anchor],
    })
    expect(client.getSnapshot().expandedRef).toBe(HIT.ref)
    expect(client.getSnapshot().readLoading).toBe(false)
    expect(client.getSnapshot().read?.sections[0]).toEqual({ section: 'install', content: 'Full section text' })

    await client.toggleHit(HIT)
    expect(client.getSnapshot().expandedRef).toBeUndefined()
    expect(client.getSnapshot().read).toBeUndefined()

    fail = true
    await client.toggleHit(HIT)
    expect(client.getSnapshot().expandedRef).toBe(HIT.ref)
    expect(client.getSnapshot().readError).toEqual({ code: 'read-failed', message: 'section missing' })
  })

  it('surfaces a failed interpretation snapshot and does not poll a finished one', async () => {
    const { rpc, calls } = makeRpc({
      search: () => resultsEnvelope([HIT]),
      interpretStart: () => snapshotEnvelope('i1', 'failed', '', { code: 'llm-unavailable', message: 'no route' }),
    })
    const client = new OpenWikiRetrievalClient(rpc, { pollIntervalMs: 1 })
    client.setQuery('install')
    await client.submit()
    expect(client.getSnapshot().answerState).toBe('failed')
    expect(client.getSnapshot().answerFailure).toEqual({ code: 'llm-unavailable', message: 'no route' })
    await new Promise(resolve => { setTimeout(resolve, 15) })
    expect(calls.filter(call => call.endpoint === 'openwikiMcp/interpretPoll')).toHaveLength(0)
  })

  it('turns a failed poll into a failed answer', async () => {
    const { rpc } = makeRpc({
      search: () => resultsEnvelope([HIT]),
      interpretStart: () => snapshotEnvelope('i1', 'running', 'partial'),
      interpretPoll: () => ({ ok: false, code: 'interpretation-lost', message: 'session expired' }),
    })
    const client = new OpenWikiRetrievalClient(rpc, { pollIntervalMs: 1 })
    client.setQuery('install')
    await client.submit()
    await until(() => client.getSnapshot().answerState === 'failed')
    expect(client.getSnapshot().answerFailure).toEqual({
      code: 'interpretation-lost',
      message: 'session expired',
    })
  })

  it('stops a running interpretation through interpretCancel and ignores the pending poll', async () => {
    let cancels = 0
    let polls = 0
    const { rpc } = makeRpc({
      search: () => resultsEnvelope([HIT]),
      interpretStart: () => snapshotEnvelope('i1', 'running', 'partial'),
      interpretCancel: (request) => {
        cancels += 1
        expect(request).toEqual({ id: 'i1' })
        return snapshotEnvelope('i1', 'cancelled', 'partial')
      },
      interpretPoll: () => {
        polls += 1
        return snapshotEnvelope('i1', 'done', 'must not arrive')
      },
    })
    const client = new OpenWikiRetrievalClient(rpc, { pollIntervalMs: 20 })
    client.setQuery('install')
    await client.submit()
    expect(client.getSnapshot().answerState).toBe('running')
    await client.stopAnswer()
    expect(cancels).toBe(1)
    expect(client.getSnapshot().answerState).toBe('cancelled')
    expect(client.getSnapshot().answerText).toBe('partial')
    await new Promise(resolve => { setTimeout(resolve, 50) })
    expect(polls).toBe(0)
    expect(client.getSnapshot().answerState).toBe('cancelled')
  })

  it('cancels the previous running answer when a new query is submitted', async () => {
    let starts = 0
    const cancelled: string[] = []
    const { rpc } = makeRpc({
      search: () => resultsEnvelope([HIT]),
      interpretStart: () => {
        starts += 1
        return snapshotEnvelope(`i${starts}`, 'running', `answer ${starts}`)
      },
      interpretCancel: (request) => {
        cancelled.push(String(request['id']))
        return snapshotEnvelope(String(request['id']), 'cancelled', '')
      },
      interpretPoll: request => snapshotEnvelope(String(request['id']), 'done', 'done'),
    })
    const client = new OpenWikiRetrievalClient(rpc, { pollIntervalMs: 30 })
    client.setQuery('first')
    await client.submit()
    expect(client.getSnapshot().answerId).toBe('i1')
    client.setQuery('second')
    await client.submit()
    expect(cancelled).toContain('i1')
    expect(client.getSnapshot().answerId).toBe('i2')
    expect(client.getSnapshot().answerState).toBe('running')
    client.dispose()
  })

  it('regenerates an answer for the current results without searching again', async () => {
    let starts = 0
    const { rpc, calls } = makeRpc({
      search: () => resultsEnvelope([HIT]),
      interpretStart: () => {
        starts += 1
        return snapshotEnvelope(`i${starts}`, 'done', `answer ${starts}`)
      },
    })
    const client = new OpenWikiRetrievalClient(rpc)
    client.setQuery('install')
    await client.submit()
    expect(client.getSnapshot().answerText).toBe('answer 1')
    await client.regenerate()
    expect(starts).toBe(2)
    expect(client.getSnapshot().answerText).toBe('answer 2')
    expect(calls.filter(call => call.endpoint === 'openwikiMcp/search')).toHaveLength(1)
  })

  it('cancels a running answer on dispose and ignores later state changes', async () => {
    let cancels = 0
    const { rpc } = makeRpc({
      search: () => resultsEnvelope([HIT]),
      interpretStart: () => snapshotEnvelope('i1', 'running', 'partial'),
      interpretCancel: () => {
        cancels += 1
        return snapshotEnvelope('i1', 'cancelled', 'partial')
      },
    })
    const client = new OpenWikiRetrievalClient(rpc, { pollIntervalMs: 100000 })
    client.setQuery('install')
    await client.submit()
    let notified = 0
    client.subscribe(() => { notified += 1 })
    client.dispose()
    await until(() => cancels === 1)
    expect(notified).toBe(0)
    expect(client.getSnapshot().answerState).toBe('running')
  })
})
