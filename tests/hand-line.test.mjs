import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSpotFromGraphNode } from '../src/knowledge-graph.js';
import { createSpot } from '../src/game.js';
import { dailyActionLog, buildDailySpot, DAILY_PUZZLE_BANK } from '../src/daily-puzzles.js';
import { pairHistory, renderHandLine, studyLine } from '../src/hand-line.js';
import { analysisVerdict, gradeReason, sizeLine } from '../src/verdict.js';
import { calculateStrategy, evaluateCustomSizing } from '../src/strategy.js';

test('50/50 shows each opener and counts the posted BB once', () => {
  const a = buildSpotFromGraphNode('pf-bb-defend');
  const b = { ...a, opponentPosition: 'HJ' };
  const html = pairHistory({ tables: [{ spot: a }, { spot: b }] });
  assert.match(html, /Table 1.*BTN<\/b> raise <em>2\.5<\/em>.*Table 2.*HJ<\/b> raise <em>2\.5<\/em>/s);
  assert.equal(html.match(/1\.5 BB to call/g).length, 2);
  assert.equal(dailyActionLog(a).at(-1).pot, a.pot);
  const fourBet = buildSpotFromGraphNode('pf-4bet-oop');
  const line = renderHandLine(dailyActionLog(fourBet), { spot: fourBet });
  assert.match(line, /You<\/b> raise <em>2\.5<\/em>.*BTN<\/b> 3-bet <em>7\.5<\/em>.*5 BB to call/s);
});

test('card-only pairs share a single history with the runout, opening pots, and price', () => {
  const spot = createSpot('river-bluff-catch');
  const html = pairHistory({ tables: [{ spot }, { spot: { ...spot, heroCards: ['Ac', 'Qh'] } }] });
  assert.equal(html.match(/class="hl-street"/g).length, 4);
  assert.match(html, /estimated from the pot/);
  assert.match(html, /Pre.*Flop.*Q♦.*Turn.*9♠.*River.*3♣.*22<\/span>.*bet <em>17<\/em>.*Pot 39 BB.*17 BB to call/s);
});

test('all reconstructed Daily histories reconcile contributions and street pots', () => {
  for (const puzzle of DAILY_PUZZLE_BANK) {
    const spot = buildDailySpot(puzzle);
    let pot = 1.5;
    for (const event of dailyActionLog(spot)) {
      pot += event.amount ?? 0;
      assert.ok(Math.abs(event.pot - pot) < .011, puzzle.id);
    }
    assert.ok(Math.abs(pot - spot.pot) < .011, puzzle.id);
  }
});

test('logged raises use the total and calls use the added chips, without unseen streets', () => {
  const html = renderHandLine([
    { street: 'preflop', position: 'BB', isHero: true, type: 'raise', label: '3-bet 10', amount: 9 },
    { street: 'preflop', position: 'BTN', type: 'call', label: 'Call', amount: 7.5 },
  ]);
  assert.match(html, /You<\/b> 3-bet <em>10<\/em>.*BTN<\/b> call <em>7\.5<\/em>/s);
  assert.doesNotMatch(html, /Flop|Turn|River/);
  const imported = studyLine({ ...createSpot('river-thin-value'), importedDecision: true, description: 'invented action' });
  assert.match(imported, /Partial history/);
  assert.doesNotMatch(imported, /invented action/);
});

