/* =========================================================
   VoiceStudio AI — audio.js  (v2.0.0)
   Web Audio API helpers: waveform bar rendering (live from a
   MediaStream, or decorative for generated/placeholder audio),
   a reusable <audio> element + .player UI binder, and small
   formatting utilities used across every module.
   ========================================================= */

const VSAudio = (() => {

  function fmtTime(sec){
    if (!isFinite(sec) || sec < 0) sec = 0;
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2,'0')}`;
  }

  /** Fill a .waveform container with N bars at random-ish heights (decorative, seeded by a string so the same content looks the same). */
  function renderStaticWaveform(container, opts = {}){
    if (!container) return;
    const bars = opts.bars || 64;
    const seed = opts.seed || String(Math.random());
    let h = 0; for (let i=0;i<seed.length;i++) h = (h*31 + seed.charCodeAt(i)) >>> 0;
    const rand = () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296; };
    container.innerHTML = '';
    for (let i=0;i<bars;i++){
      const bar = document.createElement('span');
      const t = i / bars;
      const envelope = Math.sin(t * Math.PI); // taper at both ends like a real clip
      const height = Math.max(3, Math.round((0.25 + rand()*0.75) * envelope * 48));
      bar.style.height = height + 'px';
      container.appendChild(bar);
    }
  }

  /** Live waveform driven by an AnalyserNode while recording. Returns a stop() function. */
  function attachLiveWaveform(container, stream, opts = {}){
    if (!container || !stream) return () => {};
    const bars = opts.bars || 48;
    container.innerHTML = '';
    container.classList.add('recording');
    const els = [];
    for (let i=0;i<bars;i++){
      const el = document.createElement('span');
      el.style.height = '4px';
      container.appendChild(el);
      els.push(el);
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    let raf = null;
    function tick(){
      analyser.getByteFrequencyData(data);
      const step = Math.floor(data.length / bars) || 1;
      for (let i=0;i<bars;i++){
        const v = data[i*step] || 0;
        els[i].style.height = Math.max(4, Math.round((v/255)*48)) + 'px';
      }
      raf = requestAnimationFrame(tick);
    }
    tick();
    return function stop(){
      if (raf) cancelAnimationFrame(raf);
      container.classList.remove('recording');
      try { src.disconnect(); analyser.disconnect(); ctx.close(); } catch(e){}
    };
  }

  /**
   * Wire a `.player` block (play button + track + time labels) to an
   * HTMLAudioElement. Works for recorded blobs, uploaded files, or any
   * object URL. Returns a controller with load/destroy.
   */
  function bindPlayer(playerEl, { onEnded } = {}){
    if (!playerEl) return null;
    const playBtn = playerEl.querySelector('.player-play');
    const track = playerEl.querySelector('.player-track');
    const fill = track ? track.querySelector('span') : null;
    const times = playerEl.querySelectorAll('.player-times span');
    const audio = new Audio();
    audio.preload = 'metadata';
    // v2.0.0: a player can also hold a "spoken" result (read aloud by the device voice).
    let mode = 'audio', speechSpec = null, speaking = false;

    function setPlayIcon(playing){
      if (!playBtn) return;
      playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
      playBtn.innerHTML = playing
        ? '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
    }
    setPlayIcon(false);

    function updateProgress(){
      if (mode !== 'audio') return;
      if (!audio.duration || !isFinite(audio.duration)) return;
      const pct = (audio.currentTime / audio.duration) * 100;
      if (fill) fill.style.width = pct + '%';
      if (times.length === 2){
        times[0].textContent = fmtTime(audio.currentTime);
        times[1].textContent = fmtTime(audio.duration);
      }
    }

    function speakNow(){
      if (typeof VSSpeech === 'undefined' || !speechSpec) return;
      const ok = VSSpeech.speak(Object.assign({}, speechSpec, {
        onProgress: (i, n) => { if (fill) fill.style.width = Math.round((i / n) * 100) + '%'; if (times.length === 2) times[0].textContent = (i + 1) + ' / ' + n; },
        onEnd: () => { speaking = false; setPlayIcon(false); if (fill) fill.style.width = '100%'; onEnded && onEnded(); },
        onStop: () => { speaking = false; setPlayIcon(false); }
      }));
      if (ok){ speaking = true; setPlayIcon(true); }
    }

    playBtn && playBtn.addEventListener('click', () => {
      if (mode === 'speech'){
        if (speaking){ VSSpeech.stop(); speaking = false; setPlayIcon(false); } else speakNow();
        return;
      }
      if (!audio.src) return;
      if (audio.paused) audio.play().catch(()=>{}); else audio.pause();
    });
    audio.addEventListener('play', () => setPlayIcon(true));
    audio.addEventListener('pause', () => setPlayIcon(false));
    audio.addEventListener('timeupdate', updateProgress);
    audio.addEventListener('loadedmetadata', updateProgress);
    audio.addEventListener('ended', () => { setPlayIcon(false); onEnded && onEnded(); });
    track && track.addEventListener('click', (e) => {
      if (mode !== 'audio' || !audio.duration) return;
      const rect = track.getBoundingClientRect();
      const pct = (e.clientX - rect.left) / rect.width;
      audio.currentTime = pct * audio.duration;
    });

    return {
      audio,
      load(srcUrl){
        if (speaking && typeof VSSpeech !== 'undefined') VSSpeech.stop();
        mode = 'audio'; speechSpec = null; speaking = false;
        audio.src = srcUrl;
        setPlayIcon(false);
        if (fill) fill.style.width = '0%';
        if (times.length === 2){ times[0].textContent='0:00'; times[1].textContent='0:00'; }
      },
      /** Show a spoken result: Play reads it aloud with the device voice. */
      loadSpeech(spec){
        audio.pause(); audio.removeAttribute('src');
        mode = 'speech'; speechSpec = spec; speaking = false;
        setPlayIcon(false);
        if (fill) fill.style.width = '0%';
        if (times.length === 2){
          const est = typeof VSSpeech !== 'undefined' ? VSSpeech.estimateSeconds((spec.parts || [spec]).map(p => p.text).join(' '), spec.rate || 1) : 0;
          times[0].textContent = 'Device voice'; times[1].textContent = '≈ ' + fmtTime(est);
        }
      },
      playSpeech(){ if (mode === 'speech') speakNow(); },
      getMode(){ return mode; },
      setSpeed(rate){ audio.playbackRate = rate; },
      play(){ if (mode === 'speech') speakNow(); else audio.play().catch(()=>{}); },
      pause(){ audio.pause(); },
      destroy(){ audio.pause(); audio.src=''; }
    };
  }

  /** Estimate a rough "audio quality" label from recorded blob size vs. duration (demo heuristic, not a real analyzer). */
  function estimateQuality(durationSec, blobBytes){
    if (!durationSec) return '—';
    const kbps = (blobBytes * 8 / 1024) / durationSec;
    if (kbps > 96) return 'Good';
    if (kbps > 40) return 'Fair';
    return 'Low — try a quieter room';
  }

  /**
   * Render a short placeholder tone to a real WAV Blob using an
   * OfflineAudioContext. Used ONLY for DEMO MODE outputs (TTS,
   * dubbing, podcast, audiobook, music, character voices) when no
   * AI provider is connected, so the player has real, playable audio
   * rather than a fake "success" with nothing behind it. The UI must
   * always label this clearly as DEMO MODE, never as real AI output.
   */
  async function synthesizePlaceholderTone(durationSec = 2, { freq = 220, variant = 0 } = {}){
    durationSec = Math.min(Math.max(durationSec, 0.6), 12); // keep demo clips short
    const sampleRate = 44100;
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const ctx = new OfflineCtx(1, Math.ceil(sampleRate * durationSec), sampleRate);
    const notes = [freq, freq*1.25, freq*1.5, freq*1.125];
    let t = 0;
    const step = durationSec / notes.length;
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = variant % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.04);
      gain.gain.setValueAtTime(0.18, t + step - 0.08);
      gain.gain.linearRampToValueAtTime(0, t + step);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t); osc.stop(t + step);
      t += step;
    });
    const rendered = await ctx.startRendering();
    return audioBufferToWavBlob(rendered);
  }

  function audioBufferToWavBlob(buffer){
    const numCh = buffer.numberOfChannels;
    const len = buffer.length * numCh * 2 + 44;
    const arrBuf = new ArrayBuffer(len);
    const view = new DataView(arrBuf);
    const writeStr = (o,s) => { for (let i=0;i<s.length;i++) view.setUint8(o+i, s.charCodeAt(i)); };
    writeStr(0,'RIFF'); view.setUint32(4, len-8, true); writeStr(8,'WAVE');
    writeStr(12,'fmt '); view.setUint32(16,16,true); view.setUint16(20,1,true);
    view.setUint16(22,numCh,true); view.setUint32(24,buffer.sampleRate,true);
    view.setUint32(28,buffer.sampleRate*numCh*2,true); view.setUint16(32,numCh*2,true); view.setUint16(34,16,true);
    writeStr(36,'data'); view.setUint32(40, len-44, true);
    let offset = 44;
    const chData = []; for (let c=0;c<numCh;c++) chData.push(buffer.getChannelData(c));
    for (let i=0;i<buffer.length;i++){
      for (let c=0;c<numCh;c++){
        let s = Math.max(-1, Math.min(1, chData[c][i]));
        view.setInt16(offset, s < 0 ? s*0x8000 : s*0x7FFF, true);
        offset += 2;
      }
    }
    return new Blob([arrBuf], { type:'audio/wav' });
  }

  /* ---------------------------------------------------------
     REAL audio-editing primitives (genuine Web Audio API
     processing, entirely client-side, no backend/provider
     needed). Used by the Audio Editor for Trim / Fade / Export
     so those buttons do real work instead of a fake "applied".
     --------------------------------------------------------- */

  function bufferDuration(buffer){ return buffer ? buffer.length / buffer.sampleRate : 0; }

  /** Decode any uploaded/recorded audio Blob into a real, editable AudioBuffer. */
  async function decodeAudioFile(blob){
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const arrBuf = await blob.arrayBuffer();
    try {
      // Callback form as well as the promise form, so older iPhone Safari (webkitAudioContext) also works.
      return await new Promise((resolve, reject) => {
        const p = ctx.decodeAudioData(arrBuf.slice(0), resolve, reject);
        if (p && typeof p.then === 'function') p.then(resolve, reject);
      });
    } finally {
      try { ctx.close(); } catch(e){}
    }
  }

  /** Auto-trim near-silent leading/trailing audio (real amplitude analysis, no UI selection needed). */
  function trimSilence(buffer, thresholdRatio = 0.02){
    const ch0 = buffer.getChannelData(0);
    const n = ch0.length;
    let start = 0, end = n - 1;
    while (start < n && Math.abs(ch0[start]) < thresholdRatio) start++;
    while (end > start && Math.abs(ch0[end]) < thresholdRatio) end--;
    if (end <= start) return buffer; // entirely silent — nothing safe to trim
    const newLen = end - start + 1;
    const AudioCtxCls = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const offline = new AudioCtxCls(buffer.numberOfChannels, newLen, buffer.sampleRate);
    const trimmed = offline.createBuffer(buffer.numberOfChannels, newLen, buffer.sampleRate);
    for (let c = 0; c < buffer.numberOfChannels; c++){
      trimmed.getChannelData(c).set(buffer.getChannelData(c).subarray(start, end + 1));
    }
    return trimmed;
  }

  /** Apply a real linear fade-in and/or fade-out envelope, mutating the buffer's samples directly. */
  function applyFades(buffer, { fadeInSec = 0, fadeOutSec = 0 } = {}){
    const sr = buffer.sampleRate;
    const fadeInSamples = Math.min(buffer.length, Math.round(fadeInSec * sr));
    const fadeOutSamples = Math.min(buffer.length, Math.round(fadeOutSec * sr));
    for (let c = 0; c < buffer.numberOfChannels; c++){
      const data = buffer.getChannelData(c);
      for (let i = 0; i < fadeInSamples; i++){
        data[i] *= i / fadeInSamples;
      }
      for (let i = 0; i < fadeOutSamples; i++){
        const idx = buffer.length - 1 - i;
        data[idx] *= i / fadeOutSamples;
      }
    }
    return buffer;
  }

  /* ---------------------------------------------------------
     v2.0.0 — editing on plain sample data.
     Every edit below works on { sampleRate, channels:[Float32Array] }
     and returns NEW data (nothing is changed in place), so Undo and
     Redo always restore exactly what was there before. v1's Fade
     changed the saved Undo copy too, so Undo after a fade did nothing.
     --------------------------------------------------------- */
  function bufferToData(buffer){
    const channels = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(new Float32Array(buffer.getChannelData(c)));
    return { sampleRate: buffer.sampleRate, channels };
  }
  function dataLength(d){ return d && d.channels[0] ? d.channels[0].length : 0; }
  function dataDuration(d){ return d ? dataLength(d) / d.sampleRate : 0; }
  /** Wraps data so it looks like an AudioBuffer to audioBufferToWavBlob. */
  function dataLike(d){
    return { numberOfChannels: d.channels.length, length: dataLength(d), sampleRate: d.sampleRate, getChannelData: (c) => d.channels[c] };
  }
  function wavBlobFromData(d){ return audioBufferToWavBlob(dataLike(d)); }
  async function decodeToData(blob){ return bufferToData(await decodeAudioFile(blob)); }
  function cloneData(d){ return { sampleRate: d.sampleRate, channels: d.channels.map(ch => new Float32Array(ch)) }; }
  function idx(d, sec){ return Math.max(0, Math.min(dataLength(d), Math.round(sec * d.sampleRate))); }

  /** Keep only [startSec, endSec). */
  function sliceData(d, startSec, endSec){
    const a = idx(d, startSec), b = Math.max(a, idx(d, endSec));
    return { sampleRate: d.sampleRate, channels: d.channels.map(ch => ch.slice(a, b)) };
  }
  /** Delete [startSec, endSec) and close the gap, with a 5 ms crossfade so there is no click. */
  function removeRange(d, startSec, endSec){
    const a = idx(d, startSec), b = Math.max(a, idx(d, endSec));
    const n = dataLength(d), outLen = n - (b - a);
    const xf = Math.min(Math.round(d.sampleRate * 0.005), a, n - b);
    return { sampleRate: d.sampleRate, channels: d.channels.map(ch => {
      const out = new Float32Array(outLen);
      out.set(ch.subarray(0, a), 0);
      out.set(ch.subarray(b), a);
      for (let i = 0; i < xf; i++){ const t = i / xf; out[a - xf + i] = ch[a - xf + i] * (1 - t) + ch[b - xf + i] * t; }
      return out;
    }) };
  }
  function splitAt(d, sec){ return [sliceData(d, 0, sec), sliceData(d, sec, dataDuration(d))]; }

  function resampleData(d, rate){
    if (!d || d.sampleRate === rate) return d;
    const ratio = d.sampleRate / rate;
    const outLen = Math.max(1, Math.round(dataLength(d) / ratio));
    return { sampleRate: rate, channels: d.channels.map(ch => {
      const out = new Float32Array(outLen);
      for (let i = 0; i < outLen; i++){
        const pos = i * ratio, i0 = Math.floor(pos), i1 = Math.min(ch.length - 1, i0 + 1), f = pos - i0;
        out[i] = (ch[i0] || 0) * (1 - f) + (ch[i1] || 0) * f;
      }
      return out;
    }) };
  }
  /** Match b's sample rate and channel count to a's. */
  function conform(a, b){
    let r = resampleData(b, a.sampleRate);
    const want = a.channels.length;
    if (r.channels.length === want) return r;
    if (want === 1){
      const m = new Float32Array(r.channels[0].length);
      r.channels.forEach(ch => { for (let i = 0; i < m.length; i++) m[i] += ch[i] / r.channels.length; });
      return { sampleRate: r.sampleRate, channels: [m] };
    }
    const chans = []; for (let c = 0; c < want; c++) chans.push(new Float32Array(r.channels[Math.min(c, r.channels.length - 1)]));
    return { sampleRate: r.sampleRate, channels: chans };
  }
  /** Append b after a (Merge). */
  function concatData(a, b){
    const bb = conform(a, b);
    return { sampleRate: a.sampleRate, channels: a.channels.map((ch, c) => {
      const out = new Float32Array(ch.length + bb.channels[c].length);
      out.set(ch, 0); out.set(bb.channels[c], ch.length);
      return out;
    }) };
  }
  /** Mix background under the voice at `gain` (0..1), looping the background if it is shorter. */
  function mixData(base, bg, gain = 0.25, loop = true){
    const bb = conform(base, bg);
    const bl = bb.channels[0].length;
    const fade = Math.max(1, Math.min(Math.round(base.sampleRate * 1.5), Math.floor(dataLength(base) / 4)));
    return { sampleRate: base.sampleRate, channels: base.channels.map((ch, c) => {
      const out = new Float32Array(ch);
      const src = bb.channels[c];
      for (let i = 0; i < out.length; i++){
        if (!loop && i >= bl) break;
        let g = gain;
        if (i > out.length - fade) g *= (out.length - i) / fade; // background fades out with the clip
        out[i] = Math.max(-1, Math.min(1, out[i] + src[i % bl] * g));
      }
      return out;
    }) };
  }
  function peakOf(d){ let p = 0; d.channels.forEach(ch => { for (let i = 0; i < ch.length; i++){ const a = Math.abs(ch[i]); if (a > p) p = a; } }); return p; }
  function normalizeData(d, target = 0.95){
    const p = peakOf(d);
    if (!p) return cloneData(d);
    const k = target / p;
    return { sampleRate: d.sampleRate, channels: d.channels.map(ch => ch.map(v => v * k)) };
  }
  function gainData(d, gain){ return { sampleRate: d.sampleRate, channels: d.channels.map(ch => ch.map(v => Math.max(-1, Math.min(1, v * gain)))) }; }
  function fadeData(d, { fadeInSec = 0, fadeOutSec = 0 } = {}){
    const out = cloneData(d);
    applyFades(dataLike(out), { fadeInSec, fadeOutSec });
    return out;
  }
  /** Trim leading/trailing near-silence, measured relative to the loudest point (works for quiet recordings too). */
  function trimSilenceData(d, ratio = 0.03){
    const p = peakOf(d); if (!p) return cloneData(d);
    const thr = Math.max(0.002, p * ratio);
    const n = dataLength(d);
    const loud = (i) => d.channels.some(ch => Math.abs(ch[i]) >= thr);
    let a = 0, b = n - 1;
    while (a < n && !loud(a)) a++;
    while (b > a && !loud(b)) b--;
    if (b <= a) return cloneData(d);
    const pad = Math.round(d.sampleRate * 0.05); // keep 50 ms so words are not clipped
    return sliceData(d, Math.max(0, a - pad) / d.sampleRate, Math.min(n, b + 1 + pad) / d.sampleRate);
  }
  /**
   * Basic noise reduction, honestly labelled as basic: an 80 Hz high-pass removes rumble/hum,
   * then a smooth noise gate lowers the quiet parts between words (hiss, fan, room tone).
   */
  function reduceNoiseData(d){
    const sr = d.sampleRate;
    const rc = 1 / (2 * Math.PI * 80), dt = 1 / sr, alpha = rc / (rc + dt);
    const hp = d.channels.map(ch => {
      const out = new Float32Array(ch.length);
      let prevX = 0, prevY = 0;
      for (let i = 0; i < ch.length; i++){ const y = alpha * (prevY + ch[i] - prevX); out[i] = y; prevX = ch[i]; prevY = y; }
      return out;
    });
    const win = Math.max(1, Math.round(sr * 0.02));
    const n = hp[0].length, frames = Math.ceil(n / win);
    const rms = new Float32Array(frames);
    for (let f = 0; f < frames; f++){
      let s = 0, cnt = 0;
      for (let i = f * win; i < Math.min(n, (f + 1) * win); i++){ hp.forEach(ch => { s += ch[i] * ch[i]; cnt++; }); }
      rms[f] = Math.sqrt(s / Math.max(1, cnt));
    }
    const sorted = Array.from(rms).sort((a, b) => a - b);
    const floor = sorted[Math.floor(sorted.length * 0.1)] || 0;
    const thr = Math.max(floor * 3, 0.004);
    const target = new Float32Array(frames);
    for (let f = 0; f < frames; f++) target[f] = rms[f] > thr ? 1 : 0.12;
    // hold open briefly after speech so word endings are not cut
    for (let f = 1; f < frames; f++) if (target[f] < 1 && (target[f-1] === 1 || (f > 1 && target[f-2] === 1))) target[f] = Math.max(target[f], 0.6);
    let g = target[0];
    const atk = 1 - Math.exp(-1 / (sr * 0.005)), rel = 1 - Math.exp(-1 / (sr * 0.08));
    const gains = new Float32Array(n);
    for (let i = 0; i < n; i++){ const t = target[Math.floor(i / win)]; g += (t - g) * (t > g ? atk : rel); gains[i] = g; }
    return { sampleRate: sr, channels: hp.map(ch => { for (let i = 0; i < n; i++) ch[i] *= gains[i]; return ch; }) };
  }
  /** Peaks for drawing a real waveform of the clip. */
  function peaks(d, bars = 60){
    const ch = d.channels[0], n = ch.length, step = Math.max(1, Math.floor(n / bars));
    const out = [];
    for (let i = 0; i < bars; i++){ let p = 0; for (let j = i * step; j < Math.min(n, (i + 1) * step); j++){ const a = Math.abs(ch[j]); if (a > p) p = a; } out.push(p); }
    return out;
  }

  /** File extension that matches a recording's real type (iPhone records audio/mp4, not WebM). */
  function extForMime(type){
    type = String(type || '').toLowerCase();
    if (type.includes('webm')) return 'webm';
    if (type.includes('mp4') || type.includes('m4a') || type.includes('aac')) return 'm4a';
    if (type.includes('ogg')) return 'ogg';
    if (type.includes('wav')) return 'wav';
    if (type.includes('mpeg') || type.includes('mp3')) return 'mp3';
    return 'webm';
  }

  return { fmtTime, renderStaticWaveform, attachLiveWaveform, bindPlayer, estimateQuality, synthesizePlaceholderTone,
    decodeAudioFile, trimSilence, applyFades, audioBufferToWavBlob, bufferDuration,
    bufferToData, dataLike, dataDuration, dataLength, wavBlobFromData, decodeToData, cloneData, sliceData, removeRange,
    splitAt, resampleData, concatData, mixData, normalizeData, gainData, fadeData, trimSilenceData, reduceNoiseData,
    peaks, peakOf, extForMime };
})();
