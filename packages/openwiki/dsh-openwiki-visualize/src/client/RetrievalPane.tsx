/**
 * The knowledge retrieval view inside the OpenWiki pane.
 *
 * It is available only after the optional `@ltgz/dsh-openwiki-mcp` plugin is
 * installed and the current workspace's MCP server is connected. Until then it
 * shows a guide that can reveal the MCP plugin's own configuration pane.
 * Once ready, a search returns the ranked wiki sections first and an AI
 * interpretation streams above them.
 *
 * @module @zhangj1164/dsh-openwiki-visualize/client/RetrievalPane
 */

import * as React from 'react'
import type { OpenWikiTranslate } from './locales.ts'
import {
  failureText,
  readinessDetails,
  type OpenWikiRetrievalClient,
  type RetrievalFailure,
  type RetrievalHit,
  type RetrievalViewState,
} from './retrieval.ts'

/** How often the guide re-checks the MCP overview while it is visible. */
const READINESS_POLL_INTERVAL_MS = 3000

/** Props supplied by the enclosing OpenWiki pane. */
export interface RetrievalPaneProps {
  /** This pane's retrieval controller. */
  readonly retrieval: OpenWikiRetrievalClient
  /** Translate function bound to this plugin's namespace. */
  readonly t: OpenWikiTranslate
  /** Reveal the MCP plugin's configuration pane, when its client service exists. */
  readonly openMcpConfiguration?: () => boolean
  /** Switch to the reader and point it at this hit's page. */
  readonly onOpenPage: (page: string) => void
}

/** Subscribe a component to the retrieval controller's published state. */
function useRetrievalState(retrieval: OpenWikiRetrievalClient): RetrievalViewState {
  const [state, setState] = React.useState<RetrievalViewState>(() => retrieval.getSnapshot())
  React.useEffect(() => {
    setState(retrieval.getSnapshot())
    return retrieval.subscribe(() => { setState(retrieval.getSnapshot()) })
  }, [retrieval])
  return state
}

/** One plain toolbar button, matching the preview pane's existing style. */
function PaneButton({ label, onClick, brand = false, disabled = false }: {
  readonly label: string
  readonly onClick: () => void
  readonly brand?: boolean
  readonly disabled?: boolean
}): React.ReactElement {
  return (
    <button
      type="button"
      className="dsh-openwiki-button"
      {...(brand ? { 'data-variant': 'brand' } : {})}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  )
}

/**
 * Render answer text with clickable `[n]` citations that expand the matching
 * result. Numbers without a matching result stay as plain text.
 */
function AnswerText({ text, results, onCitation }: {
  readonly text: string
  readonly results: readonly RetrievalHit[]
  readonly onCitation: (hit: RetrievalHit) => void
}): React.ReactElement {
  const nodes: React.ReactNode[] = []
  const pattern = /\[(\d+)\]/gu
  let last = 0
  let match = pattern.exec(text)
  let key = 0
  while (match !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index))
    const index = Number(match[1])
    const hit = results[index - 1]
    if (hit !== undefined) {
      nodes.push(
        <button
          key={`cite-${key++}`}
          type="button"
          className="dsh-openwiki-cite"
          title={hit.title}
          aria-label={hit.title}
          onClick={() => { onCitation(hit) }}
        >
          [{index}]
        </button>,
      )
    } else {
      nodes.push(match[0])
    }
    last = match.index + match[0].length
    match = pattern.exec(text)
  }
  if (last < text.length) nodes.push(text.slice(last))
  return <p className="dsh-openwiki-answertext">{nodes}</p>
}

/** The streamed AI knowledge interpretation, placed above the ranked results. */
function AnswerBlock({ retrieval, state, t, onCitation }: {
  readonly retrieval: OpenWikiRetrievalClient
  readonly state: RetrievalViewState
  readonly t: OpenWikiTranslate
  readonly onCitation: (hit: RetrievalHit) => void
}): React.ReactElement | null {
  if (state.answerState === 'idle') return null
  const busy = state.answerState === 'starting' || state.answerState === 'running'
  const settled = state.answerState === 'done' || state.answerState === 'failed' || state.answerState === 'cancelled'
  return (
    <section className="dsh-openwiki-answer" aria-label={t('retrieval.answer.title')} aria-busy={busy}>
      <div className="dsh-openwiki-answerhead">
        <span className="dsh-openwiki-answertitle">{t('retrieval.answer.title')}</span>
        {state.answerState === 'starting' ? (
          <span className="dsh-openwiki-label">{t('retrieval.answer.starting')}</span>
        ) : null}
        {state.answerState === 'running' ? (
          <span className="dsh-openwiki-label">{t('retrieval.answer.running')}</span>
        ) : null}
        <span className="dsh-openwiki-spacer" />
        {state.answerState === 'running' ? (
          <PaneButton label={t('retrieval.answer.stop')} onClick={() => { void retrieval.stopAnswer() }} />
        ) : null}
        {settled ? (
          <PaneButton label={t('retrieval.answer.regenerate')} onClick={() => { void retrieval.regenerate() }} />
        ) : null}
      </div>
      {state.answerText.length > 0 ? (
        <AnswerText text={state.answerText} results={state.results} onCitation={onCitation} />
      ) : null}
      {state.answerState === 'failed' ? (
        <span className="dsh-openwiki-failure">
          {state.answerFailure === undefined
            ? t('retrieval.answer.failed')
            : failureText(state.answerFailure)}
        </span>
      ) : null}
      {state.answerState === 'cancelled' ? (
        <span className="dsh-openwiki-hint">{t('retrieval.answer.cancelled')}</span>
      ) : null}
    </section>
  )
}

