import { APP_URL } from './share.js';
import { accountLink } from './account.js';
import { SITE_GUIDES } from './hand-history.js';
import { actionLabel, actionTones, icon, safe } from './ui.js';
import { renderTable } from './table.js';
import { privacyNoteHtml } from './privacy.js';
import { THEMES, THEME_LABELS, currentTheme } from './theme.js';
import { deviceLogins } from './supabase-account.js';

export const SKILL_LEVELS = Object.freeze([
  { id: 'new', label: 'New to Hold’em', hint: 'Learn the rules in 3 short lessons' },
  { id: 'learning', label: 'I know the rules', hint: 'Start making real decisions' },
  { id: 'regular', label: 'I play regularly', hint: 'Bring in your hands and find leaks' },
]);

// A card face in the same style as the trainer's tiles (polish.css .ct).
const face = (rank, suit) => `<span class="ct ct-${suit}" data-suit="${suit}">${rank}<span class="ct-suit">${{ s: '♠', h: '♥', d: '♦', c: '♣' }[suit]}\uFE0E</span></span>`;
const LEVEL_ART = {
  new: '<span class="ct ct-back"></span><span class="ct ct-back"></span>',
  learning: `${face('A', 's')}${face('K', 's')}`,
  regular: `${face('A', 'h')}${face('A', 'd')}`,
};

/** Classic vs Neon, as two big previews. The radios use the Settings picker's handler. */
export function renderLookPicker(theme = currentTheme()) {
  return `<fieldset class="setup-looks">
    <legend>Pick your look</legend>
    <div class="setup-look-choices">
      ${THEMES.map((id) => `<label class="setup-look setup-look-${id}">
        <input type="radio" name="onboarding-theme" value="${id}" data-theme-setting ${theme === id ? 'checked' : ''}>
        <span class="setup-look-preview theme-swatch-${id}" aria-hidden="true"><span class="setup-look-cards">${face('A', 's')}${face('K', 'h')}</span></span>
        <span class="setup-look-text"><strong>${safe(THEME_LABELS[id] ?? id)}</strong></span>
        <span class="setup-look-check" aria-hidden="true"></span>
      </label>`).join('')}
    </div>
  </fieldset>`;
}

const SOURCE_CHOICES = [...SITE_GUIDES.map(({ id, name }) => [id, name]), ['live', 'Casino or home game'], ['none', 'I haven’t played yet']];

// The sample hand on the look preview: a flop at a six-handed table, the cutoff has bet and the
// hero on the button is to act. Drawn by the trainer's own table, so it is exactly what you get.
const PREVIEW_SNAP = Object.freeze({
  id: 'look-preview', players: 6, street: 'flop', board: ['Kc', '8d', '3s'], pot: 6.5, potTotal: 10.5,
  toAct: 'BTN', complete: false, winners: [], showdown: null,
  seats: [
    ['SB', false, 99.5, 0, true], ['BB', false, 97, 0, false, { type: 'check', label: 'Check', amount: 0 }],
    ['UTG', false, 100, 0, true], ['HJ', false, 100, 0, true],
    ['CO', false, 93, 4, false, { type: 'bet', label: 'Bet 4', amount: 4 }], ['BTN', true, 97, 0, false],
  ].map(([position, isHero, stack, committed, folded, lastAction = folded ? { type: 'fold', label: 'Fold', amount: 0 } : null]) => ({
    position, isHero, profile: isHero ? null : 'gto', stack, committed, folded, allIn: false, lastAction,
    cards: isHero ? ['As', 'Kh'] : ['2c', '2d'],
  })),
});
const PREVIEW_ACTIONS = [{ id: 'fold', label: 'Fold' }, { id: 'call', label: 'Call', size: 4 }, { id: 'raise', label: 'Raise' }];

