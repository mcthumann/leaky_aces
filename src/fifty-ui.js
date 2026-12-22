/**
 * @module fifty-ui
 * The 50/50 tab: two poker tables side by side (stacked on phones) that differ in one detail.
 * Each table offers the same two plays and is answered on its own: half the time the right play is
 * the same at both. Once both tables have a pick, both reveal the solver's answer. The changed detail glows.
 */
import { historyControl, pairHistory } from './hand-line.js';
import { callersOf, explainFiftyFifty, tableFact } from './fifty-fifty.js';
import { positionsFor } from './ranges.js';
import { card as tableCard } from './table.js';
import { icon, safe } from './ui.js';

const SEAT = (i, n) => {
  const angle = Math.PI / 2 + (i * 2 * Math.PI) / n;
  return { x: 50 + 44 * Math.cos(angle), y: i === 0 ? 85 : 50 + 40 * Math.sin(angle) };
};
const amount = (n) => String(Math.round(n * 100) / 100);
const TONE = { fold: 'fold', check: 'check', call: 'call', raise: 'raise', bet: 'raise', 'all-in': 'jam' };

/** Chips in front of each seat: the blinds, the opener's bet, any callers, any 3-bet and the hero's own chips. */
function seatChips(spot) {
  const chips = new Map();
  if (spot.board?.length) return chips;
  const hero = spot.heroPosition;
  const villain = spot.opponentPosition;
  const invested = Math.max(0, (spot.stackDepth ?? 100) - (spot.effectiveStack ?? spot.stackDepth ?? 100));
  if (spot.spotType === 'rfi') {
    chips.set('SB', 0.5);
    chips.set('BB', 1);
    return chips;
  }
  const facing = (spot.toCall ?? 0) + invested;
  if (['blind-defense', 'squeeze'].includes(spot.spotType) && hero !== 'SB' && villain !== 'SB') chips.set('SB', 0.5);
  if (spot.spotType === 'squeeze' && hero !== 'BB') chips.set('BB', 1);
  for (const caller of callersOf(spot)) chips.set(caller, facing);
  if (hero === 'BB' || hero === 'SB') chips.set(hero, invested || (hero === 'BB' ? 1 : 0.5));
  else if (invested) chips.set(hero, invested);
  chips.set(villain, facing);
  if (['three-bet', 'four-bet'].includes(spot.spotType) && villain !== 'BB' && hero !== 'BB') { chips.set('SB', 0.5); chips.set('BB', 1); }
  return chips;
}

