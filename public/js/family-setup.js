// Start your family: the family chat (talk orb in family mode) plus the tree check page.
// Ported from buildFamily() and familyConfirm() in prototype/index.html; window.claude became
// the /api/ai "tree" task, and the checked tree is saved through state.saveFamily().
import { $, esc, open, close } from './util.js';
import { saveFamily } from './state.js';
import { openOrb, LANGS } from './orb.js';
import { genOf } from './kin.js';
import { go } from './app.js';
import { aiOn, orbHeaders } from './ai.js';

export function startFamilyChat() {
  const setup = { id: '__setup', call: '', name: '', born: null, talkLang: '' };
  openOrb({
    mode: 'family',
    teller: setup,
    onTalkLang: l => { setup.talkLang = l; },
    onDone: (transcript, ctx) => buildFamily(transcript, setup, ctx),
  });
}

/* --- turn the family chat into a tree, check it, then create the family --- */
async function buildFamily(transcript, setup, ctx) {
  const tips = ['Drawing the family tree...', 'Putting everyone in the right generation...', 'Almost done ah...'];
  const pane = open(`<div class="kick">Start your family</div><h2>One second ah...</h2><div class="load"><i></i><i></i><i></i><span id="lt">${tips[0]}</span></div>`);
  const iv = setInterval(() => { const l = $('#lt', pane); if (l) l.textContent = tips[Math.floor(Date.now() / 1600) % 3]; }, 400);
  let t = null;
  if (aiOn()) {
    try {
      const r = await fetch('/api/ai', { method: 'POST', headers: await orbHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ task: 'tree', transcript }) });
      if (r.ok) t = await r.json();
    } catch { t = null; }
  }
  clearInterval(iv);
  if (!t || !t.people) t = { family: 'Our family', me: { name: '', call: '' }, people: [] };
  familyConfirm(t, setup, ctx);
}

const GLAB = { '-3': 'Great-grandparents', '-2': 'Grandparents', '-1': 'Parents, aunts and uncles', '0': 'Your generation', '1': 'Children', '2': 'Grandchildren' };
const relOptions = rels => rels.map(r => `<option>${r[0]}</option>`).join('');
const RELS = [['Grandmother', -2], ['Grandfather', -2], ['Great-grandmother', -3], ['Great-grandfather', -3], ['Mother', -1], ['Father', -1], ['Aunt', -1], ['Uncle', -1], ['Sibling', 0], ['Cousin', 0], ['Spouse', 0], ['Child', 1], ['Niece or nephew', 1], ['Grandchild', 2]];

function familyConfirm(t, setup, ctx) {
  const people = t.people.map(p => ({ call: p.call || '', name: p.name || '', zh: p.zh || '', born: p.born || '', rel: p.rel, side: p.side || '' }));
  const me = { name: (t.me && t.me.name) || '', call: (t.me && t.me.call) || '' };
  let fam = t.family || 'Our family';
  const draw = () => {
    const gens = [-3, -2, -1, 0, 1, 2].filter(g => people.some(p => genOf(p.rel) === g) || g === 0);
    const pane = open(`<div class="kick">Here's your family tree</div><h2>Got anything wrong?</h2><div class="lead">Fix names, change who's who, remove or add people. You can still change all this later.</div>
    <div class="fld"><label class="l">Family name</label><input type="text" id="ff" value="${esc(fam)}"></div>
    ${gens.map(g => `<div class="genlab">${GLAB[g]}</div>
      ${g === 0 ? `<div class="sumcard" style="grid-template-columns:1fr"><div class="g2"><input type="text" id="myn" value="${esc(me.name)}" placeholder="Your name" aria-label="Your name"><input type="text" id="myc" value="${esc(me.call)}" placeholder="What the family calls you" aria-label="What the family calls you"></div><div class="meta">This is you · your own page</div></div>` : ''}
      ${people.map((p, i) => genOf(p.rel) === g ? `<div class="sumcard" style="grid-template-columns:1fr" data-i="${i}"><div class="g2"><input type="text" data-f="call" value="${esc(p.call)}" placeholder="What you call them" aria-label="What you call them"><input type="text" data-f="name" value="${esc(p.name)}" placeholder="Real name" aria-label="Real name"></div>
        <div class="g2"><select data-f="rel" aria-label="Relation">${RELS.map(r => `<option ${r[0] === p.rel ? 'selected' : ''}>${r[0]}</option>`).join('')}</select><input type="text" data-f="zh" value="${esc(p.zh)}" placeholder="Chinese / Tamil name" aria-label="Other script"></div>
        <div class="g2"><input type="number" data-f="born" value="${esc(p.born)}" placeholder="Born (optional)" aria-label="Born"><div class="row" style="margin:0;justify-content:space-between"><span class="meta">${esc(p.side)}</span><button class="btn ghost" data-del="${i}" style="padding:6px 12px">Remove</button></div></div></div>` : '').join('')}`).join('')}
    <div class="row"><button class="btn ghost" id="addp">+ Add someone</button></div>
    <div class="row"><button class="btn amb" id="okf">OK, create our family</button>${ctx && ctx.msgs ? '<button class="btn ghost" id="moref">Talk more</button>' : ''}</div>`);
    pane.querySelectorAll('.sumcard[data-i]').forEach(cd => { const p = people[+cd.dataset.i]; cd.querySelectorAll('[data-f]').forEach(el => el.oninput = el.onchange = () => { p[el.dataset.f] = el.value; if (el.dataset.f === 'rel') draw(); }); });
    pane.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { people.splice(+b.dataset.del, 1); draw(); });
    $('#ff', pane).oninput = e => fam = e.target.value;
    $('#myn', pane).oninput = e => me.name = e.target.value;
    $('#myc', pane).oninput = e => me.call = e.target.value;
    $('#addp', pane).onclick = () => { people.push({ call: '', name: '', zh: '', born: '', rel: 'Aunt', side: '' }); draw(); const ins = pane.querySelectorAll('[data-f=call]'); ins[ins.length - 1].focus(); };
    const mf = $('#moref', pane); if (mf) mf.onclick = () => openOrb({ mode: 'family', teller: setup, onDone: (tr, c2) => buildFamily(tr, setup, c2) }, ctx.msgs.filter(m => !m.end && !m.greet).concat([{ role: 'ai', text: 'Okay okay, who else we should add ah?' }]));
    $('#okf', pane).onclick = async () => {
      const list = people.filter(p => (p.call || p.name).trim());
      await saveFamily({
        family: { name: fam.trim() || 'Our family', meId: 'me' },
        people: [...list.map((p, i) => ({ id: 'p' + i, call: (p.call || p.name).trim(), name: (p.name || p.call).trim(), zh: p.zh.trim(), born: parseInt(p.born) || null, rel: p.rel, side: p.side, gen: genOf(p.rel), talkLang: '' })),
          { id: 'me', call: me.call.trim() || me.name.trim() || 'You', name: me.name.trim() || 'You', zh: '', born: null, rel: 'You', side: '', gen: 0, talkLang: setup.talkLang || '' }],
        relations: [], chapters: [],
      });
      close();
      go({ name: 'home', personId: null });
    };
  };
  draw();
}
