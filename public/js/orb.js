// The talk orb call engine, ported from chat()/startCall/speakAI/isEcho/cutIn/turn/finish in
// prototype/index.html. Shared by "Start your family" (family-setup.js) and "Add a story" (story.js).
// window.claude calls became: /api/ai for the chat, Chloe's scribe for listening, /api/tts for speaking.
import { $, esc, sleep, open, isOpen } from './util.js';
import { S } from './state.js';
import { aiOn, asrOn, ttsOn, say, stopSpeaking } from './ai.js';
import { createDictation } from './prototype-dictation.js';

/* The mic, best of what this browser and server can do:
   1. Chloe's Scribe live socket (needs ELEVENLABS_API_KEY) - full call behaviour
   2. The browser's own SpeechRecognition - continuous, no key needed
   3. A recorded turn sent to /api/transcribe (ILMU ASR) - one turn per tap
   All expose: onPartial, onFinal, onState, start(), stop(); scribe/sr flag continuous. */
const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
const getSR = () => { const C = SR(); if (!C) return null; try { const r = new C(); return r; } catch { return null; } };

function createSR(onLang) {
  let r = null, stopping = false;
  const listeners = {};
  // map the teller's chosen language to a locale the recogniser understands
  const localeOf = l => { const t = String(l || '').toLowerCase();
    if (/cantonese|yue/.test(t)) return 'zh-HK'; if (/mandarin|chinese|华|中文|国语|hokkien|hakka|teochew|福建|客家/.test(t)) return 'zh-CN';
    if (/malay|melayu|bahasa|bm\b/.test(t)) return 'ms-MY';
    if (/tamil|த/.test(t)) return 'ta-IN'; if (/english|manglish/.test(t)) return 'en-MY'; return 'en-MY'; };
  return {
    sr: true,
    onPartial(fn) { listeners.partial = fn; },
    onFinal(fn) { listeners.final = fn; },
    onState(fn) { listeners.state = fn; },
    stop() { stopping = true; try { r && r.stop(); } catch {} const s = r; r = null; listeners.state?.({ state: 'idle', reason: 'stopped' }); },
    async start() {
      if (r) return;
      r = getSR(); if (!r) throw new Error('Speech recognition is not available in this browser. Type your reply.');
      stopping = false;
      r.lang = localeOf(onLang?.());
      r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
      r.onresult = e => {
        let interim = '', fin = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i][0].transcript;
          if (e.results[i].isFinal) fin += t; else interim += t;
        }
        if (interim) listeners.partial?.({ text: interim.trim() });
        if (fin) listeners.final?.({ text: fin.trim() });
      };
      r.onerror = ({ error }) => {
        if (error === 'no-speech' || error === 'aborted') return;
        r = null; listeners.state?.({ state: 'idle', reason: 'error' });
      };
      r.onend = () => {
        if (stopping) { r = null; return; }
        // Chrome stops after silence: restart so the call stays open
        setTimeout(() => { if (!stopping) { try { r && r.start(); } catch { r = null; listeners.state?.({ state: 'idle', reason: 'disconnected' }); } } }, 250);
      };
      await new Promise((res, rej) => { r.onerror = e => { r = null; rej(new Error(e.error === 'not-allowed' ? 'Microphone permission was blocked. Allow it, or type your reply.' : 'Speech recognition stopped. Type your reply, or tap again.')); }; try { r.start(); listeners.state?.({ state: 'listening' }); res(); } catch (e) { rej(e); } });
    },
  };
}

