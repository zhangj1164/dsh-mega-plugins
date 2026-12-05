# Memo board: semantic color and narrow-width layout

## Context

Issue [#226](https://github.com/zhangj1164/dsh-mega-plugins/issues/226) reports that the memo board, which lives in a right sidebar roughly 380–420px wide, is unreadable in four ways that only show up against the live DSH theme. Measuring the real `MemoBoard` inside `.local/board-preview` (the real component, the real `design-platform.css`, the real `createFakeRpc` controller) gives the numbers below.

- **Header collapse.** At 380px the title is squeezed to 15×42px, one character per line, and each of the five header buttons becomes 56×76px, icon stacked over a wrapped label. The header row is 76px tall where it should be ~32px. At 420px the title is still 23×42 and the buttons 66×44. Only at 720px does the row read as designed.
- **Dead type hierarchy.** `styles.ts` asks for `--dsw-alias-text-1/2/3`, which `design-platform.css` does not define. The declaration is invalid at computed-value time, so every element inherits the body color: measured `rgb(15,17,21)` for body, card meta, and hints alike in light, and `rgb(249,250,251)` for all three in dark.
- **Dead selected state and error color.** Light `--dsw-alias-bg-layer-3` is the same white as `bg-layer-1`, so the active 周/月/季度/年 pill differs from the others only by font weight. `--dsw-alias-text-error` does not exist either, so the delete affordance and the error banner render in the body color.
- **Invisible hover.** `--dsw-specific-sidebar-nav-item-hover` does not exist; the fallback, `bg-layer-2`, is white in light, so hovering a chip or a button changes nothing.

The audit also found metadata at 11px colored `text-3`, which would be 2.73:1 against white even if that token resolved.

## Decision

Fix the palette against the tokens the theme actually ships, and reshape the header into an icon toolbar. Information architecture and interaction flow stay as they are: the same five actions, the same dimensions, the same composer, the same card grid.

### Palette

The theme's real names are `--dsw-alias-label-primary/secondary/tertiary`, `--dsw-alias-bg-layer-1/2/3`, `--dsw-alias-border-l2/l3/l4`, `--dsw-alias-state-error-primary/secondary`, `--dsw-alias-interactive-bg-hover`, and the button pair `--dsw-alias-button-primary-fill` + `--dsw-alias-label-primary-foreground`. `styles.ts` switches to a small scoped alias layer rather than repeating three-deep `var()` fallbacks at every use:

```css
.dsh-memo {
  --dsh-memo-text-1: var(--dsw-alias-label-primary, #0f1115);
  --dsh-memo-text-2: var(--dsw-alias-label-secondary, #61666b);
  --dsh-memo-text-3: var(--dsw-alias-label-secondary, #61666b);
  --dsh-memo-hover: var(--dsw-alias-interactive-bg-hover, rgba(38, 49, 72, 0.06));
}
```

`text-3` maps to secondary, not tertiary, because tertiary measures 2.73:1 on white; secondary measures 5.80:1 light and 7.36:1 dark. The extra emphasis in dark is the price of one token that passes in both themes.

The active dimension pill becomes the theme's primary button pair — `button-primary-fill` background with `label-primary-foreground` text — instead of a layer swap, because a layer swap cannot express selection in a theme whose layers are all white. Hover states use `interactive-bg-hover`; errors use `state-error-primary` for text and border and `interactive-bg-hover-danger` for the tint.

Border and radius stay as they are; `border-l4` is `rgba(0,0,0,.16)` light and `rgba(255,255,255,.2)` dark, which is visible on both backgrounds.

### Header

The header becomes `title + icon toolbar`: the title is a single line with `min-width: 0` and ellipsis, and the five actions are 28×28 icon buttons with the existing `data-tip` tooltip and an `aria-label` carrying the same label text. The tooltip anchors below the button for this row so it cannot be clipped by the panel's top edge.

The icons already exist in `ICON` (`guide`, `addIssue`, `analyzeLogs`, `sessionSummary`, `close`), and the accessible names are unchanged, so the board's existing `getByRole('button', { name })` tests keep passing. Disabled behavior is unchanged: every action except the guide and close stays disabled while `view.busy`.

### Type and density

- Metadata moves from 11px to 12px and from the 2.73:1 tertiary to the 5.80:1 secondary; the week badge and timestamp use `tabular-nums` so a column of cards aligns.
- Card radius drops from 20px to 16px, matching the result card and leaving the 268px grid floor alone.
- The composer keeps its size; the dimension row and chip row keep their structure. Nothing moves vertically by more than a few pixels.

## What stays out

- No change to `MemoController`, the RPC surface, storage keys, or the guide.
- No change to information architecture: no new panels, no collapsing sections, no reordering of the board.
- No new locale keys. Tooltips reuse the labels the buttons already had.

## Verification

- `packages/client/ui-memo/tests/MemoBoard.spec.tsx` keeps its accessible-name queries; a new test asserts every header action exposes its label through `aria-label` so the icon-only row stays reachable.
- `.local/board-preview/audit.mjs` re-measures 380/420/520/720px: the title must be one line, header height ~32px, and no horizontal overflow. `.local/board-preview/shoot.mjs` re-captures light and dark boards for visual review.
- A computed-style pass asserts that body, meta, and hint colors differ, that the active pill's background differs from the inactive one, and that hover changes the chip background in both themes.
- `pnpm run gates` green before the pull request.
