/* =========================================================
   VoiceStudio AI — offline-voice.js  (v2.5.0)
   On-device voices that SAVE speech as audio files.

   Device voices (speech.js) can only speak aloud; browsers do
   not let a page record them. This module adds natural voices
   that run inside the app itself, so a whole book, or each
   chapter, can be saved as an MP3 or WAV file — with no AI
   account and no server.

   - Each voice is a one-time download (about 63 MB), kept on
     the device (IndexedDB 'voicestudio_voices'), then works offline.
   - The voice engine itself (about 30 MB, also one-time) is
     shared by all voices.
   - Speech is made in a background worker
     (offline-voice-worker.js), so the screen stays usable.

   Open-source parts, loaded from public CDNs the first time:
     ONNX Runtime Web 1.18.0 (MIT) — runs the voice model
     piper-phonemize 1.0.0 (espeak-ng, GPL-3) — text to sounds
     lamejs 1.2.1 (LGPL-3) — MP3 encoder
     Piper voices from huggingface.co/rhasspy/piper-voices
     (each voice has its own licence / model card there).
   ========================================================= */
const VSOfflineVoice = (() => {
  const HF = [
    'https://huggingface.co/rhasspy/piper-voices/resolve/main/',
    'https://huggingface.co/diffusionstudio/piper-voices/resolve/main/'
  ];
  const ORT = ['https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/', 'https://cdnjs.cloudflare.com/ajax/libs/onnxruntime-web/1.18.0/'];
  const PHON = ['https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/', 'https://unpkg.com/@diffusionstudio/piper-wasm@1.0.0/build/'];
  const LAME = ['https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js', 'https://unpkg.com/lamejs@1.2.1/lame.min.js'];
  const ENGINE_MB = 30;
  const WORKER_URL = 'offline-voice-worker.js?v=2.5.0';

  /* Voices per app language. "mirror: false" = only on the official Piper repository. */
  const VOICES = [
    // v2.3.0: Indian English. Piper has no en_IN voice, so a Hindi (Indian) speaker's model reads
    // English sounds. "model" = the file it shares with the Hindi voice, so it downloads only once.
    { id:'en_IN-priyamvada', model:'hi_IN-priyamvada-medium', lang:'English', label:'Female · Indian English (Priyamvada)', gender:'female', mb:63, mirror:false, indian:true },
    { id:'en_IN-pratham',    model:'hi_IN-pratham-medium',    lang:'English', label:'Male · Indian English (Pratham)',     gender:'male',   mb:63, mirror:false, indian:true },
    { id:'en_IN-rohan',      model:'hi_IN-rohan-medium',      lang:'English', label:'Male · Indian English (Rohan)',       gender:'male',   mb:63, mirror:false, indian:true },
    { id:'en_US-hfc_female-medium',  lang:'English',    label:'Female · American',  gender:'female', mb:63 },
    { id:'en_US-hfc_male-medium',    lang:'English',    label:'Male · American',    gender:'male',   mb:63 },
    { id:'en_GB-jenny_dioco-medium', lang:'English',    label:'Female · British',   gender:'female', mb:63 },
    { id:'en_GB-alan-medium',        lang:'English',    label:'Male · British',     gender:'male',   mb:63 },
    { id:'hi_IN-priyamvada-medium',  lang:'Hindi',      label:'Female · Priyamvada', gender:'female', mb:63, mirror:false },
    { id:'hi_IN-pratham-medium',     lang:'Hindi',      label:'Male · Pratham',     gender:'male',   mb:63, mirror:false },
    { id:'hi_IN-rohan-medium',       lang:'Hindi',      label:'Male · Rohan',       gender:'male',   mb:63, mirror:false },
    { id:'ne_NP-google-medium',      lang:'Nepali',     label:'Voice · Nepali',     gender:'',       mb:77 },
    { id:'fr_FR-siwis-medium',       lang:'French',     label:'Female · Siwis',     gender:'female', mb:63 },
    { id:'fr_FR-tom-medium',         lang:'French',     label:'Male · Tom',         gender:'male',   mb:64 },
    { id:'de_DE-kerstin-low',        lang:'German',     label:'Female · Kerstin',   gender:'female', mb:63 },
    { id:'de_DE-thorsten-medium',    lang:'German',     label:'Male · Thorsten',    gender:'male',   mb:63 },
    { id:'es_ES-davefx-medium',      lang:'Spanish',    label:'Male · Spain',       gender:'male',   mb:63 },
    { id:'it_IT-paola-medium',       lang:'Italian',    label:'Female · Paola',     gender:'female', mb:64 },
    { id:'it_IT-riccardo-x_low',     lang:'Italian',    label:'Male · Riccardo',    gender:'male',   mb:28 },
    { id:'pt_BR-faber-medium',       lang:'Portuguese', label:'Male · Brazil',      gender:'male',   mb:63 },
    { id:'ru_RU-irina-medium',       lang:'Russian',    label:'Female · Irina',     gender:'female', mb:63 },
    { id:'ru_RU-dmitri-medium',      lang:'Russian',    label:'Male · Dmitri',      gender:'male',   mb:63 },
    { id:'ar_JO-kareem-medium',      lang:'Arabic',     label:'Male · Kareem',      gender:'male',   mb:63 },
    { id:'zh_CN-huayan-medium',      lang:'Chinese',    label:'Female · Huayan',    gender:'female', mb:63 }
  ];

  function pathFor(id){
    const [loc, name, quality] = id.split('-');
    return `${loc.split('_')[0]}/${loc}/${name}/${quality}/${id}.onnx`;
  }
  function voice(id){ return VOICES.find(v => v.id === id) || null; }
  function voicesFor(language){ return VOICES.filter(v => v.lang === language); }
  function sourcesFor(v, suffix){
    const p = pathFor(v.model || v.id) + (suffix || '');
    return (v.mirror === false ? HF.slice(0, 1) : HF).map(b => b + p);
  }

  /* ---------- Downloads, kept in this app's own database on the device ----------
     IndexedDB (not Cache Storage): all of Anil's apps share one github.io address,
     and another app's service worker could empty every cache it does not own. */
  const DB_NAME = 'voicestudio_voices', STORE = 'files';
  let dbp = null;
  function db(){
    if (!dbp){
      dbp = new Promise((resolve) => {
        if (typeof indexedDB === 'undefined'){ resolve(null); return; }
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      });
    }
    return dbp;
  }
  function tx(mode, fn){
    return db().then(d => new Promise((resolve) => {
      if (!d){ resolve(null); return; }
      let out = null;
      try {
        const t = d.transaction(STORE, mode);
        const r = fn(t.objectStore(STORE));
        if (r) r.onsuccess = () => { out = r.result; };
        t.oncomplete = () => resolve(out);
        t.onerror = t.onabort = () => resolve(mode === 'readwrite' ? false : null);
      } catch (e){ resolve(null); }
    }));
  }
  const store = {
    get: (k) => tx('readonly', s => s.get(k)),
    put: (k, blob) => tx('readwrite', s => s.put({ blob, size: blob.size, at: Date.now() }, k)).then(r => r !== false),
    del: (k) => tx('readwrite', s => s.delete(k)),
    all: () => tx('readonly', s => s.getAll()),
    clear: () => tx('readwrite', s => s.clear())
  };
  function supported(){
    return typeof Worker !== 'undefined' && typeof WebAssembly === 'object' && typeof fetch === 'function' && typeof BigInt64Array !== 'undefined';
  }
  function abortError(){ const e = new Error('Cancelled'); e.name = 'AbortError'; return e; }

  async function fetchFile(key, urls, opts){
    opts = opts || {};
    const hit = await store.get(key);
    if (hit && hit.blob && hit.blob.size){
      const buf = await hit.blob.arrayBuffer();
      if (opts.onProgress) opts.onProgress(buf.byteLength, buf.byteLength);
      return buf;
    }
    let lastErr = null;
    for (const url of urls){
      if (opts.signal && opts.signal.aborted) throw abortError();
      try {
        const res = await fetch(url, { signal: opts.signal, mode: 'cors', credentials: 'omit' });
        if (!res.ok) throw new Error('download failed (HTTP ' + res.status + ')');
        const total = Number(res.headers.get('content-length')) || 0;
        let blob;
        if (res.body && res.body.getReader && opts.onProgress){
          const reader = res.body.getReader();
          const parts = []; let loaded = 0;
          for (;;){
            const { done, value } = await reader.read();
            if (done) break;
            parts.push(value); loaded += value.byteLength;
            opts.onProgress(loaded, total);
          }
          blob = new Blob(parts, { type: opts.type || 'application/octet-stream' });
        } else {
          blob = new Blob([await res.arrayBuffer()], { type: opts.type || 'application/octet-stream' });
        }
        if (!(await store.put(key, blob))) opts.storeFailed = true;
        return await blob.arrayBuffer();
      } catch (e){
        if (e && e.name === 'AbortError') throw e;
        lastErr = e;
      }
    }
    throw lastErr || new Error('Download failed');
  }

  async function isCached(key){ const r = await store.get(key); return !!(r && r.blob && r.blob.size); }
  const modelKey = (v) => sourcesFor(v)[0];
  const configKey = (v) => sourcesFor(v, '.json')[0];
  async function isDownloaded(id){
    const v = voice(id); if (!v) return false;
    return (await isCached(modelKey(v))) && (await isCached(configKey(v)));
  }
  async function engineDownloaded(){
    const name = simdSupported() ? 'ort-wasm-simd.wasm' : 'ort-wasm.wasm';
    return (await isCached(ORT[0] + name)) && (await isCached(PHON[0] + 'piper_phonemize.data'));
  }
  async function remove(id){
    const v = voice(id);
    if (!v) return false;
    await store.del(modelKey(v)); await store.del(configKey(v));
    if (loadedId === id){ loadedId = null; loadedRate = 0; }
    return true;
  }
  /** Bytes kept on this device for voices and the engine. */
  async function storedBytes(){
    const all = await store.all();
    return (all || []).reduce((s, r) => s + ((r && r.size) || 0), 0);
  }
  async function removeAll(){
    await store.clear();
    loadedId = null;
    if (worker){ worker.terminate(); worker = null; enginePromise = null; }
  }
  /** Asks the browser to keep the downloads (not clear them when space is low). */
  async function keepDownloads(){
    try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e){}
    return false;
  }
  async function freeSpaceMB(){
    try {
      if (!navigator.storage || !navigator.storage.estimate) return null;
      const e = await navigator.storage.estimate();
      return (e.quota - e.usage) / 1e6;
    } catch (e){ return null; }
  }

  /* ---------- Engine (worker) ---------- */
  let worker = null, enginePromise = null, seq = 0;
  let engineProgress = null;
  const waiting = new Map();
  let loadedId = null, loadedRate = 0;

  function simdSupported(){
    try {
      return WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11]));
    } catch (e){ return false; }
  }
  function blobUrl(buf, type){ return URL.createObjectURL(new Blob([buf], { type })); }
  function call(type, payload, transfer){
    return new Promise((resolve, reject) => {
      const id = ++seq;
      waiting.set(id, { resolve, reject });
      worker.postMessage(Object.assign({ type, id }, payload || {}), transfer || []);
    });
  }
  function onWorkerMessage(e){
    const m = e.data || {};
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.ok) w.resolve(m); else w.reject(new Error(m.error || 'Voice engine error'));
  }
  function failAll(err){
    waiting.forEach(w => w.reject(err)); waiting.clear();
    if (worker){ try { worker.terminate(); } catch (e){} }
    worker = null; enginePromise = null; loadedId = null;
  }

  function ensureEngine(onProgress, signal){
    engineProgress = onProgress;
    if (enginePromise) return enginePromise;
    enginePromise = (async () => {
      const simd = simdSupported();
      const wasmName = simd ? 'ort-wasm-simd.wasm' : 'ort-wasm.wasm';
      const sizes = { ort: 0.15, wasm: simd ? 10.6 : 9.8, pjs: 0.12, pwasm: 0.64, pdata: 18.1 };
      const totalMB = Object.values(sizes).reduce((a, b) => a + b, 0);
      const got = {};
      const tick = (part) => (loaded) => {
        got[part] = loaded / 1e6;
        if (engineProgress) engineProgress(Math.min(1, Object.values(got).reduce((a, b) => a + b, 0) / totalMB));
      };
      const [ortJs, ortWasm, phonJs, phonWasm, phonData] = await Promise.all([
        fetchFile(ORT[0] + 'ort.wasm.min.js', ORT.map(b => b + 'ort.wasm.min.js'), { onProgress: tick('ort'), signal, type: 'text/javascript' }),
        fetchFile(ORT[0] + wasmName, ORT.map(b => b + wasmName), { onProgress: tick('wasm'), signal, type: 'application/wasm' }),
        fetchFile(PHON[0] + 'piper_phonemize.js', PHON.map(b => b + 'piper_phonemize.js'), { onProgress: tick('pjs'), signal, type: 'text/javascript' }),
        fetchFile(PHON[0] + 'piper_phonemize.wasm', PHON.map(b => b + 'piper_phonemize.wasm'), { onProgress: tick('pwasm'), signal, type: 'application/wasm' }),
        fetchFile(PHON[0] + 'piper_phonemize.data', PHON.map(b => b + 'piper_phonemize.data'), { onProgress: tick('pdata'), signal })
      ]);
      if (signal && signal.aborted) throw abortError();
      worker = new Worker(WORKER_URL);
      worker.onmessage = onWorkerMessage;
      worker.onerror = (e) => failAll(new Error((e && e.message) || 'Voice engine stopped'));
      await call('init', {
        simd,
        ortScript: blobUrl(ortJs, 'text/javascript'),
        ortWasm: blobUrl(ortWasm, 'application/wasm'),
        phonScript: blobUrl(phonJs, 'text/javascript'),
        phonWasm, phonData
      }, [phonWasm, phonData]);
      return true;
    })();
    enginePromise.catch(() => { enginePromise = null; });
    return enginePromise;
  }

  /** Downloads (first time only) and loads a voice. onProgress(stage, fraction). */
  async function prepare(id, opts){
    opts = opts || {};
    const v = voice(id);
    if (!v) throw new Error('Unknown voice');
    if (!supported()) throw new Error('This browser can\u2019t run on-device voices. Please use a recent Chrome, Edge, Safari or Firefox.');
    const p = opts.onProgress || (() => {});
    await ensureEngine(f => p('engine', f), opts.signal);
    if (opts.signal && opts.signal.aborted) throw abortError();
    if (loadedId === id) return { sampleRate: loadedRate };
    const first = !(await isDownloaded(id));
    if (first) keepDownloads();
    const cfgBuf = await fetchFile(configKey(v), sourcesFor(v, '.json'), { signal: opts.signal, type: 'application/json' });
    const config = JSON.parse(new TextDecoder().decode(cfgBuf));
    // Indian English: British English spelling-to-sound rules, then Indian sounds (see the worker).
    if (v.indian){ config.espeak = { voice: 'en-gb-x-rp' }; config.indianEnglish = true; }
    const model = await fetchFile(modelKey(v), sourcesFor(v), { signal: opts.signal, onProgress: (l, t) => p('voice', t ? l / t : l / (v.mb * 1e6)) });
    p('loading', 1);
    const r = await call('load', { config, model }, [model]);
    loadedId = id; loadedRate = r.sampleRate || 22050;
    return { sampleRate: loadedRate, firstDownload: first };
  }

  /* ---------- Text → pieces ---------- */
  function pieces(text){
    if (typeof VSSpeech !== 'undefined' && VSSpeech.splitIntoChunks){
      return VSSpeech.splitIntoChunks(text, 300).map(p => ({ text: p.text, endOfParagraph: !!p.paraEnd })).filter(p => p.text);
    }
    return String(text || '').split(/\n\s*\n+/).map(p => p.replace(/\s+/g, ' ').trim()).filter(Boolean).map(t => ({ text: t, endOfParagraph: true }));
  }

  /* ---------- Encoders (MP3 or WAV), built piece by piece ---------- */
  let lamePromise = null;
  function loadLame(){
    if (typeof lamejs !== 'undefined') return Promise.resolve(lamejs);
    if (!lamePromise){
      lamePromise = (async () => {
        const js = await fetchFile(LAME[0], LAME, { type: 'text/javascript' });
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = blobUrl(js, 'text/javascript');
          s.onload = resolve; s.onerror = () => reject(new Error('MP3 encoder could not load'));
          document.head.appendChild(s);
        });
        if (typeof lamejs === 'undefined') throw new Error('MP3 encoder could not load');
        return lamejs;
      })();
      lamePromise.catch(() => { lamePromise = null; });
    }
    return lamePromise;
  }
  function toInt16(f32){
    const out = new Int16Array(f32.length);
    for (let i = 0; i < f32.length; i++){
      const s = f32[i] > 1 ? 1 : (f32[i] < -1 ? -1 : f32[i]);
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  function wavHeader(dataBytes, sampleRate){
    const b = new ArrayBuffer(44), v = new DataView(b);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + dataBytes, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true);
    v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, dataBytes, true);
    return b;
  }
  /** Keeps memory low on phones: small pieces are folded into Blobs as we go. */
  function partStore(){
    let parts = [], blobs = [], bytes = 0;
    return {
      add(u8){ if (!u8 || !u8.byteLength) return; parts.push(u8); bytes += u8.byteLength; if (parts.length >= 400){ blobs.push(new Blob(parts)); parts = []; } },
      bytes: () => bytes,
      blob(type, head){ const all = (head ? [head] : []).concat(blobs, parts.length ? [new Blob(parts)] : []); return new Blob(all, { type }); }
    };
  }
  async function createEncoder(format, sampleRate, kbps){
    const store = partStore();
    let samples = 0;
    if (format === 'mp3'){
      const lame = await loadLame();
      const enc = new lame.Mp3Encoder(1, sampleRate, kbps || 48);
      const BLOCK = 1152 * 8;
      return {
        push(f32){
          samples += f32.length;
          const s = toInt16(f32);
          for (let i = 0; i < s.length; i += BLOCK){
            const out = enc.encodeBuffer(s.subarray(i, i + BLOCK));
            if (out.length) store.add(new Uint8Array(out));
          }
        },
        finish(){ const out = enc.flush(); if (out.length) store.add(new Uint8Array(out)); return { blob: store.blob('audio/mpeg'), durationSec: samples / sampleRate }; },
        seconds: () => samples / sampleRate
      };
    }
    return {
      push(f32){ samples += f32.length; store.add(new Uint8Array(toInt16(f32).buffer)); },
      finish(){ return { blob: store.blob('audio/wav', wavHeader(store.bytes(), sampleRate)), durationSec: samples / sampleRate }; },
      seconds: () => samples / sampleRate
    };
  }
  /** Joins chapter files made with the same voice and format into one file. */
  async function joinFiles(blobs, format, sampleRate){
    if (format === 'mp3') return new Blob(blobs, { type: 'audio/mpeg' });
    const bodies = blobs.map(b => b.slice(44));
    const bytes = bodies.reduce((s, b) => s + b.size, 0);
    return new Blob([wavHeader(bytes, sampleRate)].concat(bodies), { type: 'audio/wav' });
  }

  /* ---------- Making the audio ---------- */
  /* v2.4.0: a phone can stop the voice engine part-way through a long book ("Aborted()").
     Close it, start it again and carry on from the same sentence; if that sentence still
     fails, read it as two shorter halves. */
  async function speak(text, opts, depth){
    for (let attempt = 0; attempt < 2; attempt++){
      try {
        await prepare(opts.voiceId, { signal: opts.signal });
        return await call('synth', { text, speed: opts.speed || 1 });
      } catch (e){
        if (e && e.name === 'AbortError') throw e;
        failAll(new Error('Voice engine restarted'));
        if (attempt === 1){
          const words = text.split(/\s+/);
          if (depth >= 2 || words.length < 4) throw e;
          const half = Math.ceil(words.length / 2);
          const a = await speak(words.slice(0, half).join(' '), opts, depth + 1);
          const b = await speak(words.slice(half).join(' '), opts, depth + 1);
          const pcm = new Float32Array(a.pcm.length + b.pcm.length);
          pcm.set(a.pcm); pcm.set(b.pcm, a.pcm.length);
          return { pcm };
        }
      }
    }
  }

  /**
   * Turns text into audio with an on-device voice.
   * opts: { voiceId, speed, format:'mp3'|'wav', sentencePauseMs, paragraphPauseMs, tailMs,
   *         signal, onProgress(doneChars, totalChars) }
   * Resolves { blob, durationSec, sampleRate }.
   */
  async function synthesize(text, opts){
    opts = opts || {};
    const { sampleRate } = await prepare(opts.voiceId, { signal: opts.signal, onProgress: opts.onPrepare });
    const list = pieces(text);
    if (!list.length) throw new Error('There is no text to read.');
    const enc = await createEncoder(opts.format === 'wav' ? 'wav' : 'mp3', sampleRate, opts.kbps);
    const silence = (ms) => new Float32Array(Math.max(0, Math.round(sampleRate * ms / 1000)));
    const total = list.reduce((s, p) => s + p.text.length, 0);
    let done = 0;
    for (const piece of list){
      if (opts.signal && opts.signal.aborted) throw abortError();
      const r = await speak(piece.text, opts, 0);
      if (opts.signal && opts.signal.aborted) throw abortError();
      if (r.pcm && r.pcm.length) enc.push(r.pcm);
      enc.push(silence(piece.endOfParagraph ? (opts.paragraphPauseMs != null ? opts.paragraphPauseMs : 500) : (opts.sentencePauseMs != null ? opts.sentencePauseMs : 150)));
      done += piece.text.length;
      if (opts.onProgress) opts.onProgress(done, total, enc.seconds());
    }
    if (opts.tailMs) enc.push(silence(opts.tailMs));
    const out = enc.finish();
    return { blob: out.blob, durationSec: out.durationSec, sampleRate };
  }

  return {
    VOICES, voice, voicesFor, pathFor, sourcesFor, supported,
    isDownloaded, engineDownloaded, remove, removeAll, storedBytes, freeSpaceMB, keepDownloads,
    prepare, synthesize, joinFiles, pieces, createEncoder, wavHeader, toInt16,
    ENGINE_MB, DB_NAME,
    loadedVoice: () => loadedId
  };
})();
