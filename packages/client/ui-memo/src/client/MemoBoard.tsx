/**
 * Memo board: the `main` panel that owns the whole memo surface.
 *
 * Layout follows the official Agent preset section: a fixed-width card grid
 * (`minmax(268px, 1fr)` with `grid-auto-rows: 1fr`, so every card in a row is
 * the same height), a dashed full-width creator affordance, and icon-only card
 * actions revealed with `data-tip` tooltips.
 *
 * The board is a main panel selected by its sidebar entry, so it owns its own
 * header and insets while panel selection stays with the layout service. All
 * color comes from `--dsw-alias-*` tokens, which follow the active theme
 * without any JavaScript.
 *
 * @module @zhangj1164/dsh-client-ui-memo/client/MemoBoard
 */

import * as React from 'react'
import { createPortal } from 'react-dom'
import type {
  MemoAnalysisType,
  MemoArchivedSession,
  MemoArchivedWorkspace,
  MemoListArchivedSessionsValue,
  MemoModelInfo,
  MemoModelProvider,
  MemoSessionSummaryOutcome,
} from '@zhangj1164/dsh-memo/client'
import type { MemoController, MemoViewState } from './controller.ts'
import {
  filterArchivedSessions,
  groupArchivedSessions,
  groupSelection,
  GUIDE_STEPS,
  GUIDE_VERSION,
  pendingGuideSteps,
  PERIODS,
  periodDisplay,
  SESSION_RANGES,
  toggleGroupSelection,
  UNGROUPED_SESSION_KEY,
  type MemoCard,
  type MemoGuideStep,
  type MemoModelChoice,
  type SessionRange,
} from './logic.ts'
import { MemoGuide } from './MemoGuide.tsx'
import type { MemoKey } from './locales.ts'
import {
  filterNewSessionWorkspaces,
  NewSessionDraftBlockedError,
  type NewSessionBridge,
  type NewSessionWorkspace,
  type NewSessionWorkspaceSnapshot,
} from './new-session.ts'

/** Translate function for this plugin's dictionary. */
export type Translate = (key: MemoKey) => string

/** Props the board receives from its slot registration. */
export interface MemoBoardProps {
  /** The memo controller. */
  readonly controller: MemoController
  /** Translate function bound to this plugin's namespace. */
  readonly t: Translate
  /** Close the panel (owned by the shell). */
  readonly close: () => void
  /** Open a URL in a new tab. */
  readonly openUrl: (url: string) => void
  /** Copy text to the clipboard. Injected so the board stays testable. */
  readonly copyText: (text: string) => Promise<void>
  /** Create a brand-new workspace Session with a card's text as its draft. */
  readonly newSession: NewSessionBridge
}

/** Why the new-session action cannot run for a card, if it cannot. */
type NewSessionBlock = 'pending' | 'noWorkspace' | 'emptyContent'

/** Describe why the new-session action is unavailable. */
function newSessionBlockText(block: NewSessionBlock, t: Translate): string {
  switch (block) {
    case 'pending': return t('newSessionPending')
    case 'noWorkspace': return t('newSessionNoWorkspace')
    case 'emptyContent': return t('newSessionEmptyContent')
  }
}

/** Why the action is blocked for this content, or `undefined` when it may run. */
function newSessionBlockFor(content: string, snapshot: NewSessionWorkspaceSnapshot): NewSessionBlock | undefined {
  if (snapshot.phase !== 'ready') return 'pending'
  if (snapshot.items.length === 0) return 'noWorkspace'
  if (content.trim() === '') return 'emptyContent'
  return undefined
}

/** A failed direct creation, kept so the error dialog can retry the same workspace. */
interface NewSessionFailure {
  readonly text: string
  readonly workspaceId: string
  readonly message: string
}

/**
 * Sentinel key for the issue-body copy confirmation. Card ids are UUIDs, so
 * this can never collide with the per-card `copied` state.
 */
const ISSUE_BODY_COPY_KEY = 'issue-body'

/**
 * Sentinel key for the log-analysis body copy confirmation. Distinct from
 * {@link ISSUE_BODY_COPY_KEY} because the two copy different reports, and the
 * confirmation must not appear on the button the user did not press.
 */
const LOG_BODY_COPY_KEY = 'log-body'

/** The three analysis modes, in display order. */
const ANALYSIS_TYPES: readonly { type: MemoAnalysisType; key: MemoKey }[] = [
  { type: '梳理', key: 'organize' },
  { type: '总结', key: 'summarize' },
  { type: '分析', key: 'analyzeLabel' },
]

/** Icon paths, sized for a 16px viewBox and stroked with `currentColor`. */
const ICON = {
  addIssue: 'M8 2.5v11M2.5 8h11',
  close: 'M3.5 3.5l9 9M12.5 3.5l-9 9',
  view: 'M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8s-2.5 4.5-6.5 4.5S1.5 8 1.5 8z M8 6.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z',
  edit: 'M11.2 2.3l2.5 2.5-8 8-3 .5.5-3z',
  copy: 'M5.5 5.5V2.5h8v8h-3M2.5 5.5h8v8h-8z',
  trash: 'M2.5 4.5h11M6 4.5V2.5h4v2M4 4.5l.7 9h6.6l.7-9M6.5 7v4M9.5 7v4',
  analyzeLogs: 'M2.5 3.5h11v9h-11zM4.75 6.25l1.5 1.5-1.5 1.5M8.25 9.5h2.75',
  sessionSummary: 'M3.5 2.5h6l3 3v8h-9zM9.5 2.5v3h3M5.5 8h5M5.5 10.5h3',
  collapse: 'M4 10l4-4 4 4',
  expand: 'M4 6l4 4 4-4',
  archive: 'M2.5 3.5h11v2.5h-11zM3.5 6v6.5h9V6M6.5 8.5h3',
  unarchive: 'M2.5 3.5h11v2.5h-11zM3.5 6v6.5h9V6M8 12V7.5M6.25 9.25L8 7.5l1.75 1.75',
  guide: 'M2.5 3.5h4A1.5 1.5 0 0 1 8 5v8a1.5 1.5 0 0 0-1.5-1.5h-4zM13.5 3.5h-4A1.5 1.5 0 0 0 8 5v8a1.5 1.5 0 0 1 1.5-1.5h4z',
  newSession: 'M2.5 3.5h11a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H8.5l-3 2.5v-2.5H2.5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1zM8 5.5v4M6 7.5h4',
} as const

/** One inline icon. */
function Icon({ path, size = 16 }: { path: string; size?: number }): React.ReactElement {
  return React.createElement('svg', {
    viewBox: '0 0 16 16', width: size, height: size, fill: 'none',
    stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': 'true', focusable: 'false',
  }, React.createElement('path', { d: path }))
}

/** Owner props for one collapsible result card. */
interface ResultCardProps {
  /** Card title, also the heading text. */
  readonly title: string
  /** Whether the body is hidden. */
  readonly collapsed: boolean
  /** Translator bound to this plugin's namespace. */
  readonly t: Translate
  /** Toggle the body. */
  readonly onToggle: () => void
  /** Remove the card. */
  readonly onClose: () => void
  /** Card body; omitted entirely while collapsed. */
  readonly children?: React.ReactNode
}

/**
 * One result card: title on the left, collapse and close on the right.
 *
 * The three generated results (analysis, report, log analysis) share this frame
 * so their affordances cannot drift apart, and closing one is the caller's
 * concern because each result lives in a different part of the view state.
 *
 * @param props - title, collapse state, translator, and the two callbacks.
 * @returns the result card element.
 */
function ResultCard({ title, collapsed, t, onToggle, onClose, children }: ResultCardProps): React.ReactElement {
  const toggleLabel = collapsed ? t('expand') : t('collapse')
  return React.createElement('section', { className: 'dsh-memo-result' },
    React.createElement('div', { className: 'dsh-memo-resultHead' },
      React.createElement('h3', { className: 'dsh-memo-subtitle' }, title),
      React.createElement('div', { className: 'dsh-memo-resultActions' },
        React.createElement('button', {
          type: 'button',
          className: 'dsh-memo-iconBtn',
          'data-tip': toggleLabel,
          'aria-label': toggleLabel,
          'aria-expanded': !collapsed,
          onClick: onToggle,
        }, React.createElement(Icon, { path: collapsed ? ICON.expand : ICON.collapse })),
        React.createElement('button', {
          type: 'button',
          className: 'dsh-memo-iconBtn',
          'data-tip': t('closeResult'),
          'aria-label': t('closeResult'),
          onClick: onClose,
        }, React.createElement(Icon, { path: ICON.close })),
      ),
    ),
    collapsed ? null : children,
  )
}

/**
 * The memo settings page.
 * @param props - controller, translator, and shell affordances.
 * @returns the board element.
 */
