# @zhangj1164/dsh-memo

English | [中文](README.zh.md)

Local-only week-keyed personal memo service for DeepSeek Harness with AI analysis, report export, telemetry logging, GitHub issue generation, and archived-session summaries.

## Plugin

`MemoService extends TypertRemoteService` with `static inject = ['storageDomain', 'telemetry', 'githubIssue']`. The service stores entries in a KV table keyed by ISO-8601 week id (`YYYY-Www`, Monday start) and uses the LLM for analysis and report export.

| Config | Default | Meaning |
|---|---|---|
| `repoUrl` | `https://github.com/zhangj1164/dsh-mega-plugins` | GitHub repository URL passed to the github-issue service for report generation. |
| `provider` | unset | Registered DSH provider route for AI calls. Unset follows this deployment's `agentDefaultModel` selection. |
| `model` | unset | Model id for AI calls. Unset follows this deployment's `agentDefaultModel` selection. |
| `logAnalysisPlugins` | `['memo', 'github-issue']` | Plugin ids `analyzeLogs` covers, in read order. Telemetry exposes no way to enumerate plugins, so the deployment names the set; the default is the suite these bundles install together. |
| `storageWriteRetries` | `4` | Extra attempts after a durable write fails with `EPERM` / `EBUSY` (the Windows rename-over-open-handle race). `0` disables retrying. |
| `storageWriteRetryDelayMs` | `50` | First backoff delay in milliseconds; each retry doubles it, capped at 5000 ms. Only transient failures wait. |
| `sessionSummaryMaxSessions` | `5` | Most archived sessions one `summarizeSession` call accepts (1–20). |
| `sessionSummaryTranscriptMaxChars` | `24000` | Character budget for one session's transcript (1000–200000). The head and tail are kept around an elision marker. |
| `sessionSummaryLanguage` | `auto` | Output language. `auto` follows the language the client sends and falls back to Chinese; `zh` / `en` force one language. |
| `sessionSummaryMaxChars` | `300` | Default summary length in characters offered by the picker (100–4000). |
| `sessionSummaryMaxCharsLimit` | `2000` | Upper bound a client may request (100–20000); the host clamps to it. |
| `sessionSummarySourceTemplate` | `\n\n来源会话：{sessionId}` | Text appended to every generated summary. Supports the `{sessionId}` and `{sessionTitle}` placeholders. |
| `sessionSummaryPrompt` | built-in | System prompt for session summaries. Supports the `{language}` and `{maxChars}` placeholders. |
| `updatePackageName` | `@zhangj1164/dsh-memo` | Package the Settings page's update check asks the registry about. |
| `updateRegistryUrl` | `https://registry.npmjs.org/` | Registry the update check reads; a mirror deployment overrides it. |
| `updateProfileName` | `web` | Profile the generated manual upgrade command targets. |
| `updateCheckTimeoutMs` | `10000` | Timeout for one registry lookup (1000–60000 ms). |

Every field is `.volatile()`, so a settings surface can rewrite one while the service keeps running: `cordis-plugin-loader` refreshes the volatile references in place instead of remounting the plugin, and each call reads the current value through the ref. The fields a board user would change — `repoUrl`, `provider`, `model` and the six `sessionSummary*` copy knobs — are editable in DSH Web through [`@zhangj1164/dsh-client-ui-memo-settings`](../../client/ui-memo-settings/README.md), which writes through the same settings service this table describes; the deployment knobs (`logAnalysisPlugins`, `storageWriteRetries`, `storageWriteRetryDelayMs`, `sessionSummaryMaxCharsLimit`) stay in `cordis.yml`. That page is gated on these fields really being volatile: a Host `lib/` left over from another branch projects no form at all, so the page disappears silently instead of failing, and it comes back only after rebuilding this package and restarting DSH Web — see the settings page README's local-development section for the build and diagnosis order.

## Durable-write retry

`dsh-storage-json` publishes a unit by writing a temp file and renaming it over the target. On Windows that rename fails with `EPERM` while an antivirus, an indexer, or another reader holds the target open, and the JSON backend reports the error instead of retrying. Memo replays the identical `put` / `delete` for `EPERM` and `EBUSY` up to `storageWriteRetries` times with exponential backoff, so a transient scan window does not turn a save into a spurious error; every other error is rethrown immediately. A write that exhausts the budget is rethrown to the caller, so a genuine medium failure still reaches the Remote result instead of being reported as success.

