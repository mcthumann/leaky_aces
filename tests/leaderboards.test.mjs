import test from 'node:test';
import assert from 'node:assert/strict';
import { applyStreak, createArtifactBoards, emptyStreaks, rankRows, streakPoints } from '../src/leaderboards.js';

const pre = { street: 'preflop' };
const flop = { street: 'flop' };

test('a Correct action scores 1, plus 2 for a best-zone size or 1 for a fine-zone size', () => {
  assert.equal(streakPoints({ tone: 'good', spot: pre }), 1);
  assert.equal(streakPoints({ tone: 'good', sizeGraded: true, sizeTone: 'good' }), 3);
  assert.equal(streakPoints({ tone: 'good', sizeGraded: true, sizeTone: 'mixed' }), 2);
  assert.equal(streakPoints({ tone: 'good', sizeGraded: true, sizeTone: 'miss' }), 1);
});

test('anything below Correct ends the streak; decisions outside the model are ignored', () => {
  assert.equal(streakPoints({ tone: 'mixed' }), 0);
  assert.equal(streakPoints({ tone: 'miss' }), 0);
  assert.equal(streakPoints({ tone: 'ungraded' }), null);
  assert.equal(applyStreak(emptyStreaks(), { tone: 'ungraded', spot: pre }), null);
});

test('preflop and postflop streaks run and keep their bests separately', () => {
  let s = emptyStreaks();
  s = applyStreak(s, { tone: 'good', spot: pre, sizeGraded: true, sizeTone: 'good' }).streaks;
  s = applyStreak(s, { tone: 'good', spot: flop }).streaks;
  s = applyStreak(s, { tone: 'good', spot: pre }).streaks;
  assert.deepEqual(s, { preflop: { run: 4, best: 4 }, postflop: { run: 1, best: 1 } });
  const broken = applyStreak(s, { tone: 'mixed', spot: pre });
  assert.equal(broken.lost, 4);
  assert.deepEqual(broken.streaks.preflop, { run: 0, best: 4 });
  assert.deepEqual(broken.streaks.postflop, { run: 1, best: 1 });
});

test('boards rank by score, then lower EV loss, then the earlier result', () => {
  const { rows, mine, total } = rankRows([
    { id: 'a', score: 10, at: 2 }, { id: 'b', score: 12, at: 5 }, { id: 'c', score: 10, at: 1 },
  ], 'a');
  assert.deepEqual(rows.map((r) => r.id), ['b', 'c', 'a']);
  assert.equal(mine.rank, 3);
  assert.equal(total, 3);
});

function fakeHost(meId, store = new Map()) {
  const snap = (id, body) => ({ id, exists: body !== undefined, data: () => body, metadata: { fromCache: false } });
  const db = {
    doc: (path) => ({
      get: async () => snap(path.split('/').pop(), store.get(path)),
      set: async (body) => { store.set(path, structuredClone(body)); },
    }),
    collection: (name) => ({
      limit: () => ({
        get: async () => ({ docs: [...store].filter(([k]) => k.startsWith(`${name}/`)).map(([k, v]) => snap(k.split('/').pop(), v)) }),
      }),
    }),
  };
  const user = { id: async () => meId, profiles: async (ids) => Object.fromEntries(ids.map((id) => [id, { name: id.toUpperCase() }])) };
  return { store, host: { claude: { use: async (name) => (name === 'db' ? db : name === 'user' ? user : null) } } };
}

test('artifact boards keep each player’s best and one Daily run per day', async () => {
  const { store, host } = fakeHost('me');
  store.set('players/rival', { preflop: 9, daily: { '2026-12-11': { points: 700, evLoss: 1, at: 1 } } });
  const boards = createArtifactBoards(host.claude ? host : null);
  assert.equal(await boards.submitStreak('preflop', 12), true);
  assert.equal(await boards.submitStreak('preflop', 5), false);
  assert.equal(store.get('players/me').preflop, 12);
  const pre = await boards.streakBoard('preflop');
  assert.deepEqual(pre.rows.map((r) => [r.name, r.score, r.me]), [['ME', 12, true], ['RIVAL', 9, false]]);

  assert.equal(await boards.submitDaily({ date: '2026-12-11', totalPoints: 820, totalEvLoss: 0.5, elapsedMs: 9 }), true);
  assert.equal(await boards.submitDaily({ date: '2026-12-11', totalPoints: 1000, totalEvLoss: 0, elapsedMs: 9 }), false);
  const day = await boards.dailyBoard('2026-12-11');
  assert.deepEqual(day.rows.map((r) => [r.id, r.score]), [['me', 820], ['rival', 700]]);
  assert.equal(day.mine.rank, 1);
  assert.equal(store.get('players/me').preflop, 12, 'a Daily run keeps the streak best');
});