export function MemoBoard({ controller, t, close, openUrl, copyText, newSession }: MemoBoardProps): React.ReactElement {
  const view = useView(controller)
  // Held in a local so every branch below reads one settled value rather than
  // re-reading a field the controller may replace between renders.
  const notice = view.notice
  const [draft, setDraft] = React.useState('')
  const [analysisType, setAnalysisType] = React.useState<MemoAnalysisType>('梳理')
  const [openCard, setOpenCard] = React.useState<MemoCard | null>(null)
  const [editing, setEditing] = React.useState<{ card: MemoCard; text: string } | null>(null)
  const [pendingDelete, setPendingDelete] = React.useState<MemoCard | null>(null)
  const [showIssueEditor, setShowIssueEditor] = React.useState(false)
  const [showSessionSummary, setShowSessionSummary] = React.useState(false)
  const [issueText, setIssueText] = React.useState('')
  const [copied, setCopied] = React.useState<string | null>(null)
  /**
   * Names of the result cards whose body is hidden. Collapsing is presentation
   * only, so it stays in the component instead of in the controller or storage.
   */
  const [collapsedResults, setCollapsedResults] = React.useState<readonly string[]>([])
  /**
   * The guide pages this board should show right now, or `null` when no guide
   * is open.
   *
   * The initial value is decided once, from the stored version: a browser that
   * has read the current content gets nothing, a first visit gets every page,
   * and a later version bump gives only the pages added since. Reading it once
   * also keeps the guide from reopening on every state change after dismissal.
   */
  const [guideSteps, setGuideSteps] = React.useState<readonly MemoGuideStep[] | null>(() => {
    const pending = pendingGuideSteps(GUIDE_STEPS, controller.guideSeenVersion())
    return pending.length > 0 ? pending : null
  })
  const [newSessionPicker, setNewSessionPicker] = React.useState<{ text: string } | null>(null)
  const [newSessionError, setNewSessionError] = React.useState<string | null>(null)
  const [newSessionFailure, setNewSessionFailure] = React.useState<NewSessionFailure | null>(null)
  const [newSessionBusy, setNewSessionBusy] = React.useState(false)
  /** Synchronous guard so two clicks before the first re-render cannot both create. */
  const newSessionBusyRef = React.useRef(false)
  /** The shell's workspace list; the picker shows its rows in the shell's order. */
  const newSessionWorkspaces = React.useSyncExternalStore(
    React.useCallback((listener: () => void) => newSession.workspaces.subscribe(listener), [newSession]),
    React.useCallback(() => newSession.workspaces.getSnapshot(), [newSession]),
  )

  React.useEffect(() => {
    if (view.status === 'cold') void controller.refresh()
  }, [view.status, controller])

  /** A failure's user-facing text; the blocked case gets the actionable hint. */
  const newSessionFailureMessage = (error: unknown): string => {
    if (error instanceof NewSessionDraftBlockedError) return t('newSessionBlocked')
    const message = error instanceof Error ? error.message : String(error)
    return message.trim() === '' ? t('newSessionFailed') : message
  }

  /** Create in the chosen workspace and navigate; keep a failure where the user can retry it. */
  const runNewSession = async (
    workspaceId: string,
    content: string,
    from: 'picker' | 'direct',
  ): Promise<void> => {
    if (newSessionBusyRef.current) return
    newSessionBusyRef.current = true
    setNewSessionBusy(true)
    try {
      await newSession.create(workspaceId, content)
      newSession.rememberWorkspace(workspaceId)
      setNewSessionPicker(null)
      setNewSessionError(null)
      setNewSessionFailure(null)
    } catch (error) {
      const message = newSessionFailureMessage(error)
      // The picker stays open with the error inline; a direct creation has no
      // dialog to return to, so its error gets a small retry dialog instead.
      if (from === 'picker') setNewSessionError(message)
      else setNewSessionFailure({ text: content, workspaceId, message })
    } finally {
      newSessionBusyRef.current = false
      setNewSessionBusy(false)
    }
  }

  /** One workspace creates directly; several open the picker; blocked content does nothing. */
  const requestNewSession = (content: string): void => {
    if (newSessionBusyRef.current) return
    const snapshot = newSession.workspaces.getSnapshot()
    if (newSessionBlockFor(content, snapshot) !== undefined) return
    if (snapshot.items.length === 1) {
      void runNewSession(snapshot.items[0].workspaceId, content, 'direct')
      return
    }
    setNewSessionError(null)
    setNewSessionPicker({ text: content })
  }

  /** Save the edited text first; only a successful save lets the new Session inherit it. */
  const submitEditAndNewSession = async (): Promise<void> => {
    if (editing === null || newSessionBusyRef.current) return
    if (!await controller.updateCard(editing.card, editing.text)) return
    const content = editing.text
    setEditing(null)
    requestNewSession(content)
  }

  const submitDraft = async (): Promise<void> => {
    if (await controller.addCard(draft)) setDraft('')
  }

  const submitEdit = async (): Promise<void> => {
    if (editing === null) return
    if (await controller.updateCard(editing.card, editing.text)) setEditing(null)
  }

  const copyCard = async (card: MemoCard): Promise<void> => {
    if (await controller.duplicateCard(card, t('copySuffix'))) {
      setCopied(card.id)
      // Confirmation is transient: the clipboard is a convenience, the
      // duplicate in the grid is the real feedback.
      setTimeout(() => setCopied(current => (current === card.id ? null : current)), 2000)
    }
  }

  /**
   * Open the pre-filled issue editor on GitHub.
   *
   * The URL comes from the github-issue service, which shortens the body when
   * the URL would exceed what GitHub accepts; composing it here instead would
   * bypass that limit.
   */
  const openIssue = async (): Promise<void> => {
    const url = await controller.issuePrefillUrl()
    if (url !== null) openUrl(url)
  }

  /**
   * File the optimized report directly, then open the created issue.
   *
   * Opening the result keeps the user in the loop they already know: the
   * difference from the pre-filled form is that the issue now exists and the
   * intake loop can pick it up.
   */
  const fileIssue = async (): Promise<void> => {
    const url = await controller.createIssue()
    if (url !== null) openUrl(url)
  }

  /**
   * Copy the untruncated report, so a body shortened for the URL is still
   * available to paste into the issue form.
   */
  const copyIssueBody = async (): Promise<void> => {
    const report = view.issueReport
    if (report === null) return
    try {
      await copyText(`${report.title}\n\n${report.body}`)
    } catch {
      // A blocked or absent clipboard is not worth failing the board over: the
      // report stays on screen for manual selection.
      return
    }
    setCopied(ISSUE_BODY_COPY_KEY)
    setTimeout(() => setCopied(current => (current === ISSUE_BODY_COPY_KEY ? null : current)), 2000)
  }

  /**
   * Copy the log-analysis body the pre-filled URL had to shorten.
   *
   * The URL carries the whole title but only as much body as the length limit
   * allowed, and its truncation note promises a way to get the rest. That
   * promise has to be kept where the note appears: this card, whose own report
   * is what was shortened — not the issue editor's, which is a different
   * report. Body only, because the body already opens with the title as its
   * first heading, so nothing is lost by leaving the title out.
   */
  const copyLogAnalysisBody = async (): Promise<void> => {
    const analysis = view.logAnalysis
    if (analysis === null) return
    try {
      await copyText(analysis.report.body)
    } catch {
      // A blocked or absent clipboard is not worth failing the board over: the
      // report stays on screen for manual selection.
      return
    }
    setCopied(LOG_BODY_COPY_KEY)
    setTimeout(() => setCopied(current => (current === LOG_BODY_COPY_KEY ? null : current)), 2000)
  }

  /** Show or hide one result card's body. */
  const toggleResult = (name: string): void => {
    setCollapsedResults(current =>
      current.includes(name) ? current.filter(entry => entry !== name) : [...current, name])
  }

  /**
   * Dismiss the guide and remember that its content has been read.
   *
   * The version is recorded whichever page the user stopped on: skipping and
   * finishing both mean "this browser has seen this update". Writing it only on
   * the last page would reopen a skipped first-run guide on every visit.
   */
  const closeGuide = (): void => {
    controller.markGuideSeen(GUIDE_VERSION)
    setGuideSteps(null)
  }

  return React.createElement('section', { className: 'dsh-memo', 'aria-label': t('panelTitle') },
    // ── Board header: title, then an icon toolbar for Guide / Add Issue /
    //    Analyze Logs / Summarize Sessions / Close. Labels live in the tooltip
    //    and the accessible name; five 28px targets fit beside the title even
    //    at a 380px sidebar, where five labelled buttons wrapped the row ──
    React.createElement('header', { className: 'dsh-memo-head' },
      React.createElement('h2', { className: 'dsh-memo-title' }, t('panelTitle')),
      React.createElement('div', { className: 'dsh-memo-headActions' },
        // The guide is local UI, so it stays available even while a host call
        // is in flight; the tour explains the board rather than changing it.
        React.createElement('button', {
          type: 'button',
          className: 'dsh-memo-headBtn',
          'data-tip': t('guideOpen'),
          'aria-label': t('guideOpen'),
          onClick: () => setGuideSteps(GUIDE_STEPS),
        }, React.createElement(Icon, { path: ICON.guide })),
        React.createElement('button', {
          type: 'button',
          className: 'dsh-memo-headBtn',
          'data-tip': t('addIssue'),
          'aria-label': t('addIssue'),
          disabled: view.busy,
          onClick: () => setShowIssueEditor(open => !open),
        }, React.createElement(Icon, { path: ICON.addIssue })),
        React.createElement('button', {
          type: 'button',
          className: 'dsh-memo-headBtn',
          'data-tip': t('analyzeLogs'),
          'aria-label': t('analyzeLogs'),
          disabled: view.busy,
          onClick: () => void controller.analyzeLogs(),
        }, React.createElement(Icon, { path: ICON.analyzeLogs })),
        React.createElement('button', {
          type: 'button',
          className: 'dsh-memo-headBtn',
          'data-tip': t('summarizeSessions'),
          'aria-label': t('summarizeSessions'),
          disabled: view.busy,
          onClick: () => setShowSessionSummary(true),
        }, React.createElement(Icon, { path: ICON.sessionSummary })),
        React.createElement('button', {
          type: 'button',
          className: 'dsh-memo-headBtn',
          'data-tip': t('close'),
          'aria-label': t('close'),
          disabled: view.busy,
          onClick: close,
        }, React.createElement(Icon, { path: ICON.close })),
      ),
    ),

    view.error !== null
      ? React.createElement('div', { className: 'dsh-memo-error', role: 'alert' },
          React.createElement('span', null, view.error),
          React.createElement('button', {
            type: 'button', className: 'dsh-memo-linkBtn', onClick: () => controller.clearError(),
          }, t('dismiss')))
      : null,

    // A refused feature: this deployment does not install the service, so the
    // board names the bundle and its install command instead of reporting a
    // call failure the user cannot act on.
    notice !== null
      ? React.createElement('div', { className: 'dsh-memo-notice', role: 'alert' },
          React.createElement('div', null,
            `${notice.feature === 'analyzeLogs' ? t('analyzeLogs') : t('addIssue')} · ${t('capabilityNeeds')} ${notice.capability.packageName}`),
          React.createElement('div', { className: 'dsh-memo-noticeCmd' },
            `${t('capabilityInstall')}: ${notice.capability.installCommand}`),
          React.createElement('div', { className: 'dsh-memo-noticeActions' },
            React.createElement('button', {
              type: 'button',
              className: 'dsh-memo-linkBtn',
              onClick: () => { void copyText(notice.capability.installCommand).catch(() => {}) },
            }, t('copyCommand')),
            React.createElement('button', {
              type: 'button', className: 'dsh-memo-linkBtn', onClick: () => controller.clearNotice(),
            }, t('dismiss'))))
      : null,

    // ── Dimension switch (周/月/季/年) with the year switcher on the same row ──
    React.createElement('div', { className: 'dsh-memo-dimRow' },
      React.createElement('nav', { className: 'dsh-memo-dims', role: 'tablist', 'aria-label': t('period') },
        ...PERIODS.map(period => React.createElement('button', {
          key: period,
          type: 'button',
          role: 'tab',
          'aria-selected': view.selection.period === period,
          className: 'dsh-memo-dim',
          'data-active': view.selection.period === period ? '' : undefined,
          disabled: view.busy,
          onClick: () => void controller.selectPeriod(period),
        }, t(periodKey(period)))),
      ),
      view.years.length > 0
        ? React.createElement('select', {
            className: 'dsh-memo-year',
            value: view.year,
            'aria-label': t('yearFilter'),
            disabled: view.busy,
            onChange: (event: React.ChangeEvent<HTMLSelectElement>) => controller.selectYear(event.target.value),
          }, ...view.years.map(year => React.createElement('option', { key: year, value: year }, year)))
        : null,
    ),

    // ── History chips of the active dimension and year: only periods that hold
    //    a memo, plus the current period, newest first ──
    view.visiblePeriods.length > 0
      ? React.createElement('div', { className: 'dsh-memo-history', role: 'tablist', 'aria-label': t('history') },
          ...view.visiblePeriods.map(entry => React.createElement('button', {
            key: entry.label,
            type: 'button',
            role: 'tab',
            'aria-selected': entry.label === view.selection.label,
            className: 'dsh-memo-chip',
            'data-active': entry.label === view.selection.label ? '' : undefined,
            'data-current': entry.current ? '' : undefined,
            onClick: () => void controller.selectLabel(entry.label),
          }, periodDisplay(entry.period, entry.label))))
      : null,

    // ── Creator: the dashed full-width affordance from the preset grid ──
    // Archived targets cannot be written to, so the composer says why and offers
    // the way out instead of accepting text it would then have to refuse.
    React.createElement('div', { className: 'dsh-memo-composer' },
      React.createElement('textarea', {
        className: 'dsh-memo-input',
        value: draft,
        placeholder: controller.targetArchived ? t('archivedComposerHint') : t('addPlaceholder'),
        'aria-label': controller.targetArchived ? t('archivedComposerHint') : t('addPlaceholder'),
        disabled: view.busy || controller.targetArchived,
        rows: 2,
        onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => setDraft(event.target.value),
      }),
      React.createElement('button', {
        type: 'button',
        className: 'dsh-memo-creator',
        disabled: view.busy || controller.targetArchived || draft.trim().length === 0,
        onClick: () => void submitDraft(),
      }, React.createElement(Icon, { path: ICON.addIssue }), t('addEntry')),
      controller.targetArchived
        ? React.createElement('div', { className: 'dsh-memo-archiveHint' },
            React.createElement('span', null, t('archivedComposerHint')),
            controller.targetArchivedQuarter() === undefined
              ? null
              : React.createElement('button', {
                  type: 'button',
                  className: 'dsh-memo-btn',
                  onClick: () => {
                    const quarter = controller.targetArchivedQuarter()
                    if (quarter !== undefined) void controller.unarchiveQuarter(quarter.label)
                  },
                }, t('unarchiveQuarter')))
        : null,
    ),

    // ── Card grid ──
    view.status === 'loading' && view.cards.length === 0
      ? React.createElement('div', { className: 'dsh-memo-empty' }, t('loading'))
      : view.cards.length === 0
        ? React.createElement('div', { className: 'dsh-memo-empty' },
            view.totalCards === 0 ? t('noEntries') : t('noCardsInPeriod'))
        : React.createElement('div', { className: 'dsh-memo-grid' },
            ...view.cards.map(card => React.createElement(CardTile, {
              key: card.id,
              card,
              t,
              copied: copied === card.id,
              disabled: view.busy,
              archived: view.archivedWeekIds.has(card.weekId),
              newSessionBlocked: newSessionBlockFor(card.content, newSessionWorkspaces),
              onOpen: () => setOpenCard(card),
              onEdit: () => setEditing({ card, text: card.content }),
              onCopy: () => void copyCard(card),
              onDelete: () => setPendingDelete(card),
              onNewSession: () => requestNewSession(card.content),
              onUnarchive: () => {
                // A card knows its week, not its quarter; the host-resolved
                // archive does the mapping, and unarchiving releases the whole
                // quarter because that is the unit that was archived.
                const quarter = controller.archivedQuarterOf(card)
                if (quarter !== undefined) void controller.unarchiveQuarter(quarter.label)
              },
            }))),

    // ── Analysis ──
    React.createElement('div', { className: 'dsh-memo-tools' },
      React.createElement('div', { className: 'dsh-memo-analysisTypes', role: 'group', 'aria-label': t('analyze') },
        ...ANALYSIS_TYPES.map(entry => React.createElement('button', {
          key: entry.type,
          type: 'button',
          className: 'dsh-memo-chip',
          'data-active': analysisType === entry.type ? '' : undefined,
          disabled: view.busy,
          onClick: () => setAnalysisType(entry.type),
        }, t(entry.key)))),
      React.createElement('div', { className: 'dsh-memo-actions' },
        // The model switcher rides on the analysis action itself: the model is
        // what that action will use, so keeping them apart made the user's
        // second decision look unrelated to their first.
        React.createElement(ModelSplitButton, {
          key: 'analyze',
          controller,
          view,
          t,
          onAnalyze: () => void controller.analyze(analysisType),
        }),
        React.createElement('button', {
          type: 'button', className: 'dsh-memo-btn', disabled: view.busy,
          onClick: () => void controller.exportReport(),
        }, t('exportReport')),
        React.createElement('button', {
          type: 'button', className: 'dsh-memo-btn', disabled: view.busy,
          onClick: () => void controller.refresh(),
        }, t('refresh')),
        // Archiving names a quarter, and only the quarter dimension names one,
        // so the action appears where the label is unambiguous instead of
        // guessing a quarter out of whichever period happens to be on screen.
        view.selection.period === 'quarter'
          ? React.createElement('button', {
              type: 'button',
              className: 'dsh-memo-btn',
              'data-active': controller.archivedQuarterLabel() === undefined ? undefined : '',
              disabled: view.busy,
              onClick: () => {
                const archivedLabel = controller.archivedQuarterLabel()
                void (archivedLabel === undefined
                  ? controller.archiveCurrentQuarter()
                  : controller.unarchiveQuarter(archivedLabel))
              },
            }, controller.archivedQuarterLabel() === undefined
              ? t('archiveQuarter')
              : t('unarchiveQuarter'))
          : null,
      ),
    ),

    view.analysis !== null
      ? React.createElement(ResultCard, {
          title: t('analysisResult'),
          collapsed: collapsedResults.includes('analysis'),
          t,
          onToggle: () => toggleResult('analysis'),
          onClose: () => controller.clearAnalysis(),
        },
          // Which model actually answered, so "who wrote this" is never a guess.
          view.analysisModel.length > 0
            ? React.createElement('div', { className: 'dsh-memo-analysisModel' },
                routeSummary(view.analysisProvider, view.analysisModel, view.analysisModel))
            : null,
          React.createElement('pre', { className: 'dsh-memo-pre' }, view.analysis))
      : null,

    view.report !== null
      ? React.createElement(ResultCard, {
          title: t('reportResult'),
          collapsed: collapsedResults.includes('report'),
          t,
          onToggle: () => toggleResult('report'),
          onClose: () => controller.clearReport(),
        }, React.createElement('pre', { className: 'dsh-memo-pre' }, view.report))
      : null,

    view.logAnalysis !== null
      ? React.createElement(ResultCard, {
          title: t('logAnalysisTitle'),
          collapsed: collapsedResults.includes('logAnalysis'),
          t,
          onToggle: () => toggleResult('logAnalysis'),
          onClose: () => controller.clearLogAnalysis(),
        },
        React.createElement('pre', { className: 'dsh-memo-pre' }, view.logAnalysis.report.body),
        React.createElement('div', { className: 'dsh-memo-actions' },
          React.createElement('button', {
            type: 'button', className: 'dsh-memo-btn',
            onClick: () => openUrl(view.logAnalysis!.issueUrl),
          }, t('openPrefilledIssue')),
          // The URL may have shortened this very body, so the way to get the
          // rest lives next to it rather than in the issue editor's report.
          React.createElement('button', {
            type: 'button', className: 'dsh-memo-btn',
            onClick: () => void copyLogAnalysisBody(),
          }, copied === LOG_BODY_COPY_KEY ? t('copied') : t('copyIssueBody'))))
      : null,

    // ── Issue editor ──
    showIssueEditor
      ? React.createElement('section', { className: 'dsh-memo-result' },
          React.createElement('h3', { className: 'dsh-memo-subtitle' }, t('issueEditorTitle')),
          React.createElement('textarea', {
            className: 'dsh-memo-input',
            value: issueText,
            placeholder: t('issuePlaceholder'),
            'aria-label': t('issuePlaceholder'),
            disabled: view.busy,
            rows: 3,
            onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => setIssueText(event.target.value),
          }),
          React.createElement('div', { className: 'dsh-memo-actions' },
            React.createElement('button', {
              type: 'button', className: 'dsh-memo-btn', disabled: view.busy || issueText.trim().length === 0,
              onClick: () => void controller.optimizeIssue(issueText),
            }, t('optimizeIssue')),
            React.createElement('button', {
              type: 'button', className: 'dsh-memo-btn', disabled: view.busy || view.issueReport === null,
              onClick: () => void fileIssue(),
            }, t('createIssue')),
            React.createElement('button', {
              type: 'button', className: 'dsh-memo-btn', disabled: view.busy || view.issueReport === null,
              onClick: () => void openIssue(),
            }, t('openGithub')),
            React.createElement('button', {
              type: 'button', className: 'dsh-memo-btn', disabled: view.issueReport === null,
              onClick: () => void copyIssueBody(),
            }, copied === ISSUE_BODY_COPY_KEY ? t('copied') : t('copyIssueBody')),
            React.createElement('button', {
              type: 'button', className: 'dsh-memo-btn',
              onClick: () => { setIssueText(''); setShowIssueEditor(false) },
            }, t('clearIssue')),
          ),
          view.issueReport !== null
            ? React.createElement('pre', { className: 'dsh-memo-pre' },
                `${view.issueReport.title}\n\n${view.issueReport.body}`)
            : null)
      : null,

    // ── Detail modal ──
    openCard !== null
      ? React.createElement(DetailDialog, {
          card: openCard,
          t,
          archived: controller.isArchived(openCard),
          onClose: () => setOpenCard(null),
          onEdit: () => { setEditing({ card: openCard, text: openCard.content }); setOpenCard(null) },
          newSessionBlocked: newSessionBlockFor(openCard.content, newSessionWorkspaces),
          newSessionBusy,
          onNewSession: () => {
            const content = openCard.content
            setOpenCard(null)
            requestNewSession(content)
          },
          onUnarchive: () => {
            const quarter = controller.archivedQuarterOf(openCard)
            if (quarter !== undefined) void controller.unarchiveQuarter(quarter.label)
            setOpenCard(null)
          },
        })
      : null,

    // ── Edit dialog ──
    editing !== null
      ? React.createElement(EditDialog, {
          text: editing.text,
          busy: view.busy || newSessionBusy,
          t,
          newSessionBlocked: newSessionBlockFor(editing.text, newSessionWorkspaces),
          onChange: text => setEditing({ card: editing.card, text }),
          onCancel: () => setEditing(null),
          onConfirm: () => void submitEdit(),
          onNewSession: () => void submitEditAndNewSession(),
        })
      : null,

    // ── New-session workspace picker / direct-path error ──
    newSessionPicker !== null
      ? React.createElement(NewSessionDialog, {
          t,
          workspaces: newSessionWorkspaces.items,
          initialWorkspaceId: newSession.lastWorkspaceId(),
          busy: newSessionBusy,
          error: newSessionError,
          onCancel: () => { if (!newSessionBusy) { setNewSessionPicker(null); setNewSessionError(null) } },
          onConfirm: workspaceId => { void runNewSession(workspaceId, newSessionPicker.text, 'picker') },
        })
      : null,

    newSessionFailure !== null
      ? React.createElement(NewSessionErrorDialog, {
          t,
          message: newSessionFailure.message,
          busy: newSessionBusy,
          onClose: () => { if (!newSessionBusy) setNewSessionFailure(null) },
          onRetry: () => {
            const failure = newSessionFailure
            void runNewSession(failure.workspaceId, failure.text, 'direct')
          },
        })
      : null,

    // ── Session summary picker ──
    showSessionSummary
      ? React.createElement(SessionSummaryDialog, {
          controller,
          t,
          targetArchived: controller.targetArchived,
          onUnarchiveTarget: () => {
            const quarter = controller.targetArchivedQuarter()
            if (quarter !== undefined) void controller.unarchiveQuarter(quarter.label)
          },
          onClose: () => setShowSessionSummary(false),
        })
      : null,

    // ── Delete confirmation ──
    pendingDelete !== null
      ? React.createElement(ConfirmDialog, {
          message: t('confirmDeleteText'),
          confirmLabel: t('deleteEntry'),
          cancelLabel: t('cancel'),
          busy: view.busy,
          onCancel: () => setPendingDelete(null),
          onConfirm: () => {
            const target = pendingDelete
            setPendingDelete(null)
            void controller.deleteCard(target)
          },
        })
      : null,

    // ── First-use guide ──
    // Last, so an automatically opened guide sits above whatever the board was
    // already showing rather than behind it.
    guideSteps !== null
      ? React.createElement(MemoGuide, { t, steps: guideSteps, onClose: closeGuide })
      : null,
  )
}

