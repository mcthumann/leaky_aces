/**
 * @module premium-ui
 * Markup for the Premium preview: the token counter in the sidebar, and the Premium screen
 * (paywall, tokens and streak multiplier, the free-month line, category prizes, gold-rim cards).
 * A preview only: no payment is taken. See docs/PREMIUM_PLAN.md.
 */

import { FREE_SHARE, MULTIPLIER_STEPS, PRICE, freeMonthStanding, multiplierFor, nextStep } from './premium.js';
import { card } from './table.js';

const fmt = (n) => Math.round(n).toLocaleString('en-US');
const mult = (m) => `${Number.isInteger(m) ? m.toFixed(1) : String(m)}×`;

const coin = (size = 16) => `<svg class="pm-coin" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor" opacity=".22"/><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 6.5 15 12l-3 5.5L9 12Z" fill="currentColor"/></svg>`;

/** The sidebar's token counter. A tap opens the Premium screen. */
export function tokenCounter(state, flash = 0) {
  const m = multiplierFor(state.days);
  return `<button class="nav-link pm-counter${state.subscribed ? ' is-premium' : ''}" type="button" data-command="premium-open" aria-label="${fmt(state.tokens)} tokens this month, ${mult(m)} streak multiplier. Open Premium">
    ${coin(17)}<span class="pm-counter-text"><strong>${fmt(state.tokens)}</strong> tokens</span>
    ${m > 1 ? `<span class="pm-mult" title="${state.days}-day streak">${mult(m)}</span>` : ''}
    ${flash > 0 ? `<span class="pm-flash" aria-hidden="true">+${flash}</span>` : ''}
  </button>`;
}

function streakLadder(days) {
  const current = multiplierFor(days);
  const steps = [...MULTIPLIER_STEPS].reverse();
  return `<ol class="pm-ladder">${steps.map((step, i) => {
    const until = steps[i + 1] ? `${step.days}–${steps[i + 1].days - 1}` : `${step.days}+`;
    return `<li class="${step.multiplier === current ? 'is-on' : days >= step.days ? 'is-done' : ''}"><strong>${mult(step.multiplier)}</strong><span>${until} days</span></li>`;
  }).join('')}</ol>`;
}

function standingBlock(state, date) {
  const s = freeMonthStanding(state.tokens, date);
  const pct = Math.round(FREE_SHARE * 100);
  const fill = Math.min(100, s.line ? (state.tokens / s.line) * 100 : 100);
  const headline = s.qualifies
    ? `You're in the top ${pct}%. Next month is free if you stay there.`
    : `${fmt(s.gap)} tokens to the free-month line`;
  const sub = s.qualifies
    ? `${fmt(s.gap)} tokens above the line · rank ${fmt(s.rank)} of ${fmt(s.players)}`
    : `Line: ${fmt(s.line)} tokens · you're in the top ${s.topPercent}% (rank ${fmt(s.rank)} of ${fmt(s.players)})`;
  return `<section class="pm-card pm-line${s.qualifies ? ' is-in' : ''}">
    <h3>Play well, pay nothing</h3>
    <p class="pm-big">${headline}</p>
    <div class="pm-bar" role="img" aria-label="${Math.round(fill)}% of the way to the line"><span style="width:${fill.toFixed(1)}%"></span><i title="Free-month line"></i></div>
    <p class="pm-muted">${sub}</p>
    <p class="pm-note">Preview: ranked against sample players until the shared board is live. The top ${pct}% by tokens each month get the next month free.</p>
  </section>`;
}

function tokensBlock(state) {
  const m = multiplierFor(state.days);
  const next = nextStep(state.days);
  return `<section class="pm-card">
    <h3>${coin(16)} Tokens this month</h3>
    <p class="pm-big"><strong>${fmt(state.tokens)}</strong> <span class="pm-muted">· ${fmt(state.lifetime)} all time</span></p>
    <ul class="pm-earn">
      <li><span>Correct decision</span><b>+1</b></li>
      <li><span>Best-size bet or raise</span><b>+2</b></li>
      <li><span>Fine size</span><b>+1</b></li>
      <li><span>Perfect 50/50 pair</span><b>+2</b></li>
      <li><span>Mistake</span><b>0</b></li>
    </ul>
    <h4>${state.days}-day streak · ${mult(m)} tokens</h4>
    ${streakLadder(state.days)}
    <p class="pm-muted">${next ? `${next.days - state.days} more day${next.days - state.days === 1 ? '' : 's'} in a row for ${mult(next.multiplier)}.` : 'Top multiplier. Keep the streak going.'} Tokens have no cash value.</p>
  </section>`;
}

