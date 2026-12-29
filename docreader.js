/* =========================================================
   VoiceStudio AI — docreader.js  (v2.0.0)
   Reads Word (.docx) and eBook (.epub) files entirely on the
   phone/computer, with no library download and no server.
   Both formats are ZIP archives; this file contains a tiny ZIP
   reader that uses the browser's built-in DecompressionStream
   (Chrome/Android 80+, Safari/iPhone 16.4+, Firefox 113+).
   ========================================================= */

const VSDocReader = (() => {

  function canUnzip(){ return typeof DecompressionStream === 'function'; }

  /* ---------------- Minimal ZIP reader ---------------- */
  function readZipIndex(buf){
    const dv = new DataView(buf);
    const len = buf.byteLength;
    // End-of-central-directory record: signature 0x06054b50, within the last 64 KB.
    let eocd = -1;
    for (let i = len - 22; i >= Math.max(0, len - 65557); i--){
      if (dv.getUint32(i, true) === 0x06054b50){ eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Not a valid ZIP-based file.');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const entries = {};
    const dec = new TextDecoder('utf-8');
    for (let n = 0; n < count; n++){
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true);
      const compSize = dv.getUint32(p + 20, true);
      const nameLen = dv.getUint16(p + 28, true);
      const extraLen = dv.getUint16(p + 30, true);
      const commentLen = dv.getUint16(p + 32, true);
      const localOffset = dv.getUint32(p + 42, true);
      const name = dec.decode(new Uint8Array(buf, p + 46, nameLen));
      entries[name] = { method, compSize, localOffset };
      p += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  async function readEntry(buf, entry){
    const dv = new DataView(buf);
    const o = entry.localOffset;
    if (dv.getUint32(o, true) !== 0x04034b50) throw new Error('Damaged ZIP entry.');
    const nameLen = dv.getUint16(o + 26, true);
    const extraLen = dv.getUint16(o + 28, true);
    const start = o + 30 + nameLen + extraLen;
    const data = new Uint8Array(buf, start, entry.compSize);
    if (entry.method === 0) return data.slice();
    if (entry.method !== 8) throw new Error('Unsupported compression in this file.');
    if (!canUnzip()) throw new Error('This browser is too old to open Word/ePub files — please update it, or save the file as PDF or TXT.');
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function readText(buf, index, name){
    const key = Object.keys(index).find(k => k === name) || Object.keys(index).find(k => k.toLowerCase() === String(name).toLowerCase());
    if (!key) return null;
    const bytes = await readEntry(buf, index[key]);
    return new TextDecoder('utf-8').decode(bytes);
  }

  /* ---------------- XML helpers (regex based, tolerant) ---------------- */
  function decodeEntities(s){
    return String(s)
      .replace(/&#x([0-9a-f]+);/gi, (m, h) => safeChar(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (m, d) => safeChar(parseInt(d, 10)))
      .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  }
  function safeChar(code){ try { return String.fromCodePoint(code); } catch(e){ return ''; } }

  /* ---------------- DOCX ---------------- */
  /** Returns { text, chapters } — chapters are taken from Word headings (Heading 1/2 or Title) when present. */
  async function docxToText(arrayBuffer){
    const index = readZipIndex(arrayBuffer);
    const xml = await readText(arrayBuffer, index, 'word/document.xml');
    if (!xml) throw new Error('This does not look like a Word .docx file.');
    const body = (xml.match(/<w:body[\s\S]*<\/w:body>/) || [xml])[0];
    const paras = body.split(/<\/w:p>/);
    const lines = [];
    const headings = [];
    paras.forEach(px => {
      const styleM = px.match(/<w:pStyle\s+w:val="([^"]+)"/);
      const style = styleM ? styleM[1] : '';
      let t = '';
      const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>|<w:cr\/>/g;
      let m;
      while ((m = re.exec(px))){
        if (m[1] !== undefined) t += decodeEntities(m[1]);
        else if (m[0] === '<w:tab/>') t += ' ';
        else t += '\n';
      }
      t = t.replace(/[ \t]+/g, ' ').trim();
      if (!t) return;
      if (/^(Heading1|Heading2|Title|heading1|heading2|1|2)$/i.test(style) || /^Heading ?[12]$/i.test(style)) headings.push(t);
      lines.push(t);
    });
    const text = lines.join('\n\n');
    return { text, chapters: chaptersFromHeadings(lines, headings) };
  }

  function chaptersFromHeadings(lines, headings){
    if (headings.length < 2) return null;
    const set = new Set(headings);
    const chapters = [];
    let cur = null;
    const intro = [];
    lines.forEach(l => {
      if (set.has(l)){ cur = { title: l, body: '' }; chapters.push(cur); }
      else if (cur) cur.body += (cur.body ? '\n\n' : '') + l;
      else intro.push(l);
    });
    if (intro.join(' ').trim().split(/\s+/).length > 25) chapters.unshift({ title: 'Introduction', body: intro.join('\n\n') });
    return chapters.filter(c => c.body.trim());
  }

  /* ---------------- EPUB ---------------- */
  function htmlToText(html){
    const bodyM = html.match(/<body[\s\S]*<\/body>/i);
    let s = bodyM ? bodyM[0] : html;
    s = s.replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, ' ')
         .replace(/<br\s*\/?>/gi, '\n')
         .replace(/<\/(p|div|h[1-6]|li|blockquote|tr|section)>/gi, '\n\n')
         .replace(/<[^>]+>/g, ' ');
    s = decodeEntities(s);
    return s.split(/\n/).map(l => l.replace(/[ \t\u00a0]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  function firstHeading(html){
    const m = html.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i) || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    return m ? decodeEntities(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() : '';
  }
  function resolvePath(base, href){
    const parts = (base ? base.split('/').slice(0, -1) : []);
    decodeURIComponent(href.split('#')[0]).split('/').forEach(seg => {
      if (seg === '..') parts.pop(); else if (seg && seg !== '.') parts.push(seg);
    });
    return parts.join('/');
  }

  /** Returns { title, text, chapters } — one chapter per book section in reading order. */
  async function epubToText(arrayBuffer){
    const index = readZipIndex(arrayBuffer);
    const container = await readText(arrayBuffer, index, 'META-INF/container.xml');
    if (!container) throw new Error('This does not look like an ePub file.');
    const opfPath = (container.match(/full-path="([^"]+)"/) || [])[1];
    if (!opfPath) throw new Error('This ePub has no table of contents.');
    const opf = await readText(arrayBuffer, index, opfPath);
    if (!opf) throw new Error('This ePub is incomplete.');
    const title = decodeEntities(((opf.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/) || [])[1] || '').trim());
    const manifest = {};
    (opf.match(/<item\s[^>]*>/g) || []).forEach(tag => {
      const id = (tag.match(/\sid="([^"]+)"/) || [])[1];
      const href = (tag.match(/\shref="([^"]+)"/) || [])[1];
      const type = (tag.match(/media-type="([^"]+)"/) || [])[1] || '';
      if (id && href) manifest[id] = { href, type };
    });
    const spine = (opf.match(/<itemref\s[^>]*>/g) || []).map(t => (t.match(/idref="([^"]+)"/) || [])[1]).filter(Boolean);
    const chapters = [];
    for (const idref of spine){
      const item = manifest[idref];
      if (!item || !/html|xml/.test(item.type || 'html')) continue;
      const html = await readText(arrayBuffer, index, resolvePath(opfPath, item.href));
      if (!html) continue;
      const body = htmlToText(html);
      if (body.split(/\s+/).length < 8) continue; // skip covers / blank pages
      chapters.push({ title: firstHeading(html) || ('Section ' + (chapters.length + 1)), body });
    }
    if (!chapters.length) throw new Error('No readable text was found in this ePub (it may be image-only or DRM-protected).');
    const text = chapters.map(c => c.body).join('\n\n');
    return { title, text, chapters };
  }

  return { canUnzip, readZipIndex, docxToText, epubToText, htmlToText };
})();