/** Where the portalled model menu sits, in viewport coordinates. */
interface MenuBox {
  /** Left edge, clamped so the menu never leaves the viewport. */
  readonly left: number
  /** Width cap for this placement, so the card cannot run off either edge. */
  readonly maxWidth: number
  /** Height cap for the open menu, so a long provider list scrolls inside it. */
  readonly maxHeight: number
  /** Distance from the viewport top, or null when the menu opens upwards. */
  readonly top: number | null
  /** Distance from the viewport bottom, used only when the menu opens upwards. */
  readonly bottom: number
}

/**
 * Measure where the model menu should sit for the caret's current rect.
 *
 * The menu is portalled to the document body, so the panel's scroll box and the
 * sidebar column no longer clip it. It grows towards whichever side of the
 * caret has more room and caps its own width to that room, like the shell's
 * model picker caps to the viewport; the cap is what keeps a long model name
 * inside a 380px sidebar instead of pushing the card off screen.
 *
 * It opens downwards by default and flips above the caret when the controls sit
 * near the bottom of a short viewport, which is the case in a 380px sidebar with
 * a result card open.
 */
function placeMenu(anchor: HTMLElement): MenuBox {
  const rect = anchor.getBoundingClientRect()
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const roomRight = viewportWidth - rect.left - 8
  const roomLeft = rect.right - 8
  const opensRight = roomRight >= roomLeft
  const maxWidth = Math.max(160, Math.min(420, opensRight ? roomRight : roomLeft))
  const left = opensRight
    ? Math.min(rect.left, viewportWidth - maxWidth - 8)
    : Math.max(8, rect.right - maxWidth)
  const below = viewportHeight - rect.bottom - 8
  const above = rect.top - 8
  const opensUp = below < 200 && above > below
  const room = opensUp ? above : below
  return {
    left,
    maxWidth,
    maxHeight: Math.max(120, Math.min(360, room)),
    top: opensUp ? null : rect.bottom + 6,
    bottom: opensUp ? viewportHeight - rect.top + 6 : 0,
  }
}