/** One ranked hit with its inline, on-demand section read. */
function ResultItem({ retrieval, state, hit, index, t, onOpenPage }: {
  readonly retrieval: OpenWikiRetrievalClient
  readonly state: RetrievalViewState
  readonly hit: RetrievalHit
  readonly index: number
  readonly t: OpenWikiTranslate
  readonly onOpenPage: (page: string) => void
}): React.ReactElement {
  const expanded = state.expandedRef === hit.ref
  const id = `dsh-openwiki-hit-${index}`
  return (
    <li className="dsh-openwiki-result" id={id} data-expanded={expanded ? 'true' : undefined}>
      <button
        type="button"
        className="dsh-openwiki-hit"
        aria-expanded={expanded}
        onClick={() => { void retrieval.toggleHit(hit) }}
      >
        <span className="dsh-openwiki-hit-title">{hit.title}</span>
        {hit.section === undefined || hit.section.length === 0 ? null : (
          <span className="dsh-openwiki-hit-meta">{hit.section}</span>
        )}
        <span className="dsh-openwiki-hit-ref">{hit.page}#{hit.anchor}</span>
        {hit.snippet.length === 0 ? null : (
          <span className="dsh-openwiki-hit-snippet">{hit.snippet}</span>
        )}
      </button>
      {expanded ? (
        <div className="dsh-openwiki-hit-body">
          {state.readLoading ? (
            <span className="dsh-openwiki-label">{t('retrieval.read.loading')}</span>
          ) : null}
          {state.readError === undefined ? null : (
            <span className="dsh-openwiki-failure">{failureText(state.readError)}</span>
          )}
          {state.read === undefined ? null : state.read.sections.map((section, sectionIndex) => (
            <section key={`${section.section}-${sectionIndex}`} className="dsh-openwiki-section">
              <div className="dsh-openwiki-hit-meta">{section.section}</div>
              {section.content === undefined || section.content.length === 0 ? (
                <span className="dsh-openwiki-hint">{t('retrieval.read.missing')}</span>
              ) : (
                <p className="dsh-openwiki-readtext">{section.content}</p>
              )}
            </section>
          ))}
          <div className="dsh-openwiki-actions">
            <PaneButton
              label={t('retrieval.read.openInReader')}
              onClick={() => { onOpenPage(hit.page) }}
            />
          </div>
        </div>
      ) : null}
    </li>
  )
}

/** The guide shown while the MCP plugin is absent, disabled, or not configured. */
function Guide({ retrieval, state, t, openMcpConfiguration }: {
  readonly retrieval: OpenWikiRetrievalClient
  readonly state: RetrievalViewState
  readonly t: OpenWikiTranslate
  readonly openMcpConfiguration?: () => boolean
}): React.ReactElement {
  const [unavailable, setUnavailable] = React.useState(false)
  const workspace = state.overview?.workspace
  const details = workspace === undefined ? [] : readinessDetails(workspace)

  const handleOpen = (): void => {
    const opened = openMcpConfiguration?.() === true
    setUnavailable(!opened)
    if (!opened) void retrieval.refreshOverview()
  }

  return (
    <div className="dsh-openwiki-retrieval dsh-openwiki-guide">
      <span className="dsh-openwiki-empty-title">
        {state.phase === 'error' ? t('retrieval.error.title') : t('retrieval.guide.title')}
      </span>
      {state.phase === 'error' ? (
        <>
          <span className="dsh-openwiki-failure">{state.message ?? t('retrieval.error.generic')}</span>
          <span className="dsh-openwiki-label">{t('retrieval.error.dependency')}</span>
        </>
      ) : (
        <span className="dsh-openwiki-label">{t('retrieval.guide.body')}</span>
      )}
      {details.map(detail => (
        <span key={detail} className="dsh-openwiki-hint">{detail}</span>
      ))}
      <div className="dsh-openwiki-actions">
        <PaneButton brand label={t('retrieval.guide.open')} onClick={handleOpen} />
        <PaneButton label={t('retrieval.retry')} onClick={() => { void retrieval.refreshOverview() }} />
      </div>
      <span className="dsh-openwiki-hint">{t('retrieval.guide.auto')}</span>
      {unavailable ? (
        <span className="dsh-openwiki-failure">{t('retrieval.guide.fallback')}</span>
      ) : null}
    </div>
  )
}

/**
 * Render the retrieval view: readiness guide, search form, streamed answer,
 * and the ranked results in the order the MCP host returned them.
 * @param props - the retrieval controller, translations, and page opener.
 * @returns the retrieval view element.
 */
