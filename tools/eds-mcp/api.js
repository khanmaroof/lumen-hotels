import {
  LOAD_TIMEOUT_MS, SAMPLE_URL, SDK_URL, WORKERS,
} from './config.js';

export function dataSource(search) {
  const params = new URLSearchParams(search);
  if (params.get('sample') === '1') return { url: SAMPLE_URL, label: 'Showing sample data.', sample: true };
  if (params.get('env') === 'dev') {
    return { url: `${WORKERS.dev}/gaps.json`, label: 'Showing the dev list.', dev: true };
  }
  return { url: `${WORKERS.demo}/gaps.json`, label: '' };
}

// Plain fetch, never daFetch: daFetch adds the author's Adobe token to any address.
export async function loadGaps(url, fetchFn) {
  const res = await fetchFn(url, {
    cache: 'no-store',
    credentials: 'omit',
    signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const { gaps } = await res.json();
  if (!Array.isArray(gaps)) throw new Error('not a question list');
  return gaps.filter((gap) => typeof gap?.question === 'string' && ['open', 'answered'].includes(gap.status));
}

/** The da.live app context. Outside da.live the SDK never resolves, and so neither does this. */
export async function connectDa({ importSdk = (url) => import(url) } = {}) {
  try {
    const sdk = await (await importSdk(SDK_URL)).default;
    const { org, repo } = sdk?.context ?? {};
    const daFetch = sdk?.actions?.daFetch;
    const valid = [org, repo].every((part) => /^[a-z0-9-]+$/.test(part ?? ''));
    return valid && daFetch ? { org, repo, daFetch } : null;
  } catch {
    return null; // the list still works without the SDK; only drafts need it
  }
}