## Model route resolution

AI calls resolve their route in one order, and nothing is hardcoded:

1. An explicit `provider`/`model` on the request (used by tests and by callers that need to retarget one call).
2. This service's `Config.provider` / `Config.model`.
3. The deployment's `agentDefaultModel` service selection — the existing single source of truth for "which model does this deployment use".

When no route resolves, the call fails with `llm-failure` and `failureCode: 'NO_MODEL_ROUTE'` instead of silently producing nothing.

`listModels` reports levels 2–3 as the *resolved* route, then every **registered** provider with the models it advertises, so a caller can show which model a call would use and switch to any other route the deployment really has. Dormant routes a plugin merely declared are left out: they cannot carry a call, so offering one would offer a choice that must fail. Everything that can go wrong is reported inside a **successful** result: a provider whose own catalog throws keeps its own `error` while the others stay usable, and only a registry that could not be read at all sets `catalogError` — a failed picker is not a failed board. The registry and catalogs come from the `llm` service because DSH exposes `listProviders` and `listModels` to the host only; a browser can enumerate neither, and must never be handed a hardcoded list. Both are advisory in DSH: membership never validates a request, so an unlisted model id is not a rejected one.

## Failure reporting

`analyze`, `exportReport`, and any other model-backed method preserve the DSH failure facts instead of collapsing them into one message. A failed `llm-failure` carries:

| Field | Meaning |
|---|---|
| `failureCode` | DSH provider-neutral machine-routing code: `NO_ADAPTER`, `MISSING_CREDENTIAL`, `AUTH`, `RATE_LIMIT`, `EMPTY_RESPONSE`, … |
| `message` | The DSH message prefixed with the attempted provider and model. |
| `provider` / `model` | The route the failed call was sent to. |
| `status` | HTTP status from the provider, when DSH supplied one. |

`EMPTY_RESPONSE` means the model genuinely returned no text; `NO_ADAPTER` means the configured provider is not registered in this deployment. Those two used to be indistinguishable.

The telemetry event behind a failure carries the same route as metadata, and so does the event behind a call that **worked**: `analyze`, `exportReport`, `listModels`, and `analyzeLogs` all record `provider` and `model` on success. A route that resolved to nothing is recorded as an empty string, which is how an event that predates this — one with no `provider` key at all — stays distinguishable from one where nothing resolved. Recording only failures would answer "which route broke" while leaving "which route served the calls that worked, and has it changed since?" unanswerable, and the answer is in scope at success time anyway.

