/**
 * First-use guide for the memo board.
 *
 * The board opens this overlay on its own when the stored guide version is
 * behind the content version, and its header offers it again on demand. The
 * guide is deliberately a sequence of small pages rather than one wall of text:
 * the board is a dense surface, and a tour that names one feature at a time is
 * read instead of dismissed.
 *
 * Each page is a coach card, not a form: an icon names the area the page
 * belongs to, the progress strip answers "how much is left" before the copy
 * does, and Skip stays on the left on every page so a reader who is already
 * convinced never has to walk back to page one to leave.
 *
 * @module @zhangj1164/dsh-client-ui-memo/client/MemoGuide
 */

import * as React from 'react'
import type { MemoGuideStep } from './logic.ts'
import type { MemoKey } from './locales.ts'

/** Props of {@link MemoGuide}. */
export interface MemoGuideProps {
  /** Locale lookup bound to this plugin's dictionary. */
  readonly t: (key: MemoKey) => string
  /** The pages to show, in display order; never empty. */
  readonly steps: readonly MemoGuideStep[]
  /** Mark the guide content read and hide the guide. */
  readonly onClose: () => void
}

/**
 * One icon per guide page, keyed by the page id the guide ships.
 *
 * The paths are 24×24 stroke outlines rather than filled shapes so the glyph
 * inherits `currentColor` and sits at the same optical weight as the board's
 * other line icons in both themes. An unknown id falls back to the pencil: a
 * page added before this map learns about it still gets a coherent tile.
 */
const STEP_ICONS: Record<string, string> = {
  write: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z',
  archive: 'M3 8h18v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8ZM3 4h18v4H3ZM10 12h4',
  analyze: 'M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3ZM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z',
  sessions: 'M21 14a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z',
}

/** Shared stroke settings for the guide's line icons. */
const ICON_PROPS = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': 'true',
} as const

/** Render one page icon as an inline SVG. */
function PageIcon({ id }: { id: string }): React.ReactElement {
  return React.createElement('svg', { ...ICON_PROPS, width: 20, height: 20 },
    React.createElement('path', { d: STEP_ICONS[id] ?? STEP_ICONS.write }))
}

/** Render the close affordance: a hairline X, not a labelled button. */
function CloseIcon(): React.ReactElement {
  return React.createElement('svg', {
    viewBox: '0 0 24 24', width: 15, height: 15, fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round', 'aria-hidden': 'true',
  }, React.createElement('path', { d: 'M6 6l12 12M18 6L6 18' }))
}

/** Render the forward affordance that trails the primary button's label. */
function ForwardIcon(): React.ReactElement {
  return React.createElement('svg', {
    viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
  }, React.createElement('path', { d: 'M5 12h13M12 5l7 7-7 7' }))
}

/**
 * Render the guide as a modal over the board.
 *
 * It uses the board's ordinary overlay/dialog classes, so Escape, the backdrop,
 * and the focused primary button behave the way they do in every other dialog
 * here. The primary button takes focus on every page, so Enter advances; the
 * arrow keys move between pages as well, and Tab stays inside the dialog while
 * it is open.
 *
 * @param props - pages, translator, and the close callback.
 * @returns the guide overlay.
 */
export function MemoGuide({ t, steps, onClose }: MemoGuideProps): React.ReactElement {
  const [index, setIndex] = React.useState(0)
  const last = index >= steps.length - 1
  const step = steps[index] ?? steps[0]
  const titleId = React.useId()
  const bodyId = React.useId()
  const dialogRef = React.useRef<HTMLDivElement>(null)
  const primaryRef = React.useRef<HTMLButtonElement>(null)

  const goTo = React.useCallback((next: number) => {
    setIndex(Math.max(0, Math.min(steps.length - 1, next)))
  }, [steps.length])

  // The primary button is re-created on every page, so focus is restored after
  // the page changes rather than only once, when the overlay mounts.
  React.useEffect(() => {
    primaryRef.current?.focus()
  }, [index])

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose()
        return
      }
      if (event.key === 'ArrowRight') {
        goTo(index + 1)
        return
      }
      if (event.key === 'ArrowLeft') {
        goTo(index - 1)
        return
      }
      if (event.key !== 'Tab') return
      const dialog = dialogRef.current
      if (dialog === null) return
      const focusable = dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      const first = focusable[0]
      const final = focusable[focusable.length - 1]
      if (first === undefined || final === undefined) return
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        final.focus()
      } else if (!event.shiftKey && document.activeElement === final) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [goTo, index, onClose])

  const segments = steps.map((page, pageIndex) => React.createElement('span', {
    key: page.id,
    className: 'dsh-memo-guideSeg',
    'data-on': pageIndex <= index ? 'true' : undefined,
  }))

  return React.createElement('div', { className: 'dsh-memo-overlay', role: 'presentation', onClick: onClose },
    React.createElement('div', {
      ref: dialogRef,
      className: 'dsh-memo-dialog dsh-memo-guide',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': titleId,
      'aria-describedby': bodyId,
      onClick: (event: React.MouseEvent) => event.stopPropagation(),
    },
      React.createElement('div', { className: 'dsh-memo-guideHead' },
        React.createElement('span', { className: 'dsh-memo-guideKicker', id: titleId }, t('guideTitle')),
        React.createElement('button', {
          type: 'button',
          className: 'dsh-memo-guideClose',
          'aria-label': t('guideClose'),
          onClick: onClose,
        }, React.createElement(CloseIcon))),
      step === undefined
        ? null
        : React.createElement('div', { className: 'dsh-memo-guideBody', key: step.id },
            React.createElement('span', { className: 'dsh-memo-guideIcon' }, React.createElement(PageIcon, { id: step.id })),
            React.createElement('h4', { className: 'dsh-memo-guideStep', id: bodyId }, t(step.title)),
            React.createElement('p', { className: 'dsh-memo-guideText' }, t(step.body))),
      React.createElement('div', { className: 'dsh-memo-guideFoot' },
        React.createElement('div', {
          className: 'dsh-memo-guideProgress',
          role: 'progressbar',
          'aria-label': t('guideProgress'),
          'aria-valuemin': 1,
          'aria-valuemax': steps.length,
          'aria-valuenow': index + 1,
        },
          segments,
          React.createElement('span', { className: 'dsh-memo-guideCounter', 'aria-live': 'polite' },
            `${String(index + 1)} / ${String(steps.length)}`)),
        React.createElement('div', { className: 'dsh-memo-guideActions' },
          React.createElement('button', {
            type: 'button', className: 'dsh-memo-guideSkip', onClick: onClose,
          }, t('guideSkip')),
          React.createElement('div', { className: 'dsh-memo-guideNav' },
            index === 0
              ? null
              : React.createElement('button', {
                  type: 'button', className: 'dsh-memo-btn', onClick: () => { goTo(index - 1) },
                }, t('guidePrevious')),
            last
              ? React.createElement('button', {
                  ref: primaryRef, type: 'button', className: 'dsh-memo-btn dsh-memo-btn--primary', onClick: onClose,
                }, t('guideStart'))
              : React.createElement('button', {
                  ref: primaryRef, type: 'button', className: 'dsh-memo-btn dsh-memo-btn--primary', onClick: () => { goTo(index + 1) },
                }, t('guideNext'), React.createElement(ForwardIcon))))),
    ))
}