function table(t, i, deal, view) {
  const { spot } = t;
  const order = positionsFor(spot.players ?? 6);
  const from = Math.max(0, order.indexOf(spot.heroPosition));
  const seats = [...order.slice(from), ...order.slice(0, from)];
  const chips = seatChips(spot);
  const change = deal.change ?? {};
  const answered = isAnswered(view.picks);
  const picked = view.picks?.[i] ?? null;
  const right = answered && picked === t.family;
  const callers = spot.board?.length ? [] : callersOf(spot);
  // Preflop, seats that act after everyone in the hand have not had their turn yet, so they
  // stay lit; seats before that folded and are dimmed. After the flop only the hand's players remain.
  // When everyone folds to the hero (a first-in spot) nobody else is in the hand yet, so every
  // seat after the hero is still to act, the blinds included.
  const firstIn = spot.spotType === 'rfi';
  const opponent = firstIn ? null : spot.opponentPosition;
  const lastIn = Math.max(...[spot.heroPosition, opponent, ...callers].filter(Boolean).map((pos) => order.indexOf(pos)));
  const yetToAct = (pos) => !spot.board?.length && order.indexOf(pos) > lastIn;
  const glowSeat = (pos) => (change.kind === 'hero-seat' && pos === spot.heroPosition) || (change.kind === 'opener-seat' && pos === spot.opponentPosition)
    || (['callers', 'caller-seat'].includes(change.kind) && change.seats?.includes(pos) && callers.includes(pos));
  const heroCards = spot.heroCards.map((c, k) => tableCard(c, { size: 'md', extra: change.kind === 'hand' && change.cards?.includes(k) ? 'ff-diff' : '' })).join('');
  const buttons = deal.plays.map((fam) => {
    const state = !answered ? '' : fam === t.family ? ' is-answer' : fam === picked ? ' is-wrong' : ' is-dim';
    const mine = fam === picked ? ' is-picked' : '';
    return `<button type="button" class="ff-play ff-tone-${TONE[fam] ?? 'call'}${state}${mine}" data-fifty-pick="${i}" data-fifty-play="${safe(fam)}" aria-pressed="${fam === picked}" ${answered ? 'disabled' : ''}
      aria-label="${safe(deal.labels[fam])} at table ${i + 1}">${safe(deal.labels[fam])}${answered && fam === t.family ? ` <small>${amount(t.rate)}%</small>` : ''}</button>`;
  }).join('');
  const fact = tableFact(deal, i);
  return `<section class="ff-side${answered ? (right ? ' is-right' : ' is-miss') : picked ? ' is-chosen' : ''}" aria-label="Table ${i + 1}">
    <p class="ff-fact"><b>${i + 1}</b>${fact.change ? `<mark>${safe(fact.change)}</mark>` : ''}${fact.context ? `<span>${safe(fact.context)}</span>` : ''}</p>
    <div class="ff-table">
      <div class="rail"><div class="felt"><div class="felt-ring"></div></div></div>
      ${seats.map((pos, k) => {
        const { x, y } = SEAT(k, seats.length);
        const role = pos === spot.heroPosition ? 'is-hero' : pos === opponent || callers.includes(pos) ? 'is-villain' : yetToAct(pos) ? 'is-waiting' : 'is-folded';
        const chip = chips.get(pos);
        return `<div class="ff-seat ${role}${glowSeat(pos) ? ' ff-diff' : ''}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%">
          ${pos === spot.heroPosition ? `<span class="ff-cards">${heroCards}</span>` : ''}
          <span class="ff-plate">${safe(pos)}</span>
          ${chip ? `<span class="ff-chip">${amount(chip)}</span>` : ''}
        </div>`;
      }).join('')}
      <div class="ff-center">
        <span class="ff-pot">Pot ${amount(spot.pot)} BB</span>
        ${spot.board?.length ? `<span class="ff-board">${spot.board.map((c) => tableCard(c, { size: 'board' })).join('')}</span>` : ''}
        <span class="ff-price">${spot.board?.length && !spot.toCall ? spot.opponentPosition + ' checks' : spot.spotType === 'rfi' ? 'First in' : `${callers.length ? `${safe(callers.join(' and '))} called · ` : ''}${amount(spot.toCall)} BB to call`}</span>
      </div>
      ${answered ? `<span class="ff-mark" aria-label="${right ? 'Right' : 'Wrong'}">${icon(right ? 'check' : 'close', 22)}</span>` : ''}
    </div>
    <div class="ff-plays" role="group">${buttons}</div>
  </section>`;
}

const isAnswered = (picks) => Boolean(picks?.length === 2 && picks.every(Boolean));

/** The answers stay in table order. Expanding the review adds the EV comparison. */
function answers(deal, picks, why, expanded, friend) {
  return `<ul class="ff-why-tables" aria-label="Solver plays">${why.tables.map((t, i) => {
    const right = picks[i] === deal.tables[i].family;
    return `<li class="${right ? 'is-right' : 'is-miss'}">
      <span class="ff-why-mark" role="img" aria-label="Table ${i + 1}, ${right ? 'correct' : 'missed'}">${icon(right ? 'check' : 'close', 13)}</span>
      <span class="ff-why-spot"><b>${safe(t.cards)}</b> ${safe(t.seat)}${t.versus ? ` <small>vs ${safe(t.versus)}</small>` : ''}${['line', 'stack', 'players'].includes(deal.change?.kind) ? ` <small>${safe(t.tag)}</small>` : ''}</span>
      <span class="ff-why-play"><b>${safe(t.play)}</b>${expanded ? ` ${amount(deal.tables[i].rate)}%` : ''}</span>
      ${friend ? `<small class="ff-compare">You · ${safe(deal.labels[picks[i]])} &nbsp; Friend · ${safe(deal.labels[friend[i]])}</small>` : ''}
      ${expanded ? `<span class="ff-why-ev">${safe(t.gap)} BB over ${safe(t.over)}</span>` : ''}
    </li>`;
  }).join('')}</ul>`;
}