// One recorded turn, sent to /api/transcribe. Push-to-talk: the mic runs until they tap again.
function createASR() {
  const listeners = {};
  let session = null;
  const busy = () => !!session;
  return {
    onPartial(fn) { listeners.partial = fn; },   // no live text; recorder.js only gives levels
    onFinal(fn) { listeners.final = fn; },
    onState(fn) { listeners.state = fn; },
    get busy() { return busy(); },
    async start() {
      if (busy()) return;
      const { startRecording } = await import('./recorder.js');
      try {
        session = await startRecording(null, null);
        listeners.state?.({ state: 'listening' });
      } catch (e) { session = null; throw new Error(e.message || 'Microphone unavailable. Type your reply.'); }
    },
    async stop() {
      const s = session; session = null;
      if (!s) { listeners.state?.({ state: 'idle', reason: 'stopped' }); return; }
      listeners.state?.({ state: 'idle', reason: 'thinking' });
      let text = (await s.stop()).transcript || '';
      const blob = s.blob && s.blob.size ? s.blob : null;   // scribe path already returned the transcript
      if (!text && blob) {
        const { transcribe } = await import('./ai.js');
        try { text = await transcribe(blob, s.ext || 'webm'); } catch { text = ''; }
      }
      if (text) listeners.final?.({ text: text.trim() });
      else listeners.state?.({ state: 'idle', reason: 'empty' });
    },
  };
}

function pickDictation(onLang) {
  try { if (S.cfg.ai?.scribe) { const d = createDictation(async () => S.store.token?.()); d.kind = 'scribe'; return d; } } catch {}
  if (getSR()) { const d = createSR(onLang); d.kind = 'sr'; return d; }
  if (asrOn()) { const d = createASR(); d.kind = 'asr'; return d; }
  return null;
}

let earphones = false; try { earphones = localStorage.getItem('rooted_ear') === '1'; } catch {}
let voiceOn = null; // null = default on; remembers the user's toggle within the visit

export const LANGS = [['English', 'en', 'English'], ['Bahasa Melayu', 'ms', 'Bahasa Melayu'], ['华语', 'zh', 'Mandarin Chinese'], ['广东话', 'zh-HK', 'Cantonese'], ['福建话', 'zh', 'Hokkien'], ['客家话', 'zh', 'Hakka'], ['தமிழ்', 'ta', 'Tamil'], ['Mix lah', '', 'a natural Malaysian mix (Manglish, or Malaysian Mandarin with English words), mirroring how they talk']];
const GREET = n => [[n ? `${n}, hello!` : 'Hello hello!', 'en'], ['你好！', 'zh'], ['Apa khabar?', 'ms'], ['你好呀！', 'zh-HK'], ['Vanakkam!', 'ta'], ["I'm Rooted's story-keeper. Which language you most comfortable with ah? Just talk, or tap one below.", 'en']];

const voiceLangFor = (t, l) => { if (l === 'Cantonese') return 'zh-HK'; if (l === 'Tamil') return 'ta'; const cjk = (t.match(/[\u4e00-\u9fff]/g) || []).length, lat = (t.match(/[A-Za-z]/g) || []).length; return cjk > lat / 2 ? 'zh' : l === 'Bahasa Melayu' ? 'ms' : 'en'; };
const norm = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Is what the mic heard just Rooted's own voice coming back from the speaker?
function isEcho(heard, said) {
  const h = norm(heard), s2 = norm(said); if (!h || !s2) return false;
  const toks = /[一-鿿]/.test(h) ? [...h.replace(/\s/g, '')] : h.split(' ');
  const hit = toks.filter(t => s2.includes(t)).length;
  return hit / toks.length > .6;
}

// Offline: gentle rule-based questions so the flow still works without AI.
const FAMQ = ['Hello! Jom build your family tree together. First ah, what is your name, and what does the family call you?', 'Nice to meet you! What is the family name ah?', 'Okay okay. Now your grandparents: what do you call them, both sides? Can tell me their names also if you know.', 'Then your parents? And any aunties or uncles?', 'Got brothers or sisters? Anyone else you want in the tree?'];
const SLOTS = [['when', /\b(19|20)\d{2}\b|\d{1,2}\s*(years? old|tahun|岁)|年|kecil|small|young|muda|school|sekolah|married|kahwin/i, 'Wah, nice leh. Roughly what year was that ah, or how old were you that time?'],
  ['where', /\b(in|at|di|dekat|kat)\s+[A-Z]|kampung|town|bandar|pekan|KL|Ipoh|Penang|Klang|Johor|Melaka|Kampar|在|住/i, 'Where was this ah? Which town or kampung?'],
  ['who', /\b(my|your|his|her)\s+\w+|Ah\s?[A-Z]|mother|father|brother|sister|mak|ayah|abang|kakak|adik|妈|爸|哥|姐|弟|妹|wife|husband|friend|kawan|boss/i, 'Then who else was there with you ah?'],
  ['feeling', /happy|sad|scared|proud|tired|gembira|sedih|takut|bangga|penat|开心|难过|怕|辛苦|feel|rasa|best|seronok/i, 'Aiyo, looking back now, how do you feel about it?']];
