import test from 'node:test';
import assert from 'node:assert/strict';
import { sizeConvention, sizeReason } from '../src/sizing-teach.js';

const open = { street: 'preflop', spotType: 'rfi', heroPosition: 'CO', toCall: 1, heroCommitted: 0, pot: 1.5, board: [] };
const threeBet = { street: 'preflop', spotType: 'blind-defense', heroPosition: 'BB', toCall: 1.5, heroCommitted: 1, pot: 4, board: [] };
const flop = { street: 'flop', heroPosition: 'BTN', toCall: 0, pot: 6, board: ['Qd', '7s', '2c'] };

test('before acting the sizer names the usual sizes, never this spot\'s number', () => {
  assert.match(sizeConvention(open), /2 to 3 BB/);
  assert.match(sizeConvention(threeBet), /3 times[\s\S]+4 times/);
  assert.match(sizeConvention(flop), /third of the pot[\s\S]+three quarters/);
  assert.match(sizeConvention({ ...flop, toCall: 2, pot: 8 }), /3 times the bet/);
});

test('after acting the review says why the best size is the size', () => {
  assert.match(sizeReason(open, 2.5, 0), /small open \(2.5 BB\)/i);
  assert.match(sizeReason(threeBet, 9, 1), /3-bet to 10 BB is about 4 times the open[\s\S]+out of position/);
  assert.match(sizeReason(flop, 2, 0), /small bet \(33% of the pot\)/i);
  assert.match(sizeReason(flop, 4.5, 0), /big bet \(75% of the pot\)/i);
  assert.equal(sizeReason(flop, 0), '');
});
