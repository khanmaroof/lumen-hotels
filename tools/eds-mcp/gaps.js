import { connectDa, dataSource, loadGaps } from './api.js';
import { DRAFT_FOLDER, POLL_MS, SDK_TIMEOUT_MS } from './config.js';
import { createDraft, isPageName, pageName } from './draft.js';
import { gapItem, newTabLink, sortGaps } from './view.js';

const UNREACHABLE = 'The question list can\'t be reached. Agents still get answers.';

export default function start({
  search = window.location.search,
  fetchFn = (...args) => fetch(...args),
  connect = connectDa,
  framed = window.parent !== window,
} = {}) {
  const $ = (id) => document.getElementById(id);
  const source = dataSource(search);
  const state = {
    gaps: null, order: 'asked', da: null, sdkOverdue: false, draft: null, dev: null,
  };
  let rendered = '';
  let timer;
  let loading = false;

  const setText = (node, text) => {
    // Unchanged text is left alone so that screen readers do not hear it again.
    if (node.textContent !== text) node.textContent = text;
    node.hidden = !text;
  };

  // Focuses the row of a question: the same control as before if it is still there, else its first
  // button or link, else the row, else the heading it was under.
  function focusQuestion(question, section, action) {
    const row = [...document.querySelectorAll('li[data-question]')]
      .find((item) => item.dataset.question === question);
    const heading = section?.hidden === false ? section.querySelector('h2') : document.querySelector('h1');
    const same = action && row?.querySelector(`[data-action="${action}"]:not([disabled])`);
    (same || (row?.querySelector('button:not([disabled]), a') ?? row ?? heading)).focus();
  }

  function openDialog(gap) {
    state.draft = { gap, busy: false };
    $('draft-question').textContent = gap.question;
    $('draft-name').value = pageName(gap.question);
    $('draft-name').disabled = false;
    $('draft-create').hidden = false;
    $('draft-create').removeAttribute('aria-disabled');
    $('draft-cancel').textContent = 'Cancel';
    $('draft-result').replaceChildren();
    $('draft').showModal();
    $('draft-name').focus();
  }

  function render() {
    let note = '';
    if (source.sample) note = 'Drafts are off for sample data.';
    else if (state.sdkOverdue && !state.da) {
      // `framed` is true in any frame, not only da.live's; that is accepted.
      note = framed ? 'If Create draft stays off, reload the page.' : 'Open this panel in da.live to create draft pages.';
    }
    setText($('mode'), [source.label, note].filter(Boolean).join(' '));
    if (!state.gaps) return;

    const signature = JSON.stringify([
      state.gaps, state.order, Boolean(state.da), state.dev?.signature(state.gaps),
    ]);
    if (signature === rendered) return;
    rendered = signature;

    const focused = document.activeElement?.closest('li[data-question]');
    const section = focused?.closest('section');
    const action = document.activeElement?.dataset.action;
    const sorted = sortGaps(state.gaps, state.order);
    const options = { canDraft: Boolean(state.da), onDraft: openDialog, extend: state.dev?.extend };
    const open = sorted.filter((gap) => gap.status === 'open');
    const covered = sorted.filter((gap) => gap.status === 'answered');
    $('open').replaceChildren(...open.map((gap, i) => gapItem(gap, i, options)));
    $('covered').replaceChildren(...covered.map((gap, i) => gapItem(gap, i, options)));
    $('open-section').hidden = !open.length;
    $('covered-section').hidden = !covered.length;

    let summary = state.dev?.summary(open.length, covered.length) ?? `${open.length} open, ${covered.length} covered by a page.`;
    if (!sorted.length) summary = 'No unanswered questions yet.';
    setText($('status'), summary);
    $('status').classList.toggle('empty', !sorted.length);
    // Last, so that the sections' visibility is settled.
    if (focused) focusQuestion(focused.dataset.question, section, action);
  }

  async function refresh() {
    clearTimeout(timer);
    if (loading || document.visibilityState === 'hidden') return;
    loading = true;
    try {
      state.gaps = await loadGaps(source.url, fetchFn);
      setText($('error'), '');
      render();
    } catch {
      // The last list stays on screen; the next poll tries again.
      setText($('error'), UNREACHABLE);
      if (!state.gaps) setText($('status'), '');
    }
    loading = false;
    timer = setTimeout(refresh, POLL_MS);
  }

  async function submit(event) {
    event.preventDefault();
    const { draft } = state;
    if (draft.busy || $('draft-create').hidden) return;
    const name = $('draft-name').value.trim();
    const result = $('draft-result');
    if (!isPageName(name)) {
      result.textContent = 'Use lowercase letters, digits and single hyphens, for example airport-transfer.';
      $('draft-name').focus();
      return;
    }
    draft.busy = true;
    $('draft-create').setAttribute('aria-disabled', 'true');
    result.textContent = 'Creating the draft…';
    let outcome;
    try {
      outcome = await createDraft(state.da, name, draft.gap.question);
    } catch {
      outcome = { state: 'failed', message: 'The draft may not have been saved. Try again.' };
    }
    if (outcome.state === 'created') state.dev?.drafted(draft.gap.question, outcome.link);
    // The dialog may have been closed, or opened for another question, while da.live was answering.
    if (state.draft !== draft) return;
    draft.busy = false;
    result.textContent = outcome.message;
    $('draft-create').removeAttribute('aria-disabled');
    if (!outcome.link) return;
    const label = outcome.state === 'created' ? 'Open the draft' : 'Open that page';
    const link = newTabLink(outcome.link, label);
    result.append(' ', link);
    $('draft-name').disabled = outcome.state === 'created';
    $('draft-create').hidden = outcome.state === 'created';
    if (outcome.state === 'created') $('draft-cancel').textContent = 'Close';
    link.focus();
  }

  $('draft-folder').textContent = `${DRAFT_FOLDER}/`;
  $('draft-form').addEventListener('submit', submit);
  $('draft-cancel').addEventListener('click', () => $('draft').close());
  $('draft').addEventListener('close', () => {
    // A refresh may have replaced or removed the row that opened the dialog.
    focusQuestion(state.draft.gap.question, $('open-section'), 'draft');
    state.draft = null;
  });
  document.querySelectorAll('[data-order]').forEach((button) => {
    button.addEventListener('click', () => {
      state.order = button.dataset.order;
      document.querySelectorAll('[data-order]').forEach((other) => {
        other.setAttribute('aria-pressed', String(other === button));
      });
      render();
    });
  });
  document.addEventListener('visibilitychange', refresh);

  // The list's name is known before the list is, so it does not push the page down later.
  render();
  if (source.dev) {
    // Without its extra parts the list still works.
    import('./dev.js').then(({ default: devView }) => {
      state.dev = devView({ onChange: render, fetchFn });
    }).catch(() => {}).then(refresh);
  } else refresh();
  if (source.sample) return;
  const overdue = () => {
    state.sdkOverdue = true;
    render();
  };
  const overdueTimer = setTimeout(overdue, SDK_TIMEOUT_MS);
  connect().then((da) => {
    clearTimeout(overdueTimer);
    state.da = da;
    overdue();
  });
}

if (document.getElementById('gaps')) start();
