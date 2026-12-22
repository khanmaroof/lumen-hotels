import { connectDa, dataSource, loadGaps } from './api.js';
import { DRAFT_FOLDER, POLL_MS } from './config.js';
import { createDraft, isPageName, pageName } from './draft.js';
import {
  gapItem, gapKey, newTabLink, sortGaps,
} from './view.js';

const UNREACHABLE = 'The question list can\'t be reached. Agents still get answers.';

export default function start({
  search = window.location.search,
  fetchFn = (...args) => fetch(...args),
  connect = connectDa,
} = {}) {
  const $ = (id) => document.getElementById(id);
  const source = dataSource(search);
  const state = {
    gaps: null, order: 'newest', da: null, connected: false, draft: null,
  };
  let rendered = '';
  let timer;
  let loading = false;

  const setText = (node, text) => {
    // Unchanged text is left alone so that screen readers do not hear it again.
    if (node.textContent !== text) node.textContent = text;
    node.hidden = !text;
  };

  const draftButton = (key) => [...document.querySelectorAll('button[data-key]')]
    .find((button) => button.dataset.key === key);

  function openDialog(gap) {
    state.draft = { gap, busy: false };
    $('draft-question').textContent = gap.question;
    $('draft-name').value = pageName(gap.question);
    $('draft-name').disabled = false;
    $('draft-create').hidden = false;
    $('draft-create').disabled = false;
    $('draft-cancel').textContent = 'Cancel';
    $('draft-result').replaceChildren();
    $('draft').showModal();
    $('draft-name').focus();
  }

  function render() {
    const note = state.connected && !state.da ? 'Open this panel in da.live to create draft pages.' : '';
    setText($('mode'), [source.label, note].filter(Boolean).join(' '));
    if (!state.gaps) return;

    const signature = JSON.stringify([state.gaps, state.order, Boolean(state.da)]);
    if (signature === rendered) return;
    rendered = signature;

    const focused = document.activeElement?.dataset?.key;
    const sorted = sortGaps(state.gaps, state.order);
    const options = { canDraft: Boolean(state.da), onDraft: openDialog };
    const open = sorted.filter((gap) => gap.status === 'open');
    const covered = sorted.filter((gap) => gap.status === 'answered');
    $('open').replaceChildren(...open.map((gap, i) => gapItem(gap, i, options)));
    $('covered').replaceChildren(...covered.map((gap, i) => gapItem(gap, i, options)));
    $('open-section').hidden = !open.length;
    $('covered-section').hidden = !covered.length;
    if (focused) draftButton(focused)?.focus();

    let summary = `${open.length} open, ${covered.length} covered by a page.`;
    if (!sorted.length) summary = 'No unanswered questions yet.';
    setText($('status'), summary);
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
    $('draft-create').disabled = true;
    result.textContent = 'Creating the draft…';
    let outcome;
    try {
      outcome = await createDraft(state.da, name, draft.gap.question);
    } catch {
      outcome = { state: 'failed', message: 'The draft could not be created. Try again.' };
    }
    // The dialog may have been closed, or opened for another question, while da.live was answering.
    if (state.draft !== draft) return;
    draft.busy = false;
    result.textContent = outcome.message;
    $('draft-create').disabled = false;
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
    // A refresh may have replaced the button that opened the dialog.
    draftButton(gapKey(state.draft.gap))?.focus();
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

  refresh();
  connect().then((da) => {
    state.da = da;
    state.connected = true;
    render();
  });
}

if (document.getElementById('gaps')) start();
