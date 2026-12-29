/* =========================================================
   VoiceStudio AI — dubbing-service.js  (v2.0.0)
   The dubbing pipeline: transcribe → translate → generate
   voice → synchronise → finalise. Each stage is its own
   function so a real backend can swap in independently
   (e.g. a dedicated transcription provider + a separate
   translation provider + a separate voice provider).
   ========================================================= */

const VSDubbingService = (() => {

  async function transcribeAudio({ fileName, language }){
    return VSApiClient.run({
      path: '/transcribe',
      payload: { fileName, language },
      simulate: async () => ({
        text: '',
        note: `DEMO MODE cannot listen to "${fileName || 'the file'}" — type or paste what is said in the Original box, or connect a transcription provider in Settings → API Configuration.`,
        detectedLanguage: language && language !== 'Auto-detect' ? language : 'English'
      }),
      minDelay: 600, maxDelay: 1100
    });
  }

  async function translateText({ text, targetLanguage }){
    return VSApiClient.run({
      path: '/translate',
      payload: { text, targetLanguage },
      simulate: async () => ({
        translatedText: '',
        note: `DEMO MODE cannot translate into ${targetLanguage} — type or paste the translated script yourself, or connect a translation provider.`
      }),
      minDelay: 500, maxDelay: 900
    });
  }

  async function dubAudio({ translatedText, targetVoiceId, targetLanguage }){
    const durationSec = 2.6;
    return VSApiClient.run({
      path: '/dubbing',
      payload: { translatedText, targetVoiceId, targetLanguage },
      // v2.0.0: DEMO MODE reads the translated script aloud with the device voice instead of a beep.
      simulate: async () => ({ spoken: true, durationSec: VSSpeech.estimateSeconds(translatedText) || durationSec }),
      minDelay: 900, maxDelay: 1600
    });
  }

  return { transcribeAudio, translateText, dubAudio };
})();