export function RetrievalPane({
  retrieval,
  t,
  openMcpConfiguration,
  onOpenPage,
}: RetrievalPaneProps): React.ReactElement {
  const state = useRetrievalState(retrieval)

  React.useEffect(() => {
    void retrieval.refreshOverview()
  }, [retrieval])

  // While the guide is visible, re-check the MCP readiness periodically, and
  // immediately when the pane regains focus or visibility.
  React.useEffect(() => {
    const refresh = (): void => {
      if (document.visibilityState !== 'hidden') void retrieval.refreshOverview()
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [retrieval])

  React.useEffect(() => {
    if (state.phase === 'ready') return
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') void retrieval.refreshOverview()
    }, READINESS_POLL_INTERVAL_MS)
    return () => { window.clearInterval(timer) }
  }, [retrieval, state.phase])

  // A failed search may mean the MCP server dropped out after the last
  // successful check. Re-read the overview so the guide can explain why.
  React.useEffect(() => {
    if (state.searchError !== undefined) void retrieval.refreshOverview()
  }, [retrieval, state.searchError])

  React.useEffect(() => {
    if (state.expandedRef === undefined) return
    const index = state.results.findIndex(hit => hit.ref === state.expandedRef)
    if (index < 0) return
    const element = document.getElementById(`dsh-openwiki-hit-${index}`)
    element?.scrollIntoView?.({ block: 'nearest' })
  }, [state.expandedRef, state.readLoading, state.results])

  if (state.phase === 'idle' || state.phase === 'checking') {
    return (
      <div className="dsh-openwiki-retrieval" role="status">
        <span className="dsh-openwiki-label">{t('retrieval.checking')}</span>
      </div>
    )
  }

  if (state.phase === 'error' || state.phase === 'not-ready') {
    return (
      <Guide
        retrieval={retrieval}
        state={state}
        t={t}
        {...(openMcpConfiguration === undefined ? {} : { openMcpConfiguration })}
      />
    )
  }

  const workspace = state.overview?.workspace ?? null
  const searching = state.searching

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (state.query.trim().length === 0) return
    void retrieval.refreshOverview()
    void retrieval.submit()
  }

  const handleCitation = (hit: RetrievalHit): void => {
    if (state.expandedRef !== hit.ref) void retrieval.toggleHit(hit)
  }

  const showNoResults = state.submittedQuery !== undefined
    && !searching
    && state.searchError === undefined
    && state.results.length === 0
    && state.workspaceChoices.length === 0

  return (
    <div className="dsh-openwiki-retrieval">
      {workspace === null ? null : (
        <span className="dsh-openwiki-scope" title={workspace.path}>
          {t('retrieval.scope', { workspace: workspace.title })}
        </span>
      )}
      <form className="dsh-openwiki-search" role="search" onSubmit={handleSubmit}>
        <input
          className="dsh-openwiki-input"
          type="search"
          value={state.query}
          placeholder={t('retrieval.search.placeholder')}
          aria-label={t('retrieval.search.label')}
          onChange={event => { retrieval.setQuery(event.currentTarget.value) }}
        />
        <button
          type="submit"
          className="dsh-openwiki-button"
          data-variant="brand"
          disabled={searching || state.query.trim().length === 0}
        >
          {searching ? t('retrieval.search.searching') : t('retrieval.search.submit')}
        </button>
      </form>

      {state.workspaceChoices.length > 0 ? (
        <section className="dsh-openwiki-choices" aria-label={t('retrieval.workspaceRequired')}>
          <span className="dsh-openwiki-label">{t('retrieval.workspaceRequired')}</span>
          <div className="dsh-openwiki-actions">
            {state.workspaceChoices.map(choice => (
              <PaneButton
                key={choice.id}
                label={choice.wikiCount === undefined
                  ? choice.name
                  : `${choice.name} · ${t('retrieval.workspace.wikiCount', { count: choice.wikiCount })}`}
                onClick={() => { void retrieval.chooseWorkspace(choice.id) }}
              />
            ))}
          </div>
        </section>
      ) : null}

      {state.searchError === undefined ? null : (
        <div className="dsh-openwiki-searcherror">
          <span className="dsh-openwiki-failure">{failureText(state.searchError)}</span>
          <PaneButton label={t('retrieval.retry')} onClick={() => { void retrieval.submit() }} />
        </div>
      )}

      {showNoResults ? (
        <p className="dsh-openwiki-hint" role="status">{t('retrieval.noResults')}</p>
      ) : null}

      <AnswerBlock retrieval={retrieval} state={state} t={t} onCitation={handleCitation} />

      {state.results.length === 0 ? null : (
        <ol className="dsh-openwiki-results" aria-label={t('retrieval.results.title')}>
          {state.results.map((hit, index) => (
            <ResultItem
              key={`${hit.ref}-${index}`}
              retrieval={retrieval}
              state={state}
              hit={hit}
              index={index}
              t={t}
              onOpenPage={onOpenPage}
            />
          ))}
        </ol>
      )}
    </div>
  )
}
