# Changelog

Notable changes to the packages published from this repository. Entries are grouped by release date and name the package and version they shipped as; the npm registry holds the authoritative manifest for each one.

Earlier releases are not backfilled here. `git log` and `npm view <package> time --json` are the record for those.

## 2026-12-28

### @zhangj1164/dsh-openwiki-visualize 0.3.1

**Fixed**

- Environment detection now reads the installed OpenWiki version from the `openwiki` package manifest before falling back to the `--help` banner. OpenWiki 0.11.0's non-TTY help only prints an Ink raw-mode error, so the old banner scrape could not find a version and reported `meetsMinimum: false`; the gate now resolves 0.11.0 and still compares it with the semver minimum ([#264](https://github.com/zhangj1164/dsh-mega-plugins/pull/264)).

### @zhangj1164/dsh-client-ui-memo 0.9.0

**Added**

- Every memo card can now start a new session in a workspace and pre-fill that session's composer with the card's text. The action appears as a 新建会话 icon on the card and as a labelled button in the detail and edit dialogs. One workspace is used directly; several open a searchable single-select picker that lists each workspace by title and path, where arrow keys and Enter work and the last confirmed workspace is only the highlighted default. A blank card, an empty workspace list or a list still loading disables the action and its tooltip says why. The card text is inserted verbatim, never sent, and the card records nothing; the edit-dialog action first saves the live textarea text and creates only after that save succeeds, and a failure stays on screen with a retry ([#259](https://github.com/zhangj1164/dsh-mega-plugins/pull/259)).
- New peer dependencies on the DSH client services the flow uses: `@deepseek-ai/dsh-api-session-controller`, `@deepseek-ai/dsh-api-workspace-controller`, `@deepseek-ai/dsh-client-ui-conversation` and `@deepseek-ai/dsh-client-ui-workspace`, all `^0.3.0-rc.3` ([#259](https://github.com/zhangj1164/dsh-mega-plugins/pull/259)).

### @zhangj1164/dsh-memo 0.8.1

**Changed**

- The bundle's `@zhangj1164/dsh-client-ui-memo` dependency is raised to `^0.9.0` so it installs the panel released alongside this host ([#259](https://github.com/zhangj1164/dsh-mega-plugins/pull/259)).

### Not released

- `@zhangj1164/dsh-telemetry`, `@zhangj1164/dsh-github-issue` and `@zhangj1164/dsh-client-ui-memo-settings` had no commits since their last publish.

## 2026-12-18

### @zhangj1164/dsh-telemetry 0.5.0

**Changed**

- Requires DSH 0.3.0-rc.3: `engines.dsh` is `^0.3.0-rc.3` and the DSH peer and dev dependencies move to 0.3.0-rc.3, with cordis `^4.2.1`, schemastery `^3.20.1` and cosmokit `^1.10.1`. The obsolete `./invariant` companion export and its `@deepseek-ai/dsh-invariants` dependency are removed because DSH 0.3 no longer has a runtime invariant registry ([#252](https://github.com/zhangj1164/dsh-mega-plugins/pull/252)).

### @zhangj1164/dsh-github-issue 0.6.0

**Changed**

- Requires DSH 0.3.0-rc.3: `engines.dsh` is `^0.3.0-rc.3` and the DSH peer and dev dependencies move to 0.3.0-rc.3, with cordis `^4.2.1`, schemastery `^3.20.1` and cosmokit `^1.10.1`. The obsolete `./invariant` companion export and its `@deepseek-ai/dsh-invariants` dependency are removed because DSH 0.3 no longer has a runtime invariant registry ([#252](https://github.com/zhangj1164/dsh-mega-plugins/pull/252)).

### @zhangj1164/dsh-memo 0.8.0

**Changed**

- Requires DSH 0.3.0-rc.3: `engines.dsh` is `^0.3.0-rc.3` and the DSH peer and dev dependencies move to 0.3.0-rc.3, with cordis `^4.2.1`, schemastery `^3.20.1` and cosmokit `^1.10.1`. The obsolete `./invariant` companion export and its `@deepseek-ai/dsh-invariants` dependency are removed because DSH 0.3 no longer has a runtime invariant registry. The bundle's `@zhangj1164/dsh-client-ui-memo` dependency is raised to `^0.8.0` so it installs the panel released alongside this host ([#252](https://github.com/zhangj1164/dsh-mega-plugins/pull/252)).

### @zhangj1164/dsh-client-ui-memo 0.8.0

**Changed**

- Requires DSH 0.3.0-rc.3: the client peers move to the 0.3.0-rc.3 client packages and cordis `^4.2.1`, React and React DOM peers move to `^19.3.1`, and the browser bundle is rebuilt with the updated platform module table. The obsolete `./invariant` companion export and its `@deepseek-ai/dsh-invariants` dependency are removed because DSH 0.3 no longer has a runtime invariant registry ([#252](https://github.com/zhangj1164/dsh-mega-plugins/pull/252)).

### @zhangj1164/dsh-client-ui-memo-settings 0.4.0

**Changed**

- Requires DSH 0.3.0-rc.3: `engines.dsh` is `^0.3.0-rc.3` and the DSH client-locale, client-ui-settings and dev dependencies move to 0.3.0-rc.3, with cordis `^4.2.1` ([#252](https://github.com/zhangj1164/dsh-mega-plugins/pull/252)).

### @zhangj1164/dsh-openwiki-visualize 0.3.0

**Changed**

- Requires DSH 0.3.0-rc.3: `engines.dsh`, the client peers and the DSH dev dependencies move to 0.3.0-rc.3, with cordis `^4.2.1`, schemastery `^3.20.1` and cosmokit `^1.10.1`; the default and configured `minDshVersion` floor is now 0.3.0-rc.3. The client sends `args: {}` without a `request` field to parameterless Remote methods so DSH 0.3's strict typert gateway accepts environment, status, stop, checkUpdate and update calls, while methods that declare a request keep `args.request` ([#252](https://github.com/zhangj1164/dsh-mega-plugins/pull/252)).

**Removed**

- The obsolete `./invariant` companion export and its `@deepseek-ai/dsh-invariants` dependency are removed because DSH 0.3 no longer has a runtime invariant registry ([#252](https://github.com/zhangj1164/dsh-mega-plugins/pull/252)).

## 2026-12-14

### @zhangj1164/dsh-client-ui-memo 0.7.7

**Fixed**

- The session picker gives its height to the list again. The dialog measured `max-height: 80vh` on a content box and the list carried its own `46vh` cap, so at a 560px-tall viewport the list had 77px — one row. The dialog now takes `height: 100%` with `box-sizing: border-box` and a `min(720px, 100vh - 48px)` cap, and the list is `flex: 1 1 0`; measured 337px at 900px tall and 129px at 560px ([#246](https://github.com/zhangj1164/dsh-mega-plugins/pull/246)).
- The session picker has a visible title, is named by it through `aria-labelledby`, and closes from a single 28px header button instead of the footer's second 关闭 ([#246](https://github.com/zhangj1164/dsh-mega-plugins/pull/246)).
- Focus enters the dialog on open and stays there: Tab wraps at the first and last control, rows a collapsed group hides are skipped, and closing returns focus to the trigger. The new `useDialogFocus` hook covers all four dialogs, and the destructive confirmation opens on Cancel rather than the action ([#246](https://github.com/zhangj1164/dsh-mega-plugins/pull/246)).
- At 380px the filters fit the two selects and refresh on one row (117px of chrome became 78px), the bulk actions are 28px quiet buttons, the footer states `已选 n / max` beside one primary action, row metadata is 12px, and a selected row uses `interactive-bg-active` instead of a near-invisible white-on-white fill ([#246](https://github.com/zhangj1164/dsh-mega-plugins/pull/246)).

### Not released

- `@zhangj1164/dsh-client-ui-memo-settings` had no commits since 0.3.2. `@zhangj1164/dsh-github-issue` and `@zhangj1164/dsh-openwiki-visualize` had none since their last publish, and `@zhangj1164/dsh-memo` / `@zhangj1164/dsh-telemetry` carry only the `@deepseek-ai/schemastery` lower bound from [#185](https://github.com/zhangj1164/dsh-mega-plugins/pull/185).

## 2026-12-06

### @zhangj1164/dsh-client-ui-memo 0.7.6

**Changed**

- The model menu beside **AI analysis** now copies the shell's own model picker instead of a home-grown list: a 4px-padded card on `bg-overlay` with 13/18 text in 34px rows, hover on `interactive-bg-hover`, a trailing 14px check on the route in effect, and `z-index: 1100` so it sits above the shell's floating layers ([#240](https://github.com/zhangj1164/dsh-mega-plugins/pull/240)).
- The card grows towards whichever side of the caret has more room and caps its width to that room, so it no longer runs off either edge of a 380px sidebar; it still flips above the caret when there is no space below, and a name that does not fit ellipsises inside its row ([#240](https://github.com/zhangj1164/dsh-mega-plugins/pull/240)).

### @zhangj1164/dsh-client-ui-memo 0.7.5

**Fixed**

- The board scrolls again. The shell renders the panel into a flex column whose parent hides overflow, so a board taller than the viewport was clipped with no scrollbar; `.dsh-memo` is now a bounded flex child with its own `overflow-y: auto` ([#234](https://github.com/zhangj1164/dsh-mega-plugins/pull/234)).
- The model menu renders into `document.body` as a fixed layer, clamped to the viewport and flipped upwards when the caret sits near the bottom. Anchored inside the panel it was cut off: at 420×900 the third model fell below the visible edge ([#234](https://github.com/zhangj1164/dsh-mega-plugins/pull/234)).
- Long log-analysis text no longer forms its own scroller. Without the inner `max-height` and `overflow`, the wheel scrolls the board instead of trapping in the body ([#234](https://github.com/zhangj1164/dsh-mega-plugins/pull/234)).
- Detail, edit, delete-confirmation and session-summary dialogs close on Escape ([#234](https://github.com/zhangj1164/dsh-mega-plugins/pull/234)).
- Buttons, the card creator and link buttons show a focus ring ([#234](https://github.com/zhangj1164/dsh-mega-plugins/pull/234)).

**Changed**

- Source files are stored with LF line endings; [#234](https://github.com/zhangj1164/dsh-mega-plugins/pull/234) merged four of them as CRLF and [#236](https://github.com/zhangj1164/dsh-mega-plugins/pull/236) normalized them. No behaviour change.

### @zhangj1164/dsh-client-ui-memo-settings 0.3.2

**Fixed**

- The page referenced `--dsw-alias-text-1/2/3` and `--dsw-alias-separator-primary`, none of which the shell declares, so headings, labels, hints and errors all inherited one colour and separators never drew. The styles now bind `label-primary`, `label-secondary` and `border-l2`, put error borders on `state-error-primary`, and paint the Save label with `label-primary-foreground` ([#234](https://github.com/zhangj1164/dsh-mega-plugins/pull/234)).
- Reset, Discard and Save show a focus ring ([#234](https://github.com/zhangj1164/dsh-mega-plugins/pull/234)).
- Below 560px each row stacks and the control fills the width instead of squeezing against the fixed 300px column ([#234](https://github.com/zhangj1164/dsh-mega-plugins/pull/234)).

### Not released

- `@zhangj1164/dsh-github-issue` and `@zhangj1164/dsh-openwiki-visualize` had no commits since their last publish. `@zhangj1164/dsh-memo` and `@zhangj1164/dsh-telemetry` carry only the `@deepseek-ai/schemastery` lower bound from [#185](https://github.com/zhangj1164/dsh-mega-plugins/pull/185), which a published `^3.18.4` already resolves.

## 2026-12-05

### @zhangj1164/dsh-client-ui-memo 0.7.4

**Fixed**

- The memo board referenced custom properties the shell never defines: `--dsw-alias-text-1/2/3`, `--dsw-alias-text-error`, `--dsw-alias-bg-l2` and `--dsw-specific-sidebar-nav-item-hover`. An undefined custom property inherits, so the body, card metadata and hints all painted one colour, the selected 周/月/季度/年 pill was white on white in the light theme, delete and error states lost their red, and hover produced no change. The board now binds `--dsh-memo-text-1/2/3` to `label-primary/secondary` and `--dsh-memo-hover` to `interactive-bg-hover` once on the panel, takes the selected dimension from the theme's primary button pair, and gives every remaining `var()` a declared token or an explicit fallback ([#228](https://github.com/zhangj1164/dsh-mega-plugins/pull/228)).
- Card metadata moves from 11px tertiary (2.73:1 in light) to 12px secondary (5.80:1 light, 7.36:1 dark), with tabular figures for the week and time.

**Changed**

- The header is an icon toolbar rather than five labelled buttons: 28×28 icon buttons carry the label as tooltip and accessible name, and the title takes one ellipsised line. At 380px the labelled row had forced the title to one character per line and each button to 56×76 ([#228](https://github.com/zhangj1164/dsh-mega-plugins/pull/228)).

### @zhangj1164/dsh-client-ui-memo 0.7.3

**Added**

- The first-use guide has a close button, a progress indicator, a step icon, and Skip on every page instead of only the first one ([#223](https://github.com/zhangj1164/dsh-mega-plugins/pull/223)).

**Changed**

- Arrow keys move between steps, Tab stays inside the dialog, focus starts on the primary action and returns to it after the page changes.

### @zhangj1164/dsh-github-issue 0.5.2

**Fixed**

- A deadline that lands after a token command has already finished no longer discards that command ([#215](https://github.com/zhangj1164/dsh-mega-plugins/pull/215)).

### Not released

- [#185](https://github.com/zhangj1164/dsh-mega-plugins/pull/185) raised `@deepseek-ai/schemastery` from `^3.18.4` to `^3.18.5`. `@zhangj1164/dsh-memo` and `@zhangj1164/dsh-telemetry` carry the change on `main` but were not republished: a published `^3.18.4` already resolves 3.18.5, so a new version would ship no new behaviour.
- `@zhangj1164/dsh-client-ui-memo-settings` changed only a devDependency ([#193](https://github.com/zhangj1164/dsh-mega-plugins/pull/193)), and `@zhangj1164/dsh-openwiki-visualize` had no commits since 0.2.1.

## Upgrading

```sh
dsh plugin --profile web add @zhangj1164/dsh-telemetry @zhangj1164/dsh-github-issue @zhangj1164/dsh-memo @zhangj1164/dsh-client-ui-memo-settings
```

`@zhangj1164/dsh-client-ui-memo` arrives as a dependency of `@zhangj1164/dsh-memo`; it is not named on its own. After upgrading, restart the DSH Web process so the new client bundle is served.
