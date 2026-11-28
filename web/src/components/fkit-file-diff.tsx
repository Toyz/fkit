/**
 * One file of a diff: its header, and its lines.
 *
 * A component of its own for one reason, which is cost. This used to be a
 * method on the repository page, so the diff of every file was part of that
 * page's render — and a page renders whenever anything on it changes. Folding
 * one file away, marking one as read, opening a comment box on one line: each
 * rebuilt every line of every file, highlighted each again, and compared the
 * lot against what was already there. On a commit touching forty files that
 * was a hundred and thirty thousand nodes and a third of a second per click.
 *
 * Here a file is given its diff once. The object does not change between the
 * page's renders, so setting it again is a no-op, and a file is redrawn only
 * when something about *that file* changes.
 *
 * # What stays with the page
 *
 * Comment threads. They need the page's state — who is signed in, which merge
 * request this is, what is being written where — and there are a handful of
 * them against thousands of lines. So the page renders each thread as a child
 * of this element, named for the line it belongs under, and a slot of that
 * name sits under the line. Only lines that have one get a slot: `threads`
 * says which.
 *
 * Everything else that is state — open, read, shown in full — belongs to the
 * page as well, because the page also has opinions about it: jumping to a
 * file from the tree opens it, and a new view forgets what was folded. This
 * reports what was asked for and draws what it is told.
 */
import { component, css, styles, prop } from "@toyz/loom";
import { FkitElement } from "../element";
import { api, humanSize, type FileDiff } from "../api";
import { codeSheet, diffRows } from "../code-style";
import { highlight, languageFor, type Tok } from "../highlight";
import { linkHandler } from "../nav";
import { buttons } from "../ui";
import "./fkit-image-diff";

type Line = FileDiff["hunks"][number]["lines"][number];

/** A line's tokens, worked out once. A hunk is a fragment, so a line is
 *  highlighted on its own and its tokens depend on nothing but its text. */
const tokens = new WeakMap<Line, Tok[]>();

/** Lines drawn before a long file is cut, with the rest behind a button. On
 *  lines rather than hunks, because one hunk can be the whole file and twenty
 *  can be twenty words. */
const CUT = 320;

