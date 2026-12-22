/*
 * Library metadata block: the author's note under an example in the block library
 * (/library/blocks/).
 *
 * Authored structure: `description | text`. da.live shows the text in its Library panel;
 * on the example page itself it is shown as a note.
 * Without a description nothing visible is rendered.
 */

export default function decorate(block) {
  const row = [...block.children]
    .find(({ children: [key] }) => key?.textContent.trim().toLowerCase() === 'description');
  const text = row?.children[1]?.textContent.trim();
  if (!text) {
    block.replaceChildren();
    block.parentElement.hidden = true;
    return;
  }
  const note = document.createElement('p');
  note.textContent = text;
  block.replaceChildren(note);
}
