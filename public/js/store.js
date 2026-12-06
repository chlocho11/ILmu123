// Data layer. Two back ends, one shape (00-foundation.md):
//   family   { id, name, meId, sample? }
//   person   { id, familyId, call, name, zh, born, rel, side, gen, talkLang, photos, sample? }
//   chapter  { id, familyId, personId, year, approx, today, title, place, scene, original, en, ms,
//              summary, people, ask, toldBy, audioUrl, createdAt }
//   relation { id, familyId, a, b, kind: 'parent' | 'spouse' | 'sibling' }
// - local: this device only (localStorage), used for the demo or when no Supabase keys are set
// - cloud: Supabase, same rows mapped to the tables in supabase/schema.sql
import { uid } from './util.js';

const nowISO = () => new Date().toISOString();
function normaliseRel(r) {
  if ((r.kind === 'spouse' || r.kind === 'sibling') && r.a > r.b) [r.a, r.b] = [r.b, r.a];
  return r;
}

// Rename keys between the app shape and the Supabase columns. `to` is 'row' or 'app'.
const RENAMES = { call: 'call_name', name: 'full_name', zh: 'other_name', born: 'born_year', talkLang: 'language', familyId: 'family_id', personId: 'person_id', audioUrl: 'audio_path' };
const REV = { call_name: 'call', full_name: 'name', other_name: 'zh', born_year: 'born', language: 'talkLang', family_id: 'familyId', person_id: 'personId', audio_path: 'audioUrl' };
function mapToRow(obj) { const o = { ...obj }; for (const [k, v] of Object.entries(RENAMES)) if (k in o) { if (v !== k) { o[v] = o[k]; delete o[k]; } } return o; }
function mapToApp(obj) { const o = { ...obj }; for (const [k, v] of Object.entries(REV)) if (k in o) { if (v !== k) { o[v] = o[k]; delete o[k]; } } return o; }
const pick = (src, keys) => Object.fromEntries(keys.map(k => [k, src[k]]).filter(([, v]) => v !== undefined));

// Keys the app keeps in these tables. Everything else (id, created_at) stays server-side.
const APP_KEYS = {
  families: ['name', 'me_id'],
  people: ['family_id', 'full_name', 'other_name', 'call_name', 'born_year', 'birthplace', 'language', 'gender', 'is_storyteller', 'portrait_line', 'photo_path', 'rel', 'side', 'gen', 'sample'],
  chapters: ['family_id', 'person_id', 'year', 'approx', 'is_today', 'title', 'place', 'scene', 'original', 'en', 'ms', 'summary', 'ask', 'status', 'audio_path', 'photo_path', 'chat_id', 'told_by', 'sample'],
  relations: ['family_id', 'a', 'b', 'kind'],
};

/* ===================== local (this device) ===================== */
const LKEY = 'rooted_families_v1';

