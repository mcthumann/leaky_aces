// Hand-history privacy: imported hands are parsed in this browser, kept in this browser's
// storage, and never sent anywhere. This module is the technical side of that promise.
//
// The Content-Security-Policy below lets the page contact only the server that served it
// (connect-src 'self'), plus the account service when a build turns sign-in on. Any attempt
// to send data to another site is blocked by the browser and logged in the console.
// index.html carries the same policy in a <meta> tag. Hosts that wrap index.html in their own
// page drop that tag, so enforcePrivacyPolicy() adds it to <head> before the app starts.
import { accountConfig } from './account-config.js';
import { buildFeatures } from './build-features.js';

export function contentSecurityPolicy(config = accountConfig) {
  const connect = ["'self'"];
  if (config?.provider === 'supabase' && config.url) connect.push(new URL(config.url).origin);
  return [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connect.join(' ')}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; ');
}

export function enforcePrivacyPolicy(doc = globalThis.document, config = accountConfig) {
  if (!doc?.head) return false;
  if (doc.head.querySelector('meta[http-equiv="Content-Security-Policy" i]')) return true;
  const meta = doc.createElement('meta');
  meta.httpEquiv = 'Content-Security-Policy';
  meta.content = contentSecurityPolicy(config);
  doc.head.prepend(meta);
  return true;
}

enforcePrivacyPolicy();

export function privacyNoteHtml(config = accountConfig, features = buildFeatures) {
  const app = Boolean(features?.nativeApp);
  const accounts = config?.provider === 'supabase'
    ? ' When you sign in, it also talks to the Leaky Aces account service, which stores your settings but never your hands.'
    : '';
  return `<details class="privacy-note">
    <summary><svg class="privacy-lock" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg><span><strong>Your hands never leave this device.</strong> They are read and stored only in ${app ? 'this app' : 'this browser'}, never uploaded or shared. <span class="privacy-more">Check it yourself</span></span></summary>
    <div class="privacy-check">
      <ol>
        <li><strong>Go offline.</strong> Open Leaky Aces, turn on airplane mode or disconnect from the internet, then import your files. Everything still works, because nothing is sent.</li>
        ${app ? '' : `<li><strong>Watch the network.</strong> Open your browser's developer tools (F12, or Cmd+Option+I on a Mac), choose the Network tab, and import a file. No request carries your hand histories.</li>`}
        <li><strong>Read the policy.</strong> ${app ? 'The app\'s Content-Security-Policy only allows it to read its own bundled files' : 'The page\'s Content-Security-Policy only allows connections to the site it came from'} (<code>connect-src 'self'</code>), so ${app ? 'the app' : 'the browser'} itself blocks sending data to any other site.${accounts}</li>
      </ol>
      <p>To delete your hands, use Clear uploads, or ${app ? 'delete the app' : 'clear this site\'s data in your browser settings'}.</p>
    </div>
  </details>`;
}