function offlineTurn(opt, msgs) {
  if (opt.mode === 'family') {
    const n = msgs.filter(m => m.role === 'me').length;
    return n >= FAMQ.length ? { reply: 'Wah, steady! Thank you ah. Let me draw your family tree now, then you check got anything wrong or not.', done: true, understood: '' }
      : { reply: FAMQ[n], done: false, understood: '' };
  }
  const said = msgs.filter(m => m.role === 'me').map(m => m.text).join('\n'), asked = msgs.filter(m => m.role === 'ai').map(m => m.text).join('\n'), n = msgs.filter(m => m.role === 'me').length;
  const nm = opt.teller?.call || 'friend';
  if (!n) return { reply: opt.gap ? `${nm}, hello! I'm curious about ${opt.gap[0]} to ${opt.gap[1]} leh. Where were you staying those years ah?` : opt.today ? `${nm}, hello! If you can tell all the young ones one thing, what would it be ah?` : `${nm}, hello! Jom we save one of your stories. What's one memory you always like to talk about?`, done: false, understood: '' };
  const next = SLOTS.find(([k, re, q]) => !re.test(said) && !asked.includes(q));
  if (n >= 4 || !next) return { reply: `Wah, thank you so much ${nm}, steady lah. I really like the part about "${said.split(/\s+/).slice(0, 6).join(' ')}...". I go write it into your story now ah!`, done: true, understood: '' };
  return { reply: next[2], done: false, understood: '' };
}

async function askOrb(opt, msgs) {
  const teller = opt.mode === 'family'
    ? { talkLang: opt.teller?.talkLang || '' }
    : { call: opt.teller?.call, name: opt.teller?.name, born: opt.teller?.born, place: opt.teller?.place, talkLang: opt.teller?.talkLang, isMe: opt.teller?.isMe };
  const { orbHeaders } = await import('./ai.js');
  const r = await fetch('/api/ai', { method: 'POST', headers: await orbHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ task: 'orb', mode: opt.mode, teller, known: opt.known || [], messages: msgs.filter(m => !m.greet), gap: opt.gap || null, today: !!opt.today, storyTitle: opt.story?.title || '' }) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'ai_failed');
  return r.json();
}

