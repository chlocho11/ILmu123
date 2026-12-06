// Rooted app shell. Picks the data store (local or Supabase), boots with the saved family
// (or landing for a new visitor), and switches the four pages with hash routes:
//   #/  landing, #/home  family tree, #/p/<personId>  life path, #/p/<personId>/film  film.
// The browser Back button goes film -> person -> home, and closes any open sheet first.
import { $, esc, toast } from './util.js';
import { S, on, refresh, person, isSample, chaptersOf, peopleInTree, displayName, loadSampleFamily } from './state.js';
import { localStore, cloudStore } from './store.js';
import { welcome, familyGate } from './auth.js';

/* ---------- routing ---------- */
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const m = h.match(/^p\/([^/]+)(\/film)?$/);
  if (m) return { name: m[2] ? 'film' : 'person', personId: decodeURIComponent(m[1]) };
  if (h === 'home') return { name: 'home', personId: null };
  return { name: 'landing', personId: null };
}
export function go(route) {
  const hash = route.name === 'landing' ? '#/' : route.name === 'home' ? '#/home'
    : route.name === 'film' ? `#/p/${encodeURIComponent(route.personId)}/film` : `#/p/${encodeURIComponent(route.personId)}`;
  closeSheetVis();
  if (location.hash !== hash) history.pushState({ sheet: false }, '', hash);
  S.route = route;
  render();
}
// Back either closes an open sheet or walks the page stack; both end in a fresh render.
function onPop() {
  closeSheetVis();
  if (history.state?.sheet) { history.back(); return; } // the sheet's own entry: pop through it
  S.route = parseHash();
  render();
}

/* ---------- bottom sheet ---------- */
function sheetOpen() { return !$('#sheet').hidden; }
function openSheet(html) {
  $('#sheetIn').innerHTML = html;
  $('#scrim').hidden = false; $('#sheet').hidden = false;
  requestAnimationFrame(() => $('#sheet').classList.add('on'));
  // Its own history entry, so Back closes the sheet before leaving the page.
  history.pushState({ sheet: true }, '', location.hash);
  return $('#sheetIn');
}
function closeSheetVis() {
  if (!sheetOpen()) return false;
  $('#sheet').classList.remove('on');
  $('#scrim').hidden = true;
  setTimeout(() => { $('#sheet').hidden = true; $('#sheetIn').innerHTML = ''; }, 250);
  return true;
}
function closeSheet() { // user close (scrim tap or a ✕ button)
  if (!closeSheetVis()) return false;
  if (history.state?.sheet) history.back();
  return true;
}
$('#scrim').onclick = () => closeSheet();
$('#x').onclick = () => closeSheet();

/* ---------- pages (skeletons; steps 1, 4, 5, 7 and 8 fill them in) ---------- */
function renderLanding() {
  $('#landing').innerHTML = `
    <div class="page">
      <div class="kick">Rooted · 家史 · an AI family historian</div>
      <h1>Before the stories are gone.</h1>
      <p class="lead">Talk. Rooted chats with your family in the language they're comfortable with, listens like a friend, and turns every memory into a family film.</p>
      <div class="row">
        <button class="btn amb" id="lStart">Start your family →</button>
        <button class="btn ghost" id="lSample">See a sample family</button>
      </div>
      ${S.cfg.supabaseUrl ? '<p class="lead" style="margin-top:26px"><a href="#" id="lSign">Sign in</a> if your family is already here.</p>' : ''}
    </div>`;
  $('#lStart').onclick = () => toast('The family chat comes with step 3'); // step 3: openOrb({mode:'family'})
  $('#lSample').onclick = async () => {
    await loadSampleFamily();
    go({ name: 'home', personId: null });
  };
  const sign = $('#lSign');
  if (sign) sign.onclick = e => { e.preventDefault(); welcome(true); };
}

function renderHome() {
  const f = S.family;
  const people = peopleInTree();
  $('#home').innerHTML = `
    <div class="page">
      <div class="kick">${isSample() ? 'Sample family · made up for the demo' : 'Your family'}</div>
      <h1>${esc(f?.name || 'Your family')}</h1>
      ${isSample() ? `<div class="row"><button class="btn ghost" id="hOwn">Start my own family</button></div>` : ''}
      ${S.store.mode === 'local' && S.cfg.supabaseUrl ? '<p class="lead" style="margin-top:18px"><a href="#" id="hSign">Sign in</a> to save this family online and share it with relatives.</p>' : ''}
      <div class="cards">
        ${people.map(p => `
          <button class="pcard" data-id="${esc(p.id)}">
            <b>${esc(displayName(p))}</b>
            <span>${esc(p.name !== p.call ? p.name : '')} ${p.born ? '· b. ' + p.born : ''}</span>
            <small>${chaptersOf(p.id).length} ${chaptersOf(p.id).length === 1 ? 'story' : 'stories'}${p.id === f?.meId ? ' · your page' : ''}</small>
          </button>`).join('')}
      </div>
    </div>`;
  $('#home').querySelectorAll('.pcard').forEach(b => b.onclick = () => go({ name: 'person', personId: b.dataset.id }));
  const own = $('#hOwn');
  if (own) own.onclick = () => toast('The family chat comes with step 3');
  const hSign = $('#hSign');
  if (hSign) hSign.onclick = e => { e.preventDefault(); welcome(true); };
}

