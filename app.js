(() => {
  'use strict';

  const STORAGE_KEY = 'clipstack_v1_data';
  const BUILTIN_FOLDERS = [
    { id: 'all', name: 'All', builtin: true },
    { id: 'pinned', name: 'Pinned', builtin: true },
    { id: 'Links', name: 'Links', builtin: true },
    { id: 'Code', name: 'Code', builtin: true },
    { id: 'Contacts', name: 'Contacts', builtin: true },
    { id: 'Notes', name: 'Notes', builtin: true },
  ];

  const DEFAULT_SAMPLES = [
    {
      id: makeId(),
      title: 'Quick reply — On my way',
      text: "I'm heading out now — should be there in about 15 minutes! Text me if anything changes.",
      folder: 'Notes',
      tags: ['reply', 'personal'],
      pinned: true,
      type: 'text',
      createdAt: Date.now() - 1000 * 60 * 14,
      updatedAt: Date.now() - 1000 * 60 * 14,
    },
    {
      id: makeId(),
      title: 'Shipping address template',
      text: '412 Al Olaya St, Apt 6B, Riyadh 12214, Saudi Arabia',
      folder: 'Contacts',
      tags: ['address'],
      pinned: true,
      type: 'text',
      createdAt: Date.now() - 1000 * 60 * 48,
      updatedAt: Date.now() - 1000 * 60 * 48,
    },
    {
      id: makeId(),
      title: 'Brand ocean teal',
      text: '#0E7490',
      folder: 'Code',
      tags: ['color', 'design'],
      pinned: false,
      type: 'color',
      createdAt: Date.now() - 1000 * 60 * 95,
      updatedAt: Date.now() - 1000 * 60 * 95,
    },
    {
      id: makeId(),
      title: 'Apple Shortcuts Guide',
      text: 'https://support.apple.com/guide/shortcuts/welcome/ios',
      folder: 'Links',
      tags: ['iphone', 'shortcuts'],
      pinned: false,
      type: 'url',
      createdAt: Date.now() - 1000 * 60 * 240,
      updatedAt: Date.now() - 1000 * 60 * 240,
    },
    {
      id: makeId(),
      title: 'One-line JS debounce',
      text: 'const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };',
      folder: 'Code',
      tags: ['js', 'snippet'],
      pinned: false,
      type: 'code',
      createdAt: Date.now() - 1000 * 60 * 60 * 26,
      updatedAt: Date.now() - 1000 * 60 * 60 * 26,
    },
  ];

  // State
  let state = loadState();
  let activeFolder = 'all';
  let activeTag = '';
  let searchQuery = '';
  let copiedId = null;
  let copiedTimer = null;
  let toastTimer = null;
  let undoPayload = null;

  // DOM refs
  const $ = (id) => document.getElementById(id);
  const clipFeed = $('clip-feed');
  const clipStats = $('clip-stats');
  const folderChips = $('folder-chips');
  const searchInput = $('search-input');
  const clearSearchBtn = $('clear-search');
  const activeTagBar = $('active-tag-bar');
  const activeTagLabel = $('active-tag-label');

  // Theme initialization
  function initTheme() {
    const saved = state.settings.theme;
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved || (prefersDark ? 'dark' : 'light');
    document.documentElement.dataset.theme = theme;
  }

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    state.settings.theme = next;
    saveState();
  }

  function makeId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'c_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          clips: Array.isArray(parsed.clips) ? parsed.clips : [],
          customFolders: Array.isArray(parsed.customFolders) ? parsed.customFolders : [],
          settings: {
            dedupe: true,
            autoSort: true,
            bumpOnCopy: false,
            theme: null,
            ...(parsed.settings || {}),
          },
        };
      }
    } catch (_) {
      // Fallback to fresh state
    }
    const fresh = {
      clips: DEFAULT_SAMPLES.map((c) => ({ ...c, id: makeId() })),
      customFolders: ['Work'],
      settings: {
        dedupe: true,
        autoSort: true,
        bumpOnCopy: false,
        theme: null,
      },
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch (_) {}
    return fresh;
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      showToast('Storage full — delete old clips or export backup');
    }
  }

  // Smart detection
  function detectType(text) {
    const t = text.trim();
    if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(t)) return 'color';
    if (/^https?:\/\/\S+$/i.test(t)) return 'url';
    if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(t)) return 'email';
    if (/^[+]?[\d\s().-]{7,20}$/.test(t) && (t.match(/\d/g) || []).length >= 7) return 'phone';
    if (
      /```|^(\$|git |npm |curl |python3? |ssh |cd )/m.test(t) ||
      (/[{}();=>]/.test(t) && /\b(const|let|var|function|return|import|export|def|class|SELECT|FROM|WHERE)\b/i.test(t))
    ) {
      return 'code';
    }
    return 'text';
  }

  function suggestFolder(type, fallback = 'Notes') {
    if (!state.settings.autoSort) return fallback;
    if (type === 'url') return 'Links';
    if (type === 'code' || type === 'color') return 'Code';
    if (type === 'email' || type === 'phone') return 'Contacts';
    return fallback;
  }

  function typeBadgeHTML(type, text) {
    const labels = {
      url: 'Link',
      email: 'Email',
      phone: 'Phone',
      code: 'Code',
      color: 'Color',
      text: 'Text',
    };
    if (type === 'color') {
      const hex = text.trim();
      return `<span class="type-badge"><span class="color-swatch" style="background:${escapeAttr(hex)}"></span>${escapeHTML(hex.toUpperCase())}</span>`;
    }
    return `<span class="type-badge">${labels[type] || 'Text'}</span>`;
  }

  function formatRelativeTime(ts) {
    const diff = Math.max(0, Date.now() - ts);
    const s = Math.floor(diff / 1000);
    if (s < 45) return 'Just now';
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const d = Math.floor(h / 24);
    if (d < 7) return `${d}d ago`;
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function escapeHTML(str) {
    return String(str).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  function escapeAttr(str) {
    return escapeHTML(str);
  }

  function allFolderNames() {
    const built = BUILTIN_FOLDERS.filter((f) => !['all', 'pinned'].includes(f.id)).map((f) => f.name);
    return [...built, ...state.customFolders];
  }

  function ensureFolderExists(name) {
    if (!name) return 'Notes';
    const clean = name.trim().slice(0, 20);
    if (!clean) return 'Notes';
    const exists = allFolderNames().some((f) => f.toLowerCase() === clean.toLowerCase());
    if (!exists) {
      state.customFolders.push(clean);
      return clean;
    }
    return allFolderNames().find((f) => f.toLowerCase() === clean.toLowerCase());
  }

  function parseTags(raw) {
    return [...new Set(
      String(raw || '')
        .split(',')
        .map((t) => t.trim().replace(/^#/, '').toLowerCase())
        .filter(Boolean)
        .slice(0, 8)
    )];
  }

  // Core CRUD
  function addClip({ text, title = '', folder = null, tags = [], pinned = false, source = 'manual' }) {
    const trimmed = String(text || '').trim();
    if (!trimmed) return null;

    if (state.settings.dedupe) {
      const existing = state.clips.find((c) => c.text === trimmed);
      if (existing) {
        existing.updatedAt = Date.now();
        if (pinned) existing.pinned = true;
        if (title) existing.title = title;
        if (folder) existing.folder = ensureFolderExists(folder);
        if (tags.length) existing.tags = [...new Set([...existing.tags, ...tags])];
        saveState();
        render();
        showToast(source === 'shortcut' ? 'Already saved — bumped to top' : 'Duplicate skipped — moved to top');
        return existing;
      }
    }

    const type = detectType(trimmed);
    const chosenFolder = folder ? ensureFolderExists(folder) : suggestFolder(type, 'Notes');
    const clip = {
      id: makeId(),
      title: title.trim(),
      text: trimmed,
      folder: chosenFolder,
      tags: Array.isArray(tags) ? tags : parseTags(tags),
      pinned: Boolean(pinned),
      type,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    state.clips.unshift(clip);
    saveState();
    render();
    return clip;
  }

  function updateClip(id, patch) {
    const clip = state.clips.find((c) => c.id === id);
    if (!clip) return;
    if (patch.text !== undefined) {
      clip.text = patch.text.trim();
      clip.type = detectType(clip.text);
    }
    if (patch.title !== undefined) clip.title = patch.title.trim();
    if (patch.folder !== undefined) clip.folder = ensureFolderExists(patch.folder);
    if (patch.tags !== undefined) clip.tags = patch.tags;
    if (patch.pinned !== undefined) clip.pinned = Boolean(patch.pinned);
    clip.updatedAt = Date.now();
    saveState();
    render();
  }

  function deleteClip(id) {
    const idx = state.clips.findIndex((c) => c.id === id);
    if (idx === -1) return;
    const [removed] = state.clips.splice(idx, 1);
    saveState();
    render();
    undoPayload = { type: 'clip', clip: removed, index: idx };
    showToast('Clip deleted', true);
  }

  // Clipboard helpers
  async function copyToClipboard(text, clipId = null) {
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (_) {
      ok = false;
    }
    if (!ok) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try {
        ok = document.execCommand('copy');
      } catch (_) {
        ok = false;
      }
      document.body.removeChild(ta);
    }

    if (ok) {
      if (navigator.vibrate) {
        try { navigator.vibrate(12); } catch (_) {}
      }
      if (clipId) {
        copiedId = clipId;
        clearTimeout(copiedTimer);
        if (state.settings.bumpOnCopy) {
          const target = state.clips.find((c) => c.id === clipId);
          if (target) {
            target.updatedAt = Date.now();
            saveState();
          }
        }
        render();
        copiedTimer = setTimeout(() => {
          copiedId = null;
          render();
        }, 1400);
      }
      showToast('Copied to clipboard');
    } else {
      showToast('Could not copy — tap Edit to select text');
    }
  }

  async function pasteFromClipboard() {
    if (navigator.clipboard && navigator.clipboard.readText) {
      try {
        const text = await navigator.clipboard.readText();
        if (text && text.trim()) {
          const clip = addClip({ text, source: 'paste' });
          if (clip) showToast(`Saved to ${clip.folder}`);
          return;
        }
        showToast('Your clipboard is empty');
        return;
      } catch (_) {
        // Safari often blocks programmatic readText without context menu; open smooth paste sheet
      }
    }
    openFallbackPaste();
  }

  function openFallbackPaste() {
    const input = $('fallback-paste-input');
    input.value = '';
    openModal('fallback-paste-modal');
    setTimeout(() => input.focus(), 120);
  }

  // Filtering
  function getFilteredClips() {
    const q = searchQuery.trim().toLowerCase();
    return [...state.clips]
      .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))
      .filter((c) => {
        if (activeFolder === 'pinned' && !c.pinned) return false;
        if (activeFolder !== 'all' && activeFolder !== 'pinned' && c.folder !== activeFolder) return false;
        if (activeTag && !c.tags.includes(activeTag)) return false;
        if (q) {
          const hay = `${c.title} ${c.text} ${c.folder} ${c.tags.map((t) => '#' + t).join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }

  // Render
  function render() {
    const total = state.clips.length;
    const pinnedCount = state.clips.filter((c) => c.pinned).length;
    clipStats.textContent = `${total} ${total === 1 ? 'clip' : 'clips'}${pinnedCount ? ` · ${pinnedCount} pinned` : ''}`;

    renderFolderChips();

    if (activeTag) {
      activeTagBar.classList.remove('hidden');
      activeTagLabel.textContent = `#${activeTag}`;
    } else {
      activeTagBar.classList.add('hidden');
    }

    const filtered = getFilteredClips();
    if (!filtered.length) {
      const hasFilters = Boolean(searchQuery.trim() || activeTag || activeFolder !== 'all');
      clipFeed.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <rect x="9" y="2" width="6" height="4" rx="1"></rect>
              <path d="M9 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3"></path>
            </svg>
          </div>
          <h3>${hasFilters ? 'No matching clips' : 'Your stack is empty'}</h3>
          <p>${hasFilters ? 'Try clearing your search or switching back to All folders.' : 'Tap "Paste Clip" below to save what is on your iPhone clipboard right now.'}</p>
          ${hasFilters ? '<button class="btn btn-secondary btn-sm" id="reset-filters-btn" type="button">Show all clips</button>' : ''}
        </div>
      `;
      const resetBtn = $('reset-filters-btn');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          activeFolder = 'all';
          activeTag = '';
          searchQuery = '';
          searchInput.value = '';
          clearSearchBtn.classList.add('hidden');
          render();
        });
      }
      return;
    }

    if (activeFolder === 'all' && !searchQuery.trim() && !activeTag) {
      const pinned = filtered.filter((c) => c.pinned);
      const recent = filtered.filter((c) => !c.pinned);
      let html = '';
      if (pinned.length) {
        html += `<section class="clip-group">
          <div class="section-label"><span><span class="pin-dot">●</span>Pinned</span><span>${pinned.length}</span></div>
          ${pinned.map(renderClipCard).join('')}
        </section>`;
      }
      if (recent.length) {
        html += `<section class="clip-group">
          <div class="section-label"><span>Recent</span><span>${recent.length}</span></div>
          ${recent.map(renderClipCard).join('')}
        </section>`;
      }
      clipFeed.innerHTML = html;
    } else {
      clipFeed.innerHTML = `<section class="clip-group">${filtered.map(renderClipCard).join('')}</section>`;
    }
  }

  function renderFolderChips() {
    const items = [
      ...BUILTIN_FOLDERS.map((f) => ({ id: f.id, name: f.name })),
      ...state.customFolders.map((name) => ({ id: name, name })),
    ];

    folderChips.innerHTML = items.map((item) => {
      let count;
      if (item.id === 'all') count = state.clips.length;
      else if (item.id === 'pinned') count = state.clips.filter((c) => c.pinned).length;
      else count = state.clips.filter((c) => c.folder === item.id).length;

      const isActive = activeFolder === item.id;
      return `<button class="folder-chip${isActive ? ' active' : ''}" data-folder="${escapeAttr(item.id)}" type="button">
        <span>${escapeHTML(item.name)}</span>
        <span class="chip-count">${count}</span>
      </button>`;
    }).join('');
  }

  function renderClipCard(c) {
    const isCopied = copiedId === c.id;
    const tagsHTML = c.tags.map((t) => `<button class="tag-pill" data-tag="${escapeAttr(t)}" type="button">#${escapeHTML(t)}</button>`).join('');
    return `
      <div class="clip-swipe-wrap" data-swipe-id="${escapeAttr(c.id)}">
        <div class="clip-swipe-bg" aria-hidden="true">
          <button class="swipe-delete-btn" data-action="delete" data-id="${escapeAttr(c.id)}" type="button" tabindex="-1" aria-label="Delete clip">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
              <path d="M10 11v6M14 11v6"></path>
              <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
            </svg>
            <span>Delete</span>
          </button>
        </div>
        <article class="clip-card${isCopied ? ' copied' : ''}" data-id="${escapeAttr(c.id)}" tabindex="0" role="button" aria-label="Tap to copy clip">
          <div class="clip-top">
            <div class="clip-badges">
              ${typeBadgeHTML(c.type, c.text)}
              ${c.title ? `<span class="clip-title">${escapeHTML(c.title)}</span>` : ''}
            </div>
            <div class="clip-actions">
              <button class="mini-btn${c.pinned ? ' pinned' : ''}" data-action="pin" data-id="${escapeAttr(c.id)}" type="button" aria-label="${c.pinned ? 'Unpin clip' : 'Pin clip'}" title="${c.pinned ? 'Unpin' : 'Pin'}">
                <svg viewBox="0 0 24 24" fill="${c.pinned ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
                </svg>
              </button>
              <button class="mini-btn" data-action="edit" data-id="${escapeAttr(c.id)}" type="button" aria-label="Edit clip" title="Edit">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 20h9"></path>
                  <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path>
                </svg>
              </button>
              <button class="mini-btn${isCopied ? ' copy-done' : ''}" data-action="copy" data-id="${escapeAttr(c.id)}" type="button" aria-label="Copy clip" title="Copy">
                ${isCopied
                  ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"></path></svg>`
                  : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`
                }
              </button>
              <button class="mini-btn mini-btn-delete" data-action="delete" data-id="${escapeAttr(c.id)}" type="button" aria-label="Delete clip" title="Delete">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="3 6 5 6 21 6"></polyline>
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
                  <path d="M10 11v6M14 11v6"></path>
                  <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
                </svg>
              </button>
            </div>
          </div>
          ${c.type === 'code'
            ? `<div class="code-box"><p class="clip-content is-code">${escapeHTML(c.text)}</p></div>`
            : `<p class="clip-content">${escapeHTML(c.text)}</p>`
          }
          <div class="clip-footer">
            <div class="clip-tags">
              ${activeFolder === 'all' || activeFolder === 'pinned' ? `<span class="folder-pill">${escapeHTML(c.folder)}</span>` : ''}
              ${tagsHTML}
            </div>
            ${isCopied
              ? '<span class="copy-hint-overlay">Copied!</span>'
              : `<span class="clip-time">${formatRelativeTime(c.updatedAt || c.createdAt)}</span>`
            }
          </div>
        </article>
      </div>
    `;
  }

  // Modals
  function openModal(id) {
    $(id).classList.remove('hidden');
  }

  function closeModal(id) {
    $(id).classList.add('hidden');
  }

  function populateFolderSelect(selected = 'Notes') {
    const select = $('clip-folder-select');
    select.innerHTML = allFolderNames()
      .map((name) => `<option value="${escapeAttr(name)}"${name === selected ? ' selected' : ''}>${escapeHTML(name)}</option>`)
      .join('');
  }

  function openClipModal(clip = null) {
    const isEdit = Boolean(clip);
    $('clip-modal-title').textContent = isEdit ? 'Edit Clip' : 'New Clip';
    $('clip-id-input').value = isEdit ? clip.id : '';
    $('clip-text-input').value = isEdit ? clip.text : '';
    $('clip-title-input').value = isEdit ? clip.title : '';
    $('clip-tags-input').value = isEdit ? clip.tags.join(', ') : '';
    $('clip-pin-input').checked = isEdit ? clip.pinned : false;
    $('clip-delete-btn').classList.toggle('hidden', !isEdit);
    populateFolderSelect(isEdit ? clip.folder : (allFolderNames().includes(activeFolder) ? activeFolder : 'Notes'));
    updateMetaCount();
    openModal('clip-modal');
    setTimeout(() => $('clip-text-input').focus(), 120);
  }

  function updateMetaCount() {
    const val = $('clip-text-input').value;
    const chars = val.length;
    const words = val.trim() ? val.trim().split(/\s+/).length : 0;
    $('clip-meta-count').textContent = `${chars} ${chars === 1 ? 'char' : 'chars'} · ${words} ${words === 1 ? 'word' : 'words'}`;
  }

  function renderFoldersManageList() {
    const list = $('folders-manage-list');
    const builtIn = ['Links', 'Code', 'Contacts', 'Notes'];
    const all = [
      ...builtIn.map((name) => ({ name, builtin: true })),
      ...state.customFolders.map((name) => ({ name, builtin: false })),
    ];
    list.innerHTML = all.map((f) => {
      const count = state.clips.filter((c) => c.folder === f.name).length;
      return `<li class="folders-manage-item">
        <span><strong>${escapeHTML(f.name)}</strong><small>${count} ${count === 1 ? 'clip' : 'clips'}</small></span>
        ${f.builtin
          ? '<span class="field-hint">Default</span>'
          : `<button class="btn btn-danger-outline btn-sm" data-delete-folder="${escapeAttr(f.name)}" type="button">Remove</button>`
        }
      </li>`;
    }).join('');
  }

  function updateShortcutURL() {
    const base = window.location.origin + window.location.pathname;
    const folder = $('shortcut-folder-select')?.value || '';
    const pin = $('shortcut-pin-check')?.checked;
    const params = [];
    if (folder) params.push(`folder=${encodeURIComponent(folder)}`);
    if (pin) params.push('pin=1');
    const prefix = params.length ? `${base}?${params.join('&')}&add=` : `${base}?add=`;
    $('shortcut-base-url').value = prefix;
  }

  function openGuideModal(tab = 'shortcut') {
    const folderSel = $('shortcut-folder-select');
    if (folderSel) {
      const prev = folderSel.value;
      folderSel.innerHTML = `<option value="">Auto-sort folder</option>` +
        allFolderNames().map((name) => `<option value="${escapeAttr(name)}">${escapeHTML(name)}</option>`).join('');
      if (prev && allFolderNames().includes(prev)) folderSel.value = prev;
    }
    updateShortcutURL();
    $('setting-dedupe').checked = state.settings.dedupe;
    $('setting-autosort').checked = state.settings.autoSort;
    $('setting-bump').checked = state.settings.bumpOnCopy;

    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    const banner = $('install-status-banner');
    if (isStandalone) {
      banner.className = 'status-banner is-installed';
      banner.textContent = 'ClipStack is installed and running in full-screen app mode.';
    } else {
      banner.className = 'status-banner';
      banner.textContent = 'Running in browser — follow the 3 steps below in iPhone Safari to install on your Home Screen.';
    }

    switchGuideTab(tab);
    openModal('guide-modal');
  }

  function switchGuideTab(tabName) {
    document.querySelectorAll('.sheet-tab').forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });
  }

  // Toast
  function showToast(msg, canUndo = false) {
    const toast = $('toast');
    $('toast-message').textContent = msg;
    $('toast-undo').classList.toggle('hidden', !canUndo);
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.add('hidden');
      undoPayload = null;
    }, canUndo ? 4200 : 2100);
  }

  // Handle ?add=... URL parameter from iOS Shortcuts or Web Share Target
  function handleIncomingURLParams() {
    const params = new URLSearchParams(window.location.search);
    const addText = params.get('add') || params.get('url') || params.get('text');
    if (!addText) return;

    const title = params.get('title') || '';
    const folder = params.get('folder') || null;
    const pin = params.get('pin') === '1' || params.get('pin') === 'true';
    const tags = params.get('tags') ? parseTags(params.get('tags')) : ['shortcut'];

    const clip = addClip({ text: addText, title, folder, tags, pinned: pin, source: 'shortcut' });
    if (clip) showToast(`Saved from Shortcut to ${clip.folder}`);

    // Clean URL so refreshing doesn't re-import
    const cleanUrl = window.location.pathname + window.location.hash;
    window.history.replaceState({}, document.title, cleanUrl);
  }

  // Wire up events
  function bindEvents() {
    $('theme-toggle').addEventListener('click', toggleTheme);
    $('guide-btn').addEventListener('click', () => openGuideModal('shortcut'));
    $('shortcut-dock-btn').addEventListener('click', () => openGuideModal('shortcut'));
    $('paste-btn').addEventListener('click', pasteFromClipboard);
    $('new-clip-btn').addEventListener('click', () => openClipModal(null));

    searchInput.addEventListener('input', () => {
      searchQuery = searchInput.value;
      clearSearchBtn.classList.toggle('hidden', !searchQuery);
      render();
    });

    clearSearchBtn.addEventListener('click', () => {
      searchQuery = '';
      searchInput.value = '';
      clearSearchBtn.classList.add('hidden');
      searchInput.focus();
      render();
    });

    $('clear-tag-btn').addEventListener('click', () => {
      activeTag = '';
      render();
    });

    folderChips.addEventListener('click', (e) => {
      const chip = e.target.closest('.folder-chip');
      if (!chip) return;
      activeFolder = chip.dataset.folder;
      render();
    });

    $('add-folder-chip').addEventListener('click', () => {
      renderFoldersManageList();
      openModal('folders-modal');
    });

    // Touch swipe-to-delete state
    let swipeState = null;
    let suppressCardClickUntil = 0;

    function closeAllRevealedSwipes(exceptWrap = null) {
      clipFeed.querySelectorAll('.clip-swipe-wrap.is-revealed').forEach((wrap) => {
        if (wrap === exceptWrap) return;
        wrap.classList.remove('is-revealed', 'is-swiping');
        const c = wrap.querySelector('.clip-card');
        if (c) c.style.transform = '';
      });
    }

    function deleteClipAnimated(id) {
      const wrap = clipFeed.querySelector(`.clip-swipe-wrap[data-swipe-id="${CSS.escape(id)}"]`);
      const card = wrap?.querySelector('.clip-card');
      if (card) {
        card.classList.add('is-deleting');
        setTimeout(() => deleteClip(id), 170);
      } else {
        deleteClip(id);
      }
    }

    // Clip card interactions (event delegation)
    clipFeed.addEventListener('click', (e) => {
      const tagBtn = e.target.closest('[data-tag]');
      if (tagBtn) {
        e.stopPropagation();
        activeTag = tagBtn.dataset.tag;
        render();
        return;
      }
      const actionBtn = e.target.closest('[data-action]');
      if (actionBtn) {
        e.stopPropagation();
        const id = actionBtn.dataset.id;
        const clip = state.clips.find((c) => c.id === id);
        if (!clip) return;
        const action = actionBtn.dataset.action;
        if (action === 'pin') {
          updateClip(id, { pinned: !clip.pinned });
          showToast(clip.pinned ? 'Pinned to Favorites' : 'Removed from Pinned');
        } else if (action === 'edit') {
          openClipModal(clip);
        } else if (action === 'copy') {
          copyToClipboard(clip.text, clip.id);
        } else if (action === 'delete') {
          deleteClipAnimated(id);
        }
        return;
      }
      if (Date.now() < suppressCardClickUntil) return;
      const card = e.target.closest('.clip-card');
      if (card) {
        const wrap = card.closest('.clip-swipe-wrap');
        if (wrap && wrap.classList.contains('is-revealed')) {
          closeAllRevealedSwipes();
          return;
        }
        const clip = state.clips.find((c) => c.id === card.dataset.id);
        if (clip) copyToClipboard(clip.text, clip.id);
      }
    });

    clipFeed.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      if (e.target.closest('[data-action], [data-tag]')) return;
      const card = e.target.closest('.clip-card');
      if (!card) return;
      const wrap = card.closest('.clip-swipe-wrap');
      closeAllRevealedSwipes(wrap);
      const t = e.touches[0];
      const alreadyOpen = wrap.classList.contains('is-revealed');
      swipeState = {
        card,
        wrap,
        id: card.dataset.id,
        startX: t.clientX,
        startY: t.clientY,
        baseX: alreadyOpen ? -84 : 0,
        dx: 0,
        axis: null,
        buzzed: false,
      };
    }, { passive: true });

    clipFeed.addEventListener('touchmove', (e) => {
      if (!swipeState || e.touches.length !== 1) return;
      const t = e.touches[0];
      const moveX = t.clientX - swipeState.startX;
      const moveY = t.clientY - swipeState.startY;
      if (!swipeState.axis) {
        if (Math.abs(moveX) < 8 && Math.abs(moveY) < 8) return;
        swipeState.axis = Math.abs(moveX) > Math.abs(moveY) ? 'x' : 'y';
        if (swipeState.axis === 'x') {
          swipeState.card.classList.add('is-dragging');
          swipeState.wrap.classList.add('is-swiping');
        }
      }
      if (swipeState.axis !== 'x') return;
      const raw = swipeState.baseX + moveX;
      const clamped = Math.min(0, Math.max(-210, raw));
      swipeState.dx = clamped;
      swipeState.card.style.transform = `translateX(${clamped}px)`;
      if (clamped <= -155 && !swipeState.buzzed) {
        swipeState.buzzed = true;
        if (navigator.vibrate) {
          try { navigator.vibrate(14); } catch (_) {}
        }
      } else if (clamped > -155 && swipeState.buzzed) {
        swipeState.buzzed = false;
      }
    }, { passive: true });

    const endSwipe = () => {
      if (!swipeState) return;
      const { card, wrap, id, dx, axis } = swipeState;
      swipeState = null;
      if (axis !== 'x') return;
      suppressCardClickUntil = Date.now() + 260;
      card.classList.remove('is-dragging');
      if (dx <= -155) {
        deleteClipAnimated(id);
      } else if (dx <= -56) {
        wrap.classList.add('is-revealed');
        wrap.classList.remove('is-swiping');
        card.style.transform = 'translateX(-84px)';
      } else {
        wrap.classList.remove('is-revealed', 'is-swiping');
        card.style.transform = '';
      }
    };

    clipFeed.addEventListener('touchend', endSwipe, { passive: true });
    clipFeed.addEventListener('touchcancel', endSwipe, { passive: true });

    clipFeed.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.classList.contains('clip-card')) {
        const clip = state.clips.find((c) => c.id === e.target.dataset.id);
        if (clip) copyToClipboard(clip.text, clip.id);
      }
    });

    // Close modals
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    // Clip form
    $('clip-text-input').addEventListener('input', updateMetaCount);
    $('clip-form').addEventListener('submit', (e) => {
      e.preventDefault();
      saveClipFromForm(false);
    });
    $('clip-save-copy-btn').addEventListener('click', () => saveClipFromForm(true));
    $('clip-delete-btn').addEventListener('click', () => {
      const id = $('clip-id-input').value;
      if (id) {
        closeModal('clip-modal');
        deleteClip(id);
      }
    });

    // Fallback paste sheet (auto-save on paste!)
    const fbInput = $('fallback-paste-input');
    fbInput.addEventListener('paste', () => {
      setTimeout(() => {
        const val = fbInput.value.trim();
        if (val) {
          const clip = addClip({ text: val, source: 'paste' });
          closeModal('fallback-paste-modal');
          if (clip) showToast(`Saved to ${clip.folder}`);
        }
      }, 60);
    });
    $('fallback-save-btn').addEventListener('click', () => {
      const val = fbInput.value.trim();
      if (!val) return;
      const clip = addClip({ text: val, source: 'paste' });
      closeModal('fallback-paste-modal');
      if (clip) showToast(`Saved to ${clip.folder}`);
    });

    // Manage folders
    $('new-folder-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('new-folder-input');
      const name = input.value.trim().slice(0, 20);
      if (!name) return;
      if (allFolderNames().some((f) => f.toLowerCase() === name.toLowerCase())) {
        showToast('Folder already exists');
        return;
      }
      state.customFolders.push(name);
      saveState();
      input.value = '';
      renderFoldersManageList();
      render();
      showToast(`Added "${name}" folder`);
    });

    $('folders-manage-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-delete-folder]');
      if (!btn) return;
      const name = btn.dataset.deleteFolder;
      state.customFolders = state.customFolders.filter((f) => f !== name);
      state.clips.forEach((c) => {
        if (c.folder === name) c.folder = 'Notes';
      });
      if (activeFolder === name) activeFolder = 'all';
      saveState();
      renderFoldersManageList();
      render();
      showToast(`Removed "${name}" — clips moved to Notes`);
    });

    // Guide modal tabs
    document.querySelectorAll('.sheet-tab').forEach((tab) => {
      tab.addEventListener('click', () => switchGuideTab(tab.dataset.tab));
    });

    $('shortcut-folder-select')?.addEventListener('change', updateShortcutURL);
    $('shortcut-pin-check')?.addEventListener('change', updateShortcutURL);

    $('copy-shortcut-url').addEventListener('click', () => {
      copyToClipboard($('shortcut-base-url').value);
    });

    $('copy-pinned-menu-btn')?.addEventListener('click', () => {
      const pinned = state.clips.filter((c) => c.pinned);
      const source = pinned.length ? pinned : state.clips.slice(0, 10);
      if (!source.length) {
        showToast('No clips saved yet');
        return;
      }
      const lines = source.map((c) => c.text.replace(/\r?\n+/g, ' ').trim()).filter(Boolean);
      copyToClipboard(lines.join('\n'));
      showToast(`Copied ${lines.length} ${pinned.length ? 'pinned ' : ''}${lines.length === 1 ? 'clip' : 'clips'} (1 per line)`);
    });

    $('test-shortcut-btn').addEventListener('click', () => {
      const sample = 'Sample saved via iOS Shortcut at ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      closeModal('guide-modal');
      addClip({ text: sample, title: 'Shortcut test', tags: ['shortcut'], source: 'shortcut' });
      showToast('Shortcut import simulated!');
    });

    // Settings toggles
    $('setting-dedupe').addEventListener('change', (e) => {
      state.settings.dedupe = e.target.checked;
      saveState();
    });
    $('setting-autosort').addEventListener('change', (e) => {
      state.settings.autoSort = e.target.checked;
      saveState();
    });
    $('setting-bump').addEventListener('change', (e) => {
      state.settings.bumpOnCopy = e.target.checked;
      saveState();
    });

    // Export / Import / Samples / Clear
    $('export-btn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `clipstack-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup exported');
    });

    $('import-input').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (!Array.isArray(parsed.clips)) throw new Error('Invalid file');
          const existingTexts = new Set(state.clips.map((c) => c.text));
          let added = 0;
          parsed.clips.forEach((c) => {
            if (c && typeof c.text === 'string' && !existingTexts.has(c.text)) {
              state.clips.push({
                id: makeId(),
                title: c.title || '',
                text: c.text,
                folder: ensureFolderExists(c.folder || 'Notes'),
                tags: Array.isArray(c.tags) ? c.tags : [],
                pinned: Boolean(c.pinned),
                type: c.type || detectType(c.text),
                createdAt: c.createdAt || Date.now(),
                updatedAt: c.updatedAt || Date.now(),
              });
              existingTexts.add(c.text);
              added++;
            }
          });
          saveState();
          render();
          showToast(`Imported ${added} new ${added === 1 ? 'clip' : 'clips'}`);
        } catch (_) {
          showToast('Invalid backup JSON file');
        }
        e.target.value = '';
      };
      reader.readAsText(file);
    });

    $('restore-samples-btn').addEventListener('click', () => {
      DEFAULT_SAMPLES.forEach((s) => {
        if (!state.clips.some((c) => c.text === s.text)) {
          state.clips.push({ ...s, id: makeId(), createdAt: Date.now(), updatedAt: Date.now() });
        }
      });
      saveState();
      render();
      closeModal('guide-modal');
      showToast('Sample clips loaded');
    });

    $('clear-unpinned-btn').addEventListener('click', () => {
      const removed = state.clips.filter((c) => !c.pinned);
      if (!removed.length) {
        showToast('No unpinned clips to clear');
        return;
      }
      state.clips = state.clips.filter((c) => c.pinned);
      saveState();
      render();
      closeModal('guide-modal');
      undoPayload = { type: 'batch', clips: removed };
      showToast(`Cleared ${removed.length} unpinned clips`, true);
    });

    // Undo toast
    $('toast-undo').addEventListener('click', () => {
      if (!undoPayload) return;
      if (undoPayload.type === 'clip') {
        state.clips.splice(undoPayload.index, 0, undoPayload.clip);
      } else if (undoPayload.type === 'batch') {
        state.clips = [...undoPayload.clips, ...state.clips];
      }
      undoPayload = null;
      saveState();
      render();
      $('toast').classList.add('hidden');
    });

    // Desktop keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop:not(.hidden)').forEach((m) => m.classList.add('hidden'));
        return;
      }
      if (typing) return;
      if (e.key === '/') {
        e.preventDefault();
        searchInput.focus();
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openClipModal(null);
      } else if (e.key.toLowerCase() === 'v' && (e.metaKey || e.ctrlKey)) {
        // Native browser paste fallback when Cmd/Ctrl+V pressed outside input
        pasteFromClipboard();
      }
    });
  }

  function saveClipFromForm(alsoCopy) {
    const id = $('clip-id-input').value;
    const text = $('clip-text-input').value.trim();
    if (!text) return;
    const title = $('clip-title-input').value.trim();
    const folder = $('clip-folder-select').value;
    const tags = parseTags($('clip-tags-input').value);
    const pinned = $('clip-pin-input').checked;

    if (id) {
      updateClip(id, { text, title, folder, tags, pinned });
      closeModal('clip-modal');
      if (alsoCopy) copyToClipboard(text, id);
      else showToast('Clip updated');
    } else {
      const created = addClip({ text, title, folder, tags, pinned });
      closeModal('clip-modal');
      if (created && alsoCopy) copyToClipboard(created.text, created.id);
      else if (created) showToast(`Saved to ${created.folder}`);
    }
  }

  // Register Service Worker
  function registerSW() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }
  }

  // Boot
  initTheme();
  bindEvents();
  handleIncomingURLParams();
  render();
  registerSW();
})();
