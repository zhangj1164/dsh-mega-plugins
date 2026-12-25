/**
 * Memo card → brand-new workspace Session.
 *
 * The shell exposes Session creation, draft initialization, and navigation as
 * three separate services. This module is the board's single seam to them: it
 * creates a Session without a `sessionId` (so the Host always mints a brand-new
 * one instead of reusing a blank Session), retains a reference so its draft can
 * be written before the Conversation is shown, then hands the same identity to
 * `uiWorkspace.openSession` for navigation.
 *
 * @module @zhangj1164/dsh-client-ui-memo/client/new-session
 */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { WorkspaceId, WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { StorageLike } from './logic.ts'

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    /** A memo card retained while its draft is written into a brand-new Session. */
    memoCardDraft: unknown
  }
}

/** localStorage key holding the workspace last chosen for a memo card's new session. */
export const NEW_SESSION_WORKSPACE_KEY = 'dsh-memo:new-session-workspace'

/** One workspace as the picker shows it. */
export type NewSessionWorkspace = Pick<WorkspaceView, 'workspaceId' | 'title' | 'path'>

/** Workspace list state as the board consumes it. */
export interface NewSessionWorkspaceSnapshot {
  /** The shell's list phase. Nothing can be chosen until it is `ready`. */
  readonly phase: 'pending' | 'ready'
  /** Registered workspaces in the shell's order. */
  readonly items: readonly NewSessionWorkspace[]
}

/** Read-only, subscribable Workspace list. */
export interface NewSessionWorkspaceSource {
  /** Current snapshot; stable between list changes. */
  getSnapshot(): NewSessionWorkspaceSnapshot
  /** Listen for list changes. */
  subscribe(listener: () => void): () => void
}

/**
 * The board's seam to the shell's Session, Workspace, and conversation input
 * services. Tests pass a fake; the plugin wires the real one in `index.ts`.
 */
export interface NewSessionBridge {
  /** Workspaces offered by the picker, in the shell's own order. */
  readonly workspaces: NewSessionWorkspaceSource
  /**
   * Create a brand-new Session in the workspace with the card text already in
   * its composer, then navigate to it. Never sends the message.
   * @param workspaceId - the chosen workspace.
   * @param content - the card text to place in the draft verbatim.
   */
  create(workspaceId: string, content: string): Promise<void>
  /** The workspace remembered as the picker's default highlight. */
  lastWorkspaceId(): string | undefined
  /** Remember the workspace the user just confirmed. */
  rememberWorkspace(workspaceId: string): void
}

/** Thrown when the new Session's input refuses the card draft. */
export class NewSessionDraftBlockedError extends Error {
  /** Distinguishes the refusal from transport failures with a raw message. */
  constructor() {
    super('The new session refused the card draft')
    this.name = 'NewSessionDraftBlockedError'
  }
}

/** The browser's localStorage, when the environment provides one. */
function defaultStorage(): StorageLike | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

/**
 * Read the remembered workspace id.
 * @param storage - storage to read; missing storage yields `undefined`.
 * @returns the stored id, or `undefined` when none is remembered.
 */
export function readLastNewSessionWorkspace(storage: StorageLike | undefined): string | undefined {
  try {
    const id = storage?.getItem(NEW_SESSION_WORKSPACE_KEY)
    return id === null || id === undefined || id === '' ? undefined : id
  } catch {
    return undefined
  }
}

/**
 * Remember the workspace id. Storage failures (private mode, quota) are ignored:
 * the highlight is a convenience, not part of the created Session.
 * @param storage - storage to write.
 * @param workspaceId - the id to remember.
 */
export function writeLastNewSessionWorkspace(storage: StorageLike | undefined, workspaceId: string): void {
  try {
    storage?.setItem(NEW_SESSION_WORKSPACE_KEY, workspaceId)
  } catch {
    // The picker still works; the highlight simply falls back to the first row.
  }
}

/**
 * Narrow workspaces by case-insensitive title or path substring.
 * @param items - registered workspaces in the shell's order.
 * @param query - the user's filter text.
 * @returns matching workspaces, preserving the shell's order.
 */
export function filterNewSessionWorkspaces(
  items: readonly NewSessionWorkspace[],
  query: string,
): readonly NewSessionWorkspace[] {
  const needle = query.trim().toLowerCase()
  if (needle === '') return items
  return items.filter(item =>
    item.title.toLowerCase().includes(needle) || item.path.toLowerCase().includes(needle))
}

/** Options for {@link createNewSessionBridge}. */
export interface NewSessionBridgeOptions {
  /** Storage for the last-chosen workspace. Defaults to `localStorage`. */
  readonly storage?: StorageLike | undefined
}

/**
 * Build the bridge over the shell's client services.
 * @param ctx - client root context carrying `sessions`, `workspaces`,
 *   `conversation.input`, and `uiWorkspace`.
 * @param options - storage override for tests.
 * @returns the bridge handed to the memo board.
 */
export function createNewSessionBridge(
  ctx: ClientContext,
  options: NewSessionBridgeOptions = {},
): NewSessionBridge {
  const storage = options.storage ?? defaultStorage()
  return {
    workspaces: ctx.workspaces.list,
    async create(workspaceId, content) {
      // Omitting `sessionId` makes the Host mint a brand-new Session on every
      // click; naming one could reuse an existing blank Session instead.
      const sessionId = await ctx.sessions.create({ workspaceId: workspaceId as WorkspaceId })
      const reference = ctx.sessions.retain(sessionId, {
        source: 'memoCardDraft',
        facets: { conversation: true },
      })
      try {
        const result = ctx.conversation.input.requestDraftInitialization(reference.binding, {
          prompt: content,
          whenDraftExists: 'replace',
        })
        if (result !== 'applied') throw new NewSessionDraftBlockedError()
        // The navigation takes its own reference synchronously, so releasing
        // ours in `finally` leaves the opened Conversation alive.
        ctx.uiWorkspace.openSession(sessionId)
      } finally {
        reference.release()
      }
    },
    lastWorkspaceId: () => readLastNewSessionWorkspace(storage),
    rememberWorkspace: (workspaceId) => { writeLastNewSessionWorkspace(storage, workspaceId) },
  }
}
