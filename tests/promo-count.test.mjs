import test from 'node:test';
import assert from 'node:assert/strict';
import { countRequest, visitSource } from '../promo/count.js';

test('a visit is filed under its link tag, then the referring site, then direct', () => {
  const host = 'leakyaces.com';
  assert.equal(visitSource('?from=Reddit', 'https://www.google.com/', host), 'reddit');
  assert.equal(visitSource('', 'https://www.reddit.com/r/poker/comments/1?x=2', host), 'reddit.com');
  assert.equal(visitSource('?from=<b>', '', host), 'direct');
  assert.equal(visitSource('', 'https://leakyaces.com/puzzles/', host), 'direct');
});

test('the promo counter sends only the event and the source', () => {
  const [url, options] = countRequest({ url: 'https://abc.supabase.co', key: 'sb_publishable_x' }, 'visit', 'reddit.com');
  assert.equal(url, 'https://abc.supabase.co/rest/v1/rpc/rangelab_promo_count');
  assert.deepEqual(JSON.parse(options.body), { p_event: 'visit', p_source: 'reddit.com' });
  assert.equal(options.credentials, 'omit');
  assert.equal(options.referrerPolicy, 'no-referrer');
});
