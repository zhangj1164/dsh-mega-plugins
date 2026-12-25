// @vitest-environment jsdom
import * as React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoBoard } from '../src/client/MemoBoard.tsx'
import { MemoController } from '../src/client/controller.ts'
import { zh, type MemoKey } from '../src/client/locales.ts'
import { createFakeRpc, isoWeekId, issueReport, type FakeRpcOptions } from './fake-rpc.ts'
import { GUIDE_STEPS, GUIDE_VERSION, GUIDE_STORAGE_KEY, type StorageLike } from '../src/client/logic.ts'
import type {
  NewSessionBridge,
  NewSessionWorkspace,
  NewSessionWorkspaceSnapshot,
} from '../src/client/new-session.ts'
import { NewSessionDraftBlockedError } from '../src/client/new-session.ts'

afterEach(cleanup)

const REPO_URL = 'https://example.test/repo'

/** In-memory Storage. */
function fakeStorage(): StorageLike {
  const data: Record<string, string> = {}
  return { getItem: key => data[key] ?? null, setItem: (key, value) => { data[key] = value } }
}

/** Workspaces the fake shell offers to the new-session picker. */
const WORKSPACES: readonly NewSessionWorkspace[] = [
  { workspaceId: 'ws-alpha', title: 'Alpha', path: 'C:\\work\\alpha' },
  { workspaceId: 'ws-beta', title: 'Beta', path: 'C:\\work\\beta' },
]

/** A fake new-session bridge whose workspace list and create result a test drives. */
function fakeNewSession(options: {
  phase?: 'pending' | 'ready'
  workspaces?: readonly NewSessionWorkspace[]
  lastWorkspaceId?: string
  create?: NewSessionBridge['create']
} = {}) {
  let snapshot: NewSessionWorkspaceSnapshot = {
    phase: options.phase ?? 'ready',
    items: options.workspaces ?? [],
  }
  let last = options.lastWorkspaceId
  const listeners = new Set<() => void>()
  const create = options.create ?? vi.fn(async () => undefined)
  const rememberWorkspace = vi.fn((workspaceId: string) => { last = workspaceId })
  const bridge: NewSessionBridge = {
    workspaces: {
      getSnapshot: () => snapshot,
      subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener) } },
    },
    create,
    lastWorkspaceId: () => last,
    rememberWorkspace,
  }
  return { bridge, create, rememberWorkspace, listeners }
}

/** Build the board props for one render. */
function boardProps(controller: MemoController, newSession: NewSessionBridge = fakeNewSession().bridge) {
  return {
    controller,
    t: (key: MemoKey): string => zh[key],
    close: vi.fn(),
    openUrl: vi.fn(),
    copyText: vi.fn(async () => undefined),
    newSession,
  }
}

/** Storage for a browser that already read the current guide content. */
function seenGuideStorage(): StorageLike {
  const storage = fakeStorage()
  storage.setItem(GUIDE_STORAGE_KEY, String(GUIDE_VERSION))
  return storage
}

/**
 * Render the board and wait for its first load to settle.
 *
 * The element goes through `React.createElement`: calling the component
 * directly would run its hooks outside a render and throw "Invalid hook call".
 *
 * By default the browser has already read the current guide, so the guide
 * overlay does not cover the surface a test is about; a guide test passes its
 * own empty storage instead.
 */
async function renderBoard(
  options: FakeRpcOptions = {},
  storage: StorageLike = seenGuideStorage(),
  newSessionOptions: Parameters<typeof fakeNewSession>[0] = {},
) {
  const rpc = createFakeRpc(options)
  // The board sends issues to the repository the controller is configured with,
  // and the controller hands it to the github-issue service.
  const controller = new MemoController({ rpc: { call: rpc.call }, repoUrl: REPO_URL, storage })
  const newSession = fakeNewSession(newSessionOptions)
  const props = boardProps(controller, newSession.bridge)
  render(React.createElement(MemoBoard, props))
  await waitFor(() => { expect(controller.getSnapshot().status).toBe('ready') })
  return { rpc, controller, storage, openUrl: props.openUrl, close: props.close, copyText: props.copyText, newSession }
}

/** The rendered memo cards. Result panels are sections, so they cannot leak in. */
function cards(): HTMLElement[] {
  return screen.queryAllByRole('article')
}

/** The four dimension tabs, in display order. */
function dimensionTabs(): HTMLElement[] {
  return screen.getAllByRole('tab').filter(tab => ['周', '月', '季度', '年'].includes(tab.textContent ?? ''))
}

/** The history chips of the active dimension. */
function historyChips(pattern: RegExp): HTMLElement[] {
  return screen.getAllByRole('tab').filter(tab => pattern.test(tab.textContent ?? ''))
}

/**
 * Whether a button is disabled.
 *
 * Asserted through the DOM property rather than a jest-dom matcher so the
 * suite needs no extra dependency, and so a disabled attribute that React
 * never removed is caught.
 * @param element - the element to inspect.
 * @returns true when the element is a disabled button.
 */
function isDisabled(element: HTMLElement | null): boolean {
  return element instanceof HTMLButtonElement && element.disabled
}

/** The composer's creator button. */
function creatorButton(): HTMLElement {
  const button = document.querySelector('.dsh-memo-creator')
  if (!(button instanceof HTMLButtonElement)) throw new Error('creator button not rendered')
  return button
}

/** Seed one week holding the given memo texts. */
function seedWeek(contents: string[]): FakeRpcOptions {
  const week = isoWeekId(new Date())
  return {
    weeks: {
      [week]: {
        entries: contents.map((content, index) => ({ id: `entry-${String(index)}`, content, createdAt: 10 - index })),
      },
    },
  }
}

/** The ISO week id `days` days before now, so a test can place a memo in the past. */
function weekIdDaysAgo(days: number): string {
  return isoWeekId(new Date(Date.now() - days * 24 * 60 * 60 * 1000))
}

/** Seed several weeks at once, which is what gives the history more than one tag. */
function seedWeeks(weeks: Record<string, string[]>): FakeRpcOptions {
  return {
    weeks: Object.fromEntries(Object.entries(weeks).map(([weekId, contents]) => [weekId, {
      entries: contents.map((content, index) => ({ id: `${weekId}-${String(index)}`, content, createdAt: 10 - index })),
    }])),
  }
}

describe('MemoBoard header', () => {
  it('renders the section title', async () => {
    await renderBoard()
    expect(screen.getByRole('heading', { name: zh.panelTitle })).toBeTruthy()
  })

  it('keeps the five header actions in one row, each an icon with an accessible label', async () => {
    const { close } = await renderBoard()
    const labels = [zh.guideOpen, zh.addIssue, zh.analyzeLogs, zh.summarizeSessions, zh.close]
    const buttons = labels.map(name => screen.getByRole('button', { name }))

    // The requirement is positional: all five sit together in the header, each
    // carrying an icon and its label, and Close stays rightmost. DOM order is
    // what a reader perceives, so assert it.
    for (let index = 0; index < buttons.length - 1; index += 1) {
      expect(buttons[index]!.compareDocumentPosition(buttons[index + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    for (const [index, button] of buttons.entries()) {
      expect(button.querySelector('svg')).not.toBeNull()
      // The row is icon-only so five actions fit a 380px sidebar; the label is
      // still the accessible name and the tooltip, never a visible span.
      expect(button.textContent?.trim()).toBe('')
      expect(button.getAttribute('aria-label')).toBe(labels[index])
      expect(button.getAttribute('data-tip')).toBe(labels[index])
    }

    fireEvent.click(buttons.at(-1)!)
    expect(close).toHaveBeenCalledOnce()
  })

  it('offers log analysis from the header rather than from the tools row', async () => {
    const { rpc } = await renderBoard({ logAnalysis: { report: issueReport(), issueUrl: 'https://example.test/i' } })
    const header = screen.getByRole('heading', { name: zh.panelTitle }).closest('header')
    const analyzeLogs = screen.getByRole('button', { name: zh.analyzeLogs })

    expect(header?.contains(analyzeLogs)).toBe(true)
    fireEvent.click(analyzeLogs)
    await waitFor(() => { expect(rpc.calls.some(call => call.endpoint === 'memo/analyzeLogs')).toBe(true) })
  })

  it('toggles the issue editor from the header button', async () => {
    await renderBoard()
    expect(screen.queryByText(zh.issueEditorTitle)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: zh.addIssue }))
    expect(screen.getByText(zh.issueEditorTitle)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: zh.addIssue }))
    expect(screen.queryByText(zh.issueEditorTitle)).toBeNull()
  })
})