`readExternalPath` preserves the reason a read failed the same way, each failure carrying the attempted `path`: `path-not-found`, `path-not-text` (the target is not a readable text file), `path-too-large` (the backend's size bound refused it), `approval-denied` for a permission or sandbox refusal, `fs-error` for anything else, and `fs-unavailable` when the deployment mounts no `fs` service. The code recorded in telemetry is the same one returned to the caller. Before this, all of them were a single `approval-denied`, so a missing file, a binary file, and a genuine refusal were indistinguishable without parsing the message.

## Remote methods

Every method declares exactly one parameter named `request`, even when it carries no input. The protocol binds arguments **by name** — the client sends `{ args: { request } }` — so a method declared with no parameter at all has its call rejected before the body runs. That is not a cosmetic difference: `listArchivedQuarters` once declared none, the host archived quarters successfully while the client's read of them returned nothing, and archiving looked like it did nothing at all. `tests/remote-signatures.spec.ts` now fails on any method that breaks the rule.

| Method | Behavior |
|---|---|
| `getOrCreateCurrentWeek(request)` | Creates or returns the current week. `provider`/`model` are optional overrides. |
| `getWeek(request)` | Returns one week by id, or `null` when it does not exist. |
| `listWeeks(request)` | Lists weeks in a range, newest first. |
| `addEntry(request)` | Adds an entry to a week. Creates the week if it does not exist. |
| `updateEntry(request)` | Updates an entry's content. Editing a past week requires `force: true`. |
| `deleteEntry(request)` | Deletes an entry from a week. Past weeks require `force: true`. |
| `analyze(request)` | Runs AI analysis (organize / summarize / analyze) over a period's entries. Returns `no-entries` when the period is empty, `llm-failure` when the model call fails. |
| `exportReport(request)` | Exports a Markdown work report for a period using the model. |
| `analyzeLogs(request)` | Reads telemetry failures for every configured plugin and generates one GitHub issue report over all of them via the github-issue service. Passes the analysis window — the union of the per-plugin windows — and, per failure group, the route, the last failure time, and the attempts that followed it, so the report can say whether a failure is still happening. |
| `listPeriods(request)` | Lists the navigable periods of one dimension (week/month/quarter/year), newest first, with the week ids each contains. The period marked current is the one that owns the current week — the period containing the week's Thursday — so a week straddling a month or year boundary stays reachable from the dimension the board opens on. |
| `listMemory(request)` | Lists the long-term memory entries — the result every successful `analyze` appended to the ledger — newest first. Optional `period` filter and `limit` (default 50); an unreadable ledger returns `ledger-error`. |
| `archiveQuarter(request)` | Archives one quarter by label. Anything that is not a `YYYY-Qn` label is rejected with `invalid-quarter-label`. |
| `unarchiveQuarter(request)` | Removes a quarter from the archive and reports whether a row was actually removed. |
| `listArchivedQuarters(request)` | Lists archived quarters, oldest first, each with the week ids the host resolved for it. |
| `listArchivedSessions(request)` | Lists the sessions in DSH's official archive, newest first, with titles, their workspace, and the weeks already summarized. Subagent sessions are excluded. Titles come from the host projection cache; only a session it cannot answer for folds its log. |
| `summarizeSession(request)` | Summarizes each requested archived session into one memo week, in the language and at the length the request asks for. One entry per session; `force: true` replaces an existing summary instead of duplicating it. |
| `pluginInfo(request)` | Reports the running package version and the configured update target, without a network read. |
| `checkUpdate(request)` | Asks the configured npm registry for the latest `updatePackageName` version, reports whether it is newer, and renders the exact `dsh plugin` command that installs it. Never installs anything; a failed lookup is `update-check-failed`. |
| `listModels(request)` | Reports the route AI calls would use, then every registered provider with the models it advertises. Never fails: a provider that cannot be listed keeps its own `error`, and an unreadable registry comes back empty with `catalogError`. |

The table lists what a caller can reach over the Remote surface. `readExternalPath` is deliberately absent from it: the method still exists and still returns a file's text, but with no `@Remote` registration it has no wire name, so no request can address it.

### No approval outside a turn

Every method in this table arrives between turns: the panel calls it after a click, not while an agent turn is open. `ctx.approval.request()` requires an open turn and an `agent`, and its `approval/asked` + `approval/decided` audit pair is the unit a turn commits and replays — so a UI-initiated call cannot prompt, and no human confirmation can exist there. `readExternalPath` stays host-internal for that reason as much as for its missing transport: a sensitive operation cannot borrow approval from a surface that has no turn.

Do not stand in for approval with a self-issued one-time token or a client-side dialog. Both sit on the same addressable surface as the method they guard, both bypass the deployment's configured `ask` / `never` policy, and neither produces an approval audit; a confirmation only the guarded code can check confirms nothing. A capability that genuinely needs consent has exactly two compliant shapes: keep it inside the host with no `@Remote` registration, or expose it as a turn-time tool that goes through `ctx.approval`. Narrowing the exposed surface is the fix, not rebuilding consent on the client.

The behavior was verified against DSH `0.2.1-rc.2` and `0.2.1-rc.4`; the upstream question and this repository's tracking issue are linked from [#103](https://github.com/zhangj1164/dsh-mega-plugins/issues/103).

### What one log analysis covers

One report, not one per plugin: the packages of a suite are installed, broken, and fixed together, and a report that covers only `memo` cannot mention the `github-issue` failure that broke this panel's own issue editor — which is exactly the failure that went unseen. Totals add up across plugins, the window is the union of the per-plugin windows, and failure groups arrive together sorted by failure count; each group already carries its plugin's prefix in `featureCodeRef`, so groups from different plugins cannot collide. The request may name its own `pluginIds`; a deployment trims the default with `Config.logAnalysisPlugins`. An empty set is refused with `no-plugins-configured` rather than reported as an empty suite, because a report that read nothing and a suite that recorded nothing are not the same claim.

## Quarter archive

Archiving a quarter is a durable marker, not a move: the memo weeks stay exactly where they are, and an archived quarter is one row in its own storage domain (`memo_archive`, table `quarters`) holding `{ label, archivedAt }`. Nothing is copied, so unarchiving cannot lose content and an archive can never disagree with the memo table.

`listArchivedQuarters` returns each quarter's week ids, resolved on the host through the same period calendar that decides which weeks a quarter owns. A client only has to build a `Set` from them to know which cards are read-only, which is what makes an archive hold in **all four dimensions** without the client ever mapping a week onto a quarter across a year boundary.

The week ids are deliberately **not** stored. They follow deterministically from the label, so persisting them would be persisting a derivable copy that goes wrong the day the calendar is corrected — and would silently un-archive or over-archive cards at that point.

**The request names a quarter, never a period.** "The quarter containing the period you are looking at" has no single answer: a year spans four quarters, and a week's Monday can sit in the previous quarter while the week belongs to the quarter holding its Thursday. Resolving a quarter from a period's start timestamp would therefore archive the wrong quarter for the week and year dimensions alike, so the archive action is offered where a quarter label is unambiguous and is never guessed anywhere else.

The domain is separate from `memo` rather than a second table beside `weeks`, so a problem opening the archive can never stop the memo table from opening. The name is `memo_archive`, not `memo-archive`: a storage-domain name must match `/^[a-z][a-z0-9_]*$/`.

**An archived quarter is read-only on the host.** `addEntry`, `updateEntry` and `deleteEntry` all refuse a week inside an archived quarter with the failure code `quarter-archived`, and refuse it before touching the table, so a refused call changes nothing at all. Read-only is enforced here rather than only in the browser because the same Remote methods are reachable by any client, and because an archive can land while an edit dialog is already open.

The guard asks `weekIdBelongsToPeriod(weekId, 'quarter', label)` — the same Thursday rule that resolved the quarter's week ids — so the answer cannot drift from the calendar that produced them. The cost is one pass over the archived rows, which are a handful of quarters at most, on a user-initiated write.

A consequence worth stating: archiving the **current** quarter closes today as well, since "archive this quarter" is a legitimate action on the quarter in progress. The client disables its composer in that state and points at the unarchive action, so the way out is always one click away.

## Session summaries

Summaries come from DSH's own session archive: `workspaceRegistry.archivedSessionIds` decides which sessions are eligible, and `sessionQuery` supplies titles, headers, and the model-visible surface. Both are read through `ctx.get()`, so a deployment without them still boots memo; the picker then reports `session-service-unavailable` with the missing service's name instead of rendering an empty archive.

**One call per session, one entry per session.** Each selected session is rendered to a transcript of user and assistant text (system prompts, tool results, and tool-synthesized user turns are skipped), trimmed to `sessionSummaryTranscriptMaxChars` by keeping the head and tail around an elision marker, and summarized by its own model call. The result is appended to the target week as one text entry, so a weekly view reads as "what did each conversation produce" and one long session cannot crowd out the others. Subagent sessions are excluded from the picker: they are the model's own delegation, not the user's work.

**Language and length follow the reader.** The browser sends its active UI language (`zh` or `en`) and the length chosen in the picker; the host resolves them against `sessionSummaryLanguage` and the `[100, sessionSummaryMaxCharsLimit]` window, then substitutes `{language}` and `{maxChars}` into `sessionSummaryPrompt`. The default prompt asks for Simplified Chinese or English accordingly and keeps the summary near the target length, so a Chinese board no longer receives an English summary. A deployment-forced `zh` / `en` overrides the browser, and a custom prompt that omits a placeholder opts out of that axis.

**Provenance is recorded, not inferred.** Every generated entry carries `originSessionId`, `updateEntry` preserves it, and the host refuses a second summary of the same session in the same week with `already-summarized` unless `force: true`, which replaces that entry instead of adding a duplicate. The source annotation is rendered on the host after the model returns, from `sessionSummarySourceTemplate` (the `{sessionId}` and `{sessionTitle}` placeholders); the model never sees it and cannot forge it, and an annotation added in the browser would be absent from every other client.

**Target week and failures.** `weekId` on the request wins, otherwise the host's current ISO week; the client sends the same target week the composer uses, so "the week I am looking at" means one thing on the board. A per-session failure (unreadable log, empty transcript, model failure) stays inside that session's outcome, so one bad session does not discard the summaries that succeeded. A target week inside an archived quarter is refused with `quarter-archived` before any write.

**The picker is fast and filterable.** `listArchivedSessions` answers titles from `sessionProjectionCache.cachedSnapshot(header, ['title'])` at zero I/O, and folds only the sessions the cache cannot answer for: folding one title replays that whole log, which is what made a few dozen archived sessions take seconds. Each row carries its workspace, resolved from the registry's synchronous projection, so the panel groups by project and filters by search text, project, and time window without another host round trip. Subagent children are dropped before any title work, and the refresh button re-reads the archive in place instead of requiring the dialog to be reopened.

## Version and update check

The Settings page's update button reads `pluginInfo` once on mount — local facts only — and opens a dialog that calls `checkUpdate` on open. That distinction is the point: opening settings costs no network request. `checkUpdate` itself is a read-only registry lookup and the host never installs anything; it reports the running and published versions, whether the published one is newer, the target profile, and the exact `dsh plugin --profile … add --save-exact …` command. The install the dialog can run on request goes through the deployment's own `pluginManager/installBundle`, so the profile lock, compatibility check, and rollback stay platform concerns rather than something this service re-implements.

Package name, registry, profile, and timeout are Config fields so a fork or mirror can retarget the check without editing code.

## Four-dimension periods

The memo UI navigates weeks, months, quarters, and years over the same cards. `@zhangj1164/dsh-memo/period` owns that calendar math so the host and the UI cannot disagree about which card belongs where.

Period labels are pinned: `2026-W36`, `2026-09`, `2026-Q3`, `2026`.

One rule decides ownership: **a week belongs to the period containing its Thursday** — the same convention that decides which year owns the week, so `2025-12-29` is `2026-W01`. Because every week has exactly one Thursday, the week lists tile the timeline: the twelve months and the four quarters of a year each cover that year's weeks exactly once, with no gap and no overlap. `weekIdsInPeriod` is the enumeration of `weekIdBelongsToPeriod`, so a card cannot be listed under one period and highlighted under another.

Two defects lived in the previous prefix-based check and are covered by tests now:

- Quarter membership used the `YYYY-` prefix shared with month labels, so every quarter of a year matched `Q1`.
- Week labels took the calendar year of the week's Monday, so a week at a year boundary was off by one year.

## Shared LLM text helper

`@zhangj1164/dsh-memo/llm-text` exports `streamLlmText(llm, route, system, userText)`, the one place that turns a DSH stream into either collected text or preserved failure facts. Other host plugins that ask a model for a single block of text should use it instead of re-implementing the stream loop: the hand-rolled copies are what dropped `chunk.reason.failure` and reported every failure identically.

## Past-week force gate

The current week is always editable. Editing or deleting entries in a past week requires `force: true` to acknowledge that AI analysis results may change. This prevents accidental mutation of historical records without explicit consent.

## Bundle layer and installation

This package declares `dsh: { bundle: { patch: "./cordis.patch.yml" } }`. The patch inserts exactly two rows — `memo` and `ui-memo` — and nothing else. Every composition entry id in this suite has one owning bundle: `telemetry` belongs to `@zhangj1164/dsh-telemetry`, `github-issue` to `@zhangj1164/dsh-github-issue`, and `memo` plus `ui-memo` to this bundle. No two bundles insert the same id, so any subset of the suite composes and the whole suite installs with the obvious command:

```sh
dsh plugin --profile web add @zhangj1164/dsh-telemetry @zhangj1164/dsh-github-issue @zhangj1164/dsh-memo @zhangj1164/dsh-client-ui-memo-settings
```

The `ui-memo` row resolves without being named: `@zhangj1164/dsh-client-ui-memo` is a regular dependency of this package, and a profile installs a bundle's dependencies. The other two must be named to get their services. A profile sets `autoInstallPeers: false` (`${DSH_HOME}/profiles/<name>/pnpm-workspace.yaml`), so an install brings in what the command names plus what those packages depend on, and never a peer dependency.

Those two services are optional, not injected. The memo service activates with the storage domain alone, and `capabilities` reports which of them this deployment provides together with the command that installs a missing one. A solo install therefore boots — memos, analysis, and export work — and the board marks the two features it cannot run: Log Analysis needs telemetry, Add Issue needs github-issue, and pressing either button names the bundle to install instead of reporting a failed call.

The panel has to be a regular dependency, and its range has to be plain. Declaring it as a peer is what left an earlier release with the row inactive and the sidebar without a memo entry, because the profile never installs a peer. The range stays a plain `^0.7.0` rather than `workspace:^` because `pnpm publish` rewrites a `workspace:` range while a manifest pnpm reads out of a git checkout is never rewritten — a `workspace:` dependency fails that install with `ERR_PNPM_WORKSPACE_PKG_NOT_FOUND`. `linkWorkspacePackages` in the root `pnpm-workspace.yaml` keeps the local checkout linked instead, and `pnpm run verify-bundle-entries` fails when a bundle names a workspace package it does not depend on or depends on through the workspace protocol.

This package formerly inserted the `github-issue` row itself. That made the suite installable with one command, but it also gave the same entry id two owners, so naming every package — the obvious way to install the suite — was a boot failure (`duplicate loader entry id: github-issue`) rather than a merge. One owner per id is the property that makes subsets composable, and `pnpm run verify-bundle-entries` enforces it.

### From this repository instead of the registry

The same three bundles install straight from the monorepo when no registry release is available or wanted. pnpm selects a package inside a repository with a `path:` parameter that belongs to the committish, after the `#`:

```sh
dsh plugin --profile web add \
  "github:zhangj1164/dsh-mega-plugins#path:packages/telemetry/dsh-telemetry" \
  "github:zhangj1164/dsh-mega-plugins#path:packages/github-issue/dsh-github-issue" \
  "github:zhangj1164/dsh-mega-plugins#path:packages/memo/dsh-memo"
```

A git-fetched manifest keeps its declared ranges, so that install takes the published `@zhangj1164/dsh-client-ui-memo` from the registry as this package's dependency. Name the panel's path as well when the change under test is a browser-side one, so the panel comes from the checkout too:

```sh
  "github:zhangj1164/dsh-mega-plugins#path:packages/client/ui-memo"
```

A git install fetches source, so this package's `prepare` script builds `lib/` during the install. pnpm ≥10 refuses to run it until the profile authorizes the build: the first `add` fails with `ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED`, and the repository README records both the commit-independent `allowBuilds` keys that fix it and the pinning caveat that comes with authorizing a build. The key names the repository, so it covers the panel as well when its path is named.

## Requirement mapping

- **Req 1** — `addEntry` supports `text`, `image`, and `file` entry types; the UI panel records text entries.
- **Req 2** — `getOrCreateCurrentWeek` auto-creates or loads the current ISO week (Monday start, Sunday end) as the storage point.
- **Req 3** — `updateEntry` and `deleteEntry` enforce `past-week-requires-force`: editing a non-current week requires `force: true` to acknowledge that AI analysis results may change.
- **Req 4** — `analyze` and `exportReport` accept a period (`week` / `month` / `quarter` / `year`) and collect entries across matching weeks.
- **Req 5** — `readExternalPath` reads a local file path through the `fs` service and returns its text. It is host-internal: no `@Remote` registration, hence no endpoint, no call site anywhere in the repository, and no consent dialog to build. The method stays on the service as the host-side implementation a later transport can build on; until one exists, nothing can invoke it.
- **Req 6** — `exportReport` generates a standard work report in Markdown, ready for review and export as `.md`.
- **Req 7** — Every key action calls `ctx.telemetry.track()` / `ctx.telemetry.trackError()` with a `featureCodeRef` anchor.
- **Req 8** — `analyzeLogs` reads telemetry failures via the `telemetry` service, generates a GitHub issue report via `githubIssue`, and returns the report + prefill URL.
- **Req 12** — Telemetry and GitHub issue are separate generic plugins, each shipping its own bundle. The memo service reads both with `ctx.get` and activates without either: a deployment that installs only this package keeps memos, AI analysis, and export, while `capabilities` reports the missing service and the board offers the command that installs its bundle.

## Known Limitations

- **Week-keyed only** — entries are organized by ISO week; there is no free-form date or tag system.
- **Model route is deployment configuration** — `analyze` and `exportReport` fail with `llm-failure` and a `failureCode` when no route resolves or the configured route is not registered. Set `provider`/`model` here or rely on `agentDefaultModel`.
- **Telemetry and github-issue are optional services** — Log Analysis needs telemetry, and Add Issue needs github-issue. Without them the board still works, and each button that needs one shows the bundle to install rather than a failed call.
- **No file import in the panel** — `readExternalPath` is host-internal and has no call site, so nothing in the board imports a file today.
