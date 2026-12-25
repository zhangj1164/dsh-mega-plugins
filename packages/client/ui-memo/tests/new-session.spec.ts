import { describe, expect, it, vi } from 'vitest'
import {
  NEW_SESSION_WORKSPACE_KEY,
  NewSessionDraftBlockedError,
  createNewSessionBridge,
  filterNewSessionWorkspaces,
  readLastNewSessionWorkspace,
  writeLastNewSessionWorkspace,
  type NewSessionWorkspace,
} from '../src/client/new-session.ts'
import type { StorageLike } from '../src/client/logic.ts'

const WORKSPACES: readonly NewSessionWorkspace[] = [
  { workspaceId: 'ws-alpha', title: 'Alpha', path: 'C:\\work\\alpha' },
  { workspaceId: 'ws-beta', title: 'Beta', path: 'C:\\work\\beta' },
]

function memoryStorage(initial: Record<string, string> = {}): StorageLike {
  const data = new Map(Object.entries(initial))
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value) },
  }
}

/** A fake shell recording the order of the services the bridge calls. */
function fakeShell(options: {
  draft?: 'applied' | 'preserved' | 'blocked'
  failCreate?: Error
  failDraft?: Error
} = {}) {
  const calls: string[] = []
  const reference = { binding: { session: 'binding' }, release: vi.fn(() => { calls.push('release') }) }
  const createRequests: unknown[] = []
  const list = { getSnapshot: () => ({ phase: 'ready' as const, items: WORKSPACES }), subscribe: () => () => undefined }
  const sessions = {
    create: vi.fn(async (request: unknown) => {
      calls.push('create')
      createRequests.push(request)
      if (options.failCreate !== undefined) throw options.failCreate
      return 'session-new'
    }),
    retain: vi.fn((..._args: unknown[]) => {
      calls.push('retain')
      return reference
    }),
  }
  const conversation = {
    input: {
      requestDraftInitialization: vi.fn((..._args: unknown[]) => {
        calls.push('draft')
        if (options.failDraft !== undefined) throw options.failDraft
        return options.draft ?? 'applied'
      }),
    },
  }
  const uiWorkspace = { openSession: vi.fn(() => { calls.push('open') }) }
  const ctx = { sessions, conversation, uiWorkspace, workspaces: { list } } as never
  return { ctx, calls, reference, createRequests, list, sessions, conversation, uiWorkspace }
}

describe('new-session workspace filtering', () => {
  it('returns the shell order unchanged for an empty or blank query', () => {
    expect(filterNewSessionWorkspaces(WORKSPACES, '')).toEqual(WORKSPACES)
    expect(filterNewSessionWorkspaces(WORKSPACES, '   ')).toEqual(WORKSPACES)
  })

  it('matches title or path case-insensitively, keeping the shell order', () => {
    expect(filterNewSessionWorkspaces(WORKSPACES, 'BETA')).toEqual([WORKSPACES[1]])
    expect(filterNewSessionWorkspaces(WORKSPACES, '\\work\\')).toEqual(WORKSPACES)
    expect(filterNewSessionWorkspaces(WORKSPACES, 'alpha')).toEqual([WORKSPACES[0]])
    expect(filterNewSessionWorkspaces(WORKSPACES, 'gamma')).toEqual([])
  })
})

describe('remembered new-session workspace', () => {
  it('round-trips the last chosen workspace through storage', () => {
    const storage = memoryStorage()
    expect(readLastNewSessionWorkspace(storage)).toBeUndefined()
    writeLastNewSessionWorkspace(storage, 'ws-beta')
    expect(storage.getItem(NEW_SESSION_WORKSPACE_KEY)).toBe('ws-beta')
    expect(readLastNewSessionWorkspace(storage)).toBe('ws-beta')
  })

  it('treats missing, empty, and unavailable storage as no preference', () => {
    expect(readLastNewSessionWorkspace(undefined)).toBeUndefined()
    expect(readLastNewSessionWorkspace(memoryStorage({ [NEW_SESSION_WORKSPACE_KEY]: '' }))).toBeUndefined()
    const broken: StorageLike = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
    }
    expect(readLastNewSessionWorkspace(broken)).toBeUndefined()
    expect(() => { writeLastNewSessionWorkspace(broken, 'ws-beta') }).not.toThrow()
    expect(() => { writeLastNewSessionWorkspace(undefined, 'ws-beta') }).not.toThrow()
  })
})

describe('createNewSessionBridge', () => {
  it('exposes the shell workspace list unchanged', () => {
    const shell = fakeShell()
    const bridge = createNewSessionBridge(shell.ctx, { storage: memoryStorage() })
    expect(bridge.workspaces).toBe(shell.list)
  })

  it('creates a brand-new Session, fills its draft verbatim, opens it, then releases', async () => {
    const shell = fakeShell()
    const bridge = createNewSessionBridge(shell.ctx, { storage: memoryStorage() })
    const content = 'line one\nline two'

    await bridge.create('ws-beta', content)

    expect(shell.createRequests).toEqual([{ workspaceId: 'ws-beta' }])
    expect(shell.sessions.retain).toHaveBeenCalledWith('session-new', {
      source: 'memoCardDraft',
      facets: { conversation: true },
    })
    expect(shell.conversation.input.requestDraftInitialization).toHaveBeenCalledWith(
      shell.reference.binding,
      { prompt: content, whenDraftExists: 'replace' },
    )
    expect(shell.uiWorkspace.openSession).toHaveBeenCalledWith('session-new')
    expect(shell.calls).toEqual(['create', 'retain', 'draft', 'open', 'release'])
  })

  it('refuses a Session that does not apply the draft, releasing without navigating', async () => {
    const shell = fakeShell({ draft: 'blocked' })
    const bridge = createNewSessionBridge(shell.ctx, { storage: memoryStorage() })

    await expect(bridge.create('ws-alpha', 'text')).rejects.toBeInstanceOf(NewSessionDraftBlockedError)

    expect(shell.uiWorkspace.openSession).not.toHaveBeenCalled()
    expect(shell.reference.release).toHaveBeenCalledOnce()
  })

  it('releases without navigating when the draft request throws', async () => {
    const shell = fakeShell({ failDraft: new Error('input gone') })
    const bridge = createNewSessionBridge(shell.ctx, { storage: memoryStorage() })

    await expect(bridge.create('ws-alpha', 'text')).rejects.toThrow('input gone')

    expect(shell.uiWorkspace.openSession).not.toHaveBeenCalled()
    expect(shell.reference.release).toHaveBeenCalledOnce()
  })

  it('stops before retaining when Session creation fails', async () => {
    const shell = fakeShell({ failCreate: new Error('no such workspace') })
    const bridge = createNewSessionBridge(shell.ctx, { storage: memoryStorage() })

    await expect(bridge.create('ws-gone', 'text')).rejects.toThrow('no such workspace')

    expect(shell.sessions.retain).not.toHaveBeenCalled()
    expect(shell.reference.release).not.toHaveBeenCalled()
    expect(shell.uiWorkspace.openSession).not.toHaveBeenCalled()
  })

  it('remembers the workspace the user confirmed', () => {
    const storage = memoryStorage()
    const shell = fakeShell()
    const bridge = createNewSessionBridge(shell.ctx, { storage })
    expect(bridge.lastWorkspaceId()).toBeUndefined()

    bridge.rememberWorkspace('ws-beta')

    expect(bridge.lastWorkspaceId()).toBe('ws-beta')
    expect(storage.getItem(NEW_SESSION_WORKSPACE_KEY)).toBe('ws-beta')
  })
})