describe('MemoBoard four-dimension navigation', () => {
  it('offers all four dimensions and marks the active one', async () => {
    const { controller } = await renderBoard()
    const tabs = dimensionTabs()
    expect(tabs.map(tab => tab.textContent)).toEqual(['周', '月', '季度', '年'])
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true')
    expect(tabs[0]?.hasAttribute('data-active')).toBe(true)

    fireEvent.click(tabs[2]!)
    await waitFor(() => { expect(controller.getSnapshot().selection.period).toBe('quarter') })
    expect(controller.getSnapshot().selection.label).toMatch(/^\d{4}-Q[1-4]$/u)
  })

  it('switches the history chips with the dimension', async () => {
    const { controller } = await renderBoard(seedWeeks({ [weekIdDaysAgo(0)]: ['now'], [weekIdDaysAgo(7)]: ['then'] }))
    // Two weeks hold a memo, so the week dimension offers both.
    expect(historyChips(/^W\d{2}$/u)).toHaveLength(2)

    fireEvent.click(screen.getByRole('tab', { name: '月' }))
    await waitFor(() => { expect(controller.getSnapshot().selection.period).toBe('month') })
    // The chips are re-rendered for the new dimension's own label format.
    expect(historyChips(/^W\d{2}$/u)).toHaveLength(0)
    expect(historyChips(/^\d{4}-\d{2}$/u).length).toBeGreaterThanOrEqual(1)
  })

  it('marks the current period so history and now are distinguishable', async () => {
    const { controller } = await renderBoard()
    const currentLabel = controller.getSnapshot().selection.label
    const chip = screen.getAllByRole('tab').find(tab => tab.textContent === currentLabel.slice(5))
    expect(chip?.hasAttribute('data-current')).toBe(true)
    expect(chip?.getAttribute('aria-selected')).toBe('true')
  })

  it('lists only the cards of the selected history period', async () => {
    const { controller } = await renderBoard(seedWeeks({ [weekIdDaysAgo(0)]: ['this week work'], [weekIdDaysAgo(7)]: ['last week work'] }))
    expect(cards()).toHaveLength(1)
    expect(screen.getByText('this week work')).toBeTruthy()

    const chips = historyChips(/^W\d{2}$/u)
    fireEvent.click(chips[chips.length - 1]!)
    await waitFor(() => { expect(controller.getSnapshot().cards).toHaveLength(1) })
    expect(screen.getByText('last week work')).toBeTruthy()
    expect(screen.queryByText('this week work')).toBeNull()
  })

  it('shows only periods holding a memo, plus the current one', async () => {
    // One memo last week; the other ~398 weeks the host returns are empty and
    // must not become tags.
    const { controller } = await renderBoard(seedWeeks({ [weekIdDaysAgo(7)]: ['last week work'] }))

    expect(historyChips(/^W\d{2}$/u)).toHaveLength(2)
    expect(historyChips(/^W\d{2}$/u).some(chip => chip.hasAttribute('data-current'))).toBe(true)
    expect(controller.getSnapshot().visiblePeriods.length).toBeLessThan(controller.getSnapshot().periods.length)
  })

  it('fetches the host’s full timeline so older years stay reachable', async () => {
    const { rpc } = await renderBoard()
    const call = rpc.calls.find(entry => entry.endpoint === 'memo/listPeriods')
    expect(call?.request.limit).toBe(400)
  })

  it('switches the year and shows that year’s tags and cards', async () => {
    const thisYear = String(new Date().getFullYear())
    const { controller } = await renderBoard(seedWeeks({ [weekIdDaysAgo(0)]: ['now'], [weekIdDaysAgo(400)]: ['then'] }))

    const select = screen.getByRole('combobox', { name: zh.yearFilter })
    const options = Array.from(select.querySelectorAll('option')).map(option => option.value)
    // Years that hold a tag, newest first, with the current year always present.
    expect(options[0]).toBe(thisYear)
    const olderYear = options[options.length - 1]!
    expect(olderYear).not.toBe(thisYear)

    fireEvent.change(select, { target: { value: olderYear } })
    expect(controller.getSnapshot().year).toBe(olderYear)
    await waitFor(() => { expect(controller.getSnapshot().selection.label.slice(0, 4)).toBe(olderYear) })
    // The board moved to that year's period and its memo.
    expect(screen.getByText('then')).toBeTruthy()
    expect(screen.queryByText('now')).toBeNull()
  })

  it('keeps the current year reachable when nothing is stored', async () => {
    await renderBoard()
    const select = screen.getByRole('combobox', { name: zh.yearFilter })
    const options = Array.from(select.querySelectorAll('option')).map(option => option.value)
    expect(options).toEqual([String(new Date().getFullYear())])
  })

  it('keeps every card of a week that holds several', async () => {
    // One week may hold many cards; the board must not collapse them.
    await renderBoard(seedWeek(['memo one', 'memo two', 'memo three']))
    expect(cards()).toHaveLength(3)
  })
})

