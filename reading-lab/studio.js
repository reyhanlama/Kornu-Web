const frame = document.querySelector('#preview');
const examplePicker = document.querySelector('#example-picker');
const devicePicker = document.querySelector('#device-picker');
const picker = document.querySelector('.proto-picker');
const highlight = picker.querySelector('.proto-picker-highlight');
const items = [...picker.querySelectorAll('.proto-picker-item')];
const designs = ['paper', 'focus', 'previous', 'workspace', 'desk', 'softdesk'];
let current = 0;

function showExample(reset = false, initial = false) {
  frame.contentWindow.postMessage({
    type:'kornu-reading-lab', scenario:examplePicker.value, reset, initial
  }, location.origin);
}

function moveHighlight() {
  const button = items[current];
  highlight.style.width = button.offsetWidth + 'px';
  highlight.style.transform = `translateX(${button.offsetLeft}px)`;
}

function setActive(index) {
  if (index < 0 || index >= designs.length) return;
  current = index;
  items.forEach((button, position) => {
    button.toggleAttribute('data-active', position === index);
    if (position === index) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });
  const url = new URL(location);
  url.searchParams.set('v', index + 1);
  history.replaceState(null, '', url);
  frame.src = 'frame.html?design=' + designs[index];
  const theme = new URLSearchParams(location.search).get('theme');
  if (['dark','light'].includes(theme) && designs[index] === 'softdesk') frame.src += '&theme=' + theme;
  moveHighlight();
}

function handleShortcut(event) {
  if (event.isComposing || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey ||
      event.target.closest('input,textarea,select,[contenteditable="true"]') ||
      !event.target.ownerDocument.getSelection().isCollapsed) return;
  const number = Number.parseInt(event.key, 10);
  if (number >= 1 && number <= designs.length) setActive(number - 1);
  else if (event.key === 'ArrowRight') setActive((current + 1) % designs.length);
  else if (event.key === 'ArrowLeft') setActive((current - 1 + designs.length) % designs.length);
  else if (event.key.toLowerCase() === 'r') setActive(current);
  else return;
  event.preventDefault();
}

examplePicker.onchange = () => showExample();
devicePicker.onchange = () => { frame.dataset.device = devicePicker.value; };
document.querySelector('#reset').onclick = () => showExample(true);
items.forEach((button, index) => button.onclick = () => setActive(index));
frame.addEventListener('load', () => {
  showExample(false, true);
  frame.contentDocument.addEventListener('keydown', handleShortcut);
});
window.addEventListener('resize', moveHighlight);
document.addEventListener('keydown', handleShortcut);
const requested = Number.parseInt(new URLSearchParams(location.search).get('v'), 10);
setActive(requested >= 1 && requested <= designs.length ? requested - 1 : 3);
requestAnimationFrame(() => requestAnimationFrame(() => picker.setAttribute('data-ready', '')));
