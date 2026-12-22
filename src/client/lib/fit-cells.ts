const MIN_FONT_PX = 9;
const PADDING_PX = 6;

/** Shrink the text of each cell until it fits. Reads the size from the style sheet, so call it again after a resize. */
export function fitCells(cells: readonly HTMLElement[]) {
  for (const cell of cells) {
    const span = cell.firstElementChild as HTMLElement;
    span.style.fontSize = "";
    let size = parseFloat(getComputedStyle(span).fontSize);
    const maxW = cell.clientWidth - PADDING_PX;
    const maxH = cell.clientHeight - PADDING_PX;
    while ((span.scrollWidth > maxW || span.scrollHeight > maxH) && size > MIN_FONT_PX) {
      size -= 1;
      span.style.fontSize = `${size}px`;
    }
    cell.classList.toggle("tight", span.scrollWidth > maxW);
  }
}