describe('MemoBoard cards', () => {
  it('lists cards with their content', async () => {
    await renderBoard(seedWeek(['first memo', 'second memo']))
    expect(cards()).toHaveLength(2)
    expect(screen.getByText('first memo')).toBeTruthy()
    expect(screen.getByText('second memo')).toBeTruthy()
  })

  it('shows the empty state when nothing is stored at all', async () => {
    await renderBoard()
    expect(screen.getByText(zh.noEntries)).toBeTruthy()
  })

  it('exposes view, edit, duplicate, and delete on every card', async () => {
    await renderBoard(seedWeek(['memo']))
    const card = cards()[0]!
    for (const label of [zh.viewCard, zh.editEntry, zh.duplicateEntry, zh.deleteEntry]) {
      expect(within(card).getAllByRole('button', { name: label }).length, label).toBeGreaterThan(0)
    }
  })

  it('opens a read-only detail dialog from the card action', async () => {
    const week = isoWeekId(new Date())
    await renderBoard(seedWeek(['detail me']))

    fireEvent.click(within(cards()[0]!).getAllByRole('button', { name: zh.viewCard })[0]!)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('detail me')).toBeTruthy()
    // The week label is shown so a card is always attributable to a period.
    expect(within(dialog).getByText(week.slice(5))).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: zh.close }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('closes the detail dialog when the backdrop is clicked', async () => {
    await renderBoard(seedWeek(['detail me']))
    fireEvent.click(within(cards()[0]!).getAllByRole('button', { name: zh.viewCard })[0]!)
    const dialog = screen.getByRole('dialog')
    fireEvent.click(dialog.parentElement!)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('closes the detail dialog on Escape', async () => {
    await renderBoard(seedWeek(['detail me']))
    fireEvent.click(within(cards()[0]!).getAllByRole('button', { name: zh.viewCard })[0]!)
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('cancels an edit on Escape without changing the card', async () => {
    const { controller } = await renderBoard(seedWeek(['before']))
    fireEvent.click(within(cards()[0]!).getByRole('button', { name: zh.editEntry }))
    fireEvent.change(screen.getByRole('textbox', { name: zh.editEntry }), { target: { value: 'discarded' } })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(controller.getSnapshot().cards[0]?.content).toBe('before')
  })

  it('cancels a delete confirmation on Escape', async () => {
    const { controller } = await renderBoard(seedWeek(['safe']))
    fireEvent.click(within(cards()[0]!).getByRole('button', { name: zh.deleteEntry }))
    expect(screen.getByRole('alertdialog')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(controller.getSnapshot().cards).toHaveLength(1)
  })

  it('edits a card through the dialog', async () => {
    const { controller } = await renderBoard(seedWeek(['before']))

    fireEvent.click(within(cards()[0]!).getByRole('button', { name: zh.editEntry }))
    fireEvent.change(screen.getByRole('textbox', { name: zh.editEntry }), { target: { value: 'after' } })
    fireEvent.click(screen.getByRole('button', { name: zh.confirm }))

    await waitFor(() => { expect(controller.getSnapshot().cards[0]?.content).toBe('after') })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('cancels an edit without changing the card', async () => {
    const { controller } = await renderBoard(seedWeek(['before']))

    fireEvent.click(within(cards()[0]!).getByRole('button', { name: zh.editEntry }))
    fireEvent.change(screen.getByRole('textbox', { name: zh.editEntry }), { target: { value: 'discarded' } })
    fireEvent.click(screen.getByRole('button', { name: zh.cancel }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(controller.getSnapshot().cards[0]?.content).toBe('before')
  })

  it('duplicates a card into the same period as a distinct card', async () => {
    const week = isoWeekId(new Date())
    const { controller } = await renderBoard(seedWeek(['original']))

    fireEvent.click(within(cards()[0]!).getByRole('button', { name: zh.duplicateEntry }))
    await waitFor(() => { expect(controller.getSnapshot().cards).toHaveLength(2) })

    const stored = controller.getSnapshot().cards
    expect(new Set(stored.map(card => card.id)).size).toBe(2)
    expect(stored.every(card => card.weekId === week)).toBe(true)
    expect(stored.some(card => card.content.includes(zh.copySuffix))).toBe(true)
  })

  it('asks for confirmation before deleting, and deletes on confirm', async () => {
    const { controller } = await renderBoard(seedWeek(['doomed']))

    fireEvent.click(within(cards()[0]!).getByRole('button', { name: zh.deleteEntry }))
    const confirmDialog = screen.getByRole('alertdialog')
    expect(within(confirmDialog).getByText(zh.confirmDeleteText)).toBeTruthy()

    fireEvent.click(within(confirmDialog).getByRole('button', { name: zh.deleteEntry }))
    await waitFor(() => { expect(controller.getSnapshot().cards).toHaveLength(0) })
  })

  it('cancels a delete', async () => {
    const { controller } = await renderBoard(seedWeek(['safe']))

    fireEvent.click(within(cards()[0]!).getByRole('button', { name: zh.deleteEntry }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: zh.cancel }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(controller.getSnapshot().cards).toHaveLength(1)
  })
})

describe('MemoBoard creating cards', () => {
  it('adds a card from the composer', async () => {
    const { controller } = await renderBoard()
    const input = screen.getByRole('textbox', { name: zh.addPlaceholder })
    expect(isDisabled(creatorButton())).toBe(true)

    fireEvent.change(input, { target: { value: 'brand new memo' } })
    expect(isDisabled(creatorButton())).toBe(false)
    fireEvent.click(creatorButton())

    await waitFor(() => { expect(controller.getSnapshot().cards).toHaveLength(1) })
    expect(controller.getSnapshot().cards[0]?.content).toBe('brand new memo')
  })

  it('refuses whitespace-only input', async () => {
    const { controller } = await renderBoard()
    fireEvent.change(screen.getByRole('textbox', { name: zh.addPlaceholder }), { target: { value: '   ' } })
    expect(isDisabled(creatorButton())).toBe(true)
    expect(controller.getSnapshot().cards).toHaveLength(0)
  })
})

describe('MemoBoard analysis and reporting', () => {
  it('analyzes with the default analysis type and shows the result', async () => {
    const { controller, rpc } = await renderBoard()
    fireEvent.click(screen.getByRole('button', { name: zh.analyze }))
    await waitFor(() => { expect(controller.getSnapshot().analysis).not.toBeNull() })
    expect(screen.getByText(zh.analysisResult)).toBeTruthy()
    expect(rpc.calls.find(call => call.endpoint === 'memo/analyze')?.request.analysisType).toBe(zh.organize)
  })

  it('switches the analysis type before analyzing', async () => {
    const { rpc } = await renderBoard()
    const typeGroup = screen.getByRole('group', { name: zh.analyze })
    fireEvent.click(within(typeGroup).getByRole('button', { name: zh.summarize }))
    fireEvent.click(screen.getByRole('button', { name: zh.analyze }))
    await waitFor(() => { expect(rpc.calls.some(call => call.endpoint === 'memo/analyze')).toBe(true) })
    expect(rpc.calls.find(call => call.endpoint === 'memo/analyze')?.request.analysisType).toBe(zh.summarize)
  })

  it('sends no model route with an analysis request', async () => {
    // Regression: the browser used to pin provider "custom", which no
    // deployment registers, turning every analysis into an opaque failure.
    const { rpc } = await renderBoard()
    fireEvent.click(screen.getByRole('button', { name: zh.analyze }))
    await waitFor(() => { expect(rpc.calls.some(call => call.endpoint === 'memo/analyze')).toBe(true) })
    const analyze = rpc.calls.find(call => call.endpoint === 'memo/analyze')
    expect(analyze?.request.provider).toBeUndefined()
    expect(analyze?.request.model).toBeUndefined()
  })

  it('exports a report for the selected period', async () => {
    const { controller } = await renderBoard()
    fireEvent.click(screen.getByRole('button', { name: zh.exportReport }))
    await waitFor(() => { expect(controller.getSnapshot().report).not.toBeNull() })
    expect(screen.getByText(zh.reportResult)).toBeTruthy()
  })

  it('offers a refresh action', async () => {
    const { rpc } = await renderBoard()
    rpc.clearCalls()
    fireEvent.click(screen.getByRole('button', { name: zh.refresh }))
    await waitFor(() => { expect(rpc.calls.some(call => call.endpoint === 'memo/listWeeks')).toBe(true) })
  })

  it('shows the analysis failure reason instead of a generic message', async () => {
    const rpc = createFakeRpc({ failOn: { analyze: { code: 'llm-failure', message: 'NO_ADAPTER: no adapter registered for provider "custom"' } } })
    const controller = new MemoController({ rpc: { call: rpc.call }, storage: fakeStorage() })
    render(React.createElement(MemoBoard, boardProps(controller)))
    await waitFor(() => { expect(controller.getSnapshot().status).toBe('ready') })

    fireEvent.click(screen.getByRole('button', { name: zh.analyze }))
    await waitFor(() => { expect(screen.getByRole('alert')).toBeTruthy() })
    expect(screen.getByRole('alert').textContent).toContain('NO_ADAPTER')
  })

  it('clears the error banner on request', async () => {
    const rpc = createFakeRpc({ failOn: { analyze: { code: 'llm-failure', message: 'boom' } } })
    const controller = new MemoController({ rpc: { call: rpc.call }, storage: fakeStorage() })
    render(React.createElement(MemoBoard, boardProps(controller)))
    await waitFor(() => { expect(controller.getSnapshot().status).toBe('ready') })

    fireEvent.click(screen.getByRole('button', { name: zh.analyze }))
    await waitFor(() => { expect(screen.getByRole('alert')).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: zh.dismiss }))
    await waitFor(() => { expect(screen.queryByRole('alert')).toBeNull() })
  })
})

describe('MemoBoard quarter archive', () => {
  /** Render one memo in the current week, then archive the current quarter. */
  async function archivedBoard() {
    const rendered = await renderBoard(seedWeek(['archived memo']))
    fireEvent.click(screen.getByRole('tab', { name: '季度' }))
    await waitFor(() => { expect(rendered.controller.getSnapshot().selection.period).toBe('quarter') })
    fireEvent.click(screen.getByRole('button', { name: zh.archiveQuarter }))
    await waitFor(() => { expect(rendered.controller.getSnapshot().archivedQuarters).toHaveLength(1) })
    return rendered
  }

  it('offers the archive action only where a quarter label is unambiguous', async () => {
    await renderBoard(seedWeek(['memo']))
    // On the week dimension there is no single quarter the label could name.
    expect(screen.queryByRole('button', { name: zh.archiveQuarter })).toBeNull()

    fireEvent.click(screen.getByRole('tab', { name: '季度' }))
    await waitFor(() => { expect(screen.getByRole('button', { name: zh.archiveQuarter })).toBeTruthy() })
  })

  it('marks the archived quarter’s cards read-only', async () => {
    await archivedBoard()
    const card = cards()[0]!

    expect(card.hasAttribute('data-archived')).toBe(true)
    expect(within(card).getByText(zh.archivedTag)).toBeTruthy()
    // Editing, duplicating and deleting would all change a closed quarter.
    expect(within(card).queryByRole('button', { name: zh.editEntry })).toBeNull()
    expect(within(card).queryByRole('button', { name: zh.duplicateEntry })).toBeNull()
    expect(within(card).queryByRole('button', { name: zh.deleteEntry })).toBeNull()
    // The edit slot became the way out of the archive; reading still works.
    const foot = card.querySelector('.dsh-memo-cardFoot') as HTMLElement
    // Only what cannot change the quarter: read it, create a Session from it,
    // or reopen it. Creating a Session never writes to the card.
    expect(foot.querySelectorAll('button')).toHaveLength(3)
    expect(within(foot).getByRole('button', { name: zh.unarchiveQuarter })).toBeTruthy()
    expect(within(foot).getByRole('button', { name: zh.viewCard })).toBeTruthy()
    expect(within(foot).getByRole('button', { name: zh.newSession })).toBeTruthy()
  })

  it('keeps the same cards read-only in every other dimension', async () => {
    // The acceptance criterion: archiving is a property of the quarter, not of
    // the dimension the user happened to archive from.
    const { controller } = await archivedBoard()
    for (const dimension of ['周', '月', '年']) {
      fireEvent.click(screen.getByRole('tab', { name: dimension }))
      await waitFor(() => { expect(controller.getSnapshot().cards).toHaveLength(1) })
      const card = cards()[0]!
      expect(card.hasAttribute('data-archived')).toBe(true)
      expect(within(card).queryByRole('button', { name: zh.editEntry })).toBeNull()
      expect(within(card).getByRole('button', { name: zh.unarchiveQuarter })).toBeTruthy()
    }
  })

  it('restores editing when the quarter is unarchived', async () => {
    const { controller } = await archivedBoard()
    fireEvent.click(within(cards()[0]!).getByRole('button', { name: zh.unarchiveQuarter }))
    await waitFor(() => { expect(controller.getSnapshot().archivedQuarters).toHaveLength(0) })

    const card = cards()[0]!
    expect(card.hasAttribute('data-archived')).toBe(false)
    expect(within(card).queryByText(zh.archivedTag)).toBeNull()
    expect(within(card).getByRole('button', { name: zh.editEntry })).toBeTruthy()
    expect(within(card).getByRole('button', { name: zh.deleteEntry })).toBeTruthy()
  })

  it('withholds editing from the detail dialog of an archived card', async () => {
    // The card's own edit button is gone, so the dialog must not put editing
    // back one click away.
    await archivedBoard()
    fireEvent.click(within(cards()[0]!).getAllByRole('button', { name: zh.viewCard })[0]!)
    const dialog = await screen.findByRole('dialog')

    expect(within(dialog).queryByRole('button', { name: zh.editEntry })).toBeNull()
    expect(within(dialog).getByRole('button', { name: zh.unarchiveQuarter })).toBeTruthy()
    expect(within(dialog).getByText(zh.archivedTag)).toBeTruthy()
    // Reading the memo is still the dialog's job.
    expect(within(dialog).getByText('archived memo')).toBeTruthy()
  })

  it('unarchives from the detail dialog, which puts editing back', async () => {
    const { controller } = await archivedBoard()
    fireEvent.click(within(cards()[0]!).getAllByRole('button', { name: zh.viewCard })[0]!)
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: zh.unarchiveQuarter }))

    await waitFor(() => { expect(controller.getSnapshot().archivedQuarters).toHaveLength(0) })
    expect(within(cards()[0]!).getByRole('button', { name: zh.editEntry })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('disables the composer and offers the way out when the target is archived', async () => {
    await archivedBoard()
    const composer = document.querySelector('.dsh-memo-composer') as HTMLElement
    const input = within(composer).getByRole('textbox') as HTMLTextAreaElement

    expect(input.disabled).toBe(true)
    expect(input.placeholder).toBe(zh.archivedComposerHint)
    expect(isDisabled(creatorButton())).toBe(true)
    // The block explains itself and carries its own way out.
    expect(within(composer).getByText(zh.archivedComposerHint)).toBeTruthy()
    fireEvent.click(within(composer).getByRole('button', { name: zh.unarchiveQuarter }))

    await waitFor(() => { expect(input.disabled).toBe(false) })
    expect(input.placeholder).toBe(zh.addPlaceholder)
  })

  it('leaves a card outside the archived quarter editable', async () => {
    // 200 days back is always a different quarter, so the archive must not
    // reach it — including when that quarter sits in another year.
    const olderWeek = weekIdDaysAgo(200)
    const { controller } = await renderBoard(seedWeeks({ [weekIdDaysAgo(0)]: ['now'], [olderWeek]: ['earlier'] }))
    fireEvent.click(screen.getByRole('tab', { name: '季度' }))
    await waitFor(() => { expect(controller.getSnapshot().selection.period).toBe('quarter') })
    fireEvent.click(screen.getByRole('button', { name: zh.archiveQuarter }))
    await waitFor(() => { expect(controller.getSnapshot().archivedQuarters).toHaveLength(1) })
    expect(controller.getSnapshot().archivedWeekIds.has(olderWeek)).toBe(false)

    fireEvent.click(screen.getByRole('tab', { name: '周' }))
    await waitFor(() => { expect(controller.getSnapshot().selection.period).toBe('week') })
    const olderYear = olderWeek.slice(0, 4)
    if (controller.getSnapshot().year !== olderYear) {
      fireEvent.change(screen.getByRole('combobox', { name: zh.yearFilter }), { target: { value: olderYear } })
      await waitFor(() => { expect(controller.getSnapshot().year).toBe(olderYear) })
    }
    fireEvent.click(screen.getByRole('tab', { name: `W${olderWeek.slice(6)}` }))
    await waitFor(() => { expect(controller.getSnapshot().selection.label).toBe(olderWeek) })

    expect(screen.getByText('earlier')).toBeTruthy()
    const card = cards()[0]!
    expect(card.hasAttribute('data-archived')).toBe(false)
    expect(within(card).getByRole('button', { name: zh.editEntry })).toBeTruthy()
    expect(within(card).queryByRole('button', { name: zh.unarchiveQuarter })).toBeNull()
  })
})

describe('MemoBoard result cards', () => {
  /** Run the default analysis and return the card it rendered into. */
  async function analysisCard() {
    const rendered = await renderBoard()
    fireEvent.click(screen.getByRole('button', { name: zh.analyze }))
    await waitFor(() => { expect(screen.getByText(zh.analysisResult)).toBeTruthy() })
    const card = screen.getByText(zh.analysisResult).closest('section')
    expect(card).not.toBeNull()
    return { ...rendered, card: card! }
  }

  it('collapses and expands a result card from its own header icon', async () => {
    const { card } = await analysisCard()
    const toggle = within(card).getByRole('button', { name: zh.collapse })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(card.querySelector('.dsh-memo-pre')).not.toBeNull()

    fireEvent.click(toggle)
    expect(card.querySelector('.dsh-memo-pre')).toBeNull()
    // The same affordance now offers to bring the body back.
    const expand = within(card).getByRole('button', { name: zh.expand })
    expect(expand.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(expand)
    expect(card.querySelector('.dsh-memo-pre')).not.toBeNull()
  })

  it('removes a result card from its own close icon', async () => {
    const { card, controller } = await analysisCard()
    fireEvent.click(within(card).getByRole('button', { name: zh.closeResult }))
    await waitFor(() => { expect(controller.getSnapshot().analysis).toBeNull() })
    expect(screen.queryByText(zh.analysisResult)).toBeNull()
  })

  it('removes the report and the log analysis the same way', async () => {
    const { controller } = await renderBoard({
      logAnalysis: { report: issueReport({ title: 'crash', body: 'details', labels: [] }), issueUrl: 'https://example.test/i' },
    })

    fireEvent.click(screen.getByRole('button', { name: zh.exportReport }))
    await waitFor(() => { expect(screen.getByText(zh.reportResult)).toBeTruthy() })
    const reportCard = screen.getByText(zh.reportResult).closest('section')!
    fireEvent.click(within(reportCard).getByRole('button', { name: zh.closeResult }))
    await waitFor(() => { expect(controller.getSnapshot().report).toBeNull() })

    fireEvent.click(screen.getByRole('button', { name: zh.analyzeLogs }))
    await waitFor(() => { expect(screen.getByText(zh.logAnalysisTitle)).toBeTruthy() })
    // The card's own action survives the new header controls.
    expect(screen.getByRole('button', { name: zh.openPrefilledIssue })).toBeTruthy()
    const logCard = screen.getByText(zh.logAnalysisTitle).closest('section')!
    fireEvent.click(within(logCard).getByRole('button', { name: zh.closeResult }))
    await waitFor(() => { expect(controller.getSnapshot().logAnalysis).toBeNull() })
  })

  it('collapses each card independently', async () => {
    await renderBoard()
    fireEvent.click(screen.getByRole('button', { name: zh.analyze }))
    await waitFor(() => { expect(screen.getByText(zh.analysisResult)).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: zh.exportReport }))
    await waitFor(() => { expect(screen.getByText(zh.reportResult)).toBeTruthy() })

    const analysisSection = screen.getByText(zh.analysisResult).closest('section')!
    const reportSection = screen.getByText(zh.reportResult).closest('section')!

    fireEvent.click(within(analysisSection).getByRole('button', { name: zh.collapse }))
    expect(analysisSection.querySelector('.dsh-memo-pre')).toBeNull()
    // Collapsing one card must not touch the other.
    expect(reportSection.querySelector('.dsh-memo-pre')).not.toBeNull()
  })
})

describe('MemoBoard issue editor', () => {
  it('optimizes a description and opens the prefilled issue on the configured repository', async () => {
    const { rpc, controller, openUrl } = await renderBoard({ issueReport: issueReport({ title: 'crash', body: 'details', labels: ['bug'] }) })
    fireEvent.click(screen.getByRole('button', { name: zh.addIssue }))

    fireEvent.change(screen.getByRole('textbox', { name: zh.issuePlaceholder }), { target: { value: 'it crashes' } })
    fireEvent.click(screen.getByRole('button', { name: zh.optimizeIssue }))

    await waitFor(() => { expect(controller.getSnapshot().issueReport?.title).toBe('crash') })

    const open = screen.getByText(zh.openGithub).closest('button')
    expect(isDisabled(open)).toBe(false)
    fireEvent.click(open!)

    await waitFor(() => { expect(openUrl).toHaveBeenCalledOnce() })
    const url = String(openUrl.mock.calls[0]?.[0])
    // The URL comes from the github-issue service, which owns the length limit,
    // so the board must forward its configured repository rather than compose
    // the URL itself.
    const prefillCall = rpc.calls.find(call => call.endpoint === 'githubIssue/prefilledIssueUrl')
    expect(prefillCall?.request.repoUrl).toBe(REPO_URL)
    expect(url.startsWith(`${REPO_URL}/issues/new?`)).toBe(true)
    expect(url).toContain('title=crash')
    expect(url).toContain('labels=bug')
  })

  it('copies the untruncated report body for a body the URL had to shorten', async () => {
    const report = issueReport({ title: 'crash', body: 'x'.repeat(50), labels: ['bug'] })
    const { copyText } = await renderBoard({ issueReport: report })
    fireEvent.click(screen.getByRole('button', { name: zh.addIssue }))
    fireEvent.change(screen.getByRole('textbox', { name: zh.issuePlaceholder }), { target: { value: 'it crashes' } })
    fireEvent.click(screen.getByRole('button', { name: zh.optimizeIssue }))
    await waitFor(() => { expect(screen.getByText(zh.copyIssueBody)).toBeTruthy() })

    fireEvent.click(screen.getByRole('button', { name: zh.copyIssueBody }))
    await waitFor(() => { expect(copyText).toHaveBeenCalledOnce() })
    // The full body, not the URL-shortened one, so a reader can still paste it.
    expect(copyText).toHaveBeenCalledWith(`crash\n\n${'x'.repeat(50)}`)
    await waitFor(() => { expect(screen.getByText(zh.copied)).toBeTruthy() })
  })

  it('refuses to optimize an empty description', async () => {
    const { rpc } = await renderBoard({ issueReport: issueReport() })
    fireEvent.click(screen.getByRole('button', { name: zh.addIssue }))
    expect(isDisabled(screen.getByText(zh.optimizeIssue).closest('button'))).toBe(true)
    expect(rpc.calls.some(call => call.endpoint === 'githubIssue/optimizeIssue')).toBe(false)
  })

  it('clears the issue editor', async () => {
    await renderBoard({ issueReport: issueReport() })
    fireEvent.click(screen.getByRole('button', { name: zh.addIssue }))
    fireEvent.change(screen.getByRole('textbox', { name: zh.issuePlaceholder }), { target: { value: 'draft' } })
    fireEvent.click(screen.getByRole('button', { name: zh.clearIssue }))
    expect(screen.queryByText(zh.issueEditorTitle)).toBeNull()
  })

  it('reports a telemetry log analysis with its prefill URL', async () => {
    const { openUrl } = await renderBoard({
      logAnalysis: { report: issueReport({ title: 'telemetry', body: 'failures' }), issueUrl: 'https://github.test/prefill' },
    })
    fireEvent.click(screen.getByRole('button', { name: zh.analyzeLogs }))
    await waitFor(() => { expect(screen.getByText(zh.logAnalysisTitle)).toBeTruthy() })

    fireEvent.click(screen.getByRole('button', { name: zh.openPrefilledIssue }))
    expect(openUrl).toHaveBeenCalledWith('https://github.test/prefill')
  })

  it('offers the untruncated log-analysis body on the card the note points to', async () => {
    // The prefill URL shortens the body and appends a note promising the full
    // one is available. That promise is kept here or nowhere: the issue
    // editor's copy button holds a *different* report, and is not even on
    // screen unless the editor is open.
    const body = '## telemetry\n\n' + 'x'.repeat(4000)
    const { copyText } = await renderBoard({
      logAnalysis: { report: issueReport({ title: 'telemetry', body }), issueUrl: 'https://github.test/prefill' },
    })
    fireEvent.click(screen.getByRole('button', { name: zh.analyzeLogs }))
    await waitFor(() => { expect(screen.getByText(zh.logAnalysisTitle)).toBeTruthy() })

    const card = screen.getByText(zh.logAnalysisTitle).closest('section')!
    const copy = within(card).getByRole('button', { name: zh.copyIssueBody })
    expect(screen.queryByText(zh.issueEditorTitle)).toBeNull()
    fireEvent.click(copy)

    await waitFor(() => { expect(copyText).toHaveBeenCalledOnce() })
    // The whole body, including the part the URL had to drop.
    expect(copyText).toHaveBeenCalledWith(body)
    await waitFor(() => { expect(within(card).getByText(zh.copied)).toBeTruthy() })
  })
})

describe('MemoBoard initial frame', () => {
  it('renders the loading frame and keeps the header usable', async () => {
    const rpc = createFakeRpc()
    const controller = new MemoController({ rpc: { call: rpc.call }, storage: fakeStorage() })
    render(React.createElement(MemoBoard, boardProps(controller)))
    // The board loads itself on mount; the frame must already be usable.
    expect(screen.getByText(zh.loading)).toBeTruthy()
    // The close affordance is the escape hatch; it must never wait on a load.
    expect(isDisabled(screen.getByRole('button', { name: zh.close }))).toBe(false)
    await waitFor(() => { expect(controller.getSnapshot().status).toBe('ready') })
    expect(screen.queryByText(zh.loading)).toBeNull()
  })
})

describe('MemoBoard model switcher', () => {
  /** The caret half of the split button, found by its accessible name. */
  function caret(): HTMLElement {
    return screen.getByRole('button', { name: zh.modelLabel })
  }

  /** The model entries of the open menu, in order. */
  function menuItems(): HTMLElement[] {
    return within(screen.getByRole('menu')).getAllByRole('menuitemradio')
  }

  /** The label a menu entry shows. */
  function itemLabel(text: string): HTMLElement {
    return within(screen.getByRole('menu')).getByRole('menuitemradio', { name: text })
  }

  it('rides the switcher on the analysis action as one split button', async () => {
    await renderBoard()

    // The action and the caret are two hit areas of one control.
    expect(screen.getByRole('button', { name: zh.analyze })).toBeTruthy()
    expect(caret().getAttribute('aria-haspopup')).toBe('menu')
    expect(caret().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('menu')).toBeNull()
    // The route in effect is a tooltip, not a caption: following the default is
    // the ordinary case, so it must not spend the toolbar's width.
    expect(caret().getAttribute('title')).toBe('test-provider · test-model')
    expect(screen.queryByText('test-provider · test-model')).toBeNull()
  })

  it('lists the default route plus every provider the host registered', async () => {
    await renderBoard({
      providers: [
        { id: 'test-provider', name: 'Default', models: [{ id: 'test-model', name: 'Test Model' }] },
        { id: 'cu', name: 'ark', models: [{ id: 'glm-5-2-260617', name: 'glm-5.2' }] },
        { id: 'deepseek-cu', models: [{ id: 'deepseek-pro', name: 'ds-4' }] },
      ],
    })
    fireEvent.click(caret())

    expect(caret().getAttribute('aria-expanded')).toBe('true')
    const labels = menuItems().map(item => item.textContent ?? '')
    expect(labels).toEqual([
      `${zh.followDefault} (test-provider · test-model)`,
      'Test Model (test-model)',
      'glm-5.2 (glm-5-2-260617)',
      'ds-4 (deepseek-pro)',
    ])
    // Provider names come from the host too, and a provider without one is
    // labelled by its id rather than by nothing.
    const menu = screen.getByRole('menu')
    expect(within(menu).getByText('ark')).toBeTruthy()
    expect(within(menu).getByText('deepseek-cu')).toBeTruthy()
    // Following the default is what the board is doing right now.
    expect(itemLabel(`${zh.followDefault} (test-provider · test-model)`).getAttribute('aria-checked')).toBe('true')
  })

  it('marks the route in effect with a trailing check, not a leading glyph', async () => {
    await renderBoard(seedWeek(['work']))

    fireEvent.click(caret())
    const rows = menuItems()
    // Every row keeps the trailing column so labels line up, and only the row
    // in effect carries the check, the way the shell's own model picker marks it.
    for (const row of rows) {
      expect(row.querySelector('.dsh-memo-menuLabel')?.textContent).toBeTruthy()
      expect(row.querySelector('.dsh-memo-menuCheck')).toBeTruthy()
    }
    const marked = rows.filter(row => row.querySelector('.dsh-memo-menuCheck svg') !== null)
    expect(marked).toHaveLength(1)
    expect(marked[0].getAttribute('aria-checked')).toBe('true')

    fireEvent.click(itemLabel('Test Model Pro (test-model-pro)'))
    fireEvent.click(caret())
    const moved = menuItems().filter(row => row.querySelector('.dsh-memo-menuCheck svg') !== null)
    expect(moved).toHaveLength(1)
    expect(moved[0].getAttribute('aria-checked')).toBe('true')
    expect(moved[0].textContent).toContain('Test Model Pro')
  })

  it('pins the chosen model and sends it with its provider on the next analysis', async () => {
    const { rpc } = await renderBoard(seedWeek(['work']))

    fireEvent.click(caret())
    fireEvent.click(itemLabel('Test Model Pro (test-model-pro)'))

    // The menu closes on a choice, and the caret now names the pinned route.
    expect(screen.queryByRole('menu')).toBeNull()
    expect(caret().getAttribute('title')).toBe('test-provider · test-model-pro')

    fireEvent.click(screen.getByRole('button', { name: zh.analyze }))
    await waitFor(() => { expect(screen.getByText(zh.analysisResult)).toBeTruthy() })

    const analyze = rpc.calls.find(call => call.endpoint === 'memo/analyze')
    expect(analyze?.request.provider).toBe('test-provider')
    expect(analyze?.request.model).toBe('test-model-pro')
  })

  it('switches to a model of another provider', async () => {
    const { rpc } = await renderBoard({
      ...seedWeek(['work']),
      providers: [
        { id: 'test-provider', models: [{ id: 'test-model', name: 'Test Model' }] },
        { id: 'cu', name: 'ark', models: [{ id: 'glm-5-2-260617', name: 'glm-5.2' }] },
      ],
    })

    fireEvent.click(caret())
    fireEvent.click(itemLabel('glm-5.2 (glm-5-2-260617)'))
    expect(caret().getAttribute('title')).toBe('cu · glm-5-2-260617')

    fireEvent.click(screen.getByRole('button', { name: zh.analyze }))
    await waitFor(() => { expect(screen.getByText(zh.analysisResult)).toBeTruthy() })
    expect(rpc.calls.find(call => call.endpoint === 'memo/analyze')?.request.provider).toBe('cu')
  })

  it('goes back to following the default when the default entry is chosen', async () => {
    const { rpc, controller } = await renderBoard(seedWeek(['work']))

    fireEvent.click(caret())
    fireEvent.click(itemLabel('Test Model Pro (test-model-pro)'))
    fireEvent.click(caret())
    fireEvent.click(itemLabel(`${zh.followDefault} (test-provider · test-model)`))

    expect(controller.getSnapshot().modelChoice).toBeUndefined()
    fireEvent.click(screen.getByRole('button', { name: zh.analyze }))
    await waitFor(() => { expect(screen.getByText(zh.analysisResult)).toBeTruthy() })
    expect(rpc.calls.find(call => call.endpoint === 'memo/analyze')?.request.provider).toBeUndefined()
    expect(rpc.calls.find(call => call.endpoint === 'memo/analyze')?.request.model).toBeUndefined()
  })

  it('renders the model menu outside the panel so a scroll box cannot clip it', async () => {
    await renderBoard(seedWeek(['work']))
    fireEvent.click(caret())
    expect(screen.getByRole('menu').parentElement).toBe(document.body)
  })

  it('closes on Escape and hands focus back to the caret', async () => {
    await renderBoard()
    fireEvent.click(caret())
    expect(screen.queryByRole('menu')).not.toBeNull()
    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(caret())
    expect(caret().getAttribute('aria-expanded')).toBe('false')
  })

  it('closes on a press outside, but not on one inside', async () => {
    await renderBoard()
    fireEvent.click(caret())

    // A press inside the menu must not close it: that would make every item
    // unclickable.
    fireEvent.pointerDown(itemLabel('Test Model (test-model)'))
    expect(screen.queryByRole('menu')).not.toBeNull()

    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('disables the caret and explains itself when the registry cannot be read', async () => {
    await renderBoard({ failOn: { listModels: { code: 'not-found', message: 'unhandled endpoint' } } })

    expect(isDisabled(caret())).toBe(true)
    expect(screen.getByText(zh.modelCatalogEmpty)).toBeTruthy()
    // The board itself is unaffected: a missing registry is not a board error.
    expect(screen.queryByText(zh.loading)).toBeNull()
    expect(screen.getByPlaceholderText(zh.addPlaceholder)).toBeTruthy()
  })

  it('keeps a pinned model that the catalog no longer lists', async () => {
    // DSH's catalog is advisory, so an unlisted model is not an invalid one —
    // dropping the pinned id would silently change which model answers.
    const { controller } = await renderBoard({
      providers: [{ id: 'test-provider', models: [{ id: 'test-model', name: 'Test Model' }] }],
    })

    expect(controller.selectModel({ provider: 'test-provider', model: 'retired-model' })).toBe(true)
    await waitFor(() => { expect(caret().getAttribute('title')).toBe('test-provider · retired-model') })
    fireEvent.click(caret())
    expect(itemLabel('retired-model').getAttribute('aria-checked')).toBe('true')
  })

  it('shows a provider whose own catalog failed, next to the healthy ones', async () => {
    await renderBoard({
      providers: [
        { id: 'test-provider', name: 'Default', models: [{ id: 'test-model', name: 'Test Model' }] },
        { id: 'broken', name: 'Broken', models: [], error: 'endpoint is unreachable' },
      ],
    })
    fireEvent.click(caret())

    const menu = screen.getByRole('menu')
    expect(within(menu).getByText('Broken')).toBeTruthy()
    // The reason wins over the generic text: hiding the provider would read as
    // "it is gone", which is a different claim from "it could not be read".
    expect(within(menu).getByText('endpoint is unreachable')).toBeTruthy()
    expect(within(menu).queryByText(zh.providerEmpty)).toBeNull()
  })

  it('says a provider advertises nothing without blaming it on a failure', async () => {
    await renderBoard({
      providers: [
        { id: 'test-provider', models: [{ id: 'test-model', name: 'Test Model' }] },
        { id: 'quiet', name: 'Quiet', models: [] },
      ],
    })
    fireEvent.click(caret())

    expect(within(screen.getByRole('menu')).getByText(zh.providerEmpty)).toBeTruthy()
  })
})

describe('MemoBoard session summary', () => {
  /** Open the picker and wait for its archived-session list to load. */
  async function openSessionSummary(options: FakeRpcOptions) {
    const built = await renderBoard(options)
    fireEvent.click(screen.getByRole('button', { name: zh.summarizeSessions }))
    const dialog = await screen.findByRole('dialog', { name: zh.sessionSummaryTitle })
    return { ...built, dialog }
  }

  it('lists the archived sessions with the target week and limit', async () => {
    const { dialog } = await openSessionSummary({
      archivedSessions: [
        { sessionId: 's1', title: 'Fix CI', createdAt: 1_700_000_000_000 },
        { sessionId: 's2', title: 'Write docs' },
      ],
      maxSessions: 3,
    })
    expect(within(dialog).getByText('Fix CI')).toBeTruthy()
    expect(within(dialog).getByText('Write docs')).toBeTruthy()
    expect(dialog.textContent).toContain(zh.sessionSummaryTarget)
    expect(dialog.textContent).toContain(`${zh.sessionSummaryLimit}: 3`)
  })

  it('offers a length input and sends the chosen value', async () => {
    const { rpc, dialog } = await openSessionSummary({
      archivedSessions: [{ sessionId: 's1', title: 'Fix CI' }],
      summaryMaxChars: 200,
    })
    const input = within(dialog).getByLabelText(zh.sessionSummaryLength) as HTMLInputElement
    expect(input.value).toBe('200')

    fireEvent.change(input, { target: { value: '450' } })
    fireEvent.click(within(dialog).getByLabelText('Fix CI'))
    fireEvent.click(within(dialog).getByRole('button', { name: zh.sessionSummaryStart }))

    await waitFor(() => {
      expect(rpc.calls.some(call => call.endpoint === 'memo/summarizeSession')).toBe(true)
    })
    const call = rpc.calls.find(entry => entry.endpoint === 'memo/summarizeSession')
    expect(call?.request).toMatchObject({ maxChars: 450 })
  })

  it('marks a session already summarized into the target week and disables it', async () => {
    const weekId = isoWeekId(new Date())
    const { dialog } = await openSessionSummary({
      archivedSessions: [{ sessionId: 's1', title: 'Fix CI', summarizedWeekIds: [weekId] }],
    })
    const checkbox = within(dialog).getByLabelText('Fix CI')
    expect(checkbox instanceof HTMLInputElement && checkbox.disabled).toBe(true)
    expect(within(dialog).getByText(zh.sessionSummaryAlready)).toBeTruthy()
  })

  it('summarizes the selected sessions and closes on success', async () => {
    const { rpc, dialog } = await openSessionSummary({
      archivedSessions: [{ sessionId: 's1', title: 'Fix CI' }],
    })
    fireEvent.click(within(dialog).getByLabelText('Fix CI'))
    fireEvent.click(within(dialog).getByRole('button', { name: zh.sessionSummaryStart }))

    await waitFor(() => {
      expect(rpc.calls.some(call => call.endpoint === 'memo/summarizeSession')).toBe(true)
    })
    const call = rpc.calls.find(entry => entry.endpoint === 'memo/summarizeSession')
    expect(call?.request).toMatchObject({ sessionIds: ['s1'], weekId: isoWeekId(new Date()) })
    await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull() })
    expect(screen.getByText('# summary of Fix CI')).toBeTruthy()
  })

  it('explains a failed archive read and still offers a way out', async () => {
    const { dialog } = await openSessionSummary({
      failOn: { listArchivedSessions: { code: 'session-service-unavailable', message: 'archive offline' } },
    })
    expect(dialog.textContent).toContain(zh.sessionSummaryLoadFailed)
    expect(dialog.textContent).toContain('archive offline')
    fireEvent.click(within(dialog).getByRole('button', { name: zh.close }))
    await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull() })
  })

  it('names the dialog by its visible title and keeps focus inside until it closes', async () => {
    await renderBoard({ archivedSessions: [{ sessionId: 's1', title: 'Fix CI' }] })
    const opener = screen.getByRole('button', { name: zh.summarizeSessions })
    opener.focus()
    fireEvent.click(opener)
    const dialog = await screen.findByRole('dialog', { name: zh.sessionSummaryTitle })

    const title = within(dialog).getByRole('heading', { name: zh.sessionSummaryTitle })
    expect(dialog.getAttribute('aria-labelledby')).toBe(title.id)
    expect(document.activeElement).toBe(dialog)

    const close = within(dialog).getByRole('button', { name: zh.close })
    close.focus()
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true })
    expect(dialog.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(close)

    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull() })
    expect(document.activeElement).toBe(opener)
  })

  it('stops offering more sessions once the host limit is reached', async () => {
    const { dialog } = await openSessionSummary({
      archivedSessions: [
        { sessionId: 's1', title: 'First' },
        { sessionId: 's2', title: 'Second' },
      ],
      maxSessions: 1,
    })
    fireEvent.click(within(dialog).getByLabelText('First'))
    const second = within(dialog).getByLabelText('Second')
    expect(second instanceof HTMLInputElement && second.disabled).toBe(true)
  })

  it('groups the archive by workspace and filters it by search, project, and time', async () => {
    const now = Date.now()
    const { dialog } = await openSessionSummary({
      archivedSessions: [
        { sessionId: 's1', title: 'Fix CI', createdAt: now, workspaceId: 'ws-a', workspaceTitle: 'alpha' },
        { sessionId: 's2', title: 'Write docs', createdAt: now - 40 * 86_400_000, workspaceId: 'ws-b', workspaceTitle: 'beta' },
        { sessionId: 's3', title: 'Scratch notes', createdAt: now - 200 * 86_400_000 },
      ],
      workspaces: [
        { id: 'ws-a', title: 'alpha', path: '/alpha' },
        { id: 'ws-b', title: 'beta', path: '/beta' },
      ],
    })

    const groupTitles = (): (string | null)[] =>
      [...dialog.querySelectorAll('.dsh-memo-sessionGroupTitle')].map(node => node.textContent)
    expect(groupTitles()).toEqual(['alpha', 'beta', zh.sessionSummaryUngrouped])
    expect(dialog.textContent).toContain(`${zh.sessionSummaryFiltered}: 3 / 3`)

    fireEvent.change(within(dialog).getByLabelText(zh.sessionSummarySearch), { target: { value: 'DOCS' } })
    expect(groupTitles()).toEqual(['beta'])
    expect(within(dialog).queryByText('Fix CI')).toBeNull()
    expect(dialog.textContent).toContain(`${zh.sessionSummaryFiltered}: 1 / 3`)

    fireEvent.change(within(dialog).getByLabelText(zh.sessionSummarySearch), { target: { value: '' } })
    fireEvent.change(within(dialog).getByLabelText(zh.sessionSummaryAllProjects), { target: { value: 'ws-a' } })
    expect(groupTitles()).toEqual(['alpha'])

    fireEvent.change(within(dialog).getByLabelText(zh.sessionSummaryAllProjects), { target: { value: '' } })
    fireEvent.change(within(dialog).getByLabelText(zh.sessionSummaryAllTime), { target: { value: '7d' } })
    expect(groupTitles()).toEqual(['alpha'])
    expect(within(dialog).queryByText('Write docs')).toBeNull()
  })

  it('reports when no session matches the filters instead of an empty archive', async () => {
    const { dialog } = await openSessionSummary({
      archivedSessions: [{ sessionId: 's1', title: 'Fix CI', createdAt: Date.now() }],
    })
    fireEvent.change(within(dialog).getByLabelText(zh.sessionSummarySearch), { target: { value: 'nothing matches' } })
    expect(within(dialog).getByText(zh.sessionSummaryNoMatch)).toBeTruthy()
    expect(within(dialog).queryByText(zh.sessionSummaryEmpty)).toBeNull()
  })

  it('re-reads the archive from the refresh button without reopening the dialog', async () => {
    const { rpc, dialog } = await openSessionSummary({
      archivedSessions: [{ sessionId: 's1', title: 'Fix CI' }],
    })
    const reads = (): number => rpc.calls.filter(call => call.endpoint === 'memo/listArchivedSessions').length
    expect(reads()).toBe(1)

    fireEvent.click(within(dialog).getByRole('button', { name: zh.sessionSummaryRefresh }))
    await waitFor(() => { expect(reads()).toBe(2) })
    expect(within(dialog).getByText('Fix CI')).toBeTruthy()
  })

  it('collapses and expands one workspace group at a time', async () => {
    const { dialog } = await openSessionSummary({
      archivedSessions: [
        { sessionId: 's1', title: 'Fix CI', workspaceId: 'ws-a', workspaceTitle: 'alpha' },
        { sessionId: 's2', title: 'Write docs', workspaceId: 'ws-b', workspaceTitle: 'beta' },
      ],
      workspaces: [
        { id: 'ws-a', title: 'alpha', path: '/alpha' },
        { id: 'ws-b', title: 'beta', path: '/beta' },
      ],
    })

    const toggle = (title: string): HTMLElement =>
      within(dialog).getByRole('button', { name: new RegExp(title) })
    expect(toggle('alpha').getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(toggle('alpha'))
    expect(toggle('alpha').getAttribute('aria-expanded')).toBe('false')
    expect(within(dialog).queryByText('Fix CI')).toBeNull()
    // Collapsing one group leaves the other open.
    expect(within(dialog).getByText('Write docs')).toBeTruthy()

    fireEvent.click(toggle('alpha'))
    expect(within(dialog).getByText('Fix CI')).toBeTruthy()
  })

  it('expands and collapses every group from one control', async () => {
    const { dialog } = await openSessionSummary({
      archivedSessions: [
        { sessionId: 's1', title: 'Fix CI', workspaceId: 'ws-a', workspaceTitle: 'alpha' },
        { sessionId: 's2', title: 'Write docs', workspaceId: 'ws-b', workspaceTitle: 'beta' },
      ],
      workspaces: [
        { id: 'ws-a', title: 'alpha', path: '/alpha' },
        { id: 'ws-b', title: 'beta', path: '/beta' },
      ],
    })

    fireEvent.click(within(dialog).getByRole('button', { name: zh.sessionSummaryCollapseAll }))
    expect(within(dialog).queryByText('Fix CI')).toBeNull()
    expect(within(dialog).queryByText('Write docs')).toBeNull()

    fireEvent.click(within(dialog).getByRole('button', { name: zh.sessionSummaryExpandAll }))
    expect(within(dialog).getByText('Fix CI')).toBeTruthy()
    expect(within(dialog).getByText('Write docs')).toBeTruthy()
  })

  it('selects a whole workspace from its group checkbox and clears it again', async () => {
    const { dialog } = await openSessionSummary({
      archivedSessions: [
        { sessionId: 's1', title: 'Fix CI', workspaceId: 'ws-a', workspaceTitle: 'alpha' },
        { sessionId: 's2', title: 'Write docs', workspaceId: 'ws-a', workspaceTitle: 'alpha' },
        { sessionId: 's3', title: 'Scratch notes', workspaceId: 'ws-b', workspaceTitle: 'beta' },
      ],
      workspaces: [
        { id: 'ws-a', title: 'alpha', path: '/alpha' },
        { id: 'ws-b', title: 'beta', path: '/beta' },
      ],
    })

    const groupBox = (title: string): HTMLInputElement =>
      within(dialog).getByLabelText(`${zh.sessionSummarySelectGroup}: ${title}`) as HTMLInputElement

    fireEvent.click(groupBox('alpha'))
    expect((within(dialog).getByLabelText('Fix CI') as HTMLInputElement).checked).toBe(true)
    expect((within(dialog).getByLabelText('Write docs') as HTMLInputElement).checked).toBe(true)
    expect((within(dialog).getByLabelText('Scratch notes') as HTMLInputElement).checked).toBe(false)
    expect(groupBox('alpha').checked).toBe(true)
    expect(dialog.textContent).toContain(`${zh.sessionSummarySelectedCount}: 2 /`)

    fireEvent.click(groupBox('alpha'))
    expect((within(dialog).getByLabelText('Fix CI') as HTMLInputElement).checked).toBe(false)
    expect(groupBox('alpha').checked).toBe(false)
  })

  it('stops a whole-group selection at the host limit', async () => {
    const { dialog } = await openSessionSummary({
      archivedSessions: [
        { sessionId: 's1', title: 'Fix CI', workspaceId: 'ws-a', workspaceTitle: 'alpha' },
        { sessionId: 's2', title: 'Write docs', workspaceId: 'ws-a', workspaceTitle: 'alpha' },
      ],
      workspaces: [{ id: 'ws-a', title: 'alpha', path: '/alpha' }],
      maxSessions: 1,
    })

    fireEvent.click(within(dialog).getByLabelText(`${zh.sessionSummarySelectGroup}: alpha`))
    expect((within(dialog).getByLabelText('Fix CI') as HTMLInputElement).checked).toBe(true)
    expect((within(dialog).getByLabelText('Write docs') as HTMLInputElement).checked).toBe(false)
    // One of two chosen is "some", so the group box reports the partial state.
    expect((within(dialog).getByLabelText(`${zh.sessionSummarySelectGroup}: alpha`) as HTMLInputElement).checked).toBe(false)
  })
})

describe('first-use guide', () => {
  it('opens on the first page when the browser has never seen it', async () => {
    await renderBoard({}, fakeStorage())

    const dialog = screen.getByRole('dialog', { name: zh.guideTitle })
    expect(within(dialog).getByText(zh.guideWriteTitle)).toBeTruthy()
    expect(within(dialog).getByText(`1 / ${GUIDE_STEPS.length}`)).toBeTruthy()
    // The guide is an overlay: the board is still mounted behind it.
    expect(screen.getByRole('heading', { name: zh.panelTitle })).toBeTruthy()
  })

  it('walks the pages with Next and Back and keeps the counter honest', async () => {
    await renderBoard({}, fakeStorage())
    const dialog = screen.getByRole('dialog', { name: zh.guideTitle })

    fireEvent.click(within(dialog).getByRole('button', { name: zh.guideNext }))
    expect(within(dialog).getByText(zh.guideArchiveTitle)).toBeTruthy()
    expect(within(dialog).getByText(`2 / ${GUIDE_STEPS.length}`)).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: zh.guidePrevious }))
    expect(within(dialog).getByText(zh.guideWriteTitle)).toBeTruthy()
    expect(within(dialog).getByText(`1 / ${GUIDE_STEPS.length}`)).toBeTruthy()
  })

  it('reaches the last page and records it as read on Get started', async () => {
    const storage = fakeStorage()
    await renderBoard({}, storage)
    const dialog = screen.getByRole('dialog', { name: zh.guideTitle })

    // Two buttons share the forward role: Next until the end, then Start.
    for (let index = 1; index < GUIDE_STEPS.length; index += 1) {
      fireEvent.click(within(dialog).getByRole('button', { name: zh.guideNext }))
    }
    expect(within(dialog).queryByRole('button', { name: zh.guideNext })).toBeNull()
    expect(within(dialog).getByText(`${GUIDE_STEPS.length} / ${GUIDE_STEPS.length}`)).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: zh.guideStart }))
    expect(screen.queryByRole('dialog', { name: zh.guideTitle })).toBeNull()
    expect(storage.getItem(GUIDE_STORAGE_KEY)).toBe(String(GUIDE_VERSION))
  })

  it('records Skip too, so the next visit stays quiet', async () => {
    const storage = fakeStorage()
    await renderBoard({}, storage)

    const dialog = screen.getByRole('dialog', { name: zh.guideTitle })
    fireEvent.click(within(dialog).getByRole('button', { name: zh.guideSkip }))
    expect(screen.queryByRole('dialog', { name: zh.guideTitle })).toBeNull()
    expect(storage.getItem(GUIDE_STORAGE_KEY)).toBe(String(GUIDE_VERSION))

    // A remount on the same browser is a returning visit, not a first run.
    cleanup()
    await renderBoard({}, storage)
    expect(screen.queryByRole('dialog', { name: zh.guideTitle })).toBeNull()
  })

  it('reopens every page from the header button without touching storage', async () => {
    const { storage } = await renderBoard({})
    expect(screen.queryByRole('dialog', { name: zh.guideTitle })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: zh.guideOpen }))
    const dialog = screen.getByRole('dialog', { name: zh.guideTitle })
    expect(within(dialog).getByText(zh.guideWriteTitle)).toBeTruthy()
    expect(within(dialog).getByText(`1 / ${GUIDE_STEPS.length}`)).toBeTruthy()
    // Reopening rereads the guide; the stored version is unchanged until dismissed.
    expect(storage.getItem(GUIDE_STORAGE_KEY)).toBe(String(GUIDE_VERSION))
  })

  it('closes from the header button and records the read version', async () => {
    const storage = fakeStorage()
    await renderBoard({}, storage)

    const dialog = screen.getByRole('dialog', { name: zh.guideTitle })
    fireEvent.click(within(dialog).getByRole('button', { name: zh.guideClose }))
    expect(screen.queryByRole('dialog', { name: zh.guideTitle })).toBeNull()
    expect(storage.getItem(GUIDE_STORAGE_KEY)).toBe(String(GUIDE_VERSION))
  })

  it('keeps Skip on every page, next to Back once there is a page to go back to', async () => {
    await renderBoard({}, fakeStorage())
    const dialog = screen.getByRole('dialog', { name: zh.guideTitle })

    fireEvent.click(within(dialog).getByRole('button', { name: zh.guideNext }))
    expect(within(dialog).getByRole('button', { name: zh.guideSkip })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: zh.guidePrevious })).toBeTruthy()
  })

  it('reports progress and pages with the arrow keys', async () => {
    await renderBoard({}, fakeStorage())
    const dialog = screen.getByRole('dialog', { name: zh.guideTitle })
    const progress = within(dialog).getByRole('progressbar', { name: zh.guideProgress })
    expect(progress.getAttribute('aria-valuenow')).toBe('1')
    expect(progress.getAttribute('aria-valuemax')).toBe(String(GUIDE_STEPS.length))

    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(within(dialog).getByText(zh.guideArchiveTitle)).toBeTruthy()
    expect(progress.getAttribute('aria-valuenow')).toBe('2')

    fireEvent.keyDown(document, { key: 'ArrowLeft' })
    expect(within(dialog).getByText(zh.guideWriteTitle)).toBeTruthy()
    expect(progress.getAttribute('aria-valuenow')).toBe('1')
  })

  it('keeps Tab inside the dialog', async () => {
    await renderBoard({}, fakeStorage())
    const dialog = screen.getByRole('dialog', { name: zh.guideTitle })
    const close = within(dialog).getByRole('button', { name: zh.guideClose })
    const primary = within(dialog).getByRole('button', { name: zh.guideNext })

    primary.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(close)

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(primary)
  })
})

