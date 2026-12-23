// The policy reads without this file. It adds the app's appearance, the reading strip and the drawn highlights.
let dark = false;
try { dark = localStorage.getItem('kornu.appearance.v1') === 'dark'; } catch {}
if (dark) {
  document.documentElement.dataset.theme = 'dark';
  document.querySelector('meta[name="theme-color"]').content = '#141310';
}

document.addEventListener('DOMContentLoaded', () => {
  const sections = [...document.querySelectorAll('.ptext section')], marks = [...document.querySelectorAll('.ptext mark')];
  const links = sections.map(section => document.querySelector(`.pdesk a[href="#${section.id}"]`));
  const strip = document.querySelector('.pdesk .strip');

  // One piece per section, as long as the section is, with a tick for each highlighted line.
  const total = sections.reduce((sum, section) => sum + section.textContent.length, 0);
  const fills = sections.map(section => {
    const piece = document.createElement('i'), fill = document.createElement('u');
    piece.style.flex = `${section.textContent.length / total} 1 0`;
    piece.append(fill);strip.append(piece);
    return fill;
  });
  const ticks = marks.map(mark => {
    const tick = document.createElement('em');
    tick.style.background = `var(--t${mark.dataset.mark})`;
    strip.append(tick);
    return tick;
  });

  // A section picked from the contents stays current until the reader scrolls on.
  let queued = false, chosen = -1;
  const update = () => {
    queued = false;
    const end = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    // The reading line sits near the top, and drops to the bottom over the last stretch so the final sections can be reached.
    const line = innerHeight * (.2 + .8 * Math.max(0, 1 - (end - scrollY) / (innerHeight * .6)));
    let current = 0;
    sections.forEach((section, i) => {
      const box = section.getBoundingClientRect();
      if (box.top <= line) current = i;
      fills[i].style.width = `${Math.min(1, Math.max(0, (line - box.top) / box.height)) * 100}%`;
    });
    if (chosen >= 0) current = chosen;
    links.forEach((link, i) => i === current ? link.setAttribute('aria-current', 'true') : link.removeAttribute('aria-current'));
  };
  const place = () => {
    marks.forEach((mark, i) => {
      const section = mark.closest('section'), box = section.getBoundingClientRect(), piece = fills[sections.indexOf(section)].parentNode;
      ticks[i].style.left = `${piece.offsetLeft + piece.offsetWidth * (mark.getBoundingClientRect().top - box.top) / box.height}px`;
    });
    update();
  };
  addEventListener('scroll', () => { if (!queued) { queued = true;requestAnimationFrame(update); } }, {passive:true});
  links.forEach((link, i) => link.addEventListener('click', () => { chosen = i;update(); }));
  for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(type, () => { chosen = -1; }, {passive:true});
  addEventListener('resize', place);
  document.fonts.ready.then(place);
  place();

  const seen = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) { entry.target.classList.remove('wait');seen.unobserve(entry.target); }
  }), {rootMargin:'0px 0px -18% 0px'});
  marks.forEach(mark => { mark.classList.add('wait');seen.observe(mark); });
});