test('without the artifact store the boards report unavailable', async () => {
  const boards = createArtifactBoards({});
  assert.equal(await boards.available(), false);
  await assert.rejects(boards.streakBoard('preflop'));
});

test('the 50/50 best streak has its own board', async () => {
  const { store, host } = fakeHost('me');
  const boards = createArtifactBoards(host);
  assert.equal(await boards.submitStreak('fifty', 4), true);
  assert.equal(await boards.submitStreak('bogus', 4), false);
  assert.equal(store.get('players/me').fifty, 4);
  const board = await boards.streakBoard('fifty');
  assert.deepEqual(board.rows.map((r) => [r.id, r.score]), [['me', 4]]);
});

test('the Leaderboard tab shows a podium, your row, and the points to pass the next player', async () => {
  const { leaderboardPageHtml } = await import('../src/leaderboards-ui.js');
  const rows = [
    { id: 'a', name: 'Ace', score: 40, rank: 1 }, { id: 'b', name: 'Bo', score: 31, rank: 2 },
    { id: 'c', name: 'Cy', score: 20, rank: 3 }, { id: 'd', name: 'Di', score: 12, rank: 4 },
  ];
  const html = leaderboardPageHtml({
    tab: 'preflop',
    boards: { preflop: { status: 'ready', rows, mine: { id: 'me', name: 'Cole', score: 9, rank: 6, me: true }, total: 9 } },
    tiles: { preflop: { value: 9, rank: 6, live: true } },
    daily: { number: 10, done: false, started: false, points: 0, maxPoints: 1000 },
    climb: 2,
  });
  assert.match(html, /lb-podium/);
  assert.match(html, /lb-row is-me is-detached is-climb/);
  assert.match(html, /\+4 to #4<\/span>/, 'needs 12 - 9 + 1 = 4 to pass #4');
  assert.match(html, /▲2/);
  assert.match(html, /data-board-tab="fifty"/);
  assert.doesNotMatch(html, /undefined|NaN/);
  const daily = leaderboardPageHtml({ tab: 'daily', boards: {}, tiles: {}, daily: { number: 10, done: false, started: true } });
  assert.match(daily, /data-command="daily-play"[^>]*>[\s\S]*Finish Daily #10/);
});

test('boards list the top 10, then your row with your real place', async () => {
  const { boardListHtml } = await import('../src/leaderboards-ui.js');
  const rows = Array.from({ length: 25 }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, score: 100 - i, rank: i + 1 }));
  const html = boardListHtml({ status: 'ready', rows, mine: { id: 'me', name: 'Cole', score: 70, rank: 25, me: true }, total: 30 });
  assert.match(html, />10<\/span>/);
  assert.doesNotMatch(html, />11<\/span>/);
  assert.match(html, /is-me is-detached[\s\S]*>25<\/span>/);
});

test('50/50 has a local goal offline and a reachable rank target on a shared board', async () => {
  const { leaderboardPageHtml } = await import('../src/leaderboards-ui.js');
  const render = (fifty) => leaderboardPageHtml({
    tab: 'fifty', boards: { fifty }, tiles: { fifty: { value: 4, current: 2 } }, daily: {},
  });
  const offline = render({ status: 'unavailable' });
  assert.match(offline, /Current 2 · Best 4/);
  assert.match(offline, /Aim for 5 perfect pairs/);
  assert.match(offline, /data-mode="fifty"/);
  const board = render({ status: 'ready', mine: { rank: 3, score: 6, me: true }, rows: [
    { rank: 1, score: 12 }, { rank: 2, score: 8 },
  ] });
  assert.match(board, /Current 2 · Best 6/);
  assert.match(board, /Reach 9 to pass #2/);
});
