// The hidden hand solver page (?room=solve, or Settings → Advanced & solver → Solve your own hand).
// Enter any hand, build the line seat by seat, and see every hero decision in it solved by the
// same solver router the trainer uses, next to what each individual source says. A brute-force
// panel deals random hands and checks every source's answers (hand-solver.js).
//
// The page keeps its own state and handles its own clicks ([data-hs], [data-hs-field]); the app
// only places handSolverView() in its workspace and calls installHandSolver() once.
import { positionsFor } from './game.js';
import { actionOptions, bruteForce, checkSpot, decodeSetup, defaultSetup, encodeSetup, foldToHero, formatCards, normalizeSetup, opponentsPlay, parseCards, randomSetup, replayHand } from './hand-solver.js';
import { safe } from './ui.js';

const STORAGE_KEY = 'rangelab.handSolver.v1';
const SUIT_GLYPH = { s: '♠', h: '♥', d: '♦', c: '♣' };
const STREET_LABEL = { preflop: 'Preflop', flop: 'Flop', turn: 'Turn', river: 'River' };

let ctx = null;
const H = {
  setup: null,
  selected: null, // index into the replay's decisions; null = the latest
  cardsText: null,
  boardText: null,
  inputError: '',
  custom: '',
  copied: false,
  solving: new Set(),
  solved: new Set(),
  brute: { count: 100, players: 6, stackDepth: 100, seed: 1, live: false, running: false, done: 0, report: null, stop: false },
};

let memo = { key: '', replay: null };
function replay() {
  const key = JSON.stringify(H.setup);
  if (memo.key !== key) memo = { key, replay: replayHand(H.setup) };
  return memo.replay;
}

const cardTile = (card) => `<span class="ct ct-${safe(card[1])}" data-suit="${safe(card[1])}">${card[0] === 'T' ? '10' : safe(card[0])}<span class="ct-suit">${SUIT_GLYPH[card[1]] ?? ''}\uFE0E</span></span>`;
const tiles = (cards = []) => cards.map(cardTile).join('');
const num = (n) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100) : '—');

function load() {
  const fromUrl = new URLSearchParams(globalThis.location?.search ?? '').get('hand');
  let stored = null;
  try { stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'); } catch { /* ignore */ }
  H.setup = (fromUrl && decodeSetup(fromUrl)) || (stored && normalizeSetup(stored)) || defaultSetup();
}

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(H.setup)); } catch { /* ignore */ }
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get('room') === 'solve') {
      url.searchParams.set('hand', encodeSetup(H.setup));
      window.history.replaceState(null, '', url);
    }
  } catch { /* ignore */ }
}

function update(patch, { keepSelection = false } = {}) {
  H.setup = normalizeSetup({ ...H.setup, ...patch });
  if (!keepSelection) H.selected = null;
  H.copied = false;
  // A street the line reached without board cards was dealt at random: keep those cards.
  const { hand } = replay();
  if (hand && hand.board.length > H.setup.board.length && !hand.showdown) {
    H.setup = normalizeSetup({ ...H.setup, board: hand.board });
    H.boardText = null;
  }
  save();
  refresh();
}

function refresh() {
  const el = document.getElementById('hand-solver');
  if (!el) return;
  const focus = document.activeElement?.closest?.('#hand-solver') ? document.activeElement.dataset.hsField : null;
  const openDetails = [...el.querySelectorAll('details[data-hs-details][open]')].map((d) => d.dataset.hsDetails);
  el.innerHTML = body();
  for (const id of openDetails) el.querySelector(`details[data-hs-details="${id}"]`)?.setAttribute('open', '');
  if (focus) el.querySelector(`[data-hs-field="${focus}"]`)?.focus();
  startSolve();
}

// ---------- the selected decision and its live solve ----------
function selectedDecision() {
  const { decisions } = replay();
  if (!decisions.length) return null;
  const index = H.selected === null || H.selected >= decisions.length ? decisions.length - 1 : H.selected;
  return { decision: decisions[index], index };
}

const spotKey = (spot) => JSON.stringify([spot.heroCards, spot.board, spot.heroPosition, spot.opponentPosition, spot.pot, spot.toCall, spot.effectiveStack, spot.liveStreetLine?.actions]);