describe('MemoBoard new session from a card', () => {
  const CONTENT = '把这段带到新会话\n第二行'

  function newSessionButton(scope: HTMLElement): HTMLElement {
    return within(scope).getByRole('button', { name: zh.newSession })
  }

  it('opens a single-select workspace picker when there are several workspaces', async () => {
    const rendered = await renderBoard(seedWeek([CONTENT]), seenGuideStorage(), { workspaces: WORKSPACES })
    fireEvent.click(newSessionButton(cards()[0]!))

    const dialog = screen.getByRole('dialog', { name: zh.newSession })
    expect(within(dialog).getByText(zh.newSessionPickHint)).toBeTruthy()
    const options = within(dialog).getAllByRole('option')
    expect(options).toHaveLength(2)
    expect(options[0]?.getAttribute('aria-selected')).toBe('true')
    expect(options[1]?.getAttribute('aria-selected')).toBe('false')
    expect(options[0]?.textContent).toContain(WORKSPACES[0]!.path)

    fireEvent.click(within(dialog).getByRole('option', { name: /Beta/ }))
    expect(within(dialog).getByRole('option', { name: /Beta/ }).getAttribute('aria-selected')).toBe('true')
    fireEvent.click(within(dialog).getByRole('button', { name: zh.newSessionCreate }))

    await waitFor(() => { expect(rendered.newSession.create).toHaveBeenCalledWith('ws-beta', CONTENT) })
    await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull() })
    expect(rendered.newSession.rememberWorkspace).toHaveBeenCalledWith('ws-beta')
  })

  it('creates directly when there is exactly one workspace', async () => {
    const rendered = await renderBoard(seedWeek([CONTENT]), seenGuideStorage(), { workspaces: [WORKSPACES[0]!] })
    fireEvent.click(newSessionButton(cards()[0]!))

    await waitFor(() => { expect(rendered.newSession.create).toHaveBeenCalledWith('ws-alpha', CONTENT) })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(rendered.newSession.rememberWorkspace).toHaveBeenCalledWith('ws-alpha')
  })

  it('disables the card action and explains when there is no workspace', async () => {
    await renderBoard(seedWeek([CONTENT]), seenGuideStorage(), { workspaces: [] })
    const button = newSessionButton(cards()[0]!)
    expect(isDisabled(button)).toBe(true)
    expect(button.getAttribute('data-tip')).toBe(zh.newSessionNoWorkspace)
  })

  it('disables the card action while the workspace list is pending', async () => {
    await renderBoard(seedWeek([CONTENT]), seenGuideStorage(), { phase: 'pending', workspaces: WORKSPACES })
    const button = newSessionButton(cards()[0]!)
    expect(isDisabled(button)).toBe(true)
    expect(button.getAttribute('data-tip')).toBe(zh.newSessionPending)
  })

  it('disables the card action for a card whose text is blank', async () => {
    await renderBoard(seedWeek(['   ']), seenGuideStorage(), { workspaces: WORKSPACES })
    const button = newSessionButton(cards()[0]!)
    expect(isDisabled(button)).toBe(true)
    expect(button.getAttribute('data-tip')).toBe(zh.newSessionEmptyContent)
  })

  it('highlights the remembered workspace but still waits for confirmation', async () => {
    const rendered = await renderBoard(seedWeek([CONTENT]), seenGuideStorage(), {
      workspaces: WORKSPACES,
      lastWorkspaceId: 'ws-beta',
    })
    fireEvent.click(newSessionButton(cards()[0]!))
    const dialog = screen.getByRole('dialog', { name: zh.newSession })
    expect(within(dialog).getByRole('option', { name: /Beta/ }).getAttribute('aria-selected')).toBe('true')
    expect(rendered.newSession.create).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: zh.newSessionCreate }))
    await waitFor(() => { expect(rendered.newSession.create).toHaveBeenCalledWith('ws-beta', CONTENT) })
  })

  it('filters workspaces by title or path and says when nothing matches', async () => {
    await renderBoard(seedWeek([CONTENT]), seenGuideStorage(), { workspaces: WORKSPACES })
    fireEvent.click(newSessionButton(cards()[0]!))
    const dialog = screen.getByRole('dialog', { name: zh.newSession })
    const search = within(dialog).getByRole('searchbox', { name: zh.newSessionSearch })

    fireEvent.change(search, { target: { value: 'BETA' } })
    expect(within(dialog).getAllByRole('option')).toHaveLength(1)
    expect(within(dialog).getByRole('option', { name: /Beta/ })).toBeTruthy()

    fireEvent.change(search, { target: { value: 'work\\alpha' } })
    expect(within(dialog).getAllByRole('option')).toHaveLength(1)
    expect(within(dialog).getByRole('option', { name: /Alpha/ })).toBeTruthy()

    fireEvent.change(search, { target: { value: 'gamma' } })
    expect(within(dialog).queryAllByRole('option')).toHaveLength(0)
    expect(within(dialog).getByText(zh.newSessionNoMatch)).toBeTruthy()
    expect(isDisabled(within(dialog).getByRole('button', { name: zh.newSessionCreate }))).toBe(true)
  })

  it('lets the keyboard move the highlight and confirm', async () => {
    const rendered = await renderBoard(seedWeek([CONTENT]), seenGuideStorage(), { workspaces: WORKSPACES })
    fireEvent.click(newSessionButton(cards()[0]!))
    const dialog = screen.getByRole('dialog', { name: zh.newSession })
    const search = within(dialog).getByRole('searchbox', { name: zh.newSessionSearch })
    expect(document.activeElement).toBe(search)

    fireEvent.keyDown(search, { key: 'ArrowDown' })
    expect(within(dialog).getByRole('option', { name: /Beta/ }).getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(search, { key: 'Enter' })

    await waitFor(() => { expect(rendered.newSession.create).toHaveBeenCalledWith('ws-beta', CONTENT) })
  })

  it('cancels the picker without creating a session', async () => {
    const rendered = await renderBoard(seedWeek([CONTENT]), seenGuideStorage(), { workspaces: WORKSPACES })
    fireEvent.click(newSessionButton(cards()[0]!))
    expect(screen.getByRole('dialog', { name: zh.newSession })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(rendered.newSession.create).not.toHaveBeenCalled()
  })

  it('keeps the picker open with the reason when creation fails, and retries', async () => {
    const create = vi.fn()
      .mockRejectedValueOnce(new Error('disk full'))
      .mockResolvedValueOnce(undefined)
    const rendered = await renderBoard(seedWeek([CONTENT]), seenGuideStorage(), { workspaces: WORKSPACES, create })
    fireEvent.click(newSessionButton(cards()[0]!))
    const dialog = screen.getByRole('dialog', { name: zh.newSession })
    fireEvent.click(within(dialog).getByRole('button', { name: zh.newSessionCreate }))

    await waitFor(() => { expect(within(dialog).getByRole('alert').textContent).toBe('disk full') })
    expect(screen.getByRole('dialog', { name: zh.newSession })).toBeTruthy()
    expect(rendered.newSession.rememberWorkspace).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: zh.newSessionCreate }))
    await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull() })
    expect(create).toHaveBeenCalledTimes(2)
    expect(rendered.newSession.rememberWorkspace).toHaveBeenCalledWith('ws-alpha')
  })

  it('explains a refused draft inside the picker', async () => {
    const create = vi.fn(async () => { throw new NewSessionDraftBlockedError() })
    await renderBoard(seedWeek([CONTENT]), seenGuideStorage(), { workspaces: WORKSPACES, create })
    fireEvent.click(newSessionButton(cards()[0]!))
    const dialog = screen.getByRole('dialog', { name: zh.newSession })
    fireEvent.click(within(dialog).getByRole('button', { name: zh.newSessionCreate }))

    await waitFor(() => { expect(within(dialog).getByText(zh.newSessionBlocked)).toBeTruthy() })
    expect(screen.getByRole('dialog', { name: zh.newSession })).toBeTruthy()
  })

  it('shows a retryable error surface when the direct single-workspace creation fails', async () => {
    const create = vi.fn()
      .mockRejectedValueOnce(new Error('host down'))
      .mockResolvedValueOnce(undefined)
    const rendered = await renderBoard(seedWeek([CONTENT]), seenGuideStorage(), {
      workspaces: [WORKSPACES[0]!],
      create,
    })
    fireEvent.click(newSessionButton(cards()[0]!))

    const alert = await screen.findByRole('alertdialog', { name: zh.newSessionFailed })
    expect(within(alert).getByText('host down')).toBeTruthy()
    expect(rendered.newSession.rememberWorkspace).not.toHaveBeenCalled()

    fireEvent.click(within(alert).getByRole('button', { name: zh.newSessionRetry }))
    await waitFor(() => { expect(screen.queryByRole('alertdialog')).toBeNull() })
    expect(create).toHaveBeenCalledTimes(2)
    expect(create).toHaveBeenLastCalledWith('ws-alpha', CONTENT)
    expect(rendered.newSession.rememberWorkspace).toHaveBeenCalledWith('ws-alpha')
  })

  it('closes a failed direct creation without retrying', async () => {
    const create = vi.fn(async () => { throw new Error('host down') })
    await renderBoard(seedWeek([CONTENT]), seenGuideStorage(), { workspaces: [WORKSPACES[0]!], create })
    fireEvent.click(newSessionButton(cards()[0]!))

    const alert = await screen.findByRole('alertdialog', { name: zh.newSessionFailed })
    fireEvent.click(within(alert).getByRole('button', { name: zh.close }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('offers the labelled action in the detail dialog and opens the picker from it', async () => {
    await renderBoard(seedWeek([CONTENT]), seenGuideStorage(), { workspaces: WORKSPACES })
    fireEvent.click(within(cards()[0]!).getAllByRole('button', { name: zh.viewCard })[0]!)
    const detail = screen.getByRole('dialog', { name: zh.viewCard })
    expect(within(detail).getByText(zh.newSessionHint)).toBeTruthy()

    fireEvent.click(within(detail).getByRole('button', { name: zh.newSession }))
    expect(screen.queryByRole('dialog', { name: zh.viewCard })).toBeNull()
    expect(screen.getByRole('dialog', { name: zh.newSession })).toBeTruthy()
  })

  it('disables the detail action and names the reason when no workspace exists', async () => {
    await renderBoard(seedWeek([CONTENT]), seenGuideStorage(), { workspaces: [] })
    fireEvent.click(within(cards()[0]!).getAllByRole('button', { name: zh.viewCard })[0]!)
    const detail = screen.getByRole('dialog', { name: zh.viewCard })
    expect(isDisabled(within(detail).getByRole('button', { name: zh.newSession }))).toBe(true)
    expect(within(detail).getByText(zh.newSessionNoWorkspace)).toBeTruthy()
  })

  it('saves unsaved editor text first and fills the session with that live text', async () => {
    const rendered = await renderBoard(seedWeek(['before']), seenGuideStorage(), { workspaces: [WORKSPACES[0]!] })
    fireEvent.click(within(cards()[0]!).getByRole('button', { name: zh.editEntry }))
    const editor = screen.getByRole('dialog', { name: zh.editEntry })
    fireEvent.change(within(editor).getByRole('textbox', { name: zh.editEntry }), { target: { value: 'live text' } })
    fireEvent.click(within(editor).getByRole('button', { name: zh.newSession }))

    await waitFor(() => { expect(rendered.controller.getSnapshot().cards[0]?.content).toBe('live text') })
    await waitFor(() => { expect(rendered.newSession.create).toHaveBeenCalledWith('ws-alpha', 'live text') })
    await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull() })
  })

  it('stays in the editor and creates nothing when saving the live text fails', async () => {
    const rendered = await renderBoard(
      { ...seedWeek(['before']), failOn: { updateEntry: { code: 'boom', message: 'save failed' } } },
      seenGuideStorage(),
      { workspaces: [WORKSPACES[0]!] },
    )
    fireEvent.click(within(cards()[0]!).getByRole('button', { name: zh.editEntry }))
    const editor = screen.getByRole('dialog', { name: zh.editEntry })
    fireEvent.change(within(editor).getByRole('textbox', { name: zh.editEntry }), { target: { value: 'live text' } })
    fireEvent.click(within(editor).getByRole('button', { name: zh.newSession }))

    await waitFor(() => { expect(rendered.controller.getSnapshot().error).toBe('save failed') })
    expect(screen.getByRole('dialog', { name: zh.editEntry })).toBeTruthy()
    expect(rendered.newSession.create).not.toHaveBeenCalled()
    expect(rendered.controller.getSnapshot().cards[0]?.content).toBe('before')
  })

  it('creates from an archived card without touching the archive', async () => {
    const rendered = await renderBoard(seedWeek(['archived memo']), seenGuideStorage(), { workspaces: [WORKSPACES[0]!] })
    fireEvent.click(screen.getByRole('tab', { name: '季度' }))
    await waitFor(() => { expect(rendered.controller.getSnapshot().selection.period).toBe('quarter') })
    fireEvent.click(screen.getByRole('button', { name: zh.archiveQuarter }))
    await waitFor(() => { expect(rendered.controller.getSnapshot().archivedQuarters).toHaveLength(1) })

    fireEvent.click(newSessionButton(cards()[0]!))
    await waitFor(() => { expect(rendered.newSession.create).toHaveBeenCalledWith('ws-alpha', 'archived memo') })
    expect(rendered.controller.getSnapshot().archivedQuarters).toHaveLength(1)
    expect(rendered.controller.getSnapshot().cards).toHaveLength(1)
  })

  it('ignores repeated confirmations while a creation is in flight', async () => {
    let finish: (() => void) | undefined
    const create = vi.fn(() => new Promise<void>(resolve => { finish = resolve }))
    const rendered = await renderBoard(seedWeek([CONTENT]), seenGuideStorage(), { workspaces: WORKSPACES, create })
    fireEvent.click(newSessionButton(cards()[0]!))
    const dialog = screen.getByRole('dialog', { name: zh.newSession })
    fireEvent.click(within(dialog).getByRole('button', { name: zh.newSessionCreate }))

    await waitFor(() => { expect(create).toHaveBeenCalledTimes(1) })
    expect(isDisabled(within(dialog).getByRole('button', { name: zh.newSessionCreating }))).toBe(true)
    fireEvent.click(within(dialog).getByRole('button', { name: zh.newSessionCreating }))
    expect(create).toHaveBeenCalledTimes(1)

    finish?.()
    await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull() })
    expect(rendered.newSession.rememberWorkspace).toHaveBeenCalledWith('ws-alpha')
  })

  it('creates another new session on every click', async () => {
    const rendered = await renderBoard(seedWeek([CONTENT]), seenGuideStorage(), { workspaces: [WORKSPACES[0]!] })
    fireEvent.click(newSessionButton(cards()[0]!))
    await waitFor(() => { expect(rendered.newSession.create).toHaveBeenCalledTimes(1) })
    fireEvent.click(newSessionButton(cards()[0]!))
    await waitFor(() => { expect(rendered.newSession.create).toHaveBeenCalledTimes(2) })
  })
})
