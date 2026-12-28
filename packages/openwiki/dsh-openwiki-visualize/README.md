# @zhangj1164/dsh-openwiki-visualize

English | [中文](README.zh.md)

OpenWiki preview and knowledge retrieval for DSH Web: it finds the OpenWiki in the selected workspace, serves it with the official `openwiki visualize` reader on loopback, embeds it in the right Sidebar, and adds MCP-backed knowledge search with an AI interpretation, with openwiki and DSH environment checks and plugin self-update.

## What it does

| Capability | How |
|---|---|
| Detects an OpenWiki | Reads the workspace's `openwiki/` directory and classifies it by the same markers the reader itself uses. |
| Serves it | Spawns `openwiki visualize <wiki> --port <p> --no-open` and reads the port the CLI actually bound. |
| Embeds it | Registers its own right-Sidebar tab type whose body is a sandboxed iframe pointed at the loopback URL. |
| Searches the knowledge base | The OpenWiki pane switches between Reading and Retrieval. Retrieval sends `openwiki_search` through the OpenWiki MCP plugin's host RPCs and shows the returned results in their original order. |
| Explains with AI | The OpenWiki MCP host streams an AI knowledge interpretation above the results, built from the top results read in full through `openwiki_read`; citations point at the matching result and expand its evidence. |
| Reads sections inline | Clicking a result expands its sections inline. `Open in visualizer` switches back to the reader and reloads the embedded page at `#page=<id>`. |
| Guides OpenWiki MCP setup | When the session workspace's OpenWiki MCP plugin is missing, not configured, or not connected with both retrieval tools, Retrieval shows the reason and a button that opens that plugin's own configuration pane. The guidance disappears once retrieval is ready. |
| Checks the environment | Reads the openwiki version from its installed package manifest (falling back to the `--help` banner), reports the DSH release, and says whether each meets its configured floor. |
| Reports and updates itself | Shows its own version, checks the registry once at start, and can install the latest release on request. |

## Requirements

| Requirement | Why |
|---|---|
| openwiki >= 0.7.2 | The visualizer's fixed routes and its lack of framing restrictions are what this plugin embeds. |
| DSH >= 0.3.0-rc.3 | The right-Sidebar tab registry and its two-stage tab-type contract on the supported runtime. |
| A workspace whose project has an initialized OpenWiki | There is nothing to serve otherwise, so run `openwiki --init` in the project first. |
| `@ltgz/dsh-openwiki-mcp` `>=0.1.0 <0.3.0` (optional; `0.2.0` or later for Retrieval) | Provide the per-workspace read-only OpenWiki MCP session, the retrieval readiness state, search results and the AI interpretation. Without it, or with an older version, the reader still works; Retrieval only shows setup guidance. |
| Browser internet access while previewing | The reader loads force-graph, marked, DOMPurify, Mermaid, and Google Fonts from CDNs. |

## Install

```sh
dsh plugin --profile web add @zhangj1164/dsh-openwiki-visualize
```

One row is inserted, because this package owns both halves: the host service is the plugin body, and the browser half is discovered from the same manifest's `dsh.client` declaration.

## Configuration

Every value below is a `Config` field with a schema default, so a deployment overrides only what it needs in its own `cordis.patch.yml`.

| Field | Default | Meaning |
|---|---|---|
| `minOpenwikiVersion` | `0.7.2` | Lowest openwiki the preview will drive. |
| `minDshVersion` | `0.3.0-rc.3` | Lowest DSH release this plugin targets on the supported runtime. |
| `wikiDirName` | `openwiki` | Wiki directory, relative to the workspace. |
| `defaultPort` | `4321` | Preferred port; the CLI increments past a busy one. |
| `portAttempts` | `20` | Ports to consider, matching the CLI's own budget. |
| `registryUrl` | `https://registry.npmjs.org` | Where the update check asks. |
| `packageName` | this package | The package the update check and action address. |
| `openwikiCommand` | `openwiki` | The CLI that is probed and spawned. |
| `dshCommand` | `dsh` | Used only by the update action. |
| `profileName` | `$DSH_PROFILE` or `web` | Profile the update action installs into. |
| `dshVersionPackages` | `@deepseek-ai/dsh-base`, `@deepseek-ai/dsh-web-app` | Manifests consulted for the running DSH release. |
| `updateCheckOnStart` | `true` | Whether to check the registry as the plugin starts. |
| `spawnTimeoutMs` | `15000` | How long any one child process may take. |
| `registryTimeoutMs` | `8000` | How long the registry request may take. |
| `defaultWorkspacePath` | empty | Workspace used when a caller names none. |

## How the preview is embedded

