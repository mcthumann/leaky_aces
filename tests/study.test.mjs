import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { APP_URL } from '../src/share.js';
import { writeStudyPages } from '../scripts/study/build.mjs';
import { guides, puzzles } from '../scripts/study/content.mjs';

async function fixture(t) {
  const folder = await mkdtemp(join(tmpdir(), 'study-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const dist = pathToFileURL(folder + '/');
  await copyFile(new URL('../index.html', import.meta.url), new URL('index.html', dist));
  return dist;
}

test('the homepage links to a crawlable library and the sitemap lists each canonical page once', async t => {
  const dist = await fixture(t);
  await writeStudyPages(dist);
  const read = path => readFile(new URL(path, dist), 'utf8');
  const home = await read('index.html');
  assert.doesNotMatch(home, /google-site-verification/);
  const schema = JSON.parse(home.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
  assert.equal(APP_URL, 'https://leakyaces.com/');
  assert.equal(schema.url, APP_URL);
  assert.ok(home.includes(`property="og:image" content="${APP_URL}challenge.png"`));
  assert.ok((await read('robots.txt')).includes(`Sitemap: ${APP_URL}sitemap.xml`));
  assert.equal(schema.name, 'Leaky Aces');
  const sitemap = await read('sitemap.xml');
  const urls = Array.from(sitemap.matchAll(/<loc>(.*?)<\/loc>/g), m => m[1]);
  const entries = [...guides, ...puzzles];
  assert.equal(urls.length, entries.length + 4);
  const found = new Set([APP_URL]);
  const titles = new Set();
  for (const url of found) {
    assert.ok(url.startsWith(APP_URL));
    const html = await read(url.slice(APP_URL.length) + 'index.html');
    assert.ok(html.includes(`<link rel="canonical" href="${url}">`));
    titles.add(html.match(/<title>(.*?)<\/title>/)[1]);
    for (const [, href] of html.matchAll(/<a [^>]*href="([^"]+)"/g)) {
      const link = new URL(href.replaceAll('&amp;', '&'), url);
      if (link.search) assert.equal(link.origin + link.pathname, APP_URL);
      else if (!link.hash && link.origin + '/' === APP_URL && link.pathname !== '/promo/') found.add(link.href);
    }
  }
  // The promo page is copied by the build, not generated here. It is linked from the privacy page.
  assert.ok(urls.includes(APP_URL + 'promo/'));
  assert.ok(existsSync(new URL('../promo/index.html', import.meta.url)));
  assert.deepEqual([...found, APP_URL + 'promo/'].sort(), urls.sort());
  assert.equal(titles.size, found.size);
  for (const entry of entries) {
    const html = await read(entry.slug + '/index.html');
    assert.ok(html.includes(entry.question));
    assert.ok(html.includes(entry.why));
    assert.equal(html.match(/data-correct="true"/g)?.length, 1);
    assert.ok(html.includes(`data-correct="true">${entry.options[entry.answer]}<`));
  }
});

test('the privacy page describes the build it ships with', async t => {
  const dist = await fixture(t);
  const read = () => readFile(new URL('privacy/index.html', dist), 'utf8');
  await writeStudyPages(dist, '', { accounts: true });
  assert.match(await read(), /If you make an account/);
  assert.match(await read(), /An account never includes hand histories/);
  await writeStudyPages(dist);
  assert.match(await read(), /Accounts are turned off in this build/);
  assert.doesNotMatch(await read(), /account service/);
});

test('the Search Console variable accepts a public tag or token and rejects arbitrary markup', async t => {
  for (const token of ['Ab_1-x', '<meta name="google-site-verification" content="Ab_1-x" />']) {
    const dist = await fixture(t);
    await writeStudyPages(dist, token);
    const html = await readFile(new URL('index.html', dist), 'utf8');
    assert.match(html, /<meta name="google-site-verification" content="Ab_1-x">/);
  }
  await assert.rejects(writeStudyPages(await fixture(t), '"><script>'), /verification token/);
});
