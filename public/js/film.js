// The film: each chapter plays as a full-bleed scene with subtitles and their voice, then
// rolling credits. Ported from render()/subs()/voice()/credits() in prototype/index.html;
// voice uses /api/tts through ai.js say(), falling back to the browser voice.
import { $, esc, sleep, ylab, era, nowY, open, close } from './util.js';
import { S, person, chaptersOf, displayName } from './state.js';
import { svgScene } from './scenes.js';
import { say, stopSpeaking, ttsOn } from './ai.js';
import { go } from './app.js';
import { pron } from './path.js';

let cur = 0, lang = 'en', playing = false, film = false, prog = 0, tick = null, aud = null;

const ageOf = (c, f) => { if (!f.born) return null; if (c.today) return nowY - f.born; if (c.year) return c.year - f.born; return null; };
const voiceLangFor = (t, l) => { if (l === 'Cantonese') return 'zh-HK'; const cjk = (t.match(/[\u4e00-\u9fff]/g) || []).length, lat = (t.match(/[A-Za-z]/g) || []).length; return cjk > lat / 2 ? 'zh' : l === 'Bahasa Melayu' ? 'ms' : 'en'; };

export function renderFilm(pid) {
  const f = person(pid); if (!f) return;
  const L = chaptersOf(f.id);
  const el = $('#film');
  el.innerHTML = `
    <div class="stage" id="stage"><div class="shade"></div></div>
    <div class="grain"></div>
    <div class="top">
      <button class="tb" id="bBack">← ${esc(f.call || 'Family')}</button>
      <div class="seg" id="seg"><button data-v="path">Life path</button><button data-v="film" class="on">Film</button></div>
      <div class="sp"></div>
      <button class="tb" id="bMore">More ⋯</button>
    </div>
    <div class="head" id="head"></div>
    <div class="subs" id="subs"></div>
    <div class="bar">
      <div class="player">
        <button class="pb" id="play" aria-label="Play">▶</button>
        <div class="wave" id="wave" aria-label="Their voice"></div>
        <span class="time" id="time">0:00</span>
        <div class="lang" id="lang"><button data-l="en" class="on">EN</button><button data-l="ms">BM</button><button data-l="none">原文</button></div>
      </div>
      <div class="tline"><button class="nav" id="prev" aria-label="Previous chapter">‹</button><div class="track" id="track"></div><button class="nav" id="next" aria-label="Next chapter">›</button></div>
      <div class="note" id="note"></div>
    </div>`;
  $('#bBack', el).onclick = () => go({ name: 'person', personId: f.id });
  $('#seg', el).querySelectorAll('button').forEach(b => b.onclick = () => go(b.dataset.v === 'film' ? { name: 'film', personId: f.id } : { name: 'person', personId: f.id }));
  $('#bMore', el).onclick = () => import('./path.js').then(m => m.more());
  $('#play', el).onclick = async () => { if (!L.length) return; if (playing) { stop(); return; } film = true; while (film) { const ok = await voice(); if (!ok || !film) break; await sleep(1400); if (!film) break; if (cur === L.length - 1) { film = false; credits(); break; } render(cur + 1); } };
  $('#wave', el).onclick = () => { if (!playing) $('#play').click(); };
  $('#prev', el).onclick = () => { stop(); render(cur - 1); };
  $('#next', el).onclick = () => { stop(); if (cur === L.length - 1) return credits(); render(cur + 1); };
  $('#lang', el).querySelectorAll('button').forEach(b => b.onclick = () => { lang = b.dataset.l; $('#lang').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); subs(); });
  if (S.filmChapter != null) cur = S.filmChapter;
  S.filmChapter = null;
  render(cur);
}

