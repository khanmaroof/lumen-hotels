/*
 * Terms block: legal small print as a visually distinct notice.
 *
 * Authored structure: one row per sentence, one cell each ("Non-refundable.").
 * The heading above ("Terms and conditions") is ordinary default content and stays an h2;
 * the list is linked to it with aria-labelledby when the heading directly precedes the block.
 * Output: ul > li. Text is never changed.
 *
 * Variants: none.
 */

/**
 * Moves the children of a cell into the target, unwrapping the paragraph that
 * aem.js adds around bare text so list items hold plain inline text.
 * @param {Element} cell The authored cell
 * @param {Element} target The element receiving the content
 */
function moveContent(cell, target) {
  [...cell.childNodes].forEach((node) => {
    if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'P') {
      moveContent(node, target);
    } else {
      target.append(node);
    }
  });
}

export default function decorate(block) {
  const ul = document.createElement('ul');
  [...block.children].forEach((row) => {
    const li = document.createElement('li');
    [...row.children].forEach((cell) => {
      if (!cell.textContent.trim()) return;
      if (li.childNodes.length) li.append(' ');
      moveContent(cell, li);
    });
    if (li.textContent.trim()) ul.append(li);
  });

  // name the list after the heading right above the block
  const prev = block.closest('.terms-wrapper')?.previousElementSibling;
  const heading = prev?.lastElementChild;
  if (heading && /^H[1-6]$/.test(heading.tagName) && heading.id) {
    ul.setAttribute('aria-labelledby', heading.id);
  }

  block.replaceChildren(ul);
}
