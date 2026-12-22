// All links point at the public build, even when sharing from the offline app.
// Only public puzzle IDs travel in the query. A voluntary comparison (two
// button choices or a Daily score) stays in the fragment, outside HTTP requests.
export const APP_URL = 'https://leakyaces.com/';

export function dailyLink(date, points) {
  const when = /^\d{4}-\d{2}-\d{2}$/.test(date) ? `&date=${date}` : '';
  const score = when && Number.isInteger(points) ? `#vs=${points}` : '';
  return `${APP_URL}?room=daily${when}${score}`;
}

export function challengeMessage({ daily, pair } = {}) {
  if (pair) {
    const link = `${APP_URL}?room=fifty&pair=${encodeURIComponent(pair.code)}#${pair.reply ? 'reply' : 'vs'}=${pair.tag}`;
    if (pair.reply) return `I got ${pair.right} of 2 decisions on your Leaky Aces pair. Compare our picks.\n${link}`;
    return `${pair.question ?? 'One detail changes. Does your play?'} My picks stay hidden until you answer.\n${link}`;
  }
  if (daily && Number.isFinite(daily.number) && Number.isFinite(daily.points) && Number.isFinite(daily.maxPoints)) {
    const goal = daily.points === daily.maxPoints ? 'Can you match it?' : 'Can you beat it?';
    return `I scored ${daily.points}/${daily.maxPoints} on Leaky Aces Daily #${daily.number}. ${goal}\n${dailyLink(daily.date, daily.points)}`;
  }
  return `Play a pair with me on Leaky Aces. Can you get both right?\n${APP_URL}?room=fifty`;
}

/** Links for the desktop panel. Each opens the app with the message filled in. */
export function shareLinks(text) {
  const body = encodeURIComponent(text);
  return [
    { id: 'sms', label: 'Messages', href: `sms:?&body=${body}` },
    { id: 'whatsapp', label: 'WhatsApp', href: `https://wa.me/?text=${body}` },
    { id: 'email', label: 'Email', href: `mailto:?subject=${encodeURIComponent('Leaky Aces challenge')}&body=${body}` },
  ];
}

function nativeShare(win, message) {
  const [text, url] = message.split('\n');
  return win.navigator.share({ text, url });
}

const prefersNativeSheet = (win) => typeof win.navigator?.share === 'function'
  && Boolean(win.matchMedia?.('(pointer: coarse)').matches);

export async function copyText(text, doc = document) {
  const nav = doc.defaultView?.navigator;
  if (nav?.clipboard?.writeText) {
    try { await nav.clipboard.writeText(text); return; } catch { /* Try local selection below. */ }
  }
  const ta = doc.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  (doc.querySelector('.share-sheet') ?? doc.body).append(ta);
  try {
    ta.select();
    if (!doc.execCommand('copy')) throw new Error('Clipboard unavailable');
  } finally { ta.remove(); }
}

function closePanel(doc) {
  doc.querySelector('.share-sheet[open]')?.close();
}

function openPanel(text, doc) {
  closePanel(doc);
  const win = doc.defaultView;
  const panel = doc.createElement('dialog');
  panel.className = 'share-sheet';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', 'share-sheet-title');

  const title = doc.createElement('h2');
  title.id = 'share-sheet-title';
  title.textContent = 'Challenge a friend';
  const preview = doc.createElement('p');
  preview.className = 'share-sheet-preview';
  preview.textContent = text.split('\n')[0];

  const list = doc.createElement('div');
  list.className = 'share-sheet-options';
  for (const [label, content] of [['Copy link', text.split('\n').at(-1)], ['Copy message', text]]) {
    const copy = doc.createElement('button');
    copy.type = 'button';
    copy.className = 'share-sheet-option is-copy';
    copy.textContent = label;
    copy.addEventListener('click', async () => {
      try {
        await copyText(content, doc);
        copy.textContent = 'Copied ✓';
        setTimeout(() => { copy.textContent = label; }, 2200);
      } catch {
        const field = doc.createElement('textarea');
        field.readOnly = true;
        field.value = content;
        field.setAttribute('aria-label', 'Select and copy manually');
        preview.replaceChildren(field);
        field.select();
      }
    });
    list.append(copy);
  }
  for (const link of shareLinks(text)) {
    const a = doc.createElement('a');
    a.className = `share-sheet-option is-${link.id}`;
    a.href = link.href;
    a.textContent = link.label;
    if (link.href.startsWith('https:')) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    a.addEventListener('click', () => setTimeout(() => closePanel(doc), 0));
    list.append(a);
  }
  if (typeof win?.navigator?.share === 'function') {
    const more = doc.createElement('button');
    more.type = 'button';
    more.className = 'share-sheet-option is-more';
    more.textContent = 'More…';
    more.addEventListener('click', async () => {
      closePanel(doc);
      try { await nativeShare(win, text); } catch { /* dismissed */ }
    });
    list.append(more);
  }

  const close = doc.createElement('button');
  close.type = 'button';
  close.className = 'share-sheet-close';
  close.setAttribute('aria-label', 'Close');
  close.textContent = '×';
  close.addEventListener('click', () => closePanel(doc));

  panel.append(close, title, preview, list);
  panel.addEventListener('close', () => panel.remove(), { once: true });
  panel.addEventListener('click', (event) => {
    if (event.target !== panel) return;
    const { left, right, top, bottom } = panel.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) panel.close();
  });
  doc.body.append(panel);
  panel.showModal();
}

/**
 * Share a challenge. Phones get the native share sheet; everything else gets the panel.
 * @returns {Promise<'shared' | 'dismissed' | 'panel'>}
 */
export async function shareChallenge(options = {}, doc = globalThis.document) {
  const text = challengeMessage(options);
  const win = doc.defaultView;
  if (prefersNativeSheet(win)) {
    try {
      await nativeShare(win, text);
      return 'shared';
    } catch (error) {
      if (error?.name === 'AbortError') return 'dismissed';
      // NotAllowedError or an unsupported payload: fall through to the panel.
    }
  }
  openPanel(text, doc);
  return 'panel';
}