const sheet = css`
  *, *::before, *::after { box-sizing: border-box; }

  /* Scrolled to from the tree: the sticky header must not land on top of the
     filename that was just asked for. */
  :host {
    display: block; scroll-margin-top: 56px;
    font-family: var(--mono); color: var(--text);
    border: 1px solid var(--border); border-radius: var(--radius);
    background: var(--surface); margin-bottom: 10px; overflow: hidden;
    /* A file that is not on screen is not laid out or painted. Twelve open
       files are a hundred and fifty thousand nodes, and with every one of
       them live, folding a single file cost the browser over a hundred
       milliseconds of layout for a change a few hundred pixels tall -- after
       the script behind it had already been brought down to one. The size is
       remembered from the last time each was drawn, so the scrollbar does not
       jump as they come and go. */
    content-visibility: auto;
    contain-intrinsic-size: auto 480px;
  }
  a { text-decoration: none; }
  .muted { color: var(--muted); }
  .plus  { color: var(--added); }
  .minus { color: var(--removed); }

  .head {
    display: flex; align-items: center; gap: 8px;
    padding: 6px 10px; background: var(--raised);
    border-bottom: 1px solid var(--border); font-size: 12px;
  }
  :host(:not([open])) .head { border-bottom: 0; }
  /* A file that has been read stays in the list, dimmed, so the shape of the
     change does not change as it is reviewed. */
  :host([seen]) .head { opacity: .72; }

  .fold { padding: 2px 4px; }
  /* The rotation is a class, not a style on the icon: LoomIcon sizes itself
     with inline styles on its own host, and a style prop replaces the whole
     declaration, which wipes the size. */
  .fold loom-icon { transition: transform .12s; display: block; }
  .fold loom-icon.closed { transform: rotate(-90deg); }
  .path { color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  a.path:hover { color: var(--accent); }
  .counts { margin-left: auto; display: flex; gap: 8px; font-variant-numeric: tabular-nums; }

  .seg { display: flex; border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; }
  .seg button {
    border: 0; border-radius: 0; background: transparent; color: var(--muted);
    height: 20px; padding: 0 8px; font-size: 11px;
  }
  .seg button + button { border-left: 1px solid var(--border); }
  .seg button:hover, .seg button.on { background: var(--raised); color: var(--text); }

  .viewed {
    display: inline-flex; align-items: center; gap: 6px;
    flex: none; height: 20px; padding: 0 10px;
    border: 1px solid var(--border-hi); border-radius: var(--radius-pill);
    background: var(--bg); color: var(--muted);
    cursor: pointer; user-select: none;
    font-size: 11px; line-height: 1;
    transition: background .1s, border-color .1s, color .1s;
  }
  .viewed:hover { border-color: var(--faint); color: var(--text); }
  .viewed.on {
    background: color-mix(in srgb, var(--added) 16%, transparent);
    border-color: color-mix(in srgb, var(--added) 55%, transparent);
    color: var(--added);
    padding-left: 7px;
  }
  /* The real input stays and stays focusable — it is what a keyboard and a
     screen reader use. It is simply not what is drawn. */
  .viewed input { position: absolute; opacity: 0; width: 0; height: 0; margin: 0; }
  .viewed .box { display: flex; align-items: center; color: var(--faint); }
  .viewed.on .box { color: var(--added); }
  .viewed:focus-within { outline: 2px solid var(--accent); outline-offset: 1px; }

  .note { padding: 10px 12px; color: var(--muted); font-size: 12px; font-family: var(--sans); }

  /* A diff's colour is the row's background, and a row is as wide as the
     longest line rather than as wide as the panel -- or the text carries on
     past the edge and the red or green does not. One column that wide, which
     every hunk and so every row stretches to.

     It is also a size container, for the things in here that are *not* code
     and must not become as wide as it: the rule after this one. */
  .body {
    overflow-x: auto;
    display: grid; grid-template-columns: minmax(max-content, 1fr);
    container-type: inline-size;
  }
  /* What sits in a diff without being a line of it: a hunk header, a note, a
     comment thread, the button for the rest of the file. Stretched with the
     code these would be thousands of pixels wide with their content at the
     far end -- or, for a comment, would set the width themselves, since a
     paragraph's widest form is one line. Each is exactly the width of the
     visible panel and stays in it while the code scrolls underneath. */
  .hh, .body > .note, .body > .more, ::slotted(*) {
    position: sticky; left: 0; width: 100cqw;
  }
  ::slotted(*) { display: block; }

  .hh {
    padding: 3px 12px; color: var(--faint); font-size: 11px;
    background: var(--gutter-bg); border-top: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
  }
  .body > div:first-child .hh { border-top: 0; }

  /* The gutter button only appears on the row under the pointer — a plus on
     every line of a thousand-line diff is noise, not an affordance.

     Over the first number, and kept there the same way the numbers are kept:
     a row scrolled sideways still has to offer its button. In the flow but
     taking no room -- the negative margin gives back exactly its width -- so
     appearing does not shift the line it appears on. */
  .dl .addc {
    position: sticky; left: 2px; flex: none; align-self: center;
    width: 17px; height: 17px; margin-right: -17px; padding: 0; display: none;
    align-items: center; justify-content: center;
    border: 0; border-radius: var(--radius); cursor: pointer;
    background: var(--accent); color: var(--bg); z-index: 2;
  }
  .dl:hover .addc { display: flex; }
  .dl .addc:hover { filter: brightness(1.12); background: var(--accent); }

  /* The cut at the bottom of a long file. Full width and clearly a control,
     because it is the only thing standing between the reader and the rest of
     the file. */
  .more {
    display: flex; align-items: center; justify-content: center; gap: 7px;
    padding: 7px 0;
    border: 0; border-top: 1px solid var(--border); border-radius: 0;
    background: var(--raised); color: var(--muted);
    font-size: 11.5px; font-family: var(--sans);
  }
  .more:hover { background: var(--surface); color: var(--text); }
  .more loom-icon.closed { transform: rotate(180deg); }
`;

