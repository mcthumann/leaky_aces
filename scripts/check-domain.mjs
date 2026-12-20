// After the custom domain is enabled, verify Pages redirects and the final build.
// The browser keeps challenge scores in the fragment, which HTTP never receives.
import assert from 'node:assert/strict';
import { APP_URL } from '../src/share.js';
import { puzzles } from './study/content.mjs';

const previous = 'https://mcthumann.github.io/leaky_aces/';
const www = 'https://www.leakyaces.com/';
const sample = puzzles.find(item => item.slug === 'puzzles/monotone-flop');
const cases = [
  [APP_URL, ''], [previous, ''], [www, ''],
  [previous, sample.slug + '/'], [previous, sample.route],
  ...puzzles.filter(p => p.fullHand).map(p => [APP_URL, p.fullHand]),
  [previous, '?room=daily&date=2027-01-11'], [APP_URL, 'sitemap.xml'],
];

for (const [base, path] of cases) {
  const start = new URL(path, base);
  const destination = new URL(path, APP_URL);
  const response = await fetch(start, { signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200, start.href);
  assert.equal(response.url, destination.href, 'Unexpected destination from ' + start.href);
  const body = await response.text();
  destination.search = '';
  const marker = path === 'sitemap.xml' ? '<loc>' + APP_URL + '</loc>'
    : '<link rel="canonical" href="' + destination.href + '">';
  assert.ok(body.includes(marker), 'Wrong page served at ' + start.href);
  console.log(start.href, '→', response.url);
}
