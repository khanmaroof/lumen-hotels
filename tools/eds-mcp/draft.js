import { DA_ADMIN, DA_EDIT, DRAFT_FOLDER } from './config.js';

const FILLER = new Set(`a an the any some i me my we our you your he she it its they their this that these those there
  at by for from in into of on to with about and or am is are was were be do does did have has had can could will would
  should may might must what when where which who why how much many
  der die das den dem des ein eine einen einem einer ich mir wir uns du ihr ihre es und oder an auf aus bei im mit nach von
  vom zu zum zur ist sind gibt kann konnen haben habe hat wird werden was wann wo wie wer welche welcher welches
  le la les l un une des du de d je j on nous vous ils elles ce c y en et ou mon ma mes votre vos notre nos a au aux avec
  chez dans par pour sur est sont etes avez avons ont peut puis pouvez que qu qui quoi quand comment pourquoi quel quelle
  quels quelles combien`.split(/\s+/));

const MAX_NAME = 80;

export const isPageName = (name) => name.length <= MAX_NAME && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name);

export function pageName(question) {
  const words = question
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const content = words.filter((word) => !FILLER.has(word));
  return (content.length ? content : words).slice(0, 6).join('-').slice(0, MAX_NAME)
    .replace(/-$/, '');
}

const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function pageHtml(question) {
  // A stranger's direction overrides and control characters must not reach the page.
  const text = escapeHtml(question.replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Bidi_Control}]/gu, ''));
  return `<body>
  <header></header>
  <main>
    <div>
      <h1>${text}</h1>
      <p></p>
      <div class="metadata">
        <div>
          <div>title</div>
          <div>${text}</div>
        </div>
      </div>
    </div>
  </main>
  <footer></footer>
</body>
`;
}

const FORBIDDEN = 'You don\'t have permission to create pages here.';
const NOT_CREATED = 'Nothing was created.';
const UNKNOWN = 'The draft may not have been saved. Try again.';

/**
 * Writes an unpublished page, only if none has this name.
 * @returns {Promise<{state: 'created' | 'exists' | 'failed', message: string, link?: string}>}
 */
export async function createDraft({
  org, repo, daFetch,
}, name, question) {
  const path = `/${org}/${repo}${DRAFT_FOLDER}/${name}`;
  const url = `${DA_ADMIN}/source${path}.html`;
  const link = `${DA_EDIT}${path}`;
  const exists = { state: 'exists', message: 'A page with this name already exists. Nothing was changed.', link };
  const failed = (status, outcome) => ({
    state: 'failed',
    message: status === 403 ? FORBIDDEN : `da.live answered ${status}. ${outcome}`,
  });

  const found = await daFetch(url);
  if (found.status === 200) return exists;
  if (found.status !== 404) return failed(found.status, NOT_CREATED);

  const body = new FormData();
  body.append('data', new Blob([pageHtml(question)], { type: 'text/html' }));
  // da-admin refuses the write (412) if the page appeared since the read above.
  const put = await daFetch(url, { method: 'PUT', body, headers: { 'If-None-Match': '*' } });
  if (put.status === 412) return exists;
  // Only a refusal to sign in or to write proves that nothing was saved.
  if (!put.ok) return failed(put.status, put.status === 401 ? NOT_CREATED : UNKNOWN);
  return { state: 'created', message: 'Draft created. It is not previewed or published.', link };
}
