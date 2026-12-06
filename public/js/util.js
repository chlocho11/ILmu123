// Small DOM and text helpers shared by every screen.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const esc = t => String(t ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
export const nowY = new Date().getFullYear();

let toastT;
export function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms);
}

// One sheet at a time. open(html) puts it in #sheet (the app shell's bottom sheet) and returns
// the pane so callers can wire events; close() hides it again. Kept for modules that predate
// the sheet router (auth.js, and the orb in step 2 will take over the same element).
const listeners = new Set();
export function onPanelClose(fn) { listeners.add(fn); }
export function open(html) {
  const sheet = $('#sheet'), pane = $('#sheetIn');
  pane.innerHTML = html;
  $('#scrim').hidden = false; sheet.hidden = false;
  requestAnimationFrame(() => sheet.classList.add('on'));
  sheet.__depth = (sheet.__depth || 0) + 1;
  const f = pane.querySelector('[autofocus]'); if (f) setTimeout(() => f.focus(), 50);
  return pane;
}
export function close() {
  const sheet = $('#sheet');
  if (sheet.__depth > 1) { sheet.__depth--; return; }
  sheet.__depth = 0;
  sheet.classList.remove('on');
  $('#scrim').hidden = true;
  $('#x').hidden = true;
  listeners.forEach(f => f());
  setTimeout(() => { sheet.hidden = true; $('#sheetIn').innerHTML = ''; }, 250);
}
export const isOpen = () => !$('#sheet').hidden;

// Labels for a story's year.
export const ylab = s => s.is_today ? 'Today' : s.year ? (s.approx ? 'c. ' : '') + s.year : 'Undated';
export const sortKey = s => s.is_today ? 99999 : (s.year ?? 90000);
export const era = a => a == null ? '' : a < 13 ? 'Childhood' : a < 21 ? 'Youth' : a < 36 ? 'Young adult' : a < 60 ? 'Raising a family' : 'Later years';

// Guess the language of a piece of text for speech and transcription.
export function langOf(text) {
  if (/[一-鿿]/.test(text)) return 'zh';
  if (/\b(saya|kami|tak|dia|sudah|pergi|dengan|rumah|kerja|dulu|anak)\b/i.test(text)) return 'ms';
  return 'en';
}
// Map a storyteller's spoken language to a speech-to-text hint.
export function asrLang(language = '') {
  const l = language.toLowerCase();
  if (/hokkien|cantonese|hakka|teochew|mandarin|chinese|华|中文|粤|福建|客家|hainan|foochow/.test(l)) return 'zh';
  if (/malay|melayu|bahasa|kelantan|terengganu|kedah|sabah|sarawak/.test(l)) return 'ms';
  if (/english|manglish/.test(l)) return 'en';
  return '';
}
export function pronoun(p) { return p?.gender === 'f' ? ['she', 'her', 'herself'] : p?.gender === 'm' ? ['he', 'his', 'himself'] : ['they', 'their', 'themselves']; }
export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
