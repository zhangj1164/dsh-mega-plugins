# AGENTS.md — dsh-mega-plugins

Six DSH plugins, developed as a pnpm monorepo following the [DSH plugin contribution](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.md) pattern: the memo suite (local-only storage, AI analysis, and its browser board plus Settings page) and an OpenWiki preview for the Web right Sidebar.

## Repository layout

```
packages/
  telemetry/dsh-telemetry/        # Generic local telemetry tracker (storage-domain KV)
  github-issue/dsh-github-issue/   # GitHub issue generation and optimization (LLM)
  memo/dsh-memo/                  # Week-keyed memo service (depends on the other two)
  client/ui-memo/                 # Browser-side UI panel (depends on @zhangj1164/dsh-memo + @zhangj1164/dsh-github-issue)
  client/ui-memo-settings/        # Memo Settings page; writes the memo Host's volatile Config through ctx.configForms
  openwiki/dsh-openwiki-visualize/ # OpenWiki reader in a self-owned right-Sidebar tab
scripts/
  tsdown.client.ts                # Shared tsdown preset for a package's browser client half
  verify-translation-pairing.ts   # Bilingual README consistency gate
  verify-package-exports.ts       # Declared exports/types targets must exist
  verify-client-bundle-id.ts      # Built client bundles register the package name
  verify-bundle-entries.ts        # Entry ids must not collide, and every inserted row's package must be a dependency
  verify-publish-guard.ts         # Every package with a workspace: range wires the interlock
  publish-guard.mjs               # prepublishOnly: refuse a non-pnpm publish of workspace: ranges
.github/
  issue-management/               # Issue policy engine and Project board lifecycle
  ISSUE_TEMPLATE/                 # Five native Issue types with <details> folding
  workflows/                      # CI, issue policy, issue lifecycle, translation pairing
.agents/
  skills/dsh-plugin-contribute/   # DSH plugin publication and iteration skill
docs/
  plans/                          # Validated designs, dated, one per change batch
```

## Commands

```sh
pnpm install                          # install all workspace dependencies
pnpm run build                        # build all packages (tsdown)
pnpm run test                         # run all vitest tests from root (package suites + gate suites)
pnpm run gates                        # full gate suite: build + test + hygiene + doc-sync + policy (11 gates)
pnpm run gates:hygiene                # export-JSDoc gate only
pnpm run gates:doc-sync               # translation pairing + markdown links + markdown wrap
pnpm run verify-export-jsdoc          # enforce JSDoc on every exported name
pnpm run verify-package-exports       # every declared exports/types target exists in the build output
pnpm run verify-client-bundle-id      # every built client bundle registers its package name and only module-table requires
pnpm run verify-bundle-entries        # ids unique per bundle, and every inserted row names a dependency of the inserting bundle
pnpm run verify-publish-guard         # every package carrying a workspace: range runs the publish interlock
pnpm run verify-translation-pairing   # check bilingual README consistency (7 pairs)
pnpm run verify-md-links              # check relative Markdown links resolve
pnpm run verify-md-wrap               # reject hard-wrapped prose paragraphs
pnpm exec tsx scripts/publish-plan.ts plan    # release plan for the tag in the environment; the publish workflows' first step
pnpm exec tsx scripts/publish-plan.ts verify  # verify a published version's registry copy: no workspace: ranges, latest tag
node --test .github/issue-management/policy.test.mjs  # run issue policy tests (31 tests)
```

## Agent skills

The Matt Pocock engineering skills read this repo's configuration from the files below. Those files are the source of truth; this section is only the pointer.

### Issue tracker

Issues and specs live as GitHub issues in `zhangj1164/dsh-mega-plugins`, driven by the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage roles keep their own names — `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix` — and `/wayfinder` adds `wayfinder:map` plus `wayfinder:<research|prototype|grilling|task>`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `CONTEXT.md` and one `docs/adr/` at the repo root, alongside this repo's own `docs/plans/`. See `docs/agents/domain.md`.