function prizesBlock(state) {
  const hand = ['As', 'Ah'].map((c) => card(c, { size: 'md' })).join('');
  return `<section class="pm-card pm-prizes">
    <h3>Win a category, get the merch</h3>
    <p class="pm-muted">Each month's winner of the Daily, Preflop, Postflop and 50/50 boards picks a Leaky Aces piece and plays the next month with gold-rimmed cards.</p>
    <div class="pm-merch">
      ${['Tee', 'Hat', 'Hoodie'].map((item) => `<figure class="pm-merch-item pm-merch-${item.toLowerCase()}"><div class="pm-merch-art">${merchArt(item)}</div><figcaption>${item}</figcaption></figure>`).join('')}
    </div>
    <div class="pm-gold-row">
      <div class="pm-gold-demo gold-rim">${hand}</div>
      <label class="pm-switch"><input type="checkbox" data-command="premium-gold" ${state.goldRim ? 'checked' : ''}><span>Try gold-rimmed cards at the table</span></label>
    </div>
  </section>`;
}

// Simple black-garment silhouettes with the Leaky Aces mark (the favicon) on the chest.
function merchArt(item) {
  const logo = (x, y, s) => `<image href="./favicon.svg" x="${x}" y="${y}" width="${s}" height="${s}"/>`;
  if (item === 'Hat') {
    return `<svg viewBox="0 0 120 90" aria-hidden="true"><path d="M20 62c0-26 18-44 40-44s40 18 40 44Z" fill="#141414" stroke="#2c2c2c"/><path d="M14 62h70c14 0 24 4 26 9H14Z" fill="#0d0d0d" stroke="#2c2c2c"/><circle cx="60" cy="19" r="3" fill="#222"/>${logo(46, 30, 28)}</svg>`;
  }
  if (item === 'Hoodie') {
    return `<svg viewBox="0 0 120 110" aria-hidden="true"><path d="M40 16 24 22 12 40 6 98h14l6-50v58h68V48l6 50h14l-6-58-12-18-16-6Z" fill="#141414" stroke="#2c2c2c" stroke-linejoin="round"/><path d="M40 16c0-9 9-13 20-13s20 4 20 13c-3 9-11 14-20 14s-17-5-20-14Z" fill="#0d0d0d" stroke="#2c2c2c"/><path d="M57 30v14M63 30v14" stroke="#3a3a3a" stroke-width="1.5"/><path d="M42 80h36l-4 14H46Z" fill="#0f0f0f" stroke="#2c2c2c"/>${logo(47, 46, 26)}</svg>`;
  }
  return `<svg viewBox="0 0 120 110" aria-hidden="true"><path d="M38 12 18 22 4 50l16 8 8-14v58h64V44l8 14 16-8-14-28-20-10c-3 7-11 11-22 11s-19-4-22-11Z" fill="#141414" stroke="#2c2c2c" stroke-linejoin="round"/>${logo(46, 34, 28)}</svg>`;
}

function paywallBlock(state) {
  if (state.subscribed) {
    return `<section class="pm-card pm-hero is-member">
      <p class="pm-badge">${coin(14)} Premium · preview</p>
      <h3>You're a member</h3>
      <p class="pm-muted">Best solvers and AI hand analysis are on. This preview took no payment.</p>
      <button class="button button-muted" type="button" data-command="premium-cancel">End preview membership</button>
    </section>`;
  }
  return `<section class="pm-card pm-hero">
    <p class="pm-badge">${coin(14)} Leaky Aces Premium</p>
    <h3>The best solvers and an AI coach that reads your hands</h3>
    <ul class="pm-features">
      <li><b>Best possible solvers.</b> Full ring and deeper stacks, every heads-up flop, and precomputed turns and rivers, so fewer spots fall back to estimates.</li>
      <li><b>AI hand analysis.</b> A Deep dive under each review that explains the solver's line with the hands around yours, plus AI review of imported hand histories.</li>
      <li><b>Play well, pay nothing.</b> Finish the month in the top ${Math.round(FREE_SHARE * 100)}% by tokens and next month is free.</li>
      <li><b>Merch and gold-rimmed cards</b> for each month's category winners.</li>
    </ul>
    <div class="pm-price"><strong>$${PRICE}</strong><span>/ month</span></div>
    <button class="button button-primary pm-cta" type="button" data-command="premium-subscribe">Start Premium (preview)</button>
    <p class="pm-note">Preview only: no payment is taken and nothing is billed.</p>
  </section>`;
}

/** The Premium screen, as a dialog. */
export function premiumDialog(state, date = new Date()) {
  return `<dialog class="explorer-dialog pm-dialog" id="premium-dialog" aria-labelledby="premium-title">
    <header class="explorer-dialog-header">
      <h2 id="premium-title">${coin(18)} Premium <span class="pm-preview-tag">Preview</span></h2>
      <button class="explorer-close" type="button" data-command="premium-close" aria-label="Close">×</button>
    </header>
    <div class="explorer-dialog-content pm-content">
      ${paywallBlock(state)}
      ${standingBlock(state, date)}
      ${tokensBlock(state)}
      ${prizesBlock(state)}
    </div>
  </dialog>`;
}