const preparedHands = new Set();
function startSolve() {
  // Per-hand data (the solved flop file) must be loaded before the spots are built.
  const { hand } = replay();
  const handKey = hand && JSON.stringify([H.setup.stackDepth, hand.board.slice(0, 3)]);
  if (hand && ctx?.prepareHand && !preparedHands.has(handKey)) {
    preparedHands.add(handKey);
    Promise.resolve(ctx.prepareHand(hand)).then(() => { memo = { key: '', replay: null }; refresh(); });
    return;
  }
  const picked = selectedDecision();
  if (!picked || !ctx?.canPrepare) return;
  const { spot } = picked.decision;
  const key = spotKey(spot);
  if (H.solving.has(key) || H.solved.has(key) || !ctx.canPrepare(spot)) return;
  H.solving.add(key);
  Promise.resolve(ctx.prepare(spot)).catch(() => null).finally(() => {
    H.solving.delete(key);
    H.solved.add(key);
    refresh();
  });
}

// ---------- view ----------
const warmed = new Set();
function warm() {
  const depth = H.setup.stackDepth;
  if (!ctx?.warm || warmed.has(depth)) return;
  warmed.add(depth);
  // Solver packs load on first use; show the page at once and redraw when they are in.
  Promise.resolve(ctx.warm(depth)).then(() => { memo = { key: '', replay: null }; refresh(); });
}

export function handSolverView() {
  if (!H.setup) load();
  queueMicrotask(() => { warm(); startSolve(); });
  return `<section class="hand-solver" id="hand-solver" aria-labelledby="hs-title">${body()}</section>`;
}

function body() {
  return `${header()}
    <div class="hs-grid">
      ${setupCard()}
      ${lineCard()}
      ${resultCard()}
    </div>
    ${bruteCard()}`;
}

function header() {
  return `<header class="hs-head">
    <div>
      <p class="hs-eyebrow">Hidden tool</p>
      <h1 id="hs-title">Solve a hand</h1>
      <p class="hs-lede">Enter any hand and the line it took. Every decision you faced is solved by the same solvers the trainer grades with.</p>
    </div>
    <button type="button" class="btn btn-ghost" data-hs="back">← Back to training</button>
  </header>`;
}

