/** The element with this id. Only for elements the server always renders. */
export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** The state the server embedded in an element's `data-state`. */
export const pageState = <T>(element: HTMLElement) => JSON.parse(element.dataset.state!) as T;

/** Create an element. User text goes in as text nodes only, never as HTML. */
export function el(tag: string, className: string, ...children: (string | Node)[]): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

/** Add items on top of a list and drop the oldest ones over `max`. */
export function prependCapped(list: HTMLElement, items: Node[], max: number) {
  list.prepend(...items);
  while (list.children.length > max) list.lastElementChild!.remove();
}
