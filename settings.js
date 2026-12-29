/* =========================================================
   VoiceStudio AI — settings.js  (v2.4.0)
   Reads/writes the settings object in VSStorage. Exposes a
   small API that the AI service layer (js/services/*) checks
   before every call: apiBaseUrl + demoMode decide whether a
   service simulates a result or calls a real backend.
   ========================================================= */

const VS_VERSION = '2.4.0';

const VSSettings = (() => {
  const DEFAULTS = {
    profile: { name: '', email: '' },
    uiLanguage: 'en',
    theme: 'dark',
    audioQuality: 'Standard (44.1kHz)',
    defaultSpeed: '1x',
    defaultVoice: '',
    defaultLanguage: 'English',
    apiBaseUrl: '',
    demoMode: true,
    deviceVoices: {}   // v2.0.0: chosen installed voice per language, e.g. { Hindi: 'Lekha' }
  };

  function get(){
    return Object.assign({}, DEFAULTS, VSStorage.getSettings());
  }
  function update(patch){
    const merged = Object.assign({}, get(), patch);
    VSStorage.setSettings(merged);
    return merged;
  }
  function isDemoMode(){
    const s = get();
    return s.demoMode || !s.apiBaseUrl;
  }
  function apiBase(){
    return get().apiBaseUrl || '';
  }

  /** Export sample rate for the chosen "Audio quality" setting (used by the Audio Editor export). */
  function exportSampleRate(){
    const q = String(get().audioQuality || '');
    if (/96/.test(q)) return 96000;
    if (/48/.test(q)) return 48000;
    return 44100;
  }
  /** "1.25x" -> 1.25 */
  function defaultSpeedNumber(){
    const n = parseFloat(String(get().defaultSpeed || '1'));
    return isFinite(n) && n > 0 ? n : 1;
  }
  function deviceVoiceFor(language){ return (get().deviceVoices || {})[language] || ''; }
  function setDeviceVoice(language, name){
    const map = Object.assign({}, get().deviceVoices || {});
    if (name) map[language] = name; else delete map[language];
    update({ deviceVoices: map });
  }

  return { DEFAULTS, get, update, isDemoMode, apiBase, exportSampleRate, defaultSpeedNumber, deviceVoiceFor, setDeviceVoice };
})();
