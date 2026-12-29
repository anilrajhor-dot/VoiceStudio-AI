/* =========================================================
   VoiceStudio AI — audiobook-service.js  (v2.1.0)
   Splits manuscript text into chapters (local, deterministic —
   no AI call needed) and generates narration per chapter via
   the connected TTS provider, or a DEMO MODE placeholder.
   ========================================================= */

const VSAudiobookService = (() => {

  /**
   * Purely local text splitting — works with or without a backend.
   * v2.0.0 fixes: text before the first heading is kept (as "Introduction") instead of being
   * dropped; headings may use words or Roman numerals ("Chapter One", "CHAPTER IV"), "Part 2",
   * or Hindi "अध्याय 3"; books with no headings are split at paragraph ends (~1,500 words)
   * instead of mid-sentence every 350 words.
   */
  const NUM_WORDS = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty';
  const HEADING_RE = new RegExp('^\\s*(?:(?:chapter|part|book|section|lesson|unit)\\s+(?:\\d+|[ivxlcdm]+|(?:' + NUM_WORDS + ')(?:[- ](?:' + NUM_WORDS + '))?)\\b|(?:अध्याय|भाग|पाठ)\\s*[\\d०-९]+)', 'i');
  // Word-only headings ("Preface", "Introduction") count only as a short line that is not a sentence (v2.1.0),
  // so a sentence such as "Introduction of the scheme was delayed." is not mistaken for a heading.
  const WORD_HEADING_RE = /^\s*(?:(?:prologue|epilogue|preface|introduction|foreword|acknowledg(?:e)?ments?|conclusion|afterword)\b|(?:प्रस्तावना|भूमिका|उपसंहार)(?=\s|$|[:.।]))/i;
  function isHeading(line){
    const t = line.trim();
    if (!t || t.length > 90) return false;
    if (HEADING_RE.test(t)) return true;
    return WORD_HEADING_RE.test(t) && t.split(/\s+/).length <= 6 && !/[.!?।]$/.test(t);
  }

  function splitIntoChapters(text, opts = {}){
    if (!text || !text.trim()) return [];
    const maxWords = opts.maxWords || 1500;
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    const chapters = [];
    let cur = null;
    const intro = [];
    let headingCount = 0;
    lines.forEach(line => {
      if (isHeading(line)){
        headingCount++;
        cur = { title: line.trim().replace(/\s+/g, ' '), body: '' };
        chapters.push(cur);
      } else if (cur){
        cur.body += line + '\n';
      } else {
        intro.push(line);
      }
    });
    if (headingCount >= 1){
      const introText = intro.join('\n').trim();
      if (introText) chapters.unshift({ title: 'Introduction', body: introText });
      return chapters.map(c => ({ title: c.title, body: c.body.trim() })).filter(c => c.body || c.title)
        .reduce((acc, c) => acc.concat(c.body.split(/\s+/).length > maxWords * 2 ? chunkByParagraphs(c.body, maxWords, c.title) : [c]), []);
    }
    return chunkByParagraphs(text, maxWords, null);
  }

  /** Group whole paragraphs into parts of about maxWords words. */
  function chunkByParagraphs(text, maxWords, baseTitle){
    const paras = text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
    const out = [];
    let buf = [], count = 0;
    const flush = () => {
      if (!buf.length) return;
      const n = out.length + 1;
      out.push({ title: baseTitle ? `${baseTitle} (part ${n})` : `Chapter ${n}`, body: buf.join('\n\n') });
      buf = []; count = 0;
    };
    paras.forEach(p => {
      const w = p.split(/\s+/).length;
      if (count && count + w > maxWords) flush();
      buf.push(p); count += w;
    });
    flush();
    if (out.length === 1 && baseTitle) out[0].title = baseTitle;
    return out;
  }

  async function generateChapterAudio({ title, body, narratorVoiceId, language, speed }){
    const durationSec = Math.min(12, Math.max(1.5, (body||'').split(/\s+/).length / 30));
    return VSApiClient.run({
      path: '/audiobook/chapter',
      payload: { title, body, narratorVoiceId, language, speed },
      // v2.0.0: DEMO MODE narration = the device's own voice (spoken live), not a beep.
      simulate: async () => ({ spoken: true, durationSec: VSSpeech.estimateSeconds(body, speed || 1) || durationSec }),
      minDelay: 80, maxDelay: 200
    });
  }

  async function combineChapters({ chapters, title, author, narratorVoiceId }){
    const totalSec = chapters.reduce((s,c) => s + (c.durationSec || 2), 0);
    return VSApiClient.run({
      path: '/audiobook/combine',
      payload: { chapterCount: chapters.length, title, author, narratorVoiceId },
      simulate: async () => ({ spoken: true, durationSec: totalSec, title, author }),
      minDelay: 150, maxDelay: 300
    });
  }

  return { splitIntoChapters, isHeading, generateChapterAudio, combineChapters };
})();
