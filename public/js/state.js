// App state and a tiny event bus. Holds the open family plus its people, relations and
// chapters, all in the 00-foundation shape. Every page reads from here and listens on 'change'.
import { sortKey } from './util.js';

export const S = { store: null, cfg: {}, user: null, families: [], family: null, people: [], relations: [], chapters: [], route: { name: 'landing', personId: null } };
const subs = {};
export const on = (e, f) => (subs[e] = subs[e] || []).push(f);
export const emit = (e, d) => (subs[e] || []).forEach(f => f(d));

// Reload the open family from the store, then notify every listener.
export async function refresh() {
  if (!S.family) return;
  const snap = await S.store.load(S.family.id);
  if (!snap) return;
  S.family = snap.family || S.family;
  S.people = snap.people || [];
  S.relations = snap.relations || [];
  S.chapters = snap.chapters || [];
  if (S.store.setFamilyId) S.store.setFamilyId(S.family.id);
  try { localStorage.setItem('rooted_family', JSON.stringify({ id: S.family.id, sample: !!S.family.sample })); } catch {}
  emit('change');
}

export const person = id => S.people.find(p => p.id === id) || null;
export const me = () => person(S.family?.meId);
export const isSample = () => !!S.family?.sample;
export const chaptersOf = pid => S.chapters.filter(c => c.personId === pid).sort((a, b) => sortKey(a) - sortKey(b));
export const peopleInTree = () => [...S.people].sort((a, b) => (a.gen - b.gen) || (a.born || 3000) - (b.born || 3000));
export const displayName = p => p ? (p.call || p.name) : '';

// Save a whole family snapshot (used by "Start your family" and the sample).
// Accepts { family: {id, name, meId, sample}, people, relations, chapters }.
export async function saveFamily(data) {
  const fam = data.family || {};
  const f = await S.store.saveFamily({ ...fam, name: fam.name || data.name, people: data.people, relations: data.relations, chapters: data.chapters });
  S.family = { id: f.id, name: f.name, meId: f.meId ?? fam.meId ?? null, sample: !!(f.sample ?? fam.sample) };
  await refresh();
  return S.family;
}

// Load the sample family, keeping the same store (demo data never goes to the cloud).
export async function loadSampleFamily() {
  const { sampleFamily } = await import('./sample.js');
  return saveFamily(sampleFamily());
}
