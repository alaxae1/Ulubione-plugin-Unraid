(function () {
  'use strict';

  const API_URL = '/plugins/ulubione/include/api.php';
  const IS_MAC = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);

  const state = {
    plugins: [],
    csrfToken: '',
    config: {
      settings: {
        buttonPosition: 'before-server-panel',
        customCoords: { xPercent: 64.0, yPx: 34 },
        shortcutObj: {
          meta: true,
          alt: false,
          ctrl: false,
          shift: false,
          code: 'KeyK',
          label: '⌘ + K'
        },
        openInNewTab: false,
        viewMode: 'grid',
        showSystem: false
      },
      favorites: []
    },
    stats: { total: 0, system: 0, noPage: 0 },
    activeCategory: 'ALL',
    searchQuery: '',
    selectedIndex: 0,
    isModalOpen: false,
    isRecordingShortcut: false,
    isRepositioning: false,
    justDragged: false,
    dragSrcIndex: null,
    anchorObserver: null
  };

  function getCsrfToken() {
    if (state.csrfToken) return state.csrfToken;
    if (window.UP_CSRF_TOKEN) return window.UP_CSRF_TOKEN;
    if (typeof window.csrf_token !== 'undefined' && window.csrf_token) return window.csrf_token;

    const rootEl = document.getElementById('up-settings-root');
    if (rootEl && rootEl.dataset.csrf) return rootEl.dataset.csrf;

    const inputEl = document.querySelector('input[name="csrf_token"]');
    if (inputEl && inputEl.value) return inputEl.value;

    return '';
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const INSTALLED_TAB = '__INSTALLED__';

  function safeUrl(url) {
    const u = String(url || '');
    return u.startsWith('/') && !u.startsWith('//') ? u : '/Plugins';
  }

  // Lista wtyczek widocznych wg ustawienia „Pokaż strony systemowe”
  function visiblePlugins() {
    return state.config.settings.showSystem ? state.plugins : state.plugins.filter(p => !p.system);
  }

  function showToast(msg) {
    let toast = document.getElementById('up-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'up-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.remove('show'), 2800);
  }

  function renderIconHtml(iconObj) {
    if (!iconObj) return '<i class="fa fa-puzzle-piece"></i>';
    if (iconObj.type === 'img') {
      return `<img src="${escapeHtml(iconObj.value)}" alt="" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-block';"><i class="fa fa-puzzle-piece" style="display:none"></i>`;
    }
    const v = String(iconObj.value || 'fa-puzzle-piece');
    const cls = (v.startsWith('fa ') || v.startsWith('icon-')) ? v : `fa ${v}`;
    return `<i class="${escapeHtml(cls)}"></i>`;
  }

  function codeToKeyLabel(code, fallbackKey) {
    if (!code) return (fallbackKey || '').toUpperCase();
    if (code.startsWith('Key')) return code.slice(3).toUpperCase();
    if (code.startsWith('Digit')) return code.slice(5);
    const specialMap = {
      Space: 'Space',
      Backquote: '`',
      Minus: '-',
      Equal: '=',
      BracketLeft: '[',
      BracketRight: ']',
      Backslash: '\\',
      Semicolon: ';',
      Quote: "'",
      Comma: ',',
      Period: '.',
      Slash: '/'
    };
    return specialMap[code] || code;
  }

  function formatShortcutLabel(sc) {
    const parts = [];
    if (IS_MAC) {
      if (sc.ctrl) parts.push('⌃');
      if (sc.alt) parts.push('⌥');
      if (sc.shift) parts.push('⇧');
      if (sc.meta) parts.push('⌘');
    } else {
      if (sc.ctrl) parts.push('Ctrl');
      if (sc.alt) parts.push('Alt');
      if (sc.shift) parts.push('Shift');
      if (sc.meta) parts.push('Win');
    }
    parts.push(codeToKeyLabel(sc.code, sc.code));
    return parts.join(' + ');
  }

  async function fetchState() {
    try {
      const res = await fetch(`${API_URL}?action=init`, { cache: 'no-store' });
      const data = await res.json();
      if (data.ok) {
        state.plugins = data.plugins || [];
        state.stats = data.stats || state.stats;
        state.config = data.config || state.config;
        if (data.csrf_token) {
          state.csrfToken = data.csrf_token;
          window.UP_CSRF_TOKEN = data.csrf_token;
        }
        placeNavbarButton(state.config.settings.buttonPosition || 'before-server-panel');
        updateShortcutLabels();
        renderModalContent();
        if (document.getElementById('up-settings-root')) {
          renderSettingsPage();
        }
      }
    } catch (err) {
      console.error('[Ulubione] Błąd pobierania danych:', err);
    }
  }

  async function persistConfig(customMsg, partial) {
    try {
      const csrf = getCsrfToken();

      const formBody = new URLSearchParams();
      formBody.append('csrf_token', csrf);
      formBody.append('up_csrf', csrf);
      formBody.append('action', 'save');
      formBody.append('payload', JSON.stringify(partial || state.config));

      const res = await fetch(`${API_URL}?action=save`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
          'X-Ulubione-Csrf': csrf
        },
        body: formBody.toString()
      });

      const rawText = await res.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch (parseErr) {
        console.error('[Ulubione] Nieoczekiwana odpowiedź serwera (HTTP ' + res.status + '):', rawText);
        showToast('Błąd zapisu (HTTP ' + res.status + '): ' + rawText.slice(0, 80));
        return;
      }

      if (data.ok && partial) {
        showToast(customMsg || 'Zapisano');
      } else if (data.ok) {
        state.config = data.config;
        placeNavbarButton(state.config.settings.buttonPosition || 'before-server-panel');
        updateShortcutLabels();
        renderModalContent();
        if (document.getElementById('up-settings-root')) renderSettingsPage();
        showToast(customMsg || 'Zapisano ustawienia wtyczki Ulubione');
      } else {
        showToast('Błąd zapisu: ' + (data.error || 'nieznany'));
        console.error('[Ulubione] Zapis odrzucony (HTTP ' + res.status + '):', data);
      }
    } catch (err) {
      console.error('[Ulubione] Błąd zapisu:', err);
      showToast('Błąd połączenia z serwerem');
    }
  }

  function applyCustomCoords(btn) {
    const coords = state.config.settings.customCoords || { xPercent: 64.0, yPx: 34 };
    const docWidth = document.documentElement.clientWidth || window.innerWidth;
    const xPx = Math.max(8, Math.min(docWidth - (btn.offsetWidth || 130) - 8, (coords.xPercent / 100) * docWidth));
    const yPx = Math.max(4, coords.yPx);
    btn.style.left = `${Math.round(xPx)}px`;
    btn.style.top = `${Math.round(yPx)}px`;
  }

  function findServerPanelAnchor() {
    const header = document.getElementById('header') || document.querySelector('header');
    if (!header) return null;

    const knownSelectors = [
      '#header .nav-right',
      '#header .header-right',
      '#header unraid-user-profile',
      '#header unraid-header-os-version',
      '#header .upc-header',
      '#header #bell'
    ];

    for (const sel of knownSelectors) {
      const el = document.querySelector(sel);
      if (el) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && rect.left > window.innerWidth * 0.35) {
          return el;
        }
      }
    }

    let bestTarget = null;
    let minLeft = Infinity;

    function walkNodes(root) {
      if (!root) return;
      const children = root.children || [];
      for (const el of children) {
        if (el.id === 'up-nav-trigger') continue;

        if (el.shadowRoot) {
          walkNodes(el.shadowRoot);
        }

        const rect = el.getBoundingClientRect();
        const docTop = rect.top + window.scrollY;
        if (rect.width > 10 && rect.height > 8 && docTop >= 0 && docTop < 95 && rect.left > window.innerWidth * 0.4) {
          const txt = (el.textContent || '').trim();
          const isLowerRow = docTop >= 20 || rect.height >= 34;
          if (isLowerRow && txt.length > 0 && rect.left < minLeft) {
            minLeft = rect.left;
            bestTarget = el;
          }
        }

        if (el.children && el.children.length > 0) {
          walkNodes(el);
        }
      }
    }

    walkNodes(header);
    return bestTarget;
  }

  function anchorBeforeServerPanel(btn) {
    document.body.appendChild(btn);
    const anchor = findServerPanelAnchor();
    if (!anchor) {
      btn.style.left = 'auto';
      btn.style.right = '340px';
      btn.style.top = '34px';
      return;
    }

    const rect = anchor.getBoundingClientRect();
    const docLeft = rect.left + window.scrollX;
    const docTop = rect.top + window.scrollY;

    const btnWidth = btn.offsetWidth || 130;
    const btnHeight = btn.offsetHeight || 32;

    const targetLeft = Math.max(240, Math.round(docLeft - btnWidth - 16));
    const centerY = rect.height > 44
      ? docTop + rect.height * 0.66 - btnHeight / 2
      : docTop + rect.height / 2 - btnHeight / 2;

    btn.style.left = `${targetLeft}px`;
    btn.style.top = `${Math.max(6, Math.round(centerY))}px`;
  }

  function startAnchorTracking() {
    if (state.anchorObserver) return;
    const header = document.getElementById('header') || document.body;
    let timer = null;
    state.anchorObserver = new MutationObserver(() => {
      if (timer) return; // debounce – nagłówek Unraid aktualizuje się bardzo często
      timer = setTimeout(() => {
        timer = null;
        if (state.config.settings.buttonPosition === 'before-server-panel' && !state.isRepositioning) {
          const btn = document.getElementById('up-nav-trigger');
          if (btn) anchorBeforeServerPanel(btn);
        }
      }, 200);
    });
    state.anchorObserver.observe(header, { childList: true, subtree: true });
  }

  function placeNavbarButton(position) {
    let btn = document.getElementById('up-nav-trigger');
    const scLabel = (state.config.settings.shortcutObj && state.config.settings.shortcutObj.label) || '⌘ + K';

    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'up-nav-trigger';
      btn.type = 'button';
      btn.title = 'Ulubione – szybki dostęp do wtyczek';
      btn.innerHTML = `<i class="fa fa-star"></i><span>Ulubione</span><kbd id="up-nav-kbd">${escapeHtml(scLabel)}</kbd>`;

      btn.addEventListener('click', (e) => {
        if (state.isRepositioning || state.justDragged) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        openModal();
      });

      setupButtonDragging(btn);
    }

    btn.className = '';
    btn.removeAttribute('style');
    btn.classList.add(`pos-${position}`);
    if (state.isRepositioning) {
      btn.classList.add('up-reposition-active');
    }

    if (position === 'before-server-panel') {
      document.body.appendChild(btn);
      anchorBeforeServerPanel(btn);
      startAnchorTracking();
      setTimeout(() => {
        if (state.config.settings.buttonPosition === 'before-server-panel' && !state.isRepositioning) {
          anchorBeforeServerPanel(btn);
        }
      }, 350);
      setTimeout(() => {
        if (state.config.settings.buttonPosition === 'before-server-panel' && !state.isRepositioning) {
          anchorBeforeServerPanel(btn);
        }
      }, 1100);
      return;
    }

    if (position === 'custom') {
      document.body.appendChild(btn);
      applyCustomCoords(btn);
      return;
    }

    if (position === 'hidden' || position === 'float-bottom-right' || position === 'float-bottom-left') {
      document.body.appendChild(btn);
      if (state.isRepositioning) applyCustomCoords(btn);
      return;
    }

    if (position === 'main-nav') {
      const navBar =
        document.querySelector('#nav-block #nav-item')?.parentElement ||
        document.querySelector('#nav-block') ||
        document.querySelector('.tabs');
      if (navBar) {
        navBar.appendChild(btn);
        return;
      }
    }

    if (position === 'header-left') {
      const leftBlock =
        document.querySelector('#header .logo')?.parentElement ||
        document.querySelector('#header > div:first-child') ||
        document.querySelector('#header');
      if (leftBlock) {
        leftBlock.appendChild(btn);
        return;
      }
    }

    document.body.appendChild(btn);
    anchorBeforeServerPanel(btn);
  }

  function setupButtonDragging(btn) {
    let dragging = false;
    let offsetX = 0;
    let offsetY = 0;

    btn.addEventListener('pointerdown', (e) => {
      if (!state.isRepositioning) return;
      e.preventDefault();
      dragging = true;
      state.justDragged = false;
      const rect = btn.getBoundingClientRect();
      offsetX = e.pageX - (rect.left + window.scrollX);
      offsetY = e.pageY - (rect.top + window.scrollY);
      btn.setPointerCapture(e.pointerId);
    });

    btn.addEventListener('pointermove', (e) => {
      if (!dragging || !state.isRepositioning) return;
      state.justDragged = true;

      const docWidth = document.documentElement.clientWidth || window.innerWidth;
      const docHeight = Math.max(document.documentElement.scrollHeight, window.innerHeight);

      const maxLeft = docWidth - btn.offsetWidth - 6;
      const maxTop = docHeight - btn.offsetHeight - 6;
      const newLeft = Math.max(6, Math.min(maxLeft, e.pageX - offsetX));
      const newTop = Math.max(4, Math.min(maxTop, e.pageY - offsetY));

      btn.style.left = `${Math.round(newLeft)}px`;
      btn.style.top = `${Math.round(newTop)}px`;

      state.config.settings.buttonPosition = 'custom';
      state.config.settings.customCoords = {
        xPercent: Number(((newLeft / docWidth) * 100).toFixed(2)),
        yPx: Math.round(newTop)
      };

      const selPos = document.getElementById('up-opt-position');
      if (selPos) selPos.value = 'custom';
    });

    btn.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      try { btn.releasePointerCapture(e.pointerId); } catch (_) {}
      setTimeout(() => { state.justDragged = false; }, 120);
    });
  }

  function toggleRepositionMode(forceState) {
    state.isRepositioning = typeof forceState === 'boolean' ? forceState : !state.isRepositioning;
    const banner = document.getElementById('up-drag-banner');
    const toggleBtn = document.getElementById('up-reposition-mode-btn');

    if (banner) banner.style.display = state.isRepositioning ? 'flex' : 'none';
    if (toggleBtn) toggleBtn.classList.toggle('active', state.isRepositioning);

    if (state.isRepositioning) {
      const btn = document.getElementById('up-nav-trigger');
      const docWidth = document.documentElement.clientWidth || window.innerWidth;
      if (btn && state.config.settings.buttonPosition !== 'custom') {
        const rect = btn.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          state.config.settings.customCoords = {
            xPercent: Number((((rect.left + window.scrollX) / docWidth) * 100).toFixed(2)),
            yPx: Math.round(rect.top + window.scrollY)
          };
        }
        state.config.settings.buttonPosition = 'custom';
        const selPos = document.getElementById('up-opt-position');
        if (selPos) selPos.value = 'custom';
      }
    }

    placeNavbarButton(state.config.settings.buttonPosition);
  }

  function updateShortcutLabels() {
    const scLabel = (state.config.settings.shortcutObj && state.config.settings.shortcutObj.label) || '⌘ + K';
    const navKbd = document.getElementById('up-nav-kbd');
    const badge = document.getElementById('up-shortcut-badge');
    const recorder = document.getElementById('up-shortcut-recorder');

    if (navKbd) navKbd.textContent = scLabel;
    if (badge) badge.textContent = scLabel;
    if (recorder && !state.isRecordingShortcut) recorder.value = scLabel;
  }

  function startShortcutRecording() {
    const recorder = document.getElementById('up-shortcut-recorder');
    const recordBtn = document.getElementById('up-record-btn');
    if (!recorder) return;

    state.isRecordingShortcut = true;
    recorder.classList.add('is-recording');
    recorder.value = 'Wciśnij skrót...';
    if (recordBtn) {
      recordBtn.innerHTML = `<i class="fa fa-circle" style="color: var(--up-accent);"></i><span>Słucham...</span>`;
    }
    recorder.focus();
  }

  function stopShortcutRecording() {
    const recorder = document.getElementById('up-shortcut-recorder');
    const recordBtn = document.getElementById('up-record-btn');
    state.isRecordingShortcut = false;
    if (recorder) {
      recorder.classList.remove('is-recording');
      recorder.value = (state.config.settings.shortcutObj && state.config.settings.shortcutObj.label) || '⌘ + K';
    }
    if (recordBtn) {
      recordBtn.innerHTML = `<i class="fa fa-circle"></i><span>Nagraj</span>`;
    }
  }

  function handleShortcutRecordKeydown(e) {
    if (!state.isRecordingShortcut) return false;

    e.preventDefault();
    e.stopPropagation();

    if (e.key === 'Escape') {
      stopShortcutRecording();
      return true;
    }

    const modifierCodes = new Set([
      'MetaLeft', 'MetaRight', 'AltLeft', 'AltRight',
      'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'CapsLock'
    ]);
    if (modifierCodes.has(e.code)) {
      return true;
    }

    if (!e.metaKey && !e.altKey && !e.ctrlKey) {
      showToast('Użyj klawisza modyfikującego (np. ⌘ Command, ⌥ Option lub ⌃ Control) + litera');
      return true;
    }

    const newShortcut = {
      meta: !!e.metaKey,
      alt: !!e.altKey,
      ctrl: !!e.ctrlKey,
      shift: !!e.shiftKey,
      code: e.code,
      label: ''
    };
    newShortcut.label = formatShortcutLabel(newShortcut);

    state.config.settings.shortcutObj = newShortcut;
    stopShortcutRecording();
    updateShortcutLabels();
    showToast(`Nagrano skrót: ${newShortcut.label} (kliknij "Zapisz zmiany")`);
    return true;
  }

  function createModalDOM() {
    if (document.getElementById('up-modal-backdrop')) return;

    const backdrop = document.createElement('div');
    backdrop.id = 'up-modal-backdrop';
    backdrop.innerHTML = `
      <div id="up-modal" role="dialog" aria-modal="true" aria-label="Ulubione">
        <div class="up-modal-search-bar">
          <i class="fa fa-search"></i>
          <input type="text" id="up-modal-search" placeholder="Szukaj ulubionej lub dowolnej zainstalowanej wtyczki..." autocomplete="off">
          <div class="up-modal-controls">
            <button type="button" id="up-view-grid-btn" class="up-icon-btn" title="Widok siatki"><i class="fa fa-th-large"></i></button>
            <button type="button" id="up-view-list-btn" class="up-icon-btn" title="Widok listy"><i class="fa fa-list"></i></button>
            <a href="/Settings/Ulubione" class="up-icon-btn" title="Konfiguruj Ulubione"><i class="fa fa-cog"></i></a>
            <button type="button" id="up-close-modal-btn" class="up-icon-btn" title="Zamknij (Esc)"><i class="fa fa-times"></i></button>
          </div>
        </div>
        <div id="up-category-tabs" class="up-category-tabs"></div>
        <div id="up-modal-body" class="up-modal-body"></div>
        <div class="up-modal-footer">
          <span><kbd>↑</kbd> <kbd>↓</kbd> nawigacja &nbsp;•&nbsp; <kbd>Enter</kbd> otwórz &nbsp;•&nbsp; <kbd>Esc</kbd> zamknij</span>
          <a href="/Settings/Ulubione" style="color: var(--up-accent); text-decoration: none; font-weight: 600;">
            <i class="fa fa-sliders"></i> Zarządzaj wtyczkami
          </a>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });

    document.getElementById('up-close-modal-btn').addEventListener('click', closeModal);

    const searchInput = document.getElementById('up-modal-search');
    searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value.trim().toLowerCase();
      state.selectedIndex = 0;
      renderModalContent();
    });

    document.getElementById('up-view-grid-btn').addEventListener('click', () => {
      state.config.settings.viewMode = 'grid';
      renderModalContent();
      persistConfig('Zapisano układ katalogu', { settings: { viewMode: 'grid' } });
    });

    document.getElementById('up-view-list-btn').addEventListener('click', () => {
      state.config.settings.viewMode = 'list';
      renderModalContent();
      persistConfig('Zapisano układ katalogu', { settings: { viewMode: 'list' } });
    });
  }

  function openModal() {
    createModalDOM();
    const backdrop = document.getElementById('up-modal-backdrop');
    const input = document.getElementById('up-modal-search');
    state.isModalOpen = true;
    state.searchQuery = '';
    state.selectedIndex = 0;
    input.value = '';
    renderModalContent();
    backdrop.classList.add('up-open');
    setTimeout(() => input.focus(), 30);
  }

  function closeModal() {
    const backdrop = document.getElementById('up-modal-backdrop');
    if (backdrop) {
      backdrop.classList.remove('up-open');
    }
    state.isModalOpen = false;
  }

  function getResolvedFavorites() {
    const pluginMap = new Map(state.plugins.map(p => [p.id, p]));
    const resolved = [];
    for (const fav of state.config.favorites) {
      const p = pluginMap.get(fav.id);
      if (p) {
        resolved.push({
          ...p,
          displayTitle: fav.alias || p.title,
          category: fav.category || 'Ogólne',
          isFavorite: true
        });
      }
    }
    return resolved;
  }

  function pluginMetaLine(item) {
    const bits = [item.category || item.menu];
    if (item.hasPage === false) bits.push('bez strony WWW');
    else bits.push(item.url);
    return bits.filter(Boolean).join(' • ');
  }

  function renderModalContent() {
    const body = document.getElementById('up-modal-body');
    const tabsContainer = document.getElementById('up-category-tabs');
    if (!body || !tabsContainer) return;

    const viewMode = state.config.settings.viewMode || 'grid';
    document.getElementById('up-view-grid-btn')?.classList.toggle('active', viewMode === 'grid');
    document.getElementById('up-view-list-btn')?.classList.toggle('active', viewMode === 'list');

    const installed = visiblePlugins();
    const favorites = getResolvedFavorites();
    const favIds = new Set(favorites.map(f => f.id));
    const q = state.searchQuery;

    const categories = ['ALL', ...new Set(favorites.map(f => f.category)), INSTALLED_TAB];
    if (!categories.includes(state.activeCategory)) {
      state.activeCategory = 'ALL';
    }

    tabsContainer.innerHTML = categories.map(cat => {
      let label;
      if (cat === 'ALL') label = `Wszystkie ulubione (${favorites.length})`;
      else if (cat === INSTALLED_TAB) label = `Zainstalowane wtyczki (${installed.length})`;
      else label = escapeHtml(cat);
      const activeCls = state.activeCategory === cat ? 'active' : '';
      return `<button type="button" class="up-cat-pill ${activeCls}" data-cat="${escapeHtml(cat)}">${label}</button>`;
    }).join('');

    tabsContainer.querySelectorAll('.up-cat-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        state.activeCategory = pill.dataset.cat;
        state.selectedIndex = 0;
        renderModalContent();
      });
    });

    const matchesQuery = (p, extra) => !q ||
      p.title.toLowerCase().includes(q) ||
      p.plugin.toLowerCase().includes(q) ||
      (extra || '').toLowerCase().includes(q);

    const showInstalledTab = state.activeCategory === INSTALLED_TAB;
    let filteredFavs = [];
    let otherMatches = [];

    if (showInstalledTab) {
      otherMatches = installed
        .filter(p => matchesQuery(p, p.menu))
        .map(p => ({ ...p, displayTitle: p.title, category: p.menu, isFavorite: favIds.has(p.id) }));
    } else {
      filteredFavs = favorites.filter(item => {
        const matchesCat = state.activeCategory === 'ALL' || item.category === state.activeCategory;
        return matchesCat && (!q ||
          item.displayTitle.toLowerCase().includes(q) ||
          item.title.toLowerCase().includes(q) ||
          item.plugin.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q));
      });
      if (q.length > 0) {
        otherMatches = installed
          .filter(p => !favIds.has(p.id) && matchesQuery(p, p.menu))
          .map(p => ({ ...p, displayTitle: p.title, category: p.menu, isFavorite: false }));
      }
    }

    const combinedList = [...filteredFavs, ...otherMatches];
    if (state.selectedIndex >= combinedList.length) {
      state.selectedIndex = Math.max(0, combinedList.length - 1);
    }

    const targetAttr = state.config.settings.openInNewTab ? ' target="_blank" rel="noopener"' : '';
    let globalIdx = 0;

    const renderTiles = (items) => items.map(item => {
      const idx = globalIdx++;
      const selectedCls = idx === state.selectedIndex ? 'up-selected' : '';
      const star = item.isFavorite && showInstalledTab ? '<i class="fa fa-star up-tile-star" title="Ulubiona"></i>' : '';
      return `
        <a href="${escapeHtml(safeUrl(item.url))}" class="up-plugin-tile ${selectedCls}" data-idx="${idx}"${targetAttr}>
          <div class="up-plugin-icon">${renderIconHtml(item.icon)}</div>
          <div class="up-plugin-info">
            <div class="up-plugin-title">${escapeHtml(item.displayTitle)}</div>
            <div class="up-plugin-meta">${escapeHtml(pluginMetaLine(item))}</div>
          </div>
          ${star}
        </a>
      `;
    }).join('');

    let html = '';
    if (filteredFavs.length > 0) {
      html += `<div class="up-section-label">Ulubione</div>`;
      html += `<div class="up-items-container view-${viewMode}">${renderTiles(filteredFavs)}</div>`;
    } else if (!q && !showInstalledTab) {
      html += `
        <div class="up-empty-state">
          <p><i class="fa fa-star-o fa-2x" style="color: var(--up-accent); margin-bottom: 8px;"></i></p>
          <p>Nie masz jeszcze dodanych żadnych ulubionych wtyczek.</p>
          <p>Zacznij wpisywać nazwę powyżej, otwórz zakładkę <strong>Zainstalowane wtyczki</strong> lub przejdź do <a href="/Settings/Ulubione" style="color: var(--up-accent);">Ustawień</a>, aby przypiąć swoje wtyczki.</p>
        </div>
      `;
    }

    if (otherMatches.length > 0) {
      const label = showInstalledTab ? 'Wszystkie zainstalowane wtyczki' : 'Pozostałe zainstalowane wtyczki';
      html += `<div class="up-section-label" style="margin-top: ${filteredFavs.length ? 16 : 2}px;">${label}</div>`;
      html += `<div class="up-items-container view-${viewMode}">${renderTiles(otherMatches)}</div>`;
    }

    if (!html || (q && combinedList.length === 0)) {
      html = `<div class="up-empty-state">Brak wyników dla „${escapeHtml(state.searchQuery)}”.</div>`;
    }

    body.innerHTML = html;

    body.querySelectorAll('.up-plugin-tile').forEach(tile => {
      tile.addEventListener('mouseenter', () => {
        state.selectedIndex = Number(tile.dataset.idx);
        body.querySelectorAll('.up-plugin-tile').forEach(t => t.classList.remove('up-selected'));
        tile.classList.add('up-selected');
      });
    });
  }

  function handleGlobalKeydown(e) {
    if (handleShortcutRecordKeydown(e)) {
      return;
    }

    const sc = state.config.settings.shortcutObj;
    if (sc && sc.code) {
      const matchesModifiers =
        !!e.metaKey === !!sc.meta &&
        !!e.altKey === !!sc.alt &&
        !!e.ctrlKey === !!sc.ctrl &&
        !!e.shiftKey === !!sc.shift;

      if (matchesModifiers && e.code === sc.code) {
        e.preventDefault();
        e.stopPropagation();
        state.isModalOpen ? closeModal() : openModal();
        return;
      }
    }

    if (!state.isModalOpen) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      closeModal();
      return;
    }

    const tiles = document.querySelectorAll('#up-modal-body .up-plugin-tile');
    if (tiles.length === 0) return;

    const searchEmpty = !(document.getElementById('up-modal-search')?.value);
    const horiz = (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !searchEmpty;
    if (horiz) return; // nie przejmuj kursora w polu wyszukiwania

    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      state.selectedIndex = (state.selectedIndex + 1) % tiles.length;
      updateModalSelection(tiles);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      state.selectedIndex = (state.selectedIndex - 1 + tiles.length) % tiles.length;
      updateModalSelection(tiles);
    } else if (e.key === 'Enter') {
      const activeTile = tiles[state.selectedIndex];
      if (activeTile) {
        e.preventDefault();
        activeTile.click();
      }
    }
  }

  function updateModalSelection(tiles) {
    tiles.forEach((t, i) => {
      const isSel = i === state.selectedIndex;
      t.classList.toggle('up-selected', isSel);
      if (isSel) t.scrollIntoView({ block: 'nearest' });
    });
  }

  function renderSettingsPage() {
    const root = document.getElementById('up-settings-root');
    if (!root) return;

    const selPos = document.getElementById('up-opt-position');
    const chkNewTab = document.getElementById('up-opt-newtab');
    const selView = document.getElementById('up-opt-viewmode');
    const recorder = document.getElementById('up-shortcut-recorder');

    if (selPos) selPos.value = state.config.settings.buttonPosition || 'before-server-panel';
    if (chkNewTab) chkNewTab.checked = !!state.config.settings.openInNewTab;
    const chkSys = document.getElementById('up-opt-showsystem');
    if (chkSys) chkSys.checked = !!state.config.settings.showSystem;
    if (selView) selView.value = state.config.settings.viewMode || 'grid';
    if (recorder && state.config.settings.shortcutObj) {
      recorder.value = state.config.settings.shortcutObj.label || '⌘ + K';
    }

    renderAvailablePluginsList();
    renderFavoritesSortableList();
  }

  function renderAvailablePluginsList() {
    const container = document.getElementById('up-available-list');
    const countEl = document.getElementById('up-available-count');
    const searchInput = document.getElementById('up-available-search');
    if (!container) return;

    const filter = (searchInput?.value || '').trim().toLowerCase();
    const favSet = new Set(state.config.favorites.map(f => f.id));
    const all = visiblePlugins();

    const filtered = all.filter(p =>
      !filter ||
      p.title.toLowerCase().includes(filter) ||
      p.plugin.toLowerCase().includes(filter) ||
      p.menu.toLowerCase().includes(filter)
    );

    if (countEl) countEl.textContent = String(all.length);

    if (filtered.length === 0) {
      container.innerHTML = `<div class="up-empty-state">${all.length ? 'Brak wyników wyszukiwania.' : 'Nie znaleziono żadnych wtyczek.'}</div>`;
      return;
    }

    container.innerHTML = filtered.map(p => {
      const isFav = favSet.has(p.id);
      const metaBits = [p.hasPage === false ? 'bez strony WWW' : p.url];
      if (p.version) metaBits.push('v' + p.version);
      if (p.system) metaBits.push('systemowa');
      return `
        <div class="up-avail-row">
          <div class="up-plugin-icon">${renderIconHtml(p.icon)}</div>
          <div class="up-plugin-info">
            <div class="up-plugin-title">${escapeHtml(p.title)}</div>
            <div class="up-plugin-meta">${escapeHtml(metaBits.join(' • '))}</div>
          </div>
          <button type="button" class="up-star-toggle ${isFav ? 'is-fav' : ''}" data-id="${escapeHtml(p.id)}" title="${isFav ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'}">
            <i class="fa ${isFav ? 'fa-star' : 'fa-star-o'}"></i>
          </button>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.up-star-toggle').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id;
        const idx = state.config.favorites.findIndex(f => f.id === id);
        if (idx >= 0) {
          state.config.favorites.splice(idx, 1);
        } else {
          state.config.favorites.push({ id, alias: '', category: 'Ogólne' });
        }
        renderAvailablePluginsList();
        renderFavoritesSortableList();
      });
    });
  }

  function renderFavoritesSortableList() {
    const container = document.getElementById('up-favorites-sortable');
    const countEl = document.getElementById('up-fav-count');
    if (!container) return;

    const pluginMap = new Map(state.plugins.map(p => [p.id, p]));
    if (countEl) countEl.textContent = String(state.config.favorites.length);

    if (state.config.favorites.length === 0) {
      container.innerHTML = `<div class="up-empty-state">Brak wybranych wtyczek. Kliknij gwiazdkę przy wtyczce po lewej stronie, aby dodać ją do katalogu.</div>`;
      return;
    }

    container.innerHTML = state.config.favorites.map((fav, index) => {
      const meta = pluginMap.get(fav.id);
      const origTitle = meta ? meta.title : fav.id;
      const iconHtml = meta ? renderIconHtml(meta.icon) : '<i class="fa fa-puzzle-piece"></i>';

      return `
        <div class="up-fav-row" draggable="true" data-index="${index}">
          <span class="up-drag-handle" title="Przeciągnij, aby zmienić kolejność"><i class="fa fa-bars"></i></span>
          <div class="up-plugin-icon">${iconHtml}</div>
          <div class="up-fav-fields">
            <input type="text" class="up-input up-alias-input" data-index="${index}" value="${escapeHtml(fav.alias)}" placeholder="Alias (domyślnie: ${escapeHtml(origTitle)})">
            <input type="text" class="up-input up-cat-input" data-index="${index}" value="${escapeHtml(fav.category)}" placeholder="Kategoria (np. System, Sieć)">
          </div>
          <button type="button" class="up-remove-btn" data-index="${index}" title="Usuń z ulubionych">
            <i class="fa fa-trash"></i>
          </button>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.up-alias-input').forEach(inp => {
      inp.addEventListener('input', (e) => {
        state.config.favorites[Number(e.target.dataset.index)].alias = e.target.value;
      });
    });

    container.querySelectorAll('.up-cat-input').forEach(inp => {
      inp.addEventListener('input', (e) => {
        state.config.favorites[Number(e.target.dataset.index)].category = e.target.value;
      });
    });

    container.querySelectorAll('.up-remove-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.config.favorites.splice(Number(btn.dataset.index), 1);
        renderAvailablePluginsList();
        renderFavoritesSortableList();
      });
    });

    container.querySelectorAll('.up-fav-row').forEach(row => {
      row.addEventListener('dragstart', (e) => {
        state.dragSrcIndex = Number(row.dataset.index);
        row.classList.add('up-dragging');
        e.dataTransfer.effectAllowed = 'move';
      });

      row.addEventListener('dragend', () => {
        row.classList.remove('up-dragging');
        container.querySelectorAll('.up-fav-row').forEach(r => r.classList.remove('up-drag-over'));
      });

      row.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        row.classList.add('up-drag-over');
      });

      row.addEventListener('dragleave', () => {
        row.classList.remove('up-drag-over');
      });

      row.addEventListener('drop', (e) => {
        e.preventDefault();
        const targetIndex = Number(row.dataset.index);
        if (state.dragSrcIndex !== null && state.dragSrcIndex !== targetIndex) {
          const [movedItem] = state.config.favorites.splice(state.dragSrcIndex, 1);
          state.config.favorites.splice(targetIndex, 0, movedItem);
          renderFavoritesSortableList();
        }
      });
    });
  }

  function bindSettingsEvents() {
    const recorder = document.getElementById('up-shortcut-recorder');
    const recordBtn = document.getElementById('up-record-btn');
    if (recorder) {
      recorder.addEventListener('click', startShortcutRecording);
      recorder.addEventListener('blur', () => {
        if (state.isRecordingShortcut) stopShortcutRecording();
      });
    }
    if (recordBtn) {
      recordBtn.addEventListener('mousedown', (e) => e.preventDefault()); // nie odbieraj fokusu polu nagrywania
      recordBtn.addEventListener('click', (e) => {
        e.preventDefault();
        state.isRecordingShortcut ? stopShortcutRecording() : startShortcutRecording();
      });
    }

    const selPos = document.getElementById('up-opt-position');
    if (selPos) {
      selPos.addEventListener('change', () => {
        if (selPos.value === 'custom') {
          toggleRepositionMode(true); // zapamiętuje bieżące współrzędne przycisku przed przełączeniem
        } else {
          state.config.settings.buttonPosition = selPos.value;
          toggleRepositionMode(false);
          placeNavbarButton(selPos.value);
        }
      });
    }

    const reposBtn = document.getElementById('up-reposition-mode-btn');
    if (reposBtn) {
      reposBtn.addEventListener('click', () => toggleRepositionMode());
    }

    const finishDragBtn = document.getElementById('up-finish-drag-btn');
    if (finishDragBtn) {
      finishDragBtn.addEventListener('click', () => {
        toggleRepositionMode(false);
        persistConfig('Zapisano nową pozycję przycisku');
      });
    }

    const saveBtn = document.getElementById('up-save-settings-btn');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        if (state.isRepositioning) toggleRepositionMode(false);
        state.config.settings.buttonPosition = document.getElementById('up-opt-position')?.value || 'before-server-panel';
        state.config.settings.openInNewTab = !!document.getElementById('up-opt-newtab')?.checked;
        state.config.settings.showSystem = !!document.getElementById('up-opt-showsystem')?.checked;
        state.config.settings.viewMode = document.getElementById('up-opt-viewmode')?.value || 'grid';
        persistConfig();
      });
    }

    const openModalBtn = document.getElementById('up-open-modal-btn');
    if (openModalBtn) {
      openModalBtn.addEventListener('click', openModal);
    }

    const chkSys = document.getElementById('up-opt-showsystem');
    if (chkSys) {
      chkSys.addEventListener('change', () => {
        state.config.settings.showSystem = chkSys.checked;
        renderAvailablePluginsList();
        renderModalContent();
      });
    }

    const availSearch = document.getElementById('up-available-search');
    if (availSearch) {
      availSearch.addEventListener('input', renderAvailablePluginsList);
    }
  }

  window.addEventListener('resize', () => {
    const pos = state.config.settings.buttonPosition;
    const btn = document.getElementById('up-nav-trigger');
    if (!btn) return;
    if (pos === 'before-server-panel' && !state.isRepositioning) {
      anchorBeforeServerPanel(btn);
    } else if (pos === 'custom') {
      applyCustomCoords(btn);
    }
  });

  document.addEventListener('DOMContentLoaded', () => {
    placeNavbarButton(state.config.settings.buttonPosition);
    createModalDOM();
    bindSettingsEvents();
    fetchState();
  });

  document.addEventListener('keydown', handleGlobalKeydown, true);
})();
