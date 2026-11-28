/**
 * A styled single-select.
 *
 * A native `<select>` renders as an operating-system widget: it ignores the
 * page's typeface, colours and density, cannot show a description per option,
 * and looks like a different application embedded in the page. On a surface
 * this dense that is the one control that gives the game away.
 *
 * Emits a `pick` CustomEvent carrying the chosen value.
 *
 * The list opens into the browser's top layer rather than into the component's
 * own shadow root. A shadow root does not escape an ancestor's `overflow`, so
 * a picker in a table row was clipped by the row: opening it showed the first
 * option and a straight cut where the rest should be. The top layer paints
 * above everything regardless of where the element sits in the tree, and
 * brings light dismiss, Escape and focus handling with it.
 *
 * The cost is that a top-layer element is positioned against the viewport, not
 * against its trigger, so the position is measured and written on open.
 */
import {
  component,
  css,
  styles,
  reactive,
  prop,
  mount,
  query,
  popover,
} from "@toyz/loom";
import { FkitElement } from "../element";

export interface SelectOption {
  value: string;
  label: string;
  /** Optional second line explaining what the choice means. */
  hint?: string;
}

const sheet = css`
  /* Shadow roots do not inherit the document's box-sizing reset, so an input
     with width:100% and padding overflows its own dialog. */
  *, *::before, *::after { box-sizing: border-box; }

  :host { position: relative; display: inline-block; font-family: var(--mono); }

  .trigger {
    display: inline-flex; align-items: center; justify-content: space-between; gap: 10px;
    font: inherit; font-size: 12px; padding: 5px 9px; min-width: 150px;
    border: 1px solid var(--border-hi); border-radius: var(--radius);
    background: var(--bg); color: var(--text); cursor: pointer; text-align: left;
  }
  .trigger:hover { border-color: var(--faint); }
  .trigger.open { border-color: var(--accent); }
  .trigger .chev { color: var(--muted); transition: transform .12s; }
  .trigger.open .chev { transform: rotate(180deg); }

  /* Everything here that looks redundant is overriding the user-agent's own
     [popover] rules, which set inset:0, margin:auto and a border of their own
     to centre the thing in the viewport. */
  .pop {
    position: fixed; inset: auto; margin: 0;
    width: max-content; max-width: 320px;
    background: var(--surface); color: var(--text);
    border: 1px solid var(--border-hi);
    border-radius: var(--radius); overflow: hidden; padding: 3px 0;
  }
  .pop:not(:popover-open) { display: none; }
  /* Where the popover API is missing, loom toggles the hidden property. */
  .pop[hidden] { display: none; }
  .opt {
    display: grid; grid-template-columns: 14px minmax(0, 1fr);
    align-items: start; gap: 8px; padding: 6px 10px; cursor: pointer; font-size: 12px;
  }
  /* A definite width once any option carries a hint. Sizing to max-content
     measures the text as if it never wrapped, and the max-width then clips
     that overflow instead of making it wrap, so the hints came out cut off
     mid-sentence. */
  .pop.hinted { width: 320px; }

  .pop.flip-x { left: auto; right: 0; }
  /* Same for a trigger near the bottom of the window. */
  .pop.flip-y { top: auto; bottom: calc(100% + 4px); }

  .opt:hover, .opt.active { background: var(--raised); }
  .opt .tick { color: var(--accent); display: flex; padding-top: 2px; }
  .opt.on .lab { color: var(--accent); }
  .opt .hint {
    display: block; color: var(--muted); font-size: 11px; font-family: var(--sans);
    margin-top: 2px; line-height: 1.4; white-space: normal;
  }
`;

@component("fkit-select")
@styles(sheet)
export class FkitSelect extends FkitElement {
  @prop accessor options: SelectOption[] = [];
  @prop accessor value = "";

  /** Drives the [popover] element, and is written back by light dismiss. */
  @popover accessor open = false;
  @reactive accessor active = 0;

  @query(".pop") accessor pop!: HTMLElement;
  @query(".trigger") accessor trigger!: HTMLElement;

  /** Gap between the trigger and the list, and from the window edge. */
  static readonly GAP = 4;
  static readonly MARGIN = 8;

