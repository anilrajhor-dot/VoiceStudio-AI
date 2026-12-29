/* =========================================================
   VoiceStudio AI — speech.js  (v2.1.0)
   One shared, free, offline "Listen" engine built on the
   browser's own Web Speech API (speechSynthesis).

   Why this file exists (fixes found in the v1 audit):
   - v1 only knew Hindi and English, so 22 of the 24 languages
     in the app were read aloud with an English voice.
   - v1 spoke a whole chapter as ONE utterance; Chrome (desktop
     and Android) stops long utterances after ~15 seconds.
   - "Pause between sentences / paragraphs" was never used.
   - Pause/Resume relied on speechSynthesis.pause(), which does
     nothing on Android Chrome.

   This engine speaks text in short sentence chunks, honours the
   pause settings, picks a real installed voice for the chosen
   language, and implements Pause/Resume itself so it works the
   same on iPhone Safari, Android Chrome and desktop browsers.
   Nothing here needs an API key, a network connection or a
   paid provider.
   ========================================================= */

const VSSpeech = (() => {

  /* App language name -> preferred BCP-47 locales, best first. */
  const LANG_LOCALES = {
    English:   ['en-IN','en-GB','en-US','en-AU','en'],
    Hindi:     ['hi-IN','hi'],
    Bengali:   ['bn-IN','bn-BD','bn'],
    Tamil:     ['ta-IN','ta-LK','ta'],
    Telugu:    ['te-IN','te'],
    Marathi:   ['mr-IN','mr'],
    Gujarati:  ['gu-IN','gu'],
    Kannada:   ['kn-IN','kn'],
    Malayalam: ['ml-IN','ml'],
    Punjabi:   ['pa-IN','pa-Guru-IN','pa'],
    Urdu:      ['ur-IN','ur-PK','ur'],
    Odia:      ['or-IN','or'],
    Assamese:  ['as-IN','as'],
    Nepali:    ['ne-NP','ne'],
    French:    ['fr-FR','fr-CA','fr'],
    German:    ['de-DE','de'],
    Spanish:   ['es-ES','es-US','es-MX','es'],
    Italian:   ['it-IT','it'],
    Portuguese:['pt-BR','pt-PT','pt'],
    Arabic:    ['ar-SA','ar-EG','ar'],
    Chinese:   ['zh-CN','zh-TW','zh-HK','zh'],
    Japanese:  ['ja-JP','ja'],
    Korean:    ['ko-KR','ko'],
    Russian:   ['ru-RU','ru']
  };

  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
  const synth = supported ? window.speechSynthesis : null;

  function normLang(l){ return String(l || '').replace('_','-').toLowerCase(); }

  /** Locale code to put on an utterance for an app language name (or a locale passed straight through). */
  function langCode(language){
    if (!language) return 'en-IN';
    if (LANG_LOCALES[language]) return LANG_LOCALES[language][0];
    if (/^[a-z]{2,3}(-[A-Za-z]{2,4})?/.test(language)) return language;
    return 'en-IN';
  }

  /* ---------------- Voices ---------------- */
  let voiceCache = [];
  const voiceListeners = [];
  function refreshVoices(){
    if (!synth) return [];
    try { voiceCache = synth.getVoices() || []; } catch (e) { voiceCache = []; }
    return voiceCache;
  }
  if (synth){
    refreshVoices();
    const onChange = () => { refreshVoices(); voiceListeners.forEach(fn => { try { fn(voiceCache); } catch(e){} }); };
    if (synth.addEventListener) synth.addEventListener('voiceschanged', onChange);
    else synth.onvoiceschanged = onChange;
  }
  function onVoicesChanged(fn){ voiceListeners.push(fn); }

  /** Resolves with the device's voice list (some browsers fill it in asynchronously). */
  function getVoices(timeoutMs = 2500){
    return new Promise((resolve) => {
      if (!synth) return resolve([]);
      if (refreshVoices().length) return resolve(voiceCache);
      const started = Date.now();
      const t = setInterval(() => {
        if (refreshVoices().length || Date.now() - started > timeoutMs){ clearInterval(t); resolve(voiceCache); }
      }, 120);
    });
  }

  /** Installed voices that can speak an app language, best match first. */
  function voicesFor(language){
    const list = voiceCache.length ? voiceCache : refreshVoices();
    const locales = (LANG_LOCALES[language] || [langCode(language)]).map(normLang);
    const prefix = locales[0].split('-')[0];
    const scored = [];
    list.forEach(v => {
      const vl = normLang(v.lang);
      if (!vl) return;
      let score = -1;
      const exact = locales.indexOf(vl);
      if (exact !== -1) score = 100 - exact;
      else if (vl.split('-')[0] === prefix) score = 50;
      if (score < 0) return;
      if (v.localService) score += 2;      // on-device voices work offline
      if (/enhanced|premium|natural/i.test(v.name)) score += 1;
      scored.push({ v, score });
    });
    scored.sort((a,b) => b.score - a.score || a.v.name.localeCompare(b.v.name));
    return scored.map(s => s.v);
  }
  function hasVoiceFor(language){ return voicesFor(language).length > 0; }

  /* ---------------- Male / female (v2.1.0) ----------------
     The Web Speech API does not say whether a voice is male or female, so we read it from
     the voice name: an explicit "Male"/"Female" in the name, or a list of the well-known
     voices on iPhone/Mac, Windows/Edge and Android. Unknown voices are treated as "unknown". */
  const KNOWN_GENDER = {
    // Indian English / Hindi / Indian languages (iPhone, Mac, Windows, Edge natural voices)
    rishi:'m', veena:'f', lekha:'f', aman:'m', tara:'f', piya:'f', sangeeta:'f', soumya:'f', vani:'f', ravi:'m', heera:'f', hemant:'m', kalpana:'f',
    madhur:'m', swara:'f', neerja:'f', prabhat:'m', bashkar:'m', tanishaa:'f', pallavi:'f', valluvar:'m', shruti:'f', mohan:'m', aarohi:'f', manohar:'m',
    dhwani:'f', niranjan:'m', sapna:'f', gagan:'m', midhun:'m', sobhana:'f', ojas:'m', vaani:'f', kavya:'f', aarav:'m', ananya:'f', kunal:'m', rehaan:'m', aarti:'f', arjun:'m',
    gul:'f', salman:'m', uzma:'f', asad:'m', hemkala:'f', sagar:'m', sukanya:'f', subhasini:'f', anjali:'f',
    // English (iPhone / Mac)
    samantha:'f', karen:'f', moira:'f', tessa:'f', fiona:'f', victoria:'f', allison:'f', ava:'f', susan:'f', serena:'f', kate:'f', nicky:'f', martha:'f', catherine:'f',
    shelley:'f', sandy:'f', flo:'f', grandma:'f', kathy:'f', zoe:'f', evan:'m', nathan:'m', tom:'m', daniel:'m', alex:'m', fred:'m', aaron:'m', arthur:'m', gordon:'m', oliver:'m',
    rocko:'m', reed:'m', eddy:'m', grandpa:'m', ralph:'m', junior:'m', albert:'m', lee:'m', malcolm:'m', rishabh:'m',
    // Windows / Edge English
    david:'m', zira:'f', mark:'m', hazel:'f', george:'m', susanna:'f', aria:'f', jenny:'f', guy:'m', ryan:'m', sonia:'f', libby:'f', natasha:'f', william:'m', clara:'f', liam:'m',
    // Other languages (common built-ins)
    thomas:'m', amelie:'f', 'amélie':'f', audrey:'f', aurelie:'f', marie:'f', anna:'f', markus:'m', yannick:'m', helena:'f', monica:'f', 'mónica':'f', paulina:'f', jorge:'m', juan:'m',
    diego:'m', alice:'f', federica:'f', luca:'m', luciana:'f', joana:'f', felipe:'m', maged:'m', tarik:'m', laila:'f', tingting:'f', 'ting-ting':'f', meijia:'f', sinji:'f', 'mei-jia':'f',
    kyoko:'f', otoya:'m', yuna:'f', milena:'f', yuri:'m', katya:'f', huihui:'f', yaoyao:'f', kangkang:'m', haruka:'f', ichiro:'m', ayumi:'f', heami:'f', pavel:'m', irina:'f'
  };
  function voiceGender(v){
    if (!v) return '';
    const name = String(v.name || '');
    if (/\bfemale\b|\bwoman\b|महिला/i.test(name)) return 'female';
    if (/\bmale\b|\bman\b|पुरुष/i.test(name)) return 'male';
    const words = name.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/microsoft|google|apple|online|natural|enhanced|premium|compact|desktop|siri|voice/g, ' ').split(/[^a-z\u00c0-\u024f-]+/).filter(Boolean);
    for (const w of words){ const g = KNOWN_GENDER[w]; if (g) return g === 'm' ? 'male' : 'female'; }
    return '';
  }

  /* Built-in voice styles. Each "voice" in the app (Arjun, Meera …) and each voice category chip
     now really changes how Listen sounds: it picks a male or female device voice where one is
     installed, and sets a speaking style (speed and pitch). */
  const STYLES = {
    Male:         { gender:'male',   rate:1,    pitch:0 },
    Female:       { gender:'female', rate:1,    pitch:0 },
    Narrator:     { gender:'female', rate:0.94, pitch:-1 },
    News:         { gender:'male',   rate:1.06, pitch:-1 },
    Teacher:      { gender:'female', rate:0.9,  pitch:0 },
    Friendly:     { gender:'male',   rate:1.02, pitch:1 },
    Professional: { gender:'female', rate:0.98, pitch:-1 },
    Child:        { gender:'',       rate:1.06, pitch:6, child:true },
    Character:    { gender:'male',   rate:0.9,  pitch:-4 }
  };
  function styleFor(category){ return STYLES[category] || null; }

  /** Best voice for a language and wanted gender: { voice, genderMatched }. */
  function resolveVoice(language, voiceName, gender){
    const named = findVoiceByName(voiceName);
    if (named) return { voice: named, genderMatched: !gender || voiceGender(named) === gender, explicit: true };
    const list = voicesFor(language);
    if (gender){
      const g = list.find(v => voiceGender(v) === gender);
      if (g) return { voice: g, genderMatched: true, explicit: false };
    }
    return { voice: list[0] || null, genderMatched: !gender, explicit: false };
  }
  /** Pitch nudge used when the phone has no voice of the wanted gender for this language. */
  function genderFallbackPitch(gender, voice){
    const have = voiceGender(voice);
    if (!gender || have === gender) return 0;
    if (gender === 'male') return have === 'female' ? -5 : -3;
    if (gender === 'female') return have === 'male' ? 5 : 3;
    return 0;
  }
  function findVoiceByName(name){
    if (!name) return null;
    const list = voiceCache.length ? voiceCache : refreshVoices();
    return list.find(v => v.name === name) || null;
  }
  /** Chosen voice by name if still installed, else the best voice for the language, else null (browser default). */
  function pickVoice(language, voiceName){
    const named = findVoiceByName(voiceName);
    if (named) return named;
    const list = voicesFor(language);
    return list[0] || null;
  }

  /* ---------------- Text chunking ---------------- */
  /**
   * Break text into short speakable chunks. Each chunk is
   * { text, paraEnd } — paraEnd marks the last chunk of a paragraph
   * so the longer paragraph pause can be used after it.
   */
  function splitIntoChunks(text, maxLen = 220){
    const out = [];
    const paragraphs = String(text || '').replace(/\r\n?/g, '\n').split(/\n\s*\n|\n(?=\s*[-•*]\s)/);
    paragraphs.forEach(p => {
      const para = p.replace(/\s+/g, ' ').trim();
      if (!para) return;
      // Sentence ends: . ! ? and the Devanagari danda । ॥ (no look-behind, so older iPhones work too)
      // v2.2.1: . ! ? end a sentence only before a space, so "3.5" stays whole.
      const found = para.match(/[\s\S]+?(?:[।॥]+["'”’)\]]*|[.!?]+["'”’)\]]*(?=\s|$)|$)/g) || [para];
      const sentences = [];
      found.forEach(part => {
        const prev = sentences.length ? sentences[sentences.length - 1] : '';
        // "Dr. Sharma", "Rs. 500", "K. K. Gupta" are not sentence ends.
        if (/(^|[\s(])(Mr|Mrs|Ms|Dr|Prof|Shri|Smt|St|Rs|Sr|Jr|vs|viz|e\.g|i\.e|डॉ|[A-Z])\.$/.test(prev.trim())) sentences[sentences.length - 1] = prev + part;
        else sentences.push(part);
      });
      const pieces = [];
      sentences.forEach(s => {
        s = s.trim();
        if (!s) return;
        if (s.length <= maxLen){ pieces.push(s); return; }
        // Long sentence: break at commas / semicolons, then at spaces.
        let buf = '';
        s.split(/\s+/).forEach(word => {
          if ((buf + ' ' + word).trim().length > maxLen && buf){ pieces.push(buf.trim()); buf = word; return; }
          buf = (buf + ' ' + word).trim();
          // Prefer a natural break after a comma once the piece is reasonably long.
          if (/[,;:]$/.test(word) && buf.length > maxLen * 0.55){ pieces.push(buf); buf = ''; }
        });
        if (buf) pieces.push(buf.trim());
      });
      pieces.forEach((t, i) => out.push({ text: t, paraEnd: i === pieces.length - 1 }));
    });
    return out;
  }

  /* ---------------- Playback session ---------------- */
  let session = null;   // only one thing speaks at a time
  const stateListeners = [];
  function onStateChange(fn){ stateListeners.push(fn); }
  const errorListeners = [];
  function onError(fn){ errorListeners.push(fn); }
  function notifyError(msg){ errorListeners.forEach(fn => { try { fn(msg); } catch(e){} }); }
  function emit(){
    const info = status();
    stateListeners.forEach(fn => { try { fn(info); } catch(e){} });
  }
  function status(){
    if (!session) return { state:'idle' };
    return { state: session.paused ? 'paused' : 'speaking', index: session.index, total: session.chunks.length,
      label: session.label || '', current: session.chunks[session.index] ? session.chunks[session.index].text : '' };
  }

  /**
   * Speak text (or several parts, each with its own voice).
   * opts: { text | parts:[{text, language, voiceName, rate, pitch}], language, voiceName,
   *         rate (0.5-2), pitch (-10..10), volume (0..1),
   *         sentencePauseMs, paragraphPauseMs, label, onProgress(i,total,chunk), onEnd(), onStop() }
   * Returns true if speech started, false if this browser cannot speak.
   */
  function speak(opts = {}){
    if (!supported) return false;
    stop(true);
    const base = {
      language: opts.language || 'English', voiceName: opts.voiceName || '', gender: opts.gender || '',
      rate: opts.rate == null ? 1 : Number(opts.rate), pitch: opts.pitch == null ? 0 : Number(opts.pitch),
      volume: opts.volume == null ? 1 : Number(opts.volume)
    };
    const parts = Array.isArray(opts.parts) && opts.parts.length ? opts.parts : [{ text: opts.text || '' }];
    const chunks = [];
    parts.forEach(part => {
      const cfg = Object.assign({}, base, stripEmpty(part));
      splitIntoChunks(part.text).forEach(c => chunks.push(Object.assign({}, cfg, c)));
    });
    if (!chunks.length) return false;
    session = {
      chunks, index: 0, paused: false, stopped: false, label: opts.label || '',
      sentencePauseMs: Math.max(0, Number(opts.sentencePauseMs) || 0),
      paragraphPauseMs: Math.max(0, Number(opts.paragraphPauseMs) || 0),
      onProgress: opts.onProgress, onEnd: opts.onEnd, onStop: opts.onStop,
      utter: null, timer: null, watchdog: null, token: 0
    };
    try { synth.cancel(); } catch(e){}
    // A short delay after cancel() avoids the Safari/Chrome race that drops the next utterance.
    const s = session;
    s.timer = setTimeout(() => speakCurrent(s), 80);
    emit();
    return true;
  }

  function stripEmpty(o){
    const r = {};
    Object.keys(o || {}).forEach(k => { if (k !== 'text' && o[k] !== undefined && o[k] !== null && o[k] !== '') r[k] = o[k]; });
    return r;
  }

  function speakCurrent(s){
    if (s !== session || s.stopped || s.paused) return;
    if (s.index >= s.chunks.length){ finish(s); return; }
    const c = s.chunks[s.index];
    const u = new SpeechSynthesisUtterance(c.text);
    u.lang = langCode(c.language);
    const r = resolveVoice(c.language, c.voiceName, c.gender);
    const v = r.voice;
    if (v){ u.voice = v; u.lang = v.lang; }
    // If no male/female voice of the wanted kind is installed, shift the pitch instead (only for "Automatic").
    const extraPitch = (!r.explicit && c.gender && !r.genderMatched) ? genderFallbackPitch(c.gender, v) : 0;
    u.rate = clamp(c.rate, 0.5, 2);
    u.pitch = clamp(1 + ((Number(c.pitch) || 0) + extraPitch) / 10, 0, 2);
    u.volume = clamp(c.volume, 0, 1);
    const token = ++s.token;
    const advance = () => {
      if (s !== session || s.stopped || s.paused || token !== s.token) return;
      clearTimeout(s.watchdog);
      s.index++;
      emit();
      if (s.index >= s.chunks.length){ finish(s); return; }
      const gap = c.paraEnd ? Math.max(s.paragraphPauseMs, s.sentencePauseMs) : s.sentencePauseMs;
      s.timer = setTimeout(() => speakCurrent(s), gap);
    };
    u.onend = advance;
    u.onerror = (e) => {
      // 'interrupted'/'canceled' happen on our own pause/stop — ignore those.
      if (e && (e.error === 'interrupted' || e.error === 'canceled')) return;
      if (e && e.error === 'not-allowed'){
        // The browser blocked speech (usually: it must start from a tap). Stop and tell the user.
        notifyError('Your browser blocked speech. Tap Listen again.');
        stop(); return;
      }
      s.failures = (s.failures || 0) + 1;
      if (s.failures >= 3 && s.failures > s.index){ notifyError('This device could not speak the text — check Settings → App → Check available voices.'); stop(); return; }
      advance();
    };
    s.utter = u; // keep a live reference so Safari cannot garbage-collect it mid-sentence
    if (typeof s.onProgress === 'function') { try { s.onProgress(s.index, s.chunks.length, c); } catch(e){} }
    try { synth.resume(); } catch(e){}
    synth.speak(u);
    armWatchdog(s, token, c);
    emit();
  }

  /* Some browsers occasionally never fire onend. If nothing is speaking long after the
     chunk should have finished, move on instead of hanging forever. */
  function armWatchdog(s, token, c){
    clearTimeout(s.watchdog);
    const ms = Math.max(12000, (c.text.length * 180) / clamp(c.rate, 0.5, 2));
    s.watchdog = setTimeout(function check(){
      if (s !== session || s.stopped || s.paused || token !== s.token) return;
      if (synth.speaking){ s.watchdog = setTimeout(check, 4000); return; }
      if (s.utter && s.utter.onend) s.utter.onend();
    }, ms);
  }

  function finish(s){
    if (s !== session) return;
    session = null;
    clearTimeout(s.timer); clearTimeout(s.watchdog);
    emit();
    if (typeof s.onEnd === 'function') { try { s.onEnd(); } catch(e){} }
  }

  function pause(){
    const s = session;
    if (!s || s.paused) return;
    s.paused = true; s.token++;
    clearTimeout(s.timer); clearTimeout(s.watchdog);
    try { synth.cancel(); } catch(e){}
    emit();
  }
  function resume(){
    const s = session;
    if (!s || !s.paused) return;
    s.paused = false;
    s.timer = setTimeout(() => speakCurrent(s), 60); // restarts the current sentence
    emit();
  }
  function stop(silent){
    const s = session;
    if (!s) { if (synth && !silent) { try { synth.cancel(); } catch(e){} } return; }
    s.stopped = true; s.token++;
    session = null;
    clearTimeout(s.timer); clearTimeout(s.watchdog);
    try { synth.cancel(); } catch(e){}
    emit();
    if (typeof s.onStop === 'function') { try { s.onStop(); } catch(e){} }
  }
  function skip(delta){
    const s = session;
    if (!s) return;
    s.token++;
    clearTimeout(s.timer); clearTimeout(s.watchdog);
    try { synth.cancel(); } catch(e){}
    s.index = Math.max(0, Math.min(s.chunks.length - 1, s.index + delta));
    s.paused = false;
    s.timer = setTimeout(() => speakCurrent(s), 80);
    emit();
  }
  function isActive(){ return !!session; }

  function clamp(n, lo, hi){ n = Number(n); if (!isFinite(n)) n = lo; return Math.max(lo, Math.min(hi, n)); }

  /** Simple, honest emotion shaping for the browser voice: small rate/pitch nudges, not AI acting. */
  const EMOTION_SHAPE = {
    Neutral:{ rate:1, pitch:0 }, Happy:{ rate:1.05, pitch:2 }, Sad:{ rate:0.9, pitch:-2 }, Excited:{ rate:1.12, pitch:3 },
    Calm:{ rate:0.9, pitch:-1 }, Serious:{ rate:0.95, pitch:-2 }, Empathetic:{ rate:0.95, pitch:0 },
    Warm:{ rate:0.97, pitch:1 }, Menacing:{ rate:0.88, pitch:-4 }, Playful:{ rate:1.08, pitch:3 }, Solemn:{ rate:0.88, pitch:-3 }
  };
  function emotionShape(name){ return EMOTION_SHAPE[name] || EMOTION_SHAPE.Neutral; }

  /** Rough spoken length in seconds for a text at a given rate (≈150 words per minute at 1x). */
  function estimateSeconds(text, rate = 1){
    const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
    return Math.round((words / 2.5) / clamp(rate, 0.5, 2));
  }

  return {
    supported, LANG_LOCALES, langCode, getVoices, voicesFor, hasVoiceFor, pickVoice, findVoiceByName,
    voiceGender, styleFor, resolveVoice, genderFallbackPitch, STYLES,
    onVoicesChanged, splitIntoChunks, speak, pause, resume, stop, skip, isActive, status, onStateChange, onError,
    emotionShape, estimateSeconds
  };
})();
