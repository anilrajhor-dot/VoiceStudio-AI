/* =========================================================
   VoiceStudio AI — music-service.js  (v2.0.0)
   generateMusic() and generateLyrics(). Demo output is never
   labelled royalty-free or commercially clear — that claim
   depends entirely on whichever provider is actually connected.
   ========================================================= */

const VSMusicService = (() => {

  async function generateMusic(opts){
    return VSApiClient.run({
      path: '/music',
      payload: opts,
      // v2.0.0: DEMO MODE composes a real instrumental backing track on the device
      // (music-engine.js — rule-based, not AI) instead of a 12-second beep.
      simulate: async () => {
        await new Promise(r => setTimeout(r, 30)); // let the "Composing…" message paint first
        const track = VSMusicEngine.renderTrack({
          genre: opts.genre, mood: opts.mood, tempo: opts.tempo, durationSec: opts.duration,
          seed: (opts.description || '') + '|' + (opts.variation || 0)
        });
        const blob = VSAudio.wavBlobFromData(track);
        return {
          audioUrl: URL.createObjectURL(blob), blob, durationSec: track.meta.durationSec, offline: true,
          licenseNote: 'Composed on your device by VoiceStudio\u2019s built-in rule-based composer (not an AI service).'
        };
      },
      minDelay: 50, maxDelay: 120
    });
  }

  async function generateLyrics(opts){
    return VSApiClient.run({
      path: '/music/lyrics',
      payload: opts,
      simulate: async () => {
        const topic = opts.topic || 'this moment', mood = (opts.mood || 'hopeful').toLowerCase(), genre = opts.genre || 'the sound';
        const blocks = {
          Intro: `[Intro]\nA quiet start, a thought about ${topic}...`,
          'Verse 1': `[Verse 1]\nEvery step forward starts with a name,\n${topic} lighting up the frame.`,
          'Verse 2': `[Verse 2]\nSomewhere between the doubt and the plan,\nThere's a version of us who understands.`,
          Chorus: `[Chorus]\nWe rise, we try, we carry on,\n${mood} hearts before the dawn.`,
          Bridge: `[Bridge]\nHold this feeling, let it grow,\nThis is ${genre} we chose to know.`
        };
        const st = String(opts.structure || '');
        let order;
        if (/^Simple/i.test(st)) order = ['Verse 1','Chorus'];
        else if (/^Verse/i.test(st)) order = ['Verse 1','Chorus','Verse 2','Chorus'];
        else order = ['Intro','Verse 1','Chorus','Verse 2','Bridge','Chorus'];
        return { lyrics: order.map(k => blocks[k]).join('\n\n') +
          '\n\n— DEMO MODE template lyrics (fill-in-the-blanks, not AI-written). Edit them freely, or connect a language provider in Settings → API Configuration.' };
      }
    });
  }

  return { generateMusic, generateLyrics };
})();