## Mandatory workflow

`main` is always releasable. Nothing reaches it except through a reviewed pull request, and every pull request starts from a branch cut off the latest `main`. This rule is not advisory: the agent or human doing the work follows it, and the reviewer enforces it.

1. **Sync `main` first.** `git fetch origin && git switch main && git pull --ff-only origin main`. Never branch from a stale `main`, and never develop directly on `main`.
2. **Cut a branch.** `<kind>/<short-slug>`, using the same kind as the change's label — for example `fix/memo-llm-failure-passthrough`, `feat/ui-memo-settings-section`, `docs/agents-workflow`. One branch carries one coherent change.
3. **Do the work on the branch,** including tests and documentation. Commit in small, reviewable steps.
4. **Run the whole gate suite locally** with `pnpm run gates` and get it green before opening the pull request. A red gate is never pushed for CI to discover.
5. **For UI changes, verify in the running DSH Web** at `http://127.0.0.1:3080` after rebuilding the affected bundles. A passing unit test is necessary but not sufficient for a user-visible change.
6. **Open a pull request** that references at least one issue, carries exactly one `kind/*` label and at least one `area/*` label, and states what was verified and how. The pull request template lists the required sections.
7. **Merge only after the gates pass on the pull request.** Squash-merge into `main`, then delete the branch.

### Every change starts from an issue

Work that begins from a GitHub issue follows the same path as any other change: read the issue, then create the branch from `main`, implement, and open a pull request that closes the issue. An issue is a work item, not a licence to commit to `main` — the same branch → pull request → gates → merge sequence applies, with no exception for maintainers, for "small" changes, or for automation.

### Do not let a gate guard its own fix

The issue-policy workflow checks out `policy.mjs` from the default branch, so a fix to the policy itself cannot be validated on the pull request that introduces it. Land policy fixes on `main` first (through their own pull request), then re-run the blocked pull request. Do not weaken a gate to make it pass.

### Publish with `pnpm publish`, never `npm publish`

`npm publish` copies the `workspace:` protocol into the published manifest verbatim: `@zhangj1164/dsh-memo@0.1.0` shipped `"@zhangj1164/dsh-telemetry": "workspace:^"` as a peer range, `npm install` refused the package with `EUNSUPPORTEDPROTOCOL: Unsupported URL Type "workspace:"`, and pnpm only warned — which is how a manifest no npm user could install still reached the catalog. `pnpm publish` substitutes the referenced package's real version for every `workspace:` range, in `dependencies` and `peerDependencies` alike. Publish the packages that actually changed from an up-to-date `main`, then verify the registry copy: `npm view <pkg>@<version> peerDependencies` must show no `workspace:` range, and a clean-room `npm install <pkg>@<version>` must succeed.

That rule was prose, and prose did not stop the publish. Two mechanisms back it now. Every package declaring a `workspace:` range runs `scripts/publish-guard.mjs` as `prepublishOnly`, which aborts any publish whose packer is not pnpm, before packing, with the reason and the correct command; a git install is unaffected because neither npm nor pnpm runs `prepublishOnly` on an install. The guard fails closed on a packer it cannot identify. `pnpm run verify-publish-guard` then fails when a workspace package carries a `workspace:` range without that wiring, so a package that adopts one later cannot quietly ship without the interlock.

Every package under `packages/` publishes from its own `.github/workflows/publish-<short>.yml`, triggered by a `<short>-v<version>` tag on `main` and authenticated by npm trusted publishing: the job exchanges its OIDC token for a short-lived publish token, so no repository secret exists. Trusted publishing binds a connection to one workflow filename, which is why the workflows are not shared, and renaming one requires updating the package's npm `/access` page first. The per-package tag prefixes, the exact `/access` field values, the publish order and the recovery steps live in [docs/publishing.md](docs/publishing.md).

## Design principles