test('analysis shows individual frequencies and EVs even when a slider grades all bets together', () => {
  const spot = createSpot('flop-wet-cbet');
  const result = calculateStrategy(spot, null, { group: 'bet' });
  const action = result.actions.at(-1);
  result.sizingMeta = { size: 4.77 };
  const html = analysisVerdict({ spot, result, action, best: action, tone: 'good' });
  assert.equal(html.match(/class="action-row /g).length, result.sizeActions.length + 1, 'every solved size, plus the size that was entered');
  assert.match(html, /Frequency.*EV \(BB\).*Check.*Bet [\d.]+ BB.*Bet [\d.]+ BB.*All-in/s);
  assert.match(html, /action-chosen.*Bet 4\.77 BB/s);
});

test('blind-defense sizing labels and play breakdown use the full raise to', () => {
  const spot = buildSpotFromGraphNode('pf-bb-defend');
  const raw = evaluateCustomSizing(spot, 9);
  assert.equal(raw.actions.at(-1).label, 'Raise to 10 BB');
  const result = { ...raw, ...raw.actionLevel };
  const action = result.actions.at(-1);
  const html = analysisVerdict({ spot, result, action, best: action, tone: 'good' });
  assert.match(html, /action-chosen.*Raise to 10 BB/s);
  assert.doesNotMatch(html, /Raise to 9 BB/);
});

test('a correct minority play is distinguished from the more common alternative', () => {
  const spot = buildSpotFromGraphNode('pf-bb-defend');
  const best = { id: 'fold', label: 'Fold', frequency: 66.9, ev: 0 };
  const action = { id: 'call', label: 'Call', frequency: 33.1, ev: -0.04, size: 1.5 };
  const html = analysisVerdict({ spot, result: { actions: [best, action] }, action, best, tone: 'good', loss: .04 });
  assert.match(html, /You chose Call.*Correct.*Most used.*Fold · 66.9%/s);
  // The cue links poker terms (EV) to the glossary, so read it as plain text.
  assert.match(html.replace(/<[^>]+>/g, ''), /only 0.04 BB below the best EV/);
  assert.match(html, /class="gl-term" data-gloss="EV"/);
});

test('a correct minority play states its real EV gap, and none when it has the best EV (double-check #5)', () => {
  const spot = buildSpotFromGraphNode('pf-bb-defend');
  const best = { id: 'fold', label: 'Fold', frequency: 66.9, ev: 0 };
  const action = { id: 'call', label: 'Call', frequency: 33.1, ev: 0, size: 1.5 };
  const html = analysisVerdict({ spot, result: { actions: [best, action] }, action, best, tone: 'good', loss: 0 });
  assert.match(html.replace(/<[^>]+>/g, ''), /ties the best EV/);
  assert.doesNotMatch(html, /0\.04 BB/);
  assert.match(gradeReason({ tone: 'good', action: { ...action, frequency: 20 }, best, loss: 0.03 }), /Only 0.03 BB below the best EV/);
});

test('the brief verdict draws named cards as tiles and links poker terms, like Say more', () => {
  const spot = buildSpotFromGraphNode('pf-bb-defend');
  const best = { id: 'fold', label: 'Fold', frequency: 66.9, ev: 0 };
  const action = { id: 'call', label: 'Call', frequency: 33.1, ev: -0.04, size: 1.5 };
  const html = analysisVerdict({ spot, result: { actions: [best, action] }, action, best, tone: 'good', loss: .04 });
  const cue = html.match(/<p>(.*?)<\/p>\s*<\/section>/s)[1];
  assert.match(cue, /gl-term/);
  const named = analysisVerdict({ spot: { ...spot, street: 'flop', board: ['Ks', '7d', '2c'], heroCards: ['Ah', 'Kd'] },
    result: { actions: [{ id: 'check', label: 'Check', frequency: 80 }] }, action: { id: 'check', label: 'Check', frequency: 80 },
    best: { id: 'check', label: 'Check', frequency: 80 }, tone: 'good' });
  const text = named.match(/<p>(.*?)<\/p>\s*<\/section>/s)[1];
  assert.match(text, /aria-label="king of spades, seven of diamonds, two of clubs"/);
  assert.match(text, /data-gloss="top pair"/);
});

test('a bet\'s size is told in one sentence of the analysis text, only when the size was graded', () => {
  const flop = { ...createSpot('flop-wet-cbet'), toCall: 0 };
  const line = (size, over = {}) => sizeLine({ spot: flop, tone: 'good', sizeGraded: true, ...over,
    result: { sizingMeta: { size, evDiffVsOptimal: -0.3 }, sizingGuide: { bestSize: 4, best: { min: 3.5, max: 4.5 }, fine: { min: 3, max: 6 } } } });
  assert.equal(line(4), 'Your bet of 4 BB is the best size.');
  assert.equal(line(4.4), 'Your bet of 4.4 BB is as good as the best size, about 4 BB.');
  assert.equal(line(5.5), 'Your bet of 5.5 BB is a fine size and costs about 0.3 BB; the best is about 4 BB.');
  assert.equal(line(12), 'Your bet of 12 BB is too big and costs about 0.3 BB; the best size is about 4 BB.');
  assert.match(line(2), /too small/);
  assert.equal(line(12, { tone: 'miss' }), '');
  assert.equal(line(12, { sizeGraded: false }), '');
});
