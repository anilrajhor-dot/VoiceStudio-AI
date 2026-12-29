/* =========================================================
   VoiceStudio AI — ui.js  (v2.1.0)
   Generic interface plumbing shared by every module: view
   routing, toasts, the New Project modal, tab switching, theme,
   the responsive sidebar/bottom-nav, and the renderers for
   Dashboard / My Projects / voice lists that read from
   VSProjects and redraw whenever data changes.
   ========================================================= */

const VSUi = (() => {

  const VIEW_TITLES = {
    dashboard: ['Dashboard', 'Create professional audio with AI'],
    'voice-studio': ['Voice Studio', 'Every voice tool in one place'],
    tts: ['Text to Speech', 'Turn text into natural speech'],
    cloning: ['Voice Cloning', 'Create a reusable voice from a consented sample'],
    dubbing: ['AI Dubbing', 'Transcribe, translate and re-voice your content'],
    podcast: ['Podcast Studio', 'Create a podcast in minutes'],
    audiobook: ['Audiobook Studio', 'Transform your document into an audiobook'],
    music: ['Music Studio', 'Create music from your idea'],
    characters: ['Character Voices', 'Build a fictional character voice'],
    editor: ['Audio Editor', 'Trim, mix and polish your recordings'],
    projects: ['My Projects', 'Every project, in one place'],
    settings: ['Settings', 'Profile, app preferences and API configuration'],
    help: ['Help', 'How to use every part of VoiceStudio AI']
  };

  let currentView = 'dashboard';

  function navigateTo(view){
    if (!VIEW_TITLES[view]) return;
    currentView = view;
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const target = document.getElementById('view-' + view);
    if (target) target.classList.add('active');

    document.querySelectorAll('.nav-link[data-view]').forEach(el => el.classList.toggle('active', el.dataset.view === view));
    document.querySelectorAll('.bn-item[data-view]').forEach(el => el.classList.toggle('active', el.dataset.view === view));
    const bnMore = document.getElementById('bn-more-btn');
    if (bnMore) bnMore.classList.toggle('active', !['dashboard','tts','podcast','projects'].includes(view));

    const [title, subtitle] = VIEW_TITLES[view];
    const titleEl = document.getElementById('view-title');
    const subEl = document.getElementById('view-subtitle');
    if (titleEl) titleEl.textContent = title;
    if (subEl) subEl.textContent = subtitle;

    closeSidebar();
    const root = document.getElementById('view-root');
    if (root && root.scrollTo) root.scrollTo({ top:0, behavior:'auto' });
    if (window.scrollTo) window.scrollTo(0, 0);

    if (view === 'dashboard') renderDashboard();
    if (view === 'projects') renderProjectsView();
    if (view === 'voice-studio') renderVoiceStudioVoices();
    document.dispatchEvent(new CustomEvent('vs:view', { detail: view }));
  }

  /* ---------------- Sidebar (mobile off-canvas) ---------------- */
  function openSidebar(){
    document.getElementById('sidebar').classList.add('open');
    document.getElementById('sidebar-scrim').classList.add('open');
    const first = document.querySelector('#sidebar .nav-link.active') || document.querySelector('#sidebar .nav-link');
    if (first && window.matchMedia && window.matchMedia('(max-width: 900px)').matches) setTimeout(() => first.focus(), 50);
  }
  function closeSidebar(){
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-scrim').classList.remove('open');
  }

  /* ---------------- Theme ---------------- */
  function applyTheme(theme){
    document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
    const label = document.getElementById('theme-toggle-label');
    if (label) label.textContent = theme === 'light' ? 'Light Mode' : 'Dark Mode';
    VSSettings.update({ theme });
  }
  function toggleTheme(){
    const cur = VSSettings.get().theme;
    applyTheme(cur === 'light' ? 'dark' : 'light');
  }

  /* ---------------- Toasts ---------------- */
  function toast(message, type = 'info', ms = 3200){
    const root = document.getElementById('toast-root');
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.textContent = message;
    root.appendChild(el);
    while (root.children.length > 2) root.firstChild.remove(); // never let toasts pile up over the screen
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .2s'; setTimeout(()=>el.remove(), 200); }, ms);
  }

  /* ---------------- Modal ---------------- */
  let lastFocus = null;
  function openModal(id){
    lastFocus = document.activeElement;
    const m = document.getElementById(id);
    m.classList.add('open');
    const first = m.querySelector('input,select,textarea,button');
    if (first) setTimeout(() => first.focus(), 30);
  }
  function closeModal(id){
    document.getElementById(id).classList.remove('open');
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  /* ---------------- Generic tabs (data-tab / data-mtab / data-stab groups) ---------------- */
  function wireTabs(buttonSelector, attr, onSwitch){
    const btns = document.querySelectorAll(buttonSelector);
    if (btns[0] && btns[0].parentElement) btns[0].parentElement.setAttribute('role', 'tablist');
    btns.forEach(btn => {
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', btn.classList.contains('active') ? 'true' : 'false');
      btn.addEventListener('click', () => {
        btns.forEach(b => { b.classList.remove('active'); b.setAttribute('aria-selected', 'false'); });
        btn.classList.add('active'); btn.setAttribute('aria-selected', 'true');
        onSwitch(btn.dataset[attr]);
      });
    });
  }

  /* ---------------- Chip select (single-select pill groups) ---------------- */
  function wireChipGroup(container){
    if (!container) return;
    const sync = () => container.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c.classList.contains('active') ? 'true' : 'false'));
    sync();
    container.addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip || !container.contains(chip)) return;
      container.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      sync();
    });
  }
  function activeChip(container){
    const el = container && container.querySelector('.chip.active');
    return el ? (el.dataset.cat || el.textContent.trim()) : '';
  }

  /* ---------------- Storage meter (VoiceStudio's own data only) ---------------- */
  function fmtBytes(n){
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(0) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }
  async function refreshStorageMeter(){
    const label = document.getElementById('storage-label');
    const bar = document.getElementById('storage-bar-fill');
    try {
      const used = await VSStorage.ownUsageBytes();
      const quota = await VSStorage.quotaBytes();
      const pct = Math.min(100, (used / quota) * 100);
      if (label) label.textContent = `VoiceStudio data · ${fmtBytes(used)}`;
      if (bar) bar.style.width = Math.max(2, Math.round(pct)) + '%';
    } catch (e) {
      if (label) label.textContent = 'VoiceStudio data';
    }
  }

  /* ---------------- Dashboard ---------------- */
  function renderDashboard(){
    const projects = VSProjects.all();
    const voices = VSProjects.allVoices();
    const real = projects.filter(p => p.status !== 'Sample');
    const stats = [
      { label:'Projects', value: real.length },
      { label:'Voices', value: voices.length },
      { label:'Podcasts', value: real.filter(p=>p.type==='Podcast').length },
      { label:'Audiobooks', value: real.filter(p=>p.type==='Audiobook').length },
    ];
    const statRoot = document.getElementById('stat-cards');
    if (statRoot) statRoot.innerHTML = stats.map(s => `
      <div class="card stat-card"><div class="stat-num">${s.value}</div><div class="stat-label">${s.label}</div></div>
    `).join('');

    const recentRoot = document.getElementById('recent-projects');
    if (recentRoot){
      const recent = projects.slice(0,6);
      recentRoot.innerHTML = recent.length ? recent.map(projectCardHtml).join('')
        : `<div class="empty-state" style="grid-column:1/-1;">No projects yet — use a quick action above to create your first one.</div>`;
      wireProjectCardActions(recentRoot);
    }

    const wave = document.getElementById('hero-wave');
    if (wave && !wave.childElementCount){
      for (let i=0;i<22;i++){
        const s = document.createElement('span');
        s.style.height = (10 + Math.round(Math.sin(i*0.7)*14+14)) + 'px';
        s.style.animationDelay = (i*0.05)+'s';
        wave.appendChild(s);
      }
    }
    refreshStorageMeter();
  }

  function projectCardHtml(p){
    const date = new Date(p.createdAt).toLocaleDateString(undefined,{ month:'short', day:'numeric', year:'numeric' });
    const meta = p.meta || {};
    const dur = (meta.hasAudio || meta.hasSpeech) ? VSAudio.fmtTime(p.durationSec || 0) : '';
    const statusClass = p.status === 'Sample' ? 'sample' : (p.status === 'Draft' || p.status === 'Processing' ? 'pending' : '');
    const kind = meta.hasSpeech ? '<span title="Plays with your device voice">🗣 Device voice</span>' : '';
    const id = escapeHtml(p.id);
    return `
    <div class="card project-card" data-project-id="${id}">
      <div class="project-top">
        <span class="project-type">${escapeHtml(p.type)}</span>
        <button class="icon-btn btn-icon-only proj-menu-btn" data-id="${id}" aria-label="More actions for ${escapeHtml(p.name)}" aria-expanded="false" style="width:32px;height:32px;">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14" aria-hidden="true"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>
        </button>
      </div>
      <div class="proj-menu" data-menu-for="${id}" hidden>
        <button class="btn btn-sm proj-dup-btn" data-id="${id}">Duplicate</button>
        ${meta.hasAudio && !meta.remoteAudioUrl ? `<button class="btn btn-sm proj-edit-audio-btn" data-id="${id}">Open in Audio Editor</button>` : ''}
        <button class="btn btn-sm btn-danger proj-delete-btn" data-id="${id}">Delete</button>
      </div>
      <div class="project-title">${escapeHtml(p.name)}</div>
      <div class="project-meta">
        <span>${date}</span>${dur ? `<span>${dur}</span>` : ''}${kind}
        <span class="status-dot ${statusClass}">${escapeHtml(p.status)}</span>
      </div>
      <div class="project-actions">
        <button class="btn btn-sm proj-play-btn" data-id="${id}">Play</button>
        <button class="btn btn-sm proj-rename-btn" data-id="${id}">Rename</button>
        <button class="btn btn-sm btn-ghost proj-export-btn" data-id="${id}">Download</button>
      </div>
    </div>`;
  }

  /* One shared player for project/voice cards, so pressing Play again stops instead of stacking sounds. */
  let cardAudio = null, cardPlayingBtn = null;
  function stopCardPlayback(){
    if (cardAudio){ cardAudio.pause(); cardAudio = null; }
    if (cardPlayingBtn){ cardPlayingBtn.textContent = cardPlayingBtn.dataset.label || 'Play'; cardPlayingBtn = null; }
  }
  async function playItem(btn, item, isVoice){
    const label = btn.dataset.label || btn.textContent;
    btn.dataset.label = label;
    if (cardPlayingBtn === btn){ stopCardPlayback(); VSSpeech.stop(); return; }
    stopCardPlayback(); VSSpeech.stop();
    const meta = isVoice ? item : (item.meta || {});
    const done = () => { if (cardPlayingBtn === btn) stopCardPlayback(); };
    if (meta.hasSpeech){
      const spec = await VSProjects.getSpeech(item.id);
      if (!spec){ toast('This item\u2019s text couldn\u2019t be found — it may have been cleared from this browser.', 'error'); return; }
      if (!VSSpeech.speak(Object.assign({}, spec, { label: item.name, onEnd: done, onStop: done }))){ toast('Speech playback isn\u2019t supported in this browser.', 'error'); return; }
      cardPlayingBtn = btn; btn.textContent = 'Stop';
      return;
    }
    let src = meta.remoteAudioUrl || null;
    if (!src){
      if (!meta.hasAudio){
        toast(item.status === 'Sample' ? 'This is a sample card with no audio — you can delete it from its ••• menu.'
          : (isVoice ? 'No preview audio is saved for this voice.' : (item.status === 'Draft' ? 'This project isn\u2019t finished yet.' : 'No audio is attached to this project.')), 'info', 4200);
        return;
      }
      const blob = await VSStorage.getBlob(item.id);
      if (!blob){ toast('This audio couldn\u2019t be found — it may have been cleared from this browser.', 'error'); return; }
      src = URL.createObjectURL(blob);
    }
    cardAudio = new Audio(src);
    cardAudio.addEventListener('ended', done);
    cardPlayingBtn = btn; btn.textContent = 'Stop';
    cardAudio.play().catch(() => { stopCardPlayback(); toast('Could not play this audio.', 'error'); });
  }

  function safeFileName(name){ return String(name || 'voicestudio').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_').slice(0, 60) || 'voicestudio'; }
  function downloadBlob(blob, filename){
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function wireProjectCardActions(root){
    const find = (id) => VSProjects.all().find(x => x.id === id);
    root.querySelectorAll('.proj-play-btn').forEach(b => b.addEventListener('click', () => {
      const p = find(b.dataset.id); if (p) playItem(b, p, false);
    }));
    root.querySelectorAll('.proj-rename-btn').forEach(b => b.addEventListener('click', () => {
      const p = find(b.dataset.id);
      if (!p) return;
      const name = prompt('Rename project', p.name);
      if (name && name.trim()){ VSProjects.update(p.id, { name: name.trim() }); renderDashboard(); renderProjectsView(); toast('Project renamed','success'); }
    }));
    root.querySelectorAll('.proj-export-btn').forEach(b => b.addEventListener('click', async () => {
      const p = find(b.dataset.id);
      if (!p) return;
      const meta = p.meta || {};
      if (meta.remoteAudioUrl){
        const a = document.createElement('a'); a.href = meta.remoteAudioUrl; a.download = safeFileName(p.name)+'.mp3';
        document.body.appendChild(a); a.click(); a.remove();
        toast('Download started — check your downloads','success');
        return;
      }
      if (meta.hasSpeech){
        const spec = await VSProjects.getSpeech(p.id);
        if (!spec){ toast('This project\u2019s text couldn\u2019t be found.', 'error'); return; }
        const text = spec.parts ? spec.parts.map(x => (x.speaker ? x.speaker + ': ' : '') + x.text).join('\n') : spec.text;
        downloadBlob(new Blob([text], { type:'text/plain;charset=utf-8' }), safeFileName(p.name) + '.txt');
        toast('Downloaded the script (.txt). This project plays with your device voice — an audio file needs a voice provider (Settings → API).', 'info', 6000);
        return;
      }
      if (!meta.hasAudio){
        toast(p.status === 'Sample' ? 'This is a sample card with no audio to download.' : 'No audio is attached to this project.', 'info', 4000);
        return;
      }
      const blob = await VSStorage.getBlob(p.id);
      if (!blob){ toast('This project\u2019s audio couldn\u2019t be found — it may have been cleared from this browser.', 'error'); return; }
      downloadBlob(blob, safeFileName(p.name) + '.' + VSAudio.extForMime(blob.type || 'audio/wav'));
      toast('Download started — check your downloads','success');
    }));
    root.querySelectorAll('.proj-menu-btn').forEach(b => b.addEventListener('click', () => {
      const menu = root.querySelector(`.proj-menu[data-menu-for="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(b.dataset.id) : b.dataset.id}"]`);
      if (!menu) return;
      const open = menu.hidden;
      menu.hidden = !open;
      b.setAttribute('aria-expanded', open ? 'true' : 'false');
    }));
    root.querySelectorAll('.proj-dup-btn').forEach(b => b.addEventListener('click', async () => {
      const copy = await VSProjects.duplicate(b.dataset.id);
      if (copy){ renderDashboard(); renderProjectsView(); toast('Project duplicated','success'); }
    }));
    root.querySelectorAll('.proj-edit-audio-btn').forEach(b => b.addEventListener('click', () => {
      document.dispatchEvent(new CustomEvent('vs:open-in-editor', { detail: { id: b.dataset.id } }));
    }));
    root.querySelectorAll('.proj-delete-btn').forEach(b => b.addEventListener('click', () => {
      const p = find(b.dataset.id);
      if (!p) return;
      if (confirm(`Delete "${p.name}"? This cannot be undone.`)){
        stopCardPlayback();
        VSProjects.remove(p.id); renderDashboard(); renderProjectsView(); toast('Project deleted','info');
      }
    }));
  }

  /* ---------------- Projects view ---------------- */
  function renderProjectsView(){
    const search = document.getElementById('proj-search');
    const filter = document.getElementById('proj-filter');
    const sort = document.getElementById('proj-sort');
    const grid = document.getElementById('proj-grid');
    if (!grid) return;
    const list = VSProjects.query({
      search: search ? search.value : '',
      type: filter ? filter.value : '',
      sort: sort ? sort.value : 'date-desc'
    });
    grid.innerHTML = list.length ? list.map(projectCardHtml).join('')
      : `<div class="empty-state" style="grid-column:1/-1;">No projects match your search.</div>`;
    wireProjectCardActions(grid);
  }

  /* ---------------- Voice lists (reused in Voice Studio, Cloning, Characters) ---------------- */
  function voiceCardHtml(v){
    const initials = (v.name || '?').slice(0,2).toUpperCase();
    const id = escapeHtml(v.id);
    const note = v.hasSpeech ? ' · device voice' : (v.category === 'Cloned' && v.hasAudio && !v.remoteAudioUrl ? ' · your sample' : '');
    return `
    <div class="card voice-card" data-voice-id="${id}">
      <div class="voice-avatar" aria-hidden="true">${escapeHtml(initials)}</div>
      <div class="voice-info">
        <div class="voice-name">${escapeHtml(v.name)}</div>
        <div class="voice-tags">${escapeHtml(v.category || 'Voice')} · ${escapeHtml(v.language || 'English')}${note}</div>
      </div>
      <button class="btn btn-sm voice-preview-btn" data-id="${id}">Preview</button>
      <button class="btn btn-sm btn-danger voice-delete-btn" data-id="${id}" aria-label="Delete voice ${escapeHtml(v.name)}">Delete</button>
    </div>`;
  }
  function wireVoiceCardActions(root){
    root.querySelectorAll('.voice-preview-btn').forEach(b => b.addEventListener('click', () => {
      const v = VSProjects.allVoices().find(x=>x.id===b.dataset.id);
      if (!v) return;
      playItem(b, v, true);
    }));
    root.querySelectorAll('.voice-delete-btn').forEach(b => b.addEventListener('click', () => {
      const v = VSProjects.allVoices().find(x=>x.id===b.dataset.id);
      if (!v || !confirm(`Delete the voice "${v.name}"?`)) return;
      stopCardPlayback();
      VSProjects.removeVoice(b.dataset.id);
      renderVoiceStudioVoices();
      document.dispatchEvent(new CustomEvent('vs:voices-changed'));
      toast('Voice deleted','info');
    }));
  }
  function renderVoiceStudioVoices(){
    const root = document.getElementById('voice-studio-voices');
    if (!root) return;
    const voices = VSProjects.allVoices();
    root.innerHTML = voices.length ? voices.map(voiceCardHtml).join('')
      : `<div class="empty-state" style="grid-column:1/-1;">No custom voices yet — create one in Voice Cloning or Character Voices.</div>`;
    wireVoiceCardActions(root);
  }

  function escapeHtml(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  }

  return {
    navigateTo, openSidebar, closeSidebar, applyTheme, toggleTheme, toast,
    openModal, closeModal, wireTabs, wireChipGroup, activeChip,
    refreshStorageMeter, renderDashboard, renderProjectsView, renderVoiceStudioVoices,
    projectCardHtml, wireProjectCardActions, voiceCardHtml, wireVoiceCardActions,
    escapeHtml, getCurrentView: () => currentView, downloadBlob, safeFileName, fmtBytes, stopCardPlayback
  };
})();