/** The trailing mark of the selected route, matching the shell's model picker. */
const MENU_CHECK: React.ReactElement = React.createElement('svg', {
  width: 14,
  height: 14,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': 'true',
}, React.createElement('path', { d: 'M3.5 8.5l3 3 6-7' }))

/**
 * One row of the model menu: the label takes the free width and ellipsises, the
 * check sits at the trailing edge only for the route in effect.
 */
function menuRow(key: string, label: string, checked: boolean, onSelect: () => void): React.ReactElement {
  return React.createElement('button', {
    key,
    type: 'button',
    role: 'menuitemradio',
    className: 'dsh-memo-menuItem',
    'aria-checked': checked ? 'true' : 'false',
    onClick: onSelect,
  },
  React.createElement('span', { className: 'dsh-memo-menuLabel' }, label),
  React.createElement('span', { className: 'dsh-memo-menuCheck', 'aria-hidden': 'true' },
    checked ? MENU_CHECK : null))
}


/** Props of {@link ModelSplitButton}. */
interface ModelSplitButtonProps {
  /** The controller that records and applies the chosen route. */
  readonly controller: MemoController
  /** The current board state. */
  readonly view: MemoViewState
  /** Locale lookup. */
  readonly t: (key: MemoKey) => string
  /** Runs the analysis the primary half of the button stands for. */
  readonly onAnalyze: () => void
}

/**
 * The analysis action with the model it will use attached to it.
 *
 * One button with two hit areas, split by a hairline: the left runs the action,
 * the right offers the routes it could use. Keeping the choice in a separate
 * control made it look unrelated to the action it governs.
 *
 * The route in effect is on the caret's tooltip rather than beside the button:
 * following the deployment's default is the ordinary case, and a permanent label
 * for it would spend the toolbar's width on the expected answer. Which model
 * actually answered is still stated on the result card.
 *
 * The menu lists every provider the *host* reported. A browser can enumerate
 * neither providers nor their models, and inventing one is the defect that once
 * made every analysis call fail, so a selection here is always picked from the
 * deployment's own registry — never typed, guessed, or hardcoded.
 */
function ModelSplitButton({ controller, view, t, onAnalyze }: ModelSplitButtonProps): React.ReactElement {
  const [open, setOpen] = React.useState(false)
  const [menuBox, setMenuBox] = React.useState<MenuBox | null>(null)
  const caret = React.useRef<HTMLButtonElement | null>(null)
  const menu = React.useRef<HTMLDivElement | null>(null)

  const choice = view.modelChoice
  const defaultLabel = routeSummary(view.routeProvider, view.routeModel, t('noModelRoute'))
  const effectiveLabel = choice === undefined
    ? defaultLabel
    : routeSummary(choice.provider, choice.model, choice.model)
  // "The registry could not be read" and "the deployment registered nothing" are
  // both unswitchable, but only the first has a reason worth showing.
  const switchable = view.providers.length > 0

  // A menu that closes only by picking an item is a trap, so a press anywhere
  // else and Escape both close it and hand focus back to the control that
  // opened it.
  React.useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Node | null
      if (target !== null && (menu.current?.contains(target) === true || caret.current?.contains(target) === true)) {
        return
      }
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      setOpen(false)
      caret.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  // The menu is fixed to the viewport, so it follows the caret while the panel
  // or the page scrolls, and when the window changes size. Capture catches the
  // panel's own scroll, which does not bubble to the window.
  React.useLayoutEffect(() => {
    if (!open) return undefined
    const place = (): void => {
      if (caret.current !== null) setMenuBox(placeMenu(caret.current))
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  // Focus lands on the current choice, so a keyboard user opens the menu on the
  // answer to "which model is this?" instead of at its top.
  React.useEffect(() => {
    if (!open) return undefined
    const checked = menu.current?.querySelector<HTMLButtonElement>('[role="menuitemradio"][aria-checked="true"]')
    const target = checked ?? menu.current?.querySelector<HTMLButtonElement>('[role="menuitemradio"]')
    target?.focus()
    return undefined
  }, [open])

  const choose = (next: MemoModelChoice | undefined): void => {
    controller.selectModel(next)
    setOpen(false)
    caret.current?.focus()
  }

  const onMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return
    const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])
    if (items.length === 0) return
    event.preventDefault()
    const active = items.findIndex(item => item === document.activeElement)
    const next = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? items.length - 1
        : event.key === 'ArrowDown'
          ? (active + 1) % items.length
          : (active <= 0 ? items.length - 1 : active - 1)
    items[next]?.focus()
  }

  const items: React.ReactElement[] = [
    menuRow('follow-default', `${t('followDefault')} (${defaultLabel})`, choice === undefined, () => choose(undefined)),
  ]
  for (const provider of view.providers) {
    items.push(React.createElement('div', {
      key: `provider:${provider.id}`,
      role: 'presentation',
      className: 'dsh-memo-menuGroup',
    }, provider.name.length > 0 ? provider.name : provider.id))
    // A pinned model the catalog no longer lists stays offered: declaring a
    // choice invalid would silently change which model answers.
    const models = [...provider.models, ...pinnedModel(provider, view)]
    if (models.length === 0) {
      // A provider that could not be read stays visible with its reason. Hiding
      // it would read as "this provider is gone", which is a different claim.
      items.push(React.createElement('div', {
        key: `empty:${provider.id}`,
        className: 'dsh-memo-menuNote',
      }, provider.error ?? t('providerEmpty')))
      continue
    }
    for (const model of models) {
      const selected = choice !== undefined && choice.provider === provider.id && choice.model === model.id
      items.push(menuRow(
        `model:${provider.id}:${model.id}`,
        modelLabel(model),
        selected,
        () => choose({ provider: provider.id, model: model.id }),
      ))
    }
  }

  // The menu is fixed to the viewport, so its box is chosen at open time and on
  // every scroll/resize; the style is null only for the frame before that.
  const menuStyle: React.CSSProperties | undefined = menuBox === null
    ? undefined
    : menuBox.top === null
      ? { left: menuBox.left, maxWidth: menuBox.maxWidth, maxHeight: menuBox.maxHeight, bottom: menuBox.bottom }
      : { left: menuBox.left, maxWidth: menuBox.maxWidth, maxHeight: menuBox.maxHeight, top: menuBox.top }

  return React.createElement('div', { className: 'dsh-memo-split' },
    React.createElement('button', {
      type: 'button',
      className: 'dsh-memo-btn dsh-memo-splitRun',
      disabled: view.busy,
      onClick: onAnalyze,
    }, t('analyze')),
    React.createElement('button', {
      ref: caret,
      type: 'button',
      className: 'dsh-memo-btn dsh-memo-splitCaret',
      disabled: view.busy || !switchable,
      'aria-haspopup': 'menu',
      'aria-expanded': open ? 'true' : 'false',
      'aria-label': t('modelLabel'),
      // The route in effect is a tooltip rather than a caption: following the
      // deployment's default is the normal case, so it needs no permanent label.
      title: switchable ? effectiveLabel : (view.catalogError ?? t('noModelRoute')),
      onClick: () => {
        if (open) {
          setOpen(false)
          return
        }
        // Measure before the first render, so the menu never flashes at 0,0.
        if (caret.current !== null) setMenuBox(placeMenu(caret.current))
        setOpen(true)
      },
    }, '\u25be'),
    open && switchable && menuBox !== null
      ? createPortal(React.createElement('div', {
          ref: menu,
          className: 'dsh-memo-menu',
          role: 'menu',
          'aria-label': t('modelLabel'),
          onKeyDown: onMenuKeyDown,
          style: menuStyle,
        }, ...items), document.body)
      : null,
    switchable
      ? null
      : React.createElement('span', { className: 'dsh-memo-splitHint' },
          view.catalogError === undefined ? t('noModelRoute') : t('modelCatalogEmpty')),
  )
}

