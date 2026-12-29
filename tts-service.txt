/* =========================================================
   VoiceStudio AI — tts-service.js  (v2.0.0)
   generateSpeech(): the one function the UI calls. Routes to
   POST /api/tts on a connected backend, or simulates in DEMO
   MODE. Also exposes a genuinely real browser-based preview
   via the SpeechSynthesis API (not a simulation — it's actual
   speech synthesis, just not the connected AI provider's voice).
   ========================================================= */

const VSTtsService = (() => {

  /**
   * @param {object} opts { text, language, voiceId, category, speed, pitch, volume, emotion, pauseMs }
   * @returns {Promise<{ok, demo, data:{audioUrl, blob, durationSec}, error}>}
   */
  async function generateSpeech(opts){
    const durationSec = Math.max(1.2, Math.min(12, (opts.text || '').length / 16));
    const result = await VSApiClient.run({
      path: '/tts',
      payload: opts,
      // v2.0.0: DEMO MODE no longer returns a placeholder beep. The result is a "spoken"
      // clip read aloud by the device's own voice (real speech, free, offline).
      simulate: async () => ({ spoken: true, durationSec: VSSpeech.estimateSeconds(opts.text, opts.speed || 1) || durationSec }),
      minDelay: 150, maxDelay: 300
    });
    return result;
  }

  /* (v1 notes, still handled inside speech.js) Safari/iOS has two well-known Web Speech API bugs that cause total silence:
     1. If nothing keeps a reference to the SpeechSynthesisUtterance, it can be
        garbage-collected before (or during) speaking — so we hold one here.
     2. Calling cancel() then speak() in the same tick can race and drop the
        new utterance — so speak() is deferred one tick after cancel(). */
  /** Real spoken preview with the device's own voice. v2.0.0: delegates to VSSpeech, which knows all
      24 app languages, speaks in sentence chunks and works around the Safari/Chrome bugs above. */
  function speakPreview({ text, rate = 1, pitch = 0, volume = 1, lang = 'English', language, voiceName, onEnd, sentencePauseMs, paragraphPauseMs }){
    return VSSpeech.speak({ text, rate, pitch, volume, language: language || lang, voiceName, onEnd, sentencePauseMs, paragraphPauseMs });
  }
  function stopPreview(){ VSSpeech.stop(); }

  return { generateSpeech, speakPreview, stopPreview };
})();
