/**
 * The OpenWiki preview pane: a slim status bar above the embedded reader and
 * the knowledge-retrieval view.
 *
 * The reader itself is a sandboxed iframe pointed at the visualizer's loopback
 * URL. The openwiki server sends no `X-Frame-Options` and no `frame-ancestors`
 * directive, so a cross-origin embed is permitted; that is what makes this pane
 * possible without proxying the site through the DSH web server.
 *
 * The reader iframe stays mounted while the retrieval view is shown, so
 * switching views never loses its loaded page or scroll position. Selecting
 * "open this page in the reader" remounts the iframe at `#page=<id>`, which is
 * the only navigation hook the visualizer's page exposes.
 *
 * @module @zhangj1164/dsh-openwiki-visualize/client/Pane
 */

import * as React from 'react'
import type { OpenWikiClient, OpenWikiViewState } from './controller.ts'
import type { OpenWikiTranslate } from './locales.ts'
import { useOpenWikiState } from './hooks.ts'
import { OpenWikiRetrievalClient, readerPageId } from './retrieval.ts'
import { RetrievalPane } from './RetrievalPane.tsx'

/** Props the keyed `sidebar.right.pane.tab` seat supplies. */
export interface OpenWikiPaneProps {
  /** The shared data controller. */
  readonly client: OpenWikiClient
  /** Translate function bound to this plugin's namespace. */
  readonly t: OpenWikiTranslate
  /** Session whose workspace the retrieval view and MCP server resolve. */
  readonly sessionId?: string
  /**
   * Reveal the optional MCP plugin's configuration pane. Returns false when
   * that plugin is absent or does not expose the service.
   */
  readonly openMcpConfiguration?: () => boolean
}

/**
 * Why no reader can be shown yet, or `undefined` when one can.
 * @param state - the current view state.
 * @param t - the translate function.
 * @returns the user-facing reason, when there is one.
 */
function blockingReason(state: OpenWikiViewState, t: OpenWikiTranslate): string | undefined {
  const openwiki = state.environment?.openwiki
  if (openwiki !== undefined && !openwiki.found) return t('empty.noTool')
  if (openwiki !== undefined && !openwiki.meetsMinimum) {
    return t('empty.belowMinimum', { minimum: openwiki.minimumVersion })
  }
  if (state.workspace !== undefined && !state.workspace.hasWiki) return t('empty.noWiki')
  return undefined
}

/**
 * One toolbar button.
 * @param props - the label, the click handler, and an optional brand variant.
 * @returns the button element.
 */
function BarButton({ label, onClick, brand = false }: {
  readonly label: string
  readonly onClick: () => void
  readonly brand?: boolean
}): React.ReactElement {
  return (
    <button
      type="button"
      className="dsh-openwiki-button"
      {...(brand ? { 'data-variant': 'brand' } : {})}
      onClick={onClick}
    >
      {label}
    </button>
  )
}

/**
 * The version and update control group.
 * @param props - the controller, the state, and the translate function.
 * @returns the version readout plus its action.
 */
function VersionControls({ client, state, t }: {
  readonly client: OpenWikiClient
  readonly state: OpenWikiViewState
  readonly t: OpenWikiTranslate
}): React.ReactElement {
  const version = state.version
  const current = version?.current ?? ''

  return (
    <>
      {current.length > 0 ? (
        <span className="dsh-openwiki-label">{t('version.current', { version: current })}</span>
      ) : null}
      {version?.failure !== undefined ? (
        <span className="dsh-openwiki-failure">{version.failure.message}</span>
      ) : null}
      {state.checking ? (
        <span className="dsh-openwiki-label">{t('version.checking')}</span>
      ) : null}
      {state.updating ? (
        <span className="dsh-openwiki-label">{t('version.updating')}</span>
      ) : null}
      {!state.checking && !state.updating && version?.updateAvailable === true && version.latest !== undefined ? (
        <BarButton brand label={t('version.update', { version: version.latest })} onClick={() => { void client.update() }} />
      ) : null}
      {!state.checking && !state.updating && version !== undefined && !version.updateAvailable ? (
        <BarButton label={t('version.check')} onClick={() => { void client.checkUpdate() }} />
      ) : null}
    </>
  )
}

/**
 * Render the preview pane with its reader and retrieval views.
 * @param props - the controller, the translate function, and optional seat context.
 * @returns the pane element.
 */
