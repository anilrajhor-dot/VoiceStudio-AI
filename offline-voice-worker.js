/* =========================================================
   VoiceStudio AI — offline-voice-worker.js  (v2.3.0)
   Runs the on-device voice away from the screen, so the app
   stays responsive while a book is being turned into audio.

   It is started by offline-voice.js. All engine files are
   handed over by that file (already downloaded and kept on
   the device), so this worker makes no network requests.

   Engine: ONNX Runtime Web (MIT) runs a Piper voice model
   (MIT engine, voices under their own licences); the
   piper-phonemize WebAssembly (espeak-ng, GPL-3) turns text
   into speech sounds.
   ========================================================= */
/* global ort, createPiperPhonemize */
'use strict';

let session = null;
let config = null;
let phonemizer = null;
let printed = [];

function post(msg, transfer){ self.postMessage(msg, transfer || []); }

/* Indian English (v2.3.0): swap British sounds for the ones an Indian speaker uses. */
const INDIAN = { 't':['ʈ'], 'd':['ɖ'], 'w':['ʋ'], 'v':['ʋ'], 'θ':['t','̪','ʰ'], 'ð':['d','̪'], 'ɹ':['r'], 'ɒ':['ɔ'] };
function indianSounds(list){
  const out = [];
  for (let i = 0; i < list.length; i++){
    const p = list[i], n = list[i + 1];
    if (p === 'e' && n === 'ɪ'){ out.push('e', 'ː'); i++; }                    // "day"
    else if ((p === 'ə' || p === 'o') && n === 'ʊ'){ out.push('o', 'ː'); i++; } // "go"
    else if ((p === 't' && n === 'ʃ') || (p === 'd' && n === 'ʒ')){ out.push(p, n); i++; } // "ch", "j" stay
    else out.push(...(INDIAN[p] || [p]));
  }
  return out;
}

/** Text → list of speech-sound ids the voice model understands. */
function phonemeIds(text){
  printed = [];
  phonemizer.callMain(['-l', (config.espeak && config.espeak.voice) || 'en-us',
    '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
  const ids = [];
  const map = config.phoneme_id_map;
  printed.forEach(line => {
    let res; try { res = JSON.parse(line); } catch (e){ return; }
    if (map && res.phonemes && map['^'] && map['$']){
      const pad = map['_'] || [];
      const part = [].concat(map['^'], pad);
      (config.indianEnglish ? indianSounds(res.phonemes) : res.phonemes).forEach(p => { if (map[p]) part.push(...map[p], ...pad); });
      part.push(...map['$']);
      if (part.length > 3) ids.push(...part);
    } else if (res.phoneme_ids && res.phoneme_ids.length > 2){
      ids.push(...res.phoneme_ids);
    }
  });
  return ids;
}

async function synth(text, speed, speakerId){
  const ids = phonemeIds(text);
  if (!ids.length) return new Float32Array(0);
  const inf = config.inference || {};
  const feeds = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids, n => BigInt(n)), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([
      inf.noise_scale != null ? inf.noise_scale : 0.667,
      (inf.length_scale != null ? inf.length_scale : 1) / Math.max(0.5, Math.min(2, speed || 1)),
      inf.noise_w != null ? inf.noise_w : 0.8
    ]), [3])
  };
  if ((config.num_speakers || 0) > 1 || session.inputNames.includes('sid')){
    feeds.sid = new ort.Tensor('int64', BigInt64Array.from([BigInt(speakerId || 0)]), [1]);
  }
  const out = await session.run(feeds);
  const t = out.output || out[session.outputNames[0]];
  return Float32Array.from(t.data); // own copy, safe to hand back
}

self.onmessage = async (e) => {
  const m = e.data || {};
  try {
    if (m.type === 'init'){
      importScripts(m.ortScript);
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      ort.env.wasm.simd = !!m.simd;
      ort.env.wasm.wasmPaths = { 'ort-wasm-simd.wasm': m.ortWasm, 'ort-wasm.wasm': m.ortWasm };
      importScripts(m.phonScript);
      const data = m.phonData;
      phonemizer = await createPiperPhonemize({
        print: (line) => printed.push(line),
        printErr: () => {},
        wasmBinary: m.phonWasm,
        getPreloadedPackage: () => data,
        locateFile: (u) => u
      });
      post({ id: m.id, ok: true });
    } else if (m.type === 'load'){
      config = m.config;
      session = null;
      session = await ort.InferenceSession.create(new Uint8Array(m.model), {
        executionProviders: ['wasm'], graphOptimizationLevel: 'all'
      });
      post({ id: m.id, ok: true, sampleRate: (config.audio && config.audio.sample_rate) || 22050 });
    } else if (m.type === 'synth'){
      if (!session) throw new Error('Voice not loaded');
      const pcm = await synth(m.text, m.speed, m.speakerId);
      post({ id: m.id, ok: true, pcm }, [pcm.buffer]);
    }
  } catch (err){
    post({ id: m.id, ok: false, error: (err && err.message) || String(err) });
  }
};
