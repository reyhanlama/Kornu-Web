/* The sign-in page: a real page to mark, beside the way in. Nothing here is saved. */
const PAGE = [
  [['Most of what we read leaves without a trace.', 'u'], ['A week later you remember that the piece was good, and perhaps where you were sitting, but not the sentence that made you stop.'], 'Which one do I still remember?'],
  [['A mark changes that.'], ['It takes a second, and it asks a small question: is this worth keeping?', 'y'], ['Answer it a few times a page and you are no longer only following the writer.'], ['You are deciding what you think.'], {hand: true}],
  [['Then come back.'], ['The lines you chose will be waiting, with whatever you wrote beside them.', 'r'], ['They read like a letter from the person you were that afternoon.']]
];
/* "yes, this one", one path per pen stroke, in writing order. */
const HAND = ['M4 22C4 34 8 40 13 39C18 38 20 30 21 21C21 36 20 52 13 56C7 59 4 53 9 49C14 45 24 42 28 37C34 35 40 29 38 24C36 20 30 23 29 31C28 39 36 42 43 36C47 32 50 27 51 22C53 29 58 34 54 38C51 41 46 40 45 38', 'M63 38C64 41 63 44 60 47', 'M88 10C85 20 82 33 84 37C86 41 90 39 93 35', 'M78 22C84 21 90 20 96 20', 'M103 9C101 20 98 32 97 40C99 30 104 23 108 24C112 26 108 36 110 39C112 41 116 38 118 34C120 30 121 26 121 23C120 30 118 38 121 40C124 41 128 36 130 32C133 28 135 25 136 22C138 29 143 34 139 38C136 41 131 40 130 38', 'M123 13L123.500 13.500', 'M164 24C156 22 153 36 159 39C166 42 171 28 164 24C166 28 171 28 175 25C175 30 174 36 174 40C176 31 181 23 185 24C189 26 185 36 187 39C189 41 193 38 196 35C202 33 207 28 205 24C203 20 197 23 196 31C195 39 203 42 211 35'];
const handNote = delay => `<svg class="lhand" viewBox="-6 2 224 62" role="img" aria-label="Handwritten note: yes, this one">${HAND.map((d, i) => { const at = delay, t = Math.max(.08, d.length / 420);delay += t + .06;return `<path d="${d}" pathLength="1" style="--d:${at.toFixed(2)}s;--t:${t.toFixed(2)}s"/>`; }).join('')}</svg>`;

/* Where invite requests go. Shown publicly on the page. */
export const INVITE_EMAIL = 'reyhantamang@gmail.com';
const INVITE = {
  subject: 'Could I try Kornu?',
  body: ['Hi Reyhan,', '', 'I’d like to try Kornu.', '', 'What I usually read: ', 'What I read on (iPad with a Pencil, phone, computer): ', 'The Google account I’ll sign in with: ', '', 'Thanks!'].join('\r\n')
};
const query = fields => Object.entries(fields).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
export const inviteLink = (email = INVITE_EMAIL) => 'https://mail.google.com/mail/?' + query({view: 'cm', fs: '1', to: email, su: INVITE.subject, body: INVITE.body});
export const inviteMailto = (email = INVITE_EMAIL) => `mailto:${email}?${query(INVITE)}`;

const PENS = [['y', 'Yellow highlighter'], ['r', 'Red highlighter'], ['g', 'Green highlighter'], ['u', 'Underline']];
const GOOGLE = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.700 1.200 9.200 3.600l6.900-6.900C35.900 2.400 30.500 0 24 0 14.600 0 6.500 5.400 2.600 13.200l8 6.200C12.400 13.700 17.700 9.500 24 9.500z"/><path fill="#4285F4" d="M47 24.600c0-1.600-.1-3.100-.4-4.600H24v9h12.900c-.6 3-2.200 5.500-4.800 7.200l7.700 6C44.400 38 47 32 47 24.600z"/><path fill="#FBBC05" d="M10.500 28.600a14.500 14.500 0 0 1 0-9.200l-8-6.200a24 24 0 0 0 0 21.600l8-6.200z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-5 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-8 6.200C6.500 42.600 14.600 48 24 48z"/></svg>';

export function landingView(text, clipping = false) {
  let order = 0;
  const paragraphs = PAGE.map(parts => {
    let note = '';
    const line = parts.map(part => {
      if (typeof part === 'string') { note = `<span class="lnote" style="--d:${order * .55 + .45}s">${part}</span>`; return ''; }
      if (part.hand) { note = `<span class="lnote">${handNote(order * .55 + .45)}</span>`; return ''; }
      const [sentence, mark] = part;
      return `<span class="ls" role="button" tabindex="0" aria-pressed="${Boolean(mark)}"${mark ? ` data-mark="${mark}" style="--d:${.4 + order++ * .55}s;--t:.6s"` : ''}>${sentence}</span>`;
    }).filter(Boolean).join(' ');
    return `<div class="lp"><p>${line}</p>${note}</div>`;
  }).join('');
  const kind = primary => primary ? 'kb' : 'kb alt';
  const invite = `<a class="${kind(!clipping)}" href="${inviteLink().replaceAll('&', '&amp;')}" target="_blank" rel="noopener noreferrer">Get an invite</a>`;
  const signIn = `<button class="${kind(clipping)}" type="button" data-action="sign-in-google">${GOOGLE}Continue with Google</button>`;
  return `<main class="access land"><section class="lin"><span class="wordmark" role="img" aria-label="Kornu"></span><div><h1>Read with a pen in your hand.</h1><p>${text}</p><div class="lgo">${clipping ? signIn + invite : invite + signIn}</div><small>It’s invite-only for now, while I’m still building it.<br>You can also write to <a href="${inviteMailto().replaceAll('&', '&amp;')}">${INVITE_EMAIL}</a>.</small></div><a href="/privacy.html">Privacy</a></section>
<section class="lsheet" aria-label="A page to try"><div class="ltext"><h2>Notes in the margin</h2>${paragraphs}</div><div class="lpens" role="group" aria-label="Pens"><span>Pick a pen, then a sentence</span>${PENS.map(([id, label], i) => `<button type="button" data-pen="${id}" aria-label="${label}" title="${label}" aria-pressed="${i === 0}"><i></i></button>`).join('')}</div></section></main>`;
}

function markSentence(sentence, root) {
  const pen = root.querySelector('[data-pen][aria-pressed=true]').dataset.pen;
  sentence.removeAttribute('style');
  if (sentence.dataset.mark === pen) delete sentence.dataset.mark; else sentence.dataset.mark = pen;
  sentence.setAttribute('aria-pressed', String(Boolean(sentence.dataset.mark)));
}

export function bindLanding(doc) {
  doc.addEventListener('click', event => {
    const root = event.target.closest?.('.land');
    if (!root) return;
    const pen = event.target.closest('[data-pen]'), sentence = event.target.closest('.ls');
    if (pen) root.querySelectorAll('[data-pen]').forEach(button => button.setAttribute('aria-pressed', String(button === pen)));
    else if (sentence) markSentence(sentence, root);
  });
  doc.addEventListener('keydown', event => {
    const sentence = event.target.closest?.('.land .ls');
    if (!sentence || event.repeat || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();markSentence(sentence, sentence.closest('.land'));
  });
}