/** After a round: a pop-up with a big Next and an optional Why. Tap outside to look at the tables. */
function nextLabel(view) {
  return view.goal && view.score.played >= view.goal ? 'Back to My game' : `${icon('shuffle', 18)} Next pair`;
}

function roundPop(view) {
  const { deal, picks } = view;
  const right = deal.tables.map((t, i) => picks[i] === t.family);
  const all = right.every(Boolean);
  if (view.peek) return '';
  const lesson = explainFiftyFifty(deal);
  const friend = view.friend && [...view.friend].map(index => deal.plays[index]);
  const points = right.filter(Boolean).length;
  const theirs = friend?.filter((pick, i) => deal.tables[i].family === pick).length;
  return `<div class="ff-pop${view.fresh ? ' is-fresh' : ''}">
    <button type="button" class="ff-pop-scrim" data-command="fifty-peek" aria-label="See the tables"></button>
    <div class="ff-pop-card${view.why ? ' is-open' : ''}${all ? ' is-right' : ' is-miss'}" role="dialog" aria-label="Round result">
      <div class="ff-result-head">
        <strong role="status">${friend ? `You ${points} of 2 · Friend ${theirs} of 2` : `${deal.same ? 'Same play' : 'Different plays'} · ${points} of 2 decisions`}</strong>
        <button type="button" class="ff-view" data-command="fifty-peek">View tables</button>
      </div>
      ${answers(deal, picks, lesson, view.why, friend)}
      ${view.why ? `<div class="ff-why-body" id="ff-why-body">
        <p class="ff-why-head">${safe(lesson.lead)}</p>
        <p class="ff-why-text">${safe(lesson.takeaway)}</p>
        ${lesson.history ? `<p class="ff-why-line">${safe(lesson.history)}</p>` : ''}
        <p class="ff-why-text">${safe(lesson.why)}</p>
        <small>${deal.tables[0].spot.board?.length ? 'Postflop solver · 6-max · No rake · Modeled ranges' : 'GTOpen · 6-max · No rake · Modeled postflop play'}</small>
      </div>` : `<p class="ff-why-text"><b>${safe(lesson.lead)}</b> ${safe(lesson.takeaway)}</p>
        ${lesson.history ? `<p class="ff-why-line">${safe(lesson.history)}</p>` : ''}`}
      ${view.goal ? `<p class="ff-why-text">${scoreLine(view)}</p>` : ''}
      ${view.newBest ? `<button type="button" class="ff-record" data-command="open-boards" data-board-tab="fifty">${icon('trophy', 15)} New best · ${view.score.streak} perfect ${view.score.streak === 1 ? 'pair' : 'pairs in a row'} ${icon('chevron', 14)}</button>` : ''}
      <div class="ff-details">
        ${historyControl(pairHistory(deal))}
        <button type="button" class="ff-why" data-command="fifty-why" aria-expanded="${Boolean(view.why)}">${view.why ? 'Less' : 'Say more'}</button>
      </div>
      <div class="ff-controls">
        <button type="button" class="ff-why ff-share" data-command="send-pair" aria-describedby="share-note">${icon('share', 16)} ${friend ? 'Send back' : 'Share pair'}</button>
        <button type="button" class="ff-next-big" data-command="fifty-next">${nextLabel(view)}</button>
      </div>
      <small id="share-note">Friends see your picks after they play.</small>
    </div>
  </div>`;
}