@component("fkit-file-diff")
@styles(buttons, codeSheet, diffRows, sheet)
export class FkitFileDiff extends FkitElement {
  /** The diff. Set once; the same object on every render of the page. */
  @prop accessor file: FileDiff | null = null;
  /** `owner/name`, for fetching the two sides of an image. */
  @prop accessor repo = "";
  /** Where the filename leads. Empty for a file that no longer exists. */
  @prop accessor href = "";

  /* Every flag defaults to off, and has to: a boolean given as `false`
     removes the attribute, which can only ever mean the default. */
  /** Unfolded. */
  @prop accessor open = false;
  /** Marked as read. */
  @prop accessor seen = false;
  /** Whether a "viewed" mark is offered at all. */
  @prop accessor marking = false;
  /** Whether a line can be commented on. */
  @prop accessor talk = false;
  /** Past the cut: every line shown. */
  @prop accessor whole = false;
  /** An image's source rather than the image, where it has both. */
  @prop accessor source = false;

  /**
   * The lines that have a thread under them, as `old:12,new:40`.
   *
   * A string and not a set, so that it is compared by value: the page builds
   * it afresh on each of its renders, and a new set every time would redraw
   * every file every time, which is the thing this component is here to stop.
   */
  @prop accessor threads = "";

  private say<T>(what: string, detail?: T) {
    this.dispatchEvent(new CustomEvent(what, { detail }));
  }

