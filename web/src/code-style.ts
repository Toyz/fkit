/**
 * Styles for code, shared by everything that draws it.
 *
 * A file view, a diff, a snippet in an issue: three places that render
 * highlighted lines, in three shadow roots, each of which sees only the sheets
 * it adopts. Kept here so that they adopt the same ones, rather than each
 * growing its own slightly different copy.
 */
import { css } from "@toyz/loom";

/**
 * Code rows, adopted into `<loom-virtual>`'s shadow root as well as used by the
 * non-virtualized path, so one set of rules covers both.
 *
 * The gutter is `position: sticky; left: 0` — scroll a long line sideways and
 * the line numbers stay put instead of sliding away, which is the difference
 * between a code viewer and a `<pre>` in a box.
 */
export const codeSheet = css`
  .cl { display: flex; font-size: 12px; line-height: 19px; min-height: 19px; }
  .cl:hover { background: var(--raised); }
  .cl:hover .ln { color: var(--muted); }
  .ln {
    flex: none;
    position: sticky; left: 0; z-index: 1;
    text-align: right;
    padding-right: 14px;
    color: var(--gutter-fg);
    background: var(--gutter-bg);
    user-select: none;
    font-variant-numeric: tabular-nums;
    font-size: 11px;
  }
  .src { white-space: pre; padding: 0 16px 0 14px; }

  /* A row is as wide as the longest line on screen, not as wide as the panel.
     At the panel's width its background -- the hover, a selection -- stopped
     where the panel did, and scrolling a long line sideways scrolled the text
     out from under its own highlight. This is the virtual list's own element;
     the plain path gets the same from .code.

     Two classes, not one, on purpose: the list's own sheet says width: 100%
     with a single class and comes later in the cascade than this one does, so
     an equally specific rule here is simply overruled. */
  .vl-spacer > .vl-window { width: max-content; min-width: 100%; }

  .cm { color: var(--tok-comment); font-style: italic; }
  .st { color: var(--tok-string); }
  .nu { color: var(--tok-number); }
  .kw { color: var(--tok-keyword); }
  .ty { color: var(--tok-type); }
  .fn { color: var(--tok-fn); }
  .pu { color: var(--tok-punct); }
`;

/**
 * One line of a diff: two numbers, a mark, the text.
 *
 * Used by the file diffs and by the snippets that quote a line of one.
 *
 * The status of a *file* -- added, removed, modified -- is `.stat`, not `.st`.
 * It was `.st`, and so is a string token in the highlighter above: every
 * string literal in every file was set bold and centred by a rule written for
 * the mark beside a filename, and the mark took the colour of a string.
 */
export const diffRows = css`
  .stat { font-weight: 700; text-align: center; }
  .stat.added { color: var(--added); }
  .stat.removed { color: var(--removed); }
  .stat.modified { color: var(--modified); }
  .stat.typechanged { color: var(--muted); }

  .dl { position: relative; }
  .dl { display: flex; font-size: 12px; line-height: 19px; min-height: 19px; }
  .dl .no {
    flex: none; width: 3.5rem; text-align: right; padding-right: 10px;
    color: var(--gutter-fg); background: var(--gutter-bg);
    user-select: none; font-variant-numeric: tabular-nums; font-size: 11px;
    /* The numbers stay put while a long line scrolls, as they do in the file
       view: which line this is matters most when its start is off screen. */
    position: sticky; left: 0; z-index: 1;
  }
  .dl .no + .no { left: 3.5rem; }
  .dl .mk { flex: none; width: 1.6ch; text-align: center; user-select: none; color: var(--faint); }
  .dl .dsrc { white-space: pre; padding-right: 16px; }

  .dl.ins { background: color-mix(in srgb, var(--added) 13%, transparent); }
  .dl.ins .mk { color: var(--added); }
  .dl.del { background: color-mix(in srgb, var(--removed) 13%, transparent); }
  .dl.del .mk { color: var(--removed); }
  .dl:hover { filter: brightness(1.18); }
`;
