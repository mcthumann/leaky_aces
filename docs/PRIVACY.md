# Leaky Aces privacy

**Your hands never leave your device.** Hand histories you import, hands you play, your mistakes and your training results are stored only on your device, in the app's (or browser's) local storage. The trainer has no analytics, no ads, no tracking and no crash reporting. The website's introduction page (`promo/`) keeps an anonymous daily total of visits and taps into the trainer by referring site; it sets no cookies and stores nothing in the browser (`promo/count.js`).

A plain-language version for players is at [leakyaces.com/privacy](https://leakyaces.com/privacy/). It is generated with each build and says whether that build has accounts.

This applies to the website and to the iPhone and iPad app. The App Store app collects no data at all: it has no account service and makes no network requests.

The website can optionally offer an account (username and password). An account stores your username (and email, if you sign in with one), your settings, your leaderboard name, your best streaks, and your Daily results: the score, bet sizing marks and time taken. It never stores hands; the account code has no way to send them (`src/account.js`, `src/supabase-account.js`).

If you choose to share a challenge, the link identifies a public drill or Daily date. A 50/50 link also lets anyone with it compare your two picks after playing. A Daily link includes your total score. Comparisons are informal, and the app keeps up to 20 recently shared pairs in local browser storage to recognize replies. The links contain no imported hands, account identifiers or private hand histories.

Use **Clear uploads** to remove imported hands. To remove all local data, including recent pair comparisons, delete the app or clear the site’s data in your browser.

## How it is enforced

Each layer is checked by an automated test that runs on every change (`node --test`), so a change that breaks the promise fails the build.

| Layer | What it guarantees | Test |
| --- | --- | --- |
| App code | No code path uploads hands. No beacons, WebSockets, or remote coaching endpoints. | `tests/privacy.test.mjs` |
| Content-Security-Policy | The page may only connect to its own origin (`connect-src 'self'`). A website build with accounts turned on also allows that one account service's address, and nothing else. The web view itself blocks any other request, whatever the code tries. | `tests/privacy.test.mjs`, `tests/ios-privacy.test.mjs` |
| iOS bundle | The app shows only files bundled in it (no `server.url`), may not navigate to other sites, and has no native HTTP or cookie plugins that could bypass the policy. Its only native dependency is Capacitor itself. | `tests/ios-privacy.test.mjs` |
| Apple declarations | The privacy manifest declares no tracking and no collected data. The app requests no permissions and has no network-security exceptions. | `tests/ios-privacy.test.mjs` |

## Check it yourself

1. **Airplane mode.** Turn it on, open Leaky Aces, import hands and play. Everything works, because nothing needs the network.
2. **Watch the network (website).** Open your browser's developer tools, choose the Network tab and import a file. No request carries your hands.
3. **Watch the network (iOS app).** On a Mac, enable Safari's Develop menu, connect your iPhone, turn on **Settings → Apps → Safari → Advanced → Web Inspector** on the phone, then choose the Leaky Aces app under **Develop → your iPhone**. The app allows Web Inspector in its App Store build so you can see every request (there are none to other sites) and everything it stores.
4. **Read and run the tests.** `node --test tests/privacy.test.mjs tests/ios-privacy.test.mjs`.
5. **Compare the App Store app with the source.** Every iOS build stamps its Git commit in `index.html` (`<meta name="rangelab-build">`). Download the app's `.ipa` (for example with Apple Configurator on a Mac), unzip it, and compare:
   ```bash
   git checkout <commit from the stamp>
   npm ci && node scripts/build.mjs --ios
   diff -r --exclude=leaky-aces-source.tar.gz --exclude=cordova.js --exclude=cordova_plugins.js \
     dist-ios Payload/App.app/public
   ```
   The only differences should be the build stamp's `-modified` suffix (if any), the source archive (it carries timestamps) and the two empty Cordova shims Capacitor adds.

Leaky Aces is open source under the AGPL-3.0-or-later. Questions or concerns: open an issue on the GitHub repository.