let chatGen = 0;
export const openOrb = chat;
function chat(opt = {}, seed = null, onDoneArg = null) {
  const onDone = opt.onDone || onDoneArg;
  const f = opt.teller || {}, gen = ++chatGen, name = f.call || f.name || '';
  let msgs = seed ? seed.slice() : [], busy = false, ended = false, state = 'idle', caption = '', showLog = false;
  let call = false, buf = '', partial = '', heardAt = 0, saying = '', loop = null, quietUntil = 0; // call = the microphone stays open the whole time
  if (voiceOn === null) voiceOn = true;
  const dict = pickDictation(() => f.talkLang);
  const pushToTalk = dict?.kind === 'asr';   // recorded turn: tap to start, tap again to send
  let inputMode = dict ? 'talk' : 'type';
  const needLang = !f.talkLang && !seed;
  if (needLang) msgs.push({ role: 'ai', text: GREET(name).map(g => g[0]).join(' '), greet: true });

  const label = () => ({ speaking: call ? (earphones ? 'Rooted is talking... just talk to cut in' : 'Rooted is talking... tap the circle to cut in') : 'Rooted is talking...', listening: pushToTalk ? 'Listening... tap again when done' : call ? 'Listening... just talk' : 'Listening...', thinking: 'Hmm, let me think ah...', analysing: 'Analysing your story... wait a minute ah', idle: inputMode === 'talk' ? (call ? (pushToTalk ? 'Tap to talk, tap again to send' : 'Your turn, just talk') : 'Tap the circle once to start the call') : 'Type your reply below' })[state];
  const setLabel = () => { const o = $('#orb'), l = $('#ost'); if (o) o.className = 'orb ' + state; if (l) l.textContent = label(); };

  // ---- the live call: one tap opens the mic, then it never needs tapping again ----
  if (dict) {
    dict.onPartial(({ text }) => { if (gen !== chatGen) return;
      if (state === 'speaking' || Date.now() < quietUntil) { if (!earphones || isEcho(text, saying)) return; cutIn(); }
      heardAt = Date.now();
      partial = text; const p = $('#part'); if (p && state !== 'speaking') p.textContent = (buf + ' ' + text).trim(); const o = $('#orb'); if (o) { o.classList.add('bump'); setTimeout(() => o.classList.remove('bump'), 180); } });
    dict.onFinal(({ text }) => { if (gen !== chatGen || ended) return; if ((state === 'speaking' || Date.now() < quietUntil) && (!earphones || isEcho(text, saying))) return; heardAt = Date.now();
      buf = (buf + ' ' + text).trim(); partial = ''; const p = $('#part'); if (p) p.textContent = buf;
      if (pushToTalk) { const t = buf; buf = ''; partial = ''; msgs.push({ role: 'me', text: t }); turn(); } });
    dict.onState(({ state: st, reason }) => { if (gen !== chatGen) return; if (st !== 'listening' && call && reason !== 'stopped') { call = false; if (!ended) { state = 'idle'; draw(); } } if (reason === 'empty' && !ended && !busy) { state = 'idle'; draw(); } });
  }
  function startCall() {
    if (!dict || call) return;
    dict.start().then(() => {}).catch(e => { call = false; if (gen !== chatGen) return; state = 'idle'; draw(); const status = $('#ost'); if (status) status.textContent = e.message || 'Microphone unavailable. Type your reply.'; });
    call = true;
    clearInterval(loop); loop = setInterval(() => { if (gen !== chatGen || ended) { clearInterval(loop); return; }
      // your turn ends after ~1.4 s of quiet (live mics only; push-to-talk sends on the second tap)
      if (!pushToTalk && state === 'listening' && (dict?.scribe ? buf && !partial : buf || partial) && Date.now() - heardAt > 1400) { const t = (buf + ' ' + partial).trim(); buf = ''; partial = ''; msgs.push({ role: 'me', text: t }); turn(); } }, 200);
    if (state !== 'speaking' && !busy) { state = 'listening'; setLabel(); }
  }
  function endTurn() { if (!dict || !call) return; call = false; dict.stop().catch(() => {}); setLabel(); }
  function endCall() { clearInterval(loop); if (call) { call = false; try { dict.stop().catch(() => {}); } catch {} } }

  function cutIn() { stopSpeaking(); saying = ''; state = 'listening'; caption = ''; setLabel(); }

  async function speakAI(t, lines) {
    caption = t; saying = t; state = 'speaking'; draw();
    if (voiceOn) {
      if (ttsOn() && !call) {   // keep the mic open: the browser's voice is instant, ILMU TTS is not
        for (const [text, language] of (lines || [[t, '']])) {
          if (state !== 'speaking') break;
          try { await say(text.slice(0, 1900), voiceLangFor(text, f.talkLang), 1.0); } catch {}
        }
      } else if (call || !ttsOn()) {
        for (const [text, language] of (lines || [[t, '']])) { if (state !== 'speaking') break; await browserSay(text, language === 'zh-HK' ? 'zh-HK' : language); }
      }
    } else await sleep(500);
    quietUntil = Date.now() + 450; buf = ''; partial = '';
    if (gen === chatGen && state === 'speaking') { saying = ''; state = call ? 'listening' : 'idle'; heardAt = Date.now(); draw(); }
  }

  let paneEl = null;
  const draw = () => {
    if (gen !== chatGen) return;
    const greetOpen = msgs.length === 1 && msgs[0].greet;
    const html = `<div class="kick">${opt.mode === 'family' ? 'Start your family' : esc(name) + ' · add a story'}</div>
    ${opt.mode === 'family' ? '<h2 style="text-align:center;margin-top:10px">Tell me who\'s in your family</h2><div class="lead" style="text-align:center">Just talk, or type. I\'ll draw the family tree after, then you can fix anything.</div>' : ''}
    <div class="orbwrap">
      <div class="orb ${state}" id="orb" role="button" tabindex="0" aria-label="${esc(label())}"></div>
      <div class="orbstate" id="ost">${esc(label())}</div>
      <div class="orbcap" id="part">${(!voiceOn || inputMode === 'type' || greetOpen) && caption && state !== 'listening' ? esc(caption) : ''}</div>
      ${greetOpen ? `<div class="langchips" style="justify-content:center">${LANGS.map(l => `<button data-lang="${esc(l[2])}">${esc(l[0])}</button>`).join('')}</div>` : ''}
      ${inputMode === 'type' && !ended ? `<div class="composer" style="width:min(640px,100%);position:static;background:none;padding:0"><div class="box"><textarea id="raw" rows="2" placeholder="Reply in any language..." aria-label="Your reply"></textarea><button class="rbtn send" id="send" aria-label="Send" ${busy ? 'disabled' : ''}>↑</button></div></div>` : ''}
      ${ended ? '' : `<div class="orbtools">
        <button id="vo">${voiceOn ? '🔊 Voice on' : '🔈 Voice off'}</button><button id="ear">${earphones ? '🎧 Earphones on' : '🔈 Using speaker'}</button>
        ${dict ? `<button id="mode">${inputMode === 'talk' ? '⌨ Type instead' : '🎙 Talk instead'}</button>` : ''}
        ${f.talkLang ? `<button id="lg">🌐 ${esc(/mix/i.test(f.talkLang) ? 'Mix lah' : f.talkLang.length > 18 ? f.talkLang.slice(0, 16) + '…' : f.talkLang)}</button>` : ''}
        ${msgs.some(m => m.role === 'me') ? `<button id="wrap">✓ That\'s all, ${opt.mode === 'family' ? 'draw the tree' : 'write it up'}</button>` : ''}
        <button id="log">${showLog ? 'Hide' : 'Show'} what we said</button></div>`}
      ${showLog ? `<div class="chat" style="width:min(640px,100%);text-align:left">${msgs.map(m => `<div class="msg ${m.role}">${esc(m.text)}</div>`).join('')}</div>` : ''}
    </div>`;
    // open the sheet once, then redraw only its contents (so util.close() still balances)
    if (!paneEl || !paneEl.isConnected) paneEl = open(html);
    else paneEl.innerHTML = html;
    const pane = paneEl;
    const orb = $('#orb'); orb.onclick = () => tapOrb(); orb.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapOrb(); } };
    pane.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => { f.talkLang = b.dataset.lang; opt.onTalkLang?.(f.talkLang); msgs = []; stopSpeaking(); if (inputMode === 'talk') startCall(); turn(); });
    const lg = $('#lg'); if (lg) lg.onclick = () => { f.talkLang = ''; opt.onTalkLang?.(''); cutIn(); msgs = [{ role: 'ai', text: GREET(name).map(g => g[0]).join(' '), greet: true }]; greet(); };
    const ear = $('#ear'); if (ear) ear.onclick = () => { earphones = !earphones; try { localStorage.setItem('rooted_ear', earphones ? '1' : '0'); } catch {} draw(); };
    const vo = $('#vo'); if (vo) vo.onclick = () => { voiceOn = !voiceOn; if (!voiceOn && state === 'speaking') cutIn(); draw(); };
    const md = $('#mode'); if (md) md.onclick = () => { if (inputMode === 'talk') { endCall(); inputMode = 'type'; } else { inputMode = 'talk'; startCall(); } if (state === 'listening' || state === 'idle') state = call ? 'listening' : 'idle'; draw(); };
    const lgb = $('#log'); if (lgb) lgb.onclick = () => { showLog = !showLog; draw(); };
    const w = $('#wrap'); if (w) w.onclick = () => finish(opt.mode === 'family' ? 'Okay okay, thank you ah! Let me draw your family tree now.' : `Okay ${name}, thank you ah for sharing all this! I go write it into your story now.`);
    const raw = $('#raw'); if (raw) { raw.focus(); raw.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); send(); } }; $('#send').onclick = send; }
  };
  function tapOrb() {
    if (ended) return;
    if (inputMode === 'type') { const r = $('#raw'); if (r) r.focus(); return; }
    if (pushToTalk) {   // tap-to-record: the second tap stops and sends the turn
      if (call) { endTurn(); return; }
      if (state === 'speaking') cutIn();
      startCall(); return;
    }
    if (!call) { startCall(); if (state === 'speaking') cutIn(); return; }
    if (state === 'speaking') return cutIn();
    if (state === 'listening' && (buf || partial)) heardAt = 0;   // tap while talking = "I'm done", send now
  }
  async function turn() {
    busy = true; state = 'thinking'; caption = ''; setLabel(); draw(); let r;
    try { if (!aiOn()) throw 0; r = await askOrb(opt, msgs); if (!r || !r.reply) throw 0; } catch (e) { r = offlineTurn(opt, msgs.filter(m => !m.greet)); }
    if (gen !== chatGen || !isOpen()) return;
    if (!f.talkLang && r.lang) { f.talkLang = r.lang; opt.onTalkLang?.(r.lang); }
    const n = msgs.filter(m => m.role === 'me').length; if (n >= 10) r.done = true;
    busy = false;
    if (buf || partial) { const t = (buf + ' ' + partial).trim(); buf = ''; partial = ''; msgs.push({ role: 'me', text: t }); return turn(); }   // they kept talking while I was thinking
    if (r.done) { finish(r.reply); return; }
    msgs.push({ role: 'ai', text: r.reply }); speakAI(r.reply);
  }
  function send() { if (busy) return; const t = ($('#raw').value || '').trim(); if (!t) return; stopSpeaking(); msgs.push({ role: 'me', text: t }); draw(); turn(); }
  async function finish(goodbye) {
    if (gen !== chatGen) return;
    ended = true; msgs.push({ role: 'ai', text: goodbye, end: true });
    await Promise.race([speakAI(goodbye), sleep(voiceOn ? 20000 : 1500)]);
    endCall(); if (gen !== chatGen) return;
    state = 'analysing'; caption = ''; draw();
    const transcript = msgs.filter(m => !m.greet).map(m => (m.role === 'ai' ? 'Story-keeper: ' : (name || 'User') + ': ') + m.text).join('\n');
    onDone?.(transcript, { msgs: msgs.slice() });
  }
  function greet() { const g = GREET(name); speakAI(g.map(x => x[0]).join(' '), g); }
  const stopOnClose = setInterval(() => { if (gen !== chatGen || !isOpen()) { clearInterval(stopOnClose); endCall(); stopSpeaking(); } }, 400);
  if (needLang) greet();
  else if (msgs.length && msgs[msgs.length - 1].role === 'ai') speakAI(msgs[msgs.length - 1].text);
  else turn();
}

