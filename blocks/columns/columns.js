/*
 * Columns block.
 *
 * Authored structure: one or more rows; each cell becomes a column. A cell that holds only
 * a picture becomes an image column (`columns-img-col`), shown first when stacked on mobile.
 *
 * Variants (block classes):
 *   (default)  columns aligned to the top, stacked on mobile
 *   center     columns vertically centred (good for image beside text)
 */

export default function decorate(block) {
  const cols = [...block.firstElementChild.children];
  block.classList.add(`columns-${cols.length}-cols`);

  // setup image columns
  [...block.children].forEach((row) => {
    [...row.children].forEach((col) => {
      const pic = col.querySelector('picture');
      if (pic) {
        const picWrapper = pic.closest('div');
        if (picWrapper && picWrapper.children.length === 1) {
          // picture is only content in column
          picWrapper.classList.add('columns-img-col');
        }
      }
    });
  });
}