  update() {
    const f = this.file;
    if (!f) return <></>;

    const total = f.hunks.reduce((n, h) => n + h.lines.length, 0);
    let shown = f.hunks;
    let hidden = 0;
    if (!this.whole && total > CUT) {
      shown = [];
      let used = 0;
      for (const h of f.hunks) {
        if (used >= CUT) break;
        const room = CUT - used;
        // Cut inside a hunk, not only between them. A generated file is one
        // hunk of ten thousand lines, which is exactly the case this is for,
        // and stopping at hunk boundaries would never cut it at all.
        shown.push(room >= h.lines.length ? h : { ...h, lines: h.lines.slice(0, room) });
        used += Math.min(room, h.lines.length);
      }
      hidden = total - used;
    }

    // A picture on either side is shown as pictures. Asked ahead of "too
    // large" and "binary", which are both true of nearly every image and
    // neither of which is a reason not to look at it.
    //
    // An SVG is the one case with a line diff as well, so it gets the choice;
    // whether it has one is exactly whether there are hunks to show.
    const isImage = !!(f.old_image || f.new_image);
    const hasSource = isImage && f.hunks.length > 0;
    const asImage = isImage && !(hasSource && this.source);
    const [owner, name] = this.repo.split("/");
    const lang = languageFor(f.path);
    const threads = new Set(this.threads ? this.threads.split(",") : []);

    return (
      <>
        <div class="head">
          <button
            class="bare fold"
            onClick={() => this.say("fold", !this.open)}
            title={this.open ? "collapse" : "expand"}
          >
            <loom-icon class={this.open ? "" : "closed"} name="chevron" size={12}></loom-icon>
          </button>
          <span class={`stat ${f.status}`}>
            {f.status === "added" ? "+" : f.status === "removed" ? "−" : f.status === "modified" ? "~" : "t"}
          </span>
          {this.href ? (
            <a class="path" href={this.href} onClick={linkHandler(this.href)}>{f.path}</a>
          ) : (
            <span class="path muted">{f.path}</span>
          )}
          <span class="counts">
            {f.added > 0 ? <span class="plus">+{f.added}</span> : null}
            {f.removed > 0 ? <span class="minus">{`−${f.removed}`}</span> : null}
          </span>
          {hasSource ? (
            <span class="seg">
              <button class={asImage ? "on" : ""} onClick={() => this.say("source", false)}>image</button>
              <button class={asImage ? "" : "on"} onClick={() => this.say("source", true)}>source</button>
            </span>
          ) : null}

          {/* Not gated on being able to comment: marking a file read is a
              note to yourself, kept in your own browser, and is as useful
              reading a commit as reviewing a change. */}
          {this.marking ? (
            <label class={`viewed ${this.seen ? "on" : ""}`} title="Mark this file as read">
              <input type="checkbox" checked={this.seen} onChange={() => this.say("seen", !this.seen)} />
              {/* A mark only once there is something to mark. An icon in the
                  unchecked state has to stand for "not done", and every glyph
                  that tries reads as a control that is broken rather than
                  one that is off. */}
              {this.seen ? (
                <span class="box"><loom-icon name="check" size={11}></loom-icon></span>
              ) : null}
              viewed
            </label>
          ) : null}
        </div>

        {!this.open ? null : asImage ? (
          <fkit-image-diff
            oldSrc={f.old_image && f.old_hash ? api.objectRawUrl(owner, name, f.old_hash) : ""}
            newSrc={f.new_image && f.new_hash ? api.objectRawUrl(owner, name, f.new_hash) : ""}
            oldSize={f.old_size}
            newSize={f.new_size}
            name={f.path}
          ></fkit-image-diff>
        ) : f.too_large ? (
          <div class="note">file is too large to diff ({humanSize(Math.max(f.old_size, f.new_size))})</div>
        ) : f.binary ? (
          <div class="note">binary file</div>
        ) : f.only_line_endings ? (
          <div class="note">line endings changed only</div>
        ) : f.hunks.length === 0 ? (
          <div class="note">no line changes</div>
        ) : (
          <div class="body">
            {f.truncated ? (
              <div class="note">
                part of this file could not be lined up line by line — that part is shown
                as one block removed and one block added
              </div>
            ) : null}
            {shown.map((h) => (
              <div>
                <div class="hh">{h.header}</div>
                {h.lines.map((l) => {
                  const cls = l.op === "+" ? "ins" : l.op === "-" ? "del" : "eq";
                  let toks = tokens.get(l);
                  if (!toks) tokens.set(l, (toks = highlight(l.text, lang)[0] ?? []));
                  // A comment belongs to a side: on a removed line it is about
                  // the old file, on anything else about the new one.
                  const side = l.op === "-" ? "old" : "new";
                  const no = side === "old" ? l.old_no : l.new_no;
                  const key = no && (side === "old" ? f.old_hash : f.new_hash) ? `${side}:${no}` : "";

                  return (
                    <>
                      <div class={`dl ${cls}`}>
                        {this.talk && key ? (
                          <button class="addc" title="Comment on this line" onClick={() => this.say("comment", key)}>
                            <loom-icon name="plus" size={11}></loom-icon>
                          </button>
                        ) : null}
                        <span class="no">{l.old_no ?? ""}</span>
                        <span class="no">{l.new_no ?? ""}</span>
                        <span class="mk">{l.op}</span>
                        <span class="dsrc">
                          {toks.length === 0 ? " " : toks.map((t) => <span class={t.c}>{t.t}</span>)}
                        </span>
                      </div>
                      {key && threads.has(key) ? <slot name={key}></slot> : null}
                    </>
                  );
                })}
              </div>
            ))}

            {hidden > 0 ? (
              <button type="button" class="more" onClick={() => this.say("whole", true)}>
                <loom-icon name="chevron" size={12}></loom-icon>
                show {hidden.toLocaleString()} more {hidden === 1 ? "line" : "lines"}
              </button>
            ) : null}
            {this.whole && total > CUT ? (
              <button type="button" class="more" onClick={() => this.say("whole", false)}>
                <loom-icon class="closed" name="chevron" size={12}></loom-icon>
                collapse
              </button>
            ) : null}
          </div>
        )}
      </>
    );
  }
}