function renderPerson() {
  const p = person(S.route.personId);
  if (!p) return go({ name: 'home', personId: null });
  const n = chaptersOf(p.id).length;
  $('#person').innerHTML = `
    <div class="page">
      <div class="row" style="margin-bottom:22px">
        <button class="btn ghost sm" id="pBack">← Family</button>
        <div class="seg" role="tablist">
          <button role="tab" class="${S.route.name === 'person' ? 'on' : ''}" data-v="path">Life path</button>
          <button role="tab" class="${S.route.name === 'film' ? 'on' : ''}" data-v="film">Film</button>
        </div>
      </div>
      <div class="kick">${p.id === S.family?.meId ? 'Your page' : esc(displayName(p)) + "'s page"} · ${n} ${n === 1 ? 'chapter' : 'chapters'}</div>
      <h1>The Life of ${esc(displayName(p))}</h1>
      <p class="lead">${esc(p.name)}${p.born ? ' · born ' + p.born : ''}${p.zh ? ' · ' + esc(p.zh) : ''}</p>
      <p class="lead">The life path and its chapter stops are step 5.</p>
    </div>`;
  $('#pBack').onclick = () => go({ name: 'home', personId: null });
  $('#person').querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
    go(b.dataset.v === 'film' ? { name: 'film', personId: p.id } : { name: 'person', personId: p.id });
  });
}

function renderFilm() {
  const p = person(S.route.personId);
  if (!p) return go({ name: 'home', personId: null });
  const n = chaptersOf(p.id).length;
  $('#film').innerHTML = `
    <div class="page">
      <div class="kick">The film of ${esc(displayName(p))} · ${n} ${n === 1 ? 'chapter' : 'chapters'}</div>
      <h1>Coming in step 7</h1>
      <p class="lead">The full-screen film plays each chapter as a scene with subtitles and their voice.</p>
      <button class="btn ghost sm" id="fBack">← Back to ${esc(displayName(p))}'s life path</button>
    </div>`;
  $('#fBack').onclick = () => go({ name: 'person', personId: p.id });
}

function render() {
  const pages = { landing: renderLanding, home: renderHome, person: renderPerson, film: renderFilm };
  const cur = ['landing', 'home', 'person', 'film'].includes(S.route.name) ? S.route.name : 'landing';
  ['landing', 'home', 'person', 'film'].forEach(id => { $('#' + id).hidden = id !== cur; });
  pages[cur]();
  document.body.dataset.page = cur;
}

/* ---------- boot ---------- */
async function boot() {
  try { S.cfg = await (await fetch('/api/config')).json(); } catch { S.cfg = {}; }
  let cloud = S.cfg.supabaseUrl && S.cfg.supabaseAnonKey && window.supabase && !localStorage.getItem('rooted_demo');
  if (cloud) {
    // Only use the cloud when there is a signed-in user on this device; otherwise a new
    // visitor would hit Supabase with no session ("schema cache" errors). Anonymous users
    // start in demo mode and can sign in from landing.
    S.store = cloudStore(S.cfg);
    try {
      S.user = await S.store.ready();
      S.store.onAuth(u => { if (!u) location.reload(); });
    } catch { cloud = false; }
    if (!S.user) cloud = false;
  }
  if (!cloud) S.store = localStore();

  let last = null; try { last = JSON.parse(localStorage.getItem('rooted_family') || 'null'); } catch {}
  if (cloud) {
    if (last) {
      S.families = await S.store.myFamilies();
      if (!S.families.some(f => f.id === last.id)) last = null;
    }
    // Signed in but no family on this device yet: they join or create one.
    if (!last) {
      const joinCode = new URLSearchParams(location.search).get('join');
      if (S.families.length || !joinCode) last = S.families[0] ? { id: S.families[0].id } : null;
    }
  }
  if (last && last.id) {
    S.family = { id: last.id, name: '', meId: null, sample: !!last.sample };
    await refresh();
  }
  if (S.family && S.family.id && S.people.length) {
    // A saved family opens on home, unless the URL points somewhere specific.
    const want = parseHash();
    S.route = want.name === 'landing' ? { name: 'home', personId: null } : want;
    if (want.name === 'landing') history.replaceState({ sheet: false }, '', '#/home');
    render();
  } else if (cloud) {
    // Signed in, no family: create or join one before anything else.
    S.route = { name: 'landing', personId: null };
    history.replaceState({ sheet: false }, '', '#/');
    render();
    familyGate();
  } else {
    // New visitor: everything opens on landing, even deep links (they have no family yet).
    S.family = null;
    S.route = { name: 'landing', personId: null };
    history.replaceState({ sheet: false }, '', '#/');
    render();
  }
}
on('change', () => { if (S.family) render(); });
on('signed-in', async () => {
  // After sign-in, open their family or the join/create gate.
  S.families = await S.store.myFamilies();
  if (!S.families.length) return familyGate();
  openFamily(S.families[0].id);
});
on('family', id => openFamily(id));
async function openFamily(fid) {
  S.family = { id: fid, name: '', meId: null, sample: false };
  await refresh();
  if (S.store.mode === 'cloud') S.families = await S.store.myFamilies();
  go({ name: 'home', personId: null });
}
on('reload', async () => { if (S.store.mode === 'cloud') S.families = await S.store.myFamilies(); await refresh(); });

addEventListener('popstate', onPop);
boot().catch(e => { console.error(e); toast('Something went wrong loading Rooted: ' + e.message, 6000); });