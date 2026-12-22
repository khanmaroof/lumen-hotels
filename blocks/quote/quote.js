/*
 * Quote block: one quotation with an optional attribution.
 *
 * Authored structure: one cell per row.
 *   | The quote as a paragraph, with the quotation marks of its language |
 *   | Clara, guest at Kestrel Lake |   (optional)
 * Output: figure > blockquote + figcaption. No quotation marks are added here or in CSS.
 * An empty block renders nothing visible.
 */

export default function decorate(block) {
  const [quote, source] = [...block.children].map((row) => row.firstElementChild);
  if (!quote?.textContent.trim()) {
    block.replaceChildren();
    block.parentElement.hidden = true;
    return;
  }
  const figure = document.createElement('figure');
  const blockquote = document.createElement('blockquote');
  blockquote.append(...quote.childNodes);
  figure.append(blockquote);
  if (source?.textContent.trim()) {
    const figcaption = document.createElement('figcaption');
    // a single paragraph is unwrapped, figcaption needs no <p>
    const p = source.children.length === 1 && source.firstElementChild.matches('p')
      ? source.firstElementChild : source;
    figcaption.append(...p.childNodes);
    figure.append(figcaption);
  }
  block.replaceChildren(figure);
}
