/* =========================================================
   VoiceStudio AI — app.js  (v2.2.1)
   Boots the app and wires every module's interactive behaviour.
   Each module section below is self-contained: it reads its own
   view's form fields, calls the matching service, and renders
   the result — following the same error/loading/success pattern
   throughout.

   v2.0.0 changes are described in CHANGELOG.md. In short:
   every "Listen" uses the shared VSSpeech engine (24 languages,
   chunked, real pause/resume); DEMO MODE results are spoken by
   the device voice instead of beeps; the Audio Editor gained
   selection-based Cut / Keep / Split / Merge, Normalize, basic
   noise reduction, background-music mixing and Redo; Music
   Studio composes real backing tracks offline; Audiobook reads
   Word and ePub files and remembers where you stopped; settings
   that did nothing now work; backup & restore was added.
   ========================================================= */

document.addEventListener('DOMContentLoaded', () => {

  const $ = (id) => document.getElementById(id);
  const esc = (s) => VSUi.escapeHtml(s);

  /* ================= Landing → App ================= */
  function enterApp(){
    $('landing').style.display = 'none';
    $('app-shell').style.display = 'grid';
    document.body.classList.remove('on-landing');
    VSStorage.writeJSON(VSStorage.keys.entered, true);
    VSUi.navigateTo('dashboard');
  }
  function showLanding(){
    VSSpeech.stop();
    $('app-shell').style.display = 'none';
    $('landing').style.display = '';
    document.body.classList.add('on-landing');
    window.scrollTo(0, 0);
  }
  $('landing-start').addEventListener('click', enterApp);
  $('landing-demo').addEventListener('click', enterApp);

  /* ================= Boot ================= */
  VSProjects.seedIfEmpty();
  const settings = VSSettings.get();
  VSUi.applyTheme(settings.theme || 'dark');
  const defaultLang = VS_LANGUAGES.includes(settings.defaultLanguage) ? settings.defaultLanguage : 'English';
  vsPopulateLanguageSelect($('set-default-lang'), defaultLang);
  vsPopulateVoiceSelect($('set-default-voice'), null, settings.defaultVoice);
  populateAllLanguageSelects();
  populateAllVoiceSelects();
  populateGenreMoodSelects();
  applyDefaultSpeed();
  updateDemoPill();
  // Returning visitors go straight to their workspace (v1 showed the welcome page every time).
  if (VSStorage.readJSON(VSStorage.keys.entered, false)) enterApp();

  /* ================= Sidebar / Topbar / Nav ================= */
  document.querySelectorAll('[data-view]').forEach(el => {
    el.addEventListener('click', () => VSUi.navigateTo(el.dataset.view));
  });
  $('menu-toggle').addEventListener('click', VSUi.openSidebar);
  $('sidebar-scrim').addEventListener('click', VSUi.closeSidebar);
  $('theme-toggle').addEventListener('click', VSUi.toggleTheme);
  $('topbar-theme').addEventListener('click', VSUi.toggleTheme);
  $('bn-more-btn').addEventListener('click', VSUi.openSidebar);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if ($('new-project-modal').classList.contains('open')) VSUi.closeModal('new-project-modal');
    VSUi.closeSidebar();
  });

  function updateDemoPill(){
    const pill = $('mode-pill');
    if (!pill) return;
    pill.style.display = VSSettings.isDemoMode() ? 'flex' : 'none';
  }

  function populateAllLanguageSelects(){
    const lang = VSSettings.get().defaultLanguage || 'English';
    ['tts-lang','clone-lang','dub-target-lang','pod-lang','ab-lang','mus-lang','lyr-lang','char-lang'].forEach(id => {
      vsPopulateLanguageSelect($(id), VS_LANGUAGES.includes(lang) ? lang : 'English');
    });
  }
  function populateAllVoiceSelects(){
    const def = VSSettings.get().defaultVoice;
    ['tts-voice','dub-voice','ab-narrator'].forEach(id => {
      vsPopulateVoiceSelect($(id), VSVoicesForSelect(), def);
    });
    document.querySelectorAll('.pod-speaker-voice').forEach(sel => {
      const keep = sel.value;
      sel.innerHTML = VSVoicesForSelect().map(v=>`<option value="${esc(v.id)}">${esc(v.name)}</option>`).join('');
      if (keep) sel.value = keep;
    });
  }
  function VSVoicesForSelect(){
    return VS_VOICE_CATALOGUE.concat(VSProjects.allVoices().map(v => ({ id:v.id, name:v.name, category:v.category||'Custom' })));
  }
  document.addEventListener('vs:voices-changed', populateAllVoiceSelects);

  function populateGenreMoodSelects(){
    const setOpts = (id, arr) => { const el = $(id); if (el) el.innerHTML = arr.map(x=>`<option>${esc(x)}</option>`).join(''); };
    setOpts('mus-genre', VS_GENRES); setOpts('lyr-genre', VS_GENRES);
    setOpts('mus-mood', VS_MOODS); setOpts('lyr-mood', VS_MOODS);
  }

  /** Settings → Default speed now really applies (v1 saved it but never used it). */
  function applyDefaultSpeed(){
    const d = VSSettings.defaultSpeedNumber();
    ['tts-speed','ab-speed'].forEach(id => { const el = $(id); if (el){ el.value = String(d); el.dispatchEvent(new Event('input')); } });
    ['tts-player-speed','edit-speed'].forEach(id => {
      const el = $(id); if (!el) return;
      const opt = Array.from(el.options).find(o => Number(o.value) === d);
      if (opt){ el.value = opt.value; el.dispatchEvent(new Event('change')); }
    });
  }

  /** Fill a "Device voice" dropdown with the voices installed for a language. */
  function fillDeviceVoiceSelect(sel, language, hintEl){
    if (!sel) return;
    const all = VSSpeech.supported ? (window.speechSynthesis.getVoices() || []) : [];
    const voices = VSSpeech.voicesFor(language);
    const saved = VSSettings.deviceVoiceFor(language);
    const keep = sel.value;
    sel.innerHTML = '<option value="">Automatic</option>' + voices.map(v =>
      `<option value="${esc(v.name)}">${esc(v.name)} (${esc(v.lang)})${v.localService === false ? ' · needs internet' : ''}</option>`).join('');
    const want = voices.some(v => v.name === keep) ? keep : saved;
    if (want && voices.some(v => v.name === want)) sel.value = want;
    if (hintEl){
      if (!VSSpeech.supported){ hintEl.textContent = 'This browser cannot read text aloud. Try Chrome or Safari.'; hintEl.className = 'field-hint err-text'; }
      else if (!all.length){ hintEl.textContent = 'Loading this device\u2019s voices…'; hintEl.className = 'field-hint'; }
      else if (!voices.length){ hintEl.textContent = `No ${language} voice is installed on this device, so Listen will use the default voice and may mispronounce ${language}. Help → Text to Speech explains how to add one.`; hintEl.className = 'field-hint err-text'; }
      else { hintEl.textContent = `${voices.length} ${language} voice${voices.length > 1 ? 's' : ''} on this device.`; hintEl.className = 'field-hint'; }
    }
  }
  /** One line saying which installed voice Listen will really use for a built-in voice (v2.1.0). */
  function describeVoiceUse(language, deviceName, voiceId){
    const st = vsVoiceStyle(voiceId);
    const r = VSSpeech.resolveVoice(language, deviceName, st.gender);
    if (!VSSpeech.supported) return '';
    if (!r.voice) return `${st.name || 'This voice'}: no ${language} voice is installed, so the browser's default voice is used.`;
    const g = VSSpeech.voiceGender(r.voice);
    const gTxt = g ? ` (${g})` : '';
    if (r.explicit) return `Listen uses ${r.voice.name}${gTxt}, the device voice you picked, in ${st.name || 'this'} style.`;
    if (st.gender && !r.genderMatched) return `This phone has no ${st.gender} ${language} voice, so ${st.name} uses ${r.voice.name}${gTxt} with a ${st.gender === 'male' ? 'lower' : 'higher'} pitch.`;
    return `${st.name} uses ${r.voice.name}${gTxt} on this device${st.category && st.category !== 'Male' && st.category !== 'Female' ? ', in ' + st.category.toLowerCase() + ' style' : ''}.`;
  }

  function rememberDeviceVoice(sel, language){
    sel.addEventListener('change', () => VSSettings.setDeviceVoice(language(), sel.value));
  }

  /* ================= Shared speech bar ================= */
  (function initSpeechBar(){
    const bar = $('speech-bar'), label = $('speech-bar-label'), prog = $('speech-bar-progress'), toggle = $('speech-bar-toggle');
    VSSpeech.onStateChange((st) => {
      if (st.state === 'idle'){ bar.hidden = true; return; }
      bar.hidden = false;
      label.textContent = st.label || 'Reading aloud';
      prog.textContent = `Sentence ${Math.min(st.index + 1, st.total)} of ${st.total}` + (st.state === 'paused' ? ' · paused' : '') + (st.current ? ' — ' + st.current : '');
      toggle.textContent = st.state === 'paused' ? '▶ Resume' : '⏸ Pause';
    });
    toggle.addEventListener('click', () => { const st = VSSpeech.status(); if (st.state === 'paused') VSSpeech.resume(); else VSSpeech.pause(); });
    $('speech-bar-stop').addEventListener('click', () => VSSpeech.stop());
    VSSpeech.onError((msg) => VSUi.toast(msg, 'error', 5000));
    $('speech-bar-prev').addEventListener('click', () => VSSpeech.skip(-1));
    $('speech-bar-next').addEventListener('click', () => VSSpeech.skip(1));
  })();

  /* ================= New Project modal ================= */
  $('proj-new-btn').addEventListener('click', () => VSUi.openModal('new-project-modal'));
  $('modal-close').addEventListener('click', () => VSUi.closeModal('new-project-modal'));
  $('new-project-modal').addEventListener('click', (e) => { if (e.target.id === 'new-project-modal') VSUi.closeModal('new-project-modal'); });
  $('np-create').addEventListener('click', () => {
    const name = $('np-name').value.trim() || 'Untitled project';
    const type = $('np-type').value;
    VSProjects.create({ name, type, status:'Draft' });
    VSUi.closeModal('new-project-modal');
    $('np-name').value = '';
    VSUi.renderProjectsView(); VSUi.renderDashboard();
    VSUi.toast('Project created','success');
  });

  /* ================= Projects view filters ================= */
  ['proj-search','proj-filter','proj-sort'].forEach(id => {
    const el = $(id);
    el.addEventListener('input', VSUi.renderProjectsView);
    el.addEventListener('change', VSUi.renderProjectsView);
  });

  /* =========================================================
     TEXT TO SPEECH
     ========================================================= */
  (function initTts(){
    const textEl = $('tts-text');
    const charCount = $('tts-charcount');
    const langSel = $('tts-lang'), devSel = $('tts-device-voice'), hint = $('tts-voice-hint');
    const speed = $('tts-speed'), speedVal = $('tts-speed-val');
    const pitch = $('tts-pitch'), pitchVal = $('tts-pitch-val');
    const volume = $('tts-volume'), volumeVal = $('tts-volume-val');
    const status = $('tts-status');
    const player = VSAudio.bindPlayer($('tts-player'));
    let lastResult = null;

    VSUi.wireChipGroup($('tts-category'));
    // v2.1.0: the voice list and the category chips are one choice, and both change the Listen voice.
    const voiceSel = $('tts-voice');
    const useHint = $('tts-voice-use');
    function syncChipFromVoice(){
      const st = vsVoiceStyle(voiceSel.value);
      if (!st.category) return;
      $('tts-category').querySelectorAll('.chip').forEach(c => { const on = c.dataset.cat === st.category; c.classList.toggle('active', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    }
    $('tts-category').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip'); if (!chip) return;
      const v = VS_VOICE_CATALOGUE.find(x => x.category === chip.dataset.cat);
      if (v){ voiceSel.value = v.id; showUse(); }
    });
    voiceSel.addEventListener('change', () => { syncChipFromVoice(); showUse(); });
    function showUse(){ if (useHint) useHint.textContent = describeVoiceUse(langSel.value, devSel.value, voiceSel.value); }

    function updateCount(){
      const n = textEl.value.length;
      charCount.textContent = n + ' characters · about ' + VSAudio.fmtTime(VSSpeech.estimateSeconds(textEl.value, Number(speed.value))) + ' to read aloud';
    }
    textEl.addEventListener('input', updateCount);
    speed.addEventListener('input', () => { speedVal.textContent = Number(speed.value).toFixed(2) + 'x'; updateCount(); });
    pitch.addEventListener('input', () => pitchVal.textContent = pitch.value);
    volume.addEventListener('input', () => volumeVal.textContent = volume.value + '%');
    updateCount(); speedVal.textContent = Number(speed.value).toFixed(2) + 'x';

    const refreshVoices = () => { fillDeviceVoiceSelect(devSel, langSel.value, hint); showUse(); };
    langSel.addEventListener('change', refreshVoices);
    devSel.addEventListener('change', showUse);
    rememberDeviceVoice(devSel, () => langSel.value);
    VSSpeech.onVoicesChanged(refreshVoices);
    VSSpeech.getVoices().then(refreshVoices);
    syncChipFromVoice();

    function currentSpec(){
      const emo = VSSpeech.emotionShape($('tts-emotion').value);
      const st = vsVoiceStyle(voiceSel.value);
      const pauseMs = Math.max(0, Number($('tts-pause').value) || 0);
      return {
        text: textEl.value, language: langSel.value, voiceName: devSel.value, gender: st.gender,
        rate: Math.max(0.5, Math.min(2, Number(speed.value) * emo.rate * st.rate)), pitch: Math.max(-10, Math.min(10, Number(pitch.value) + emo.pitch + st.pitch)),
        volume: Number(volume.value) / 100, sentencePauseMs: pauseMs, paragraphPauseMs: pauseMs * 2
      };
    }

    $('tts-preview').addEventListener('click', () => {
      if (!textEl.value.trim()){ showError(status, 'Enter some text first.'); return; }
      const ok = VSSpeech.speak(Object.assign(currentSpec(), { label: 'Text to Speech' }));
      status.className = 'field-hint';
      status.textContent = ok ? 'Reading aloud with your device\u2019s voice — use the bar at the bottom to pause or stop.' : 'This browser cannot read text aloud. Try Chrome or Safari.';
    });
    $('tts-stop').addEventListener('click', () => VSSpeech.stop());

    $('tts-generate').addEventListener('click', async () => {
      if (!textEl.value.trim()){ showError(status, 'Enter some text first.'); return; }
      setBusy(true, 'Generating speech…');
      const spec = currentSpec();
      const res = await VSTtsService.generateSpeech({
        text: textEl.value, language: langSel.value,
        voiceId: $('tts-voice').value, category: VSUi.activeChip($('tts-category')),
        speed: Number(speed.value), pitch: Number(pitch.value), volume: Number(volume.value),
        emotion: $('tts-emotion').value, pauseMs: Number($('tts-pause').value)
      });
      setBusy(false);
      if (!res.ok){ showError(status, res.error || 'Unable to generate audio. Please try again.'); return; }
      if (res.data.spoken){
        lastResult = { spoken: true, spec, durationSec: res.data.durationSec };
        player.loadSpeech(Object.assign({ label: 'Text to Speech' }, spec));
        status.innerHTML = '<span class="badge badge-demo">DEMO MODE</span> Ready — press Play to hear it with your device voice. Save it to My Projects to keep it. A downloadable audio file needs an AI voice provider (Settings → API).';
      } else {
        lastResult = res.data;
        player.load(res.data.audioUrl);
        status.textContent = 'Speech generated successfully.';
      }
      status.className = 'field-hint';
    });

    $('tts-download').addEventListener('click', () => {
      if (!lastResult){ VSUi.toast('Generate speech first.','error'); return; }
      if (lastResult.spoken){
        VSUi.downloadBlob(new Blob([lastResult.spec.text], { type:'text/plain;charset=utf-8' }), 'voicestudio-script.txt');
        VSUi.toast('Downloaded the text (.txt). An audio file needs an AI voice provider — device voices can only play live.', 'info', 6000);
        return;
      }
      const ext = lastResult.blob ? VSAudio.extForMime(lastResult.blob.type) : 'mp3';
      downloadBlobUrl(lastResult.audioUrl, 'voicestudio-speech.' + ext);
    });

    $('tts-player-speed').addEventListener('change', (e) => player.setSpeed(Number(e.target.value)));

    $('tts-add-project').addEventListener('click', () => {
      if (!textEl.value.trim() && !lastResult){ VSUi.toast('Enter some text first.','error'); return; }
      const name = (textEl.value.trim().slice(0, 40) || 'Speech');
      if (lastResult && !lastResult.spoken){
        VSProjects.create({ name, type:'Speech', durationSec: lastResult.durationSec||2, audioBlob: lastResult.blob, remoteAudioUrl: lastResult.blob ? null : lastResult.audioUrl });
      } else {
        const spec = currentSpec();
        VSProjects.create({ name, type:'Speech', durationSec: VSSpeech.estimateSeconds(spec.text, spec.rate), speech: spec });
      }
      VSUi.renderDashboard();
      VSUi.toast('Saved to My Projects','success');
    });

    function setBusy(isBusy, label){
      if (isBusy) status.textContent = label;
      status.className = 'field-hint';
      $('tts-generate').disabled = isBusy;
    }
  })();

  /* =========================================================
     VOICE CLONING
     ========================================================= */
  (function initCloning(){
    let sampleBlob = null, sampleUrl = null, recDuration = 0;
    let vsRecorder = null, stopWaveform = null;

    VSUi.wireTabs('#view-cloning .tab-btn', 'tab', (tab) => {
      $('clone-tab-upload').style.display = tab === 'upload' ? 'block' : 'none';
      $('clone-tab-record').style.display = tab === 'record' ? 'block' : 'none';
    });

    VSAudio.renderStaticWaveform($('clone-waveform'), { seed:'clone-idle', bars:48 });

    $('clone-file').addEventListener('change', (e) => {
      const f = e.target.files[0];
      if (!f) return;
      if (sampleUrl) URL.revokeObjectURL(sampleUrl);
      sampleBlob = f; sampleUrl = URL.createObjectURL(f);
      recDuration = 0;
      $('clone-download-btn').disabled = false;
      $('clone-play-btn').disabled = false;
      checkCloneReady();
      VSUi.toast('Voice sample loaded: ' + f.name, 'success');
    });

    const recBtn = $('clone-record-btn');
    const pauseBtn = $('clone-pause-btn');
    const stopBtn = $('clone-stop-btn');
    const playBtn = $('clone-play-btn');
    const downloadSampleBtn = $('clone-download-btn');
    const rerecordBtn = $('clone-rerecord-btn');
    const indicator = $('clone-rec-indicator');
    const timeEl = $('clone-rec-time');
    const qualityEl = $('clone-quality');
    let previewAudio = null;

    recBtn.addEventListener('click', async () => {
      vsRecorder = createVSRecorder({
        onTick: (t) => { timeEl.textContent = VSAudio.fmtTime(t); },
        onStop: ({ blob, url, duration }) => {
          sampleBlob = blob; sampleUrl = url; recDuration = duration;
          qualityEl.textContent = 'Audio quality: ' + VSAudio.estimateQuality(duration, blob.size) + (duration < 20 ? ' · 30 seconds or more is recommended' : '');
          indicator.style.visibility = 'hidden';
          playBtn.disabled = false; downloadSampleBtn.disabled = false; rerecordBtn.disabled = false;
          recBtn.disabled = false; recBtn.textContent = 'Record';
          pauseBtn.disabled = true; stopBtn.disabled = true; pauseBtn.textContent = 'Pause';
          if (stopWaveform) stopWaveform();
          checkCloneReady();
        },
        onError: (msg) => VSUi.toast(msg, 'error')
      });
      const stream = await vsRecorder.start();
      if (!stream) return;
      indicator.style.visibility = 'visible';
      recBtn.disabled = true; pauseBtn.disabled = false; stopBtn.disabled = false;
      stopWaveform = VSAudio.attachLiveWaveform($('clone-waveform'), stream);
    });
    pauseBtn.addEventListener('click', () => {
      if (!vsRecorder) return;
      if (vsRecorder.getState() === 'recording'){ vsRecorder.pause(); pauseBtn.textContent = 'Resume'; }
      else { vsRecorder.resume(); pauseBtn.textContent = 'Pause'; }
    });
    stopBtn.addEventListener('click', () => vsRecorder && vsRecorder.stop());
    playBtn.addEventListener('click', () => {
      if (!sampleUrl) return;
      if (previewAudio && !previewAudio.paused){ previewAudio.pause(); previewAudio = null; return; }
      previewAudio = new Audio(sampleUrl);
      previewAudio.play().catch(()=>{});
    });
    // Your own recorded/uploaded sample, as a real file. iPhone recordings are .m4a (v1 wrongly named them .webm).
    downloadSampleBtn.addEventListener('click', () => {
      if (!sampleUrl){ VSUi.toast('Record or upload a sample first.','error'); return; }
      const ext = sampleBlob && sampleBlob.name && /\.[a-z0-9]+$/i.test(sampleBlob.name) ? sampleBlob.name.split('.').pop() : VSAudio.extForMime(sampleBlob && sampleBlob.type);
      downloadBlobUrl(sampleUrl, 'voice-sample.' + ext);
    });
    rerecordBtn.addEventListener('click', () => {
      sampleBlob = null; sampleUrl = null; recDuration = 0;
      playBtn.disabled = true; downloadSampleBtn.disabled = true; rerecordBtn.disabled = true;
      timeEl.textContent = '0:00'; qualityEl.textContent = 'Audio quality: —';
      VSAudio.renderStaticWaveform($('clone-waveform'), { seed:'clone-idle', bars:48 });
      checkCloneReady();
    });

    const consent = $('clone-consent');
    const createBtn = $('clone-create-btn');
    consent.addEventListener('change', checkCloneReady);
    function checkCloneReady(){
      createBtn.disabled = !(consent.checked && sampleBlob);
    }

    renderCloneVoiceList();
    document.addEventListener('vs:voices-changed', renderCloneVoiceList);
    function renderCloneVoiceList(){
      const root = $('clone-voice-list');
      const voices = VSProjects.allVoices().filter(v => v.category === 'Cloned');
      root.innerHTML = voices.length ? voices.map(VSUi.voiceCardHtml).join('')
        : `<div class="empty-state">No cloned voices yet.</div>`;
      VSUi.wireVoiceCardActions(root);
    }

    createBtn.addEventListener('click', async () => {
      const status = $('clone-status');
      createBtn.disabled = true;
      status.textContent = 'Creating voice…'; status.className = 'field-hint';
      const res = await VSVoiceService.cloneVoice({
        name: $('clone-name').value.trim() || 'Untitled Voice',
        description: $('clone-desc').value.trim(),
        language: $('clone-lang').value,
        sampleBlob, consentGiven: consent.checked
      });
      if (!res.ok){ showError(status, res.error || 'Unable to create voice. Please try again.'); createBtn.disabled = false; return; }
      const d = res.data;
      VSProjects.addVoice({
        name:d.name, description:d.description, language:d.language, category:'Cloned',
        remoteAudioUrl: d.previewUrl || null,
        audioBlob: d.previewUrl ? null : sampleBlob   // DEMO MODE: the profile keeps your own consented sample as its Preview
      });
      document.dispatchEvent(new CustomEvent('vs:voices-changed'));
      status.innerHTML = res.demo
        ? 'Voice profile saved in <span class="badge badge-demo">DEMO MODE</span> — its Preview plays your own sample. A real cloned voice needs a voice-cloning provider (Settings → API).'
        : 'Voice created successfully.';
      status.className = 'field-hint';
      VSUi.renderVoiceStudioVoices();
      $('clone-name').value=''; $('clone-desc').value='';
      checkCloneReady();
    });
  })();

  /* =========================================================
     AI DUBBING
     ========================================================= */
  (function initDubbing(){
    let uploadedFile = null, originalUrl = null, originalAudio = null;
    const originalInfo = $('dub-original-text');
    const originalInput = $('dub-original-input');
    const translatedText = $('dub-translated-text');
    const status = $('dub-status');
    const player = VSAudio.bindPlayer($('view-dubbing').querySelector('.player'));
    let lastAutoTranslation = '';

    // Real source-language list (v1 only offered "Auto-detect").
    const srcSel = $('dub-source-lang');
    srcSel.innerHTML = '<option>Auto-detect</option>' + VS_LANGUAGES.map(l => `<option>${esc(l)}</option>`).join('');

    $('dub-file').addEventListener('change', (e) => {
      const f = e.target.files[0];
      if (!f) return;
      uploadedFile = f;
      if (originalUrl) URL.revokeObjectURL(originalUrl);
      originalUrl = URL.createObjectURL(f);
      originalInfo.textContent = `Loaded: ${f.name} (${(f.size/1024/1024).toFixed(2)} MB)`;
      $('dub-play-original').disabled = false;
    });
    $('dub-play-original').addEventListener('click', () => {
      if (!originalUrl) return;
      if (originalAudio && !originalAudio.paused){ originalAudio.pause(); originalAudio = null; $('dub-play-original').textContent = '▶ Play original'; return; }
      originalAudio = new Audio(originalUrl);
      originalAudio.addEventListener('ended', () => { $('dub-play-original').textContent = '▶ Play original'; });
      originalAudio.play().then(() => { $('dub-play-original').textContent = '⏹ Stop original'; })
        .catch(() => VSUi.toast('This file\u2019s sound could not be played in the browser.', 'error'));
    });

    function speechSpec(){
      const st = vsVoiceStyle($('dub-voice').value);
      return { text: translatedText.value, language: $('dub-target-lang').value, voiceName: VSSettings.deviceVoiceFor($('dub-target-lang').value),
        gender: st.gender, rate: st.rate, pitch: st.pitch, label: 'Dubbing — ' + $('dub-target-lang').value };
    }
    $('dub-listen-btn').addEventListener('click', () => {
      if (!translatedText.value.trim()){ VSUi.toast('Type or paste the translated script first.', 'error'); return; }
      if (!VSSpeech.speak(speechSpec())) VSUi.toast('This browser cannot read text aloud.', 'error');
      else if (!VSSpeech.hasVoiceFor($('dub-target-lang').value)) VSUi.toast(`No ${$('dub-target-lang').value} voice is installed on this device — the default voice is used.`, 'info', 5000);
    });

    const steps = Array.from(document.querySelectorAll('#dub-steps .step-item'));
    function setStep(name, state){
      steps.forEach(s => {
        if (s.dataset.step !== name) return;
        s.classList.remove('active','done');
        if (state) s.classList.add(state);
      });
    }
    function markDone(name){ setStep(name, 'done'); }
    function say(msg, err){ status.textContent = msg; status.className = 'field-hint' + (err ? ' err-text' : ''); }

    $('dub-start-btn').addEventListener('click', async () => {
      if (!uploadedFile && !translatedText.value.trim() && !originalInput.value.trim()){ VSUi.toast('Upload an audio or video file first.','error'); return; }
      steps.forEach(s => s.classList.remove('active','done'));
      const btn = $('dub-start-btn'); btn.disabled = true;
      const targetLang = $('dub-target-lang').value;
      try {
        setStep('upload','active'); await VSApiClient.delay(250); markDone('upload');

        setStep('transcribe','active');
        if (!originalInput.value.trim()){
          const trRes = await VSDubbingService.transcribeAudio({ fileName: uploadedFile ? uploadedFile.name : '', language: srcSel.value });
          if (!trRes.ok){ showToastError(trRes.error); return; }
          if (trRes.data.text) originalInput.value = trRes.data.text;
          else if (trRes.data.note) say(trRes.data.note);
        }
        markDone('transcribe');

        setStep('translate','active');
        const userTranslation = translatedText.value.trim() && translatedText.value !== lastAutoTranslation;
        if (!userTranslation){
          if (!originalInput.value.trim()){
            say('DEMO MODE: type what is said in the file into the Original box, and your translation into the Translated box — then press Start Dubbing again.', true);
            setStep('translate', ''); return;
          }
          const trans = await VSDubbingService.translateText({ text: originalInput.value, targetLanguage: targetLang });
          if (!trans.ok){ showToastError(trans.error); return; }
          if (trans.data.translatedText){ translatedText.value = trans.data.translatedText; lastAutoTranslation = trans.data.translatedText; }
          else { say(trans.data.note || 'Type or paste the translated script, then press Start Dubbing again.', true); setStep('translate', ''); return; }
        }
        markDone('translate');

        setStep('voice','active');
        const dub = await VSDubbingService.dubAudio({ translatedText: translatedText.value, targetVoiceId: $('dub-voice').value, targetLanguage: targetLang });
        if (!dub.ok){ showToastError(dub.error); return; }
        markDone('voice');

        setStep('sync','active'); await VSApiClient.delay(250); markDone('sync');
        setStep('final','active'); await VSApiClient.delay(200); markDone('final');

        const name = `Dubbed (${targetLang}) — ${uploadedFile ? uploadedFile.name : 'script'}`;
        if (dub.data.spoken){
          const spec = speechSpec();
          player.loadSpeech(spec);
          VSProjects.create({ name, type:'Dubbing', durationSec: dub.data.durationSec || 3, speech: spec });
          say('Done in DEMO MODE: press Play to hear your translation in a device voice. It is saved in My Projects. Replacing the voice inside the video needs a dubbing provider.');
        } else {
          player.load(dub.data.audioUrl);
          VSProjects.create({ name, type:'Dubbing', durationSec: dub.data.durationSec||3, audioBlob: dub.data.blob, remoteAudioUrl: dub.data.blob ? null : dub.data.audioUrl });
          say('Dubbing complete.');
        }
        VSUi.renderDashboard();
        VSUi.toast('Dubbing saved to My Projects', 'success');
      } finally {
        btn.disabled = false;
      }
    });

    function showToastError(msg){ VSUi.toast(msg || 'Something went wrong. Please try again.', 'error'); }
  })();

  /* =========================================================
     PODCAST STUDIO
     ========================================================= */
  (function initPodcast(){
    VSUi.wireChipGroup($('pod-style'));
    const scriptOut = $('pod-script-output');
    const speakersSel = $('pod-speakers');
    const speakerRoot = $('pod-speaker-cards');
    const langSel = $('pod-lang');
    let lastEpisode = null;

    function renderSpeakerCards(){
      const n = Number(speakersSel.value);
      const voices = VSVoicesForSelect();
      const prev = Array.from(speakerRoot.querySelectorAll('.pod-speaker-device')).map(s => s.value);
      let html = '';
      for (let i=1;i<=n;i++){
        html += `<div class="card speaker-card">
          <div class="speaker-tag">HOST ${i}</div>
          <label for="pod-ai-${i}">Voice</label>
          <select class="pod-speaker-voice" id="pod-ai-${i}" data-idx="${i}">${voices.map(v=>`<option value="${esc(v.id)}">${esc(v.name)} — ${esc(v.category)}</option>`).join('')}</select>
          <label for="pod-dev-${i}">Device voice (Listen)</label>
          <select class="pod-speaker-device" id="pod-dev-${i}" data-idx="${i}"></select>
          <div class="field-hint pod-host-use" data-idx="${i}"></div>
        </div>`;
      }
      const prevAi = Array.from(speakerRoot.querySelectorAll('.pod-speaker-voice')).map(s => s.value);
      speakerRoot.innerHTML = html;
      const HOST_DEFAULTS = ['v-arjun', 'v-meera', 'v-news', 'v-pro'];  // male, female, male, female
      speakerRoot.querySelectorAll('.pod-speaker-voice').forEach((sel, i) => { sel.value = prevAi[i] || HOST_DEFAULTS[i] || 'v-arjun'; });
      fillHostDeviceVoices(prev);
    }
    function showHostUse(){
      const devs = speakerRoot.querySelectorAll('.pod-speaker-device');
      speakerRoot.querySelectorAll('.pod-speaker-voice').forEach((sel, i) => {
        const hint = speakerRoot.querySelector(`.pod-host-use[data-idx="${i+1}"]`);
        if (hint) hint.textContent = describeVoiceUse(langSel.value, devs[i] ? devs[i].value : '', sel.value);
      });
    }
    speakerRoot.addEventListener('change', showHostUse);
    function fillHostDeviceVoices(prev){
      const voices = VSSpeech.voicesFor(langSel.value);
      speakerRoot.querySelectorAll('.pod-speaker-device').forEach((sel, i) => {
        sel.innerHTML = '<option value="">Automatic (matches the host\u2019s voice)</option>' + voices.map(v => `<option value="${esc(v.name)}">${esc(v.name)}${VSSpeech.voiceGender(v) ? ' (' + VSSpeech.voiceGender(v) + ')' : ''}</option>`).join('');
        sel.value = prev && prev[i] && voices.some(v => v.name === prev[i]) ? prev[i] : '';
      });
      showHostUse();
    }
    speakersSel.addEventListener('change', renderSpeakerCards);
    langSel.addEventListener('change', () => fillHostDeviceVoices(null));
    VSSpeech.onVoicesChanged(() => fillHostDeviceVoices(Array.from(speakerRoot.querySelectorAll('.pod-speaker-device')).map(s => s.value)));
    renderSpeakerCards();

    /** Turn "HOST 1: …" lines into parts, each with its host's device voice. */
    function scriptToParts(script){
      const hostSel = Array.from(speakerRoot.querySelectorAll('.pod-speaker-device'));
      const hostAi = Array.from(speakerRoot.querySelectorAll('.pod-speaker-voice'));
      const order = [];
      const PITCH = [0, 3, -3, 5];
      const parts = [];
      let current = null;
      script.split('\n').forEach(raw => {
        const line = raw.trim();
        if (!line) return;
        const m = line.match(/^([A-Za-z\u0900-\u097F][\w\u0900-\u097F .'-]{0,24}):\s*(.*)$/);
        let speaker = current, text = line;
        if (m){ speaker = m[1].trim().toUpperCase(); text = m[2]; }
        if (!speaker) speaker = 'HOST 1';
        let idx;
        const hm = speaker.match(/^HOST\s*(\d+)$/);
        if (hm) idx = Number(hm[1]) - 1;
        else if (/^NARRATOR$/.test(speaker)) idx = 0;
        else { if (!order.includes(speaker)) order.push(speaker); idx = order.indexOf(speaker) % Math.max(1, hostSel.length); }
        const h = idx % Math.max(1, hostSel.length);
        const sel = hostSel[h];
        const voiceName = sel ? sel.value : '';
        const st = vsVoiceStyle(hostAi[h] ? hostAi[h].value : '');
        // Hosts that end up with the same device voice get different pitch so they stay easy to tell apart.
        const me = VSSpeech.resolveVoice(langSel.value, voiceName, st.gender).voice;
        const sameVoiceAsEarlier = hostSel.slice(0, h).some((other, j) => {
          const os = vsVoiceStyle(hostAi[j] ? hostAi[j].value : '');
          const ov = VSSpeech.resolveVoice(langSel.value, other.value, os.gender).voice;
          return ov && me && ov.name === me.name && os.gender === st.gender;
        });
        current = speaker;
        if (text) parts.push({ speaker, text, voiceName, gender: st.gender, rate: st.rate,
          pitch: st.pitch + (sameVoiceAsEarlier ? PITCH[h % PITCH.length] : 0), language: langSel.value });
      });
      return parts;
    }

    function collectOpts(){
      return {
        title: $('pod-title').value, topic: $('pod-topic').value,
        description: $('pod-desc').value, duration: $('pod-duration').value,
        language: langSel.value, speakers: speakersSel.value,
        audience: $('pod-audience').value, style: VSUi.activeChip($('pod-style')),
        tone: $('pod-tone').value
      };
    }

    async function runScript(kind, btn){
      btn.disabled = true;
      const res = kind === 'outline' ? await VSPodcastService.generateOutline(collectOpts()) : await VSPodcastService.generateScript(collectOpts());
      btn.disabled = false;
      if (!res.ok){ VSUi.toast(res.error,'error'); return; }
      scriptOut.value = kind === 'outline' ? res.data.outline : res.data.script;
      VSUi.toast(kind === 'outline' ? 'Outline generated' : 'Script generated','success');
    }
    $('pod-outline-btn').addEventListener('click', () => runScript('outline', $('pod-outline-btn')));
    $('pod-script-btn').addEventListener('click', () => runScript('script', $('pod-script-btn')));
    $('pod-regen-btn').addEventListener('click', () => {
      if (scriptOut.value.trim() && !confirm('Replace the current script with a newly generated one?')) return;
      runScript('script', $('pod-regen-btn'));
    });

    $('pod-audio-btn').addEventListener('click', async () => {
      if (!scriptOut.value.trim()){ VSUi.toast('Generate or write a script first.','error'); return; }
      const btn = $('pod-audio-btn'); btn.disabled = true;
      const res = await VSPodcastService.generatePodcastAudio(Object.assign(collectOpts(), { script: scriptOut.value }));
      btn.disabled = false;
      if (!res.ok){ VSUi.toast(res.error,'error'); return; }
      const name = $('pod-title').value || 'Untitled Podcast';
      if (res.data.spoken){
        const parts = scriptToParts(scriptOut.value);
        lastEpisode = { spoken: true, parts, name };
        VSProjects.create({ name, type:'Podcast', durationSec: res.data.durationSec || 60, speech: { parts, language: langSel.value, sentencePauseMs: 150, paragraphPauseMs: 450 } });
        VSUi.toast('Episode saved to My Projects — it plays with your device voices (DEMO MODE).', 'success', 4500);
      } else {
        lastEpisode = Object.assign({ name }, res.data);
        VSProjects.create({ name, type:'Podcast', durationSec: res.data.durationSec||60, audioBlob: res.data.blob, remoteAudioUrl: res.data.blob ? null : res.data.audioUrl });
        VSUi.toast('Episode audio generated.', 'success');
      }
      VSUi.renderDashboard();
    });
    $('pod-export-btn').addEventListener('click', () => {
      if (!lastEpisode){ VSUi.toast('Generate audio first.','error'); return; }
      if (lastEpisode.spoken){
        VSUi.downloadBlob(new Blob([scriptOut.value], { type:'text/plain;charset=utf-8' }), VSUi.safeFileName(lastEpisode.name) + '-script.txt');
        VSUi.toast('Downloaded the script (.txt). An MP3/WAV episode needs an AI voice provider.', 'info', 5500);
        return;
      }
      downloadBlobUrl(lastEpisode.audioUrl, VSUi.safeFileName(lastEpisode.name) + '.' + (lastEpisode.blob ? VSAudio.extForMime(lastEpisode.blob.type) : 'mp3'));
    });

    // Free listen: each host in their own device voice, in the chosen podcast language.
    $('pod-listen-btn').addEventListener('click', () => {
      const script = scriptOut.value.trim();
      if (!script){ VSUi.toast('Generate or write a script first.','error'); return; }
      const parts = scriptToParts(script);
      if (!VSSpeech.speak({ parts, language: langSel.value, sentencePauseMs: 150, paragraphPauseMs: 450, label: 'Podcast — ' + ($('pod-title').value || 'script') })){
        VSUi.toast('Speech playback isn\u2019t supported in this browser.','error'); return;
      }
      const distinct = new Set(parts.map(p => { const r = VSSpeech.resolveVoice(langSel.value, p.voiceName, p.gender); return (r.voice ? r.voice.name : '') + '|' + p.pitch; })).size;
      VSUi.toast(distinct > 1 ? 'Reading the script — each host has their own voice.' : 'Reading the script. This phone has one voice for this language, so hosts are told apart by pitch.', 'info', 4000);
    });
  })();

  /* =========================================================
     AUDIOBOOK STUDIO
     ========================================================= */
  (function initAudiobook(){
    const speed = $('ab-speed'), speedVal = $('ab-speed-val');
    const textEl = $('ab-text'), titleEl = $('ab-title'), authorEl = $('ab-author');
    const langSel = $('ab-lang'), devSel = $('ab-device-voice');
    speed.addEventListener('input', () => speedVal.textContent = Number(speed.value).toFixed(2)+'x');
    speedVal.textContent = Number(speed.value).toFixed(2)+'x';

    const refreshVoices = () => fillDeviceVoiceSelect(devSel, langSel.value, null);
    langSel.addEventListener('change', refreshVoices);
    rememberDeviceVoice(devSel, () => langSel.value);
    VSSpeech.onVoicesChanged(refreshVoices);
    VSSpeech.getVoices().then(refreshVoices);

    /* ---- Keep the manuscript on this device while working (v1 lost it on refresh) ---- */
    const DRAFT_LIMIT = 1500000; // characters; bigger books are not autosaved (localStorage is small and shared)
    let draftTimer = null;
    function saveDraft(){
      clearTimeout(draftTimer);
      draftTimer = setTimeout(() => {
        if (textEl.value.length > DRAFT_LIMIT){ $('ab-file-hint').textContent = 'This manuscript is too large to keep automatically — save the audiobook to My Projects to keep it.'; return; }
        VSStorage.writeJSON(VSStorage.keys.abDraft, { title: titleEl.value, author: authorEl.value, text: textEl.value, lang: langSel.value, savedAt: Date.now() });
      }, 600);
    }
    [textEl, titleEl, authorEl].forEach(el => el.addEventListener('input', saveDraft));
    langSel.addEventListener('change', saveDraft);
    const draft = VSStorage.readJSON(VSStorage.keys.abDraft, null);
    if (draft && (draft.text || draft.title)){
      titleEl.value = draft.title || ''; authorEl.value = draft.author || ''; textEl.value = draft.text || '';
      if (draft.lang && VS_LANGUAGES.includes(draft.lang)) langSel.value = draft.lang;
    }

    /* ---- File import: TXT, PDF (pdf.js), DOCX and EPUB (docreader.js) ---- */
    let pdfjsLibPromise = null;
    const PDFJS_SOURCES = [
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/6.3.289/',
      'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.3.289/build/'
    ];
    function loadPdfJs(){
      if (!pdfjsLibPromise){
        pdfjsLibPromise = (async () => {
          let lastErr;
          for (const base of PDFJS_SOURCES){
            try {
              const lib = await import(base + 'pdf.min.mjs');
              lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
              return lib;
            } catch (e){ lastErr = e; }
          }
          pdfjsLibPromise = null;
          throw lastErr || new Error('PDF reader unavailable');
        })();
      }
      return pdfjsLibPromise;
    }
    async function extractPdfText(file, onPage){
      const pdfjsLib = await loadPdfJs();
      const buf = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
      const pages = [];
      for (let i = 1; i <= pdf.numPages; i++){
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        // Keep real line breaks (v1 joined each page into one long line, so chapter headings were never found).
        let line = '', lines = [];
        content.items.forEach(it => {
          line += (it.str || '');
          if (it.hasEOL){ lines.push(line.trim()); line = ''; } else if (it.str && !/\s$/.test(it.str)) line += ' ';
        });
        if (line.trim()) lines.push(line.trim());
        pages.push(lines.join('\n'));
        if (onPage) onPage(i, pdf.numPages);
      }
      return pages.join('\n\n').replace(/[ \t]+\n/g, '\n').trim();
    }

    let imported = null; // { text, chapters } when a Word/ePub file supplied its own chapters
    $('ab-file').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      if (ovBusy){ e.target.value = ''; }
      if (ovBusy){ VSUi.toast('Audio is being saved. Wait for it to finish, or tap Cancel first.', 'info'); return; }
      const name = f.name.toLowerCase();
      const hint = $('ab-file-hint');
      imported = null;
      try {
        if (/\.(txt|md|text)$/.test(name) || f.type === 'text/plain'){
          textEl.value = await f.text();
          VSUi.toast('Loaded ' + f.name, 'success');
        } else if (/\.pdf$/.test(name) || f.type === 'application/pdf'){
          hint.textContent = 'Reading PDF… (the PDF reader downloads once the first time)';
          const text = await extractPdfText(f, (i, n) => { hint.textContent = `Reading PDF… page ${i} of ${n}`; });
          if (!text){ VSUi.toast('No selectable text found — this PDF seems to be scanned pictures of pages, which can\u2019t be read as text.', 'error', 6000); hint.textContent = ''; return; }
          textEl.value = text;
          VSUi.toast('Extracted text from ' + f.name, 'success');
        } else if (/\.docx$/.test(name)){
          hint.textContent = 'Reading Word document…';
          const r = await VSDocReader.docxToText(await f.arrayBuffer());
          if (!r.text.trim()) throw new Error('No text found in this Word file.');
          textEl.value = r.text;
          if (r.chapters && r.chapters.length > 1) imported = { text: r.text, chapters: r.chapters };
          VSUi.toast('Loaded ' + f.name + (imported ? ` — ${r.chapters.length} headings found` : ''), 'success');
        } else if (/\.epub$/.test(name)){
          hint.textContent = 'Reading ePub book…';
          const r = await VSDocReader.epubToText(await f.arrayBuffer());
          textEl.value = r.text;
          if (r.title && !titleEl.value.trim()) titleEl.value = r.title;
          imported = { text: r.text, chapters: r.chapters };
          VSUi.toast(`Loaded ${f.name} — ${r.chapters.length} sections`, 'success');
        } else if (/\.doc$/.test(name)){
          VSUi.toast('Old Word .doc files can\u2019t be read in the browser. In Word, use Save As → .docx or PDF, then upload that.', 'error', 6500);
          return;
        } else {
          VSUi.toast('Please upload a .txt, .pdf, .docx or .epub file.', 'error'); return;
        }
        hint.textContent = `${f.name}: ${textEl.value.trim().split(/\s+/).length.toLocaleString()} words loaded. Now tap Split into Chapters.`;
        saveDraft();
      } catch (err){
        hint.textContent = '';
        VSUi.toast((err && err.message ? err.message : 'Could not read this file.') + ' You can also copy and paste the text.', 'error', 6500);
      }
    });

    let chapters = [];
    let readingIdx = -1;
    const listRoot = $('ab-chapter-list');
    const combineBtn = $('ab-combine-btn');
    const resumeBtn = $('ab-resume-btn');

    function bookKey(){ return (titleEl.value.trim() || 'untitled') + '|' + chapters.length; }
    function updateResume(){
      const r = VSStorage.readJSON(VSStorage.keys.abResume, null);
      if (r && chapters.length && r.key === bookKey() && r.idx < chapters.length){
        resumeBtn.hidden = false;
        resumeBtn.textContent = '▶ Resume: ' + chapters[r.idx].title.slice(0, 28);
        resumeBtn.dataset.idx = r.idx;
      } else resumeBtn.hidden = true;
    }
    resumeBtn.addEventListener('click', () => readFrom(Number(resumeBtn.dataset.idx) || 0));

    /** Chapter title as its own spoken sentence, without a doubled full stop. */
    function withStop(t){ t = String(t || '').trim(); return /[.!?।:]$/.test(t) ? t : t + '.'; }
    function narratorStyle(){ return vsVoiceStyle($('ab-narrator').value); }
    function narration(idx){
      const c = chapters[idx];
      const st = narratorStyle();
      return {
        text: withStop(c.title) + '\n\n' + c.body, language: langSel.value, voiceName: devSel.value, gender: st.gender,
        rate: Number(speed.value) * st.rate, pitch: st.pitch, paragraphPauseMs: Number($('ab-pause').value) || 0, sentencePauseMs: 120
      };
    }
    const abUse = $('ab-voice-use');
    const showAbUse = () => { if (abUse) abUse.textContent = describeVoiceUse(langSel.value, devSel.value, $('ab-narrator').value); };
    [$('ab-narrator'), devSel, langSel].forEach(el => el.addEventListener('change', showAbUse));
    VSSpeech.onVoicesChanged(showAbUse); VSSpeech.getVoices().then(showAbUse);
    function markReading(idx){
      readingIdx = idx;
      listRoot.querySelectorAll('.chapter-row').forEach(r => r.classList.toggle('reading', Number(r.dataset.idx) === idx));
    }
    function readFrom(idx){
      if (!chapters[idx]) return;
      markReading(idx);
      VSStorage.writeJSON(VSStorage.keys.abResume, { key: bookKey(), idx, at: Date.now() });
      const ok = VSSpeech.speak(Object.assign(narration(idx), {
        label: (titleEl.value.trim() || 'Audiobook') + ' — ' + chapters[idx].title,
        onEnd: () => {
          if ($('ab-continue').checked && idx + 1 < chapters.length) readFrom(idx + 1);
          else { markReading(-1); VSStorage.writeJSON(VSStorage.keys.abResume, null); updateResume(); }
        },
        onStop: () => { markReading(-1); updateResume(); }
      }));
      if (!ok) VSUi.toast('Speech playback isn\u2019t supported in this browser.', 'error');
    }

    function renderChapters(){
      if (!chapters.length){ listRoot.innerHTML = `<div class="empty-state">Split your manuscript to see chapters here.</div>`; combineBtn.disabled = true; resumeBtn.hidden = true; return; }
      listRoot.innerHTML = chapters.map((c,i) => {
        const words = c.body.split(/\s+/).filter(Boolean).length;
        const state = c.offline ? '· <span class="ov-done">✓ ' + VSAudio.fmtTime(c.durationSec || 0) + ' audio file ready</span>'
          : (c.audioUrl ? '· ' + VSAudio.fmtTime(c.durationSec || 0) + ' audio generated' : (c.spoken ? '· ready (device voice)' : ''));
        return `
        <div class="chapter-row${i === readingIdx ? ' reading' : ''}" data-idx="${i}">
          <div>
            <div class="chapter-title">${esc(c.title)}</div>
            <div class="chapter-meta">${words.toLocaleString()} words · about ${VSAudio.fmtTime(VSSpeech.estimateSeconds(c.body, Number(speed.value)))} ${state}</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-sm btn-teal ab-listen-btn" data-idx="${i}">🔊 Listen</button>
            ${c.audioUrl ? `<button class="btn btn-sm ab-preview-btn" data-idx="${i}">Play audio</button>` : ''}
            <button class="btn btn-sm ab-gen-btn" data-idx="${i}">${c.audioUrl || c.spoken ? 'Regenerate' : 'Generate'}</button>
            <button class="btn btn-sm ab-ov-ch-btn" data-idx="${i}" title="Save this chapter as an audio file with the on-device voice">💾 Audio file</button>
            <button class="btn btn-sm btn-ghost ab-download-btn" data-idx="${i}">Download</button>
          </div>
        </div>`; }).join('');
      listRoot.querySelectorAll('.ab-listen-btn').forEach(b => b.addEventListener('click', () => readFrom(Number(b.dataset.idx))));
      listRoot.querySelectorAll('.ab-preview-btn').forEach(b => b.addEventListener('click', () => {
        const c = chapters[b.dataset.idx]; if (c.audioUrl){ new Audio(c.audioUrl).play().catch(()=>{}); }
      }));
      listRoot.querySelectorAll('.ab-download-btn').forEach(b => b.addEventListener('click', () => {
        const c = chapters[b.dataset.idx];
        if (c.offline && c.blob) VSUi.downloadBlob(c.blob, chapterFileName(Number(b.dataset.idx), c.blob));
        else if (c.audioUrl) downloadBlobUrl(c.audioUrl, VSUi.safeFileName(c.title) + '.' + (c.blob ? VSAudio.extForMime(c.blob.type) : 'mp3'));
        else { VSUi.downloadBlob(new Blob([c.title + '\n\n' + c.body], { type:'text/plain;charset=utf-8' }), VSUi.safeFileName(c.title) + '.txt'); VSUi.toast('Downloaded the chapter text. Chapter audio files need an AI voice provider.', 'info', 4500); }
      }));
      listRoot.querySelectorAll('.ab-gen-btn').forEach(b => b.addEventListener('click', () => genChapter(Number(b.dataset.idx))));
      listRoot.querySelectorAll('.ab-ov-ch-btn').forEach(b => b.addEventListener('click', () => saveAudio('chapters', [Number(b.dataset.idx)])));
      combineBtn.disabled = false;
      updateResume();
    }

    async function genChapter(idx){
      const c = chapters[idx];
      const res = await VSAudiobookService.generateChapterAudio({
        title:c.title, body:c.body, narratorVoiceId: $('ab-narrator').value,
        language: langSel.value, speed: Number(speed.value)
      });
      if (!res.ok){ VSUi.toast(res.error,'error'); return false; }
      chapters[idx] = Object.assign(c, res.data);
      renderChapters();
      return true;
    }


    /* ---- v2.2.0: Save as audio file with an on-device voice (offline-voice.js) ---- */
    const ovSel = $('ab-ov-voice'), ovFmt = $('ab-ov-format'), ovStatus = $('ab-ov-status');
    const ovBookBtn = $('ab-ov-book-btn'), ovChBtn = $('ab-ov-chapters-btn');
    const ovProg = $('ab-ov-progress'), ovBar = $('ab-ov-bar'), ovText = $('ab-ov-progress-text');
    let ovBusy = null; // AbortController while saving
    const ovChoice = () => VSStorage.readJSON(VSStorage.keys.offlineVoice, {}) || {};
    function bookName(){ return titleEl.value.trim() || 'Audiobook'; }
    function chapterFileName(idx, blob){
      const n = String(idx + 1).padStart(String(chapters.length).length < 2 ? 2 : String(chapters.length).length, '0');
      return VSUi.safeFileName(bookName()).slice(0, 40) + '_-_' + n + '_-_' + VSUi.safeFileName(chapters[idx].title) + '.' + VSAudio.extForMime(blob.type);
    }
    function fillOvVoices(){
      const list = VSOfflineVoice.voicesFor(langSel.value);
      if (!list.length){
        ovSel.innerHTML = `<option value="">No on-device voice for ${esc(langSel.value)} yet</option>`;
        ovSel.disabled = true;
      } else {
        const saved = ovChoice()[langSel.value];
        const wantGender = narratorStyle().gender;
        const pick = (saved && list.some(v => v.id === saved)) ? saved : ((list.find(v => v.gender === wantGender) || list[0]).id);
        ovSel.innerHTML = list.map(v => `<option value="${v.id}"${v.id === pick ? ' selected' : ''}>${esc(v.label)}</option>`).join('');
        ovSel.disabled = false;
      }
      showOvStatus();
    }
    async function showOvStatus(){
      const id = ovSel.value;
      const can = VSOfflineVoice.supported();
      ovBookBtn.disabled = ovChBtn.disabled = !id || !can || !!ovBusy;
      if (!can){ ovStatus.innerHTML = '<span class="ov-warn">This browser can\u2019t make audio files on the device. Please use a recent Chrome, Edge, Safari or Firefox.</span>'; return; }
      if (!id){
        const langs = [...new Set(VSOfflineVoice.VOICES.map(v => v.lang))].join(', ');
        ovStatus.innerHTML = `<span class="ov-warn">Audio files can be made in ${esc(langs)}. For ${esc(langSel.value)}, use 🔊 Listen, or connect an AI voice provider in Settings.</span>`;
        return;
      }
      const v = VSOfflineVoice.voice(id);
      const [have, engine] = await Promise.all([VSOfflineVoice.isDownloaded(id), VSOfflineVoice.engineDownloaded()]);
      if (ovSel.value !== id) return;
      if (have && engine){
        ovStatus.innerHTML = '<span class="ov-ok">✓ This voice is on your device and works offline.</span> <button class="btn btn-ghost" id="ab-ov-remove">Remove voice</button>';
        $('ab-ov-remove').addEventListener('click', async () => {
          if (!confirm(`Remove the ${v.label} voice from this device?${v.indian || v.lang === 'Hindi' ? ' The Hindi and Indian English voices of this name share one download.' : ''} You can download it again later.`)) return;
          await VSOfflineVoice.remove(id); VSUi.toast('Voice removed from this device.', 'success'); showOvStatus();
        });
      } else {
        const mb = (have ? 0 : v.mb) + (engine ? 0 : VSOfflineVoice.ENGINE_MB);
        ovStatus.innerHTML = `One-time download the first time you save: about <strong>${mb} MB</strong>${engine ? '' : ' (voice ' + v.mb + ' MB + voice engine ' + VSOfflineVoice.ENGINE_MB + ' MB, shared by all voices)'}. Wi-Fi is best.`;
      }
    }
    ovSel.addEventListener('change', () => {
      const c = ovChoice(); c[langSel.value] = ovSel.value; VSStorage.writeJSON(VSStorage.keys.offlineVoice, c);
      showOvStatus();
    });
    langSel.addEventListener('change', fillOvVoices);
    $('ab-narrator').addEventListener('change', () => { if (!ovChoice()[langSel.value]) fillOvVoices(); });

    let wakeLock = null;
    async function holdScreen(on){
      try {
        if (on && 'wakeLock' in navigator && !wakeLock){ wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
        if (!on && wakeLock){ await wakeLock.release(); wakeLock = null; }
      } catch (e){ wakeLock = null; }
    }
    document.addEventListener('visibilitychange', () => { if (ovBusy && document.visibilityState === 'visible') holdScreen(true); });

    function fmtLeft(sec){
      if (!isFinite(sec) || sec <= 0) return '';
      if (sec < 90) return 'less than 2 min left';
      if (sec < 3600) return `about ${Math.round(sec / 60)} min left`;
      return `about ${Math.floor(sec / 3600)} h ${Math.round((sec % 3600) / 60)} min left`;
    }
    function ovProgress(frac, text){ ovBar.style.width = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%'; ovText.textContent = text; }
    $('ab-ov-cancel-btn').addEventListener('click', () => { if (ovBusy) ovBusy.abort(); });

    /** mode 'book' = one file for the whole book; 'chapters' = one file per chapter. */
    async function saveAudio(mode, indices){
      if (ovBusy){ VSUi.toast('Already saving audio — please wait or tap Cancel.', 'info'); return; }
      if (!chapters.length){ VSUi.toast('Split your manuscript into chapters first.', 'error'); return; }
      const voiceId = ovSel.value;
      if (!voiceId){ VSUi.toast(`There is no on-device voice for ${langSel.value} yet.`, 'error'); return; }
      indices = indices || chapters.map((_, i) => i);
      const format = ovFmt.value === 'wav' ? 'wav' : 'mp3';
      const rate = Number(speed.value) || 1;
      const pause = Number($('ab-pause').value) || 0;
      const key = [voiceId, format, rate, pause].join('|');
      const v = VSOfflineVoice.voice(voiceId);
      const todo = indices.filter(i => !(chapters[i].ov && chapters[i].ov.key === key));
      const seconds = todo.reduce((s, i) => s + VSSpeech.estimateSeconds(chapters[i].body, rate), 0);
      const outMB = seconds * (format === 'wav' ? 44100 : 6000) / 1e6;
      const [have, engine, free] = await Promise.all([VSOfflineVoice.isDownloaded(voiceId), VSOfflineVoice.engineDownloaded(), VSOfflineVoice.freeSpaceMB()]);
      const needMB = (have ? 0 : v.mb) + (engine ? 0 : VSOfflineVoice.ENGINE_MB) + outMB * (mode === 'book' ? 2 : 1);
      if (free != null && free < needMB){ VSUi.toast(`Not enough free space: about ${Math.ceil(needMB)} MB is needed and about ${Math.floor(free)} MB is free.`, 'error', 6500); return; }
      if (format === 'wav' && outMB > 400 && !confirm(`This WAV audio will be about ${Math.round(outMB)} MB. MP3 would be about ${Math.round(seconds * 6000 / 1e6)} MB. Continue with WAV?`)) return;

      const ctrl = new AbortController();
      ovBusy = ctrl; showOvStatus();
      ovProg.hidden = false; ovProgress(0, 'Starting…');
      holdScreen(true);
      VSSpeech.stop();
      const totalChars = indices.reduce((s, i) => s + chapters[i].title.length + chapters[i].body.length + 2, 0) || 1;
      let before = 0, synthStart = 0, charsAtStart = 0, made = 0;
      const keep = $('ab-ov-keep').checked;
      const deliverChapter = (i) => {
        const c = chapters[i];
        VSUi.downloadBlob(c.ov.blob, chapterFileName(i, c.ov.blob));
        if (keep && !c.ov.kept){
          VSProjects.create({ name: `${bookName()} — ${c.title}`, type: 'Audiobook', durationSec: c.ov.durationSec, audioBlob: c.ov.blob, meta: { voice: v.label, offline: true } });
          c.ov.kept = true;
        }
      };
      try {
        for (let n = 0; n < indices.length; n++){
          const i = indices[n], c = chapters[i];
          const len = c.title.length + c.body.length + 2;
          if (c.ov && c.ov.key === key){
            before += len;
            if (mode === 'chapters') deliverChapter(i);
            continue;
          }
          const res = await VSOfflineVoice.synthesize(withStop(c.title) + '\n\n' + c.body, {
            voiceId, speed: rate, format, paragraphPauseMs: pause, sentencePauseMs: 150, tailMs: 1500, signal: ctrl.signal,
            onPrepare: (stage, f) => {
              if (stage === 'engine') ovProgress(f * 0.3, `Downloading the voice engine (one time)… ${Math.round(f * 100)}%`);
              else if (stage === 'voice') ovProgress(0.3 + f * 0.7, `Downloading the ${v.label} voice (one time)… ${Math.round(f * 100)}%`);
              else ovProgress(1, 'Getting the voice ready…');
            },
            onProgress: (done) => {
              const all = before + done;
              if (!synthStart){ synthStart = performance.now(); charsAtStart = all; }
              const secs = (performance.now() - synthStart) / 1000;
              const speedCps = secs > 2 ? (all - charsAtStart) / secs : 0;
              const left = speedCps ? (totalChars - all) / speedCps : NaN;
              const label = indices.length > 1 ? `Chapter ${n + 1} of ${indices.length}` : c.title.slice(0, 40);
              ovProgress(all / totalChars, `${label} · ${Math.round(all / totalChars * 100)}%${left ? ' · ' + fmtLeft(left) : ''}`);
            }
          });
          if (c.audioUrl) URL.revokeObjectURL(c.audioUrl);
          c.ov = { key, blob: res.blob, durationSec: res.durationSec, sampleRate: res.sampleRate };
          c.blob = res.blob; c.audioUrl = URL.createObjectURL(res.blob); c.durationSec = res.durationSec; c.offline = true;
          before += len; made++;
          renderChapters();
          if (mode === 'chapters') deliverChapter(i);
        }
        if (mode === 'book'){
          ovProgress(1, 'Joining the chapters into one file…');
          const parts = indices.map(i => chapters[i].ov);
          const whole = await VSOfflineVoice.joinFiles(parts.map(p => p.blob), format, parts[0].sampleRate);
          const dur = parts.reduce((s, p) => s + p.durationSec, 0);
          VSUi.downloadBlob(whole, VSUi.safeFileName(bookName() + (authorEl.value.trim() ? ' - ' + authorEl.value.trim() : '')) + '.' + VSAudio.extForMime(whole.type));
          if (keep) VSProjects.create({ name: bookName() + (authorEl.value.trim() ? ' — ' + authorEl.value.trim() : ''), type: 'Audiobook', durationSec: dur, audioBlob: whole, meta: { voice: v.label, offline: true, chapters: indices.length } });
          VSUi.toast(`Saved the whole book as one ${format.toUpperCase()} file (${VSAudio.fmtTime(dur)}, ${VSUi.fmtBytes(whole.size)}).` + (keep ? ' It is also in My Projects.' : ''), 'success', 6500);
        } else {
          VSUi.toast(indices.length === 1 ? `Saved “${chapters[indices[0]].title}” as an audio file.` : `Saved ${indices.length} chapter files` + (made < indices.length ? ` (${indices.length - made} were already made and were not read again).` : '.'), 'success', 6000);
        }
        if (keep) VSUi.renderDashboard();
      } catch (err){
        if (err && err.name === 'AbortError') VSUi.toast('Stopped. Chapters already finished are kept — saving again continues from where it stopped.', 'info', 6000);
        else {
          const msg = (err && err.message) || 'unknown error';
          const hint = navigator.onLine === false ? ' You seem to be offline — the voice needs to download once.'
            : (/HTTP 40[34]/.test(msg) ? ' This voice can\u2019t be downloaded right now — please choose another voice.' : '');
          VSUi.toast('Could not make the audio: ' + msg + '.' + hint, 'error', 8000);
        }
      } finally {
        ovBusy = null; ovProg.hidden = true; holdScreen(false); showOvStatus();
      }
    }
    document.addEventListener('vs:view', (e) => { if (e.detail === 'audiobook' && !ovBusy) showOvStatus(); });
    ovBookBtn.addEventListener('click', () => saveAudio('book'));
    ovChBtn.addEventListener('click', () => saveAudio('chapters'));
    fillOvVoices();

    $('ab-split-btn').addEventListener('click', () => {
      if (ovBusy){ VSUi.toast('Audio is being saved. Wait for it to finish, or tap Cancel first.', 'info'); return; }
      const text = textEl.value;
      if (imported && imported.text === text) chapters = imported.chapters.map(c => ({ title: c.title, body: c.body }));
      else chapters = VSAudiobookService.splitIntoChapters(text);
      if (!chapters.length){ VSUi.toast('Paste manuscript text or upload a file first.','error'); return; }
      readingIdx = -1;
      renderChapters();
      VSUi.toast(`Split into ${chapters.length} chapter${chapters.length>1?'s':''}`, 'success');
    });

    $('ab-generate-all-btn').addEventListener('click', async () => {
      if (!chapters.length){ VSUi.toast('Split into chapters first.','error'); return; }
      const btn = $('ab-generate-all-btn'); btn.disabled = true;
      let ok = 0;
      for (let i=0;i<chapters.length;i++){ btn.textContent = `Generating ${i+1}/${chapters.length}…`; if (await genChapter(i)) ok++; }
      btn.disabled = false; btn.textContent = 'Generate All';
      VSUi.toast(VSSettings.isDemoMode() ? 'All chapters ready to play with your device voice (DEMO MODE).' : `Generated ${ok} of ${chapters.length} chapters`, 'success');
    });

    combineBtn.addEventListener('click', async () => {
      if (!chapters.length){ VSUi.toast('Split into chapters first.','error'); return; }
      const title = titleEl.value.trim() || 'Untitled Audiobook';
      const ready = chapters.filter(c => c.audioUrl);
      if (!VSSettings.isDemoMode() && ready.length){
        const res = await VSAudiobookService.combineChapters({ chapters: ready, title, author: authorEl.value, narratorVoiceId: $('ab-narrator').value });
        if (!res.ok){ VSUi.toast(res.error,'error'); return; }
        VSProjects.create({ name: res.data.title || title, type:'Audiobook', durationSec: res.data.durationSec||60, audioBlob: res.data.blob, remoteAudioUrl: res.data.blob ? null : res.data.audioUrl });
        VSUi.toast('Audiobook saved to My Projects.', 'success');
      } else {
        const parts = chapters.map(c => ({ text: withStop(c.title) + '\n\n' + c.body }));
        const total = chapters.reduce((s, c) => s + VSSpeech.estimateSeconds(c.body, Number(speed.value)), 0);
        VSProjects.create({ name: title + (authorEl.value.trim() ? ' — ' + authorEl.value.trim() : ''), type:'Audiobook', durationSec: total,
          speech: { parts, language: langSel.value, voiceName: devSel.value, gender: narratorStyle().gender, rate: Number(speed.value) * narratorStyle().rate, pitch: narratorStyle().pitch, paragraphPauseMs: Number($('ab-pause').value) || 0, sentencePauseMs: 120 } });
        VSUi.toast('Audiobook saved to My Projects — it plays with your device voice.', 'success', 4500);
      }
      VSUi.renderDashboard();
    });

    // Clears the manuscript/chapters currently being worked on. (Saved audiobooks stay in My Projects.)
    $('ab-delete-btn').addEventListener('click', () => {
      if (ovBusy){ VSUi.toast('Audio is being saved. Wait for it to finish, or tap Cancel first.', 'info'); return; }
      if (!chapters.length && !textEl.value.trim()){
        VSUi.toast('Nothing to clear — the workspace is already empty.', 'info'); return;
      }
      if (!confirm('Clear this manuscript and its chapters from the workspace? Audiobooks already saved in My Projects are not affected.')) return;
      VSSpeech.stop();
      chapters.forEach(c => { if (c.audioUrl) URL.revokeObjectURL(c.audioUrl); });
      chapters = []; imported = null; readingIdx = -1;
      titleEl.value = ''; authorEl.value = ''; textEl.value = ''; $('ab-file').value = ''; $('ab-file-hint').textContent = '';
      VSStorage.writeJSON(VSStorage.keys.abDraft, null);
      VSStorage.writeJSON(VSStorage.keys.abResume, null);
      renderChapters();
      VSUi.toast('Workspace cleared — ready for a new book.', 'success');
    });

    renderChapters();
  })();

  /* =========================================================
     MUSIC STUDIO + LYRICS
     ========================================================= */
  (function initMusic(){
    VSUi.wireTabs('#view-music .tab-btn', 'mtab', (tab) => {
      $('music-tab-music').style.display = tab === 'music' ? 'grid' : 'none';
      $('music-tab-lyrics').style.display = tab === 'lyrics' ? 'grid' : 'none';
    });

    const tempo = $('mus-tempo'), tempoVal = $('mus-tempo-val');
    tempo.addEventListener('input', () => tempoVal.textContent = tempo.value);

    const player = VSAudio.bindPlayer($('view-music').querySelector('#music-tab-music .player'));
    let lastMusic = null, variation = 0;
    const status = $('mus-status');
    const defaultStatus = status.innerHTML;

    function drawPeaks(container, peaks){
      container.innerHTML = '';
      const max = Math.max(0.0001, ...peaks);
      peaks.forEach(p => { const s = document.createElement('span'); s.style.height = Math.max(3, Math.round((p / max) * 48)) + 'px'; container.appendChild(s); });
    }

    async function generate(newVariation){
      const btns = [$('mus-generate-btn'), $('mus-regen-btn')];
      if (newVariation) variation++;
      btns.forEach(b => b.disabled = true);
      const durInput = $('mus-duration');
      const duration = Math.max(10, Math.min(VSSettings.isDemoMode() ? 180 : 600, Number(durInput.value) || 60));
      if (Number(durInput.value) !== duration){ durInput.value = duration; }
      status.textContent = 'Composing…';
      const opts = {
        description: $('mus-desc').value, genre: $('mus-genre').value,
        mood: $('mus-mood').value, tempo: Number(tempo.value),
        duration, language: $('mus-lang').value,
        vocal: $('mus-vocal').value, variation
      };
      const res = await VSMusicService.generateMusic(opts);
      btns.forEach(b => b.disabled = false);
      if (!res.ok){ status.innerHTML = defaultStatus; VSUi.toast(res.error,'error'); return; }
      lastMusic = res.data;
      window._vsLastMusicBlob = res.data.blob || null;
      player.load(res.data.audioUrl);
      try {
        if (res.data.blob){ const d = await VSAudio.decodeToData(res.data.blob); drawPeaks($('mus-waveform'), VSAudio.peaks(d, 56)); }
      } catch (e){ VSAudio.renderStaticWaveform($('mus-waveform'), { seed: opts.description||'music', bars:56 }); }
      const name = (opts.description.trim().slice(0,32)) || `${opts.genre} · ${opts.mood} track`;
      VSProjects.create({ name, type:'Music', durationSec: res.data.durationSec||30, audioBlob: res.data.blob, remoteAudioUrl: res.data.blob ? null : res.data.audioUrl });
      VSUi.renderDashboard();
      if (res.data.offline){
        status.textContent = `Composed a ${Math.round(res.data.durationSec)}-second ${opts.genre} backing track on your device (rule-based composer, not AI${opts.vocal !== 'Instrumental' ? '; vocals need a music provider' : ''}). Saved to My Projects.`;
      } else status.textContent = res.data.licenseNote || 'Track generated. The provider\u2019s own license terms apply.';
      VSUi.toast('Track ready', 'success');
    }
    $('mus-generate-btn').addEventListener('click', () => generate(false));
    $('mus-regen-btn').addEventListener('click', () => generate(true));
    $('mus-download-btn').addEventListener('click', () => {
      if (!lastMusic){ VSUi.toast('Generate a track first.','error'); return; }
      downloadBlobUrl(lastMusic.audioUrl, 'voicestudio-music.' + (lastMusic.blob ? VSAudio.extForMime(lastMusic.blob.type) : 'mp3'));
    });

    $('lyr-generate-btn').addEventListener('click', async () => {
      const btn = $('lyr-generate-btn'); btn.disabled = true;
      const res = await VSMusicService.generateLyrics({
        topic: $('lyr-topic').value, language: $('lyr-lang').value,
        mood: $('lyr-mood').value, genre: $('lyr-genre').value,
        structure: $('lyr-structure').value
      });
      btn.disabled = false;
      if (!res.ok){ VSUi.toast(res.error,'error'); return; }
      $('lyr-output').value = res.data.lyrics;
      VSUi.toast('Lyrics generated','success');
    });
    $('lyr-send-btn').addEventListener('click', () => {
      const lyrics = $('lyr-output').value;
      if (!lyrics.trim()){ VSUi.toast('Generate lyrics first.','error'); return; }
      $('mus-desc').value = lyrics.slice(0, 400);
      $('mus-genre').value = $('lyr-genre').value; $('mus-mood').value = $('lyr-mood').value;
      document.querySelector('#view-music .tab-btn[data-mtab="music"]').click();
      VSUi.toast('Lyrics, genre and mood sent to Music Studio','success');
    });
  })();

  /* =========================================================
     CHARACTER VOICES
     ========================================================= */
  (function initCharacters(){
    document.getElementById('char-examples').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      $('char-desc').value = chip.textContent;
    });

    /** Honest approximation: rate/pitch from description keywords + emotion, read by a device voice. */
    function characterSpec(){
      const descRaw = $('char-desc').value || '';
      const desc = descRaw.toLowerCase() + ' ' + ($('char-age').value + ' ' + $('char-gender').value).toLowerCase();
      const name = $('char-name').value.trim() || 'this character';
      let rate = 1, pitch = 0;
      // v2.2.1: whole words only ("speaking" is not "king", "golden" is not "old").
      if (/\b(deep|wizard|warrior|giant|monster|villain)\b/.test(desc)) pitch -= 4;
      if (/\b(child|childlike|kid|small|tiny|mouse|cartoon|girl|boy)\b|\byoung\b(?!\s*adult)/.test(desc)) pitch += 6;
      if (/\b(robot|robotic|machine|ai)\b/.test(desc)) { rate = 0.85; pitch -= 2; }
      if (/\b(energetic|excited|fast|sports|commentator)\b/.test(desc)) rate = 1.25;
      if (/\b(calm|meditation|slow|peaceful|old|elder|elderly|storyteller)\b/.test(desc)) rate = 0.85;
      const emo = VSSpeech.emotionShape($('char-emotion').value);
      const lang = $('char-lang').value;
      const genderOf = (t) => /\b(feminine|female|woman|lady|girl|queen|princess|grandmother|grandma|mother)\b/.test(t) ? 'female'
        : (/\b(masculine|male|man|boy|king|prince|wizard|warrior|grandfather|grandpa|father|giant)\b/.test(t) ? 'male' : '');
      const gender = genderOf($('char-gender').value.toLowerCase()) || genderOf(desc);
      const greeting = lang === 'Hindi' ? `नमस्ते, मैं ${name} हूँ।` : `Hello, I am ${name}.`;
      return { text: `${greeting} ${descRaw}`, language: lang, voiceName: VSSettings.deviceVoiceFor(lang), gender,
        rate: Math.max(0.5, Math.min(2, rate * emo.rate)), pitch: Math.max(-10, Math.min(10, pitch + emo.pitch)), label: 'Character — ' + name };
    }

    $('char-listen-btn').addEventListener('click', () => {
      if (!$('char-desc').value.trim()){ VSUi.toast('Describe the character voice first.','error'); return; }
      if (!VSSpeech.speak(characterSpec())) VSUi.toast('This browser cannot read text aloud.', 'error');
      else VSUi.toast('Reading a sample line with your device voice, shaped by the description and emotion.', 'info', 3500);
    });

    const player = VSAudio.bindPlayer($('view-characters').querySelector('.player'));
    let lastVoice = null;

    $('char-generate-btn').addEventListener('click', async () => {
      const desc = $('char-desc').value.trim();
      if (!desc){ VSUi.toast('Describe the character voice first.','error'); return; }
      const btn = $('char-generate-btn'); btn.disabled = true;
      const res = await VSVoiceService.generateCharacterVoice({
        name: $('char-name').value.trim() || 'Untitled Character',
        description: desc, age: $('char-age').value, gender: $('char-gender').value,
        emotion: $('char-emotion').value, language: $('char-lang').value
      });
      btn.disabled = false;
      if (!res.ok){ VSUi.toast(res.error,'error'); return; }
      if (res.data.spoken){
        const spec = characterSpec();
        lastVoice = Object.assign({}, res.data, { spec });
        player.loadSpeech(spec);
        VSUi.toast('Character sample ready — press Play (device voice, DEMO MODE).', 'success');
      } else {
        lastVoice = res.data;
        player.load(res.data.audioUrl);
        VSUi.toast('Character voice generated.', 'success');
      }
    });

    $('char-save-btn').addEventListener('click', () => {
      if (!lastVoice){ VSUi.toast('Generate a character voice first.','error'); return; }
      VSProjects.addVoice({ name:lastVoice.name, description:lastVoice.description, language:lastVoice.language, category:'Character',
        audioBlob: lastVoice.blob || null, remoteAudioUrl: lastVoice.blob ? null : (lastVoice.audioUrl || null), speech: lastVoice.spec || null });
      document.dispatchEvent(new CustomEvent('vs:voices-changed'));
      VSUi.renderVoiceStudioVoices();
      VSUi.toast('Saved to My Voices','success');
    });

    function renderCharList(){
      const root = $('char-voice-list');
      const voices = VSProjects.allVoices().filter(v => v.category === 'Character');
      root.innerHTML = voices.length ? voices.map(VSUi.voiceCardHtml).join('') : `<div class="empty-state">No character voices saved yet.</div>`;
      VSUi.wireVoiceCardActions(root);
    }
    document.addEventListener('vs:voices-changed', renderCharList);
    renderCharList();
  })();

  /* =========================================================
     AUDIO EDITOR
     ========================================================= */
  (function initEditor(){
    let data = null;            // { sampleRate, channels:[Float32Array] } — the clip being edited
    let clipName = 'Audio Edit';
    let blobUrl = null;
    let history = [], future = []; // real Undo / Redo (20 steps)
    let bgData = null;
    let stopAtSel = false;
    let head = 0;               // playhead in seconds (kept here too: phones ignore seeking before audio has loaded)
    const audio = new Audio();
    audio.preload = 'auto';
    const clip = $('edit-clip'), track = $('edit-track'), cursor = $('edit-cursor'), selEl = $('edit-sel');
    const selStart = $('edit-sel-start'), selEnd = $('edit-sel-end');
    const status = $('edit-status');
    const vol = $('edit-volume'), volVal = $('edit-volume-val');

    function setStatus(msg, cls){ status.textContent = msg; status.className = 'field-hint' + (cls ? ' '+cls : ''); }
    function fmt(sec){ sec = Math.max(0, sec || 0); return VSAudio.fmtTime(sec) + '.' + Math.floor((sec % 1) * 10); }
    function dur(){ return data ? VSAudio.dataDuration(data) : 0; }

    function refresh(){
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      blobUrl = null;
      const d = dur();
      if (data){
        blobUrl = URL.createObjectURL(VSAudio.wavBlobFromData(data));
        const wasPlaying = !audio.paused;
        audio.src = blobUrl;
        audio.playbackRate = Number($('edit-speed').value) || 1;
        if (wasPlaying) audio.play().catch(()=>{});
      } else {
        audio.removeAttribute('src');
      }
      // ruler
      const ruler = $('edit-ruler');
      ruler.innerHTML = [0, .25, .5, .75, 1].map(f => `<span>${d && d < 20 ? (d * f).toFixed(1) + 's' : VSAudio.fmtTime(d * f)}</span>`).join('');
      // waveform from the real samples
      clip.innerHTML = '';
      clip.classList.toggle('full', !!data);
      const pk = data ? VSAudio.peaks(data, 80) : null;
      const max = pk ? Math.max(0.0001, ...pk) : 1;
      for (let i = 0; i < (pk ? 80 : 40); i++){
        const s = document.createElement('span');
        s.style.height = (pk ? Math.max(3, Math.round((pk[i] / max) * 50)) : 6 + (i * 7) % 26) + 'px';
        clip.appendChild(s);
      }
      if (head > d) head = d;
      [selStart, selEnd].forEach(r => { r.max = d.toFixed(2); });
      if (Number(selEnd.value) > d || Number(selEnd.value) <= Number(selStart.value)){ selEnd.value = d.toFixed(2); }
      if (Number(selStart.value) > d) selStart.value = 0;
      track.setAttribute('aria-valuemax', d.toFixed(1));
      $('edit-len').textContent = fmt(d);
      drawSelection(); drawCursor();
      VSUi.refreshStorageMeter();
    }

    function drawSelection(){
      const d = dur();
      const a = Number(selStart.value), b = Number(selEnd.value);
      $('edit-sel-start-val').textContent = fmt(a);
      $('edit-sel-end-val').textContent = fmt(b);
      if (!d || b - a < 0.01 || (a <= 0.001 && b >= d - 0.01)){ selEl.hidden = true; return; }
      selEl.hidden = false;
      selEl.style.left = (a / d * 100) + '%';
      selEl.style.width = ((b - a) / d * 100) + '%';
    }
    function drawCursor(){
      const d = dur();
      if (!audio.paused) head = audio.currentTime || 0;
      const t = Math.min(head, d);
      cursor.style.left = d ? Math.min(100, t / d * 100) + '%' : '0%';
      $('edit-pos').textContent = fmt(t);
      track.setAttribute('aria-valuenow', t.toFixed(1));
    }
    let raf = null;
    function tick(){
      drawCursor();
      if (stopAtSel && audio.currentTime >= Number(selEnd.value)){ audio.pause(); stopAtSel = false; }
      if (!audio.paused) raf = requestAnimationFrame(tick);
    }
    audio.addEventListener('play', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); });
    audio.addEventListener('pause', () => { head = audio.currentTime || head; drawCursor(); });
    audio.addEventListener('ended', () => { stopAtSel = false; head = 0; drawCursor(); });
    audio.addEventListener('loadedmetadata', () => { try { audio.currentTime = Math.min(head, audio.duration || head); } catch(e){} });

    function seekTo(t){
      if (!data) return;
      head = Math.max(0, Math.min(dur(), t));
      try { audio.currentTime = head; } catch(e){}
      drawCursor();
    }
    function playFrom(t){
      if (t != null) seekTo(t);
      try { if (Math.abs((audio.currentTime || 0) - head) > 0.05) audio.currentTime = head; } catch(e){}
      audio.play().catch(()=>{});
    }
    track.addEventListener('click', (e) => {
      if (!data) return;
      const rect = track.getBoundingClientRect();
      seekTo(((e.clientX - rect.left) / rect.width) * dur());
    });
    track.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight'){ seekTo(head + 1); e.preventDefault(); }
      if (e.key === 'ArrowLeft'){ seekTo(head - 1); e.preventDefault(); }
      if (e.key === ' '){ if (audio.paused) playFrom(); else audio.pause(); e.preventDefault(); }
    });

    selStart.addEventListener('input', () => { if (Number(selStart.value) > Number(selEnd.value)) selEnd.value = selStart.value; drawSelection(); });
    selEnd.addEventListener('input', () => { if (Number(selEnd.value) < Number(selStart.value)) selStart.value = selEnd.value; drawSelection(); });
    $('edit-sel-at-start').addEventListener('click', () => { if (!requireData()) return; selStart.value = head.toFixed(2); if (Number(selEnd.value) < Number(selStart.value)) selEnd.value = dur().toFixed(2); drawSelection(); });
    $('edit-sel-at-end').addEventListener('click', () => { if (!requireData()) return; selEnd.value = head.toFixed(2); if (Number(selStart.value) > Number(selEnd.value)) selStart.value = 0; drawSelection(); });
    $('edit-sel-all').addEventListener('click', () => { if (!requireData()) return; selStart.value = 0; selEnd.value = dur().toFixed(2); drawSelection(); });

    function load(newData, name, msg){
      data = newData; clipName = name || 'Audio Edit';
      history = []; future = [];
      selStart.value = 0; selEnd.value = dur().toFixed(2);
      head = 0;
      refresh();
      setStatus(msg || ('Loaded — ' + fmt(dur()) + '.'));
    }
    /** Apply an edit: remembers the previous clip for Undo. */
    function apply(newData, msg){
      history.push(data); if (history.length > 20) history.shift();
      future = [];
      data = newData;
      refresh();
      setStatus(msg, 'success-text');
    }
    function requireData(){
      if (!data){ setStatus('Import or record audio first.', 'err-text'); return false; }
      return true;
    }
    function selection(){
      const a = Number(selStart.value), b = Number(selEnd.value);
      return { a, b, valid: b - a >= 0.01 };
    }
    /** Run heavier work after the "Working…" message has painted. */
    function busy(msg, fn){
      setStatus(msg);
      setTimeout(async () => {
        try { await fn(); } catch (err){ setStatus((err && err.message) || 'Something went wrong with this edit.', 'err-text'); }
      }, 30);
    }

    async function loadBlob(blob, name){
      busy('Decoding ' + name + '…', async () => {
        try { const d = await VSAudio.decodeToData(blob); load(d, name.replace(/\.[^.]+$/, ''), 'Imported ' + name + ' — ' + fmt(VSAudio.dataDuration(d)) + '.'); }
        catch (err){ setStatus('Could not read this audio file. Try MP3, M4A, WAV or a video with sound.', 'err-text'); }
      });
    }

    $('edit-import').addEventListener('change', (e) => {
      const f = e.target.files[0]; if (!f) return;
      loadBlob(f, f.name);
      e.target.value = '';
    });

    // Open an audio project from My Projects (••• → Open in Audio Editor)
    document.addEventListener('vs:open-in-editor', async (e) => {
      const p = VSProjects.all().find(x => x.id === e.detail.id);
      if (!p) return;
      const blob = await VSStorage.getBlob(p.id);
      if (!blob){ VSUi.toast('This project\u2019s audio couldn\u2019t be found.', 'error'); return; }
      VSUi.navigateTo('editor');
      loadBlob(blob, p.name);
    });

    let vsRecorder = null, stopWave = null;
    $('edit-record-btn').addEventListener('click', async () => {
      const btn = $('edit-record-btn');
      if (btn.dataset.recording !== '1'){
        vsRecorder = createVSRecorder({
          onTick: (t) => { btn.textContent = '⏹ Stop recording ' + VSAudio.fmtTime(t); },
          onStop: async ({ blob }) => {
            btn.dataset.recording = ''; btn.textContent = 'Record';
            if (stopWave) stopWave();
            loadBlob(blob, 'Recording');
          },
          onError: (msg) => VSUi.toast(msg,'error')
        });
        const stream = await vsRecorder.start();
        if (!stream) return;
        btn.dataset.recording = '1'; btn.textContent = '⏹ Stop recording';
        stopWave = VSAudio.attachLiveWaveform(clip, stream);
      } else {
        vsRecorder.stop();
      }
    });

    $('edit-play').addEventListener('click', () => { if (requireData()){ stopAtSel = false; if (head >= dur() - 0.02) head = 0; playFrom(); } });
    $('edit-pause').addEventListener('click', () => audio.pause());
    $('edit-stop').addEventListener('click', () => { audio.pause(); seekTo(0); });
    $('edit-play-sel').addEventListener('click', () => {
      if (!requireData()) return;
      const s = selection();
      if (!s.valid){ setStatus('Set a selection first (Selection start and end).', 'err-text'); return; }
      stopAtSel = true; playFrom(s.a);
    });

    $('edit-cut').addEventListener('click', () => {
      if (!requireData()) return;
      const s = selection();
      if (!s.valid){ setStatus('Set a selection first — the part between Selection start and end is deleted.', 'err-text'); return; }
      if (s.a <= 0.001 && s.b >= dur() - 0.01){ setStatus('The selection covers the whole clip — cutting it would leave nothing. Narrow the selection first.', 'err-text'); return; }
      apply(VSAudio.removeRange(data, s.a, s.b), `Cut ${fmt(s.b - s.a)} (${fmt(s.a)}–${fmt(s.b)}).`);
      selStart.value = Math.min(s.a, dur()).toFixed(2); selEnd.value = selStart.value; drawSelection();
    });
    $('edit-crop').addEventListener('click', () => {
      if (!requireData()) return;
      const s = selection();
      if (!s.valid){ setStatus('Set a selection first — only that part is kept.', 'err-text'); return; }
      apply(VSAudio.sliceData(data, s.a, s.b), `Kept ${fmt(s.a)}–${fmt(s.b)} (${fmt(s.b - s.a)}).`);
      selStart.value = 0; selEnd.value = dur().toFixed(2); drawSelection();
    });
    $('edit-split').addEventListener('click', async () => {
      if (!requireData()) return;
      const t = head;
      if (t < 0.05 || t > dur() - 0.05){ setStatus('Move the playhead (tap the waveform) to where you want to split.', 'err-text'); return; }
      const [p1, p2] = VSAudio.splitAt(data, t);
      VSProjects.create({ name: clipName + ' (part 1)', type:'Audio Edit', durationSec: VSAudio.dataDuration(p1), audioBlob: VSAudio.wavBlobFromData(p1) });
      VSProjects.create({ name: clipName + ' (part 2)', type:'Audio Edit', durationSec: VSAudio.dataDuration(p2), audioBlob: VSAudio.wavBlobFromData(p2) });
      VSUi.renderDashboard();
      setStatus(`Split at ${fmt(t)} — both parts are saved in My Projects. The clip here is unchanged.`, 'success-text');
    });
    $('edit-merge-file').addEventListener('change', (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      if (!data){ loadBlob(f, f.name); return; }
      busy('Adding ' + f.name + '…', async () => {
        const extra = await VSAudio.decodeToData(f);
        apply(VSAudio.concatData(data, extra), `Merged: added ${f.name} (${fmt(VSAudio.dataDuration(extra))}) at the end.`);
      });
    });

    $('edit-trim').addEventListener('click', () => {
      if (!requireData()) return;
      const before = dur();
      const out = VSAudio.trimSilenceData(data);
      if (Math.abs(VSAudio.dataDuration(out) - before) < 0.02){ setStatus('No silence found at the start or end.'); return; }
      apply(out, `Trimmed silence: ${fmt(before)} → ${fmt(VSAudio.dataDuration(out))}.`);
    });
    $('edit-fadein').addEventListener('click', () => {
      if (!requireData()) return;
      apply(VSAudio.fadeData(data, { fadeInSec: Math.min(2, dur()/3) }), 'Fade in applied.');
    });
    $('edit-fadeout').addEventListener('click', () => {
      if (!requireData()) return;
      apply(VSAudio.fadeData(data, { fadeOutSec: Math.min(2, dur()/3) }), 'Fade out applied.');
    });
    $('edit-normalize').addEventListener('click', () => {
      if (!requireData()) return;
      const p = VSAudio.peakOf(data);
      if (!p){ setStatus('This clip is silent.', 'err-text'); return; }
      apply(VSAudio.normalizeData(data, 0.95), `Volume normalized (loudest point was ${Math.round(p * 100)}%, now 95%).`);
    });
    $('edit-noise').addEventListener('click', () => {
      if (!requireData()) return;
      busy('Reducing noise…', async () => apply(VSAudio.reduceNoiseData(data), 'Basic noise reduction applied (low hum removed, quiet hiss between words lowered). Use Undo if it sounds worse.'));
    });

    $('edit-undo').addEventListener('click', () => {
      if (!history.length){ setStatus('Nothing to undo.'); return; }
      future.push(data); data = history.pop(); refresh(); setStatus('Undone.');
    });
    $('edit-redo').addEventListener('click', () => {
      if (!future.length){ setStatus('Nothing to redo.'); return; }
      history.push(data); data = future.pop(); refresh(); setStatus('Redone.');
    });

    vol.addEventListener('input', () => { volVal.textContent = vol.value+'%'; audio.volume = Math.min(1, Number(vol.value)/100); });
    $('edit-speed').addEventListener('change', (e) => audio.playbackRate = Number(e.target.value));
    $('edit-mute').addEventListener('change', (e) => audio.muted = e.target.checked);

    const bgLevel = $('edit-bg-level');
    bgLevel.addEventListener('input', () => $('edit-bg-level-val').textContent = bgLevel.value + '%');
    $('edit-bgmusic').addEventListener('change', (e) => {
      const f = e.target.files[0]; if (!f) return;
      busy('Reading background music…', async () => {
        try { bgData = await VSAudio.decodeToData(f); $('edit-bg-mix').disabled = false; setStatus('Background music ready: ' + f.name + ' (' + fmt(VSAudio.dataDuration(bgData)) + '). Tap Mix.'); }
        catch (err){ bgData = null; $('edit-bg-mix').disabled = true; setStatus('Could not read this music file.', 'err-text'); }
      });
    });
    $('edit-bg-from-music').addEventListener('click', () => {
      if (!window._vsLastMusicBlob){ setStatus('Make a track in Music Studio first, then come back here.', 'err-text'); return; }
      busy('Loading your Music Studio track…', async () => {
        bgData = await VSAudio.decodeToData(window._vsLastMusicBlob);
        $('edit-bg-mix').disabled = false;
        setStatus('Your last Music Studio track is ready as background music. Tap Mix.');
      });
    });
    $('edit-bg-mix').addEventListener('click', () => {
      if (!requireData() || !bgData) return;
      busy('Mixing…', async () => apply(VSAudio.mixData(data, bgData, Number(bgLevel.value) / 100, true), `Background music mixed in at ${bgLevel.value}% (it loops if shorter, and fades out at the end).`));
    });

    function exportData(){
      let out = data;
      const gain = Number(vol.value) / 100;
      if (gain !== 1) out = VSAudio.gainData(out, gain);
      const rate = VSSettings.exportSampleRate();
      if (out.sampleRate !== rate) out = VSAudio.resampleData(out, rate);
      return out;
    }
    $('edit-export-btn').addEventListener('click', () => {
      if (!requireData()) return;
      busy('Preparing WAV…', async () => {
        const out = exportData();
        const blob = VSAudio.wavBlobFromData(out);
        VSUi.downloadBlob(blob, VSUi.safeFileName(clipName) + '.wav');
        setStatus(`Exported WAV — ${fmt(VSAudio.dataDuration(out))}, ${out.sampleRate / 1000} kHz, ${VSUi.fmtBytes(blob.size)}.`, 'success-text');
      });
    });
    $('edit-save-btn').addEventListener('click', () => {
      if (!requireData()) return;
      const name = prompt('Name for this project', clipName) ;
      if (name === null) return;
      busy('Saving…', async () => {
        const out = exportData();
        VSProjects.create({ name: name.trim() || clipName, type:'Audio Edit', durationSec: VSAudio.dataDuration(out), audioBlob: VSAudio.wavBlobFromData(out) });
        VSUi.renderDashboard();
        setStatus('Saved to My Projects.', 'success-text');
      });
    });

    refresh();
  })();

  /* =========================================================
     VOICE STUDIO — built-in voice gallery (v2.1.0)
     ========================================================= */
  (function initVoiceGallery(){
    const root = $('vs-gallery'), langSel = $('vs-gallery-lang');
    if (!root) return;
    vsPopulateLanguageSelect(langSel, VSSettings.get().defaultLanguage || 'English');
    const SAMPLE = {
      English: (n) => `Hello, I am ${n}. This is how I sound in VoiceStudio.`,
      Hindi: (n) => `नमस्ते, मैं ${n} हूँ। वॉइसस्टूडियो में मेरी आवाज़ ऐसी है।`
    };
    function sample(name){ return (SAMPLE[langSel.value] || SAMPLE.English)(name); }
    function specFor(v){
      const st = vsVoiceStyle(v.id);
      return { text: sample(v.name), language: SAMPLE[langSel.value] ? langSel.value : langSel.value, voiceName: VSSettings.deviceVoiceFor(langSel.value),
        gender: st.gender, rate: st.rate, pitch: st.pitch, label: v.name + ' — ' + v.category };
    }
    function render(){
      root.innerHTML = VS_VOICE_CATALOGUE.map(v => `
        <div class="card voice-card">
          <div class="voice-avatar" aria-hidden="true">${esc(v.name.slice(0,2).toUpperCase())}</div>
          <div class="voice-info">
            <div class="voice-name">${esc(v.name)} <span class="voice-tags">· ${esc(v.category)}${v.gender ? ' · ' + v.gender : ''}</span></div>
            <div class="voice-tags">${esc(describeVoiceUse(langSel.value, VSSettings.deviceVoiceFor(langSel.value), v.id))}</div>
          </div>
          <button class="btn btn-sm gallery-preview" data-id="${esc(v.id)}">Preview</button>
        </div>`).join('');
      root.querySelectorAll('.gallery-preview').forEach(b => b.addEventListener('click', () => {
        const v = VS_VOICE_CATALOGUE.find(x => x.id === b.dataset.id);
        if (!VSSpeech.speak(specFor(v))) VSUi.toast('This browser cannot read text aloud.', 'error');
      }));
    }
    $('vs-gallery-all').addEventListener('click', () => {
      const parts = VS_VOICE_CATALOGUE.map(v => Object.assign(specFor(v), { label: undefined }));
      if (!VSSpeech.speak({ parts, language: langSel.value, paragraphPauseMs: 500, label: 'All built-in voices' })) VSUi.toast('This browser cannot read text aloud.', 'error');
    });
    langSel.addEventListener('change', render);
    VSSpeech.onVoicesChanged(render);
    VSSpeech.getVoices().then(render);
    document.addEventListener('vs:view', (e) => { if (e.detail === 'voice-studio') render(); });
    render();
  })();

  /* =========================================================
     SETTINGS
     ========================================================= */
  (function initSettings(){
    VSUi.wireTabs('#view-settings .tab-btn', 'stab', (tab) => {
      ['profile','app','api','data','privacy','about'].forEach(t => {
        $('settings-'+t).style.display = t === tab ? 'block' : 'none';
      });
      if (tab === 'data') showUsage();
    });

    const s = VSSettings.get();
    $('set-name').value = s.profile.name || '';
    $('set-email').value = s.profile.email || '';
    $('set-theme').value = s.theme;
    $('set-ui-lang').value = 'en';
    $('set-api-base').value = s.apiBaseUrl || '';
    $('set-demo-mode').checked = s.demoMode !== false;
    // v1 forgot to show these saved values, so saving again silently reset them.
    if (s.audioQuality) $('set-audio-quality').value = s.audioQuality;
    if (s.defaultSpeed) $('set-default-speed').value = s.defaultSpeed;
    if (s.defaultVoice) $('set-default-voice').value = s.defaultVoice;
    $('about-version').textContent = VS_VERSION;

    $('set-profile-save').addEventListener('click', () => {
      VSSettings.update({ profile: { name: $('set-name').value, email: $('set-email').value } });
      VSUi.toast('Profile saved','success');
    });
    $('set-app-save').addEventListener('click', () => {
      const theme = $('set-theme').value;
      VSSettings.update({
        uiLanguage: 'en', theme,
        audioQuality: $('set-audio-quality').value,
        defaultSpeed: $('set-default-speed').value,
        defaultVoice: $('set-default-voice').value,
        defaultLanguage: $('set-default-lang').value
      });
      VSUi.applyTheme(theme);
      applyDefaultSpeed();
      populateAllVoiceSelects();
      VSUi.toast('Preferences saved — the default language applies the next time the app opens.','success', 4000);
    });
    $('set-api-save').addEventListener('click', () => {
      const url = $('set-api-base').value.trim();
      if (url && !/^https:\/\//i.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)/i.test(url)){
        VSUi.toast('The backend address must start with https://', 'error'); return;
      }
      if (/[?&](key|api_?key|token|secret)=/i.test(url)){
        VSUi.toast('Please don\u2019t put an API key in the address — keep keys on your backend.', 'error', 5000); return;
      }
      VSSettings.update({ apiBaseUrl: url, demoMode: $('set-demo-mode').checked });
      updateDemoPill();
      VSUi.toast(VSSettings.isDemoMode() ? 'Saved — still in DEMO MODE (no backend address, or DEMO MODE ticked).' : 'Saved — AI features will now call your backend.','success', 4500);
    });

    // Lists the voices installed on this device — the honest answer to "which languages can Listen speak".
    $('set-check-voices-btn').addEventListener('click', async () => {
      const listEl = $('set-voices-list');
      listEl.textContent = 'Checking…';
      const voices = await VSSpeech.getVoices(3000);
      if (!voices.length){ listEl.innerHTML = '<span class="err-text">No voices reported — this browser may not support reading aloud. Try Chrome or Safari.</span>'; return; }
      const covered = VS_LANGUAGES.filter(l => VSSpeech.hasVoiceFor(l));
      const missing = VS_LANGUAGES.filter(l => !VSSpeech.hasVoiceFor(l));
      const rows = VS_LANGUAGES.map(l => {
        const vs = VSSpeech.voicesFor(l);
        const label = (v) => esc(v.name) + (VSSpeech.voiceGender(v) ? ' (' + VSSpeech.voiceGender(v) + ')' : '');
        return `<div style="padding:4px 0;border-bottom:1px solid var(--border-soft);"><strong>${esc(l)}</strong> — ${vs.length ? vs.map(label).join(', ') : '<span class="err-text">not installed</span>'}</div>`;
      }).join('');
      listEl.innerHTML = `<p class="field-hint">${covered.length} of ${VS_LANGUAGES.length} app languages can be spoken on this device (${voices.length} voices in total).${missing.length ? ' Missing: ' + esc(missing.join(', ')) + '.' : ''}</p><div style="max-height:260px;overflow-y:auto;">${rows}</div><p class="field-hint" style="margin-top:8px;">To add a language: iPhone → Settings → Accessibility → Spoken Content → Voices. Android → Settings → Text-to-speech → install voice data.</p>`;
    });

    /* ---- Backup & Restore ---- */
    const dataStatus = $('set-data-status');
    async function showUsage(){
      const used = await VSStorage.ownUsageBytes();
      $('set-data-usage').textContent = `VoiceStudio is using about ${VSUi.fmtBytes(used)} on this device (${VSProjects.all().length} projects, ${VSProjects.allVoices().length} voices).`;
      const ov = await VSOfflineVoice.storedBytes();
      $('set-ov-usage').textContent = ov ? `Downloaded voices and voice engine: ${VSUi.fmtBytes(ov)}.` : 'No on-device voices downloaded yet.';
      $('set-ov-clear').disabled = !ov;
    }
    $('set-ov-clear').addEventListener('click', async () => {
      if (!confirm('Remove all downloaded on-device voices from this device? Your projects and audio files are not affected. Voices download again the next time you save audio.')) return;
      await VSOfflineVoice.removeAll();
      VSUi.toast('Downloaded voices removed.', 'success');
      showUsage();
    });
    $('set-backup-btn').addEventListener('click', async () => {
      dataStatus.textContent = 'Preparing backup…'; dataStatus.className = 'field-hint';
      try {
        const r = await VSBackup.exportAll();
        dataStatus.textContent = `Backup downloaded: ${r.projects} projects, ${r.voices} voices, ${r.files} audio/text files (${VSUi.fmtBytes(r.bytes)}).`;
        dataStatus.className = 'field-hint success-text';
      } catch (e){ dataStatus.textContent = 'Could not create the backup: ' + (e.message || e); dataStatus.className = 'field-hint err-text'; }
    });
    $('set-restore-file').addEventListener('change', async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      dataStatus.textContent = 'Restoring…'; dataStatus.className = 'field-hint';
      try {
        const r = await VSBackup.importFile(f, { withSettings: $('set-restore-settings').checked });
        dataStatus.textContent = `Restored ${r.projects} projects and ${r.voices} voices (${r.files} files). Items already on this device were left as they were.`;
        dataStatus.className = 'field-hint success-text';
        VSUi.renderDashboard(); VSUi.renderProjectsView(); VSUi.renderVoiceStudioVoices();
        document.dispatchEvent(new CustomEvent('vs:voices-changed'));
        if ($('set-restore-settings').checked){ VSUi.applyTheme(VSSettings.get().theme); updateDemoPill(); }
        showUsage();
      } catch (err){ dataStatus.textContent = err.message || 'Could not restore this file.'; dataStatus.className = 'field-hint err-text'; }
    });

    $('about-show-landing').addEventListener('click', showLanding);
  })();

  /* =========================================================
     HELP
     ========================================================= */
  (function initHelp(){
    const search = $('help-search');
    const items = Array.from(document.querySelectorAll('#help-topics .help-item'));
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      items.forEach(item => {
        const match = !q || item.textContent.toLowerCase().includes(q);
        item.style.display = match ? '' : 'none';
        if (q && match) item.open = true;
      });
    });
  })();

  /* ================= Helpers ================= */
  function showError(el, msg){ el.textContent = msg; el.className = 'field-hint err-text'; }
  function downloadBlobUrl(url, filename){
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ================= PWA: service worker ================= */
  if (navigator.serviceWorker && (location.protocol === 'https:' || location.hostname === 'localhost')){
    const register = () => navigator.serviceWorker.register('service-worker.js').catch(() => {/* offline install is best-effort */});
    if (document.readyState === 'complete') register(); else window.addEventListener('load', register);
  }
});
