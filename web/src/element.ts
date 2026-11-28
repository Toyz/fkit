/**
 * The base every fkit component is built on.
 *
 * It adds one rule to Loom's element: a component that is not in the document
 * does not draw itself.
 *
 * That sounds like something that could never happen, and it happens on every
 * render. A parent's JSX builds real elements — a new instance of each child
 * component, with its props set — and the result is then compared against
 * what is on screen: attributes and props are copied onto the live elements,
 * and the new ones are dropped without ever being attached. But setting a
 * prop schedules a render, and Loom runs a scheduled render whether or not
 * the element is attached to anything. So each child drew itself in full,
 * inside an element about to be thrown away, once for every render of its
 * parent.
 *
 * For an icon that is nothing. For a file's diff it was twelve thousand nodes
 * a file, and the larger part of what a click cost on a commit page: ninety
 * milliseconds of drawing nobody would see. A comment renders its Markdown
 * there too.
 *
 * Nothing is lost by declining. An element that does get attached is told so,
 * and draws then.
 */
import { LoomElement } from "@toyz/loom";

export class FkitElement extends LoomElement {
  shouldUpdate(): boolean {
    return this.isConnected;
  }
}
