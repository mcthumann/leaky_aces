import assert from 'node:assert/strict';
import test from 'node:test';
import { pagesAccountConfig } from '../scripts/pages-accounts.mjs';
import { moveGuestProgress, rememberLogin, rememberedLogin, accountReturnUrl, accountErrorMessage, createSupabaseAccountClient, loginEmailFor } from '../src/supabase-account.js';
import { renderAccountPanel } from '../src/onboarding.js';

const url = 'https://rangelab-example.supabase.co';
const key = 'sb_publishable_example';
const env = { RANGELAB_SUPABASE_URL: url, RANGELAB_SUPABASE_PUBLISHABLE_KEY: key };

test('Pages builds as a standalone guest site and only embeds publishable Supabase keys', () => {
  assert.deepEqual(pagesAccountConfig({}), { provider: 'guest' });
  assert.deepEqual(pagesAccountConfig({ ...env, RANGELAB_ACCOUNTS_ENABLED: 'false' }), { provider: 'guest' });
  assert.deepEqual(pagesAccountConfig(env), { provider: 'supabase', url, key, email: true, google: false });
  assert.throws(() => pagesAccountConfig({ RANGELAB_SUPABASE_URL: url }), /sb_publishable_/);
  assert.throws(() => pagesAccountConfig({ ...env, RANGELAB_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_example' }), /sb_publishable_/);
  assert.throws(() => pagesAccountConfig({ ...env, RANGELAB_SUPABASE_URL: `${url}/extra` }), /HTTPS project URL/);
  assert.throws(() => pagesAccountConfig({ ...env, RANGELAB_EMAIL_SIGN_IN: 'false' }), /sign-in method/);
});

test('profile returns stay on the original host and path for either public URL', () => {
  for (const origin of ['https://mcthumann.github.io/leaky_aces/', 'https://leakyaces.com/']) {
    assert.equal(accountReturnUrl(origin + 'index.html?room=daily#vs=500'), origin + '?room=profile');
  }
});

test('accounts are a username and password, mapped to an address that never receives mail', async () => {
  assert.equal(loginEmailFor('RiverShark'), 'rivershark@players.rangelab.invalid');
  assert.equal(loginEmailFor(' Reader@Example.com '), 'reader@example.com');
  const calls = [];
  const db = {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      signUp: async (options) => { calls.push(['signup', options]); return { data: { user: { id: 'u1', identities: [{}] }, session: {} } }; },
      signInWithPassword: async (options) => { calls.push(['signin', options]); return { data: {} }; },
      signInWithOAuth: async (options) => { calls.push(['google', options]); return {}; },
    },
    rpc: async (method, body) => { calls.push([method, body]); return { data: body.next_handle }; },
  };
  const config = pagesAccountConfig({ ...env, RANGELAB_GOOGLE_SIGN_IN: 'true' });
  const client = createSupabaseAccountClient(config, async () => (project, publishableKey, options) => {
    assert.equal(project, url);
    assert.equal(publishableKey, key);
    assert.equal(options.auth.flowType, 'pkce');
    return db;
  });
  const origin = 'https://mcthumann.github.io/leaky_aces/';
  assert.deepEqual(await client.getAccount(), { user: null, preferences: {} });
  await client.signUp('RiverShark', 'long-enough');
  await client.signInPassword('rivershark', 'long-enough');
  await client.signInGoogle(`${origin}index.html?room=preflop`);
  await assert.rejects(client.signUp('no', 'long-enough'), /3–20 letters/);
  assert.deepEqual(calls, [
    ['signup', { email: 'rivershark@players.rangelab.invalid', password: 'long-enough', options: { data: { username: 'RiverShark' } } }],
    ['rangelab_save_daily_handle', { expected_account: 'u1', next_handle: 'RiverShark' }],
    ['signin', { email: 'rivershark@players.rangelab.invalid', password: 'long-enough' }],
    ['google', { provider: 'google', options: { redirectTo: `${origin}?room=profile` } }],
  ]);
});

test('a username alone makes an account, and this device signs back in without a password', async () => {
  const calls = [];
  const db = {
    auth: {
      signUp: async (options) => { calls.push(['signup', options]); return { data: { user: { id: 'u1', identities: [{}] }, session: {} } }; },
      signInWithPassword: async (options) => { calls.push(['signin', options]); return { data: {} }; },
      getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
      updateUser: async (options) => { calls.push(['update', options]); return { data: { user: { user_metadata: { username: 'RiverShark' } } } }; },
      getUser: async () => ({ data: { user: { id: 'u1', user_metadata: { username: 'RiverShark', device_key: true } } } }),
    },
    from: () => ({ select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: null }) }),
    rpc: async (method, body) => ({ data: body.next_handle }),
  };
  const saved = new Map();
  const keys = { get: (login) => saved.get(login.toLowerCase()) || '', set: (login, value) => saved.set(login.toLowerCase(), value), remove: (login) => saved.delete(login.toLowerCase()) };
  const client = createSupabaseAccountClient(pagesAccountConfig(env), async () => () => db, keys);
  await client.signUp('RiverShark');
  const [, signup] = calls[0];
  assert.equal(signup.email, 'rivershark@players.rangelab.invalid');
  assert.match(signup.password, /^[0-9a-f]{48}$/);
  assert.deepEqual(signup.options.data, { username: 'RiverShark', device_key: true });
  assert.equal(saved.get('rivershark'), signup.password);
  await client.signInPassword('rivershark');
  assert.deepEqual(calls[1], ['signin', { email: 'rivershark@players.rangelab.invalid', password: signup.password }]);
  await assert.rejects(client.signInPassword('someone-else'), /No device key/);
  assert.match(accountErrorMessage(new Error('No device key')), /Enter your password/);
  assert.equal((await client.getAccount()).user.deviceOnly, true);
  await client.changePassword('my-own-password');
  assert.deepEqual(calls.at(-1), ['update', { password: 'my-own-password', data: { device_key: false } }]);
  // The old device key no longer works, so the form stops saying no password is needed.
  assert.equal(saved.has('rivershark'), false);
});

