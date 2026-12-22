// The four 50/50 pairs on the promo page. tests/promo-pairs.test.mjs re-solves every table from the
// app's own packs and fails if a play, a percentage, a price or a BB gap below no longer matches.
// (GTOpen before the flop, postflop-solver after it; 6-max, 100 BB, no rake.)
globalThis.PROMO_PAIRS = [
  { scene: 'You’re in the big blind with king-five offsuit. The raise is the same, but it comes from a different seat. Everyone else folds.', plays: ['Fold', 'Call'], tables: [
    { fact: 'UTG opens 2.5', pot: 4, said: '1.5 BB to call', hand: 'Kd 5c', best: 0, rate: 96.2, gap: 0.09, why: 'Fold. The first player to act opens only strong hands, about 18% of them. Calling loses 0.09 BB.' },
    { fact: 'The button opens 2.5', pot: 4, said: '1.5 BB to call', hand: 'Kd 5c', best: 1, rate: 99.8, gap: 0.32, why: 'Call. The button opens about 39% of hands, twice as many. Against those, the same call makes 0.32 BB.' }] },
  { scene: 'The turn. You’re in the cutoff with top pair and a flush draw, and the big blind checks to you.', board: 'Kd 9s 4s 2s', plays: ['Check', 'Bet'], tables: [
    { fact: 'You hold K♥ 10♠', pot: 12, said: 'Big blind checks', hand: 'Kh Ts', changed: 1, best: 0, rate: 88.8, gap: 0.09, why: 'Check. It looks like a bet, but it’s close: checking is worth 0.09 BB more.' },
    { fact: 'You hold K♥ Q♠', pot: 12, said: 'Big blind checks', hand: 'Kh Qs', changed: 1, best: 0, rate: 100, gap: 0.34, why: 'Check again. The better kicker and draw don’t change the play. Checking is worth 0.34 BB more.' }] },
  { scene: 'The river. You’re in the cutoff with top pair, and the big blind bets into you.', board: 'Ks 8h 4c 6d 2s', plays: ['Fold', 'Call'], tables: [
    { fact: 'You bet flop · Turn checked', pot: 18.3, said: '7.5 BB to call', hand: 'Kc 9c', best: 1, rate: 100, gap: 2.83, why: 'Call. You need to win 29% of the time, and this line leaves plenty of hands you beat. Calling makes 2.83 BB.' },
    { fact: 'Flop checked · You bet turn', pot: 18.3, said: '7.5 BB to call', hand: 'Kc 9c', best: 0, rate: 100, gap: 1.95, why: 'Fold. Same cards, same price. After this line, 71% of their bets are two pair or better. Calling loses 1.95 BB.' }] },
  { scene: 'You’re in the big blind with ten-seven offsuit, and the button raises to 2.5 BB.', plays: ['Fold', 'Call'], tables: [
    { fact: 'The small blind folds', pot: 4, said: '1.5 BB to call', hand: 'Td 7c', best: 0, rate: 98.9, gap: 0.26, why: 'Fold. You pay 1.5 to win 4, and this hand can’t make up the difference. Calling loses 0.26 BB.' },
    { fact: 'The small blind calls', pot: 6, said: '1.5 BB to call', hand: 'Td 7c', best: 1, rate: 97.7, gap: 0.23, why: 'Call. One more player puts 2 BB more in the pot, so the same call only has to win 20% instead of 27%. It makes 0.23 BB.' }] },
];