function setupCard() {
  const s = H.setup;
  const positions = positionsFor(s.players);
  const cardsText = H.cardsText ?? formatCards(s.heroCards);
  const boardText = H.boardText ?? formatCards(s.board);
  return `<section class="hs-card hs-setup" aria-label="Hand setup">
    <h2>Your hand</h2>
    <div class="hs-fields">
      <label><span>Seats</span><select data-hs-field="players">${[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<option value="${n}" ${n === s.players ? 'selected' : ''}>${n === 2 ? 'Heads-up' : `${n}-max`}</option>`).join('')}</select></label>
      <label><span>Stack (BB)</span><input data-hs-field="stackDepth" type="number" inputmode="decimal" min="5" max="500" step="any" value="${s.stackDepth}"></label>
      <label><span>Your seat</span><select data-hs-field="heroPosition">${positions.map((p) => `<option value="${safe(p)}" ${p === s.heroPosition ? 'selected' : ''}>${safe(p)}</option>`).join('')}</select></label>
      <label><span>Your cards</span><input data-hs-field="heroCards" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Ah Kd" value="${safe(cardsText)}"></label>
      <label class="hs-wide"><span>Board <small>(flop, turn, river)</small></span><input data-hs-field="board" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Qs 7h 2c 9d 3s" value="${safe(boardText)}"></label>
    </div>
    <p class="hs-preview">${tiles(s.heroCards)}${s.board.length ? `<span class="hs-sep">on</span>${tiles(s.board)}` : ''}</p>
    ${H.inputError ? `<p class="hs-error" role="alert">${safe(H.inputError)}</p>` : ''}
    <p class="hs-help">Cards as rank + suit: <code>Ah Kd</code>, <code>Td9d</code>, <code>A♥ 10♣</code>. Board cards the line has not reached yet are ignored; a street you reach without them gets random cards you can change.</p>
    <div class="hs-row">
      <button type="button" class="btn btn-ghost" data-hs="random">Random hand</button>
      <button type="button" class="btn btn-ghost" data-hs="copy">${H.copied ? 'Link copied' : 'Copy link'}</button>
    </div>
  </section>`;
}

function lineCard() {
  const { hand, error, applied, setup } = replay();
  const streets = [];
  let current = { street: 'preflop', board: [], moves: [] };
  streets.push(current);
  if (hand) {
    for (const e of hand.log) {
      if (e.type === 'deal') { current = { street: e.street, board: e.cards, pot: e.pot, moves: [] }; streets.push(current); continue; }
      if (e.type === 'result') { current.result = e.label; continue; }
      if (['fold', 'check', 'call', 'bet', 'raise'].includes(e.type)) current.moves.push(e);
    }
  }
  const lines = streets.map((st) => `<div class="hs-street">
      <div class="hs-street-head"><strong>${STREET_LABEL[st.street]}</strong>${st.board.length ? tiles(st.street === 'flop' ? st.board.slice(0, 3) : st.board.slice(-1)) : ''}${st.pot ? `<small>Pot ${num(st.pot)}</small>` : ''}</div>
      <div class="hs-moves">${st.moves.map((m) => `<span class="hs-move${m.isHero ? ' is-hero' : ''}"><b>${m.isHero ? 'You' : safe(m.position)}</b> ${safe(m.label.toLowerCase())}</span>`).join('') || '<span class="hs-muted">No action yet</span>'}</div>
      ${st.result ? `<p class="hs-result-line">${safe(st.result)}</p>` : ''}
    </div>`).join('');
  const next = hand && !error ? actionOptions(hand) : { options: [] };
  const toAct = next.position
    ? `<div class="hs-next">
        <p><strong>${next.isHero ? `You (${safe(next.position)})` : safe(next.position)}</strong> to act${next.toCall > 0 ? ` · ${num(next.toCall)} to call` : ''} · pot ${num(next.pot)}</p>
        <div class="hs-options">${next.options.map((o, i) => `<button type="button" class="btn ${o.type === 'fold' ? 'btn-ghost' : 'btn-soft'}" data-hs="act" data-hs-index="${i}">${safe(o.label)}</button>`).join('')}</div>
        ${next.minTo ? `<form class="hs-custom" data-hs-form="custom"><label><span>${hand.currentBet === 0 ? 'Bet' : 'Raise to'}</span><input data-hs-field="custom" type="number" inputmode="decimal" step="any" min="${next.minTo}" max="${next.maxTo}" placeholder="${next.minTo}–${next.maxTo}" value="${safe(H.custom)}"></label><button type="submit" class="btn btn-ghost">Add</button></form>` : ''}
      </div>`
    : hand && !error ? '<p class="hs-muted">The hand is over.</p>' : '';
  return `<section class="hs-card hs-line" aria-label="The line">
    <h2>The line</h2>
    ${lines}
    ${error ? `<p class="hs-error" role="alert">${safe(error)} ${applied < setup.actions.length ? `<button type="button" class="btn btn-ghost btn-small" data-hs="trim">Cut the line here</button>` : ''}</p>` : ''}
    ${toAct}
    <div class="hs-row">
      ${next.position && !next.isHero ? '<button type="button" class="btn btn-ghost" data-hs="fold-to-hero">Fold to me</button><button type="button" class="btn btn-ghost" data-hs="opponents">Opponents play</button>' : ''}
      <button type="button" class="btn btn-ghost" data-hs="undo" ${setup.actions.length ? '' : 'disabled'}>Undo</button>
      <button type="button" class="btn btn-ghost" data-hs="clear" ${setup.actions.length ? '' : 'disabled'}>Clear line</button>
    </div>
  </section>`;
}

function spotFacts(spot) {
  const facts = [
    ['Spot', spot.spotType.replace(/-/g, ' ')],
    ['Vs', spot.opponentPosition],
    ['Pot', `${num(spot.pot)} BB`],
    ['To call', `${num(spot.toCall)} BB`],
    ['Eff. stack', `${num(spot.effectiveStack)} BB`],
    ['SPR', num(spot.spr)],
  ];
  if (spot.playersInPot > 2) facts.push(['Players', spot.playersInPot]);
  return `<dl class="hs-facts">${facts.map(([k, v]) => `<div><dt>${safe(k)}</dt><dd>${safe(v)}</dd></div>`).join('')}</dl>`;
}

function sourcesTable(spot) {
  const { answers, problems } = checkSpot(spot, ctx?.sources ?? [], ctx?.estimate);
  if (!answers.length) return '<p class="hs-muted">No source answered this spot.</p>';
  const ids = [...new Set(answers.flatMap((a) => a.actions.map((x) => x.id)))];
  const label = (id) => answers.flatMap((a) => a.actions).find((x) => x.id === id)?.label ?? id;
  return `<div class="hs-table-wrap"><table class="hs-table">
      <thead><tr><th>Source</th>${ids.map((id) => `<th>${safe(label(id))}</th>`).join('')}</tr></thead>
      <tbody>${answers.map((a) => `<tr><th>${safe(a.source)}</th>${ids.map((id) => {
        const x = a.actions.find((y) => y.id === id);
        return `<td>${x ? `<b>${num(x.frequency)}%</b><small>${Number.isFinite(x.ev) ? `${x.ev >= 0 ? '+' : ''}${num(x.ev)}` : '—'}</small>` : '—'}</td>`;
      }).join('')}</tr>`).join('')}</tbody>
    </table></div>
    <p class="hs-help">Frequency, then EV in BB. The trainer shows the strongest source that answers (top of the page).</p>
    ${problems.length ? `<ul class="hs-problems">${problems.map((p) => `<li class="is-${p.level}"><b>${safe(p.source)}</b> ${safe(p.text)}</li>`).join('')}</ul>` : '<p class="hs-ok">Every answer passes the checks.</p>'}`;
}

function resultCard() {
  const { decisions, error, hand } = replay();
  const picked = selectedDecision();
  if (!picked) {
    const text = error ? 'Fix the line to see a solve.' : hand?.complete ? 'You had no decision in this hand.' : 'Build the line up to your turn, and your decision is solved here.';
    return `<section class="hs-card hs-solve" aria-label="Solve"><h2>Solve</h2><p class="hs-muted">${safe(text)}</p></section>`;
  }
  const { decision, index } = picked;
  const { spot } = decision;
  const key = spotKey(spot);
  const tabs = decisions.length > 1 ? `<div class="hs-tabs" role="tablist" aria-label="Your decisions">${decisions.map((d, i) => {
    const played = d.action ? d.action.label : 'now';
    return `<button type="button" role="tab" class="hs-tab${i === index ? ' is-active' : ''}" aria-selected="${i === index}" data-hs="pick" data-hs-index="${i}">${safe(STREET_LABEL[d.street])} <small>${safe(played)}</small></button>`;
  }).join('')}</div>` : '';
  let content = '';
  try { content = ctx?.strategyContent ? ctx.strategyContent(spot) : ''; } catch (err) { content = `<p class="hs-error">The strategy engine threw: ${safe(err?.message ?? err)}</p>`; }
  const solving = H.solving.has(key) ? '<p class="solve-notice is-pending" role="status"><b>Solving</b> The live solver is working on this spot. The numbers below update when it finishes.</p>' : '';
  return `<section class="hs-card hs-solve" aria-label="Solve">
    <h2>Solve <small>${tiles(spot.heroCards)}${spot.board.length ? `<span class="hs-sep">on</span>${tiles(spot.board)}` : ''}</small></h2>
    ${tabs}
    ${decision.action ? `<p class="hs-played">You played <b>${safe(decision.action.label)}</b> here.</p>` : ''}
    ${spotFacts(spot)}
    ${solving}
    ${content}
    <details class="hs-details" data-hs-details="sources"><summary>Every solver on this spot</summary>${sourcesTable(spot)}</details>
    <details class="hs-details" data-hs-details="raw"><summary>Raw spot</summary><pre class="hs-pre">${safe(JSON.stringify(spot, (k, v) => (k === 'solvedFlop' && v ? { spot: v.spot, board: v.board, side: v.side } : v), 2))}</pre></details>
  </section>`;
}

function bruteCard() {
  const b = H.brute;
  const r = b.report;
  let results = '';
  if (r) {
    const groups = new Map();
    for (const p of r.problems) {
      const k = `${p.level}|${p.source}|${p.text.replace(/-?\d+(\.\d+)?/g, '#')}`;
      if (!groups.has(k)) groups.set(k, { ...p, count: 0, examples: [] });
      const g = groups.get(k);
      g.count += 1;
      if (g.examples.length < 5 && p.setup) g.examples.push(p);
    }
    const list = [...groups.values()].sort((x, y) => (x.level === y.level ? y.count - x.count : x.level === 'error' ? -1 : 1));
    const bySource = Object.entries(r.bySource).map(([name, n]) => `${safe(name)} ${n}`).join(' · ');
    H.bruteExamples = list.flatMap((g) => g.examples);
    let n = 0;
    results = `<p class="hs-brute-summary"><b>${r.hands}</b> hands · <b>${r.decisions}</b> decisions · answers: ${bySource || 'none'} · <b class="${list.some((g) => g.level === 'error') ? 'hs-bad' : 'hs-good'}">${r.problems.filter((p) => p.level === 'error').length} errors</b>, ${r.problems.filter((p) => p.level === 'warning').length} warnings</p>
      ${list.length ? `<ul class="hs-problems hs-groups">${list.map((g) => `<li class="is-${g.level}"><span class="hs-count">${g.count}×</span> <b>${safe(g.source)}</b> ${safe(g.text)}
        <span class="hs-examples">${g.examples.map((ex) => `<button type="button" class="btn btn-ghost btn-small" data-hs="open-example" data-hs-index="${n++}">Hand ${ex.seed}${ex.street ? ` · ${safe(ex.street)}` : ''}</button>`).join('')}</span></li>`).join('')}</ul>` : '<p class="hs-ok">No problems found.</p>'}`;
  }
  return `<details class="hs-card hs-brute" data-hs-details="brute" ${b.running || r ? 'open' : ''}>
    <summary><h2>Brute-force test</h2><span class="hs-muted">Deal random hands and check every solver's answer at every decision</span></summary>
    <p class="hs-help">Opponents play the simulator's default strategy and you take a random legal action at each decision, so the hands wander into unusual spots. Each answer is checked for legal actions, frequencies that add to 100%, numeric EVs, a fold EV of 0, heavy frequencies on clearly worse EVs, and solvers that disagree. Open any example to see it solved above.</p>
    <form class="hs-fields hs-brute-form" data-hs-form="brute">
      <label><span>Hands</span><input data-hs-field="bruteCount" type="number" min="1" max="5000" value="${b.count}"></label>
      <label><span>Seats</span><select data-hs-field="brutePlayers">${[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<option value="${n}" ${n === b.players ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label><span>Stack (BB)</span><select data-hs-field="bruteStack">${[40, 100, 200].map((n) => `<option value="${n}" ${n === b.stackDepth ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label><span>First seed</span><input data-hs-field="bruteSeed" type="number" min="1" value="${b.seed}"></label>
      <label class="hs-check"><input data-hs-field="bruteLive" type="checkbox" ${b.live ? 'checked' : ''} ${ctx?.canPrepare ? '' : 'disabled'}><span>Run the live solver too (slow: seconds per postflop spot)</span></label>
      <div class="hs-row">${b.running
        ? `<button type="button" class="btn btn-ghost" data-hs="brute-stop">Stop</button><span class="hs-muted" role="status">Hand ${b.done} of ${b.count}…</span>`
        : '<button type="submit" class="btn btn-primary">Run test</button>'}</div>
    </form>
    ${results}
  </details>`;
}

// ---------- actions ----------
function setCards(field, text) {
  if (field === 'heroCards') H.cardsText = text; else H.boardText = text;
  try {
    const cards = parseCards(text, { max: field === 'heroCards' ? 2 : 5 });
    const other = field === 'heroCards' ? H.setup.board : H.setup.heroCards;
    const clash = cards.find((c) => other.includes(c));
    if (clash) throw new Error(`${clash} is already ${field === 'heroCards' ? 'on the board' : 'in your hand'}.`);
    if (field === 'heroCards' && cards.length !== 2) throw new Error('Enter exactly two hole cards.');
    H.inputError = '';
    if (field === 'heroCards') H.cardsText = null; else H.boardText = null;
    update({ [field]: cards }, { keepSelection: true });
  } catch (error) {
    H.inputError = error.message;
    refresh();
  }
}

function addAction(type, to) {
  const { hand } = replay();
  const next = actionOptions(hand);
  if (!next.position) return;
  H.custom = '';
  update({ actions: [...H.setup.actions, type === 'raise' ? [next.position, 'raise', to] : [next.position, type]] });
}

async function runBrute() {
  const b = H.brute;
  if (b.running || !ctx) return;
  Object.assign(b, { running: true, done: 0, report: null, stop: false });
  refresh();
  const report = await bruteForce({
    count: b.count, seed: b.seed, players: b.players, stackDepth: b.stackDepth,
    sources: ctx.sources, estimate: ctx.estimate, prepareHand: ctx.prepareHand,
    prepare: b.live && ctx.prepare ? (spot) => (ctx.canPrepare(spot) ? ctx.prepare(spot) : null) : null,
    shouldStop: () => b.stop,
    onProgress: async (done) => {
      b.done = done;
      if (done % 5 === 0) {
        const status = document.querySelector('.hs-brute [role="status"]');
        if (status) status.textContent = `Hand ${done} of ${b.count}…`;
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    },
  });
  Object.assign(b, { running: false, report, seed: b.seed });
  refresh();
}

function onClick(event) {
  const button = event.target.closest?.('#hand-solver [data-hs]');
  if (!button) return;
  const command = button.dataset.hs;
  const index = Number(button.dataset.hsIndex);
  switch (command) {
    case 'back': return ctx?.back?.();
    case 'act': {
      const option = actionOptions(replay().hand).options[index];
      if (option) addAction(option.type, option.to);
      return;
    }
    case 'pick': H.selected = index; return refresh();
    case 'undo': return update({ actions: H.setup.actions.slice(0, -1) });
    case 'clear': return update({ actions: [] });
    case 'trim': return update({ actions: H.setup.actions.slice(0, replay().applied) });
    case 'fold-to-hero': return update({ actions: foldToHero(H.setup) });
    case 'opponents': return update({ actions: opponentsPlay(H.setup) });
    case 'random': {
      const seed = Math.floor(Math.random() * 1e9);
      const dealt = randomSetup({ seed, players: H.setup.players, stackDepth: H.setup.stackDepth });
      // Stop at the first decision, with the board the hand ran out.
      const first = replayHand(dealt).decisions[0];
      H.cardsText = H.boardText = null;
      H.inputError = '';
      return update({ ...dealt, actions: first ? dealt.actions.slice(0, first.index) : dealt.actions });
    }
    case 'copy': {
      save();
      const url = new URL(window.location.href);
      url.searchParams.set('room', 'solve');
      url.searchParams.set('hand', encodeSetup(H.setup));
      navigator.clipboard?.writeText(url.toString()).then(() => { H.copied = true; refresh(); }).catch(() => {});
      return;
    }
    case 'brute-stop': H.brute.stop = true; return;
    case 'open-example': {
      const ex = H.bruteExamples?.[index];
      if (!ex?.setup) return;
      H.cardsText = H.boardText = null;
      H.inputError = '';
      update({ ...ex.setup });
      const at = replay().decisions.findIndex((d) => d.index === ex.index);
      H.selected = at >= 0 ? at : null;
      refresh();
      document.getElementById('hand-solver')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    default:
  }
}

function onChange(event) {
  const field = event.target.closest?.('#hand-solver [data-hs-field]')?.dataset.hsField;
  if (!field) return;
  const { value } = event.target;
  const b = H.brute;
  switch (field) {
    case 'players': return update({ players: Number(value), actions: [] });
    case 'stackDepth': return update({ stackDepth: Number(value), actions: [] });
    case 'heroPosition': return update({ heroPosition: value, actions: [] });
    case 'heroCards': case 'board': return setCards(field, value);
    case 'custom': H.custom = value; return;
    case 'bruteCount': b.count = Math.min(5000, Math.max(1, Math.round(Number(value) || 100))); return;
    case 'brutePlayers': b.players = Number(value); return;
    case 'bruteStack': b.stackDepth = Number(value); return;
    case 'bruteSeed': b.seed = Math.max(1, Math.round(Number(value) || 1)); return;
    case 'bruteLive': b.live = event.target.checked; return;
    default:
  }
}

function onSubmit(event) {
  const form = event.target.closest?.('#hand-solver [data-hs-form]');
  if (!form) return;
  event.preventDefault();
  if (form.dataset.hsForm === 'brute') return void runBrute();
  if (form.dataset.hsForm === 'custom') {
    const input = form.querySelector('[data-hs-field="custom"]');
    const next = actionOptions(replay().hand);
    const to = Number(input?.value);
    if (!Number.isFinite(to) || !next.minTo) return;
    addAction('raise', Math.min(next.maxTo, Math.max(next.minTo, Math.round(to * 100) / 100)));
  }
}

/**
 * Wires the page once. `options`: { sources: [{ name, lookup }], estimate(spot) → actions,
 * strategyContent(spot) → html, prepare(spot) → Promise, canPrepare(spot), prepareHand(hand), back() }.
 */
export function installHandSolver(options) {
  ctx = options;
  if (installHandSolver.done) return;
  installHandSolver.done = true;
  document.addEventListener('click', onClick);
  document.addEventListener('change', onChange);
  document.addEventListener('submit', onSubmit);
}

/** For the app's re-renders when a solver pack arrives. */
export function refreshHandSolver() {
  refresh();
}
