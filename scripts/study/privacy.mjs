// The privacy page (/privacy/). It describes the website build it ships with: accounts on or off
// comes from that build's own account settings. docs/PRIVACY.md holds the technical detail.
export const privacyPage = {
  slug: 'privacy', title: 'What Leaky Aces stores',
  description: 'What Leaky Aces keeps on your device, what an account saves, what a shared link contains and how to check it yourself.',
};

export function privacyBody(accounts) {
  const list = (items) => `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`;
  return `<h1>What Leaky Aces stores</h1>
    <p>Your hands stay on your device, with or without an account. There are no ads and nothing follows you to other sites.</p>
    <section aria-labelledby="guest"><h2 id="guest">Playing as a guest</h2>
    ${list([
    'Imported hand histories, hands you play, your mistakes, streaks and settings are saved in this browser only.',
    'Files you import are read in the browser. They are not uploaded.',
    'Clearing the site’s data in your browser deletes all of it. <strong>Clear uploads</strong> in My game deletes only the imported hands.',
  ])}</section>
    ${accounts ? `<section aria-labelledby="account"><h2 id="account">If you make an account</h2>
    ${list([
    'We save your username, your email if you sign in with one, your settings, your leaderboard name, your best streaks and your Daily 5 results (score, bet sizing marks and time taken).',
    'An account never includes hand histories. Signing in on another device brings your settings and results, not your hands. Import the files again there.',
    'Without a password, only the browser that created the account can open it. Set one if you want to use another device.',
  ])}</section>` : `<section aria-labelledby="account"><h2 id="account">Accounts</h2><p>Accounts are turned off in this build, so there is nothing to sign in to.</p></section>`}
    <section aria-labelledby="links"><h2 id="links">Links you share</h2>
    ${list([
    'A 50/50 link names the two public hands and carries your two picks, so a friend can compare after playing.',
    'A Daily link carries the date and your total score.',
    'Neither one contains your hands or your account.',
  ])}</section>
    <section aria-labelledby="visits"><h2 id="visits">Visit counts</h2>
    <p>The <a href="../promo/">introduction page</a> adds one to a daily total when it is opened or when someone taps through to the trainer, along with the site they came from. It sets no cookie and stores nothing that identifies you. The trainer itself has no analytics.</p></section>
    <section aria-labelledby="check"><h2 id="check">Check it yourself</h2>
    ${list([
    'Open the trainer, turn on airplane mode, then import a file and play. It still works.',
    `Or open your browser’s developer tools, watch the Network tab and import a file. The page is only allowed to contact this site${accounts ? ' and the account service' : ''}.`,
    '<a href="https://github.com/mcthumann/leaky_aces/blob/main/docs/PRIVACY.md">Read how each promise is tested</a> in the source code.',
  ])}</section>`;
}
