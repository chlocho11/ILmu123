// Add a story: the talk orb chats with the storyteller, then the transcript is arranged into
// chapters and shown for checking before saving. Ported from addStory()/pasteMode()/arrange()/
// prompt()/guess()/confirmView() in prototype/index.html; the AI call is /api/ai "arrange".
import { $, esc, open, close, uid, ylab } from './util.js';
import { S, refresh, person, chaptersOf, displayName } from './state.js';
import { svgScene, SCENES } from './scenes.js';
import { openOrb } from './orb.js';
import { aiOn, orbHeaders } from './ai.js';
import { go } from './app.js';
import { redrawPath } from './path.js';

const EXAMPLE = `Last time I work at the tin mine in Kampar, 1962 I was only 15. Very hot, the water up to here (knee). My boss call me "budak kecil" because I so skinny. I give all the money to my mother.

1970 I open my own bicycle repair shop in Kampar town, just one table outside the coffee shop. Your Ah Ma always bring me lunch in tiffin carrier, every day, rain also come.

后来1987年我们搬去巴生，因为你爸爸在港口找到工作。那时候没有钱，一家人住一间房。

Now I only want you all study hard, don't fight with your brothers. Family first.`;
const known = pid => chaptersOf(pid).map(c => ylab(c) + ' ' + c.title).join('; ') || 'none';

export function addStory(opt = {}) {
  const f = person(opt.personId || S.route.personId) || person(S.family?.meId);
  if (!f) return;
  openOrb({
    mode: 'story',
    teller: { ...f, isMe: f.id === S.family?.meId },
    known: known(f.id),
    gap: opt.gap || null,
    today: !!opt.today,
    story: opt.story || null,
    onTalkLang: async l => { await S.store.updatePerson(f.id, { talkLang: l }); await refresh(); },
    onDone: (transcript, ctx) => arrange(transcript, opt, 'chat', { ...ctx, personId: f.id }),
  });
}

/* typed or pasted story: arrange it; if it is too thin to write well, switch to a chat (with voice) to get more */
export function pasteMode(opt = {}) {
  const f = person(opt.personId || S.route.personId) || person(S.family?.meId); if (!f) return;
  const pane = open(`<div class="kick">Add a story · ${esc(f.call)}</div><h2>Type or paste the story</h2>
  <div class="lead">Any language, as messy as it came out, even several memories at once. If there's not enough to write a good chapter, the story-keeper will chat with you to fill in the gaps.</div>
  <div class="fld"><textarea class="big" id="raw" placeholder="e.g. 1962 I work at the tin mine in Kampar, only 15 years old..."></textarea></div>
  <div class="row"><button class="btn amb" id="go">Arrange into chapters →</button><button class="btn ghost" id="back">💬 Chat instead</button></div>`);
  $('#back', pane).onclick = () => { close(); addStory(opt); };
  $('#go', pane).onclick = () => { const t = $('#raw', pane).value.trim(); if (!t) return $('#raw', pane).focus(); arrange(t, opt, 'paste', { personId: f.id }); };
}

/* ---- arrange a transcript into chapters ---- */
async function arrange(text, opt, from, ctx = {}) {
  const f = person(ctx.personId || S.route.personId) || person(S.family?.meId); if (!f) return;
  if (from !== 'chat') open(`<div class="kick">Writing ${esc(f.call)}'s story</div><h2>Putting it on the path</h2><div class="load"><i></i><i></i><i></i><span id="lt">Finding the years and places...</span></div>`);
  const tips = ['Finding the years and places...', 'Keeping their own words...', 'Translating to English and BM...', 'Writing the summary...']; let mi = 0;
  const iv = setInterval(() => { const l = $('#lt'); if (l) l.textContent = tips[++mi % tips.length]; }, 1600);
  let res, used = 'ai';
  try {
    if (!aiOn()) throw 0;
    const r = await fetch('/api/ai', { method: 'POST', headers: await orbHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ task: 'arrange', teller: { call: f.call, name: f.name, born: f.born, place: f.place, language: f.talkLang }, known: known(f.id), transcript: text, people: [], gap: opt.gap || null }) });
    if (!r.ok) throw 0;
    const j = await r.json();
    if (!j || !Array.isArray(j.chapters) || !j.chapters.length) throw 0;
    res = j;
  } catch (e) { used = 'guess'; res = guess(text, opt, f); }
  clearInterval(iv);
  if (from === 'paste') {
    const thin = text.split(/\s+/).length < 45 || !/\b(19|20)\d{2}\b|\d+\s*(years? old|tahun|岁)/i.test(text);
    res.enough = !thin;
    res.followup = thin ? `Wah, thanks for this! I want to write it properly for ${f.call}. Roughly what year was this ah, and where were they living?` : '';
    if (res.enough === false) {
      openOrb({ mode: 'story', teller: { ...f, isMe: f.id === S.family?.meId }, known: known(f.id), gap: opt.gap || null, today: !!opt.today, story: opt.story || null,
        onDone: (tr, c2) => arrange(tr, opt, 'chat', { ...c2, personId: f.id }) },
        [{ role: 'me', text }, { role: 'ai', text: res.followup || 'Thanks for sharing! Tell me a bit more ah: roughly when was this, and who was there?' }]);
      return;
    }
  }
  confirmView(res, used, opt, ctx, f.id);
}

