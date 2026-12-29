/* =========================================================
   VoiceStudio AI — backup.js  (v2.0.0)
   Everything in VoiceStudio lives only inside this browser.
   Clearing the browser, changing phones or a full phone reset
   would lose it. This file makes one backup file (.json) with
   all projects, voices, settings and their saved audio, and
   restores it later — on the same or another device. Nothing
   is uploaded anywhere.
   ========================================================= */

const VSBackup = (() => {

  function blobToBase64(blob){
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  }
  function base64ToBlob(b64, type){
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: type || 'application/octet-stream' });
  }

  /** Builds the backup object (also used by tests). */
  async function build(){
    const projects = VSStorage.getProjects();
    const voices = VSStorage.getVoices();
    const settings = VSStorage.getSettings();
    const blobs = {};
    const ids = [].concat(
      projects.filter(p => p.meta && (p.meta.hasAudio || p.meta.hasSpeech)).map(p => p.id),
      voices.filter(v => v.hasAudio || v.hasSpeech).map(v => v.id)
    );
    for (const id of ids){
      const b = await VSStorage.getBlob(id);
      if (b) blobs[id] = { type: b.type || '', data: await blobToBase64(b) };
    }
    return {
      app: 'VoiceStudio AI', format: 1, version: (typeof VS_VERSION !== 'undefined' ? VS_VERSION : ''),
      exportedAt: new Date().toISOString(), projects, voices, settings, blobs
    };
  }

  async function exportAll(){
    const data = await build();
    const json = JSON.stringify(data);
    const d = new Date();
    const name = `VoiceStudio-backup-${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}.json`;
    VSUi.downloadBlob(new Blob([json], { type: 'application/json' }), name);
    return { projects: data.projects.length, voices: data.voices.length, files: Object.keys(data.blobs).length, bytes: json.length };
  }

  /**
   * Restores a backup. Items already on this device (same id) are kept as they are;
   * only missing items are added, so restoring twice never creates duplicates.
   * Settings are restored only if `withSettings` is true.
   */
  async function importData(data, { withSettings = false } = {}){
    if (!data || data.app !== 'VoiceStudio AI' || !Array.isArray(data.projects)) throw new Error('This is not a VoiceStudio AI backup file.');
    const projects = VSStorage.getProjects();
    const voices = VSStorage.getVoices();
    const pIds = new Set(projects.map(p => p.id)), vIds = new Set(voices.map(v => v.id));
    let addedP = 0, addedV = 0, addedFiles = 0;
    const blobs = data.blobs || {};
    for (const p of data.projects){
      if (!p || !p.id || pIds.has(p.id)) continue;
      projects.push(p); addedP++;
      if (blobs[p.id]){ await VSStorage.putBlob(p.id, base64ToBlob(blobs[p.id].data, blobs[p.id].type)); addedFiles++; }
    }
    for (const v of (data.voices || [])){
      if (!v || !v.id || vIds.has(v.id)) continue;
      voices.push(v); addedV++;
      if (blobs[v.id]){ await VSStorage.putBlob(v.id, base64ToBlob(blobs[v.id].data, blobs[v.id].type)); addedFiles++; }
    }
    projects.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const okP = VSStorage.setProjects(projects);
    const okV = VSStorage.setVoices(voices);
    if (!okP || !okV) throw new Error('This browser\u2019s storage is full, so the backup could not be restored completely.');
    if (withSettings && data.settings && typeof data.settings === 'object') VSStorage.setSettings(Object.assign({}, VSStorage.getSettings(), data.settings));
    return { projects: addedP, voices: addedV, files: addedFiles };
  }

  async function importFile(file, opts){
    let data;
    try { data = JSON.parse(await file.text()); } catch (e) { throw new Error('This file could not be read as a VoiceStudio AI backup.'); }
    return importData(data, opts);
  }

  return { build, exportAll, importData, importFile, blobToBase64, base64ToBlob };
})();
