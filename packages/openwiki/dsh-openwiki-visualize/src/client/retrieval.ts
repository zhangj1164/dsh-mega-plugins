/**
 * Browser-side data layer for OpenWiki knowledge retrieval.
 *
 * The retrieval backend lives in the optional `@ltgz/dsh-openwiki-mcp` plugin.
 * This controller only consumes that plugin's Remote methods through the shared
 * API channel: it never starts an MCP client of its own and never reads the
 * MCP configuration file. The optional client service exposed by that plugin
 * is used for one thing only — revealing its configuration pane.
 *
 * @module @zhangj1164/dsh-openwiki-visualize/client/retrieval
 */

import type { RpcCaller } from './controller.ts'

/** Remote service key owned by `@ltgz/dsh-openwiki-mcp`. */
export const MCP_SERVICE_KEY = 'openwikiMcp'

/**
 * Name of the optional client service the MCP plugin provides so this plugin
 * can reveal its configuration pane without knowing its tab kind.
 */
export const MCP_CLIENT_SERVICE = 'openwikiMcpClient'

/** The API channel every Remote call travels on. */
const API_CHANNEL = '/api'

/** How long to wait between polls of a running interpretation. */
const DEFAULT_POLL_INTERVAL_MS = 300

/** A failed Remote call or interpretation. */
export interface RetrievalFailure {
  /** Machine code. */
  readonly code: string
  /** Human-readable message. */
  readonly message: string
}

/** Result shape shared by every MCP Remote helper. */
export type RetrievalResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: RetrievalFailure }

/** One ranked hit exactly as the MCP host returned it. */
export interface RetrievalHit {
  readonly ref: string
  readonly page: string
  readonly anchor: string
  readonly title: string
  readonly section?: string
  readonly snippet: string
  readonly wiki?: string
}

/** One linked workspace the search can be scoped to. */
export interface RetrievalWorkspace {
  readonly id: string
  readonly name: string
  readonly wikiCount?: number
}

/** Wiki identity accompanying a search outcome. */
export interface RetrievalWiki {
  readonly id: string
  readonly name: string
}

/** Outcome of one knowledge-base search. */
export type RetrievalSearchOutcome =
  | {
    readonly status: 'results'
    readonly results: readonly RetrievalHit[]
    readonly workspace?: RetrievalWiki
    readonly wikis?: readonly RetrievalWiki[]
  }
  | {
    readonly status: 'workspace_required'
    readonly wiki?: RetrievalWiki
    readonly workspaces: readonly RetrievalWorkspace[]
  }

/** One complete section returned by `openwiki_read`. */
export interface RetrievalReadSection {
  readonly section: string
  readonly content?: string
}

/** Outcome of reading one search hit. */
export interface RetrievalReadOutcome {
  readonly page: string
  readonly sections: readonly RetrievalReadSection[]
  readonly wiki?: string
  readonly provenance?: unknown
}

/** Lifecycle state of one AI interpretation. */
export type InterpretationState = 'running' | 'done' | 'failed' | 'cancelled'

/** Current accumulated snapshot of one AI interpretation. */
export interface InterpretationSnapshot {
  readonly id: string
  readonly state: InterpretationState
  readonly text: string
  readonly provider?: string
  readonly model?: string
  readonly failure?: RetrievalFailure
}

/** Flattened readiness view of the current workspace's MCP registration. */
export interface McpWorkspaceView {
  readonly workspaceId: string
  readonly path: string
  readonly title: string
  readonly registrationState: string | undefined
  readonly registrationDetail: string | undefined
  readonly retrievalReady: boolean
  readonly retrievalAvailable: boolean
  readonly retrievalDetail: string | undefined
}

/** The subset of the MCP plugin's overview this pane needs. */
export interface McpOverviewView {
  readonly workspace: McpWorkspaceView | null
  readonly workspaceError: string | undefined
}

/** Phase of the MCP readiness check. */
export type RetrievalPhase = 'idle' | 'checking' | 'not-ready' | 'ready' | 'error'

/** Phase of the current AI interpretation. */
export type AnswerPhase = 'idle' | 'starting' | 'running' | 'done' | 'failed' | 'cancelled'