/** One card in the grid. */
function CardTile({
  card, t, copied, disabled, archived, newSessionBlocked, onOpen, onEdit, onCopy, onDelete, onUnarchive, onNewSession,
}: {
  card: MemoCard
  t: Translate
  copied: boolean
  disabled: boolean
  archived: boolean
  newSessionBlocked: NewSessionBlock | undefined
  onOpen: () => void
  onEdit: () => void
  onCopy: () => void
  onDelete: () => void
  onUnarchive: () => void
  onNewSession: () => void
}): React.ReactElement {
  return React.createElement('article', {
    className: 'dsh-memo-card',
    // Archived cards stay readable and stay openable; only what would change
    // the quarter is withheld.
    'data-archived': archived ? '' : undefined,
  },
    React.createElement('div', { className: 'dsh-memo-cardMain' },
      React.createElement('button', {
        type: 'button',
        className: 'dsh-memo-cardBody',
        onClick: onOpen,
        'aria-label': t('viewCard'),
      }, React.createElement('span', { className: 'dsh-memo-cardText' }, card.content)),
      React.createElement('div', { className: 'dsh-memo-cardMeta' },
        React.createElement('span', { className: 'dsh-memo-cardWeek' }, periodDisplay('week', card.weekId)),
        archived
          ? React.createElement('span', { className: 'dsh-memo-archivedTag' }, t('archivedTag'))
          : null,
        React.createElement('time', { className: 'dsh-memo-cardTime', dateTime: new Date(card.createdAt).toISOString() },
          new Date(card.createdAt).toLocaleString())),
    ),
    React.createElement('div', { className: 'dsh-memo-cardFoot' },
      React.createElement(CardAction, { tip: t('viewCard'), path: ICON.view, onClick: onOpen, disabled }),
      // The new session never writes to the card, so the archive does not
      // withhold it: archived cards stay readable and stay usable.
      React.createElement(CardAction, {
        key: 'session',
        tip: newSessionBlocked === undefined ? t('newSession') : newSessionBlockText(newSessionBlocked, t),
        label: t('newSession'),
        path: ICON.newSession,
        onClick: onNewSession,
        disabled: disabled || newSessionBlocked !== undefined,
      }),
      archived
        // The edit slot becomes the way out of the archive: an archived card has
        // nothing to edit, and delete/duplicate would change an archive the user
        // has declared closed.
        ? React.createElement(CardAction, { tip: t('unarchiveQuarter'), path: ICON.unarchive, onClick: onUnarchive, disabled })
        : [
            React.createElement(CardAction, { key: 'edit', tip: t('editEntry'), path: ICON.edit, onClick: onEdit, disabled }),
            React.createElement(CardAction, {
              key: 'copy',
              tip: copied ? t('copied') : t('duplicateEntry'),
              path: ICON.copy,
              onClick: onCopy,
              disabled,
            }),
            React.createElement(CardAction, { key: 'delete', tip: t('deleteEntry'), path: ICON.trash, onClick: onDelete, disabled, danger: true }),
          ],
    ),
  )
}

/** One icon-only card action with a tooltip. */
function CardAction({ tip, label, path, onClick, disabled, danger = false }: {
  tip: string
  /** Accessible name; defaults to the tooltip text. */
  label?: string
  path: string
  onClick: () => void
  disabled: boolean
  danger?: boolean
}): React.ReactElement {
  return React.createElement('button', {
    type: 'button',
    className: danger ? 'dsh-memo-iconBtn dsh-memo-iconBtn--danger' : 'dsh-memo-iconBtn',
    'data-tip': tip,
    'aria-label': label ?? tip,
    disabled,
    onClick,
  }, React.createElement(Icon, { path }))
}

/**
 * Close a modal when Escape is pressed.
 *
 * The cards and the toolbar all open a modal, and a modal that cannot be
 * dismissed from the keyboard traps anyone who reached it with Tab.
 * @param onClose - the dialog's own close action.
 */
function useDialogEscape(onClose: () => void): void {
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('keydown', onKeyDown) }
  }, [onClose])
}

/**
 * Keep keyboard focus inside an open dialog and hand it back on close.
 *
 * The overlay covers the board, but a plain Tab still walks into the buttons
 * behind it: the dialog never becomes the focus context on its own. This moves
 * focus onto the dialog when it opens, wraps Tab at the first and last control,
 * and restores the trigger when the dialog closes.
 * @param dialog - the dialog element that owns the focus ring.
 * @param initial - the control to focus first; the dialog itself by default.
 */
function useDialogFocus(
  dialog: React.RefObject<HTMLDivElement | null>,
  initial?: React.RefObject<HTMLElement | null>,
): void {
  React.useEffect(() => {
    const node = dialog.current
    if (node === null) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    // A collapsed group hides its rows with display:none, and those rows must
    // not join the ring. A document without layout (jsdom) reports no offset
    // parent for anything, so only apply the filter when layout exists.
    const laidOut = document.documentElement.clientWidth > 0
    /** The controls a Tab may reach, in document order. */
    const controls = (): HTMLElement[] => Array.from(node.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href]',
    )).filter(control => !laidOut || control.offsetParent !== null)
    ;(initial?.current ?? node).focus()
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Tab') return
      const list = controls()
      if (list.length === 0) { event.preventDefault(); return }
      const first = list[0]
      const last = list[list.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || active === node || !node.contains(active))) {
        event.preventDefault()
        last.focus()
        return
      }
      if (!event.shiftKey && (active === last || !node.contains(active))) {
        event.preventDefault()
        first.focus()
      }
    }
    node.addEventListener('keydown', onKeyDown)
    return () => {
      node.removeEventListener('keydown', onKeyDown)
      previous?.focus()
    }
  }, [dialog, initial])
}

/** Read-only detail dialog for one card. */
function DetailDialog({
  card, t, archived, onClose, onEdit, onUnarchive, onNewSession, newSessionBlocked, newSessionBusy,
}: {
  card: MemoCard
  t: Translate
  archived: boolean
  onClose: () => void
  onEdit: () => void
  onUnarchive: () => void
  onNewSession: () => void
  newSessionBlocked: NewSessionBlock | undefined
  newSessionBusy: boolean
}): React.ReactElement {
  const dialog = React.useRef<HTMLDivElement | null>(null)
  useDialogEscape(onClose)
  useDialogFocus(dialog)
  return React.createElement('div', { className: 'dsh-memo-overlay', role: 'presentation', onClick: onClose },
    React.createElement('div', {
      ref: dialog,
      tabIndex: -1,
      className: 'dsh-memo-dialog',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': t('viewCard'),
      onClick: (event: React.MouseEvent) => event.stopPropagation(),
    },
      React.createElement('h3', { className: 'dsh-memo-subtitle' }, t('viewCard')),
      React.createElement('div', { className: 'dsh-memo-cardMeta' },
        React.createElement('span', { className: 'dsh-memo-cardWeek' }, periodDisplay('week', card.weekId)),
        archived
          ? React.createElement('span', { className: 'dsh-memo-archivedTag' }, t('archivedTag'))
          : null,
        React.createElement('time', { dateTime: new Date(card.createdAt).toISOString() },
          new Date(card.createdAt).toLocaleString())),
      React.createElement('pre', { className: 'dsh-memo-pre' }, card.content),
      React.createElement('p', { className: 'dsh-memo-hint' },
        newSessionBlocked === undefined ? t('newSessionHint') : newSessionBlockText(newSessionBlocked, t)),
      React.createElement('div', { className: 'dsh-memo-actions' },
        // Same rule as the card's action row: an archived card has no edit slot,
        // it has a way out of the archive. Leaving an edit button here would put
        // editing back one click away from the button that was withheld.
        archived
          ? React.createElement('button', { type: 'button', className: 'dsh-memo-btn', onClick: onUnarchive }, t('unarchiveQuarter'))
          : React.createElement('button', { type: 'button', className: 'dsh-memo-btn', onClick: onEdit }, t('editEntry')),
        React.createElement('button', {
          type: 'button',
          className: 'dsh-memo-btn',
          disabled: newSessionBlocked !== undefined || newSessionBusy,
          onClick: onNewSession,
        }, t('newSession')),
        React.createElement('button', { type: 'button', className: 'dsh-memo-btn', onClick: onClose }, t('close'))),
    ))
}