The pane is an iframe pointed straight at `http://127.0.0.1:<port>`. That needs no proxy because the openwiki server sends neither `X-Frame-Options` nor a `frame-ancestors` directive, so a cross-origin embed is permitted; its remaining CSP directives then govern the framed document rather than the host page.

### The tab type

A right-Sidebar tab type is registered in two stages. The static definition goes on `ctx.sidebarRightTabs` with the package name as its `id`, because the registry requires an id unique across every registration, and that id is also the key the body registers under: a `kind` can be taken over by another implementation, while an `id` cannot.

### The entry button

The button lives in `conversation.session.header.utilities` at order `-20`. `open-in-app` holds `-10` in that list, so this entry renders immediately to its left, beside the control that opens the workspace locally. The button disables itself, with the reason in its tooltip, when the workspace has no OpenWiki or the installation is below the floor, so it never opens an empty pane.

## Knowledge retrieval

Retrieval lives in the same right-Sidebar pane as the preview: the toolbar switches between Reading and Retrieval without unmounting the embedded reader, and the Retrieval view follows the session's workspace and shows its name. The dependency on `@ltgz/dsh-openwiki-mcp` is an optional peer dependency, declared so installations know about the pairing but never pulled in transitively; both plugins stay separate bundles in `dsh.profile.bundles`. At runtime the view calls that plugin's `openwikiMcp` host namespace through the shared `/api` connection. It is enabled only when the MCP manager reports the workspace's OpenWiki server as connected and exposing both `openwiki_search` and `openwiki_read`.

Submitting a query searches the workspace's knowledge first and then starts an AI knowledge interpretation above the results. The interpretation is generated by the OpenWiki MCP host from the top results read in full, streams into the pane, supports citations that expand the matching result, and can be stopped or regenerated; a failed or unavailable model never hides the direct results. The first version keeps no history, has no cross-workspace picker and no model picker. Clicking `Open in visualizer` asks the reader to open the whole page: the bundled OpenWiki reader only accepts `#page=<id>` on first load, so chapter-level deep links are out of scope.

## The Host Remote

The browser half reaches this plugin's own host only through these methods, under the `openwikiVisualize` namespace. Knowledge retrieval uses the separate `openwikiMcp` namespace documented in `@ltgz/dsh-openwiki-mcp`.

| Method | Returns |
|---|---|
| `environment` | The openwiki and DSH versions, and whether each passes its floor. |
| `workspace` | Whether the workspace has a wiki, its path, its strongest marker, and its page count. |
| `status` | Whether the visualizer is serving, and where. |
| `start` | Starts the visualizer and returns the port it bound. |
| `stop` | Reaps the child. |
| `version` | This plugin's version and its update posture. |
| `checkUpdate` | A live registry check. |
| `update` | Runs the profile install command and reports whether a reload is needed. |

## Self-update

Checking and installing are separate steps on purpose. The check runs once as the plugin starts and may be automatic, but it never installs anything. Installing rewrites the profile's dependencies, so it happens only when it is asked for, and it reports the exact command it ran so the same step can be repeated by hand.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| The entry button is disabled and says there is no OpenWiki | The workspace's project has no initialized wiki. Run `openwiki --init` at the project root. |
| It says openwiki is below the minimum | The installed CLI is older than `minOpenwikiVersion`. Upgrade it, or lower the floor for this deployment. |
| The pane stays empty and offers Retry | The visualizer did not come up; the failure text names the command and the timeout that produced it. |
| The pane loads but renders unstyled | The reader's CDN assets were unreachable. The frame is fine, but the page needs internet. |
| The tab cannot be opened at all | The profile composes no right Sidebar, so there is no tab registry to register into. The host log says so. |
| Retrieval says OpenWiki MCP is not ready | Install and enable `@ltgz/dsh-openwiki-mcp` in the same profile, configure it for this workspace, and make sure its server is connected. The button opens its configuration pane; the view re-checks readiness every few seconds. |
| The AI interpretation is missing or fails | The direct search results stay visible. The message in the interpretation area names the cause, usually no available model route; check the OpenWiki MCP plugin's `llmProvider`/`llmModel` or the deployment default model. |

## Development

```sh
pnpm run build && pnpm run test && pnpm run gates
```

The pure decisions — version comparison, banner parsing, port candidates, and wiki classification — live in `src/environment.ts` and are tested without a machine that happens to have openwiki installed. The host service is tested against a stubbed subprocess and registry, including a temporary global-install layout for manifest-based version discovery, and the browser half against a fake client context.

The verified openwiki surface this plugin builds on, and the browser-plugin survey that preceded it, are recorded in [the OpenWiki visualizer reference](../../../docs/openwiki-visualize-reference.md) and [the browser plugin analysis](../../../docs/browser-plugin-analysis.md).

## License

MIT.