/** The pop-up that shows a look on a real table, opened when a look is picked on the welcome screen. */
export function renderLookPreview(theme) {
  const other = THEMES.find((id) => id !== theme) ?? theme;
  const name = THEME_LABELS[theme] ?? theme;
  return `<dialog class="explorer-dialog look-preview-dialog" id="look-preview" aria-labelledby="look-preview-title">
    <header class="explorer-dialog-header">
      <h2 id="look-preview-title">This is ${safe(name)}</h2>
      <button class="explorer-close" type="button" data-command="look-preview-close" aria-label="Close">×</button>
    </header>
    <div class="explorer-dialog-content look-preview-body">
      <div class="look-preview-stage" inert>
        <div class="look-preview-host">${renderTable(PREVIEW_SNAP, { preview: true, prev: PREVIEW_SNAP, caption: '' })}</div>
        <div class="decision-buttons" aria-hidden="true">${PREVIEW_ACTIONS.map((a) => `<span class="act act-${a.id} tone-${actionTones[a.id] || 'violet'}">${actionLabel(a)}${a.size ? `<small>${a.size} BB</small>` : ''}</span>`).join('')}</div>
      </div>
    </div>
    <footer class="explorer-dialog-footer">
      <button class="button button-muted" type="button" data-command="look-preview-switch" data-look="${other}">See ${safe(THEME_LABELS[other] ?? other)}</button>
      <button class="button button-primary" type="button" data-command="look-preview-close" autofocus>Use ${safe(name)}</button>
    </footer>
  </dialog>`;
}

export function onboardingSources({ sources, source }) {
  return Array.isArray(sources) ? sources : (typeof source === 'string' && source ? [source] : []);
}

export function toggleOnboardingSource(preferences, id, checked) {
  const sources = onboardingSources(preferences);
  if (!checked) return sources.filter((source) => source !== id);
  if (id === 'none') return ['none'];
  return [...new Set([...sources.filter((source) => source !== 'none'), id])];
}

export function renderExportGuide(guide) {
  return `<div class="site-guide-body">
    <ol class="site-steps">${guide.steps.map((step) => `<li>${safe(step)}</li>`).join('')}</ol>
    ${guide.tip ? `<p class="site-tip">${safe(guide.tip)}</p>` : ''}
    <a class="export-help" href="${safe(guide.help)}" target="_blank" rel="noopener noreferrer">${safe(guide.name)} help ${icon('chevron', 13)}</a>
  </div>`;
}

export function renderUploadInput({ importing = false, label = 'Choose hand history files', heroName = '', needsName = false } = {}) {
  return `${needsName ? `<label class="upload-hero-filter">
    <span class="sr-only">PokerNow display name</span>
    <input type="text" data-profile-hero-filter value="${safe(heroName)}" placeholder="PokerNow display name">
  </label>` : ''}
  <label class="upload-dropzone" data-dropzone for="hand-history-input">
    <input class="upload-file-input" id="hand-history-input" type="file" accept=".txt,.log,.csv,text/plain,text/csv" multiple ${importing ? 'disabled' : ''}>
    <span class="upload-drop-icon">${icon('upload', 20)}</span>
    <strong>${importing ? 'Importing…' : safe(label)}</strong>
    <span>.txt, .log, .csv</span>
  </label>
  ${privacyNoteHtml()}`;
}

export function renderPasteHistory({ importing = false, pasteText = '' } = {}) {
  return `<details class="paste-history" ${pasteText ? 'open' : ''}>
    <summary>Paste hand history</summary>
    <form data-hand-history-paste>
      <label><span>Hand history text</span><textarea name="history" rows="5" required spellcheck="false" ${importing ? 'disabled' : ''}>${safe(pasteText)}</textarea></label>
      <button type="submit" class="button button-muted" ${importing ? 'disabled' : ''}>Import pasted hands</button>
    </form>
  </details>`;
}

