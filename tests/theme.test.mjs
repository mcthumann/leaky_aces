import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { THEME_KEY, applyTheme, currentTheme, normalizeTheme, setTheme } from '../src/theme.js';
import { THEMES, THEME_LABELS } from '../src/theme.js';

function fakeStorage() {
  const data = new Map();
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
}

test('Classic is the default, unknown values fall back to it, and a saved Neon sticks', () => {
  globalThis.localStorage = fakeStorage();
  assert.equal(currentTheme(), 'classic');
  assert.equal(normalizeTheme('purple'), 'classic');
  assert.equal(normalizeTheme('neon'), 'neon');
  localStorage.setItem(THEME_KEY, 'neon');
  assert.equal(currentTheme(), 'neon');
});

test('the look once called Modern is Neon now, and saved choices carry over', () => {
  globalThis.localStorage = fakeStorage();
  assert.deepEqual(THEMES, ['classic', 'neon']);
  assert.equal(THEME_LABELS.neon, 'Neon');
  localStorage.setItem(THEME_KEY, 'modern');
  assert.equal(currentTheme(), 'neon');
});

test('the boot script picks Classic unless Neon (or the old Modern) was saved', async () => {
  const { runInNewContext } = await import('node:vm');
  const source = await readFile(new URL('../src/theme-boot.js', import.meta.url), 'utf8');
  for (const [saved, expected] of [[null, 'classic'], ['classic', 'classic'], ['neon', 'neon'], ['modern', 'neon']]) {
    const attrs = {};
    const storage = fakeStorage();
    if (saved) storage.setItem(THEME_KEY, saved);
    runInNewContext(source, { localStorage: storage, document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; } }, querySelector: () => null } });
    assert.equal(attrs['data-theme'], expected);
  }
});

test('setTheme saves the choice and marks the page', () => {
  globalThis.localStorage = fakeStorage();
  const meta = { content: '', setAttribute(_, v) { this.content = v; } };
  const root = { dataset: {}, ownerDocument: { querySelector: () => meta } };
  globalThis.document = { documentElement: root };
  assert.equal(setTheme('neon'), 'neon');
  assert.equal(localStorage.getItem(THEME_KEY), 'neon');
  assert.equal(currentTheme(), 'neon');
  assert.equal(root.dataset.theme, 'neon');
  assert.equal(meta.content, '#120d26');
  applyTheme('classic', root);
  assert.equal(root.dataset.theme, 'classic');
  delete globalThis.document;
});

test('Neon styles never apply unless the page is marked neon', async () => {
  const css = (await readFile(new URL('../neon.css', import.meta.url), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
  // Top-level selector lists only (skip declarations inside braces).
  const selectors = [];
  let depth = 0; let buf = '';
  for (const ch of css) {
    if (ch === '{') { if (depth === 0) selectors.push(buf.trim()); depth += 1; buf = ''; } else if (ch === '}') { depth -= 1; buf = ''; } else if (depth === 0) buf += ch;
  }
  const splitTop = (list) => { const out = []; let d = 0; let cur = ''; for (const ch of list) { if (ch === '(') d += 1; if (ch === ')') d -= 1; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } out.push(cur.trim()); return out; };
  const unscoped = selectors.flatMap(splitTop).filter((sel) => !sel.startsWith('html[data-theme="neon"]') && !sel.startsWith('.theme-') && !sel.startsWith('@'));
  // Only the Settings picker (.theme-*) is styled in both looks.
  assert.deepEqual(unscoped, []);
});

test('the boot script, sheet and module ship and work offline', async () => {
  const [html, sw, build] = await Promise.all(['../index.html', '../sw.js', '../scripts/build.mjs'].map((p) => readFile(new URL(p, import.meta.url), 'utf8')));
  assert.match(html, /href="\.\/neon\.css"/);
  assert.match(html, /src="\.\/src\/theme-boot\.js"/);
  for (const f of ['./neon.css', './src/theme.js', './src/theme-boot.js']) assert.ok(sw.includes(`'${f}'`), f);
  assert.ok(build.includes("'neon.css'"));
});