export function localStore() {
  let db;
  const load = () => { try { db = JSON.parse(localStorage.getItem(LKEY) || 'null'); } catch { db = null; } };
  const save = () => localStorage.setItem(LKEY, JSON.stringify(db));
  load();
  if (!db || !db.family) {
    db = { family: null, people: [], relations: [], chapters: [] };
    save();
  }
  const isMine = f => db.family && f.id === db.family.id;
  return {
    mode: 'local',
    user: () => ({ id: 'local-user', email: 'this device' }),
    onAuth() {},
    async token() { return null; },
    async signUp() { return db.user; }, async signIn() { return db.user; }, async signOut() {}, async sendReset() {},
    async joinFamily() { throw new Error('Joining a family needs the online version. This demo keeps everything on this device.'); },
    async createFamily(name) { return this.saveFamily({ family: { name: name || 'Our family' } }); },
    async newInvite() { return 'DEMO01'; },
    async myFamilies() {
      if (!db.family) return [];
      return [{ id: db.family.id, name: db.family.name, role: 'owner', sample: !!db.family.sample }];
    },
    async load(fid) {
      if (!isMine({ id: fid })) return null;
      return { family: { ...db.family }, people: db.people.map(p => ({ ...p })), relations: db.relations.map(r => ({ ...r })), chapters: db.chapters.map(c => ({ ...c })) };
    },
    async upsertPerson(p) {
      const i = db.people.findIndex(x => x.id === p.id);
      const row = { id: p.id || uid(), familyId: db.family.id, call: '', name: '', zh: '', born: null, rel: '', side: '', gen: 0, talkLang: '', photos: {}, ...p };
      const at = i < 0 ? (db.people.push(row), db.people.length - 1) : (db.people[i] = { ...db.people[i], ...p }, i);
      save(); return { ...db.people[at] };
    },
    async removePerson(id) {
      db.people = db.people.filter(p => p.id !== id);
      db.relations = db.relations.filter(r => r.a !== id && r.b !== id);
      db.chapters = db.chapters.filter(c => c.personId !== id);
      if (db.family.meId === id) db.family.meId = null;
      save();
    },
    async updatePerson(id, patch) { return this.upsertPerson({ ...patch, id }); },
    async upsertChapter(c) {
      const i = db.chapters.findIndex(x => x.id === c.id);
      const row = { id: c.id || uid(), familyId: db.family.id, personId: '', year: null, approx: false, today: false, title: '', place: '', scene: 'generic', original: '', en: '', ms: '', summary: '', people: [], ask: [], toldBy: null, audioUrl: null, createdAt: nowISO(), ...c };
      if (i < 0) db.chapters.push(row); else db.chapters[i] = { ...db.chapters[i], ...c };
      save(); return { ...db.chapters[i < 0 ? db.chapters.length - 1 : i] };
    },
    async removeChapter(id) { db.chapters = db.chapters.filter(c => c.id !== id); save(); },
    async setRel(a, b, kind) {
      const r = normaliseRel({ id: uid(), familyId: db.family.id, a, b, kind });
      const i = db.relations.findIndex(x => x.a === r.a && x.b === r.b && x.kind === r.kind);
      if (i < 0) db.relations.push(r); save();
    },
    async removeRel(a, b, kind) {
      const r = normaliseRel({ a, b, kind });
      db.relations = db.relations.filter(x => !(x.a === r.a && x.b === r.b && x.kind === r.kind));
      save();
    },
    async saveFamily(f) {
      db.family = { id: f.id || db.family?.id || uid(), name: 'Our family', meId: null, sample: false, ...f };
      if (f.people) { db.people = f.people; db.relations = f.relations || []; db.chapters = f.chapters || []; }
      save(); return { ...db.family };
    },
    async updateFamily(patch) { db.family = { ...db.family, ...patch }; save(); return { ...db.family }; },
    async merge(keep, drop) {
      if (keep === drop) return;
      db.chapters.forEach(c => { if (c.personId === drop) c.personId = keep; });
      const K = db.people.find(p => p.id === keep), D = db.people.find(p => p.id === drop);
      if (K && D) {
        const alt = (K.photos || {}) === (D.photos || {}) ? K.photos : { ...(D.photos || {}), ...(K.photos || {}) };
        K.photos = alt;
        for (const f of ['zh', 'born', 'rel', 'side', 'talkLang']) if (K[f] == null || K[f] === '') K[f] = D[f];
        if (K.gen == null || K.gen === 0) K.gen = D.gen;
      }
      const moved = db.relations.filter(r => r.a === drop || r.b === drop).map(r => normaliseRel({ ...r, a: r.a === drop ? keep : r.a, b: r.b === drop ? keep : r.b }));
      db.relations = db.relations.filter(r => r.a !== drop && r.b !== drop);
      for (const r of moved) if (r.a !== r.b && !db.relations.some(x => x.a === r.a && x.b === r.b && x.kind === r.kind)) db.relations.push(r);
      if (db.family.meId === drop) db.family.meId = keep;
      db.people = db.people.filter(p => p.id !== drop);
      save();
    },
    async upload(_fid, blob, ext) {
      // demo mode: keep audio in memory only, URLs survive the session
      return URL.createObjectURL(blob) + '#' + ext;
    },
    async mediaUrl(url) { return url || null; },
    reset() { localStorage.removeItem(LKEY); },
  };
}