export function renderAccountPanel({ account, preferencesPending = false, idPrefix = '' } = {}) {
  if (!account) return '';
  const { user, status, provider, authBusy, authNotice } = account;
  if (status === 'loading') return '<p class="account-note" role="status">Loading your profile…</p>';
  // Guest mode is only for builds with no accounts at all. Where accounts exist, a guest always
  // gets sign-up and sign-in, even if loading the account failed this visit (they can retry).
  if (account.provider === 'guest' || (status === 'unavailable' && provider !== 'supabase')) return '<p class="account-note">Guest mode · settings and hands stay on this device</p>';
  if (!user && provider === 'supabase') return renderAccountForms(account, idPrefix);
  if (!user) return `<div class="account-strip"><span>Sign in to sync your settings across devices. Hand histories always stay on this device.</span><a class="button button-muted" href="${accountLink('signin')}" target="_top">Sign in with ChatGPT</a></div>`;
  const supabase = provider === 'supabase';
  return `<div class="account-strip account-signed-in">
    <div>
      ${authNotice ? `<p class="account-note account-notice${authNotice.error ? ' is-error' : ' is-good'}" role="${authNotice.error ? 'alert' : 'status'}">${safe(authNotice.text)}</p>` : ''}
      <span class="account-label">${supabase ? 'Your Leaky Aces account' : 'Your account'}</span>
      <strong>${safe(user.name || 'Your account')}</strong>
      <p class="account-note" role="status">${preferencesPending ? 'Some setup choices still need to be saved.' : `${supabase ? 'Signed in' : 'Signed in with ChatGPT'} · settings and Daily scores are saved to this account · hand histories stay on this device`}</p>
      ${supabase && user.deviceOnly ? '<p class="account-note">Only this browser can open this account. Set a password so you can sign in on another phone or computer, or if this browser’s data is ever cleared.</p>' : ''}
    </div>
    <div class="setup-actions">
      ${preferencesPending ? '<button type="button" class="button button-muted" data-command="retry-account-save">Retry saving</button>' : ''}
      ${supabase ? `<button type="button" class="button button-ghost" data-command="account-password-toggle" aria-expanded="${Boolean(account.passwordOpen)}">${user.username && !user.deviceOnly ? 'Change password' : 'Set a password'}</button>` : ''}
      ${supabase ? `<button type="button" class="button button-ghost" data-command="account-signout" ${authBusy ? 'disabled' : ''}>Sign out</button>` : `<a class="button button-ghost" href="${accountLink('signout')}" target="_top">Sign out</a>`}
    </div>
    ${supabase && account.passwordOpen ? `<form class="account-form account-password-form" data-account-form="password">
      <label for="${idPrefix}new-password">New password</label>
      <input class="sr-only" name="username" type="text" autocomplete="username" value="${safe(user.username || user.email || '')}" tabindex="-1" aria-hidden="true" readonly>
      ${passwordField(`id="${idPrefix}new-password" autocomplete="new-password" minlength="8" required ${authBusy ? 'disabled' : ''}`)}
      <span class="account-hint">${PASSWORD_HINT}</span>
      <button type="submit" class="button button-primary" ${authBusy ? 'disabled' : ''}>Save password</button>
    </form>` : ''}
  </div>`;
}

const PASSWORD_HINT = 'At least 8 characters. Save it somewhere safe, because we can’t reset it for you.';
const passwordField = (attributes) => `<span class="account-password-field"><input name="password" type="password" ${attributes}><button type="button" class="account-show" data-command="account-show-password" aria-pressed="false">Show</button></span>`;

// Sign-in only skips the password for a username this device created; say which, so the form
// never promises "not needed" for an account it can't open.
function signinNote(known) {
  if (!known.length) return 'Enter your username and the password you set.';
  const names = known.map((name) => `<strong>${safe(name)}</strong>`).join(', ');
  return `This device remembers ${names}, so ${known.length === 1 ? 'that one needs' : 'those need'} no password. Any other username needs the password you set.`;
}
const passwordPlaceholder = (known, login) => (known.includes(String(login || '').trim().toLowerCase()) ? 'Not needed on this device' : 'Your password');

function renderAccountForms(account, idPrefix) {
  const { authBusy, authNotice } = account;
  const known = account.deviceLogins ?? deviceLogins();
  const signup = account.authMode !== 'signin';
  const tab = (mode, label) => `<button type="button" role="tab" class="account-tab ${account.authMode === mode || (mode === 'signup' && signup && account.authMode !== 'signin') ? 'active' : ''}" data-command="account-mode" data-auth-mode="${mode}" aria-selected="${mode === 'signup' ? signup : !signup}">${label}</button>`;
  return `<div class="account-strip account-signed-out">
    <div class="account-intro">
      <strong>${signup ? 'Pick a username' : account.returning ? 'Welcome back' : 'Sign in to Leaky Aces'}</strong>
      <span class="account-note">${signup ? 'That’s all you need. Your settings and Daily scores are saved to it. Hand histories stay on this device and don’t move with the account.' : signinNote(known)}</span>
    </div>
    <div class="account-tabs" role="tablist" aria-label="Account">${tab('signup', 'Create account')}${tab('signin', 'Sign in')}</div>
    <form class="account-form" data-account-form="${signup ? 'signup' : 'signin'}">
      <label for="${idPrefix}account-login">${signup ? 'Username' : 'Username or email'}</label>
      <input id="${idPrefix}account-login" name="login" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required
        ${signup ? 'minlength="3" maxlength="20" pattern="[A-Za-z0-9_\\-]{3,20}" title="3–20 letters, numbers, hyphens or underscores"' : ''}
        value="${safe(account.login || '')}" ${authBusy ? 'disabled' : ''}>
      ${signup ? '' : `<label for="${idPrefix}account-password">Password</label>
      ${passwordField(`id="${idPrefix}account-password" autocomplete="current-password" placeholder="${passwordPlaceholder(known, account.login)}" data-device-logins="${safe(known.join(','))}" ${authBusy ? 'disabled' : ''}`)}`}
      ${signup ? `<span class="account-hint">3–20 letters, numbers, hyphens or underscores. It’s also your name on the leaderboards.</span>
      <label for="${idPrefix}account-password">Password (optional)</label>
      ${passwordField(`id="${idPrefix}account-password" autocomplete="new-password" minlength="8" ${authBusy ? 'disabled' : ''}`)}
      <span class="account-hint">You need one to sign in on another device. ${PASSWORD_HINT}</span>` : ''}
      <button type="submit" class="button button-primary" ${authBusy ? 'disabled' : ''}>${authBusy ? 'One moment…' : signup ? 'Create account' : 'Sign in'}</button>
    </form>
    ${account.google ? `<button type="button" class="button button-muted" data-command="account-google" ${authBusy ? 'disabled' : ''}>Continue with Google</button>` : ''}
    ${authNotice ? `<p class="account-note account-notice${authNotice.error ? ' is-error' : ''}" role="${authNotice.error ? 'alert' : 'status'}">${safe(authNotice.text)}</p>` : ''}
  </div>`;
}

