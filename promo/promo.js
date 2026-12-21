// The playable 50/50 pairs and the small interactions on the promo page.
// Every play, percentage and BB gap below was copied from the app's own 50/50 answers
// (GTOpen for the preflop pair, postflop-solver for the others; 6-max, 100 BB, no rake).
{
  const pairs = [
    { scene: 'Before the flop. You’re in the cutoff and the first player raises to 2.5 BB.', pot: 4, said: '2.5 BB to call', plays: ['Fold', 'Raise to 7.5'], tables: [
      { hand: 'Ah 9d', changed: 1, best: 0, rate: 100, why: 'Fold. An early raiser starts with a strong range, and ace-nine is behind too much of it. Raising costs 2.65 BB more.' },
      { hand: 'Ah Qd', changed: 1, best: 1, rate: 99.6, why: 'Raise. The queen beats far more of the hands that keep playing. That’s worth 0.66 BB over folding.' }] },
    { scene: 'The river. You’re on the button and the big blind checks to you.', board: 'Ks 8s 3d 2c 5s', pot: 18, said: 'Big blind checks', plays: ['Check', 'Bet'], tables: [
      { hand: '8h 8d', changed: 1, best: 1, rate: 100, why: 'Bet. Three eights beats 91% of their hands, and plenty of worse pairs can call. Worth 4.47 BB over checking.' },
      { hand: '8h Ad', changed: 1, best: 0, rate: 100, why: 'Check. One pair of eights loses to 70% of their hands, so a bet mostly gets called by better.' }] },
    { scene: 'The turn. You’re in the cutoff facing a 5 BB bet from the big blind.', board: 'Qc 9h 4s Th', pot: 11.5, said: '5 BB to call', plays: ['Fold', 'Call'], tables: [
      { hand: '8h Jh', changed: 1, best: 1, rate: 100, why: 'Call. You already have a straight, with a flush draw on top. Calling is worth 8.93 BB over folding.' },
      { hand: '8h As', changed: 1, best: 0, rate: 100, why: 'Fold. You have ace-high and need a jack. The price is too high, with more betting still to come.' }] },
    { scene: 'The turn. You’re in the cutoff and the big blind checks to you.', board: 'Kd 9s 4s 2s', pot: 12, said: 'Big blind checks', plays: ['Check', 'Bet'], tables: [
      { hand: 'Kh Ts', changed: 1, best: 0, rate: 88.8, why: 'Check. Top pair with a flush draw looks like a bet, but 21% of their hands already beat you. It’s close: 0.09 BB.' },
      { hand: 'Kh Qs', changed: 1, best: 0, rate: 100, why: 'Check again. The better kicker and draw don’t change the play. Checking is worth 0.34 BB more.' }] },
  ];
  const suit = { s: '♠', h: '♥', d: '♦', c: '♣' };
  const name = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
  const card = (t, extra = '') => `<span class="card ${t[1]} ${extra}" role="img" aria-label="${t[0] === 'T' ? '10' : t[0]} of ${name[t[1]]}"><span>${t[0] === 'T' ? '10' : t[0]}</span><i>${suit[t[1]]}</i></span>`;
  for (const el of document.querySelectorAll('[data-cards]')) el.innerHTML = el.dataset.cards.split(' ').map((c) => card(c)).join('');
  const game = document.getElementById('game');
  let at = 0, picks = [null, null], right = 0, played = 0;

  const draw = () => {
    const p = pairs[at], done = picks.every((x) => x !== null);
    const hits = p.tables.filter((t, i) => t.best === picks[i]).length;
    const same = p.tables[0].best === p.tables[1].best;
    game.innerHTML = `<p class="scene"><span>${p.scene}</span><span>${played ? `${right} of ${played} right` : `Pair ${at + 1} of ${pairs.length}`}</span></p>
      <div class="tables">${p.tables.map((t, i) => `<div class="seat">
        <div class="felt"><span class="pot">Pot ${p.pot} BB</span>
          ${p.board ? `<div class="cards board">${p.board.split(' ').map((c) => card(c)).join('')}</div>` : ''}
          <span class="said">${p.said}</span>
          <div class="cards mine">${t.hand.split(' ').map((c, k) => card(c, k === t.changed ? 'new' : '')).join('')}</div></div>
        <div class="plays" role="group" aria-label="Table ${i + 1}">${p.plays.map((label, k) => `<button type="button" class="play${done && k === t.best ? ' right' : done && k === picks[i] ? ' wrong' : ''}" id="play-${i}-${k}" data-table="${i}" data-play="${k}" aria-pressed="${picks[i] === k}"${done ? ' disabled' : ''}>${label}${done && k === t.best ? ` · ${t.rate}%` : ''}</button>`).join('')}</div>
        ${done ? `<p class="why">${t.why}</p>` : ''}</div>`).join('')}</div>
      <div class="after"><p role="status">${done ? `${['Neither one this time.', 'One right.', 'Both right.'][hits]} ${same ? 'Same play at both tables.' : 'That one card changed the play.'}`
        : picks.some((x) => x !== null) ? 'Now the other table.' : 'Pick a play at each table.'}</p>
        ${done ? at < pairs.length - 1 ? '<button type="button" class="btn gold" id="next">Next pair</button>' : '<a class="btn gold" id="next" href="https://leakyaces.com/?room=fifty">Keep playing free</a>' : ''}</div>
      <p class="src">The percentage is how often the solver makes that play. BB means big blinds. Six players, 100 BB stacks, no rake, modeled ranges.</p>`;
  };
  game.addEventListener('click', (e) => {
    const b = e.target.closest('.play');
    if (b && !b.disabled) {
      picks[b.dataset.table] = Number(b.dataset.play);
      const done = picks.every((x) => x !== null);
      if (done) { played += 2; right += pairs[at].tables.filter((t, i) => t.best === picks[i]).length; }
      draw();
      document.getElementById(done ? 'next' : b.id).focus({ preventScroll: true });
    } else if (e.target.closest('button#next')) {
      at += 1; picks = [null, null]; draw();
      document.getElementById('play-0-0').focus({ preventScroll: true });
      const top = game.getBoundingClientRect().top;
      if (top < 0) game.scrollIntoView();
    }
  });
  draw();

  const ways = [
    ['A', 's', 'Full hand', 'Play from your first two cards to the showdown.', 'hand'],
    ['K', 'h', 'Preflop', 'One quick choice: play the hand or let it go.', 'preflop'],
    ['Q', 'd', 'Postflop', 'Skip to the flop and take it from there.', 'postflop'],
    ['J', 'c', '50/50', 'Two tables, one difference. Build a streak.', 'fifty'],
    ['5', 's', 'Daily 5', 'The same five hands for everyone, new each day.', 'daily&date=today'],
  ];
  document.getElementById('ways-list').innerHTML = ways.map(([r, s, title, text, room]) =>
    `<a class="way ${s}" href="https://leakyaces.com/?room=${room.replace('&', '&amp;')}"><span aria-hidden="true">${r}</span><i aria-hidden="true">${suit[s]}</i><b>${title}</b><small>${text}</small></a>`).join('');

  const looks = document.querySelector('.looks');
  for (const look of ['classic', 'neon']) document.getElementById(`look-${look}`).addEventListener('click', () => {
    looks.dataset.look = look;
    for (const l of ['classic', 'neon']) document.getElementById(`look-${l}`).setAttribute('aria-pressed', String(l === look));
  });
}
