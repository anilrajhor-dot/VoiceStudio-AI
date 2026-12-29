/* =========================================================
   VoiceStudio AI — music-engine.js  (v2.0.0)
   A small, rule-based composer that runs entirely on the
   device. It turns Genre + Mood + Tempo + Duration into a real
   instrumental backing track (chords, bass, melody, drums or
   an Indian drone and tabla-style rhythm) and returns raw
   samples that audio.js saves as a WAV file.

   This is NOT an AI model and is labelled that way in the app:
   it replaces v1's DEMO "beep", so Music Studio produces usable
   music with no API key, no internet and no cost. It is
   deterministic: the same settings and seed give the same track.
   ========================================================= */

const VSMusicEngine = (() => {

  const SR = 32000; // mono, 32 kHz keeps phone memory use modest while sounding clean

  function rng(seed){
    let a = (seed >>> 0) || 1;
    return function(){
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function hashString(s){ let h = 2166136261; for (let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  /* ---------------- Style tables ---------------- */
  const MAJOR = [0,2,4,5,7,9,11], MINOR = [0,2,3,5,7,8,10];
  const MOODS = {
    Happy:        { scale:MAJOR, progs:[[0,4,5,3],[0,3,4,3]] },
    Energetic:    { scale:MAJOR, progs:[[0,4,5,3],[5,3,0,4]] },
    Motivational: { scale:MAJOR, progs:[[0,4,5,3],[3,4,0,0]] },
    Inspirational:{ scale:MAJOR, progs:[[3,4,5,0],[0,5,3,4]] },
    Peaceful:     { scale:MAJOR, progs:[[0,3,0,4],[0,5,3,0]] },
    Romantic:     { scale:MAJOR, progs:[[0,5,1,4],[0,2,3,4]] },
    Sad:          { scale:MINOR, progs:[[0,5,2,6],[0,3,5,4]] },
    Dramatic:     { scale:MINOR, progs:[[0,5,6,4],[0,6,5,4]] },
    Mystical:     { scale:MINOR, progs:[[0,6,0,5],[0,3,0,6]] }
  };
  // drums: 0 none, 1 soft, 2 full, 3 tabla-style. pad/lead: timbre names used below.
  const GENRES = {
    'Pop':            { drums:2, bass:1, pad:'pad',  lead:'pluck', density:0.7 },
    'Rock':           { drums:2, bass:2, pad:'saw',  lead:'saw',   density:0.6 },
    'Classical':      { drums:0, bass:1, pad:'pad',  lead:'piano', density:0.8, arp:true },
    'Folk':           { drums:1, bass:1, pad:'pluck',lead:'pluck', density:0.6, arp:true },
    'Indian':         { drums:3, bass:0, pad:'drone',lead:'pluck', density:0.7, raga:true },
    'Bollywood-style':{ drums:3, bass:1, pad:'pad',  lead:'pluck', density:0.8, raga:true },
    'Electronic':     { drums:2, bass:2, pad:'saw',  lead:'square',density:0.8, arp:true },
    'Jazz':           { drums:1, bass:1, pad:'piano',lead:'piano', density:0.5, swing:true, sevenths:true },
    'Blues':          { drums:1, bass:1, pad:'piano',lead:'saw',   density:0.5, swing:true, blues:true },
    'Ambient':        { drums:0, bass:0, pad:'pad',  lead:'sine',  density:0.25 },
    'Meditation':     { drums:0, bass:0, pad:'drone',lead:'sine',  density:0.15, raga:true },
    'Devotional':     { drums:3, bass:0, pad:'drone',lead:'sine',  density:0.45, raga:true },
    'Instrumental':   { drums:1, bass:1, pad:'pad',  lead:'pluck', density:0.6 },
    'Cinematic':      { drums:1, bass:2, pad:'saw',  lead:'pad',   density:0.4 },
    "Children's":     { drums:1, bass:1, pad:'pluck',lead:'square',density:0.8 }
  };

  /* ---------------- Voices (all write into one Float32Array) ---------------- */
  function wave(type, ph){
    const s = Math.sin(ph);
    switch (type){
      case 'sine': return s;
      case 'square': return Math.tanh(4 * s) * 0.6;
      case 'saw': return s - Math.sin(2*ph)/2 + Math.sin(3*ph)/3 - Math.sin(4*ph)/4 + Math.sin(5*ph)/5;
      case 'pad': return 0.7*s + 0.2*Math.sin(2*ph) + 0.1*Math.sin(3*ph);
      case 'piano': return s + 0.45*Math.sin(2*ph) + 0.2*Math.sin(3*ph) + 0.08*Math.sin(5*ph);
      case 'pluck': return s + 0.5*Math.sin(2*ph) + 0.25*Math.sin(3*ph);
      default: return s;
    }
  }
  /* Wavetables: one lookup per sample instead of several Math.sin calls (about 8x faster on phones). */
  const TABLE_SIZE = 4096, TABLE_MASK = TABLE_SIZE - 1;
  const TABLES = {};
  function table(type){
    if (!TABLES[type]){
      const t = new Float32Array(TABLE_SIZE);
      for (let i = 0; i < TABLE_SIZE; i++) t[i] = wave(type, 2 * Math.PI * i / TABLE_SIZE);
      TABLES[type] = t;
    }
    return TABLES[type];
  }
  function addNote(buf, startSec, durSec, freq, amp, type, opts = {}){
    const start = Math.max(0, Math.floor(startSec * SR));
    const decayed = type === 'pluck' || type === 'piano';
    const release = opts.release != null ? opts.release : (decayed ? 0.25 : 0.35);
    const attack = Math.max(1, Math.floor((opts.attack != null ? opts.attack : (decayed ? 0.004 : 0.06)) * SR));
    const total = Math.floor((durSec + release) * SR);
    const end = Math.min(buf.length, start + total);
    const tab = table(type);
    const inc = freq * TABLE_SIZE / SR;
    const inc2 = opts.detune ? inc * 1.004 : 0;
    const decayMul = decayed ? Math.exp(-(opts.decay || 2.6) / SR) : 1;
    const sustainEnd = Math.floor(durSec * SR);
    const relLen = Math.max(1, Math.floor(release * SR));
    let ph = 0, ph2 = 0, dec = 1;
    for (let i = start, k = 0; i < end; i++, k++){
      let env = k < attack ? k / attack : 1;
      env *= dec; dec *= decayMul;
      if (k > sustainEnd){ const r = 1 - (k - sustainEnd) / relLen; if (r <= 0) break; env *= r; }
      let v = tab[ph & TABLE_MASK];
      if (inc2){ v = 0.6 * v + 0.4 * tab[ph2 & TABLE_MASK]; ph2 += inc2; }
      buf[i] += v * env * amp;
      ph += inc;
    }
  }
  const SINE = () => table('sine');
  function addKick(buf, t, amp){
    const s = Math.floor(t * SR), n = Math.floor(0.32 * SR), tab = SINE();
    const envMul = Math.exp(-9 / SR), sweepMul = Math.exp(-30 / SR);
    let ph = 0, env = 1, sweep = 1;
    for (let k = 0; k < n && s + k < buf.length; k++){
      ph += (45 + 85 * sweep) * TABLE_SIZE / SR; sweep *= sweepMul;
      buf[s + k] += tab[ph & TABLE_MASK] * env * amp; env *= envMul;
    }
  }
  function addNoiseHit(buf, t, amp, decay, rand, tone){
    const s = Math.floor(t * SR), n = Math.floor(Math.min(0.4, 6 / decay) * SR), tab = SINE();
    const envMul = Math.exp(-decay / SR), toneMul = Math.exp(-decay * 0.8 / SR);
    const inc = tone ? tone * TABLE_SIZE / SR : 0;
    let prev = 0, ph = 0, env = 1, tenv = 1;
    for (let k = 0; k < n && s + k < buf.length; k++){
      const white = rand() * 2 - 1;
      const hp = white - prev; prev = white; // crude high-pass for crisp hats
      let v = (tone ? white : hp) * env;
      if (tone){ ph += inc; v = 0.55 * v + 0.6 * tab[ph & TABLE_MASK] * tenv; tenv *= toneMul; }
      env *= envMul;
      buf[s + k] += v * amp;
    }
  }
  function addTabla(buf, t, amp, kind){
    // 'ge' = low bending bass stroke, 'na' = bright ringing stroke
    const s = Math.floor(t * SR), n = Math.floor((kind === 'ge' ? 0.45 : 0.3) * SR), tab = SINE();
    const envMul = Math.exp(-(kind === 'ge' ? 6 : 14) / SR), bendMul = Math.exp(-(kind === 'ge' ? 7 : 20) / SR);
    let ph = 0, ph2 = 0, env = 1, bend = 1;
    for (let k = 0; k < n && s + k < buf.length; k++){
      const f = kind === 'ge' ? 85 + 40 * bend : 360 * (1 + 0.04 * bend);
      bend *= bendMul;
      const inc = f * TABLE_SIZE / SR;
      ph += inc;
      let v = tab[ph & TABLE_MASK];
      if (kind !== 'ge'){ ph2 += inc * 2.7; v += 0.4 * tab[ph2 & TABLE_MASK]; }
      buf[s + k] += v * env * amp; env *= envMul;
    }
  }

  /* ---------------- Composer ---------------- */
  /**
   * @param {object} o { genre, mood, tempo (BPM), durationSec, seed (string or number) }
   * @returns {{ sampleRate:number, channels:Float32Array[], meta:object }}
   */
  function renderTrack(o = {}){
    const g = GENRES[o.genre] || GENRES.Instrumental;
    const m = MOODS[o.mood] || MOODS.Happy;
    const tempo = Math.max(50, Math.min(180, Number(o.tempo) || 100));
    const duration = Math.max(10, Math.min(180, Number(o.durationSec) || 60));
    const seedNum = typeof o.seed === 'number' ? o.seed : hashString(String(o.seed || '') + '|' + o.genre + '|' + o.mood + '|' + tempo);
    const rand = rng(seedNum);
    const buf = new Float32Array(Math.ceil(duration * SR));

    const beat = 60 / tempo;
    const bar = beat * 4;
    const root = 48 + [0,2,4,5,7,9][Math.floor(rand() * 6)]; // C3..A3
    const scale = g.blues ? [0,3,5,6,7,10,12] : m.scale;
    const prog = m.progs[Math.floor(rand() * m.progs.length)];
    const degreeNote = (deg, octave = 0) => {
      const n = scale.length;
      const d = ((deg % n) + n) % n;
      return root + scale[d] + 12 * (Math.floor(deg / n) + octave);
    };
    const swing = g.swing ? 0.16 * beat : 0;
    const bars = Math.ceil(duration / bar);

    // Pentatonic-style melody pool (avoids clashing notes)
    const melodyDegrees = m.scale === MAJOR ? [0,1,2,4,5] : [0,2,3,4,6];
    let melodyPos = 2;

    for (let b = 0; b < bars; b++){
      const t0 = b * bar;
      if (t0 >= duration) break;
      const chordDeg = prog[b % prog.length];
      const triad = [degreeNote(chordDeg), degreeNote(chordDeg + 2), degreeNote(chordDeg + 4)];
      if (g.sevenths) triad.push(degreeNote(chordDeg + 6));
      const section = Math.floor(b / 4) % 4;      // simple A/B shape: intensity rises and falls
      const lift = section === 2 ? 1.15 : section === 3 ? 0.9 : 1;

      /* Chords / pad / drone */
      if (g.pad === 'drone'){
        if (b % 2 === 0){
          [root - 12, root - 5, root].forEach((n, i) => addNote(buf, t0, bar * 2 - 0.05, midiHz(n), [0.12,0.08,0.06][i], 'pad', { attack:0.8, release:0.8, detune:true }));
        }
      } else if (g.arp){
        const step = beat / 2;
        for (let s = 0; s < 8; s++){
          const n = triad[s % triad.length] + (s >= 4 ? 12 : 0);
          addNote(buf, t0 + s * step + (s % 2 ? swing : 0), step * 0.95, midiHz(n), 0.07 * lift, g.pad === 'saw' ? 'pluck' : g.pad, { decay: 4 });
        }
      } else {
        triad.forEach(n => addNote(buf, t0, bar - 0.04, midiHz(n), 0.055 * lift, g.pad, { detune: g.pad === 'pad' || g.pad === 'saw' }));
      }
      if (g.raga && g.pad !== 'drone'){
        addNote(buf, t0, bar - 0.05, midiHz(root - 12), 0.05, 'pad', { attack:0.5, release:0.6 });
      }

      /* Bass */
      if (g.bass){
        const bn = degreeNote(chordDeg, -1);
        const hits = g.bass === 2 ? [0,1,2,3] : [0,2];
        hits.forEach(h => addNote(buf, t0 + h * beat + (h % 2 ? swing : 0), beat * (g.bass === 2 ? 0.9 : 1.8), midiHz(bn), 0.16, g.bass === 2 ? 'saw' : 'sine', { attack:0.01, release:0.08 }));
      }

      /* Melody (skips the first bar so tracks open gently) */
      if (b > 0 && rand() < 0.92){
        const stepLen = g.density > 0.6 ? beat / 2 : beat;
        const steps = Math.round(bar / stepLen);
        for (let s = 0; s < steps; s++){
          if (rand() > g.density) continue;
          melodyPos += Math.floor(rand() * 3) - 1;
          if (melodyPos < 0) melodyPos = 1; if (melodyPos > 9) melodyPos = 8;
          const oct = Math.floor(melodyPos / melodyDegrees.length);
          const deg = melodyDegrees[melodyPos % melodyDegrees.length];
          let note = degreeNote(deg, 1 + oct);
          if (s === 0) note = triad[Math.floor(rand() * triad.length)] + 12; // land on a chord tone
          const len = stepLen * (rand() < 0.3 ? 2 : 1) * 0.92;
          addNote(buf, t0 + s * stepLen + (s % 2 ? swing : 0), len, midiHz(note), 0.085 * lift, g.lead, { decay: 3 });
        }
      }

      /* Rhythm */
      if (g.drums === 1 || g.drums === 2){
        for (let q = 0; q < 4; q++){
          const t = t0 + q * beat;
          if (q === 0 || (g.drums === 2 && q === 2)) addKick(buf, t, g.drums === 2 ? 0.55 : 0.35);
          if (q === 1 || q === 3) addNoiseHit(buf, t, g.drums === 2 ? 0.22 : 0.12, 18, rand, 190);
          const hatN = g.drums === 2 ? 2 : 1;
          for (let h = 0; h < hatN; h++) addNoiseHit(buf, t + h * beat / 2 + (h ? swing : 0), 0.06, 70, rand, 0);
        }
      } else if (g.drums === 3){
        // A gentle 8-beat (Keherwa-like) pattern: Dha Ge Na Ti | Na Ka Dhi Na
        const pat = ['ge','na','na','ge','na','na','ge','na'];
        for (let s = 0; s < 8; s++){
          addTabla(buf, t0 + s * beat / 2, s === 0 ? 0.32 : 0.2, pat[s]);
        }
      }
    }

    /* Master: fade in/out, gentle saturation, normalise */
    const fadeIn = Math.min(SR * 0.6, buf.length / 4), fadeOut = Math.min(SR * 2.5, buf.length / 3);
    let peak = 0;
    for (let i = 0; i < buf.length; i++){
      let x = buf[i] * 1.2;
      if (x > 3) x = 3; else if (x < -3) x = -3;
      let v = x * (27 + x * x) / (27 + 9 * x * x); // fast tanh-like soft saturation
      if (i < fadeIn) v *= i / fadeIn;
      if (i > buf.length - fadeOut) v *= (buf.length - i) / fadeOut;
      buf[i] = v;
      const a = Math.abs(v); if (a > peak) peak = a;
    }
    if (peak > 0){ const k = 0.89 / peak; for (let i = 0; i < buf.length; i++) buf[i] *= k; }

    return { sampleRate: SR, channels: [buf], meta: { genre: o.genre, mood: o.mood, tempo, durationSec: duration, key: root, seed: seedNum } };
  }

  return { renderTrack, GENRES, MOODS, SR };
})();
