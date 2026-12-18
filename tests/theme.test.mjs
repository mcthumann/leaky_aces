import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { THEME_KEY, applyTheme, currentTheme, normalizeTheme, setTheme } from '../src/theme.js';

function fakeStorage() {
  const data = new Map();
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
}

test('Classic is the default and unknown values fall back to it', () => {
  globalThis.localStorage = fakeStorage();
  assert.equal(currentTheme(), 'classic');
  assert.equal(normalizeTheme('neon'), 'classic');
  assert.equal(normalizeTheme('modern'), 'modern');
});

test('setTheme saves the choice and marks the page', () => {
  globalThis.localStorage = fakeStorage();
  const meta = { content: '', setAttribute(_, v) { this.content = v; } };
  const root = { dataset: {}, ownerDocument: { querySelector: () => meta } };
  globalThis.document = { documentElement: root };
  assert.equal(setTheme('modern'), 'modern');
  assert.equal(localStorage.getItem(THEME_KEY), 'modern');
  assert.equal(currentTheme(), 'modern');
  assert.equal(root.dataset.theme, 'modern');
  assert.equal(meta.content, '#120d26');
  applyTheme('classic', root);
  assert.equal(root.dataset.theme, 'classic');
  delete globalThis.document;
});

test('Modern styles never apply unless the page is marked modern', async () => {
  const css = (await readFile(new URL('../modern.css', import.meta.url), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
  // Top-level selector lists only (skip declarations inside braces).
  const selectors = [];
  let depth = 0; let buf = '';
  for (const ch of css) {
    if (ch === '{') { if (depth === 0) selectors.push(buf.trim()); depth += 1; buf = ''; } else if (ch === '}') { depth -= 1; buf = ''; } else if (depth === 0) buf += ch;
  }
  const splitTop = (list) => { const out = []; let d = 0; let cur = ''; for (const ch of list) { if (ch === '(') d += 1; if (ch === ')') d -= 1; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } out.push(cur.trim()); return out; };
  const unscoped = selectors.flatMap(splitTop).filter((sel) => !sel.startsWith('html[data-theme="modern"]') && !sel.startsWith('.theme-') && !sel.startsWith('@'));
  // Only the Settings picker (.theme-*) is styled in both looks.
  assert.deepEqual(unscoped, []);
});

test('the boot script, sheet and module ship and work offline', async () => {
  const [html, sw, build] = await Promise.all(['../index.html', '../sw.js', '../scripts/build.mjs'].map((p) => readFile(new URL(p, import.meta.url), 'utf8')));
  assert.match(html, /href="\.\/modern\.css"/);
  assert.match(html, /src="\.\/src\/theme-boot\.js"/);
  for (const f of ['./modern.css', './src/theme.js', './src/theme-boot.js']) assert.ok(sw.includes(`'${f}'`), f);
  assert.ok(build.includes("'modern.css'"));
});