export function renderOnboarding({ stage, preferences, account, preferencesPending, hands, activeGuide, heroName, importing, notice, pasteText }) {
  const count = hands.length;
  const level = SKILL_LEVELS.find((item) => item.id === preferences.skillLevel);
  const accountPanel = renderAccountPanel({ account, preferencesPending });
  const practice = '<button type="button" class="button button-ghost" data-command="onboarding-practice">Practice preflop</button>';
  if (stage === 'level') {
    // The look first (it changes the whole screen at once, so the choice is obvious), then
    // experience: a new player can't use a 50/50 pair or a hand-history import yet, so that
    // choice decides where they go, and the quick start sits below it.
    return `<section class="panel setup-panel setup-welcome" aria-labelledby="setup-heading">
      <div class="setup-intro">
        <span class="setup-hero-cards" aria-hidden="true">${face('A', 's')}${face('A', 'h')}</span>
        <h1 id="setup-heading" tabindex="-1">Welcome to Leaky Aces</h1>
      </div>
      ${renderLookPicker()}
      <div class="setup-step">
        <h2>How much Hold’em have you played?</h2>
        <div class="setup-levels">${SKILL_LEVELS.map((item) => `<button type="button" class="setup-level" data-onboarding-level="${item.id}"><span class="setup-level-art" aria-hidden="true">${LEVEL_ART[item.id]}</span><span class="setup-level-text"><strong>${safe(item.label)}</strong><span>${safe(item.hint)}</span></span>${icon('chevron', 16)}</button>`).join('')}</div>
      </div>
      <div class="setup-step setup-jump">
        <h2>Or jump straight in</h2>
        <button type="button" class="setup-quick" data-mode="fifty">${icon('split', 21)}<span><strong>Play 50/50</strong><small>Two poker hands, one small change. Would you play both the same way?</small></span>${icon('chevron', 18)}</button>
      </div>
      ${accountPanel}
      <div class="setup-actions">${practice}${globalThis.document?.querySelector?.('link[rel="sitemap"]') ? '<a class="study-link" href="${APP_URL}promo/">How it works</a><a class="study-link" href="./puzzles/">Poker puzzles &amp; guides</a>' : ''}</div>
    </section>`;
  }

  const sources = onboardingSources(preferences);
  const guides = SITE_GUIDES.filter(({ id }) => sources.includes(id));
  const openGuide = guides.find(({ id }) => id === activeGuide) ?? guides[0];
  const live = sources.includes('live');
  const newPlayer = sources.includes('none');
  const basics = level?.id === 'new' && !preferences.basicsCompleted
    ? '<button type="button" class="button button-muted" data-command="basics-start">Learn the basics</button>' : '';
  const errors = notice?.type !== 'ok' && notice ? `<div class="upload-notice" role="alert">${safe(notice.text)}${notice.issues?.length ? `<ul>${notice.issues.map(({ name, text }) => `<li><strong>${safe(name)}</strong> ${safe(text)}</li>`).join('')}</ul>` : ''}</div>` : '';
  const roomCounts = new Map();
  for (const { site } of hands) roomCounts.set(site, (roomCounts.get(site) ?? 0) + 1);

  // A new player with no hands and no online room picked gets a "ready to play" screen instead
  // of a file chooser they can't use yet; ticking a room brings the import back.
  const fresh = level?.id === 'new' && !count && !guides.length;
  if (fresh) {
    return `<section class="panel setup-panel setup-ready" aria-labelledby="setup-heading">
      <div class="setup-intro">
        <span class="setup-hero-cards" aria-hidden="true">${face('K', 's')}${face('Q', 'h')}</span>
        <h1 id="setup-heading" tabindex="-1">You’re ready to play</h1>
        <p>Make one decision per hand and see why after each one.</p>
      </div>
      <div class="setup-ready-actions">
        <button type="button" class="button button-primary" data-command="onboarding-practice">Practice preflop ${icon('chevron', 14)}</button>
        ${preferences.basicsCompleted ? '' : '<button type="button" class="button button-muted" data-command="basics-start">Learn the basics first</button>'}
      </div>
      ${accountPanel}
      <fieldset class="setup-sources">
        <legend>Played online before?</legend>
        <p class="setup-context">Tick a room to bring in your hands. You can do this later from My game.</p>
        <div class="setup-room-choices">${SOURCE_CHOICES.filter(([id]) => id !== 'none').map(([id, label]) => `<label class="setup-room-choice">
          <input type="checkbox" data-onboarding-source="${id}" ${sources.includes(id) ? 'checked' : ''}>${safe(label)}
        </label>`).join('')}</div>
      </fieldset>
      ${live ? '<p class="setup-context">Casino and home games rarely provide downloadable hand histories. If you have a hand-by-hand export, you can add it here.</p>' : ''}
      <div class="setup-actions"><button type="button" class="button button-ghost" data-command="onboarding-back">Back</button></div>
    </section>`;
  }

  return `<section class="panel setup-panel" aria-labelledby="setup-heading">
    <div class="setup-intro">
      <h1 id="setup-heading" tabindex="-1">Find your hand histories</h1>
      <p>No account needed. Review one hand as soon as it’s in, and see patterns after 300.</p>
    </div>
    ${!newPlayer || count ? `<div class="setup-upload">
      ${count ? `<div class="setup-import-count" id="setup-import-count" tabindex="-1" role="status">
        <strong>${count.toLocaleString()} ${count === 1 ? 'hand' : 'hands'} imported</strong>
        <ul aria-label="Hands by poker room">${[...roomCounts].map(([site, total]) => `<li>${safe(site)} · ${total.toLocaleString()}</li>`).join('')}</ul>
      </div>` : ''}
      ${renderUploadInput({ importing, heroName, label: count ? 'Add more hand history files' : 'Choose hand history files', needsName: sources.includes('pokernow') || notice?.issues?.some(({ text }) => text.includes('display name')) })}
      ${renderPasteHistory({ importing, pasteText })}
      ${count ? '' : '<button type="button" class="button button-ghost setup-sample" data-command="load-sample-hands">Try a sample hand</button>'}
      ${errors}
      ${count ? `<button type="button" class="button button-primary setup-finish" data-command="onboarding-finish">View my profile ${icon('chevron', 14)}</button>` : ''}
    </div>` : ''}
    <fieldset class="setup-sources">
      <legend>Where have you played?</legend>
      <div class="setup-room-choices">${SOURCE_CHOICES.map(([id, label]) => `<label class="setup-room-choice">
        <input type="checkbox" data-onboarding-source="${id}" ${sources.includes(id) ? 'checked' : ''}>${safe(label)}
      </label>`).join('')}</div>
    </fieldset>
    ${guides.length ? `<div class="setup-guides">${guides.map((guide) => `<details class="setup-guide" name="setup-guides" data-setup-guide="${guide.id}" ${guide === openGuide ? 'open' : ''}>
      <summary>${safe(guide.name)} export steps</summary>
      ${renderExportGuide(guide)}
    </details>`).join('')}</div>` : ''}
    ${live ? '<p class="setup-context">Casino and home games rarely provide downloadable hand histories. If you have a hand-by-hand export, you can add it here.</p>' : ''}
    ${newPlayer ? '<p class="setup-context">Your first practice decisions will give you a starting point.</p>' : ''}
    <div class="setup-actions">
      ${count ? '' : practice}
      ${(live && !guides.length) || newPlayer || count ? basics : ''}
      <button type="button" class="button button-ghost" data-command="onboarding-back">Back</button>
    </div>
    ${accountPanel}
  </section>`;
}
