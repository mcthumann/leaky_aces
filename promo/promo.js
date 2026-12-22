// The playable 50/50 pairs (pairs.js) and the small interactions on the promo page.
{
  const pairs = globalThis.PROMO_PAIRS;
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
    game.innerHTML = `<p class="scene"><span>${p.scene}</span><span>${played ? `${right} of ${played} decisions right` : `Pair ${at + 1} of ${pairs.length}`}</span></p>
      <div class="tables">${p.tables.map((t, i) => `<div class="seat">
        <p class="fact"><b>${i + 1}</b> <mark>${t.fact}</mark></p>
        <div class="felt"><span class="pot">Pot ${t.pot} BB</span>
          ${p.board ? `<div class="cards board">${p.board.split(' ').map((c) => card(c)).join('')}</div>` : ''}
          <span class="said">${t.said}</span>
          <div class="cards mine">${t.hand.split(' ').map((c, k) => card(c, k === t.changed ? 'new' : '')).join('')}</div></div>
        <div class="plays" role="group" aria-label="Table ${i + 1}">${p.plays.map((label, k) => `<button type="button" class="play${done && k === t.best ? ' right' : done && k === picks[i] ? ' wrong' : ''}" id="play-${i}-${k}" data-table="${i}" data-play="${k}" aria-pressed="${picks[i] === k}"${done ? ' disabled' : ''}>${label}${done && k === t.best ? ` · ${t.rate}%` : ''}</button>`).join('')}</div>
        ${done ? `<p class="why">${t.why}</p>` : ''}</div>`).join('')}</div>
      <div class="after"><p role="status">${done ? `${['Neither one this time.', 'One right.', 'Both right.'][hits]} ${same ? 'Same play at both tables.' : 'That one detail changed the play.'}`
        : picks.some((x) => x !== null) ? 'Now the other table.' : 'Pick a play at each table.'}</p>
        ${done ? at < pairs.length - 1 ? '<button type="button" class="btn gold" id="next">Next pair</button>' : '<span class="row"><a class="btn gold" id="next" href="https://leakyaces.com/?room=fifty">Play another 50/50</a><a class="btn ghost" href="https://leakyaces.com/?room=hand">Deal a full hand</a></span>' : ''}</div>
      <p class="src">You’re comparing two plays; the solver had more to choose from. The percentage is how often it makes that play. BB means big blinds. Six players, 100 BB stacks, no rake, modeled ranges.</p>`;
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
