import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_URL, challengeMessage, shareChallenge, shareLinks } from '../src/share.js';

test('generic invites open the 50/50 room directly', () => {
  const text = challengeMessage();
  assert.ok(text.endsWith(APP_URL + '?room=fifty'));
});

test('the Daily challenge carries the date, day number and score without the hands', () => {
  const text = challengeMessage({ daily: { date: '2027-01-11', number: 42, points: 31, maxPoints: 50, hands: ['AsKs'] } });
  assert.match(text, /31\/50 on Leaky Aces Daily #42/);
  assert.match(text, /\?room=daily&date=2027-01-11#vs=31$/);
  assert.doesNotMatch(text, /AsKs|♠|♥|♦|♣/);
});

test('fallback links put the message in Messages, WhatsApp and email', () => {
  const links = shareLinks('hi there');
  assert.deepEqual(links.map((l) => l.id), ['sms', 'whatsapp', 'email']);
  assert.equal(links[0].href, 'sms:?&body=hi%20there');
  assert.equal(links[1].href, 'https://wa.me/?text=hi%20there');
});

test('phones use the native share sheet with the message text', async () => {
  let shared = null;
  const doc = { defaultView: { navigator: { share: async (data) => { shared = data; } }, matchMedia: () => ({ matches: true }) } };
  assert.equal(await shareChallenge({}, doc), 'shared');
  assert.equal(shared.text + '\n' + shared.url, challengeMessage());
});

test('closing the share sheet does not open the fallback panel', async () => {
  const doc = { defaultView: { navigator: { share: async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); } }, matchMedia: () => ({ matches: true }) } };
  assert.equal(await shareChallenge({}, doc), 'dismissed');
});

test('50/50 invites and replies point at the exact drill without attaching account or hand data', () => {
  const pair = { code: '1.turn.first.second.13.pack', right: 2, tag: 'abc', hands: ['AsKs'], handle: 'Hero' };
  const text = challengeMessage({ pair });
  assert.ok(text.endsWith(APP_URL + '?room=fifty&pair=' + pair.code + '#vs=abc'));
  assert.doesNotMatch(text, /2 of 2|2\/2/, 'the first message asks the question and keeps the score hidden');
  assert.match(challengeMessage({ pair: { ...pair, question: 'Would you defend K5o against both opens?' } }), /^Would you defend K5o against both opens\? My picks stay hidden/);
  assert.doesNotMatch(text, /AsKs|Hero/);
  assert.match(challengeMessage({ pair: { ...pair, reply: true } }), /2 of 2 decisions[^]*#reply=abc$/);
});