/** With the pop-up set aside: its result and Next sit between the tables. */
function peekBar(view) {
  const right = view.deal.tables.map((t, i) => view.picks[i] === t.family);
  return `<div class="ff-peek">
    <button type="button" class="ff-pop-back" data-command="fifty-peek" aria-label="Show results">${right.map((r) => `<span class="${r ? 'is-right' : 'is-miss'}">${icon(r ? 'check' : 'close', 14)}</span>`).join('')}</button>
    <button type="button" class="ff-next-big" data-command="fifty-next">${nextLabel(view)}</button>
  </div>`;
}

/** The whole tab. `view`: { deal, picks, score: { right, played, streak, best }, stackDepth, loading, why, newBest, peek }. */
function scoreLine({ score, goal }) {
  return score.played === goal ? `Set complete · ${score.right}/${goal} perfect pairs` : `Pair ${score.played} of ${goal} · Unranked`;
}

export function renderFifty(view) {
  const { deal, score = {}, stackDepth = 100 } = view;
  const answered = isAnswered(view.picks);
  const head = `<header class="ff-head">
    <h1>50/50 ${deal ? `<small>${safe(deal.tables[0].spot.street)}</small>` : ''}</h1>
    <div class="ff-score" aria-label="Score">
      <span class="ff-stack" title="Stack depth">${amount(stackDepth)} BB</span>
      ${view.challenge ? '<span>Challenge · Unranked</span>' : `<span class="ff-tally" title="Perfect pairs / pairs played">${icon('check', 14)} ${score.right ?? 0}<small>/${score.played ?? 0} perfect<span class="ff-word"> pairs</span></small></span>
      ${view.goal ? '<button type="button" class="ff-rank" data-mode="profile">My game</button>' : `<button type="button" class="ff-rank" data-command="open-boards" data-board-tab="fifty" aria-label="50/50 leaderboard. Current streak ${score.streak ?? 0}, personal best ${score.best ?? 0}">
        ${score.streak ? `<span>🔥 ${score.streak}</span>` : ''}${icon('trophy', 15)} Best ${score.best ?? 0}
      </button>`}`}
    </div>
  </header>`;
  if (!deal) {
    return `<div class="ff-page">${head}<div class="ff-empty" role="status">${view.loading ? '<span class="ff-spinner" aria-label="Dealing"></span>'
      : view.challenge ? `<div class="ff-missing"><p>This pair couldn’t load. The link may be outdated or you may be offline.</p>
        <button class="ff-why" data-command="fifty-next">Retry</button>
        <button class="ff-next-big" data-command="leave-challenge">Play a fresh pair</button></div>`
      : `<button type="button" class="ff-next" data-command="fifty-next">${icon('shuffle', 16)} Retry deal</button>`}</div></div>`;
  }
  return `<div class="ff-page${answered ? ' is-answered' : ''}">
    ${head}
    <div class="ff-context">
    <p class="ff-guide" role="status">${view.goal ? `${safe(view.topic)} · ${Math.min(score.played + (answered ? 0 : 1), view.goal)}/${view.goal} · Unranked<br>` : ''}${answered ? 'Both plays revealed' : view.picks?.some(Boolean)
      ? 'Pick at the other table.'
      : 'Pick at each table. Plays can match.'}</p>
    ${!answered || view.peek ? historyControl(pairHistory(deal)) : ''}
    </div>
    <div class="ff-split">
      ${table(deal.tables[0], 0, deal, view)}
      <div class="ff-vs"${answered && view.peek ? '' : ' aria-hidden="true"'}>${answered && view.peek ? peekBar(view) : '<span>vs</span>'}</div>
      ${table(deal.tables[1], 1, deal, view)}
    </div>
    ${answered ? roundPop(view) : ''}
  </div>`;
}