- **一切皆插件（Everything is a plugin）**：贯彻 DSH 的核心理念。所有功能以 Cordis 插件形式交付——通过 `ctx.plugin()` 挂载，通过 `Service` / `TypertRemoteService` 暴露能力，通过 `inject` 声明依赖，通过 `ctx.get()` 读取可选服务。禁止在插件边界之外引入裸函数模块或全局单例。新增行为优先寻找 DSH 文档化的扩展点（Service、Event、Tool、Slot、Waterfall），而非修改现有插件内部逻辑。
- **禁止硬编码（No hardcoding）**：部署可变的值必须是校验过的 `Config` 字段，可从 `cordis.yml` 配置；协议常量、外部规范和安全不变量保持固定。禁止在代码中内联 URL、端点、阈值、提示词片段、存储路径等可变值——它们必须作为 `Config` 字段或命名常量声明，并在 `package.json` 的 `dsh.bundle` / `cordis.patch.yml` 中由部署方覆盖。`DEFAULT_*` 常量或测试钩子不算可配置性。
- **UI 发起的敏感宿主操作没有确认点（No approval outside a turn）**：`ctx.approval.request()` 要求请求落在 open turn 内——`approval/asked` + `approval/decided` 审计对以 turn 为提交/重放边界——并且必须携带 `agent`；面板发起的 Remote 调用发生在 turn 之间，即便调用方能取得 `agent`，`request()` 仍会因没有 open turn 抛错，所以「用户点击 → 宿主执行敏感操作」拿不到人工确认。不要用自建一次性令牌或客户端对话框冒充审批：它们绕开部署已配置的 `ask`/`never` 策略，也不产生审批审计。这类能力只有两种合规形态：留在宿主内部（不注册 `@Remote`，如 `readExternalPath`），或包装成 turn 内的 tool 走 `ctx.approval`。核验与上游反馈见 [#103](https://github.com/zhangj1164/dsh-mega-plugins/issues/103)。

## UI guidelines

Plugin UI should read as part of the DSH Web shell rather than a separate app: follow the shell's design tokens, fill the shell's slots, and speak the shell's state language. These rules cover every browser half (`ui-memo`, `ui-memo-settings`, `openwiki-visualize`).

- **用宿主设计 Token（Use host design tokens）**：颜色、边框、状态和字体只引用宿主语义变量——`--dsw-alias-*`（如 `label-primary/secondary/tertiary`、`bg-layer-1/2/3`、`border-l2`、`state-error-primary`、`interactive-bg-hover`、`button-primary-fill`、`label-primary-foreground`）与 `--dsw-specific-*`；圆角用 `--dsw-radius-*`（xs 4 / sm 8 / md 12 / lg 16 / xl 20 / panel 28）。插件 CSS 不直接写 hex/rgb 颜色，只在面板作用域声明一次的别名里允许 `var(--token, #fallback)` 回退（如 `styles.ts` 的 `--dsh-memo-*` 映射），不要在每条规则里重复三层 `var()`。引用前先确认变量在运行中宿主的样式表里存在（`design-platform.css` 定义 `--dsw-alias-*` / `--dsw-specific-*`，`base.css` 定义 `--dsw-radius-*`）：未定义的 custom property 会静默继承，仓库曾因此让整页文字塌成一种颜色（[#228](https://github.com/zhangj1164/dsh-mega-plugins/pull/228)）。宿主没有对应 token 时，先质疑这个颜色是否该由插件决定，不要写死。
- **间距与几何（Geometry）**：常规控件高 32px、圆角 `--dsw-radius-sm`（8px）；卡片 `--dsw-radius-md`（12px）；对话框和浮层 `--dsw-radius-lg`（16px）；区块内边距取 16/24px 的倍数，控件间距用 4/8px 步进。hover/press 只改颜色或透明度，不引起布局位移。
- **填充宿主 Slot，而不是重画整块（Fill a slot, don't redraw the pane）**：优先通过 `ctx.slots.inject(...)` 注册到宿主预留的位置（如 `conversation.chat.markdown.fence`、`sidebar.panellist`、`main`），只渲染插槽内部的内容；外层布局、滚动、排版和字体交给宿主。自绘一整个面板是视觉割裂的主要来源。
- **克制的状态语言（Restrained state language）**：每个状态只给一个语义信号——成功用细勾加三级文字色，保持安静；运行中才用强调色和呼吸动画；失败才提亮整行并用错误红字。不要给同一个状态同时叠加描边、色带和圆点。
- **动效按角色分层（Motion by role）**：hover/press 反馈 120–180ms；布局或引导页过渡约 760ms 且可中断；拖拽逐帧跟随指针，不做插值。
- **加载与空状态是 UI 的一部分（Loading and empty states）**：加载中用 Skeleton 或 Spinner；空列表给 EmptyState 文案和下一步引导。这些非主路径界面往往决定专业感。
- **独立面板用与宿主对齐的组件原语（Host-aligned primitives）**：不交付浏览器默认控件，也不为每个按钮、输入框、对话框手写一套样式；优先复用宿主组件原语，或引入继承宿主变量的轻量组件库。本仓库的样式仍以 `CSS_TEXT` 常量交付、类名带包前缀、`<style data-dsh-plugin="...">` 挂载并由 `ctx.effect` 的 disposer 移除（见 Conventions）。
- **在运行中的 DSH Web 验证两套主题**：改完 UI 后重新构建受影响的 client bundle，在 `http://127.0.0.1:3080` 的浅色与深色主题下检查状态、空态和悬停反馈；单测通过不能证明 token 解析正确。

## Conventions

- **ESM everywhere** (`"type": "module"`). Each package uses `tsdown` with `fixedExtension: false` to emit `.js`.
- **Browser client halves**: a package declaring `dsh.client` builds its browser half through `scripts/tsdown.client.ts` (`clientBundle(id, libEntry)`), the port of the DSH workspace preset. The `id` argument must be the package's manifest `name` — the host composes the boot graph from that name and the browser refuses a bundle registering anything else — and the preset fails the build when the two disagree. The preset's `PLATFORM_MODULES` mirrors DSH's shell seed table, so it is the one place to update when the shell gains or drops a platform module. `pnpm run verify-client-bundle-id` then re-checks the emitted `lib/client.js`: its registration id must be the package name, every `require` must be a platform module or a row declared in `dsh.client.inject`/`dsh.client.external`, and every declared row must resolve to a package that itself declares `dsh.client`. Styles ship as TypeScript constants; the preset carries no CSS pipeline.
- **Shared devDependencies at root**: tooling duplicated across packages (`vitest`, `tsdown`, `typescript`, `@types/node`) is declared once in the root `package.json` `devDependencies`, not repeated in each package. Each package declares only its own package-specific devDependencies and peer duplicates.
- **Tests required**: every package under `packages/` must have a `tests/` directory with at least one `.spec.ts` file, and all tests must pass via `pnpm run test` (which runs `vitest run` from the repo root). The root `vitest.config.ts` discovers all packages via `packages/*/*/tests/**/*.spec.{ts,tsx}` — no per-package `vitest.config.ts` is needed, mirroring the official DSH pattern. The `gates` aggregate includes the `test` gate and fails the build on any broken test. New packages must add tests before their first release.
- **Workspace protocol**: `workspace:` ranges stay in `peerDependencies` and `devDependencies`, never in `dependencies`. `@zhangj1164/dsh-memo` declares `workspace:^` / `workspace:*` for its `@zhangj1164/dsh-telemetry` and `@zhangj1164/dsh-github-issue` peer and dev dependencies, and `@zhangj1164/dsh-client-ui-memo` for its memo and github-issue peers. A peer range is not evaluated at install time and pnpm only warns about it, so those ranges resolve inside the workspace and survive a git install. A `dependencies` range is evaluated: `pnpm publish` rewrites it, but a manifest read straight from a git checkout keeps `workspace:` and pnpm refuses the install with `ERR_PNPM_WORKSPACE_PKG_NOT_FOUND`. A package that must install as a dependency therefore carries a plain range (the memo bundle's `@zhangj1164/dsh-client-ui-memo: ^0.7.0`), and the root `pnpm-workspace.yaml` sets `linkWorkspacePackages: true` to link the local checkout instead. `npm publish` publishes ranges as written (see Publish with `pnpm publish`, never `npm publish`).
- **Bundle layers**: `@zhangj1164/dsh-telemetry`, `@zhangj1164/dsh-github-issue`, `@zhangj1164/dsh-memo` and `@zhangj1164/dsh-client-ui-memo-settings` each declare `dsh.bundle` with their own `cordis.patch.yml`, so any of them can be installed on its own. Every composition entry id has exactly one owning bundle: `telemetry` belongs to `@zhangj1164/dsh-telemetry`, `github-issue` to `@zhangj1164/dsh-github-issue`, `memo` + `ui-memo` to `@zhangj1164/dsh-memo`, and `ui-memo-settings` to `@zhangj1164/dsh-client-ui-memo-settings`. DSH applies bundle layers in `dsh.profile.bundles` order with no transitive resolution, and a later layer cannot remove an earlier layer's insert, so two bundles inserting one entry id is a boot failure rather than a merge. `${DSH_HOME}/profiles/*/pnpm-workspace.yaml` sets `autoInstallPeers: false`, so a profile installs the packages named on the command line plus their dependencies and none of their peers; a bundle row naming a package therefore only resolves when the inserting bundle depends on that package. `@zhangj1164/dsh-memo` inserts the `ui-memo` row and depends on `@zhangj1164/dsh-client-ui-memo` as a regular range, so the suite is installed by naming its four bundles: `dsh plugin --profile web add @zhangj1164/dsh-telemetry @zhangj1164/dsh-github-issue @zhangj1164/dsh-memo @zhangj1164/dsh-client-ui-memo-settings`. `@zhangj1164/dsh-client-ui-memo` declares `dsh.client` but no `dsh.bundle`, so `dsh plugin add` reports it as a plain dependency, and that warning is expected — the package still needs no name of its own. `@zhangj1164/dsh-client-ui-memo-settings` carries its own bundle instead, and its page registers only while the deployed memo Host serves the `memo` settings namespace. Installing fewer bundles is a supported deployment, not a broken one: `@zhangj1164/dsh-memo` reads `telemetry` and `githubIssue` with `ctx.get` rather than `inject`, so a profile that names only it boots with no pending row, and its `capabilities` Remote tells the board which of the two services are missing and which command installs each ([#197](https://github.com/zhangj1164/dsh-mega-plugins/issues/197)). `pnpm run verify-bundle-entries` fails on any workspace bundle that inserts an entry id another workspace bundle already inserts; a patch that shares an id but records the exclusion with the marker `not both` is reported instead of failed, so a deliberate overlap stays expressible. The same gate fails a row whose package the inserting bundle does not declare in `dependencies`, or declares through a `workspace:` range — the rule the memo panel's declaration exists to satisfy ([#194](https://github.com/zhangj1164/dsh-mega-plugins/issues/194)).
- **Installing from git**: a package inside this monorepo is selected with a `path:` parameter belonging to the committish — `github:zhangj1164/dsh-mega-plugins#path:packages/memo/dsh-memo`, and `github:zhangj1164/dsh-mega-plugins#<sha>&path:packages/memo/dsh-memo` to pin a commit. `path:` after the `#` is the entire syntax, because pnpm parses the committish into `{ref, path}`; an `&path:` written against the repository URL is taken as part of the repository name and the fetch fails with a missing-repository error rather than a path error. A git install fetches source, not build output, so `prepare` builds `lib/`, and pnpm ≥10 blocks that build until the profile's `pnpm-workspace.yaml` authorizes it. pnpm prints a commit-pinned `allowBuilds` key; the durable form names the repository instead — `'@zhangj1164/dsh-memo@git+https://github.com/zhangj1164/dsh-mega-plugins.git': true` — and keeps matching after a push. A git-installed manifest also keeps `workspace:^` in its sibling peers, since nothing rewrites a manifest read straight from a checkout: pnpm prints a peer warning and the boot is unaffected, because a profile names every package the boot needs and sets `autoInstallPeers: false`.
- **Standard TypeScript decorators**: `@Remote` decorators on `TypertRemoteService` subclasses require the shared `standardDecorators()` Vite plugin in `scripts/vitest-decorators.ts`, applied globally by the root `vitest.config.ts`. The plugin is a no-op for files without decorator syntax, so it applies safely to every package without per-package config.
- **Bilingual READMEs**: every README is a complete pair (`README.md` + `README.zh.md` + `README.i18n.yaml`). After editing either side, bring the other along and re-record with `pnpm run verify-translation-pairing --write --all`.
- **Issue management**: Issues carry exactly one category label (`bug` or `enhancement`), keep their body's visible text under 50 units outside a collapsed `<details>` block, and must not carry `kind/*` labels — those are PR-only. PRs must reference at least one Issue, carry exactly one `kind/*` label, and at least one `area/*` label. The policy engine in `.github/issue-management/policy.mjs` enforces these rules mechanically: `policy.mjs issue` runs on `issues` events from the event payload alone, `policy.mjs pr` runs on PR events. A closed Issue is out of scope: it was filed under whatever rules existed then, and rewriting its labels or body to satisfy today's rule would edit history instead of enforcing the tracker's policy on work that is still moving. Two checks are still opt-in. The native Issue Type is not enforced, because types are an organization-only GitHub feature and a user-owned repository reports none for any Issue. The Project Status is enforced only when the repository variable `DSH_MEGA_PLUGINS_PROJECT_GATE` is `true` and the secret `DSH_MEGA_PLUGINS_ISSUE_TOKEN` holds a classic PAT with the `project` scope: a Projects v2 board owned by a user account is out of reach for a GitHub App token and for a fine-grained PAT alike, so that switch is the only way the gate can read it. With the switch off, `policy.mjs issue` validates the event payload alone and an absent Status means "not checked" rather than a violation.
- **This project is based on the DeepSeek Harness framework** and references official implementations. The `policy.mjs`, issue templates, and PR template are adapted from the [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) repository under BSD-3-Clause.

<!-- OPENWIKI:START -->

## OpenWiki

This repository has a generated `openwiki/` evidence index. It is optional just-in-time context, not required startup reading.

- Do not enumerate, preload, or search wikis at task start. Use retrieval when the user asks for it, when unfamiliar architecture or dependency behavior materially affects the task, or when source inspection leaves an important uncertainty. Stop once the question is grounded.
- When those conditions apply and OpenWiki retrieval tools are available, use `openwiki_search` for just-in-time context and `openwiki_read` for the relevant complete sections. If search returns `workspace_required`, ask which listed workspace to use and retry with its ID.
- Use `openwiki_list_workspaces` or `openwiki_list_wikis` when workspace membership itself needs to be discovered.
- If the retrieval tools are unavailable, read `openwiki/quickstart.md` and follow its links to the relevant pages.
- Treat source code and tests as authoritative. A brief's unknowns and review items are verification gaps, not automatic requirements.
- Prefer the narrowest quiet validation that proves the changed behavior. Preserve complete failure output.

Use the repository's documented maintenance process to refresh generated pages after source changes. Check its configuration and completed runs before relying on automatic updates. Do not hand-edit generated OpenWiki pages unless explicitly asked; prefer updating source code/docs and letting OpenWiki regenerate.

<!-- OPENWIKI:END -->