/* Browser voices: pick the most Malaysian-sounding one available for the language */
function pickVoice(lang) {
  const vs = (window.speechSynthesis && speechSynthesis.getVoices()) || []; if (!vs.length) return null;
  const pref = { en: ['en-MY', 'en-SG', 'en-GB', 'en-AU', 'en-IN', 'en'], zh: ['zh-MY', 'zh-SG', 'zh-TW', 'zh-CN', 'zh'], 'zh-HK': ['zh-HK', 'yue'], ms: ['ms-MY', 'ms', 'id-ID'], ta: ['ta-MY', 'ta-SG', 'ta-IN', 'ta'] }[lang] || ['en'];
  for (const p of pref) { const m = vs.filter(v => v.lang.replace('_', '-').toLowerCase().startsWith(p.toLowerCase())); if (m.length) return m.find(v => /natural|online|neural|google/i.test(v.name)) || m[0]; }
  return null;
}
function browserSay(text, lang) {
  return new Promise(res => { try {
    const u = new SpeechSynthesisUtterance(text), v = pickVoice(lang);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = lang;
    u.rate = 1.02; u.onend = res; u.onerror = res; speechSynthesis.cancel(); speechSynthesis.speak(u);
    setTimeout(res, 1500 + text.length * 110);
  } catch (e) { res(); } });
}