/* Offline: rule-based split into chapters (guess() from the prototype) */
const KW = [['school', /school|sekolah|学校|读书|teacher|cikgu/i], ['stall', /market|pasar|sell|jual|卖|stall|kedai|shop/i], ['shophouse', /married|wedding|kahwin|结婚|met your|girlfriend|boyfriend|love/i], ['bus', /bus|moved|pindah|搬|city|bandar|KL|Kuala Lumpur/i], ['factory', /work|kerja|工作|mine|lombong|factory|kilang|estate|office|job/i], ['festival', /new year|raya|deepavali|新年|festival|perayaan|christmas/i], ['kampung', /kampung|village|house|rumah|房子|small|kecil|child/i]];
const QB = { Childhood: ['What did your house look like when you were small?', 'What games did you play as a child?'] };
function guess(text, opt, f) {
  const parts = text.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean).map(p => p.split('\n').filter(l => !/^Story-keeper:/.test(l)).map(l => l.replace(/^[^:]{1,20}:\s*/, '')).join(' ')).filter(Boolean);
  const chunks = parts.length > 4 ? [parts.join(' ')] : parts;
  return { chapters: chunks.map(p => {
    const m = p.match(/\b(19[2-9]\d|20[0-2]\d)\b/), ag = p.match(/(\d{1,2})\s*(years? old|tahun|岁)/i), today = /\bnow\b|sekarang|现在|today|hari ini/i.test(p);
    let y = m ? +m[1] : ag && f.born ? f.born + +ag[1] : opt.gap ? Math.round((opt.gap[0] + opt.gap[1]) / 2) : null;
    const sc = today || opt.today ? 'today' : (KW.find(k => k[1].test(p)) || ['generic'])[0];
    const first = (p.split(/(?<=[.!?。！？])\s*/)[0] || p).replace(/^(last time|dulu|以前)\s*/i, '');
    return { year: today || opt.today ? null : y, approx: !m, today: !!(today || opt.today), title: first.split(/\s+/).slice(0, 6).join(' ').replace(/[.,，。]$/, '').slice(0, 48), place: (p.match(/\b(?:in|at|di|to)\s+([A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)?)/) || [, ''])[1], scene: sc, original: p.slice(0, 220), en: '', ms: '', summary: p.slice(0, 200), people: [], ask: QB.Childhood };
  }), traits: [] };
}

/* summary to check, then OK to save (confirmView from the prototype, writing through the store) */
function confirmView(res, used, opt, ctx, pid) {
  const f = person(pid); if (!f) return;
  const items = res.chapters.map(c => ({ id: uid(), personId: f.id, toldBy: displayName(person(S.family?.meId)) || 'You', year: c.today ? null : (c.year ? +c.year : null), approx: !!c.approx, today: !!c.today, title: c.title || 'A memory', place: c.place || '', scene: SCENES.includes(c.scene) ? c.scene : 'generic', original: c.original || '', en: c.en || c.original || '', ms: c.ms || c.original || '', summary: c.summary || '', people: (c.people || []).map(p => typeof p === 'string' ? p : (p.name || p.mention)).filter(Boolean), ask: (c.ask || []).slice(0, 3) }));
  const pane = open(`<div class="kick">Here's what I wrote</div><h2>${f.id === S.family?.meId ? 'Your' : esc(f.call) + "'s"} story</h2><div class="lead">Check it. Change anything that's not right, then tap OK to save it to the life path.</div>
    ${used === 'ai' ? '' : '<div class="lead" style="margin-top:6px">Offline mode wrote a simple version.</div>'}
    ${items.map((c, k) => `<div class="sumcard" data-k="${k}"><div class="vig">${svgScene(c.scene)}</div><div class="fld" style="margin:0">
      <div class="g2"><input type="text" data-f="yl" value="${esc(c.today ? 'Today' : c.year ?? '')}" placeholder="Year" aria-label="Year"><input type="text" data-f="title" value="${esc(c.title)}" aria-label="Title"></div>
      <input type="text" data-f="place" value="${esc(c.place)}" placeholder="Place" aria-label="Place">
      <textarea data-f="summary" aria-label="Summary">${esc(c.summary)}</textarea>
      ${c.original ? `<div class="lead" style="font-family:'Noto Serif SC',serif">“${esc(c.original)}”</div>` : ''}</div></div>`).join('')}
    <div class="row"><button class="btn amb" id="ok">OK, save it</button>${ctx.msgs ? '<button class="btn ghost" id="more2">Not yet, talk more</button>' : ''}<button class="btn ghost" id="drop">Discard</button></div>`);
  pane.querySelectorAll('.sumcard').forEach(cd => { const c = items[+cd.dataset.k]; cd.querySelectorAll('[data-f]').forEach(el => el.oninput = () => {
    if (el.dataset.f === 'yl') { const v = el.value.trim(); c.today = /today|now|kini|现在/i.test(v); const m = v.match(/\d{4}/); c.year = c.today ? null : m ? +m[0] : null; c.approx = /c\.|~|about|sekitar/i.test(v); }
    else if (el.dataset.f === 'summary') c.summary = el.value;
    else c[el.dataset.f] = el.value; }); });
  $('#ok', pane).onclick = async () => {
    for (const c of items) await S.store.upsertChapter({ ...c, year: c.year, familyId: S.family.id });
    // traits from the AI are stored on the person as portrait hints (kept simple: skip in offline mode)
    close();
    go({ name: 'person', personId: f.id });
    redrawPath(items.map(c => c.id));
  };
  const m2 = $('#more2', pane);
  if (m2) m2.onclick = () => addStory(Object.assign({}, opt, { personId: f.id }));
  $('#drop', pane).onclick = () => close();
}