/** Edit dialog for one card. */
function EditDialog({ text, busy, t, onChange, onCancel, onConfirm, onNewSession, newSessionBlocked }: {
  text: string
  busy: boolean
  t: Translate
  onChange: (text: string) => void
  onCancel: () => void
  onConfirm: () => void
  onNewSession: () => void
  newSessionBlocked: NewSessionBlock | undefined
}): React.ReactElement {
  const dialog = React.useRef<HTMLDivElement | null>(null)
  const field = React.useRef<HTMLTextAreaElement | null>(null)
  useDialogEscape(onCancel)
  useDialogFocus(dialog, field)
  return React.createElement('div', { className: 'dsh-memo-overlay', role: 'presentation' },
    React.createElement('div', {
      ref: dialog,
      tabIndex: -1,
      className: 'dsh-memo-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('editEntry'),
    },
      React.createElement('h3', { className: 'dsh-memo-subtitle' }, t('editEntry')),
      React.createElement('textarea', {
        ref: field,
        className: 'dsh-memo-input',
        value: text,
        'aria-label': t('editEntry'),
        disabled: busy,
        rows: 5,
        autoFocus: true,
        onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => onChange(event.target.value),
      }),
      React.createElement('p', { className: 'dsh-memo-hint' }, t('forceConfirmText')),
      React.createElement('p', { className: 'dsh-memo-hint' },
        newSessionBlocked === undefined ? t('newSessionHint') : newSessionBlockText(newSessionBlocked, t)),
      React.createElement('div', { className: 'dsh-memo-actions' },
        React.createElement('button', {
          type: 'button', className: 'dsh-memo-btn', disabled: busy || text.trim().length === 0, onClick: onConfirm,
        }, t('confirm')),
        // Saving the edited text is part of this action: a new session must
        // inherit exactly what the textarea shows, never a stale saved copy.
        React.createElement('button', {
          type: 'button',
          className: 'dsh-memo-btn',
          disabled: busy || newSessionBlocked !== undefined,
          onClick: onNewSession,
        }, t('newSession')),
        React.createElement('button', { type: 'button', className: 'dsh-memo-btn', onClick: onCancel }, t('cancel'))),
    ))
}

/** Generic confirmation dialog. */
function ConfirmDialog({ message, confirmLabel, cancelLabel, busy, onCancel, onConfirm }: {
  message: string
  confirmLabel: string
  cancelLabel: string
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}): React.ReactElement {
  const dialog = React.useRef<HTMLDivElement | null>(null)
  const cancel = React.useRef<HTMLButtonElement | null>(null)
  useDialogEscape(onCancel)
  // A destructive confirm opens with focus on the way out, not on the action.
  useDialogFocus(dialog, cancel)
  return React.createElement('div', { className: 'dsh-memo-overlay', role: 'presentation' },
    React.createElement('div', {
      ref: dialog,
      tabIndex: -1,
      className: 'dsh-memo-dialog', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': confirmLabel,
    },
      React.createElement('p', { className: 'dsh-memo-hint' }, message),
      React.createElement('div', { className: 'dsh-memo-actions' },
        React.createElement('button', {
          type: 'button', className: 'dsh-memo-btn dsh-memo-btn--danger', disabled: busy, onClick: onConfirm,
        }, confirmLabel),
        React.createElement('button', {
          ref: cancel, type: 'button', className: 'dsh-memo-btn', onClick: onCancel,
        }, cancelLabel)),
    ))
}

/** Props of {@link NewSessionDialog}. */
interface NewSessionDialogProps {
  /** Locale lookup. */
  readonly t: Translate
  /** Registered workspaces in the shell's order. */
  readonly workspaces: readonly NewSessionWorkspace[]
  /** Workspace highlighted first, when the remembered one is still present. */
  readonly initialWorkspaceId: string | undefined
  /** Whether a creation is in flight. */
  readonly busy: boolean
  /** Why the last attempt failed; shown inside the dialog. */
  readonly error: string | null
  /** Dismiss the dialog; ignored while a creation is in flight. */
  readonly onCancel: () => void
  /** Confirm the highlighted workspace. */
  readonly onConfirm: (workspaceId: string) => void
}

/**
 * Single-select workspace picker for a memo card's new Session.
 *
 * The shell's Workspaces list is the only source. Rows keep the shell's order
 * and show both title and path; the search field filters either. Focus stays
 * in the search field, Arrow Up/Down move the highlight, and Enter or the
 * primary button confirms it. Confirming is always explicit: the remembered
 * workspace is only the initial highlight.
 */
function NewSessionDialog({
  t,
  workspaces,
  initialWorkspaceId,
  busy,
  error,
  onCancel,
  onConfirm,
}: NewSessionDialogProps): React.ReactElement {
  const dialog = React.useRef<HTMLDivElement | null>(null)
  const search = React.useRef<HTMLInputElement | null>(null)
  const [query, setQuery] = React.useState('')
  const [selectedId, setSelectedId] = React.useState<string>(() => {
    if (initialWorkspaceId !== undefined && workspaces.some(item => item.workspaceId === initialWorkspaceId)) {
      return initialWorkspaceId
    }
    return workspaces[0]?.workspaceId ?? ''
  })
  const titleId = React.useId()
  const hintId = React.useId()
  const listId = React.useId()

  useDialogEscape(() => { if (!busy) onCancel() })
  useDialogFocus(dialog, search)

  // A workspace can disappear from the shell while the dialog is open. Keep
  // the highlight on a row that still exists rather than confirm a stale id.
  React.useEffect(() => {
    if (workspaces.length === 0) return
    if (workspaces.some(item => item.workspaceId === selectedId)) return
    setSelectedId(workspaces[0].workspaceId)
  }, [workspaces, selectedId])

  const filtered = filterNewSessionWorkspaces(workspaces, query)
  const selectedIndex = filtered.findIndex(item => item.workspaceId === selectedId)
  const selected = selectedIndex >= 0 ? filtered[selectedIndex] : undefined

  // A highlighted row scrolled out of view would make the keyboard move look
  // like it did nothing.
  React.useEffect(() => {
    if (selectedIndex < 0 || dialog.current === null) return
    const node = dialog.current.querySelector<HTMLElement>('[data-selected]')
    if (node !== null && typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'nearest' })
  }, [selectedIndex, query])

  const select = (index: number): void => {
    if (filtered.length === 0) return
    setSelectedId(filtered[(index + filtered.length) % filtered.length].workspaceId)
  }

  const changeQuery = (value: string): void => {
    setQuery(value)
    const next = filterNewSessionWorkspaces(workspaces, value)
    // Typing past the highlighted row should leave a row ready to confirm,
    // not a stale id the list no longer shows.
    if (next.length > 0 && !next.some(item => item.workspaceId === selectedId)) {
      setSelectedId(next[0].workspaceId)
    }
  }

  const cancel = (): void => { if (!busy) onCancel() }
  const confirm = (): void => {
    if (busy || selected === undefined) return
    onConfirm(selected.workspaceId)
  }

  return React.createElement('div', { className: 'dsh-memo-overlay', role: 'presentation' },
    React.createElement('div', {
      ref: dialog,
      tabIndex: -1,
      className: 'dsh-memo-dialog dsh-memo-newSessionDialog',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': titleId,
      'aria-describedby': hintId,
    },
      React.createElement('div', { className: 'dsh-memo-dialogHead' },
        React.createElement('h3', { id: titleId, className: 'dsh-memo-dialogTitle' }, t('newSession')),
        React.createElement('button', {
          type: 'button',
          className: 'dsh-memo-iconBtn dsh-memo-dialogClose',
          'aria-label': t('close'),
          title: t('close'),
          'data-tip': t('close'),
          disabled: busy,
          onClick: cancel,
        }, React.createElement(Icon, { path: ICON.close }))),
      React.createElement('p', { id: hintId, className: 'dsh-memo-hint' }, t('newSessionPickHint')),
      React.createElement('input', {
        ref: search,
        type: 'search',
        className: 'dsh-memo-input dsh-memo-newSessionSearch',
        value: query,
        placeholder: t('newSessionSearch'),
        'aria-label': t('newSessionSearch'),
        'aria-controls': filtered.length === 0 ? undefined : listId,
        'aria-activedescendant': selected === undefined ? undefined : `${listId}-${selectedIndex}`,
        disabled: busy,
        onChange: (event: React.ChangeEvent<HTMLInputElement>) => changeQuery(event.target.value),
        onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            select(selectedIndex < 0 ? 0 : selectedIndex + 1)
          } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            select(selectedIndex < 0 ? filtered.length - 1 : selectedIndex - 1)
          } else if (event.key === 'Home') {
            event.preventDefault()
            select(0)
          } else if (event.key === 'End') {
            event.preventDefault()
            select(filtered.length - 1)
          } else if (event.key === 'Enter') {
            event.preventDefault()
            confirm()
          }
        },
      }),
      filtered.length === 0
        ? React.createElement('div', { className: 'dsh-memo-empty' }, t('newSessionNoMatch'))
        : React.createElement('div', {
            id: listId,
            className: 'dsh-memo-newSessionList',
            role: 'listbox',
            'aria-label': t('newSessionWorkspaces'),
          },
            ...filtered.map((item, index) => React.createElement('div', {
              key: item.workspaceId,
              id: `${listId}-${index}`,
              role: 'option',
              'aria-selected': index === selectedIndex,
              className: 'dsh-memo-newSessionRow',
              'data-selected': index === selectedIndex ? '' : undefined,
              onClick: () => { if (!busy) setSelectedId(item.workspaceId) },
            },
              React.createElement('span', { className: 'dsh-memo-sessionMain' },
                React.createElement('span', { className: 'dsh-memo-sessionTitle' }, item.title),
                React.createElement('span', { className: 'dsh-memo-sessionMeta' }, item.path))))),
      error !== null
        ? React.createElement('div', { className: 'dsh-memo-error', role: 'alert' }, error)
        : null,
      React.createElement('div', { className: 'dsh-memo-dialogFoot' },
        React.createElement('span', { className: 'dsh-memo-footNote' }, selected === undefined ? '' : selected.title),
        React.createElement('button', {
          type: 'button', className: 'dsh-memo-btn', disabled: busy, onClick: cancel,
        }, t('cancel')),
        React.createElement('button', {
          type: 'button', className: 'dsh-memo-btn dsh-memo-btn--primary', disabled: busy || selected === undefined, onClick: confirm,
        }, busy ? t('newSessionCreating') : t('newSessionCreate')))),
  )
}

/** Props of {@link NewSessionErrorDialog}. */
interface NewSessionErrorDialogProps {
  /** Locale lookup. */
  readonly t: Translate
  /** The host's failure message. */
  readonly message: string
  /** Whether the retry is in flight. */
  readonly busy: boolean
  /** Dismiss the dialog; ignored while a retry is in flight. */
  readonly onClose: () => void
  /** Retry the creation in the same workspace. */
  readonly onRetry: () => void
}

/**
 * The error after a single-workspace direct creation fails.
 *
 * There was no picker to return to, so the message needs a surface of its own;
 * retry repeats the same workspace, close leaves the card untouched. Focus
 * starts on the way out, like every other alert on this board.
 */