test('account errors read as plain advice', () => {
  assert.match(accountErrorMessage({ code: 'user_already_exists', message: 'User already registered' }, 'signup'), /username is taken/);
  assert.match(accountErrorMessage({ code: 'invalid_credentials', message: 'Invalid login credentials' }), /don’t match/);
  assert.match(accountErrorMessage({ message: 'Password should be at least 8 characters' }, 'signup'), /8 characters/);
});

test('an old tab cannot send another account its pending preference updates', async () => {
  let accountId = 'alice';
  const profile = {
    select: () => profile,
    eq: (column, id) => { assert.equal(column, 'account_id'); assert.equal(id, 'alice'); return profile; },
    maybeSingle: async () => ({ data: { preferences: { skillLevel: 'new' } } }),
  };
  const db = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: accountId } } } }),
      getUser: async () => ({ data: { user: { id: accountId, email: 'reader@example.com' } } }),
    },
    from: () => profile,
    rpc: async (method, body) => {
      assert.equal(method, 'rangelab_save_preferences');
      assert.equal(body.expected_account, 'alice');
      return { data: body.changes };
    },
  };
  const client = createSupabaseAccountClient(pagesAccountConfig(env), async () => () => db);
  assert.equal((await client.getAccount()).user.id, 'alice');
  assert.deepEqual(await client.savePreferences({ skillLevel: 'regular' }), { preferences: { skillLevel: 'regular' } });
  accountId = 'bob';
  await assert.rejects(client.savePreferences({ skillLevel: 'regular' }), /active account changed/);
});

test('signed-out players see create-account and sign-in forms, signed-in players see their name', () => {
  const base = { status: 'ready', user: null, provider: 'supabase', email: true };
  const signup = renderAccountPanel({ account: base });
  assert.match(signup, /Pick a username/);
  // Only the username is required. The password is offered, so a player can sign in on another device.
  assert.match(signup, /Password \(optional\)/);
  assert.doesNotMatch(signup.match(/<input name="password"[^>]*>/)[0], /required/);
  assert.doesNotMatch(signup, /Continue with Google|ChatGPT|sign-in link/);
  const signin = renderAccountPanel({ account: { ...base, authMode: 'signin', google: true } });
  assert.match(signin, /Username or email/);
  assert.match(signin, /autocomplete="current-password"/);
  assert.match(signin, /Continue with Google/);
  const signedIn = renderAccountPanel({ account: { ...base, user: { id: 'u1', name: 'RiverShark', username: 'RiverShark' } } });
  assert.match(signedIn, /RiverShark/);
  assert.match(signedIn, /Change password/);
  assert.match(signedIn, /Sign out/);
  const deviceOnly = renderAccountPanel({ account: { ...base, user: { id: 'u1', name: 'RiverShark', username: 'RiverShark', deviceOnly: true } } });
  assert.match(deviceOnly, /Set a password/);
  assert.match(deviceOnly, /another phone or computer/);
});

function memoryStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return {
    get length() { return map.size; }, key: (i) => [...map.keys()][i] ?? null,
    getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: (key) => map.delete(key),
  };
}

test('a new account keeps the hands and mistakes the player built up as a guest', () => {
  const storage = memoryStorage({ 'rangelab.unlockHands': '42', 'rangelab.mistakeBank': '["m"]', 'rangelab.mistakeBank.u1': '["mine"]' });
  moveGuestProgress('u1', storage);
  assert.equal(storage.getItem('rangelab.unlockHands.u1'), '42');
  assert.equal(storage.getItem('rangelab.unlockHands'), null);
  assert.equal(storage.getItem('rangelab.mistakeBank.u1'), '["mine"]');
});

test('a returning player lands on sign-in with their username', () => {
  const storage = memoryStorage();
  assert.equal(rememberedLogin(storage), '');
  storage.setItem('rangelab.deviceKey.rivershark', 'k');
  assert.equal(rememberedLogin(storage), 'rivershark');
  rememberLogin('RiverShark', storage);
  assert.equal(rememberedLogin(storage), 'RiverShark');
});

test('a device key replaced by a password elsewhere asks for the password and is forgotten', async () => {
  let key = 'old';
  const db = { auth: { signInWithPassword: async () => ({ data: {}, error: { code: 'invalid_credentials', message: 'Invalid login credentials' } }) } };
  const client = createSupabaseAccountClient(pagesAccountConfig(env), async () => () => db, { get: () => key, set() {}, remove() { key = ''; } });
  await assert.rejects(client.signInPassword('RiverShark'), /No device key/);
  assert.equal(key, '');
  assert.equal(client.canSignBackIn({ username: 'RiverShark', deviceOnly: true }), false);
  assert.equal(client.canSignBackIn({ username: 'RiverShark', deviceOnly: false }), true);
});

test('a saved session the server rejects signs out locally instead of breaking the account', async () => {
  const calls = [];
  const db = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'gone' } } } }),
      getUser: async () => ({ data: { user: null }, error: { status: 403, name: 'AuthApiError', message: 'User from sub claim in JWT does not exist' } }),
      signOut: async (options) => { calls.push(['signout', options]); return { error: null }; },
    },
  };
  const client = createSupabaseAccountClient(pagesAccountConfig(env), async () => () => db);
  assert.deepEqual(await client.getAccount(), { user: null, preferences: {} });
  assert.deepEqual(calls, [['signout', { scope: 'local' }]]);
});
