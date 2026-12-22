/**
 * @module coach-ui
 * The Coach, over My game: the lesson's hand dealt on a felt, with one panel beside it (desktop)
 * or under it (phone). The quick question and the walk-through share that panel: one message at a
 * time, answers as big buttons, the rarely used controls in one labelled menu, and typing a tap away.
 *
 * Pure HTML from the Coach profile (`coach-profile.js`) and the current lesson
 * (`coach-lessons.js`). Cards the lesson attaches to a message (the strategy mix, a range,
 * two hands compared, a slice of the decision map) are drawn in the panel. Controls use
 * `data-coach-*` attributes that `app.js` routes.
 */
import { GRAPH_NODES, GRAPH_STREETS } from './knowledge-graph.js';
import { positionsFor, preflopCommitted, rangeMatrix } from './game.js';
import { card as tableCard } from './table.js';
import { cardTiles } from './card-tiles.js';
import { LESSON_STAGES, lessonStage } from './coach-lessons.js';
import { actionTones, icon, safe } from './ui.js';
import { historyControl, studyLine } from './hand-line.js';
import { quickAction, quickVerdict } from './verdict.js';
import { actionTone, leadingAction } from './strategy.js';
import { PLAN_GOALS } from './leak-plan.js';

const plain = (text = '') => String(text).replace(/\s+/g, ' ').trim();
const typing = (i) => `<div class="coach-msg is-coach is-typing" data-msg="${i}" aria-label="The Coach is thinking"><span></span><span></span><span></span></div>`;
const SUIT = { s: '♠', h: '♥', d: '♦', c: '♣' };
const cardText = (c) => `${c[0] === 'T' ? '10' : c[0]}${SUIT[c[1]] ?? ''}`;
const tiles = (text) => cardTiles(safe(text));
const date = (ts) => (ts ? new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
const toneOf = (id) => actionTones[id] ?? (id.startsWith('bet') ? 'sky' : 'slate');

function handCard(card) {
  const hand = (card.heroCards ?? []).map(cardText).join(' ');
  const board = (card.board ?? []).map(cardText).join(' ');
  const price = card.toCall > 0 ? `${card.toCall} BB to call into ${card.pot} BB` : `Pot ${card.pot} BB`;
  return `<div class="coach-card coach-hand">
    <div class="coach-hand-row"><span class="coach-label">${safe(card.hero)}</span><span class="coach-cards">${tiles(hand)}</span></div>
    ${board ? `<div class="coach-hand-row"><span class="coach-label">Board</span><span class="coach-cards">${tiles(board)}</span></div>` : ''}
    <div class="coach-hand-meta">${card.line ? `${safe(card.line[0].toUpperCase() + card.line.slice(1))} · ` : ''}${safe(price)}</div>
  </div>`;
}

function sourceLine(card) {
  const bars = card.bars ? ` · confidence ${'●'.repeat(card.bars)}${'○'.repeat(Math.max(0, 3 - card.bars))}` : '';
  return `<div class="coach-source">${safe(card.exact ? `Solver: ${card.source}` : card.source)}${bars}</div>`;
}

// Two plays at the same EV need a sentence, or "Raise 55% EV 0.00, Fold 45% EV 0.00" reads as
// "raising earns nothing, so why raise?".
function mixTie(shown) {
  const evs = shown.map((a) => a.ev).filter(Number.isFinite);
  if (shown.length < 2 || evs.length < 2 || Math.max(...evs) - Math.min(...evs) >= 0.05) return '';
  return `<p class="coach-mix-note">These plays are worth about the same (within 0.05 BB), so either is fine. An EV of 0.00 means about break-even against folding, which is always worth exactly 0.</p>`;
}

function mixCard(card) {
  const shown = card.mix.filter((a) => a.frequency >= 1);
  return `<div class="coach-card coach-mix" role="img" aria-label="${safe(shown.map((a) => `${a.label} ${a.frequency}%`).join(', '))}">
    <div class="coach-mix-bar">${shown.map((a) => `<span class="tone-${toneOf(a.id)}" style="flex:${a.frequency}"></span>`).join('')}</div>
    <ul class="coach-mix-legend">${shown.map((a) => `<li><i class="tone-${toneOf(a.id)}"></i>${safe(a.label)} <b>${a.frequency}%</b>${Number.isFinite(a.ev) ? ` <small>EV ${a.ev > 0 ? '+' : a.ev < 0 ? '−' : ''}${Math.abs(a.ev).toFixed(2)}</small>` : ''}</li>`).join('')}</ul>
    ${mixTie(shown)}
    ${sourceLine(card)}
  </div>`;
}

function rangeCard(card) {
  const spot = card.spot;
  const weights = spot.opponentRangeWeights && Object.keys(spot.opponentRangeWeights).length ? spot.opponentRangeWeights : null;
  const rows = rangeMatrix(weights ?? spot.opponentRange ?? 'balanced', spot.opponentPosition, {}, spot.players ?? 6);
  const cells = rows.flat().map(({ hand, weight }) => {
    const w = weights ? (weights[hand] ?? 0) : weight;
    return `<span class="${hand === card.mark ? 'is-mark' : ''}" style="--w:${Math.round(w * 100) / 100}" title="${safe(hand)}">${safe(hand)}</span>`;
  }).join('');
  return `<details class="coach-card coach-range"><summary class="coach-range-title">Show ${safe(card.title)} <small>your hand outlined</small></summary><div class="coach-grid13">${cells}</div></details>`;
}

function compareCard(card) {
  return `<div class="coach-card coach-compare">${card.rows.map((row) => `<div class="coach-compare-row">
    <span class="coach-cards">${tiles(row.hand)}</span>
    <span class="coach-compare-bar"><span style="width:${row.rate}%"></span></span>
    <b>${row.rate}%</b>
  </div>`).join('')}<div class="coach-source">How often the strategy ${safe(card.verb)}</div></div>`;
}

function mapCard(card) {
  const node = (n, focus = false) => `<button type="button" class="coach-map-node is-${safe(n.status)}${focus ? ' is-focus' : ''}" data-coach-topic="${safe(n.id)}">${safe(n.title)}</button>`;
  const col = (list) => (list.length ? `<div class="coach-map-col">${list.map((n) => node(n)).join('')}</div>` : '');
  return `<div class="coach-card coach-map">
    ${col(card.before)}${card.before.length ? '<span class="coach-map-arrow" aria-hidden="true">→</span>' : ''}
    <div class="coach-map-col">${node(card.focus, true)}</div>
    ${card.after.length ? '<span class="coach-map-arrow" aria-hidden="true">→</span>' : ''}${col(card.after)}
    <button type="button" class="coach-link" data-coach-command="full-map">Open the full map</button>
  </div>`;
}

function summaryCard(card) {
  const { right = 0, total = 0 } = card.reads ?? {};
  const dots = total ? `<span class="coach-reads" aria-label="${right} of ${total} reads matched the strategy">${'<i class="is-hit"></i>'.repeat(right)}${'<i></i>'.repeat(total - right)}</span>` : '';
  const line = !total ? 'Answers shown, no reads this time' : right === total ? 'Every read matched the strategy' : right ? `${right} of ${total} reads matched the strategy` : 'Tough one. Worth another pass soon';
  return `<div class="coach-card coach-summary"><div class="coach-summary-head"><b>${safe(card.title)}</b>${dots}</div><div class="coach-summary-line">${safe(line)}</div></div>`;
}

const CARDS = { hand: handCard, mix: mixCard, range: rangeCard, compare: compareCard, map: mapCard, summary: summaryCard };

function message(m, i) {
  if (m.from === 'you') return `<div class="coach-msg is-you" data-msg="${i}"><p>${safe(m.text)}</p>${m.meant ? `<small class="coach-meant">Read as: ${tiles(m.meant)}</small>` : ''}</div>`;
  return `<div class="coach-msg is-coach" data-msg="${i}"><p>${tiles(m.text)}</p>${m.card && CARDS[m.card.type] ? CARDS[m.card.type](m.card) : ''}</div>`;
}

// ---------------------------------------------------------------------------------------------
// One message at a time. The Coach's reply to each answer is split into short pages, shown one
// after another, so nothing ever needs scrolling. The hand itself is on the table, so a hand card
// in a message is left off the page.
// ---------------------------------------------------------------------------------------------
const PAGE_TEXT = 260;
const textLength = (page) => page.reduce((n, x) => n + plain(x.m.text).length, 0);
const cardOf = (m) => (m.card && m.card.type !== 'hand' && CARDS[m.card.type] ? m.card : null);

/** The player's last words and the Coach's reply to them, in pages of at most one card. */
export function coachPages(messages = []) {
  let start = 0;
  for (let i = messages.length - 1; i >= 0; i -= 1) if (messages[i].from === 'you') { start = i + 1; break; }
  // Grouped from the end, so the question the player answers next shares its page with what
  // leads up to it, and leftovers come first.
  const pages = [];
  for (let i = messages.length - 1; i >= start; i -= 1) {
    const m = messages[i];
    const page = pages[0];
    const carded = page && page.some((x) => cardOf(x.m));
    const joins = page && !(cardOf(m) && carded)
      && textLength(page) + plain(m.text).length <= (cardOf(m) || carded ? PAGE_TEXT * 0.75 : PAGE_TEXT);
    if (joins) page.unshift({ m, i });
    else pages.unshift([{ m, i }]);
  }
  return { you: start > 0 ? messages[start - 1] : null, pages };
}

function pageMessage({ m, i }) {
  const card = cardOf(m);
  return `<div class="coach-msg is-coach" data-msg="${i}"><p>${tiles(m.text)}</p>${card ? CARDS[card.type](card) : ''}</div>`;
}

function progress(lesson) {
  const done = lessonStage(lesson);
  return `<ol class="coach-progress" aria-label="Lesson progress: ${done} of ${LESSON_STAGES.length} parts done">${LESSON_STAGES.map((label, i) => `<li class="${i < done ? 'is-done' : i === done ? 'is-now' : ''}" title="${safe(label)}"></li>`).join('')}</ol>`;
}

/** What the text box suggests for the question on screen. */
function placeholder(choices) {
  const ids = choices.map((c) => c.id);
  if (ids.includes('low')) return 'Type a percentage, or "hint"';
  if (ids.some((id) => id.startsWith('act:'))) return 'Type your play: fold, call, raise…';
  if (ids.includes('more')) return 'Type more, less or same';
  if (ids.includes('me')) return 'Type me or them';
  if (ids.some((id) => id.startsWith('thought:'))) return 'Or say it in a few words';
  return 'Type a reply, or ask for a topic';
}

function streakLine(streak) {
  if (!streak?.total) return '';
  const parts = [
    streak.days > 1 ? `${streak.days}-day streak` : streak.today ? 'Studied today' : '',
    `${streak.week} ${streak.week === 1 ? 'lesson' : 'lessons'} this week`,
  ].filter(Boolean);
  return `<p class="coach-streak">${icon('flame', 14)}${safe(parts.join(' · '))}</p>`;
}

function topics(profile, open) {
  const status = new Map(profile.nodes.map((n) => [n.id, n]));
  const leak = new Set(profile.leaks.map((l) => l.nodeId));
  return `<details class="coach-topics"${open ? ' open' : ''}>
    <summary>All topics</summary>
    ${GRAPH_STREETS.map((street) => `<div class="coach-topic-group"><h4>${safe(street.label)}</h4>${GRAPH_NODES.filter((n) => n.street === street.id).map((n) => {
      const s = status.get(n.id);
      const tag = leak.has(n.id) ? '<i class="coach-dot is-leak" title="Leak"></i>' : s?.lastTaught ? '<i class="coach-dot is-taught" title="Studied"></i>' : '';
      return `<button type="button" class="coach-topic" data-coach-topic="${safe(n.id)}">${tag}${safe(n.title)}</button>`;
    }).join('')}</div>`).join('')}
  </details>`;
}

function rateText(r) {
  return `${r.accuracy}% of ${r.n}`;
}

/** The Coach's voice picker: the scripted words, or Chrome's on-device model when it is there. */
function voicePicker(voice) {
  if (!voice || voice.status === 'unavailable') return '';
  const ai = voice.id === 'chrome';
  const note = voice.status === 'downloading' ? `Downloading the on-device model${voice.progress != null ? ` (${voice.progress}%)` : ''}…`
    : voice.status === 'downloadable' && !ai ? 'Chrome downloads its model (a few GB) the first time.'
      : ai ? 'Typed replies the Coach can\'t match go to the model on this device. It can answer and pick replies, never grade or add numbers.'
        : 'The Coach answers from its script.';
  return `<h3>Coach voice</h3>
    <div class="coach-voice" role="radiogroup" aria-label="Coach voice">
      <button type="button" role="radio" aria-checked="${!ai}" class="coach-voice-option${ai ? '' : ' is-on'}" data-coach-voice="scripted">Scripted</button>
      <button type="button" role="radio" aria-checked="${ai}" class="coach-voice-option${ai ? ' is-on' : ''}" data-coach-voice="chrome">${icon('spark', 14)} On-device AI</button>
    </div>
    <p class="coach-voice-note">${safe(note)}</p>`;
}

function gamePanel(profile, { topicsOpen = false, streak = null, voice = null, scope = null, focus = null } = {}) {
  const scoped = Boolean(scope?.length);
  const s = profile.sample;
  const counts = [
    s.imported ? `${s.imported} imported ${s.imported === 1 ? 'hand' : 'hands'}` : '',
    s.simulated ? `${s.simulated} trainer ${s.simulated === 1 ? 'hand' : 'hands'}` : '',
    s.drills ? `${s.drills} graded ${s.drills === 1 ? 'decision' : 'decisions'}` : '',
  ].filter(Boolean);
  // Working on the player's leaks: those leaks in plain words, each with its spots, and nothing else.
  const leaks = scoped ? [] : profile.leaks.slice(0, 3);
  const title = (id) => GRAPH_NODES.find((n) => n.id === id)?.title ?? id;
  const focusList = scoped && focus?.length ? `<h3>Your leaks</h3><ul class="coach-list coach-focus">${focus.map((f) => `<li>
    <b>${safe(f.headline)}</b>
    <span class="coach-focus-spots">${f.nodeIds.map((id) => `<button type="button" class="coach-topic" data-coach-topic="${safe(id)}">${safe(title(id))}</button>`).join('')}</span>
  </li>`).join('')}</ul>` : '';
  return `<aside class="coach-game" id="coach-game" aria-label="Your game">
    <div class="coach-game-head"><h2>Your game</h2><button type="button" class="coach-icon-button" data-coach-command="game" aria-label="Close your game" title="Close">${icon('close', 16)}</button></div>
    ${streakLine(streak)}
    <p class="coach-sample">${counts.length ? safe(counts.join(' · ')) : 'Nothing played yet. Play a few hands or import your history in Profile, and I will start from your own spots.'}</p>
    ${focusList}
    ${leaks.length ? `<h3>Working on</h3><ul class="coach-list coach-leaks">${leaks.map((l) => `<li><button type="button" class="coach-row" data-coach-topic="${safe(l.nodeId)}"><b>${safe(l.title)}</b><span>${safe(l.reasons[0].text)}</span></button></li>`).join('')}</ul>` : ''}
    ${profile.strengths.length ? `<h3>Doing well</h3><ul class="coach-list">${profile.strengths.slice(0, 3).map((st) => `<li class="coach-strength"><b>${safe(st.title)}</b>${st.text ? `<span>${safe(st.text)}</span>` : ''}</li>`).join('')}</ul>` : ''}
    ${!scoped && profile.taught.length ? `<h3>Lesson plan</h3><ul class="coach-list coach-plan">${profile.taught.slice(0, 5).map((t) => `<li><button type="button" class="coach-row" data-coach-topic="${safe(t.nodeId)}"><b>${safe(t.title)}</b><span>${safe(date(t.ts))} · ${safe(t.after.n ? `in the strategy since: ${rateText(t.after)}${t.before.n ? ` (before: ${rateText(t.before)})` : ''}` : 'not played since')}</span></button></li>`).join('')}</ul>` : ''}
    ${!scoped && !leaks.length && !profile.taught.length ? `<h3>Start here</h3><ul class="coach-list coach-plan">${GRAPH_NODES.filter((n) => n.street === 'preflop').slice(0, 3).map((n) => `<li><button type="button" class="coach-row" data-coach-topic="${safe(n.id)}"><b>${safe(n.title)}</b><span>A good first lesson</span></button></li>`).join('')}</ul>` : ''}
    ${scoped ? '' : topics(profile, topicsOpen)}
    ${voicePicker(voice)}
    ${scoped ? '' : `<button type="button" class="coach-link" data-coach-command="full-map">${icon('graph', 15)} Open the full decision map</button>`}
    <p class="coach-privacy">Your hands stay on this device. The Coach's numbers come from Leaky Aces' solver and strategy engine.</p>
  </aside>`;
}

/** The Coach: a purple poker chip with gold inserts, a dealer's visor and a knowing smirk. */
export function coachAvatar(size = 48, { mood = '' } = {}) {
  return `<span class="coach-avatar${mood ? ` is-${mood}` : ''}" style="--size:${size}px" aria-hidden="true"><svg viewBox="0 0 64 64" width="${size}" height="${size}">
    <defs>
      <linearGradient id="coach-chip" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a77bff"/><stop offset=".55" stop-color="#7140e0"/><stop offset="1" stop-color="#4a23a6"/></linearGradient>
      <radialGradient id="coach-face" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#fbf8ff"/><stop offset="1" stop-color="#e4dafb"/></radialGradient>
    </defs>
    <circle cx="33.5" cy="36" r="27" fill="#2c1460"/>
    <circle cx="32" cy="34" r="27" fill="url(#coach-chip)"/>
    <circle cx="32" cy="34" r="23.2" fill="none" stroke="#f3cf6b" stroke-width="5.6" stroke-dasharray="6.6 8.97" transform="rotate(-8 32 34)"/>
    <circle cx="32" cy="34" r="27" fill="none" stroke="#ffffff" stroke-opacity=".22" stroke-width="1"/>
    <circle cx="32" cy="34" r="17.6" fill="url(#coach-face)"/>
    <circle cx="32" cy="34" r="15.6" fill="none" stroke="#b79cff" stroke-width="1.2" stroke-dasharray="2.2 2.2"/>
    <path d="M22.4 29.6q3.4-2.6 6.6-.6" fill="none" stroke="#24123f" stroke-width="2" stroke-linecap="round"/>
    <path d="M35.6 30.2q3.2-1 6 .8" fill="none" stroke="#24123f" stroke-width="2" stroke-linecap="round"/>
    <g class="coach-eyes">
      <path d="M23 35.2q2.8-2.4 5.6 0q-2.8 2.6-5.6 0Z" fill="#24123f"/>
      <path d="M36 35.2q2.8-2.4 5.6 0q-2.8 2.6-5.6 0Z" fill="#24123f"/>
      <circle cx="26.6" cy="34.6" r=".8" fill="#fff"/><circle cx="39.6" cy="34.6" r=".8" fill="#fff"/>
    </g>
    <path class="coach-mouth" d="M26.5 42.2q5.5 2.6 11-1.6" fill="none" stroke="#24123f" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M6.5 22.5q24-19 50.5-1.2l-2.6 4.6q-22-13.4-45 .8Z" fill="#1d7a52" transform="rotate(-9 32 20)"/>
    <path d="M9 26.3q22-14 45-.6" fill="none" stroke="#0c3f2a" stroke-width="2.2" transform="rotate(-9 32 20)"/>
    <path d="M8 22.6q23-17 48.4-1.4" fill="none" stroke="#f3cf6b" stroke-width="1.1" transform="rotate(-9 32 20)"/>
    <path class="coach-glint" d="M52 8l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2Z" fill="#f3cf6b"/>
  </svg></span>`;
}

const SEAT = (i, n) => {
  const angle = Math.PI / 2 + (i * 2 * Math.PI) / n;
  return { x: 50 + 43 * Math.cos(angle), y: 50 + 41 * Math.sin(angle) };
};

const round2 = (n) => Math.round(n * 100) / 100;
/**
 * What each seat has done so far, the way the trainer's own table shows it: who opened or bet,
 * who folded, and who is still to act. Same rules as `spotView` in app.js.
 */
export function seatActions(spot, hero, villain, order) {
  const preflop = (spot.street ?? 'preflop') === 'preflop';
  const firstIn = preflop && spot.spotType === 'rfi';
  const facing = !firstIn && (spot.toCall ?? 0) > 0;
  const heroIdx = order.indexOf(hero);
  const oppIdx = order.indexOf(villain);
  const active = new Set(spot.activePositions?.length ? spot.activePositions : [hero, villain]);
  let heroIn = 0;
  try { heroIn = spot.heroCommitted ?? (preflop ? preflopCommitted({ ...spot, heroPosition: hero }) : 0); } catch { heroIn = 0; }

  const postOrder = ['SB', 'BB', ...order.filter((p) => p !== 'SB' && p !== 'BB')];
  const checked = !preflop && !facing && postOrder.indexOf(villain) >= 0 && postOrder.indexOf(villain) < postOrder.indexOf(hero);
  // The hero already put in a raise when the villain re-raises from behind, or when it is a 4-bet spot.
  const heroRaised = preflop && facing && (spot.decisionKind === 'vsThreeBet' || spot.spotType === 'four-bet' || (oppIdx > heroIdx && hero !== 'BB' && hero !== 'SB'));
  // Without a recorded amount, the hero's open comes from the pot: both raises plus the dead blinds.
  if (heroRaised && spot.heroCommitted == null && Number.isFinite(spot.pot)) {
    const dead = ['SB', 'BB'].filter((p) => p !== hero && p !== villain).reduce((n, p) => n + (p === 'BB' ? 1 : 0.5), 0);
    heroIn = Math.max(0, (spot.pot - spot.toCall - dead) / 2);
  }
  const villainIn = round2(heroIn + (spot.toCall ?? 0));
  const map = new Map();
  order.forEach((pos, idx) => {
    if (pos === hero) {
      if (heroRaised) map.set(pos, { label: heroIn > 0 ? `Opened ${round2(heroIn)}` : 'Opened', state: 'acted' });
      return;
    }
    if (pos === villain && facing) {
      const verb = !preflop ? 'Bets' : heroRaised ? '3-bets to' : 'Opens to';
      map.set(pos, { label: `${verb} ${villainIn}`, state: 'acted' });
      return;
    }
    if (pos === villain && checked) { map.set(pos, { label: 'Checks', state: 'acted' }); return; }
    if (pos === villain && !preflop) { map.set(pos, { label: 'In the hand', state: 'live' }); return; }
    const yetToAct = preflop && !heroRaised && idx > heroIdx && (firstIn || (oppIdx >= 0 && oppIdx < heroIdx));
    if (pos === villain || yetToAct || (preflop && active.has(pos) && pos !== villain && !heroRaised && idx > heroIdx)) {
      map.set(pos, { label: 'To act', state: 'waiting' });
      return;
    }
    // A recorded hand only knows the two players in the decision, so the other seats stay unlabelled.
    if (!spot.importedDecision) map.set(pos, { label: 'Folded', state: 'out' });
  });
  return map;
}

/** The newest hand the lesson is talking about, dealt on a felt beside the panel. */
function tableScene(lesson, upto = Infinity) {
  const hand = [...(lesson?.messages ?? [])].slice(0, upto + 1).reverse().find((m) => m.card?.type === 'hand')?.card;
  const spot = lesson?.spot ?? {};
  const heroCards = hand?.heroCards ?? spot.heroCards ?? [];
  const board = hand?.board ?? spot.board ?? [];
  const hero = hand?.hero ?? spot.heroPosition;
  const villain = hand?.opponent ?? spot.opponentPosition;
  const order = positionsFor(spot.players ?? 6);
  const from = Math.max(0, order.indexOf(hero));
  const seats = [...order.slice(from), ...order.slice(0, from)];
  const pot = hand?.pot ?? lesson?.facts?.pot;
  const price = hand?.toCall ?? (lesson?.facts?.facing ? lesson.facts.toCall : 0);
  const actions = seatActions({ ...spot, board, street: board.length ? spot.street ?? 'flop' : 'preflop', toCall: price || spot.toCall }, hero, villain, order);
  return `<div class="coach-table">
    <div class="rail"><div class="felt"><div class="felt-ring"></div></div></div>
    ${seats.map((pos, i) => {
      const { x, y } = SEAT(i, seats.length);
      const act = actions.get(pos);
      const role = pos === hero ? 'is-hero' : pos === villain ? 'is-villain' : '';
      return `<div class="coach-seat ${role}${act ? ` is-${act.state}` : ''}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%">
        ${pos === hero ? `<span class="coach-seat-cards">${heroCards.map((c) => tableCard(c, { size: 'md' })).join('')}</span>` : pos === villain ? `<span class="coach-seat-cards">${tableCard(null, { size: 'sm', hidden: true })}${tableCard(null, { size: 'sm', hidden: true })}</span>` : ''}
        <span class="coach-seat-plate">${safe(pos)}${pos === hero ? ' <small>You</small>' : ''}</span>
        ${act ? `<span class="coach-seat-act">${safe(act.label)}</span>` : ''}
      </div>`;
    }).join('')}
    <div class="coach-table-center">
      ${Number.isFinite(pot) ? `<span class="coach-pot">Pot <b>${safe(String(pot))} BB</b></span>` : ''}
      ${price > 0 ? `<span class="coach-price">${safe(String(price))} BB to call</span>` : ''}
      <span class="coach-board">${Array.from({ length: 5 }, (_, i) => tableCard(board[i], { size: 'board' })).join('')}</span>
    </div>
  </div>`;
}


/** The hand a lesson is on, as of message `upto`: the newest hand card, or the lesson's own spot. */
export function lessonHand(lesson, upto = Infinity) {
  return [...(lesson?.messages ?? [])].slice(0, upto + 1).reverse().find((m) => m.card?.type === 'hand')?.card ?? null;
}
/**
 * The felt: the trainer's own table when the app passes `tableFor(hand)` (so seats, folds, bets and
 * the button look exactly like Preflop and Full hand), or the Coach's simple table otherwise.
 */
function felt(lesson, upto, tableFor) {
  if (tableFor) {
    const html = tableFor(lessonHand(lesson, upto));
    if (html) return `<div class="coach-real-table">${html}</div>`;
  }
  return tableScene(lesson, upto);
}

const QUIET = new Set(['tell', 'walk', 'hint', 'why', 'show', 'map', 'topics']);
const MORE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/></svg>';

/** Everything the player rarely needs sits in one labelled menu, so the header stays quiet. */
function lessonMenu({ lesson, transcript, canUndo, leaks }) {
  const item = (command, glyph, label, extra = '') => `<button type="button" role="menuitem" data-coach-command="${command}">${icon(glyph, 16)}<span>${safe(label)}</span>${extra}</button>`;
  return `<details class="coach-menu">
    <summary aria-label="More options" title="More options">${MORE}${leaks ? '<i class="coach-menu-dot" aria-hidden="true"></i>' : ''}</summary>
    <div class="coach-menu-list" role="menu">
      ${item('game', 'user', 'Your game', leaks ? `<span class="coach-badge" aria-label="${leaks} ${leaks === 1 ? 'leak' : 'leaks'}">${leaks}</span>` : '')}
      ${lesson ? item('next', 'shuffle', 'Different lesson') : ''}
      ${lesson ? item('transcript', 'history', transcript ? 'One message at a time' : 'Whole conversation') : ''}
      ${canUndo ? item('undo', 'undo', 'Undo my last answer') : ''}
    </div>
  </details>`;
}

/**
 * The Coach tab: the same table-and-panel layout as the quick question, with the lesson in the panel.
 * One message at a time, answers as big buttons, and typing one tap away.
 */
export function renderCoach({ profile, lesson, drill, topicsOpen = false, streak = null, canUndo = false, gameOpen = false, thinking = false, mood = '', voice = null, page = 0, transcript = false, scope = null, focus = null, typing: typingOpen = false, planBack = false, tableFor = null }) {
  const msgs = lesson?.messages ?? [];
  const { you, pages } = coachPages(msgs);
  const at = Math.max(0, Math.min(page, pages.length - 1));
  const more = !transcript && !thinking && at < pages.length - 1;
  const choices = more ? [] : (lesson?.choices ?? []).filter((c) =>
    !scope?.length || lesson?.step !== 'done' || !['topics', 'map'].includes(c.id));
  const shown = pages[at] ?? [];
  const upto = transcript || !shown.length ? Infinity : shown.at(-1).i;
  // Over My game the leaks are already on screen, so the badge stays off.
  const leaks = scope?.length ? 0 : profile.leaks.length;
  const done = lesson?.step === 'done';
  const stage = lessonStage(lesson);
  const status = thinking ? 'Thinking…' : !lesson ? 'Your poker coach'
    : done ? 'Lesson done' : `${LESSON_STAGES[stage]} · step ${stage + 1} of ${LESSON_STAGES.length}`;
  // When the lesson is done, "Next lesson" is the one big button and the rest step back.
  const lead = done ? choices.find((c) => c.id === 'next') : null;
  const main = choices.filter((c) => !QUIET.has(c.id) && c !== lead);
  const quiet = choices.filter((c) => QUIET.has(c.id));
  const short = main.length > 1 && main.length <= 3 && main.every((c) => plain(c.text).length <= 14);
  const keyOf = new Map([lead, ...main, ...quiet].filter(Boolean).map((c, i) => [c.id, i + 1]));
  const reply = (c, cls) => `<button type="button" class="${cls}" data-coach-choice="${safe(c.id)}">${keyOf.get(c.id) <= 9 ? `<kbd aria-hidden="true">${keyOf.get(c.id)}</kbd>` : ''}<span>${tiles(c.text)}</span></button>`;
  const typingShown = typingOpen || !choices.length;
  const back = at > 0 && !thinking && !transcript
    ? `<button type="button" class="coach-page-back" data-coach-command="page-prev" aria-label="Previous message">${icon('chevron', 14)}<span>Back</span></button>` : '';
  const thread = transcript
    ? `<div class="coach-thread" aria-live="polite" aria-busy="${thinking}">${msgs.map(message).join('')}${thinking ? typing(msgs.length) : ''}</div>`
    : `<div class="coach-thread is-single" aria-live="polite" aria-busy="${thinking}">
        ${you ? `<p class="coach-echo"><span>You said</span> ${safe(you.text)}${you.meant ? ` <small class="coach-meant">read as ${tiles(you.meant)}</small>` : ''}</p>` : ''}
        ${thinking ? typing(msgs.length) : `<div class="coach-page" data-page="${at}">${shown.map(pageMessage).join('')}</div>`}
      </div>`;
  const dock = more
    ? `<div class="coach-dock coach-pager">${back}<button type="button" class="coach-next" data-coach-command="page-next">Next<kbd aria-hidden="true">↵</kbd></button></div>`
    : `<div class="coach-dock${thinking ? ' is-busy' : ''}">
        ${lead ? reply(lead, 'coach-next coach-reply') : ''}
        ${done && drill && !thinking ? `<button type="button" class="coach-reply" data-leak-drill="${safe(drill)}"><span>Practice 50/50 · 3 pairs</span></button>` : ''}
        ${main.length ? `<div class="coach-replies${short ? ' is-short' : ''}" role="group" aria-label="Replies">${main.map((c) => reply(c, 'coach-reply')).join('')}</div>` : ''}
        ${typingShown ? `<form class="coach-input" data-coach-form autocomplete="off">
          <input type="text" name="coach-text" maxlength="200" enterkeyhint="send" placeholder="${safe(placeholder(choices))}" aria-label="Message the Coach">
          <button type="submit" class="coach-send" data-coach-send aria-label="Send">${icon('send', 18)}</button>
        </form>` : ''}
        ${back || quiet.length || !typingShown ? `<div class="coach-quiet">
          ${back}
          ${quiet.map((c) => reply(c, 'coach-reply is-quiet')).join('')}
          ${typingShown ? '' : '<button type="button" class="coach-type" data-coach-command="type">Type a reply</button>'}
        </div>` : ''}
      </div>`;
  return `<div class="coach-scene quick-coach is-lesson${gameOpen ? ' is-game-open' : ''}">
    ${lesson?.step === 'open'
    ? `<button type="button" class="coach-scene-title quick-return" data-coach-command="quick">${icon('chevron', 14)} Back to the quick question</button>`
    : planBack ? `<button type="button" class="coach-scene-title quick-return" data-coach-command="plan">${icon('chevron', 14)} Your plan</button>` : `<h1 class="coach-scene-title">${scope?.length ? 'Coach · Your leaks' : 'Coach'}</h1>`}
    <div class="quick-felt" aria-hidden="true">${felt(lesson, upto, tableFor)}</div>
    ${gamePanel(profile, { topicsOpen, streak, voice, scope, focus })}
    <section class="quick-panel coach-pop" aria-label="Coach lesson">
      <header class="coach-pop-head">
        ${coachAvatar(40, { mood: thinking ? 'thinking' : mood || (done ? 'happy' : '') })}
        <div class="coach-pop-id"><b>${safe(lesson?.title ?? 'Coach')}</b><span class="coach-pop-status">${safe(status)}${voice?.id === 'chrome' && !thinking ? ' <em class="coach-ai-tag">AI</em>' : ''}</span></div>
        ${lessonMenu({ lesson, transcript, canUndo, leaks })}
      </header>
      ${lesson ? progress(lesson) : ''}
      ${thread}
      ${dock}
    </section>
  </div>`;
}

// Never present the frequency-sorted teaching mix as the answer buttons.
export function quickPlays(lesson) {
  const result = lesson?.result;
  if (!result || result.solverMeta?.gradeWarning) return [];
  return result.actions.filter((a) => !a.offTree).sort((a, b) => a.size - b.size);
}

export function renderQuickCoach({ lesson, choice, drill, planBack = false, tableFor = null, oneHand = null }) {
  const { spot, facts, result, origin } = lesson;
  const actions = quickPlays(lesson);
  const action = actions.find((a) => a.id === choice);
  const revealed = action || choice === 'show';
  const grade = action ? actionTone(action, actions) : { best: leadingAction(actions) };
  const from = oneHand?.sample ? 'Sample hand' : spot.importedDecision ? 'Your hand' : origin === 'imported' ? 'Based on your cards' : origin === 'example' ? 'Practice' : 'Trainer replay';
  const context = facts.firstIn ? `Folded to you in the ${facts.hero}`
    : `${facts.hero} vs ${facts.opponent} · ${facts.street}`;
  const faced = Math.round((facts.toCall + (spot.heroCommitted ?? 0)) * 100) / 100;
  const observedLine = {
    vsOpen: `${facts.opponent} opens to ${faced} BB`,
    vsThreeBet: `You open and ${facts.opponent} 3-bets to ${faced} BB`,
    vsCbet: `${facts.opponent} bets ${faced} BB on the flop`,
    cbet: 'You raised preflop',
    barrel: `${facts.opponent} called your flop bet`,
  }[spot.decisionKind];
  const line = spot.importedDecision ? observedLine : lesson.messages.find((m) => m.card?.type === 'hand')?.card.line;
  const last = oneHand && oneHand.n >= oneHand.of;
  const next = `<button type="button" class="btn btn-primary" data-coach-command="next">${last ? 'Done' : 'Next hand →'}</button>`;
  return `<div class="coach-scene quick-coach">
    ${planBack ? `<button type="button" class="coach-scene-title quick-return" data-coach-command="plan">${icon('chevron', 14)} Your plan</button>`  : oneHand ? `<button type="button" class="coach-scene-title quick-return" data-leaks-command="close-coach" aria-label="Back to My game">${icon('chevron', 14)} ${from}${oneHand.of > 1 ? ` ${oneHand.n} of ${oneHand.of}` : ''}</button>` : `<h1 class="coach-scene-title">Coach · ${from}</h1>`}
    ${historyControl(studyLine(spot, line))}
    <div class="quick-felt">${felt(lesson, Infinity, tableFor)}</div>
    <section class="quick-panel" aria-label="Practice hand">
      <div class="quick-context">${safe(context)} · ${safe(String(facts.effectiveStack ?? spot.effectiveStack))} BB</div>
      ${!actions.length ? `<p>This spot can’t be graded reliably.</p>${next}` : revealed ? `
        ${lesson.recordedPlay ? `<p class="quick-recorded">In game you ${safe(lesson.recordedPlay)}.${facts.facing ? ` It cost ${safe(String(facts.toCall))} BB to play for ${safe(String(facts.pot))}.` : ''}</p>` : ''}
        ${quickVerdict({ ...grade, spot, action, result })}
        <div class="quick-source">${result.exact ? 'Solver match' : 'Training estimate from charts, not a solve of this hand'}${lesson.recordedPlay ? '' : ` · ${safe(lesson.title)}`}</div>
        ${next}
        ${drill ? `<button type="button" class="btn btn-ghost" data-leak-drill="${safe(drill)}">Practice 50/50 · 3 pairs</button>` : ''}`
      : `<h2>What’s your play?</h2>
        ${!facts.firstIn && line ? `<p class="quick-line">${safe(line)}</p>` : ''}
        <div class="quick-plays">${actions.map((play) => `<button type="button" class="btn tone-${toneOf(play.id)}" data-quick-play="${safe(play.id)}">${safe(quickAction(spot, play))}</button>`).join('')}</div>`}
      <div class="quick-links">
        ${!revealed && actions.length ? '<button type="button" data-quick-play="show">Show answer</button>' : ''}
        <button type="button" data-coach-command="walk">Walk me through it</button>
      </div>
    </section>
  </div>`;
}

// ---------------------------------------------------------------------------------------------
// The leak plan (leak-plan.js): one leak, a few steps, and a before-and-after score.
// ---------------------------------------------------------------------------------------------
const PLAN_LINE = {
  better: (c) => `Your practice is up ${c} points at these spots. Your next import will show whether it holds at the table.`,
  same: (c) => (c == null ? 'Your score at these spots, from your new hands.' : `About the same so far (${c > 0 ? '+' : c < 0 ? '−' : ''}${Math.abs(c)}). Review a few more hands, then play again.`),
  worse: (c) => `Down ${Math.abs(c)} points so far. Review a few more hands before you play again.`,
};

function planScore(plan, status) {
  const before = plan.baseline.avg;
  const now = status.done ? status.after.avg : null;
  const tile = (label, value, note) => `<div class="plan-tile"><span>${safe(label)}</span><b>${value == null ? '—' : safe(String(Math.round(value)))}</b><small>${safe(note)}</small></div>`;
  const line = status.done ? PLAN_LINE[status.verdict](status.change)
    : before == null ? `No score yet at these spots. ${PLAN_GOALS.recheck} new decisions will set one.`
      : `${status.fresh} of ${PLAN_GOALS.recheck} new decisions in. Then I'll compare.`;
  return `<div class="plan-score is-${status.verdict}">
    <div class="plan-tiles">
      ${tile('Before', before, before == null ? 'not played yet' : `last ${plan.baseline.n} decisions`)}
      ${tile('Now', now, now == null ? `${status.fresh} of ${PLAN_GOALS.recheck} played` : `${status.after.n} new decisions`)}
    </div>
    <p class="plan-line">${safe(line)}</p>
  </div>`;
}

const stepAttr = (id, drill) => (id === 'practice' ? `data-leak-drill="${safe(drill)}"` : `data-plan-step="${safe(id)}"`);
/** The plan's next unfinished step as one button, for My game and the plan itself. */
export const planNextButton = (plan, next, cls) => (next
  ? `<button type="button" class="${cls}" ${stepAttr(next.id, plan.drill)}><b>${safe(next.label)}</b>${icon('chevron', 17)}</button>` : '');

function planStep(step, i, plan, next) {
  return `<li><button type="button" class="plan-step${step.done ? ' is-done' : step.id === next?.id ? ' is-next' : ''}" ${stepAttr(step.id, plan.drill)}>
    <i class="plan-check" aria-hidden="true">${step.done ? icon('check', 14) : i + 1}</i>
    <span><b>${safe(step.title)}</b><small>${safe(step.detail)}</small></span>
    ${icon('chevron', 16)}
  </button></li>`;
}

/**
 * The Coach's home: the leak it is working on, the steps, and whether the leak is shrinking.
 * @param {{ plan: object, status: object, others: object[] }} view  `status` is `planStatus()`;
 *   `others` the player's other leak topics, to switch to.
 */
export function renderPlan({ plan, status, others = [] }) {
  const next = others[0];
  return `<div class="coach-scene coach-plan-page">
    <h1 class="coach-scene-title">Coach · Your plan</h1>
    <section class="quick-panel plan-panel" aria-labelledby="plan-title">
      <div class="plan-kicker">${coachAvatar(40, { mood: status.verdict === 'better' ? 'happy' : '' })}<div><span>${plan.tentative ? 'Spot to work on' : 'Your leak to fix'}</span><strong>${safe(plan.title)}</strong></div></div>
      <h2 id="plan-title">${safe(plan.headline)}</h2>
      ${plan.why ? `<p class="plan-why">${safe(plan.why)}</p>` : ''}
      ${planScore(plan, status)}
      <ol class="plan-steps">${status.steps.map((step, i) => planStep(step, i, plan, status.next)).join('')}</ol>
      ${planNextButton(plan, status.next, 'coach-next plan-next')}
      ${status.done && next && !status.next ? `<button type="button" class="coach-next" data-plan-command="next">Start the next leak: ${safe(next.title)}</button>` : ''}
      ${next ? `<div class="coach-quiet">${status.done && !status.next ? '<button type="button" data-plan-command="again">Keep working on this one</button>' : `<button type="button" data-plan-command="next">Switch to ${safe(next.title)}</button>`}</div>` : ''}
    </section>
  </div>`;
}
