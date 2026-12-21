// Adds one to the promo page's daily totals: a visit, or a tap into the trainer.
// It sends only the event and the site the visitor came from (or a ?from= tag in the link).
// It sets no cookies and stores nothing in the browser. See the promo_counts migration.
import { accountConfig } from '../src/account-config.js';

export function visitSource(search, referrer, host) {
  const tag = new URLSearchParams(search).get('from')?.trim().toLowerCase();
  if (tag && /^[a-z0-9][a-z0-9.-]{0,59}$/.test(tag)) return tag;
  const from = URL.canParse(referrer) ? new URL(referrer).hostname.replace(/^www\./, '') : '';
  return from && from !== host ? from : 'direct';
}

export function countRequest(config, event, source) {
  return [`${config.url}/rest/v1/rpc/rangelab_promo_count`, {
    method: 'POST',
    headers: { apikey: config.key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_event: event, p_source: source }),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true, // lets a tap finish counting while the trainer opens
  }];
}

const live = typeof document !== 'undefined' && location.hostname === 'leakyaces.com'
  && accountConfig.provider === 'supabase' && !navigator.webdriver;
if (live) {
  const source = visitSource(location.search, document.referrer, location.hostname);
  const count = (event) => fetch(...countRequest(accountConfig, event, source)).catch(() => {});
  // A reload or the back button is the same visit.
  if ((performance.getEntriesByType('navigation')[0]?.type ?? 'navigate') === 'navigate') count('visit');
  document.addEventListener('click', (event) => {
    if (event.target.closest?.('a[href^="https://leakyaces.com/?room="]')) count('play');
  });
}