  @mount
  init() {
    // Escape and clicking away are the popover's own behaviour now, and it
    // writes the result back to `open`. Only the arrow keys are ours.
    const key = (e: KeyboardEvent) => {
      if (!this.open) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        this.active = Math.min(this.active + 1, this.options.length - 1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        this.active = Math.max(this.active - 1, 0);
      } else if (e.key === "Enter") {
        e.preventDefault();
        const hit = this.options[this.active];
        if (hit) this.choose(hit.value);
      }
    };
    // A top-layer element does not move with the page, so anything that
    // changes where the trigger is has to reposition it.
    const follow = () => this.open && this.place();

    document.addEventListener("keydown", key);
    window.addEventListener("resize", follow);
    window.addEventListener("scroll", follow, true);
    return () => {
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", follow);
      window.removeEventListener("scroll", follow, true);
    };
  }

  firstUpdated() {
    // `beforetoggle` fires synchronously before the popover is painted, so
    // placing it here means it never appears in the wrong spot first.
    this.pop?.addEventListener("beforetoggle", (e: Event) => {
      if ((e as unknown as { newState?: string }).newState === "open") this.place();
    });
  }

  /**
   * Put the list under its trigger, in viewport coordinates.
   *
   * Flips to whichever side keeps it on screen. A picker in the last column of
   * a table sits against the right edge, and one in the last row sits against
   * the bottom, so both are ordinary rather than exceptional.
   */
  private place() {
    const t = this.trigger?.getBoundingClientRect();
    const el = this.pop;
    if (!t || !el) return;

    const { GAP, MARGIN } = FkitSelect;

    // Placed from `beforetoggle`, which runs while the popover is still
    // display:none and therefore has no box at all — measuring it there gave a
    // width of zero and every clamp below silently did nothing. Show it
    // invisibly for the measurement instead; inline display beats the
    // :not(:popover-open) rule, and nothing is painted between here and the
    // real show.
    const shown = { display: el.style.display, visibility: el.style.visibility };
    el.style.left = "0px";
    el.style.top = "0px";
    el.style.minWidth = `${t.width}px`;
    el.style.display = "block";
    el.style.visibility = "hidden";
    const box = el.getBoundingClientRect();
    el.style.display = shown.display;
    el.style.visibility = shown.visibility;

    const left = Math.min(
      Math.max(MARGIN, t.left),
      Math.max(MARGIN, window.innerWidth - box.width - MARGIN),
    );
    const below = t.bottom + GAP;
    const above = t.top - box.height - GAP;
    const top = below + box.height > window.innerHeight - MARGIN && above > MARGIN ? above : below;

    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }

  private choose(value: string) {
    this.open = false;
    if (value !== this.value) {
      this.dispatchEvent(new CustomEvent("pick", { detail: value, bubbles: true, composed: true }));
    }
  }

  update() {
    const current = this.options.find((o) => o.value === this.value);
    return (
      <div>
        <button
          class={`trigger ${this.open ? "open" : ""}`}
          onClick={() => {
            this.open = !this.open;
            this.active = Math.max(0, this.options.findIndex((o) => o.value === this.value));
          }}
        >
          <span>{current?.label ?? this.value ?? "—"}</span>
          <loom-icon class="chev" name="chevron" size={11}></loom-icon>
        </button>

        {/* Always in the DOM, and always carrying `popover`: the decorator
            drives this element, so it cannot be conditionally rendered. */}
        <div
          popover="auto"
          class={`pop ${this.options.some((o) => o.hint) ? "hinted" : ""}`}
        >
          {this.options.map((o, i) => (
            <div
              class={`opt ${o.value === this.value ? "on" : ""} ${i === this.active ? "active" : ""}`}
              onClick={() => this.choose(o.value)}
              onMouseEnter={() => (this.active = i)}
            >
              <span class="tick">
                {o.value === this.value ? <loom-icon name="check" size={12}></loom-icon> : null}
              </span>
              <span>
                <span class="lab">{o.label}</span>
                {o.hint ? <span class="hint">{o.hint}</span> : null}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }
}
