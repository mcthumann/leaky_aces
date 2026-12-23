// The hands that beat you and the hands you beat, listed by name under the write-up: the opponent's
// hands at this decision (spot-facts.js vsHand), grouped by kind with the most common first.
// Only drawn when the solve gave the opponent's range, so every hand listed was measured.
import { safe } from './ui.js';
import { factsFor } from './spot-facts.js';
import { inTen, kindLabel } from './fact-lines.js';
import { cardTiles } from './card-tiles.js';

const ROWS = 4;
// "77" alone could be any number in a sentence; "7-7" is always drawn as a pair of tiles.
const tiles = (hand) => cardTiles(safe(hand.replace(/^([2-9])\1$/, '$1-$1')));

function side(name, title, share, of, groups, heroKind) {
  const rows = (share < 0.001 ? [] : groups).slice(0, ROWS).map((g) => `<div><dt>${safe(kindLabel(g.kind, name, heroKind))}</dt>
      <dd>${g.hands.map(tiles).join('')}${g.more ? `<small>+${g.more} more</small>` : ''}</dd></div>`).join('');
  return `<section class="hand-side ${name === 'beatsYou' ? 'is-beats' : 'is-loses'}">
    <h3>${title} <small>${inTen(share)} of ${of}</small></h3>
    ${rows ? `<dl>${rows}</dl>` : ''}
  </section>`;
}

/** HTML for both lists, or '' preflop and when the opponent's hands were not solved. */
export function handLists(spot, result) {
  const facts = factsFor(spot, result);
  const vs = facts?.vsHand;
  if (!vs) return '';
  const of = `${spot.opponentPosition ? `${safe(spot.opponentPosition)}’s` : 'their'} ${(spot.toCall ?? 0) > 0 ? 'betting ' : ''}hands`;
  return `<div class="hand-lists">
    ${side('beatsYou', 'Hands that beat you', vs.better, of, vs.beatsYou, facts.heroKind)}
    ${side('youBeat', 'Hands you beat', vs.worse, of, vs.youBeat, facts.heroKind)}
    ${vs.tie >= 0.02 ? `<section class="hand-side is-ties"><h3>Hands that tie you <small>${inTen(vs.tie)} of ${of}</small></h3>
      <dl><dd>${vs.tieExamples.map(tiles).join('')}</dd></dl></section>` : ''}
  </div>`;
}