function NewSessionErrorDialog({ t, message, busy, onClose, onRetry }: NewSessionErrorDialogProps): React.ReactElement {
  const dialog = React.useRef<HTMLDivElement | null>(null)
  const close = React.useRef<HTMLButtonElement | null>(null)
  useDialogEscape(() => { if (!busy) onClose() })
  useDialogFocus(dialog, close)
  return React.createElement('div', { className: 'dsh-memo-overlay', role: 'presentation' },
    React.createElement('div', {
      ref: dialog,
      tabIndex: -1,
      className: 'dsh-memo-dialog',
      role: 'alertdialog',
      'aria-modal': 'true',
      'aria-label': t('newSessionFailed'),
    },
      React.createElement('h3', { className: 'dsh-memo-subtitle' }, t('newSessionFailed')),
      React.createElement('p', { className: 'dsh-memo-hint' }, message),
      React.createElement('div', { className: 'dsh-memo-actions' },
        React.createElement('button', {
          type: 'button', className: 'dsh-memo-btn dsh-memo-btn--primary', disabled: busy, onClick: onRetry,
        }, busy ? t('newSessionCreating') : t('newSessionRetry')),
        React.createElement('button', {
          ref: close, type: 'button', className: 'dsh-memo-btn', disabled: busy, onClick: onClose,
        }, t('close')))))
}

/** Props of {@link SessionSummaryDialog}. */
interface SessionSummaryDialogProps {
  /** The controller that loads sessions and runs the summaries. */
  readonly controller: MemoController
  /** Locale lookup. */
  readonly t: Translate
  /** Whether the week the summary would be written to is archived. */
  readonly targetArchived: boolean
  /** Unarchive the target week's quarter. */
  readonly onUnarchiveTarget: () => void
  /** Close the dialog. */
  readonly onClose: () => void
}

/**
 * Picker for the sessions to summarize.
 *
 * The list is loaded when the dialog opens rather than with the board, because
 * most visitors never open it and the archive can change between visits. Sessions
 * already summarized into the target week are marked and unselectable, which is
 * the client half of the host's duplicate guard: the reason is visible before the
 * request, not after it is refused.
 */
function SessionSummaryDialog({
  controller,
  t,
  targetArchived,
  onUnarchiveTarget,
  onClose,
}: SessionSummaryDialogProps): React.ReactElement {
  const [status, setStatus] = React.useState<'loading' | 'ready' | 'error'>('loading')
  const [sessions, setSessions] = React.useState<readonly MemoArchivedSession[]>([])
  const [workspaces, setWorkspaces] = React.useState<readonly MemoArchivedWorkspace[]>([])
  const [maxSessions, setMaxSessions] = React.useState(0)
  const [targetWeekId, setTargetWeekId] = React.useState('')
  const [maxChars, setMaxChars] = React.useState(0)
  const [maxCharsLimit, setMaxCharsLimit] = React.useState(2000)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [selected, setSelected] = React.useState<readonly string[]>([])
  const [submitting, setSubmitting] = React.useState(false)
  const [refreshing, setRefreshing] = React.useState(false)
  const [runError, setRunError] = React.useState<string | null>(null)
  const [written, setWritten] = React.useState(0)
  const [failures, setFailures] = React.useState<readonly MemoSessionSummaryOutcome[] | null>(null)
  // The filters are a view of one already-loaded list, so typing or switching a
  // project never re-reads the archive.
  const [query, setQuery] = React.useState('')
  const [workspaceId, setWorkspaceId] = React.useState('')
  const [range, setRange] = React.useState<SessionRange>('all')
  // Collapsed groups are held by key rather than by index: the filter changes
  // which groups exist, and a re-render must not expand one the user closed.
  const [collapsed, setCollapsed] = React.useState<readonly string[]>([])

  const mounted = React.useRef(true)
  React.useEffect(() => () => { mounted.current = false }, [])

  /** Publish one successful list read. */
  const applyList = React.useCallback((result: MemoListArchivedSessionsValue): void => {
    setSessions(result.sessions)
    setWorkspaces(result.workspaces ?? [])
    setMaxSessions(result.maxSessions)
    setMaxChars(result.summaryMaxChars)
    setMaxCharsLimit(result.summaryMaxCharsLimit)
    setTargetWeekId(controller.targetWeek ?? result.currentWeekId)
    setStatus('ready')
  }, [controller])

  /** Read the archive once, publishing either the list or why it failed. */
  const load = React.useCallback(async (): Promise<boolean> => {
    const result = await controller.loadArchivedSessions()
    if (!mounted.current) return false
    if ('error' in result) {
      setStatus('error')
      setLoadError(result.error)
      return false
    }
    applyList(result)
    return true
  }, [applyList, controller])

  React.useEffect(() => { void load() }, [load])

  /** Re-read the archive in place, so an archive change needs no reopen. */
  const refresh = async (): Promise<void> => {
    if (refreshing) return
    setRefreshing(true)
    await load()
    if (mounted.current) setRefreshing(false)
  }

  /** A session already summarized into the week this request would write to. */
  const summarizedHere = (session: MemoArchivedSession): boolean =>
    targetWeekId.length > 0 && session.summarizedWeekIds.includes(targetWeekId)

  const filtered = React.useMemo(
    () => filterArchivedSessions(sessions, { query, workspaceId, range }),
    [sessions, query, workspaceId, range],
  )
  const groups = React.useMemo(
    () => groupArchivedSessions(filtered, workspaces),
    [filtered, workspaces],
  )
  /** Whether some archived session belongs to no workspace, so the filter offers that bucket. */
  const offersUngrouped = sessions.some(session => session.workspaceId === undefined)

  const eligible = filtered.filter(session => !summarizedHere(session))

  const toggle = (sessionId: string): void => {
    setSelected(current => current.includes(sessionId)
      ? current.filter(id => id !== sessionId)
      : [...current, sessionId])
  }

  const selectAll = (): void => {
    setSelected(eligible.slice(0, maxSessions).map(session => session.sessionId))
  }

  /** Whether every visible group is collapsed, so one control can flip them all. */
  const allCollapsed = groups.length > 0 && groups.every(group => collapsed.includes(group.key))

  /** Flip one group's expanded state. */
  const toggleGroupOpen = (key: string): void => {
    setCollapsed(current => current.includes(key)
      ? current.filter(entry => entry !== key)
      : [...current, key])
  }

  /** Expand every group, or collapse them all when nothing is left open. */
  const toggleAllGroups = (): void => {
    setCollapsed(allCollapsed ? [] : groups.map(group => group.key))
  }

  const submit = async (): Promise<void> => {
    if (selected.length === 0) {
      setRunError(t('sessionSummaryNoSelection'))
      return
    }
    setSubmitting(true)
    setRunError(null)
    setFailures(null)
    const result = await controller.summarizeSessions(selected, maxChars)
    setSubmitting(false)
    if ('error' in result) {
      setRunError(result.error)
      return
    }
    const failed = result.outcomes.filter(outcome => outcome.error !== undefined)
    setWritten(result.outcomes.length - failed.length)
    setSelected([])
    // Refresh the picker so rows written by this call now show their badge: a
    // partial failure keeps the dialog open, and a stale list would invite a
    // second request the host would refuse as a duplicate.
    const reloaded = await controller.loadArchivedSessions()
    if (!('error' in reloaded)) applyList(reloaded)
    // All succeeded: the board is already showing the target week, so the
    // dialog's work is done. Partial failures stay on screen with their reasons.
    if (failed.length === 0) {
      onClose()
      return
    }
    setFailures(failed)
  }

  useDialogEscape(onClose)
  const dialog = React.useRef<HTMLDivElement | null>(null)
  const titleId = React.useId()
  const hintId = React.useId()
  useDialogFocus(dialog)

  return React.createElement('div', { className: 'dsh-memo-overlay', role: 'presentation' },
    React.createElement('div', {
      ref: dialog,
      tabIndex: -1,
      className: 'dsh-memo-dialog dsh-memo-dialog--wide',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': titleId,
      'aria-describedby': hintId,
    },
      React.createElement('div', { className: 'dsh-memo-dialogHead' },
        React.createElement('h3', {
          id: titleId, className: 'dsh-memo-dialogTitle',
        }, t('sessionSummaryTitle')),
        React.createElement('button', {
          type: 'button',
          className: 'dsh-memo-iconBtn dsh-memo-dialogClose',
          'aria-label': t('close'),
          title: t('close'),
          'data-tip': t('close'),
          disabled: submitting,
          onClick: onClose,
        }, React.createElement(Icon, { path: ICON.close }))),
      React.createElement('p', { id: hintId, className: 'dsh-memo-hint' }, t('sessionSummaryHint')),

      status === 'loading'
        ? React.createElement('div', { className: 'dsh-memo-empty' }, t('loading'))
        : null,
      status === 'error'
        ? React.createElement('div', { className: 'dsh-memo-error', role: 'alert' },
            `${t('sessionSummaryLoadFailed')}: ${loadError ?? ''}`)
        : null,

      status === 'ready'
        ? React.createElement(React.Fragment, null,
            React.createElement('div', { className: 'dsh-memo-sessionFacts' },
              React.createElement('span', null,
                `${t('sessionSummaryTarget')}: ${targetWeekId.length > 0 ? periodDisplay('week', targetWeekId) : '—'}`),
              React.createElement('span', null, `${t('sessionSummaryLimit')}: ${maxSessions}`),
              React.createElement('label', { className: 'dsh-memo-sessionLength' },
                `${t('sessionSummaryLength')}:`,
                React.createElement('input', {
                  type: 'number',
                  className: 'dsh-memo-lengthInput',
                  min: 100,
                  max: maxCharsLimit,
                  step: 50,
                  value: maxChars,
                  disabled: submitting || targetArchived,
                  'aria-label': t('sessionSummaryLength'),
                  onChange: event => {
                    const next = Number(event.target.value)
                    if (Number.isFinite(next)) setMaxChars(Math.round(next))
                  },
                }))),

            targetArchived
              ? React.createElement('div', { className: 'dsh-memo-archiveHint' },
                  React.createElement('span', null, t('sessionSummaryArchivedWeek')),
                  React.createElement('button', {
                    type: 'button', className: 'dsh-memo-btn', onClick: onUnarchiveTarget,
                  }, t('unarchiveQuarter')))
              : null,

            sessions.length === 0
              ? React.createElement('div', { className: 'dsh-memo-empty' }, t('sessionSummaryEmpty'))
              : React.createElement(React.Fragment, null,
                  React.createElement('div', { className: 'dsh-memo-sessionFilters' },
                    React.createElement('input', {
                      type: 'search',
                      className: 'dsh-memo-input dsh-memo-sessionSearch',
                      value: query,
                      placeholder: t('sessionSummarySearch'),
                      'aria-label': t('sessionSummarySearch'),
                      disabled: submitting,
                      onChange: event => setQuery(event.target.value),
                    }),
                    React.createElement('select', {
                      className: 'dsh-memo-sessionSelect',
                      value: workspaceId,
                      'aria-label': t('sessionSummaryAllProjects'),
                      disabled: submitting,
                      onChange: event => setWorkspaceId(event.target.value),
                    },
                      React.createElement('option', { value: '' }, t('sessionSummaryAllProjects')),
                      ...workspaces.map(workspace => React.createElement('option', {
                        key: workspace.id,
                        value: workspace.id,
                      }, workspace.title)),
                      offersUngrouped
                        ? React.createElement('option', { value: UNGROUPED_SESSION_KEY }, t('sessionSummaryUngrouped'))
                        : null),
                    React.createElement('select', {
                      className: 'dsh-memo-sessionSelect',
                      value: range,
                      'aria-label': t('sessionSummaryAllTime'),
                      disabled: submitting,
                      onChange: event => setRange(event.target.value as SessionRange),
                    },
                      ...SESSION_RANGES.map(entry => React.createElement('option', {
                        key: entry,
                        value: entry,
                      }, t(sessionRangeKey(entry))))),
                    React.createElement('button', {
                      type: 'button',
                      className: 'dsh-memo-btn dsh-memo-btn--quiet',
                      disabled: refreshing || submitting,
                      onClick: () => void refresh(),
                    }, refreshing ? t('sessionSummaryRefreshing') : t('sessionSummaryRefresh'))),
                  React.createElement('div', { className: 'dsh-memo-sessionFacts' },
                    React.createElement('span', null,
                      `${t('sessionSummaryFiltered')}: ${filtered.length} / ${sessions.length}`),
                    React.createElement('span', null,
                      `${t('sessionSummarySelectedCount')}: ${selected.length} / ${maxSessions}`)),
                  React.createElement('div', { className: 'dsh-memo-sessionTools' },
                    React.createElement('button', {
                      type: 'button',
                      className: 'dsh-memo-btn dsh-memo-btn--quiet',
                      disabled: submitting || targetArchived || eligible.length === 0,
                      onClick: selectAll,
                    }, t('sessionSummarySelectAll')),
                    React.createElement('button', {
                      type: 'button',
                      className: 'dsh-memo-btn dsh-memo-btn--quiet',
                      disabled: submitting || selected.length === 0,
                      onClick: () => setSelected([]),
                    }, t('sessionSummaryClearSelection')),
                    React.createElement('button', {
                      type: 'button',
                      className: 'dsh-memo-btn dsh-memo-btn--quiet',
                      disabled: submitting || groups.length === 0,
                      onClick: toggleAllGroups,
                    }, allCollapsed ? t('sessionSummaryExpandAll') : t('sessionSummaryCollapseAll'))),
                  filtered.length === 0
                    ? React.createElement('div', { className: 'dsh-memo-empty' }, t('sessionSummaryNoMatch'))
                    : React.createElement('div', { className: 'dsh-memo-sessionList' },
                        ...groups.map(group => {
                          // Only rows the target week has not already summarized can be
                          // chosen, so the group's own tri-state ignores the others.
                          const groupEligible = group.sessions
                            .filter(session => !summarizedHere(session))
                            .map(session => session.sessionId)
                          const state = groupSelection(selected, groupEligible)
                          const title = group.key === UNGROUPED_SESSION_KEY
                            ? t('sessionSummaryUngrouped')
                            : group.title
                          const open = !collapsed.includes(group.key)
                          const bodyId = `dsh-memo-sessionGroup-${group.key}`
                          return React.createElement('div', {
                            key: group.key,
                            className: 'dsh-memo-sessionGroup',
                          },
                            React.createElement('div', {
                              className: 'dsh-memo-sessionGroupHead',
                              title: group.path,
                            },
                              React.createElement('button', {
                                type: 'button',
                                className: 'dsh-memo-sessionGroupToggle',
                                'aria-expanded': open,
                                'aria-controls': bodyId,
                                onClick: () => { toggleGroupOpen(group.key) },
                              },
                                React.createElement('span', {
                                  className: 'dsh-memo-sessionGroupChevron',
                                  'data-collapsed': open ? undefined : '',
                                  'aria-hidden': 'true',
                                }, '▾'),
                                React.createElement('span', { className: 'dsh-memo-sessionGroupTitle' }, title),
                                React.createElement('span', { className: 'dsh-memo-sessionGroupCount' },
                                  String(group.sessions.length))),
                              React.createElement('input', {
                                type: 'checkbox',
                                className: 'dsh-memo-sessionGroupCheck',
                                checked: state === 'all',
                                ref: (node: HTMLInputElement | null) => {
                                  if (node !== null) node.indeterminate = state === 'some'
                                },
                                disabled: submitting || targetArchived || groupEligible.length === 0,
                                'aria-label': `${t('sessionSummarySelectGroup')}: ${title}`,
                                onChange: () => {
                                  setSelected(current => toggleGroupSelection(current, groupEligible, maxSessions))
                                },
                              })),
                            open
                              ? React.createElement('div', {
                                  className: 'dsh-memo-sessionGroupBody',
                                  id: bodyId,
                                },
                                  ...group.sessions.map(session => {
                                    const done = summarizedHere(session)
                                    const checked = selected.includes(session.sessionId)
                                    // The host caps one call, so the picker stops offering a
                                    // choice before the request can be refused for it.
                                    const disabled = submitting || targetArchived || done
                                      || (!checked && selected.length >= maxSessions)
                                    return React.createElement('label', {
                                      key: session.sessionId,
                                      className: 'dsh-memo-sessionRow',
                                      'data-summarized': done ? '' : undefined,
                                      'data-selected': checked ? '' : undefined,
                                    },
                                      React.createElement('input', {
                                        type: 'checkbox',
                                        checked,
                                        disabled,
                                        'aria-label': session.title,
                                        onChange: () => toggle(session.sessionId),
                                      }),
                                      React.createElement('span', { className: 'dsh-memo-sessionMain' },
                                        React.createElement('span', { className: 'dsh-memo-sessionTitle' }, session.title),
                                        React.createElement('span', { className: 'dsh-memo-sessionMeta' },
                                          session.createdAt > 0
                                            ? `${new Date(session.createdAt).toLocaleDateString()} · `
                                            : '',
                                          session.sessionId.slice(0, 8))),
                                      done
                                        ? React.createElement('span', { className: 'dsh-memo-archivedTag' }, t('sessionSummaryAlready'))
                                        : session.summarizedWeekIds.length > 0
                                          ? React.createElement('span', { className: 'dsh-memo-sessionTag' }, t('sessionSummaryOtherWeek'))
                                          : null)
                                  }))
                              : null)
                        }))),

            runError !== null
              ? React.createElement('div', { className: 'dsh-memo-error', role: 'alert' }, runError)
              : null,
            failures !== null
              ? React.createElement('div', { className: 'dsh-memo-result' },
                  React.createElement('h4', { className: 'dsh-memo-subtitle' },
                    `${t('sessionSummaryWritten')}: ${written}`),
                  React.createElement('ul', { className: 'dsh-memo-failureList' },
                    ...failures.map(outcome => React.createElement('li', { key: outcome.sessionId },
                      React.createElement('strong', null, outcome.title),
                      `: ${outcome.error?.message ?? t('sessionSummaryFailed')}`))))
              : null)
        : null,

      // The header close button is the single exit in every state: a failed list
      // load must not trap the user in a dialog whose only way out is the overlay.
      React.createElement('div', { className: 'dsh-memo-dialogFoot' },
        status === 'ready'
          ? React.createElement('span', { className: 'dsh-memo-footNote' },
              `${t('sessionSummarySelectedCount')}: ${selected.length} / ${maxSessions}`)
          : null,
        status === 'ready'
          ? React.createElement('button', {
              type: 'button',
              className: 'dsh-memo-btn dsh-memo-btn--primary',
              disabled: submitting || targetArchived || selected.length === 0,
              onClick: () => void submit(),
            }, submitting ? t('loading') : t('sessionSummaryStart'))
          : null),
    ))
}

