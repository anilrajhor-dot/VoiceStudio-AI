/* =========================================================
   VoiceStudio AI — storage.js  (v2.3.0)
   Local persistence layer. Uses localStorage for structured
   records (projects, voices, settings) and IndexedDB for
   larger binary blobs (recorded/generated audio), so the app
   works fully offline in DEMO MODE. Architected so a future
   cloud-storage provider can be swapped in behind the same
   VSStorage interface without touching UI code.
   ========================================================= */

const VSStorage = (() => {
  const LS_KEYS = {
    projects: 'vs_projects',
    voices:   'vs_voices',
    settings: 'vs_settings',
    seeded:   'vs_seeded_v1',
    seeded2:  'vs_seeded_v2',
    entered:  'vs_entered',
    abDraft:  'vs_ab_draft',
    abResume: 'vs_ab_resume',
    samplesMarked: 'vs_samples_marked_v2',
    offlineVoice: 'vs_offline_voice'
  };

  const DB_NAME = 'voicestudio_ai';
  const DB_VERSION = 1;
  const STORE = 'blobs';
  let dbPromise = null;

  function openDB(){
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) { resolve(null); return; }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null); // fail soft — app still runs without blob storage
    });
    return dbPromise;
  }

  async function putBlob(id, blob){
    const db = await openDB();
    if (!db) return false;
    return new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(blob, id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = tx.onabort = () => resolve(false);
    });
  }

  async function getBlob(id){
    const db = await openDB();
    if (!db) return null;
    return new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  }

  async function deleteBlob(id){
    const db = await openDB();
    if (!db) return false;
    return new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = tx.onabort = () => resolve(false);
    });
  }

  function readJSON(key, fallback){
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function writeJSON(key, value){
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { console.error('VSStorage write failed', e); return false; }
  }

  return {
    keys: LS_KEYS,
    getProjects: () => readJSON(LS_KEYS.projects, []),
    setProjects: (list) => writeJSON(LS_KEYS.projects, list),
    getVoices: () => readJSON(LS_KEYS.voices, []),
    setVoices: (list) => writeJSON(LS_KEYS.voices, list),
    getSettings: () => readJSON(LS_KEYS.settings, {}),
    setSettings: (obj) => writeJSON(LS_KEYS.settings, obj),
    isSeeded: () => readJSON(LS_KEYS.seeded, false),
    setSeeded: () => writeJSON(LS_KEYS.seeded, true),
    putBlob, getBlob, deleteBlob,
    readJSON, writeJSON,
    /** Bytes used by VoiceStudio's OWN data only. All of Anil's apps share one
        github.io address, so v1's figure (whole-site localStorage) counted other apps too. */
    async ownUsageBytes(){
      let bytes = 0;
      try {
        for (let i = 0; i < localStorage.length; i++){
          const k = localStorage.key(i);
          if (k && k.indexOf('vs_') === 0) bytes += (k.length + (localStorage.getItem(k) || '').length) * 2;
        }
      } catch (e) {}
      const ids = [].concat(readJSON(LS_KEYS.projects, []).map(p => p.id), readJSON(LS_KEYS.voices, []).map(v => v.id));
      for (const id of ids){
        const b = await getBlob(id);
        if (b && b.size) bytes += b.size;
      }
      return bytes;
    },
    async quotaBytes(){
      try { if (navigator.storage && navigator.storage.estimate){ const e = await navigator.storage.estimate(); if (e && e.quota) return e.quota; } } catch (e) {}
      return 50 * 1024 * 1024;
    },
    estimateUsageRatio(){ // kept for compatibility; now VoiceStudio's own localStorage keys only
      try {
        let total = 0;
        for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.indexOf('vs_') === 0) total += (localStorage.getItem(k) || '').length; }
        return Math.min(1, total / (5 * 1024 * 1024));
      } catch (e) { return 0; }
    }
  };
})();

/* ---------------------------------------------------------
   Shared reference data: languages + demo voice catalogue.
   Real providers can replace VOICE_CATALOGUE via voice-service.js
   without changing anything that reads from it.
   --------------------------------------------------------- */
const VS_LANGUAGES = [
  'English','Hindi','Bengali','Tamil','Telugu','Marathi','Gujarati','Kannada',
  'Malayalam','Punjabi','Urdu','Odia','Assamese','Nepali','French','German',
  'Spanish','Italian','Portuguese','Arabic','Chinese','Japanese','Korean','Russian'
];

const VS_GENRES = ['Pop','Rock','Classical','Folk','Indian','Bollywood-style','Electronic','Jazz','Blues','Ambient','Meditation','Devotional','Instrumental','Cinematic',"Children's"];
const VS_MOODS  = ['Happy','Sad','Inspirational','Energetic','Peaceful','Romantic','Dramatic','Mystical','Motivational'];

const VS_VOICE_CATALOGUE = [
  // v2.1.0: each built-in voice now has a gender and style, so choosing it really changes the free "Listen" voice.
  { id:'v-arjun',   name:'Arjun',   category:'Male',         lang:'English', gender:'male' },
  { id:'v-meera',   name:'Meera',   category:'Female',       lang:'English', gender:'female' },
  { id:'v-narrate', name:'Rhea',    category:'Narrator',     lang:'English', gender:'female' },
  { id:'v-news',    name:'Vikram',  category:'News',         lang:'English', gender:'male' },
  { id:'v-teach',   name:'Sunita',  category:'Teacher',      lang:'Hindi',   gender:'female' },
  { id:'v-friend',  name:'Kabir',   category:'Friendly',     lang:'Hindi',   gender:'male' },
  { id:'v-pro',     name:'Alia',    category:'Professional', lang:'English', gender:'female' },
  { id:'v-child',   name:'Chintu',  category:'Child',        lang:'Hindi',   gender:'' },
  { id:'v-char',    name:'Draco',   category:'Character',    lang:'English', gender:'male' },
];
/** Listen settings for a built-in voice id or a saved voice: { gender, rate, pitch, category }. */
function vsVoiceStyle(voiceId){
  const v = VS_VOICE_CATALOGUE.find(x => x.id === voiceId);
  if (!v) return { gender:'', rate:1, pitch:0, category:'' };
  const st = (typeof VSSpeech !== 'undefined' && VSSpeech.styleFor(v.category)) || { rate:1, pitch:0 };
  return { gender: v.gender, rate: st.rate, pitch: st.pitch, category: v.category, name: v.name };
}

function vsEsc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }
function vsPopulateLanguageSelect(sel, selected){
  if (!sel) return;
  sel.innerHTML = VS_LANGUAGES.map(l => `<option ${l===selected?'selected':''}>${l}</option>`).join('');
}
function vsPopulateVoiceSelect(sel, voices, selectedId){
  if (!sel) return;
  const keep = selectedId || sel.value;
  const list = voices && voices.length ? voices : VS_VOICE_CATALOGUE;
  sel.innerHTML = list.map(v => `<option value="${vsEsc(v.id)}">${vsEsc(v.name)} — ${vsEsc(v.category)}</option>`).join('');
  if (keep && list.some(v => v.id === keep)) sel.value = keep;
}