export function OpenWikiPane({
  client,
  t,
  sessionId,
  openMcpConfiguration,
}: OpenWikiPaneProps): React.ReactElement {
  const state = useOpenWikiState(client)
  const [view, setView] = React.useState<'reader' | 'retrieval'>('reader')
  const [readerPage, setReaderPage] = React.useState<string | undefined>(undefined)

  React.useEffect(() => { void client.ensureLoaded() }, [client])

  const retrieval = React.useMemo(
    () => new OpenWikiRetrievalClient(client.rpc, sessionId === undefined ? {} : { sessionId }),
    [client.rpc, sessionId],
  )
  React.useEffect(() => () => { retrieval.dispose() }, [retrieval])

  const reason = blockingReason(state, t)
  const url = state.serve !== undefined && state.serve.running ? state.serve.url : undefined
  const pages = state.workspace?.pageCount
  const wikiPath = state.workspace?.wikiPath

  const dotState = state.starting
    ? 'starting'
    : url !== undefined ? 'running' : state.failure !== undefined ? 'error' : 'idle'
  const statusText = state.starting
    ? t('status.starting')
    : url !== undefined ? t('status.running') : t('status.stopped')

  const readerUrl = url === undefined || readerPage === undefined
    ? url
    : `${url}#page=${encodeURIComponent(readerPage)}`

  const openInReader = (page: string): void => {
    setReaderPage(readerPageId(page, state.workspace?.wikiPath))
    setView('reader')
    if (url === undefined) void client.start()
    else client.reload()
  }

  return (
    <div className="dsh-openwiki-pane">
      <div className="dsh-openwiki-bar">
        <span className="dsh-openwiki-dot" data-state={dotState} />
        <span className="dsh-openwiki-label">{statusText}</span>
        {pages === undefined ? null : (
          <span className="dsh-openwiki-label">{t('wiki.pages', { count: pages })}</span>
        )}
        {wikiPath === undefined ? null : (
          <span className="dsh-openwiki-path" title={wikiPath}>{wikiPath}</span>
        )}
        <span className="dsh-openwiki-spacer" />
        <VersionControls client={client} state={state} t={t} />
        {url === undefined ? null : (
          <BarButton label={t('pane.reload')} onClick={() => { client.reload() }} />
        )}
        {url === undefined ? null : (
          <BarButton
            label={t('pane.external')}
            onClick={() => { window.open(url, '_blank', 'noopener,noreferrer') }}
          />
        )}
        {url === undefined ? null : (
          <BarButton label={t('pane.stop')} onClick={() => { void client.stop() }} />
        )}
      </div>

      {reason === undefined ? (
        <div className="dsh-openwiki-viewtabs" role="tablist" aria-label={t('view.switch')}>
          <button
            type="button"
            role="tab"
            id="dsh-openwiki-tab-reader"
            className="dsh-openwiki-viewtab"
            aria-selected={view === 'reader'}
            aria-controls="dsh-openwiki-view-reader"
            onClick={() => { setView('reader') }}
          >
            {t('view.reader')}
          </button>
          <button
            type="button"
            role="tab"
            id="dsh-openwiki-tab-retrieval"
            className="dsh-openwiki-viewtab"
            aria-selected={view === 'retrieval'}
            aria-controls="dsh-openwiki-view-retrieval"
            onClick={() => { setView('retrieval') }}
          >
            {t('view.retrieval')}
          </button>
        </div>
      ) : null}

      {reason !== undefined ? (
        <div className="dsh-openwiki-empty">
          <span className="dsh-openwiki-empty-title">{reason}</span>
          {state.update?.reloadRequired === true ? (
            <span className="dsh-openwiki-hint">{t('version.reloadRequired')}</span>
          ) : null}
          <span className="dsh-openwiki-hint">{t('hint.offline')}</span>
        </div>
      ) : (
        <div className="dsh-openwiki-content">
          <div
            id="dsh-openwiki-view-reader"
            className="dsh-openwiki-readerview"
            role="tabpanel"
            aria-labelledby="dsh-openwiki-tab-reader"
            hidden={view !== 'reader'}
          >
            {url === undefined ? (
              <div className="dsh-openwiki-empty">
                <span className="dsh-openwiki-empty-title">{t('empty.startFailed')}</span>
                {state.failure === undefined ? null : (
                  <span className="dsh-openwiki-failure">{state.failure.message}</span>
                )}
                <BarButton label={t('empty.retry')} onClick={() => { void client.start() }} />
                {state.update?.reloadRequired === true ? (
                  <span className="dsh-openwiki-hint">{t('version.reloadRequired')}</span>
                ) : null}
                <span className="dsh-openwiki-hint">{t('hint.offline')}</span>
              </div>
            ) : (
              <iframe
                key={state.reloadToken}
                className="dsh-openwiki-frame"
                src={readerUrl}
                title={t('tab.title')}
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
                referrerPolicy="no-referrer"
              />
            )}
          </div>
          {view === 'retrieval' ? (
            <div
              id="dsh-openwiki-view-retrieval"
              className="dsh-openwiki-retrievalview"
              role="tabpanel"
              aria-labelledby="dsh-openwiki-tab-retrieval"
            >
              <RetrievalPane
                retrieval={retrieval}
                t={t}
                onOpenPage={openInReader}
                {...(openMcpConfiguration === undefined ? {} : { openMcpConfiguration })}
              />
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
