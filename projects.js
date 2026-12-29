/* =========================================================
   VoiceStudio AI — projects.js  (v2.1.0)
   CRUD for "My Projects" and the voice library. Storage is
   local (VSStorage): small records in localStorage, audio and
   long texts in IndexedDB.

   v2.0.0:
   - A project can now hold a "spoken" result (text + voice
     settings) that plays with the device's own voice — the
     free, offline replacement for v1's DEMO beep. The text is
     kept in IndexedDB, not localStorage, so a long book cannot
     fill up the small localStorage space shared by all apps
     on the same github.io address.
   - Duplicate now copies the audio too; Delete removes it.
   - v1's six sample cards (no audio, but marked "Ready") are
     relabelled "Sample" so they no longer look like real work.
   ========================================================= */

const VSProjects = (() => {

  const SPEECH_TYPE = 'application/vnd.voicestudio.speech+json';

  /** Blob → text, with a FileReader fallback for older Safari. */
  function blobText(b){
    if (typeof b.text === 'function') return b.text();
    return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(r.error); r.readAsText(b); });
  }

  function uid(prefix){ return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2,6); }

  function all(){ return VSStorage.getProjects(); }

  function speechBlob(spec){
    const clean = {
      text: spec.text || '', parts: spec.parts || null, language: spec.language || 'English',
      voiceName: spec.voiceName || '', gender: spec.gender || '', rate: spec.rate || 1, pitch: spec.pitch || 0, volume: spec.volume == null ? 1 : spec.volume,
      sentencePauseMs: spec.sentencePauseMs || 0, paragraphPauseMs: spec.paragraphPauseMs || 0
    };
    return new Blob([JSON.stringify(clean)], { type: SPEECH_TYPE });
  }

  /** audioBlob: real generated/recorded audio, saved to IndexedDB so Play works after a reload.
      speech: { text | parts, language, voiceName, rate, pitch, ... } — played live by the device voice. */
  function create({ name, type, durationSec = 0, status = 'Ready', meta = {}, audioBlob = null, remoteAudioUrl = null, speech = null }){
    const list = all();
    const project = {
      id: uid('proj'),
      name: name || 'Untitled project',
      type: type || 'Voice',
      createdAt: Date.now(),
      durationSec,
      status, // Ready | Draft | Processing | Sample
      meta: Object.assign({}, meta, {
        hasAudio: !!(audioBlob || remoteAudioUrl),
        hasSpeech: !!(speech && !audioBlob && !remoteAudioUrl),
        remoteAudioUrl: remoteAudioUrl || null
      })
    };
    list.unshift(project);
    VSStorage.setProjects(list);
    if (audioBlob) project._saved = VSStorage.putBlob(project.id, audioBlob);
    else if (speech) project._saved = VSStorage.putBlob(project.id, speechBlob(speech));
    return project;
  }

  /** Reads back the spoken text/settings of a spoken project (or voice), or null. */
  async function getSpeech(id){
    const b = await VSStorage.getBlob(id);
    if (!b) return null;
    try { return JSON.parse(await blobText(b)); } catch (e) { return null; }
  }

  function update(id, patch){
    const list = all();
    const idx = list.findIndex(p => p.id === id);
    if (idx === -1) return null;
    list[idx] = Object.assign({}, list[idx], patch);
    VSStorage.setProjects(list);
    return list[idx];
  }

  function remove(id){
    VSStorage.deleteBlob(id);
    VSStorage.setProjects(all().filter(p => p.id !== id));
  }

  async function duplicate(id){
    const p = all().find(x => x.id === id);
    if (!p) return null;
    const blob = (p.meta && (p.meta.hasAudio || p.meta.hasSpeech)) ? await VSStorage.getBlob(p.id) : null;
    const list = all();
    const copy = Object.assign({}, p, { id: uid('proj'), name: p.name + ' (copy)', createdAt: Date.now(), meta: Object.assign({}, p.meta) });
    list.unshift(copy);
    VSStorage.setProjects(list);
    if (blob) await VSStorage.putBlob(copy.id, blob);
    return copy;
  }

  function query({ search = '', type = '', sort = 'date-desc' } = {}){
    let list = all();
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(p => String(p.name).toLowerCase().includes(q));
    }
    if (type) list = list.filter(p => p.type === type);
    switch (sort){
      case 'date-asc': list = list.slice().sort((a,b)=>a.createdAt-b.createdAt); break;
      case 'name-asc': list = list.slice().sort((a,b)=>String(a.name).localeCompare(String(b.name))); break;
      case 'name-desc': list = list.slice().sort((a,b)=>String(b.name).localeCompare(String(a.name))); break;
      default: list = list.slice().sort((a,b)=>b.createdAt-a.createdAt);
    }
    return list;
  }

  /* ---------------- Voices ---------------- */
  function allVoices(){ return VSStorage.getVoices(); }
  function addVoice(voice){
    const { audioBlob, remoteAudioUrl, speech, ...rest } = voice;
    const list = allVoices();
    const v = Object.assign({ id: uid('voice'), createdAt: Date.now() }, rest, {
      hasAudio: !!(audioBlob || remoteAudioUrl), hasSpeech: !!(speech && !audioBlob && !remoteAudioUrl), remoteAudioUrl: remoteAudioUrl || null
    });
    list.unshift(v);
    VSStorage.setVoices(list);
    if (audioBlob) VSStorage.putBlob(v.id, audioBlob);
    else if (speech) VSStorage.putBlob(v.id, speechBlob(speech));
    return v;
  }
  function removeVoice(id){
    VSStorage.deleteBlob(id);
    VSStorage.setVoices(allVoices().filter(v => v.id !== id));
  }

  /* ---------------- Sample data ---------------- */
  const V1_SAMPLE_NAMES = ['Morning Motivation','Business Podcast','My First Audiobook','Hindi Training Module','Fantasy Character','Motivational Song'];

  /** v1 sample cards had no audio but said "Ready". Mark them honestly as samples (runs once). */
  function markOldSamples(){
    if (VSStorage.readJSON(VSStorage.keys.samplesMarked, false)) return;
    const list = all();
    let changed = false;
    list.forEach(p => {
      if (V1_SAMPLE_NAMES.includes(p.name) && !(p.meta && (p.meta.hasAudio || p.meta.hasSpeech))){
        p.status = 'Sample';
        p.meta = Object.assign({}, p.meta, { sample: true });
        changed = true;
      }
    });
    if (changed) VSStorage.setProjects(list);
    VSStorage.writeJSON(VSStorage.keys.samplesMarked, true);
  }

  /** New users get two short sample projects that genuinely play (device voice), instead of empty cards. */
  function seedIfEmpty(){
    markOldSamples();
    if (VSStorage.isSeeded() || VSStorage.readJSON(VSStorage.keys.seeded2, false)) return;
    const en = 'Welcome to VoiceStudio AI. Type any text, choose a language, and press Listen to hear it read aloud by your own device, free and offline.';
    const hi = 'वॉइसस्टूडियो एआई में आपका स्वागत है। कोई भी पाठ लिखिए, भाषा चुनिए, और सुनने के लिए बटन दबाइए।';
    create({ name:'Sample — Hindi welcome', type:'Speech', status:'Sample', durationSec: 8, meta:{ sample:true }, speech:{ text: hi, language:'Hindi' } });
    create({ name:'Sample — Welcome message', type:'Speech', status:'Sample', durationSec: 10, meta:{ sample:true }, speech:{ text: en, language:'English' } });
    VSStorage.writeJSON(VSStorage.keys.seeded2, true);
    VSStorage.setSeeded();
  }

  return { all, create, update, remove, duplicate, query, allVoices, addVoice, removeVoice, seedIfEmpty, uid, getSpeech, SPEECH_TYPE };
})();
