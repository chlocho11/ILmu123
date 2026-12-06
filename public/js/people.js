// Family home: everyone's page; yours is marked. Ported from home() and editPerson() in
// prototype/index.html, adapted to the shared state store and the app's hash routes.
import { $, esc, open, close, uid } from './util.js';
import { S, refresh, person, chaptersOf, isSample, displayName } from './state.js';
import { svgScene } from './scenes.js';
import { sortKey } from './util.js';
import { RELS, genOf } from './kin.js';
import { go } from './app.js';

const GL = { '-3': 'Great-grandparents', '-2': 'Grandparents', '-1': 'Parents, aunts and uncles', '0': 'Your generation', '1': 'Children' };
const myName = () => { const m = person(S.family?.meId); return m && m.name && m.name !== 'You' ? m.name : 'You'; };
const isMe = p => p && p.id === S.family?.meId;

export function renderHome() {
  const el = $('#home'), L = S.people.filter(p => !p.sample || isSample());
  if (!L.length) { el.innerHTML = ''; return; }
  const face = f => { const last = chaptersOf(f.id).slice().sort((a, b) => sortKey(b) - sortKey(a))[0]; return last ? svgScene(last.scene) : esc((displayName(f) || '?').trim()[0] || '?'); };
  const card = f => `<div class="pcw"><button class="pc ${isMe(f) ? 'me' : ''}" data-open="${esc(f.id)}"><div class="face">${face(f)}</div><b>${esc(isMe(f) ? myName() : displayName(f))}</b>${f.side ? `<small>${esc(f.side)}</small>` : ''}${f.zh ? `<div class="zh">${esc(f.zh)}</div>` : ''}<small>${esc(isMe(f) ? 'You' : f.name + (f.born ? ' · b. ' + f.born : ''))}</small><span class="cnt">${chaptersOf(f.id).length} ${chaptersOf(f.id).length === 1 ? 'story' : 'stories'}</span></button><button class="pedit" data-edit="${esc(f.id)}" aria-label="Edit ${esc(displayName(f))}">✎</button></div>`;
  const gens = [...new Set(L.map(f => f.gen ?? 0))].sort((a, b) => a - b);
  const recent = L.flatMap(f => chaptersOf(f.id).map(c => ({ c, f }))).slice(-6).reverse();
  const ylab = c => c.today ? 'Today' : c.year ? (c.approx ? 'c. ' : '') + c.year : 'Undated';
  el.innerHTML = `<div class="homein"><div class="kick">${isSample() ? 'Sample family · made up for the demo' : 'Your family'}</div><h1>${esc(S.family?.name || 'Your family')}</h1>
   <p class="lead">Everyone has their own page and life path. Tap anyone's page to watch their story. To add one, open their page and pass them the phone: Rooted chats with them directly, in their own language.</p>
   ${gens.map((g, i) => `${i ? '<div class="genline"></div>' : ''}<div class="genlab">${GL[g] || 'Family'}</div><div class="genrow">${L.filter(f => (f.gen ?? 0) === g).map(card).join('')}</div>`).join('')}
   <div class="genrow" style="margin-top:22px"><button class="pc add" id="hAdd">+ Add a family member</button></div>
   ${recent.length ? `<div class="feed"><div class="kick">Latest stories</div>${recent.map(({ c, f }) => `<div class="fi" data-f="${esc(f.id)}" data-c="${esc(c.id)}"><div class="vig">${svgScene(c.scene)}</div><div><b>${esc(c.title)}</b><small>${esc(isMe(f) ? 'Your page' : displayName(f) + "'s page")} · ${esc(ylab(c))}${c.toldBy ? ' · told by ' + esc(c.toldBy) : ''}</small></div></div>`).join('')}</div>` : ''}
   <div class="row" style="margin-top:34px"><button class="btn ghost" id="hAbout">What is Rooted?</button>${isSample() ? '<button class="btn ghost" id="hOwn">Start my own family</button>' : ''}${S.store.mode === 'local' && S.cfg.supabaseUrl ? '<button class="btn ghost" id="hSign">Sign in</button>' : ''}</div></div>`;
  el.scrollTop = 0;
  el.querySelectorAll('[data-open]').forEach(b => b.onclick = () => go({ name: 'person', personId: b.dataset.open }));
  el.querySelectorAll('[data-edit]').forEach(b => b.onclick = e => { e.stopPropagation(); editPerson(b.dataset.edit); });
  el.querySelectorAll('.fi').forEach(r => r.onclick = () => { go({ name: 'film', personId: r.dataset.f }); S.filmChapter = r.dataset.c; });
  $('#hAdd').onclick = addPerson;
  $('#hAbout').onclick = () => go({ name: 'landing', personId: null });
  const own = $('#hOwn'); if (own) own.onclick = () => import('./family-setup.js').then(m => m.startFamilyChat());
  const sign = $('#hSign'); if (sign) sign.onclick = async () => { const { welcome } = await import('./auth.js'); welcome(true); };
}