/** Map a dimension to its locale key. */
function periodKey(period: string): MemoKey {
  if (period === 'week') return 'periodWeek'
  if (period === 'month') return 'periodMonth'
  if (period === 'quarter') return 'periodQuarter'
  return 'periodYear'
}

/** Map a picker time window to its locale key. */
function sessionRangeKey(range: SessionRange): MemoKey {
  switch (range) {
    case '7d': return 'sessionSummaryRange7d'
    case '30d': return 'sessionSummaryRange30d'
    case '90d': return 'sessionSummaryRange90d'
    case 'year': return 'sessionSummaryRangeYear'
    default: return 'sessionSummaryAllTime'
  }
}

/**
 * Render a route for display.
 * @param provider - the provider route key.
 * @param model - the model id.
 * @param fallback - text to use when either half is missing.
 * @returns `provider · model`, or the fallback.
 */
function routeSummary(provider: string, model: string, fallback: string): string {
  if (provider.length === 0 || model.length === 0) return fallback
  return `${provider} · ${model}`
}

/**
 * A label for one model entry.
 * @param model - the model entry to label.
 * @returns `name (id)`, or just the id when the provider names it nothing.
 */
function modelLabel(model: MemoModelInfo): string {
  return model.name.length > 0 ? `${model.name} (${model.id})` : model.id
}

/**
 * The pinned model as an entry, when the provider's catalog omits it.
 *
 * The pinned id has to stay selectable or the menu could not display the value
 * it is actually using. DSH calls its catalog advisory — an unlisted model is
 * not an invalid one — so absence must not silently drop the user's choice.
 *
 * @param provider - the provider whose group is being built.
 * @param view - the current board state.
 * @returns one entry to append, or none when the catalog already lists it.
 */
function pinnedModel(provider: MemoModelProvider, view: MemoViewState): MemoModelInfo[] {
  const choice = view.modelChoice
  if (choice === undefined || choice.provider !== provider.id) return []
  if (provider.models.some(model => model.id === choice.model)) return []
  return [{ id: choice.model, name: '' }]
}

/** Subscribe a component to the controller. */
function useView(controller: MemoController): MemoViewState {
  const [state, setState] = React.useState<MemoViewState>(controller.getSnapshot)
  React.useEffect(() => {
    setState(controller.getSnapshot())
    return controller.subscribe(() => setState(controller.getSnapshot()))
  }, [controller])
  return state
}
