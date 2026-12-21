// Accounts sync settings only. Hand histories never leave the device (see privacy.js).

export function accountReturnUrl(href) {
  return new URL('./?room=profile', href).href;
}

function loadSupabaseSdk() {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('./vendor/supabase.js', import.meta.url).href;
    script.onload = () => {
      const createClient = globalThis.supabase?.createClient;
      if (createClient) resolve(createClient);
      else reject(new Error('Account sign-in could not load.'));
    };
    script.onerror = () => reject(new Error('Account sign-in could not load.'));
    document.head.append(script);
  });
}

// Leaky Aces accounts are a username and a password. Supabase password sign-in needs an email-shaped
// login, so each username maps to a private address that never receives mail.
export const USERNAME_PATTERN = /^[A-Za-z0-9_-]{3,20}$/;
// A reserved .invalid domain, so no real mailbox can ever receive these addresses.
const USERNAME_DOMAIN = 'players.rangelab.invalid';

// Signing up takes a username only. The app makes a long random password for the account and keeps
// it on this device, so the player never types one; they can set their own later to sign in elsewhere.
const DEVICE_KEY_PREFIX = 'rangelab.deviceKey.';

export function makeDeviceKey(random = globalThis.crypto) {
  const bytes = random.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function deviceKeyStore(storage = globalThis.localStorage) {
  const key = (login) => `${DEVICE_KEY_PREFIX}${String(login || '').trim().toLowerCase()}`;
  return {
    get(login) { try { return storage?.getItem(key(login)) || ''; } catch { return ''; } },
    set(login, value) { try { storage?.setItem(key(login), value); } catch { /* private mode: the session still works */ } },
    remove(login) { try { storage?.removeItem(key(login)); } catch { /* nothing was saved */ } },
  };
}

/** Usernames that made their account on this device, so they can sign back in without a password. */
export function deviceLogins(storage = globalThis.localStorage) {
  try {
    const names = [];
    for (let i = 0; i < (storage?.length ?? 0); i += 1) {
      const key = storage.key(i);
      if (key?.startsWith(DEVICE_KEY_PREFIX) && storage.getItem(key)) names.push(key.slice(DEVICE_KEY_PREFIX.length));
    }
    return names.sort();
  } catch { return []; }
}

// The username that last signed in here, so a returning player lands on Sign in with it filled in.
const LAST_LOGIN_KEY = 'leakyaces.lastLogin';

export function rememberLogin(username, storage = globalThis.localStorage) {
  try { if (username) storage?.setItem(LAST_LOGIN_KEY, username); } catch { /* private mode */ }
}

export function rememberedLogin(storage = globalThis.localStorage) {
  let last = '';
  try { last = storage?.getItem(LAST_LOGIN_KEY) || ''; } catch { /* private mode */ }
  return last || deviceLogins(storage)[0] || '';
}

// What a guest builds up while playing. Signing in switches to that account's own copy of each.
const GUEST_PROGRESS_KEYS = ['trainingHands', 'unlockHands', 'drillHistory', 'mistakeBank', 'bookmarks', 'coachLog',
  'profileAiSummary', 'focusResults', 'handGrades.v3', 'leakPlan'].map((name) => `rangelab.${name}`);

/** Hands a guest's progress to the account they just made, so signing up never looks like a reset. */
export function moveGuestProgress(userId, storage = globalThis.localStorage) {
  for (const key of GUEST_PROGRESS_KEYS) {
    let saved = null;
    try {
      saved = storage?.getItem(key) ?? null;
      if (saved === null || storage.getItem(`${key}.${userId}`) !== null) continue;
      // Remove first: a big hand list may not fit in storage twice.
      storage.removeItem(key);
      storage.setItem(`${key}.${userId}`, saved);
    } catch {
      try { if (saved !== null) storage.setItem(key, saved); } catch { /* storage is unavailable */ }
    }
  }
}

export function loginEmailFor(login) {
  const value = String(login || '').trim();
  if (value.includes('@')) return value.toLowerCase();
  return `${value.toLowerCase()}@${USERNAME_DOMAIN}`;
}

export function accountErrorMessage(error, action = 'signin') {
  const text = `${error?.code || ''} ${error?.message || ''}`.toLowerCase();
  if (/already.*registered|already exists|user_already_exists/.test(text)) return 'That username is taken. Try another one, or sign in if it’s yours.';
  if (/no device key/.test(text)) return 'Enter your password. This device has no saved sign-in for that username.';
  if (/invalid.*credentials|invalid login/.test(text)) return 'That username and password don’t match. If you never set a password, set one on the device where you signed up.';
  if (/email.*not.*confirmed/.test(text)) return 'This account still needs its email confirmed before it can sign in.';
  if (/weak|password.*(short|least|characters)/.test(text)) return 'Use a password with at least 8 characters.';
  if (/rate|too many/.test(text)) return 'Too many attempts. Wait a minute and try again.';
  if (/signups? not allowed|signup.*disabled/.test(text)) return 'New accounts are switched off right now.';
  if (action === 'signup') return 'Your account could not be created. Try again.';
  if (action === 'password') return 'Your password could not be changed. Try again.';
  return 'Could not sign in. Try again.';
}

function dataFrom({ data, error }) {
  if (error) throw error;
  return data;
}

export function createSupabaseAccountClient(config, makeClient = loadSupabaseSdk, keys = deviceKeyStore()) {
  let loadingClient;
  let accountId;

  function loadClient() {
    loadingClient ??= makeClient().then((createClient) => createClient(config.url, config.key, {
      auth: { flowType: 'pkce' },
      global: {
        fetch: (input, init = {}) => fetch(input, {
          ...init, cache: 'no-store', signal: init.signal ?? AbortSignal.timeout(10000),
        }),
      },
    })).catch((error) => { loadingClient = undefined; throw error; });
    return loadingClient;
  }

  async function accountDatabase() {
    const db = await loadClient();
    const { session } = dataFrom(await db.auth.getSession());
    if (!accountId || session?.user.id !== accountId) throw new Error('Your active account changed. Reload to continue.');
    return db;
  }

  return {
    provider: 'supabase',
    email: config.email,
    google: config.google,
    async getAccount() {
      const db = await loadClient();
      const { session } = dataFrom(await db.auth.getSession());
      if (!session) return { user: null, preferences: {} };
      // A saved session the server no longer accepts (expired, revoked or a removed account) is
      // dropped, so the player lands signed out with sign-up and sign-in offered, not stuck.
      const fetched = await db.auth.getUser();
      if (fetched.error?.status === 401 || fetched.error?.status === 403 || fetched.error?.name === 'AuthSessionMissingError' || (!fetched.error && !fetched.data?.user)) {
        await db.auth.signOut({ scope: 'local' }).catch(() => {});
        return { user: null, preferences: {} };
      }
      const { user } = dataFrom(fetched);
      accountId = user.id;
      const row = dataFrom(await db.from('rangelab_profiles').select('preferences').eq('account_id', accountId).maybeSingle());
      const username = user.user_metadata?.username || '';
      return {
        user: {
          id: accountId, name: username || user.user_metadata?.full_name || user.email, username, email: username ? '' : user.email,
          // True until the player sets a password: the account can only sign in on this device.
          deviceOnly: Boolean(user.user_metadata?.device_key),
        },
        preferences: row?.preferences ?? {},
      };
    },
    async signUp(username, password = '') {
      const name = String(username || '').trim();
      if (!USERNAME_PATTERN.test(name)) throw new Error('Use 3–20 letters, numbers, hyphens or underscores.');
      const db = await loadClient();
      // Typing a username this device already made is a return visit, so sign in to it.
      if (!password && keys.get(name)) {
        try { await this.signInPassword(name); return { created: false }; } catch (error) {
          if (!/no device key/i.test(error?.message || '')) throw error;
        }
      }
      const deviceKey = password ? '' : makeDeviceKey();
      const result = dataFrom(await db.auth.signUp({
        email: loginEmailFor(name),
        password: password || deviceKey,
        options: { data: { username: name, ...(deviceKey ? { device_key: true } : {}) } },
      }));
      // Supabase hides a taken address behind a user with no identities when confirmation is on.
      if (result.user && Array.isArray(result.user.identities) && !result.user.identities.length) {
        throw new Error('User already registered');
      }
      if (!result.session) throw new Error('Email not confirmed');
      if (deviceKey) keys.set(name, deviceKey);
      // Use the username as the Daily leaderboard name from the start. A failure here is not fatal.
      try { await db.rpc('rangelab_save_daily_handle', { expected_account: result.user.id, next_handle: name }); } catch { /* keep going */ }
      accountId = result.user.id;
      return { created: true, id: accountId };
    },
    async signInPassword(login, password = '') {
      // A blank password signs back in with the key this device made at signup.
      const secret = password || keys.get(login);
      if (!secret) throw new Error('No device key');
      const { auth } = await loadClient();
      const result = await auth.signInWithPassword({ email: loginEmailFor(login), password: secret });
      if (!password && result.error?.code === 'invalid_credentials') {
        // A password set on another device replaced this key, so stop offering to skip it.
        keys.remove(login);
        throw new Error('No device key');
      }
      dataFrom(result);
    },
    /** False when signing out would lock the player out: no password, and no key saved here. */
    canSignBackIn: (user) => !user?.deviceOnly || Boolean(keys.get(user.username)),
    async changePassword(password) {
      const db = await accountDatabase();
      const { user } = dataFrom(await db.auth.updateUser({ password, data: { device_key: false } }));
      // The new password replaced this device's key.
      keys.remove(user?.user_metadata?.username);
    },
    async signInGoogle(href) {
      const { auth } = await loadClient();
      dataFrom(await auth.signInWithOAuth({ provider: 'google', options: { redirectTo: accountReturnUrl(href) } }));
    },
    async signOut() {
      const { auth } = await loadClient();
      dataFrom(await auth.signOut({ scope: 'local' }));
    },
    async savePreferences(preferences) {
      const db = await accountDatabase();
      const saved = dataFrom(await db.rpc('rangelab_save_preferences', { expected_account: accountId, changes: preferences }));
      return { preferences: saved };
    },
    async submitDailyRun(run) {
      const db = await accountDatabase();
      dataFrom(await db.rpc('rangelab_submit_daily', {
        expected_account: accountId,
        p_date: run.date,
        p_points: run.totalPoints,
        p_ev_loss: run.totalEvLoss,
        p_sizing_best: run.sizingBest,
        p_sizing_count: run.sizingCount,
        p_elapsed_ms: run.elapsedMs,
        p_emojis: run.emojis,
      }));
    },
    async loadDailyLeaderboard(date) {
      const db = await accountDatabase();
      return dataFrom(await db.rpc('rangelab_daily_leaderboard', { p_date: date }));
    },
    async submitStreak(kind, best) {
      const db = await accountDatabase();
      return dataFrom(await db.rpc('rangelab_submit_streak', { expected_account: accountId, p_kind: kind, p_best: best }));
    },
    async loadStreakLeaderboard(kind) {
      const db = await accountDatabase();
      return dataFrom(await db.rpc('rangelab_streak_leaderboard', { p_kind: kind }));
    },
    async saveDailyHandle(handle) {
      const db = await accountDatabase();
      return dataFrom(await db.rpc('rangelab_save_daily_handle', { expected_account: accountId, next_handle: handle }));
    },
  };
}
