/* The sign-in page: a real page to mark, beside the way in. Nothing here is saved. */
const PAGE = [
  [['Most of what we read leaves without a trace.', 'u'], ['A week later you remember that the piece was good, and perhaps where you were sitting, but not the sentence that made you stop.'], 'Which one do I still remember?'],
  [['A mark changes that.'], ['It takes a second, and it asks a small question: is this worth keeping?', 'y'], ['Answer it a few times a page and you are no longer only following the writer.'], ['You are deciding what you think.'], 'Fewer marks, better ones.'],
  [['Then come back.'], ['The lines you chose will be waiting, with whatever you wrote beside them.', 'r'], ['They read like a letter from the person you were that afternoon.']]
];
const PENS = [['y', 'Yellow highlighter'], ['r', 'Red highlighter'], ['g', 'Green highlighter'], ['u', 'Underline']];
const GOOGLE = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.700 1.200 9.200 3.600l6.900-6.900C35.900 2.400 30.500 0 24 0 14.600 0 6.500 5.400 2.600 13.200l8 6.200C12.400 13.700 17.700 9.500 24 9.500z"/><path fill="#4285F4" d="M47 24.600c0-1.600-.1-3.100-.4-4.600H24v9h12.900c-.6 3-2.200 5.500-4.800 7.200l7.700 6C44.400 38 47 32 47 24.600z"/><path fill="#FBBC05" d="M10.500 28.600a14.500 14.500 0 0 1 0-9.200l-8-6.200a24 24 0 0 0 0 21.600l8-6.200z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-5 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-8 6.200C6.500 42.600 14.600 48 24 48z"/></svg>';

export function landingView(text) {
  let order = 0;
  const paragraphs = PAGE.map(parts => {
    let note = '';
    const line = parts.map(part => {
      if (typeof part === 'string') { note = `<span class="lnote" style="--d:${order * .55 + .45}s">${part}</span>`; return ''; }
      const [sentence, mark] = part;
      return `<span class="ls" role="button" tabindex="0" aria-pressed="${Boolean(mark)}"${mark ? ` data-mark="${mark}" style="--d:${.4 + order++ * .55}s;--t:.6s"` : ''}>${sentence}</span>`;
    }).filter(Boolean).join(' ');
    return `<div class="lp"><p>${line}</p>${note}</div>`;
  }).join('');
  return `<main class="access land"><section class="lin"><span class="wordmark" role="img" aria-label="Kornu"></span><div><h1>Read with a pen in your hand.</h1><p>${text}</p><button class="kb" type="button" data-action="sign-in-google">${GOOGLE}Continue with Google</button><small>Your readings and notes stay with your profile.</small></div><a href="/privacy.html">Privacy</a></section>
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
