/**
 * The plugin's stylesheet, as a TypeScript string constant.
 *
 * Styles ship as code because the browser bundle has no CSS pipeline, matching
 * how `@zhangj1164/dsh-client-ui-memo` ships its own. Every colour is a DSH
 * alias token rather than a literal, so the pane follows the active theme and
 * needs no light/dark branch of its own.
 *
 * @module @zhangj1164/dsh-openwiki-visualize/client/styles
 */

/** The stylesheet this plugin appends to the document head once. */
export const CSS_TEXT = `
.dsh-openwiki-pane {
  display: flex;
  flex-direction: column;
  block-size: 100%;
  min-block-size: 0;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
}

.dsh-openwiki-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 10px;
  border-block-end: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
  font-size: 12px;
}

.dsh-openwiki-dot {
  inline-size: 8px;
  block-size: 8px;
  border-radius: 50%;
  flex: 0 0 auto;
  background: var(--dsw-alias-state-idle-primary);
}

.dsh-openwiki-dot[data-state="running"] { background: var(--dsw-alias-state-success-primary); }
.dsh-openwiki-dot[data-state="starting"] { background: var(--dsw-alias-state-warn-primary); }
.dsh-openwiki-dot[data-state="error"] { background: var(--dsw-alias-state-error-primary); }

.dsh-openwiki-label {
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}

.dsh-openwiki-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  min-inline-size: 0;
  overflow: hidden;
}

.dsh-openwiki-path {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  direction: rtl;
  text-align: start;
  max-inline-size: 22rem;
  color: var(--dsw-alias-label-secondary);
}

.dsh-openwiki-spacer { flex: 1 1 auto; }

.dsh-openwiki-button {
  appearance: none;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  padding: 3px 8px;
  cursor: pointer;
}

.dsh-openwiki-button:hover:not(:disabled) { border-color: var(--dsw-alias-brand-primary); }
.dsh-openwiki-button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dsh-openwiki-button:disabled { opacity: 0.55; cursor: default; }

.dsh-openwiki-button[data-variant="brand"] {
  border-color: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-brand-primary);
}

.dsh-openwiki-frame {
  flex: 1 1 auto;
  inline-size: 100%;
  block-size: 100%;
  min-block-size: 0;
  border: 0;
  background: var(--dsw-alias-bg-base);
}

.dsh-openwiki-empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: 20px 16px;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 1.6;
}

.dsh-openwiki-empty-title {
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
}

.dsh-openwiki-hint {
  color: var(--dsw-alias-state-warn-primary);
  font-size: 12px;
}

.dsh-openwiki-failure {
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.dsh-openwiki-entry {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 28px;
  block-size: 28px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  flex: 0 0 auto;
}

.dsh-openwiki-entry:hover:not(:disabled) {
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
}

.dsh-openwiki-entry:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dsh-openwiki-entry:disabled { opacity: 0.45; cursor: default; }

.dsh-openwiki-viewtabs {
  display: flex;
  gap: 4px;
  padding: 4px 10px 0;
  border-block-end: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
}

.dsh-openwiki-viewtab {
  appearance: none;
  border: 0;
  border-block-end: 2px solid transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  padding: 4px 10px;
  cursor: pointer;
}

.dsh-openwiki-viewtab[aria-selected="true"] {
  color: var(--dsw-alias-label-primary);
  border-block-end-color: var(--dsw-alias-brand-primary);
  font-weight: 600;
}

.dsh-openwiki-viewtab:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: -2px;
}

.dsh-openwiki-content {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-block-size: 0;
}

.dsh-openwiki-readerview {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-block-size: 0;
}

.dsh-openwiki-readerview[hidden] { display: none; }

.dsh-openwiki-retrievalview {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-block-size: 0;
}

.dsh-openwiki-retrieval {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1 1 auto;
  min-block-size: 0;
  overflow: auto;
  padding: 12px;
  font-size: 13px;
  line-height: 1.55;
}

.dsh-openwiki-guide {
  align-items: flex-start;
  gap: 8px;
}

.dsh-openwiki-search {
  display: flex;
  gap: 6px;
}

.dsh-openwiki-input {
  flex: 1 1 auto;
  min-inline-size: 0;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  padding: 5px 8px;
}

.dsh-openwiki-input:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}

.dsh-openwiki-scope {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.dsh-openwiki-choices {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
}

.dsh-openwiki-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.dsh-openwiki-searcherror {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.dsh-openwiki-answer {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
}

.dsh-openwiki-answerhead {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.dsh-openwiki-answertitle {
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.dsh-openwiki-answertext {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--dsw-alias-label-primary);
}

.dsh-openwiki-cite {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-brand-primary);
  font: inherit;
  padding: 0 1px;
  cursor: pointer;
  text-decoration: underline;
}

.dsh-openwiki-cite:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}

.dsh-openwiki-results {
  margin: 0;
  padding-inline-start: 20px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.dsh-openwiki-result {
  display: list-item;
  min-inline-size: 0;
}

.dsh-openwiki-hit {
  display: flex;
  flex-direction: column;
  gap: 2px;
  inline-size: 100%;
  text-align: start;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  padding: 8px 10px;
  cursor: pointer;
}

.dsh-openwiki-hit:hover { border-color: var(--dsw-alias-brand-primary); }

.dsh-openwiki-hit:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}

.dsh-openwiki-hit-title {
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}

.dsh-openwiki-hit-meta {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.dsh-openwiki-hit-ref {
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  overflow-wrap: anywhere;
  opacity: 0.8;
}

.dsh-openwiki-hit-snippet {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.dsh-openwiki-result[data-expanded="true"] .dsh-openwiki-hit {
  border-color: var(--dsw-alias-brand-primary);
}

.dsh-openwiki-hit-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-block-start: 4px;
  padding: 8px 10px 10px;
  border-inline-start: 2px solid var(--dsw-alias-border-l2);
}

.dsh-openwiki-section {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.dsh-openwiki-readtext {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--dsw-alias-label-primary);
}
`
