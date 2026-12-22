import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { APP_URL } from '../../src/share.js';
import { contentSecurityPolicy } from '../../src/privacy.js';
import { guides, puzzles } from './content.mjs';
import { privacyBody, privacyPage } from './privacy.mjs';

const library = {
  slug: 'puzzles', title: 'Poker puzzles and practice guides',
  description: 'Play free Texas Hold’em puzzles. Pick your action, check the solver’s answer and challenge a friend to the same hand in Leaky Aces.',
};
const pages = [library, ...puzzles, ...guides, privacyPage];
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const canonical = page => new URL(page.slug + '/', APP_URL).href;

function verificationTag(value = '') {
  const input = value.trim();
  if (!input) return '';
  const token = input.match(/^<meta\s+name=["']google-site-verification["']\s+content=["']([\w-]+)["']\s*\/?>$/i)?.[1] ?? input;
  if (!/^[\w-]+$/.test(token)) throw new Error('Expected a Google Search Console HTML tag or verification token');
  return `<meta name="google-site-verification" content="${token}">`;
}

function homepage(html, token) {
  const app = {
    '@context': 'https://schema.org', '@type': 'SoftwareApplication',
    name: 'Leaky Aces', url: APP_URL, image: APP_URL + 'challenge.png',
    description: 'Free Texas Hold’em practice with daily poker puzzles, 50/50 hands and private hand history review.',
    applicationCategory: 'GameApplication', operatingSystem: 'Web',
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
  };
  return html.replace('</title>', `</title>
    <link rel="canonical" href="${APP_URL}">
    <link rel="sitemap" type="application/xml" href="${APP_URL}sitemap.xml">
    ${verificationTag(token)}
    <script type="application/ld+json">${JSON.stringify(app)}</script>`)
    .replace('<!-- study-links -->', '<p><a href="./puzzles/">Poker puzzles and guides</a> · <a href="./50-50/">How to play 50/50</a></p>');
}

function cards(hand) {
  const suits = { c: '♣', s: '♠', h: '♥', d: '♦' };
  return hand.split(' ').map(([rank, suit]) =>
    `<span class="card ${suit}">${rank === 'T' ? '10' : rank}${suits[suit]}</span>`).join('');
}

function catalog(root) {
  const list = items => items.map(item => `<a class="row" href="${root}${item.slug}/">
    ${item.cards ? `<span class="cards">${cards(item.cards)}</span>` : ''}
    <span><small>${escape(item.topic)}</small>${escape(item.title)}</span><span aria-hidden="true">→</span></a>`).join('');
  return `<h1>Free poker puzzles</h1>
    <p>Pick a hand. Make your decision before you look at the solve, then send the spot to a friend.</p>
    <nav aria-label="Poker puzzles">${list(puzzles)}</nav>
    <h2>Practice guides</h2><nav aria-label="Practice guides">${list(guides)}</nav>`;
}

function exercise(page, root) {
  const series = puzzles.includes(page) ? puzzles : guides;
  const next = series[(series.indexOf(page) + 1) % series.length];
  const hand = (label, value) => value ? `<div><small>${label}</small><div class="cards">${cards(value)}</div></div>` : '';
  return `<a href="${root}puzzles/">← All puzzles and guides</a>
    <h1>${escape(page.title)}</h1><p>${escape(page.intro)}</p>
    <section aria-labelledby="question">
      <div class="felt">${hand('Your hand', page.cards)}${hand('Board', page.board)}</div>
      <p>${escape(page.line)}</p>
      <h2 id="question">${escape(page.question)}</h2>
      <div class="choices" hidden>${page.options.map((option, i) =>
        `<button type="button" data-correct="${page.answer === i}">${escape(option)}</button>`).join('')}</div>
      <div role="status"></div>
      <details><summary>Show answer</summary><p><strong>${escape(page.options[page.answer])}.</strong> ${escape(page.why)}</p></details>
    </section>
    <div class="actions"><a class="cta" href="${root}${escape(page.fullHand ?? page.route)}">${page.fullHand ? 'Play in Full Hand' : escape(page.cta)} →</a>
      <button hidden id="share" type="button">Copy link</button></div>
    ${page.fullHand ? `<a href="${root}${escape(page.route)}">${escape(page.cta)} →</a>` : ''}
    <h2>${escape(page.lesson)}</h2>${page.text.map(text => `<p>${escape(text)}</p>`).join('')}
    <a class="row" href="${root}${next.slug}/"><span><small>Up next</small>${escape(next.title)}</span><span aria-hidden="true">→</span></a>`;
}

function renderPage(page, accounts) {
  const root = '../'.repeat(page.slug.split('/').length);
  const title = escape(page.title) + ' | Leaky Aces';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy({ provider: 'guest' })}">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="description" content="${escape(page.description)}">
  <link rel="canonical" href="${canonical(page)}">
  <meta property="og:url" content="${canonical(page)}">
  <meta property="og:site_name" content="Leaky Aces">
  <meta property="og:type" content="${page === library ? 'website' : 'article'}">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${escape(page.description)}">
  <meta property="og:image" content="${APP_URL}challenge.png">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="${root}favicon.svg">
  <link rel="stylesheet" href="${root}study.css">
  ${page === library || page === privacyPage ? '' : `<script defer src="${root}study.js"></script>`}
</head>
<body>
  <header><a href="${root}"><img width="36" height="36" alt="" src="${root}favicon.svg">Leaky Aces</a><a href="${root}">Open trainer →</a></header>
  <main>${page === library ? catalog(root) : page === privacyPage ? privacyBody(accounts) : exercise(page, root)}</main>
  <footer><a href="${root}">Leaky Aces poker trainer</a> · <a href="${root}puzzles/">Puzzles and guides</a> · <a href="${root}privacy/">Privacy</a></footer>
</body>
</html>
`;
}

/** `accounts`: whether this build turns sign-in on, so the privacy page describes the build it ships with. */
export async function writeStudyPages(dist, token, { accounts = false } = {}) {
  const home = new URL('index.html', dist);
  await writeFile(home, homepage(await readFile(home, 'utf8'), token));
  for (const name of ['study.css', 'study.js']) {
    await copyFile(new URL(name, import.meta.url), new URL(name, dist));
  }
  for (const page of pages) {
    const folder = new URL(page.slug + '/', dist);
    await mkdir(folder, { recursive: true });
    await writeFile(new URL('index.html', folder), renderPage(page, accounts));
  }
  if (new URL(APP_URL).pathname === '/') {
    await writeFile(new URL('robots.txt', dist), `User-agent: *\nAllow: /\nSitemap: ${APP_URL}sitemap.xml\n`);
  }
  const urls = [APP_URL, APP_URL + 'promo/', ...pages.map(canonical)];
  await writeFile(new URL('sitemap.xml', dist), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(url => `  <url><loc>${escape(url)}</loc></url>`).join('\n')}
</urlset>
`);
}