export function openPage(id) { go({ name: 'person', personId: id }); }

function addPerson() {
  const pane = open(`<div class="kick">${esc(S.family?.name || '')}</div><h2>Add a family member</h2><div class="lead">They get their own page and life path. Anyone in the family can add to it.</div>
  <div class="fld"><label class="l">What do you call them?</label><input type="text" id="nc" placeholder="Ah Ma, Atuk, Paati, Uncle Wei..."></div>
  <div class="g2"><div class="fld"><label class="l">Full name</label><input type="text" id="nn"></div><div class="fld"><label class="l">Born</label><input type="number" id="nb" inputmode="numeric"></div></div>
  <div class="g2"><div class="fld"><label class="l">They are your</label><select id="nr">${RELS.map(r => `<option>${r[0]}</option>`).join('')}</select></div><div class="fld"><label class="l">Name in another script</label><input type="text" id="nz" placeholder="林亚才"></div></div>
  <div class="row"><button class="btn amb" id="mk">Add →</button></div>`);
  $('#mk', pane).onclick = async () => {
    const v = id => ($(id, pane).value || '').trim();
    const rel = v('#nr'), g = genOf(rel);
    await S.store.upsertPerson({ id: uid(), call: v('#nc') || v('#nn') || 'Family', name: v('#nn') || v('#nc') || 'Family', zh: v('#nz'), born: parseInt(v('#nb')) || null, rel, gen: g, side: '', talkLang: '', photos: {} });
    await refresh();
    close();
  };
}

export function editPerson(id) {
  const f = person(id); if (!f) return;
  const me = isMe(f);
  const pane = open(`<div class="kick">${esc(S.family?.name || '')}</div><h2>Edit ${esc(me ? 'your details' : displayName(f))}</h2>
  <div class="g2"><div class="fld"><label class="l">${me ? 'Your name' : 'What you call them'}</label><input type="text" id="ec" value="${esc(me ? f.name : f.call)}"></div><div class="fld"><label class="l">${me ? 'What the family calls you' : 'Real name'}</label><input type="text" id="en" value="${esc(me ? f.call : f.name)}"></div></div>
  <div class="g2"><div class="fld"><label class="l">Born</label><input type="number" id="eb" value="${esc(f.born || '')}"></div><div class="fld"><label class="l">Other script</label><input type="text" id="ez" value="${esc(f.zh || '')}"></div></div>
  ${me ? '' : `<div class="fld"><label class="l">They are your</label><select id="er">${RELS.map(r => `<option ${r[0] === f.rel ? 'selected' : ''}>${r[0]}</option>`).join('')}</select></div>`}
  <div class="row"><button class="btn amb" id="es">Save</button>${me ? '' : `<button class="btn ghost" id="ed" style="margin-left:auto">Remove ${esc(displayName(f))}</button>`}</div>`);
  $('#es', pane).onclick = async () => {
    const v = i => ($(i, pane).value || '').trim();
    const patch = me
      ? { name: v('#ec') || f.name, call: v('#en') || f.name }
      : { call: v('#ec') || f.call, name: v('#en') || f.call, rel: v('#er'), gen: genOf(v('#er')) };
    patch.born = parseInt(v('#eb')) || null; patch.zh = v('#ez');
    await S.store.updatePerson(f.id, patch);
    await refresh();
    close();
  };
  let sure = false;
  const d = $('#ed', pane);
  if (d) d.onclick = async () => {
    if (!sure) { sure = true; d.textContent = chaptersOf(f.id).length ? `Tap again: deletes ${chaptersOf(f.id).length} stories too` : 'Tap again to remove'; return; }
    await S.store.removePerson(f.id);
    await refresh();
    close();
  };
}
