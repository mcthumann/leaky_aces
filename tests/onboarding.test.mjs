import assert from 'node:assert/strict';
import test from 'node:test';
import { onboardingSources, renderAccountPanel, renderLookPreview, renderOnboarding, toggleOnboardingSource } from '../src/onboarding.js';

test('keeps legacy choices and lets players pick several rooms or replace them with no experience', () => {
  const legacy = { source: 'pokerstars' };
  assert.deepEqual(onboardingSources(legacy), ['pokerstars']);
  const sources = toggleOnboardingSource(legacy, 'ggpoker', true);
  assert.deepEqual(sources, ['pokerstars', 'ggpoker']);
  assert.deepEqual(toggleOnboardingSource({ sources }, 'pokerstars', false), ['ggpoker']);
  assert.deepEqual(toggleOnboardingSource({ sources }, 'none', true), ['none']);
  assert.deepEqual(toggleOnboardingSource({ sources: ['none'] }, 'live', true), ['live']);
  assert.deepEqual(onboardingSources({ ...legacy, sources: [] }), []);
});

test('keeps every selected guide and the file chooser available after an import', () => {
  const html = renderOnboarding({
    stage: 'source',
    preferences: { sources: ['pokerstars', 'ggpoker'] },
    hands: [{ site: 'PokerStars' }, { site: 'PokerStars' }, { site: 'GGPoker' }],
    activeGuide: 'ggpoker',
  });
  assert.match(html, /data-onboarding-source="pokerstars" checked/);
  assert.match(html, /data-setup-guide="pokerstars"/);
  assert.match(html, /data-setup-guide="ggpoker" open/);
  assert.match(html, /3 hands imported/);
  assert.match(html, /PokerStars · 2/);
  assert.match(html, /GGPoker · 1/);
  assert.match(html, /Add more hand history files/);
  assert.match(html, /View my profile/);
  assert.ok(html.indexOf('Add more hand history files') < html.indexOf('Where have you played?'));
  assert.ok(html.indexOf('View my profile') < html.indexOf('Where have you played?'));
});

test('first launch asks for experience first, then offers a direct 50/50 start', () => {
  const html = renderOnboarding({ stage: 'level', preferences: {}, hands: [] });
  assert.match(html, /data-onboarding-level=[\s\S]+data-mode="fifty"/);
  assert.match(html, /data-command="onboarding-practice"/);
});

test('the welcome screen offers both looks before the experience choice', () => {
  const html = renderOnboarding({ stage: 'level', preferences: {}, hands: [] });
  assert.match(html, /Pick your look[\s\S]+value="classic"[^>]+checked[\s\S]+value="neon"[\s\S]+data-onboarding-level="new"/);
  assert.equal((html.match(/data-theme-setting/g) ?? []).length, 2);
});

test('a new player without hands sees a ready-to-play screen until they tick an online room', () => {
  const fresh = renderOnboarding({ stage: 'source', preferences: { skillLevel: 'new', sources: ['live'] }, hands: [] });
  assert.match(fresh, /You’re ready to play[\s\S]+data-command="onboarding-practice"[\s\S]+data-command="basics-start"/);
  assert.doesNotMatch(fresh, /hand-history-input/);
  const online = renderOnboarding({ stage: 'source', preferences: { skillLevel: 'new', sources: ['pokerstars'] }, hands: [] });
  assert.match(online, /Find your hand histories[\s\S]+hand-history-input/);
});

test('the look preview draws a real table and offers the other look', () => {
  const html = renderLookPreview('neon');
  assert.match(html, /<dialog[^>]+id="look-preview"/);
  assert.match(html, /This is Neon/);
  assert.match(html, /class="poker-table seats-6/);
  assert.match(html, /data-command="look-preview-switch" data-look="classic"[^>]*>See Classic/);
  assert.match(html, /Use Neon/);
});

test('sign-in only says the password is optional for a username this device created', () => {
  const base = { provider: 'supabase', status: 'ready', user: null, authMode: 'signin' };
  const none = renderAccountPanel({ account: { ...base, deviceLogins: [], login: 'chris' } });
  assert.match(none, /Enter your username and the password you set/);
  assert.match(none, /placeholder="Your password"/);
  assert.doesNotMatch(none, /Not needed on this device|username is enough/);
  const known = renderAccountPanel({ account: { ...base, deviceLogins: ['chris'], login: 'Chris' } });
  assert.match(known, /This device remembers <strong>chris<\/strong>/);
  assert.match(known, /placeholder="Not needed on this device" data-device-logins="chris"/);
  const other = renderAccountPanel({ account: { ...base, deviceLogins: ['chris'], login: 'dana' } });
  assert.match(other, /placeholder="Your password"/);
});

test('a guest on a build with accounts always gets sign-up, even if loading the account failed', () => {
  const failed = renderAccountPanel({ account: { provider: 'supabase', status: 'unavailable', user: null, authMode: 'signup', deviceLogins: [] } });
  assert.match(failed, /Pick a username[\s\S]+Create account/);
  assert.doesNotMatch(failed, /Guest mode/);
  assert.match(renderAccountPanel({ account: { provider: 'guest', status: 'ready', user: null } }), /Guest mode/);
});
