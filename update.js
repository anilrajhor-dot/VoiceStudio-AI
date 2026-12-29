/* =========================================================
   VoiceStudio AI — update.js  (v2.5.0)
   Highlights a new version:
   - a newer one is on the server → "Update now" bar;
   - the app has just been updated → "Updated to version …".
   ========================================================= */
(() => {
  'use strict';
  const WHATS_NEW = 'Your name and version on every screen, and new versions are now highlighted.';
  const SEEN = 'voicestudio_seen_version';
  const $ = (id) => document.getElementById(id);
  const bar = $('update-bar'), text = $('update-text'), now = $('update-now-btn');
  let pending = '';

  document.querySelectorAll('.ver-num').forEach(e => { e.textContent = VS_VERSION; });

  function newer(a, b){
    const x = a.split('.').map(Number), y = b.split('.').map(Number);
    for (let i = 0; i < 3; i++){ if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
    return false;
  }
  function show(message, canUpdate){ text.textContent = message; now.hidden = !canUpdate; bar.hidden = false; }
  function mark(on){ document.querySelectorAll('.ver-chip').forEach(e => e.classList.toggle('is-new', on)); }

  async function check(){
    if (navigator.onLine === false) return;
    try {
      const res = await fetch('service-worker.js?check=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) return;
      const m = (await res.text()).match(/const VERSION = '([\d.]+)'/);
      if (m && newer(m[1], VS_VERSION) && pending !== m[1]){
        pending = m[1];
        mark(true);
        show('✨ New version ' + pending + ' is available.', true);
      }
    } catch (e){ /* offline or blocked: try again later */ }
  }

  now.addEventListener('click', async () => {
    const saving = $('ab-ov-progress') && !$('ab-ov-progress').hidden;
    if (saving && !confirm('Audio is still being saved. Updating now will stop it. Update anyway?')) return;
    now.disabled = true;
    try { const reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.update(); } catch (e){}
    location.reload();
  });
  $('update-close-btn').addEventListener('click', () => { bar.hidden = true; });

  let seen = null;
  try { seen = localStorage.getItem(SEEN); localStorage.setItem(SEEN, VS_VERSION); } catch (e){}
  if (seen !== VS_VERSION){
    mark(true);
    show('✨ Updated to version ' + VS_VERSION + '. ' + WHATS_NEW, false);
    setTimeout(() => { if (!pending) bar.hidden = true; }, 12000); // the version chip stays highlighted
  }

  check();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  setInterval(check, 30 * 60 * 1000);
})();