/* ===================== cloud (Supabase) ===================== */
export function cloudStore(cfg) {
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  let user = null;
  const signed = new Map();
  const ok = ({ data, error }) => { if (error) throw new Error(error.message || 'Database error'); return data; };
  // The current family id, set by app.js via setFamilyId() so storage paths and rows know it.
  let curFid = null;
  const famId = () => curFid;

  const personRow = p => pick({ ...mapToRow(p), family_id: p.familyId || famId() }, APP_KEYS.people);
  const chapterRow = c => { const r = pick({ ...mapToRow(c), family_id: c.familyId || famId() }, APP_KEYS.chapters); return r; };

  return {
    mode: 'cloud', sb,
    setFamilyId(id) { curFid = id; },
    user: () => user,
    async ready() { const { data } = await sb.auth.getSession(); user = data.session?.user || null; return user; },
    onAuth(cb) { sb.auth.onAuthStateChange((_e, s) => { const u = s?.user || null; if ((u && u.id) !== (user && user.id)) { user = u; cb(u); } }); },
    async signUp(email, password, name) {
      const d = ok(await sb.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: location.origin } }));
      user = d.session?.user || null; return { user, needsConfirm: !d.session };
    },
    async signIn(email, password) { const d = ok(await sb.auth.signInWithPassword({ email, password })); return user = d.user; },
    async signOut() { await sb.auth.signOut(); user = null; },
    async sendReset(email) { ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin })); },
    async token() { const { data } = await sb.auth.getSession(); return data.session?.access_token || null; },
    async myFamilies() {
      const rows = ok(await sb.from('family_members').select('role, families(*)').eq('user_id', user.id));
      return rows.filter(r => r.families).map(r => ({ id: r.families.id, name: r.families.name, meId: r.families.me_id, sample: r.families.sample, role: r.role }));
    },
    async load(fid) {
      const [family, people, relations, chapters] = await Promise.all([
        sb.from('families').select('*').eq('id', fid).single(),
        sb.from('people').select('*').eq('family_id', fid).order('created_at'),
        sb.from('relations').select('a,b,kind').eq('family_id', fid),
        sb.from('chapters').select('*').eq('family_id', fid).order('created_at'),
      ].map(p => p.then(ok)));
      return {
        family: { id: family.id, name: family.name, meId: family.me_id, sample: family.sample },
        people: people.map(mapToApp).map(p => ({ ...p, photos: p.photos || {} })),
        relations: relations.map(r => ({ a: r.a, b: r.b, kind: r.kind })),
        chapters: chapters.map(mapToApp).map(c => ({ ...c, people: c.people || [], ask: c.ask || [] })),
      };
    },
    async upsertPerson(p) {
      const row = personRow(p);
      if (p.id) { return mapToApp(ok(await sb.from('people').upsert({ ...row, id: p.id }).select().single())); }
      return mapToApp(ok(await sb.from('people').insert(row).select().single()));
    },
    async updatePerson(id, patch) { return mapToApp(ok(await sb.from('people').update(pick(mapToRow(patch), APP_KEYS.people)).eq('id', id).select().single())); },
    async removePerson(id) { ok(await sb.from('people').delete().eq('id', id)); },
    async upsertChapter(c) {
      const row = chapterRow(c);
      if (c.id) { return mapToApp(ok(await sb.from('chapters').upsert({ ...row, id: c.id }).select().single())); }
      return mapToApp(ok(await sb.from('chapters').insert(row).select().single()));
    },
    async updateChapter(id, patch) { return mapToApp(ok(await sb.from('chapters').update(pick(mapToRow(patch), APP_KEYS.chapters)).eq('id', id).select().single())); },
    async removeChapter(id) { ok(await sb.from('chapters').delete().eq('id', id)); },
    async setRel(a, b, kind) {
      const r = normaliseRel({ family_id: famId(), a, b, kind });
      const { error } = await sb.from('relations').insert(pick(r, APP_KEYS.relations));
      if (error && !/duplicate|unique/i.test(error.message)) throw new Error(error.message);
    },
    async removeRel(a, b, kind) {
      const r = normaliseRel({ a, b, kind });
      ok(await sb.from('relations').delete().eq('a', r.a).eq('b', r.b).eq('kind', r.kind));
    },
    async saveFamily(f) {
      let fam;
      if (f.id) fam = ok(await sb.from('families').update(pick(f, ['name', 'me_id'])).eq('id', f.id).select().single());
      else fam = ok(await sb.rpc('create_family', { p_name: f.name || 'Our family' }));
      const id = fam.id;
      if (f.people) for (const p of f.people) await this.upsertPerson({ ...p, familyId: id });
      if (f.relations) for (const r of f.relations) await this.setRel(r.a, r.b, r.kind);
      if (f.chapters) for (const c of f.chapters) await this.upsertChapter({ ...c, familyId: id });
      return { id, name: fam.name, meId: fam.me_id, sample: fam.sample };
    },
    async updateFamily(patch) { return ok(await sb.from('families').update(pick(patch, ['name', 'me_id'])).eq('id', famId()).select().single()); },
    async merge(keep, drop) { ok(await sb.rpc('merge_people', { p_keep: keep, p_drop: drop })); },
    async upload(fid, blob, ext) {
      const path = `${fid}/${uid()}.${ext}`;
      ok(await sb.storage.from('media').upload(path, blob, { contentType: blob.type || undefined, upsert: false }));
      return path;
    },
    async mediaUrl(path) {
      if (!path) return null;
      if (path.startsWith('data:') || path.startsWith('http') || path.startsWith('blob:')) return path;
      const hit = signed.get(path); if (hit && hit.until > Date.now()) return hit.url;
      const { data, error } = await sb.storage.from('media').createSignedUrl(path, 3600);
      if (error) return null;
      signed.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 }); return data.signedUrl;
    },
    async newInvite(fid) { return ok(await sb.rpc('new_invite_code', { p_family: fid })); },
    reset() { localStorage.removeItem(LKEY); },
  };
}