function render(i) {
  const pid = S.route.personId, f = person(pid), L = chaptersOf(f.id || pid);
  if (!L.length) { $('#head').innerHTML = ''; $('#subs').innerHTML = ''; $('#track').innerHTML = ''; return; }
  cur = (i + L.length) % L.length;
  const c = L[cur];
  const stage = $('#stage');
  const old = [...stage.querySelectorAll('.scene')];
  const s = document.createElement('div'); s.className = 'scene';
  s.innerHTML = (f.photos && f.photos[c.id]) ? `<img alt="" src="${esc(f.photos[c.id])}">` : svgScene(c.scene);
  stage.prepend(s);
  requestAnimationFrame(() => requestAnimationFrame(() => s.classList.add('on')));
  old.forEach(o => { o.classList.remove('on'); setTimeout(() => o.remove(), 1300); });
  $('#head').innerHTML = `<div class="fade"><div class="kick">Chapter ${cur + 1} · ${esc(ylab(c))}${era(ageOf(c, f)) ? ' · ' + esc(era(ageOf(c, f))) : ''}</div><h1 class="title">${esc(c.title)}</h1><div class="place">${esc(c.place || '')}</div></div>`;
  subs();
  $('#track').innerHTML = L.map((x, k) => `<button class="yr ${k === cur ? 'on' : ''}" data-k="${k}">${esc(ylab(x))}</button>`).join('');
  $('#track').querySelectorAll('.yr').forEach(b => b.onclick = () => { stop(); render(+b.dataset.k); });
  const on = $('#track .on'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' });
  wave(c);
  stopVoice();
}

export function subs() {
  const pid = S.route.personId, f = person(pid), L = chaptersOf(f.id || pid);
  if (!L.length) return;
  const c = L[cur];
  $('#subs').innerHTML = `<div class="fade"><div class="speaker">${esc(f.call || f.name)} · in ${esc(f.talkLang || 'their words')}</div><div class="orig">“${esc(c.original)}”</div>${lang !== 'none' && (lang === 'en' ? c.en : c.ms) && (lang === 'en' ? c.en : c.ms) !== c.original ? `<div class="tr">${esc(lang === 'en' ? c.en : c.ms)}</div>` : ''}</div>`;
}

const N = 64; let dur = 8;
function wave(c) {
  let h = 0; for (const ch of c.original || '') h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  $('#wave').innerHTML = Array.from({ length: N }, (_, k) => { h = (h * 1103515245 + 12345) >>> 0; const v = .25 + ((h >>> 8) % 100) / 100 * .75 * Math.sin(Math.PI * k / N + .3); return `<i style="height:${Math.max(10, Math.round(v * 100))}%"></i>`; }).join('');
  const cjk = /[一-鿿]/.test(c.original || '');
  dur = Math.max(5, Math.min(40, Math.round(cjk ? [...(c.original || '')].length * .32 : (c.original || '').split(/\s+/).length * .42)));
  prog = 0; paint();
}
function paint() {
  const bars = $('#wave').children, n = Math.round(prog * N);
  for (let k = 0; k < bars.length; k++) bars[k].classList.toggle('p', k < n);
  const t = Math.round(prog * dur);
  $('#time').textContent = `0:${String(t).padStart(2, '0')} / 0:${String(dur).padStart(2, '0')}`;
}
function stopVoice() {
  clearInterval(tick); tick = null; playing = false;
  $('#play').textContent = '▶';
  stopSpeaking();
  try { aud && aud.pause(); } catch {} aud = null;
}
function stop() { film = false; stopVoice(); }

async function voice() {
  stopVoice(); playing = true; $('#play').textContent = '❚❚';
  const pid = S.route.personId, f = person(pid), c = chaptersOf(f.id || pid)[cur], t0 = performance.now();
  $('#note').textContent = ttsOn() ? `AI voice for now. In the real app this is ${f.call}'s own voice.` : 'Computer voice for now.';
  tick = setInterval(() => { prog = Math.min(1, (performance.now() - t0) / (dur * 1000)); paint(); }, 100);
  const l = voiceLangFor(c.original || '', f.talkLang);
  try { await say(c.original, l, 0.9); } catch {}
  if (!playing) return false;
  while (playing && prog < 1) await sleep(100);
  stopVoice();
  return true;
}

/* rolling credits at the end of the film */
export function credits() {
  stop();
  const pid = S.route.personId, f = person(pid), L = chaptersOf(f.id || pid), last = L[L.length - 1];
  const [p1] = pron(f);
  const pane = open(`<div class="credits roll" id="cr"><div class="kick">A Rooted family film</div><h2 style="font-size:56px">The Life of ${esc(f.name)}</h2>${f.zh ? `<p class="zh">${esc(f.zh)}</p>` : ''}
  <h3>Starring</h3><p>${esc(f.name)}, as ${p1 === 'she' ? 'herself' : p1 === 'he' ? 'himself' : 'themselves'}</p><h3>Told in</h3><p>${esc(f.talkLang || 'their own words')}, with love</p><h3>Told by</h3>${[...new Set(L.map(c => c.toldBy).filter(Boolean))].map(n => `<p>${esc(n)}</p>`).join('') || '<p>The family</p>'}
  <h3>Chapters</h3>${L.map(c => `<p>${esc(ylab(c))} · ${esc(c.title)}</p>`).join('')}
  <h3>Made with</h3><p>Rooted · built with ILMUcode</p>${last ? `<p class="zh" style="margin-top:60px">${esc(last.original || '')}</p>` : ''}<div class="row" style="justify-content:center;margin-top:40px"><button class="btn" id="again">Watch again</button><button class="btn ghost" id="topath">Back to the path</button></div></div>`);
  $('#again', pane).onclick = () => { close(); render(0); };
  $('#topath', pane).onclick = () => { close(); go({ name: 'person', personId: f.id }); };
}