/** Immutable view state of the retrieval pane. */
export interface RetrievalViewState {
  readonly phase: RetrievalPhase
  readonly overview: McpOverviewView | undefined
  readonly message: string | undefined
  readonly query: string
  readonly submittedQuery: string | undefined
  readonly searching: boolean
  readonly searchError: RetrievalFailure | undefined
  readonly results: readonly RetrievalHit[]
  readonly workspaceChoices: readonly RetrievalWorkspace[]
  readonly chosenWorkspace: string | undefined
  readonly expandedRef: string | undefined
  readonly readLoading: boolean
  readonly read: RetrievalReadOutcome | undefined
  readonly readError: RetrievalFailure | undefined
  readonly answerId: string | undefined
  readonly answerState: AnswerPhase
  readonly answerText: string
  readonly answerFailure: RetrievalFailure | undefined
}

const INITIAL_STATE: RetrievalViewState = Object.freeze({
  phase: 'idle',
  overview: undefined,
  message: undefined,
  query: '',
  submittedQuery: undefined,
  searching: false,
  searchError: undefined,
  results: [],
  workspaceChoices: [],
  chosenWorkspace: undefined,
  expandedRef: undefined,
  readLoading: false,
  read: undefined,
  readError: undefined,
  answerId: undefined,
  answerState: 'idle',
  answerText: '',
  answerFailure: undefined,
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function toFailure(value: unknown, fallbackCode: string, fallbackMessage: string): RetrievalFailure {
  const record = isRecord(value) ? value : undefined
  const inner = record !== undefined && isRecord(record['error']) ? record['error'] : record
  const code = inner !== undefined && typeof inner['code'] === 'string' ? inner['code'] : fallbackCode
  const message = inner !== undefined && typeof inner['message'] === 'string' ? inner['message'] : fallbackMessage
  return { code, message }
}

/**
 * Call one Remote method on the optional MCP host service.
 * @param rpc - the connection's RPC caller.
 * @param method - the Remote method name.
 * @param request - the request payload.
 * @returns the business result, never throwing.
 */
export async function callMcpRemote<T>(
  rpc: RpcCaller,
  method: string,
  request: Record<string, unknown>,
): Promise<RetrievalResult<T>> {
  try {
    const raw = await rpc.call(API_CHANNEL, `${MCP_SERVICE_KEY}/${method}`, { args: { request } })
    if (!isRecord(raw)) {
      return { ok: false, error: { code: 'invalid-response', message: 'empty response' } }
    }
    if (raw['ok'] === false) {
      return {
        ok: false,
        error: toFailure(raw['error'] ?? raw, 'transport-failure', 'unknown transport error'),
      }
    }
    const inner = raw['value']
    if (isRecord(inner)) {
      if (inner['ok'] === true && inner['value'] !== undefined) {
        return { ok: true, value: inner['value'] as T }
      }
      if (inner['ok'] === false) {
        return {
          ok: false,
          error: toFailure(inner['error'] ?? inner, 'remote-failure', 'remote call failed'),
        }
      }
      return { ok: true, value: inner as unknown as T }
    }
    return { ok: false, error: { code: 'invalid-response', message: 'missing response value' } }
  } catch (error) {
    return {
      ok: false,
      error: { code: 'rpc-failure', message: error instanceof Error ? error.message : String(error) },
    }
  }
}

/**
 * Validate and flatten the subset of the MCP overview this pane consumes.
 * @param value - raw overview payload.
 * @returns the flattened overview, or `undefined` when its shape is unusable.
 */
export function normalizeMcpOverview(value: unknown): McpOverviewView | undefined {
  if (!isRecord(value)) return undefined
  const raw = value['workspace']
  if (raw === undefined) return undefined
  let workspace: McpWorkspaceView | null = null
  if (raw !== null) {
    if (!isRecord(raw)) return undefined
    const workspaceId = raw['workspaceId']
    const path = raw['path']
    const title = raw['title']
    if (typeof workspaceId !== 'string' || typeof path !== 'string' || typeof title !== 'string') {
      return undefined
    }
    const registration = isRecord(raw['registration']) ? raw['registration'] : undefined
    const retrieval = isRecord(raw['retrieval']) ? raw['retrieval'] : undefined
    const retrievalAvailable = retrieval !== undefined && typeof retrieval['ready'] === 'boolean'
    workspace = {
      workspaceId,
      path,
      title,
      registrationState: registration !== undefined && typeof registration['state'] === 'string'
        ? registration['state']
        : undefined,
      registrationDetail: registration !== undefined && typeof registration['detail'] === 'string'
        ? registration['detail']
        : undefined,
      retrievalReady: retrieval !== undefined && retrieval['ready'] === true,
      retrievalAvailable,
      retrievalDetail: retrieval !== undefined && typeof retrieval['detail'] === 'string'
        ? retrieval['detail']
        : undefined,
    }
  }
  return {
    workspace,
    workspaceError: typeof value['workspaceError'] === 'string' ? value['workspaceError'] : undefined,
  }
}

function normalizeWorkspace(value: unknown): RetrievalWorkspace | undefined {
  if (!isRecord(value)) return undefined
  if (typeof value['id'] !== 'string' || typeof value['name'] !== 'string') return undefined
  return {
    id: value['id'],
    name: value['name'],
    ...(typeof value['wikiCount'] === 'number' ? { wikiCount: value['wikiCount'] } : {}),
  }
}

function normalizeWiki(value: unknown): RetrievalWiki | undefined {
  if (!isRecord(value)) return undefined
  if (typeof value['id'] !== 'string' || typeof value['name'] !== 'string') return undefined
  return { id: value['id'], name: value['name'] }
}

function normalizeHit(value: unknown): RetrievalHit | undefined {
  if (!isRecord(value)) return undefined
  const ref = value['ref']
  const page = value['page']
  const anchor = value['anchor']
  const title = value['title']
  const snippet = value['snippet']
  const section = value['section']
  const wiki = value['wiki']
  if (typeof ref !== 'string' || typeof page !== 'string' || typeof anchor !== 'string') return undefined
  if (typeof title !== 'string' || typeof snippet !== 'string') return undefined
  if (section !== undefined && typeof section !== 'string') return undefined
  if (wiki !== undefined && typeof wiki !== 'string') return undefined
  return {
    ref,
    page,
    anchor,
    title,
    snippet,
    ...(typeof section === 'string' ? { section } : {}),
    ...(typeof wiki === 'string' ? { wiki } : {}),
  }
}

/**
 * Validate a search outcome from the MCP host.
 * @param value - raw outcome payload.
 * @returns the typed outcome, or `undefined` when unusable.
 */
export function normalizeSearchOutcome(value: unknown): RetrievalSearchOutcome | undefined {
  if (!isRecord(value)) return undefined
  if (value['status'] === 'workspace_required') {
    const choices = value['workspaces']
    if (!Array.isArray(choices)) return undefined
    const workspaces: RetrievalWorkspace[] = []
    for (const choice of choices) {
      const normalized = normalizeWorkspace(choice)
      if (normalized === undefined) return undefined
      workspaces.push(normalized)
    }
    const wiki = normalizeWiki(value['wiki'])
    return {
      status: 'workspace_required',
      workspaces,
      ...(wiki === undefined ? {} : { wiki }),
    }
  }
  if (value['status'] !== 'results') return undefined
  const rawResults = value['results']
  if (!Array.isArray(rawResults)) return undefined
  const results: RetrievalHit[] = []
  for (const rawHit of rawResults) {
    const hit = normalizeHit(rawHit)
    if (hit === undefined) return undefined
    results.push(hit)
  }
  const workspace = normalizeWiki(value['workspace'])
  const wikis: RetrievalWiki[] = []
  if (Array.isArray(value['wikis'])) {
    for (const rawWiki of value['wikis']) {
      const wiki = normalizeWiki(rawWiki)
      if (wiki !== undefined) wikis.push(wiki)
    }
  }
  return {
    status: 'results',
    results,
    ...(workspace === undefined ? {} : { workspace }),
    ...(value['wikis'] === undefined ? {} : { wikis }),
  }
}

function normalizeReadOutcome(value: unknown): RetrievalReadOutcome | undefined {
  if (!isRecord(value) || typeof value['page'] !== 'string' || !Array.isArray(value['sections'])) {
    return undefined
  }
  const sections: RetrievalReadSection[] = []
  for (const raw of value['sections']) {
    if (!isRecord(raw) || typeof raw['section'] !== 'string') return undefined
    if (raw['content'] !== undefined && typeof raw['content'] !== 'string') return undefined
    sections.push({
      section: raw['section'],
      ...(typeof raw['content'] === 'string' ? { content: raw['content'] } : {}),
    })
  }
  return {
    page: value['page'],
    sections,
    ...(typeof value['wiki'] === 'string' ? { wiki: value['wiki'] } : {}),
    ...(value['provenance'] === undefined ? {} : { provenance: value['provenance'] }),
  }
}

const INTERPRETATION_STATES: readonly InterpretationState[] = ['running', 'done', 'failed', 'cancelled']

function normalizeInterpretation(value: unknown): InterpretationSnapshot | undefined {
  if (!isRecord(value)) return undefined
  const id = value['id']
  const state = value['state']
  const text = value['text']
  if (typeof id !== 'string' || typeof text !== 'string') return undefined
  if (typeof state !== 'string' || !INTERPRETATION_STATES.includes(state as InterpretationState)) return undefined
  const failure = isRecord(value['failure']) ? toFailure(value['failure'], 'interpretation-failed', 'interpretation failed') : undefined
  return {
    id,
    state: state as InterpretationState,
    text,
    ...(typeof value['provider'] === 'string' ? { provider: value['provider'] } : {}),
    ...(typeof value['model'] === 'string' ? { model: value['model'] } : {}),
    ...(failure === undefined ? {} : { failure }),
  }
}

/**
 * Convert a repository-relative wiki page from a search hit to the reader's
 * `#page=<id>` identifier.
 * @param page - page path reported by `openwiki_search`, e.g. `openwiki/guide.md`.
 * @param wikiPath - absolute path of the workspace's wiki directory, when known.
 * @returns the page id the visualizer's reader resolves.
 */
export function readerPageId(page: string, wikiPath?: string): string {
  let relative = page.replace(/\\/gu, '/').replace(/^\/+/u, '')
  const wikiDir = wikiPath === undefined
    ? undefined
    : wikiPath.replace(/\\/gu, '/').replace(/\/+$/u, '').split('/').pop()
  if (wikiDir !== undefined && wikiDir.length > 0 && relative.startsWith(`${wikiDir}/`)) {
    relative = relative.slice(wikiDir.length + 1)
  } else if (relative.startsWith('openwiki/')) {
    relative = relative.slice('openwiki/'.length)
  }
  return relative.replace(/\.md$/iu, '')
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => { setTimeout(resolve, ms) })
}

function sameFailure(a: RetrievalFailure | undefined, b: RetrievalFailure | undefined): boolean {
  return a?.code === b?.code && a?.message === b?.message
}

/** Options for constructing a retrieval controller. */
export interface RetrievalClientOptions {
  /** Session whose workspace the MCP host should resolve. */
  readonly sessionId?: string
  /** Delay between polls of one running interpretation; defaults to 300 ms. */
  readonly pollIntervalMs?: number
}

/**
 * The retrieval pane's state store. One instance belongs to one pane seat.
 */
export class OpenWikiRetrievalClient {
  private readonly rpc: RpcCaller
  private readonly sessionId: string | undefined
  private readonly pollIntervalMs: number
  private readonly listeners = new Set<() => void>()
  private state: RetrievalViewState = INITIAL_STATE
  private disposed = false
  private overviewInFlight: Promise<void> | undefined
  private searchToken = 0
  private readToken = 0
  private answerToken = 0

  /**
   * @param rpc - the connection's RPC caller.
   * @param options - optional session id and poll interval.
   */
  constructor(rpc: RpcCaller, options: RetrievalClientOptions = {}) {
    this.rpc = rpc
    this.sessionId = options.sessionId
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS
  }

  /**
   * Observe state changes.
   * @param listener - called after every publish.
   * @returns unsubscribe callback.
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /**
   * Read the current state.
   * @returns the reference-stable snapshot.
   */
  getSnapshot(): RetrievalViewState {
    return this.state
  }

  /** Stop pending work and release every listener. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.answerToken += 1
    this.searchToken += 1
    this.readToken += 1
    if (this.state.answerId !== undefined && this.state.answerState === 'running') {
      const id = this.state.answerId
      void callMcpRemote<InterpretationSnapshot>(this.rpc, 'interpretCancel', { id })
    }
    this.listeners.clear()
  }

  /**
   * Update the search box text.
   * @param query - the new text.
   */
  setQuery(query: string): void {
    if (this.disposed) return
    this.patch({ query })
  }

  /** The workspace-scoped request fragment shared by every retrieval call. */
  private workspaceRequest(): Record<string, unknown> {
    return this.sessionId === undefined ? {} : { sessionId: this.sessionId }
  }

  /**
   * Refresh the MCP readiness overview. Concurrent calls share one request.
   */
  async refreshOverview(): Promise<void> {
    if (this.disposed) return
    if (this.overviewInFlight !== undefined) return this.overviewInFlight
    if (this.state.phase === 'idle' || this.state.phase === 'error') {
      this.patch({ phase: 'checking', message: undefined })
    }
    const run = (async () => {
      const result = await callMcpRemote<unknown>(this.rpc, 'overview', this.workspaceRequest())
      if (this.disposed) return
      if (!result.ok) {
        this.patch({ phase: 'error', overview: undefined, message: failureText(result.error) })
        return
      }
      const overview = normalizeMcpOverview(result.value)
      if (overview === undefined) {
        this.patch({
          phase: 'error',
          overview: undefined,
          message: 'openwiki-mcp returned an unrecognized overview',
        })
        return
      }
      if (overview.workspace === null) {
        this.patch({
          phase: 'error',
          overview,
          message: overview.workspaceError ?? 'no workspace is bound to this session',
        })
        return
      }
      this.patch({
        phase: overview.workspace.retrievalReady ? 'ready' : 'not-ready',
        overview,
        message: undefined,
      })
    })()
    this.overviewInFlight = run.finally(() => { this.overviewInFlight = undefined })
    return this.overviewInFlight
  }

  /**
   * Submit the search box query: search first, then interpret the leading hits.
   * @param workspace - linked workspace id chosen from the candidate list.
   */
  async submit(workspace?: string): Promise<void> {
    if (this.disposed) return
    const query = this.state.query.trim()
    if (query.length === 0) return
    const selectedWorkspace = workspace ?? this.state.chosenWorkspace
    this.abandonAnswer()
    const token = ++this.searchToken
    this.patch({
      submittedQuery: query,
      searching: true,
      searchError: undefined,
      results: [],
      workspaceChoices: [],
      expandedRef: undefined,
      readLoading: false,
      read: undefined,
      readError: undefined,
      answerId: undefined,
      answerState: 'idle',
      answerText: '',
      answerFailure: undefined,
    })
    const request: Record<string, unknown> = {
      ...this.workspaceRequest(),
      query,
      ...(selectedWorkspace === undefined ? {} : { workspace: selectedWorkspace }),
    }
    const result = await callMcpRemote<unknown>(this.rpc, 'search', request)
    if (this.disposed || token !== this.searchToken) return
    if (!result.ok) {
      this.patch({ searching: false, searchError: result.error })
      return
    }
    const outcome = normalizeSearchOutcome(result.value)
    if (outcome === undefined) {
      this.patch({
        searching: false,
        searchError: { code: 'invalid-response', message: 'openwiki_search returned an unrecognized result' },
      })
      return
    }
    if (outcome.status === 'workspace_required') {
      this.patch({ searching: false, workspaceChoices: outcome.workspaces, results: [] })
      return
    }
    this.patch({
      searching: false,
      results: outcome.results,
      workspaceChoices: [],
      ...(selectedWorkspace !== undefined && this.state.chosenWorkspace === undefined
        ? { chosenWorkspace: selectedWorkspace }
        : {}),
    })
    if (outcome.results.length > 0) {
      await this.startInterpretation(token, query, outcome.results)
    }
  }

  /**
   * Retry the current query in one of the linked workspaces the host listed,
   * then remember that choice for later searches in this pane.
   * @param workspace - linked workspace id.
   */
  async chooseWorkspace(workspace: string): Promise<void> {
    if (this.disposed) return
    this.patch({ chosenWorkspace: workspace })
    await this.submit(workspace)
  }

  /**
   * Toggle one hit's inline read. Opening a second hit closes the first one.
   * @param hit - the hit whose section should be read or collapsed.
   */
  async toggleHit(hit: RetrievalHit): Promise<void> {
    if (this.disposed) return
    if (this.state.expandedRef === hit.ref) {
      this.readToken += 1
      this.patch({
        expandedRef: undefined,
        readLoading: false,
        read: undefined,
        readError: undefined,
      })
      return
    }
    const token = ++this.readToken
    this.patch({
      expandedRef: hit.ref,
      readLoading: true,
      read: undefined,
      readError: undefined,
    })
    const request: Record<string, unknown> = {
      ...this.workspaceRequest(),
      page: hit.page,
      sections: [hit.anchor],
      ...(hit.wiki === undefined ? {} : { wiki: hit.wiki }),
    }
    const result = await callMcpRemote<unknown>(this.rpc, 'read', request)
    if (this.disposed || token !== this.readToken) return
    if (!result.ok) {
      this.patch({ readLoading: false, readError: result.error })
      return
    }
    const outcome = normalizeReadOutcome(result.value)
    if (outcome === undefined) {
      this.patch({
        readLoading: false,
        readError: { code: 'invalid-response', message: 'openwiki_read returned an unrecognized result' },
      })
      return
    }
    this.patch({ readLoading: false, read: outcome })
  }

  /** Stop the running interpretation, if there is one. */
  async stopAnswer(): Promise<void> {
    if (this.disposed) return
    const id = this.state.answerId
    if (id === undefined || this.state.answerState !== 'running') return
    const token = ++this.answerToken
    const result = await callMcpRemote<unknown>(this.rpc, 'interpretCancel', { id })
    if (this.disposed || token !== this.answerToken) return
    if (!result.ok) {
      this.patch({ answerState: 'failed', answerFailure: result.error })
      return
    }
    const snapshot = normalizeInterpretation(result.value)
    if (snapshot === undefined) {
      this.patch({
        answerState: 'failed',
        answerFailure: { code: 'invalid-response', message: 'the interpretation cancel returned an unrecognized snapshot' },
      })
      return
    }
    this.applySnapshot(snapshot)
  }

  /** Ask for a fresh AI interpretation of the current results. */
  async regenerate(): Promise<void> {
    if (this.disposed) return
    const query = this.state.submittedQuery
    const results = this.state.results
    if (query === undefined || results.length === 0) return
    this.abandonAnswer()
    await this.startInterpretation(this.searchToken, query, results)
  }

  /**
   * Cancel any running answer and start a new interpretation for the given
   * search generation.
   * @param searchToken - generation this interpretation belongs to.
   * @param query - the submitted query.
   * @param results - ranked hits to send as evidence.
   */
  private async startInterpretation(
    searchToken: number,
    query: string,
    results: readonly RetrievalHit[],
  ): Promise<void> {
    const token = ++this.answerToken
    this.patch({
      answerId: undefined,
      answerState: 'starting',
      answerText: '',
      answerFailure: undefined,
    })
    const evidence = results.map(hit => ({
      page: hit.page,
      anchor: hit.anchor,
      ...(hit.wiki === undefined ? {} : { wiki: hit.wiki }),
    }))
    const result = await callMcpRemote<unknown>(this.rpc, 'interpretStart', {
      ...this.workspaceRequest(),
      query,
      evidence,
    })
    if (this.disposed || token !== this.answerToken || searchToken !== this.searchToken) {
      if (result.ok) {
        const stale = normalizeInterpretation(result.value)
        if (stale !== undefined && stale.state === 'running') {
          void callMcpRemote<InterpretationSnapshot>(this.rpc, 'interpretCancel', { id: stale.id })
        }
      }
      return
    }
    if (!result.ok) {
      this.patch({ answerState: 'failed', answerFailure: result.error })
      return
    }
    const snapshot = normalizeInterpretation(result.value)
    if (snapshot === undefined) {
      this.patch({
        answerState: 'failed',
        answerFailure: { code: 'invalid-response', message: 'the interpretation start returned an unrecognized snapshot' },
      })
      return
    }
    this.applySnapshot(snapshot)
    if (snapshot.state === 'running') {
      void this.pollAnswer(snapshot.id, token)
    }
  }

  /**
   * Poll one running interpretation until it settles or its generation ends.
   * @param id - interpretation session id.
   * @param token - generation that owns the interpretation.
   */
  private async pollAnswer(id: string, token: number): Promise<void> {
    while (!this.disposed && token === this.answerToken) {
      await sleep(this.pollIntervalMs)
      if (this.disposed || token !== this.answerToken) return
      const result = await callMcpRemote<unknown>(this.rpc, 'interpretPoll', { id })
      if (this.disposed || token !== this.answerToken) return
      if (!result.ok) {
        this.patch({
          answerState: 'failed',
          answerFailure: result.error,
        })
        return
      }
      const snapshot = normalizeInterpretation(result.value)
      if (snapshot === undefined) {
        this.patch({
          answerState: 'failed',
          answerFailure: { code: 'invalid-response', message: 'the interpretation poll returned an unrecognized snapshot' },
        })
        return
      }
      this.applySnapshot(snapshot)
      if (snapshot.state !== 'running') return
    }
  }

  /** Forget the current answer generation and cancel the host session when running. */
  private abandonAnswer(): void {
    this.answerToken += 1
    const id = this.state.answerId
    if (id !== undefined && this.state.answerState === 'running') {
      void callMcpRemote<InterpretationSnapshot>(this.rpc, 'interpretCancel', { id })
    }
  }

  /** Record the latest interpretation snapshot. */
  private applySnapshot(snapshot: InterpretationSnapshot): void {
    const patch: Partial<RetrievalViewState> = {
      answerId: snapshot.id,
      answerState: snapshot.state,
      answerText: snapshot.text,
    }
    if (snapshot.state === 'failed' && snapshot.failure !== undefined) {
      patch.answerFailure = snapshot.failure
    }
    if (snapshot.state === 'done' || snapshot.state === 'cancelled') {
      patch.answerFailure = undefined
    }
    if (snapshot.state === 'running') {
      patch.answerFailure = undefined
    }
    this.patch(patch)
  }

  /** Publish a state patch when it actually changes anything. */
  private patch(patch: Partial<RetrievalViewState>): void {
    if (this.disposed) return
    const next = { ...this.state, ...patch }
    const keys = Object.keys(patch) as (keyof RetrievalViewState)[]
    let changed = false
    for (const key of keys) {
      if (key === 'answerFailure' || key === 'searchError' || key === 'readError') {
        if (!sameFailure(next[key] as RetrievalFailure | undefined, this.state[key] as RetrievalFailure | undefined)) {
          changed = true
        }
      } else if (next[key] !== this.state[key]) {
        changed = true
      }
    }
    if (!changed) return
    this.state = next
    for (const listener of this.listeners) listener()
  }
}

/**
 * Render a failure as a single user-facing line.
 * @param failure - the failure to format.
 * @returns `code: message`.
 */
export function failureText(failure: RetrievalFailure): string {
  return failure.message.length > 0 ? `${failure.code}: ${failure.message}` : failure.code
}

/**
 * Read the detail lines shown while retrieval is not ready yet.
 * @param workspace - the normalized MCP workspace view.
 * @returns distinct non-empty reasons reported by the MCP plugin.
 */
export function readinessDetails(workspace: McpWorkspaceView): string[] {
  const details: string[] = []
  if (workspace.registrationDetail !== undefined && workspace.registrationDetail.length > 0) {
    details.push(workspace.registrationDetail)
  }
  if (
    workspace.retrievalDetail !== undefined
    && workspace.retrievalDetail.length > 0
    && !details.includes(workspace.retrievalDetail)
  ) {
    details.push(workspace.retrievalDetail)
  }
  return details
}
