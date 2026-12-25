# Memo card: a new session seeded with the card's text

## Context

Issue [#257](https://github.com/zhangj1164/dsh-mega-plugins/issues/257) asks for a button that injects the current memo card's content into a chosen workspace and opens a new session already holding that content. A workspace is the shell's registered directory record, not an ungrouped session; the browser already reaches it through the shell client services, so no new host Remote is needed.

The questions that decide the felt behaviour were settled with the reporter before coding:

- **What "fill in" means.** The new session's composer holds the card text as a draft; nothing is sent. The text is the card content verbatim, with no wrapper, date or instruction.
- **Which text.** A saved card carries its stored content. While the edit dialog is open its textarea is the truth: the same action there first saves that live text through the normal update path, and only a successful save creates the session. A failed save leaves the dialog open and creates nothing.
- **Where the action lives.** An icon-only `新建会话` action joins every card's action row (archived cards included: the action never writes to the card), the detail dialog gains a labelled button and the shared hint, and the edit dialog gains the same labelled button.
- **Picking a workspace.** No workspace → disabled with the reason in the tooltip. Exactly one → create directly. Several → a searchable single-select dialog (`role=dialog`, rows `role=option` in the shell's workspace order, title plus path), keyboard operable (arrows, Home/End, Enter, Escape) with a `创建会话` confirm. The last chosen workspace id is kept in one global browser-storage value (`dsh-memo:new-session-workspace`) only as the initially highlighted row; the confirm is still required. Blank cards and loading workspaces also disable the action with a hint.
- **What a click creates.** Always a brand-new session: `sessions.create({ workspaceId })` is called without a `sessionId` so the host mints one instead of reusing a blank session. The plugin omits `agentPreset` (host default), does not rename (DSH titles after the first sent message), and writes nothing to the card. Every click is its own session; an in-flight request only disables the button.
- **After the click.** On success the shell navigates to the new session immediately, with no toast. A failure stays in the picker with an inline `role=alert` and can be retried; the single-workspace path has no picker, so it shows a small alert dialog with `重试` and `关闭`.

## Decision

A new browser module, `packages/client/ui-memo/src/client/new-session.ts`, owns the flow behind a `NewSessionBridge` prop the board receives. The bridge exposes the shell workspace list as a snapshot source (`useSyncExternalStore` in the board), and one `create(workspaceId, content)` call that runs:

1. `ctx.sessions.create({ workspaceId })` — no `sessionId`, so the host mints a fresh session.
2. `ctx.sessions.retain(sessionId, { source: 'memoCardDraft', facets: { conversation: true } })` — our own augmentable source key, retaining the conversation facet so the draft input exists before navigation.
3. `ctx.conversation.input.requestDraftInitialization(reference.binding, { prompt: content, whenDraftExists: 'replace' })` — must return `'applied'`; anything else is a `NewSessionDraftBlockedError`.
4. `ctx.uiWorkspace.openSession(sessionId)` — the shell's own `replaceMain`, so the main panel and selection change in one navigation action.
5. `finally { reference.release() }` — the shell's retained main-view reference owns the session from then on.

Retaining and filling the draft ourselves is what makes the operation honest: the same synchronous `beforeOpen` phase the shell's own `startSession` uses, but without its blank-session reuse and without its fire-and-forget error handling. Any failure rejects `create` to the board, which keeps its dialog open. The remembered workspace is stored behind two small helpers so a missing or throwing `localStorage` never breaks the action.

`MemoBoard` keeps everything about the action in local state: the picker's pending text, the picker's inline error, a direct-path failure record, and an in-flight flag with a ref guard. `NewSessionDialog` is a single-select listbox dialog built with the existing dialog helpers (`useDialogEscape`, `useDialogFocus`, the shared overlay/dialog classes and DSH alias tokens); filtering is a pure function in the module. A disabled action's tooltip carries the block reason while its accessible name stays `新建会话`. The new strings join the existing bilingual `memo` namespace, and the four shell services (`sessions`, `workspaces`, `conversation`, `uiWorkspace`) plus their four `@deepseek-ai` client packages join the plugin's `inject` list and peer/dev dependencies; the imports are type-only, so the client bundle keeps its runtime requires on the existing platform rows.

## What stays out

- No host RPC, storage schema, or card field changes: the card records that a session was made from it in no way in this version.
- No auto-send, no agent-preset picker, no renaming, and no success toast.
- Saved cards only; the archived-week restriction does not apply because the action does not change the archive.
- No per-card remembered workspace: one global default highlight, still confirmed.

## Verification

- `packages/client/ui-memo/tests/new-session.spec.ts` covers filtering by title and path, remembered-workspace round trip and storage failures, the exact create/retain/draft/open/release call order, blocked/throw paths releasing the reference, and remembered workspace writes.
- `MemoBoard.spec.tsx` covers the picker (order, title and path, default highlight, search, no-match, arrows/Home/End/Enter, Escape), the direct single-workspace path, zero/loading/empty disabled hints, inline failure and retry, the blocked-draft message, the direct-path alert dialog, the detail-dialog action, the edit-dialog live-text save-then-create and failed-save path, the archived card, the in-flight guard, and repeat clicks. `entry.spec.tsx` checks the new inject list and that one click reaches the shell services with the card text as the draft.
- The whole gate suite passes (`pnpm run gates`, 11 gates).
- Live on a temporary DSH home (the running 3080 profile holds the published 0.8.0 build, so a temp profile loaded this checkout's built client bundle through a junction): light and dark (system) themes showed the new card action, the detail dialog's labelled button and hint, the 14-workspace picker with title, path and keyboard focus, search narrowing to one row, confirm navigating to a new session whose composer held exactly the 197-character card text (the stored draft equalled the card content), the remembered highlight on reopening, and no message sent. Screenshots were taken of the cards, picker, filtered picker and new-session composer in both themes, and of the detail dialog in the light theme.
