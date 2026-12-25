/**
 * Memo board stylesheet.
 *
 * Values are copied from the official Agent preset section so a memo card
 * reads as the same kind of object as a preset card: the same `268px` card
 * floor, `0.5px` borders, `15px/600` name line, four-line clamped body, and a
 * hairline footer of icon buttons. Colors come from the shell's real
 * `--dsw-alias-label-*`, `--dsw-alias-bg-layer-*`, `--dsw-alias-border-*`,
 * `--dsw-alias-state-error-*`, and `--dsw-alias-interactive-*` tokens. The
 * panel binds its own `--dsh-memo-text-1/2/3` and `--dsh-memo-hover` aliases
 * once, because the shell defines no `text-1/2/3` and a missing custom
 * property would silently inherit the body color and flatten the hierarchy.
 * Week ids use a monospace stack with an explicit fallback because the shell
 * does not define `--dsw-font-mono`.
 *
 * @module @zhangj1164/dsh-client-ui-memo/client/styles
 */

/** CSS injected once by the plugin and removed with its disposer. */
export const CSS_TEXT = `
.dsh-memo {
  /* One place to bind the board's three text levels and its hover wash to the
     tokens the shell actually defines. The theme has no text-1/2/3, so asking
     for them silently inherits the body color and flattens every level. */
  --dsh-memo-text-1: var(--dsw-alias-label-primary, #0f1115);
  --dsh-memo-text-2: var(--dsw-alias-label-secondary, #61666b);
  /* Secondary, not tertiary: tertiary measures 2.73:1 on the light surface. */
  --dsh-memo-text-3: var(--dsw-alias-label-secondary, #61666b);
  --dsh-memo-hover: var(--dsw-alias-interactive-bg-hover, rgba(38, 49, 72, 0.06));
  display: flex;
  flex-direction: column;
  gap: 14px;
  /* A main panel: it owns its own insets now that no settings modal wraps it.
     It also owns its scrolling. The shell's .mainPanel is a flex column that
     clips its overflow, so without flex + min-height + overflow-y here a board
     taller than the viewport (an analysis result, the issue editor) is simply
     unreachable. */
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 16px 20px 24px;
  color: var(--dsh-memo-text-1);
  font-size: 13px;
}

/* ── Header: title on the left, icon actions next to Close on the right ── */
.dsh-memo-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
}
/* The sidebar is 380–420px wide, so the title gets one line and yields space
   rather than reflowing to a column of single characters. */
.dsh-memo-title {
  margin: 0;
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.4;
}
.dsh-memo-headActions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: 0 0 auto;
  margin-left: auto;
}
/* Icon-only actions: five 28px targets fit beside the title at 380px, where
   five labelled buttons used to wrap to 76px tall. The label lives in the
   tooltip and the accessible name, not in the row. */
.dsh-memo-headBtn {
  position: relative;
  appearance: none;
  font: inherit;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 8px;
  cursor: pointer;
  color: var(--dsh-memo-text-2);
  background: transparent;
  border: 0;
}
.dsh-memo-headBtn:hover:not(:disabled) { background: var(--dsh-memo-hover); color: var(--dsh-memo-text-1); }
.dsh-memo-headBtn:disabled { opacity: 0.4; cursor: default; }
.dsh-memo-headBtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }

/* ── Dimension switch (周 / 月 / 季度 / 年) and the year switcher ── */
.dsh-memo-dimRow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.dsh-memo-year {
  appearance: none;
  font: inherit;
  font-size: 12px;
  margin-left: auto;
  padding: 5px 10px;
  border-radius: 10px;
  cursor: pointer;
  color: var(--dsh-memo-text-2);
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l2);
}
.dsh-memo-year:disabled { opacity: 0.5; cursor: default; }
.dsh-memo-year:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dsh-memo-dims {
  display: inline-flex;
  align-self: flex-start;
  gap: 2px;
  padding: 2px;
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l2);
}
.dsh-memo-dim {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--dsh-memo-text-2);
  font: inherit;
  font-size: 13px;
  padding: 5px 14px;
  border-radius: 8px;
  cursor: pointer;
}
.dsh-memo-dim:hover { background: var(--dsh-memo-hover); }
.dsh-memo-dim[data-active] {
  /* The theme's layer-3 is white in light, so a layer swap cannot mark a
     selected pill; the primary button pair reads in both themes by design. */
  background: var(--dsw-alias-button-primary-fill, var(--dsh-memo-text-1));
  color: var(--dsw-alias-label-primary-foreground, #fff);
  font-weight: 600;
}

/* ── History chips ── */
.dsh-memo-history {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.dsh-memo-chip {
  appearance: none;
  font: inherit;
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  cursor: pointer;
  color: var(--dsh-memo-text-2);
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l2);
}
.dsh-memo-chip:hover { background: var(--dsh-memo-hover); }
.dsh-memo-chip[data-active] {
  color: var(--dsh-memo-text-1);
  border-color: var(--dsw-alias-border-l4);
  background: var(--dsh-memo-hover);
  font-weight: 600;
}

/* ── Composer ── */
.dsh-memo-composer {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dsh-memo-input {
  width: 100%;
  box-sizing: border-box;
  resize: vertical;
  font: inherit;
  font-size: 13px;
  line-height: 1.55;
  color: var(--dsh-memo-text-1);
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 12px;
  padding: 10px 12px;
}
.dsh-memo-input:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}

/* ── Card grid: fixed card floor, equal-height rows ── */
.dsh-memo-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(268px, 1fr));
  grid-auto-rows: 1fr;
  gap: 12px;
}
.dsh-memo-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: 16px;
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-memo-cardMain {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px 12px;
  flex: 1;
  min-width: 0;
}
.dsh-memo-cardBody {
  appearance: none;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  padding: 0;
  cursor: pointer;
  flex: 1;
  min-width: 0;
}
.dsh-memo-cardText {
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 13px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.dsh-memo-cardMeta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: auto;
  color: var(--dsh-memo-text-3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.dsh-memo-cardWeek {
  font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--dsh-memo-hover);
  font-variant-numeric: tabular-nums;
}
.dsh-memo-cardTime { white-space: nowrap; }
/* Archived cards stay readable but visibly settled: the muted surface and the
   tag are the whole difference, so an archived quarter reads as one block
   without hiding anything. */
.dsh-memo-card[data-archived] {
  opacity: 0.72;
  background: var(--dsw-alias-interactive-bg-active, var(--dsh-memo-hover));
  border-style: dashed;
}
.dsh-memo-archivedTag {
  padding: 1px 6px;
  border-radius: 5px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  color: var(--dsh-memo-text-3);
  white-space: nowrap;
}
.dsh-memo-archiveHint {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
  color: var(--dsh-memo-text-3);
  font-size: 12px;
}
/* ── Split button: one control, two hit areas ── */
/* The chrome sits on the container, so the two halves read as a single button
   and the caret is set off by a hairline divider rather than by its own frame.
   Two-class selectors are deliberate: they have to outrank the shared
   dsh-memo-btn rule, which the halves also carry for their type and padding.
   No overflow clipping here: the model menu is anchored inside this element, so
   clipping the hover fills would clip the popup too. The halves carry the outer
   radii instead, which is what keeps a fill inside the rounded corners. */
.dsh-memo-split {
  position: relative;
  display: inline-flex;
  align-items: stretch;
  border-radius: 10px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-memo-split .dsh-memo-splitRun,
.dsh-memo-split .dsh-memo-splitCaret {
  border: 0;
  background: transparent;
}
.dsh-memo-split .dsh-memo-splitRun { border-radius: 10px 0 0 10px; }
.dsh-memo-split .dsh-memo-splitCaret {
  border-radius: 0 10px 10px 0;
  padding-left: 8px;
  padding-right: 8px;
  line-height: 1;
  /* The divider: one button, two functions, split by a hairline. */
  border-left: 0.5px solid var(--dsw-alias-border-l3);
}
.dsh-memo-splitHint {
  margin-left: 8px;
  color: var(--dsh-memo-text-3);
  font-size: 12px;
}
/* Portalled to the document body and positioned from the caret's viewport
   rect: an absolutely positioned menu was clipped by the panel's scroll box
   (and by the sidebar column), so its lower half could not be reached. It is a
   popover surface, so it uses the overlay token the theme documents for exactly
   this and scrolls rather than overflowing when many models are registered. */
/* The menu card mirrors the shell's own model picker (ui-model-selection): a
   4px padded surface on the elevated overlay material, its width driven by the
   rows and capped like that picker, so a long model name ellipsises instead of
   widening the card past the viewport. placeMenu fixes it and right-aligns it to
   the caret; the card scrolls its own rows when the provider list is long. */
.dsh-memo-menu {
  position: fixed;
  z-index: 1100;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  width: max-content;
  min-width: min(240px, calc(100vw - 16px));
  max-width: min(420px, calc(100vw - 16px));
  overflow-x: hidden;
  overflow-y: auto;
  padding: 4px;
  border-radius: 12px;
  border: 0.5px solid var(--dsw-alias-border-l1, var(--dsw-alias-border-l2));
  background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1));
  box-shadow: var(--dsw-elevation-prominent, 0 12px 32px rgba(0, 0, 0, 0.18));
  color: var(--dsh-memo-text-1);
  scrollbar-width: thin;
}
.dsh-memo-menuGroup {
  padding: 8px 8px 4px;
  color: var(--dsh-memo-text-3);
  font-size: 11px;
  line-height: 16px;
}
.dsh-memo-menuItem {
  appearance: none;
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: 34px;
  padding: 5px 7px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsh-memo-text-1);
  font: inherit;
  font-size: 13px;
  line-height: 18px;
  text-align: left;
  cursor: pointer;
}
.dsh-memo-menuItem:hover { background: var(--dsh-memo-hover); }
.dsh-memo-menuItem:focus-visible {
  background: var(--dsh-memo-hover);
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: -2px;
}
/* One row per route: a wrapped label would read as two entries. */
.dsh-memo-menuLabel {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* The trailing check marks the route in effect, as the shell's picker does;
   an unchecked row keeps the column so labels stay aligned. */
.dsh-memo-menuCheck {
  flex: 0 0 14px;
  display: grid;
  place-items: center;
  color: var(--dsh-memo-text-1);
}
.dsh-memo-menuCheck:empty { visibility: hidden; }
.dsh-memo-menuNote {
  padding: 6px 7px;
  color: var(--dsh-memo-text-3);
  font-size: 12px;
  line-height: 18px;
}
.dsh-memo-analysisModel {
  margin-bottom: 6px;
  color: var(--dsh-memo-text-3);
  font-size: 12px;
}
.dsh-memo-cardFoot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
  padding: 6px 10px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}

/* ── Icon buttons with the official data-tip tooltip ── */
.dsh-memo-iconBtn {
  position: relative;
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--dsh-memo-text-2);
  padding: 6px;
  border-radius: 7px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 0;
}
.dsh-memo-iconBtn:hover { background: var(--dsh-memo-hover); color: var(--dsh-memo-text-1); }
.dsh-memo-iconBtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dsh-memo-iconBtn:disabled { opacity: 0.4; cursor: default; }
.dsh-memo-iconBtn--danger:hover { color: var(--dsw-alias-state-error-primary, #d73a4a); }
.dsh-memo-iconBtn:after,
.dsh-memo-headBtn:after {
  content: attr(data-tip);
  position: absolute;
  bottom: calc(100% + 6px);
  left: 50%;
  z-index: 50;
  transform: translateX(-50%);
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--dsw-alias-hovercard-bg, rgba(27, 27, 28, 0.94));
  color: var(--dsw-alias-hovercard-label-primary, #fff);
  font-size: 11px;
  line-height: 1.4;
  font-weight: 400;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity 120ms ease;
}
/* The header sits at the panel's top edge, so its tooltip opens downward. */
.dsh-memo-headBtn:after {
  top: calc(100% + 6px);
  bottom: auto;
}
.dsh-memo-iconBtn:hover:after,
.dsh-memo-iconBtn:focus-visible:after,
.dsh-memo-headBtn:hover:after,
.dsh-memo-headBtn:focus-visible:after { opacity: 1; }

/* ── Creator affordance (the dashed full-width row) ── */
.dsh-memo-creator {
  appearance: none;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  align-self: stretch;
  height: 44px;
  border-radius: 20px;
  border: 1px dashed var(--dsw-alias-border-l3);
  background: transparent;
  color: var(--dsh-memo-text-2);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.dsh-memo-creator:hover:not(:disabled) {
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsh-memo-text-1);
}
.dsh-memo-creator:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-memo-creator:disabled { opacity: 0.5; cursor: default; }

/* ── Toolbar and results ── */
.dsh-memo-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding-top: 10px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}
.dsh-memo-analysisTypes { display: inline-flex; gap: 6px; }
.dsh-memo-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.dsh-memo-btn {
  appearance: none;
  font: inherit;
  font-size: 13px;
  padding: 6px 14px;
  border-radius: 10px;
  cursor: pointer;
  color: var(--dsh-memo-text-1);
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l3);
}
.dsh-memo-btn:hover:not(:disabled) { background: var(--dsh-memo-hover); }
.dsh-memo-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-memo-btn:disabled { opacity: 0.5; cursor: default; }
.dsh-memo-btn--danger { color: var(--dsw-alias-state-error-primary, #d73a4a); }
.dsh-memo-linkBtn {
  appearance: none;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12px;
  text-decoration: underline;
  cursor: pointer;
  margin-left: 8px;
}
.dsh-memo-linkBtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }

.dsh-memo-result {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1);
}
/* Title on the left, collapse and close on the right. */
.dsh-memo-resultHead {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dsh-memo-resultActions {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}
.dsh-memo-subtitle {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--dsh-memo-text-2);
}
/* One scroll region: the board scrolls, so a long body must not trap the wheel
   in an inner scroller. */
.dsh-memo-pre {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 12px;
  line-height: 1.6;
}
.dsh-memo-hint { margin: 0; font-size: 12px; color: var(--dsh-memo-text-3); line-height: 1.6; }
.dsh-memo-error {
  display: flex;
  align-items: center;
  padding: 8px 12px;
  border-radius: 10px;
  border: 0.5px solid var(--dsw-alias-state-error-primary, #d73a4a);
  background: var(--dsw-alias-interactive-bg-hover-danger, rgba(215, 58, 74, 0.08));
  color: var(--dsw-alias-state-error-primary, #d73a4a);
  font-size: 12px;
}
.dsh-memo-notice {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 12px;
  border-radius: 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsh-memo-text-1);
  font-size: 12px;
  line-height: 1.6;
}
.dsh-memo-noticeCmd {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  color: var(--dsh-memo-text-2);
  white-space: pre-wrap;
  word-break: break-all;
}
.dsh-memo-noticeActions {
  display: flex;
  align-items: center;
}
.dsh-memo-empty {
  padding: 28px 16px;
  text-align: center;
  color: var(--dsh-memo-text-3);
  border: 1px dashed var(--dsw-alias-border-l2);
  border-radius: 16px;
}

/* ── Dialogs ── */
.dsh-memo-overlay {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.42));
  backdrop-filter: var(--dsw-mask-blur, blur(2px));
}
.dsh-memo-dialog {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(560px, 100%);
  max-height: 80vh;
  overflow: auto;
  padding: 18px 20px 16px;
  border-radius: 20px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  background: var(--dsw-alias-bg-layer-3, var(--dsw-alias-bg-layer-1));
  box-shadow: var(--dsw-elevation-prominent, 0 12px 32px rgba(0, 0, 0, 0.18));
}

/* ── Session summary picker ── */
/*
 * The picker is a work surface, not a message: it takes the height it is given
 * and hands the remainder to the session list. height: 100% resolves against
 * the overlay's padded content box, so the dialog never exceeds the viewport,
 * and box-sizing: border-box keeps the 80vh/720px cap honest (the default
 * content-box cap let the padded box overflow it by 35px).
 */
.dsh-memo-dialog--wide {
  box-sizing: border-box;
  width: min(720px, 100%);
  height: 100%;
  max-height: min(720px, calc(100vh - 48px));
  /* Normally the list absorbs the leftover height and nothing scrolls here;
     on a viewport shorter than the chrome, this becomes the fallback so the
     footer is never clipped. */
  overflow: auto;
}
.dsh-memo-dialogHead {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dsh-memo-dialogTitle {
  margin: 0;
  font-size: 15px;
  line-height: 22px;
  font-weight: 600;
  color: var(--dsh-memo-text-1);
}
.dsh-memo-dialogClose { margin-left: auto; flex: 0 0 auto; }
.dsh-memo-sessionFacts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  font-size: 12px;
  color: var(--dsh-memo-text-3);
}

/* The length control lives inside the facts row, so it inherits that row's type. */
.dsh-memo-sessionLength {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.dsh-memo-lengthInput {
  width: 5.5em;
  font: inherit;
  color: var(--dsh-memo-text-1);
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  padding: 2px 6px;
}

.dsh-memo-lengthInput:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
/* The list scrolls, not the dialog, and it owns every pixel the chrome above
   and below leaves: at 560px viewport height the old 46vh cap left one row. */
.dsh-memo-sessionList {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1 1 0;
  min-height: 96px;
  max-height: none;
  overflow: auto;
  padding: 2px;
}
.dsh-memo-sessionRow {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  cursor: pointer;
}
.dsh-memo-sessionRow:hover { background: var(--dsh-memo-hover); }
.dsh-memo-sessionRow[data-selected] {
  border-color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-interactive-bg-active, var(--dsh-memo-hover));
}
.dsh-memo-sessionRow[data-summarized] { opacity: 0.6; cursor: default; }
.dsh-memo-sessionMain { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
.dsh-memo-sessionTitle {
  font-size: 13px;
  color: var(--dsh-memo-text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-memo-sessionMeta { font-size: 12px; color: var(--dsh-memo-text-3); }
.dsh-memo-sessionTag {
  padding: 1px 6px;
  border-radius: 5px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  color: var(--dsh-memo-text-3);
  font-size: 11px;
  white-space: nowrap;
}
/* The filter row: one search box, the project and time selects, and refresh.
   The search takes its own line at narrow widths; the two selects then share a
   line with refresh instead of each select claiming a full row. */
.dsh-memo-sessionFilters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.dsh-memo-sessionSearch {
  flex: 1 1 220px;
  min-width: 0;
}
.dsh-memo-sessionFilters .dsh-memo-btn { flex: 0 0 auto; }
.dsh-memo-sessionSelect {
  flex: 1 1 96px;
  min-width: 0;
  max-width: 220px;
  font: inherit;
  font-size: 12px;
  color: var(--dsh-memo-text-1);
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  padding: 4px 6px;
}
.dsh-memo-sessionSelect:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}

/* One workspace bucket. The group's rows keep the list's own gap, so a group
   reads as a heading plus its rows rather than a nested card. */
.dsh-memo-sessionGroup {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dsh-memo-sessionGroupHead {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 2px 2px;
  position: sticky;
  top: 0;
  background: var(--dsw-alias-bg-layer-3, var(--dsw-alias-bg-layer-1));
  z-index: 1;
}
/* The heading is the expand/collapse control: the whole band is one button, so
   the target is the row rather than a 12px chevron. */
.dsh-memo-sessionGroupToggle {
  flex: 1 1 auto;
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
  padding: 0;
  background: transparent;
  border: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.dsh-memo-sessionGroupToggle:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
  border-radius: 6px;
}
.dsh-memo-sessionGroupChevron {
  flex: 0 0 auto;
  display: inline-block;
  font-size: 10px;
  line-height: 1;
  color: var(--dsh-memo-text-3);
  transform: rotate(0deg);
  transition: transform 120ms ease;
}
.dsh-memo-sessionGroupChevron[data-collapsed] { transform: rotate(-90deg); }
.dsh-memo-sessionGroupCheck {
  flex: 0 0 auto;
  margin: 0;
  accent-color: var(--dsw-alias-brand-primary);
}
.dsh-memo-sessionGroupTitle {
  font-size: 12px;
  font-weight: 600;
  color: var(--dsh-memo-text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-memo-sessionGroupCount {
  font-size: 11px;
  color: var(--dsh-memo-text-3);
}
.dsh-memo-sessionGroupBody {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
/* A chosen row reads as chosen even when its checkbox is scrolled out of view. */
.dsh-memo-sessionRow[data-selected] {
  border-color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-memo-failureList {
  margin: 0;
  padding-left: 18px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--dsh-memo-text-2);
  overflow-wrap: anywhere;
}

/* ── First-use guide ── */
/* A coach card rather than a form: the dialog gives up its own padding so the
   header, the page body and the footer can each own their rhythm. The icon
   names the area a page belongs to, the progress strip and its counter answer
   "how much is left" before the copy does, and Skip stays on the left of every
   page: a reader convinced on page three must not walk back to page one to
   leave. Label colors prefer the current label-* vocabulary and fall back to
   the older text-* names, so the guide keeps its hierarchy on shells that
   predate the rename. */
.dsh-memo-guide {
  width: min(480px, 100%);
  padding: 0;
  gap: 0;
}
.dsh-memo-guideHead {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 12px 0 20px;
}
.dsh-memo-guideKicker {
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary, var(--dsh-memo-text-2));
}
.dsh-memo-guideClose {
  appearance: none;
  border: 0;
  background: none;
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  color: var(--dsw-alias-label-tertiary, var(--dsh-memo-text-3));
  cursor: pointer;
}
.dsh-memo-guideClose:hover {
  color: var(--dsw-alias-label-primary, var(--dsh-memo-text-1));
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-memo-guideClose:focus-visible,
.dsh-memo-guideSkip:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsh-memo-guideBody {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 20px 4px;
  animation: dsh-memo-guide-in 180ms ease both;
}
/* The tile carries the only saturated surface in the card, so the icon reads
   before the headline without competing with the primary button. */
.dsh-memo-guideIcon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  color: var(--dsw-alias-label-primary, var(--dsh-memo-text-1));
  background: var(--dsw-alias-bg-layer-2);
  border: 0.5px solid var(--dsw-alias-border-l2);
}
.dsh-memo-guideStep {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: -0.01em;
  color: var(--dsw-alias-label-primary, var(--dsh-memo-text-1));
}
.dsh-memo-guideText {
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--dsw-alias-label-secondary, var(--dsh-memo-text-2));
  overflow-wrap: anywhere;
}
.dsh-memo-guideFoot {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px 16px;
}
.dsh-memo-guideProgress { display: flex; align-items: center; gap: 5px; }
.dsh-memo-guideSeg {
  height: 3px;
  flex: 1;
  border-radius: 2px;
  background: var(--dsw-alias-border-l2);
  transition: background 160ms ease;
}
.dsh-memo-guideSeg[data-on] { background: var(--dsw-alias-brand-primary); }
.dsh-memo-guideCounter {
  margin-left: 6px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary, var(--dsh-memo-text-2));
  white-space: nowrap;
}
/* Skip sits alone on the left; Back and the primary action stay on the right,
   where the eye already looks for the way forward in the board's dialogs. */
.dsh-memo-guideActions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.dsh-memo-guideSkip {
  appearance: none;
  border: 0;
  background: none;
  font: inherit;
  font-size: 12px;
  line-height: 20px;
  padding: 6px 2px;
  border-radius: 6px;
  color: var(--dsw-alias-label-secondary, var(--dsh-memo-text-2));
  cursor: pointer;
}
.dsh-memo-guideSkip:hover {
  color: var(--dsw-alias-label-primary, var(--dsh-memo-text-1));
  text-decoration: underline;
  text-underline-offset: 3px;
}
.dsh-memo-guideNav {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
.dsh-memo-btn--primary {
  color: var(--dsw-alias-label-primary-foreground, #ffffff);
  background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary));
  border-color: transparent;
  font-weight: 500;
}
.dsh-memo-btn--primary:hover:not(:disabled) {
  background: var(--dsw-alias-button-primary-hover, #43454a);
}
/* A secondary action on a dense surface: reads as a label, still a button. */
.dsh-memo-btn--quiet {
  padding: 4px 10px;
  font-size: 12px;
  line-height: 18px;
  border-color: transparent;
  background: transparent;
  color: var(--dsh-memo-text-2);
}
.dsh-memo-btn--quiet:hover:not(:disabled) {
  background: var(--dsh-memo-hover);
  color: var(--dsh-memo-text-1);
}
.dsh-memo-sessionTools { display: flex; flex-wrap: wrap; gap: 6px; }
/* The footer holds the consequence of the selection on the left and the one
   primary action on the right; closing lives in the dialog's header. */
.dsh-memo-dialogFoot {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-top: 10px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}
.dsh-memo-footNote {
  font-size: 12px;
  color: var(--dsh-memo-text-2);
  margin-right: auto;
}
/* ── Memo card → new workspace Session picker ── */
.dsh-memo-newSessionDialog { width: min(520px, 100%); }
.dsh-memo-newSessionSearch { flex: 0 0 auto; min-width: 0; }
.dsh-memo-newSessionList {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 0;
  max-height: 300px;
  overflow: auto;
  padding: 2px;
}
.dsh-memo-newSessionRow {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  cursor: pointer;
}
.dsh-memo-newSessionRow:hover { background: var(--dsh-memo-hover); }
.dsh-memo-newSessionRow[data-selected] {
  border-color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-interactive-bg-active, var(--dsh-memo-hover));
}
.dsh-memo-newSessionDialog .dsh-memo-footNote {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@keyframes dsh-memo-guide-in {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: none; }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-memo-guideBody { animation: none; }
}
`
