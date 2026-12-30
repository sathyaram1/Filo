// Bootstrap comune delle pagine interne di Filo: tema e dimensione del testo su <html>
// PRIMA del rendering, per evitare il flash. La dimensione è un moltiplicatore di zoom
// salvato nelle impostazioni (pagina Preferenze).

(function () {
  'use strict';

  function applyTheme(theme) {
    let resolved = theme;
    if (theme === 'system' || !theme) {
      resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.dataset.snTheme = resolved;
  }

  // `zoom` di Chromium e non `scale`: ridimensiona testo e layout in modo uniforme che i font
  // siano in px o in rem. Il moltiplicatore è clampato a un range sano.
  function applyTextScale(scale) {
    const n = Number(scale);
    const clamped = Number.isFinite(n) ? Math.min(2, Math.max(0.8, n)) : 1;
    document.documentElement.style.zoom = clamped === 1 ? '' : String(clamped);
    // Il fattore esce anche come variabile CSS: con `zoom > 1` un layout `100vh` sfora e fa
    // comparire una barra che sposta gli elementi (`calc(100vh / var(--sn-zoom))`).
    document.documentElement.style.setProperty('--sn-zoom', String(clamped));
  }

  // Override dei token estetici (#146.1). Il registro (themeTokens.js) è caricato prima di
  // questo file: guardia se una pagina non lo include.
  function applyThemeTokens(tokens) {
    const reg = window.SN_THEME_TOKENS;
    if (reg) reg.applyToDocument(document, tokens || {}, { filo: true });
  }
  // Gli ultimi token arrivati dalle impostazioni, non le anteprime: chi ne ritocca uno parte da qui (#1895).
  let tokenSalvati = null;
  function applicaTokenSalvati(tokens) {
    tokenSalvati = { ...(tokens || {}) };
    applyThemeTokens(tokens);
  }

  // Il segno delle pagine di Filo: gli override dei token girano anche sui siti, e il font dei link vale solo qui.
  document.documentElement.dataset.snPagina = '';

  // Il tema scelto arriva sincrono dal preload (#3179): la lettura qui sotto finisce dopo il primo disegno, e una pagina
  // partita da «system» passava dal tema del sistema a quello dell'utente sotto gli occhi.
  const iniziale = window.SN_TEMA_INIZIALE;
  if (iniziale && typeof iniziale === 'object') {
    if (iniziale.theme) window.SN_PAGE_THEME = iniziale.theme;
    applyTheme(iniziale.theme || 'system');
    applyTextScale(iniziale.textScale);
    applicaTokenSalvati(iniziale.themeTokens);
  } else {
    applyTheme('system');
  }

  // Le impostazioni reali appena possibile (lo shim chrome.storage arriva dal preload).
  (async function loadAndApply() {
    try {
      const r = await chrome.storage.local.get('settings');
      const s = (r && r.settings) || {};
      if (s.theme) { window.SN_PAGE_THEME = s.theme; applyTheme(s.theme); }
      applyTextScale(s.textScale);
      applicaTokenSalvati(s.themeTokens);
      window.SN_AVVISI?.imposta(s.notifications);
    } catch (_) {}
  })();

  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener?.('change', () => {
      const t = window.SN_PAGE_THEME || 'system';
      if (t === 'system') applyTheme(t);
    });
  }

  // Il canale fra schede è il broadcast `settings_updated`: `chrome.storage.onChanged` NON
  // si propaga fra i WebContentsView, e da solo non aggiornava le tab già aperte.
  function applyFromSettings(s) {
    if (!s) return;
    if (s.theme) { window.SN_PAGE_THEME = s.theme; applyTheme(s.theme); }
    applyTextScale(s.textScale);
    applicaTokenSalvati(s.themeTokens);
    window.SN_AVVISI?.imposta(s.notifications);
  }
  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === 'settings_updated') applyFromSettings(msg.settings);
    });
  } catch (_) {}
  // storage.onChanged resta per un eventuale bridge futuro che lo propaghi: oggi è un no-op.
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes.settings) return;
      applyFromSettings(changes.settings.newValue || {});
    });
  } catch (_) {}

  // ───────────────────────────────────────────────────────────────────────
  // Dropdown custom per i <select> (feedback alpha).
  //
  // Il popup nativo di <select> usa l'highlight blu di sistema e NON rispetta
  // `option:hover` in Chromium: impossibile renderlo arancione coerente con la
  // palette Filo. Sostituiamo quindi il popup nativo con uno custom (div) che
  // controlliamo a CSS, mantenendo però il <select> nativo nel DOM (nascosto)
  // come sorgente di verità: chi legge `.value`, ascolta `change` o usa
  // Playwright `selectOption` continua a funzionare senza modifiche.
  //
  // Il fuoco resta sull'ultimo controllo usato, che è anche quello su cui si
  // chiede a Filo di cambiare idea: saltarlo nel riallineamento gli lascia
  // mostrare il valore vecchio (#667). Si salta solo ciò che l'utente ha sotto le dita ADESSO.
  // Il fuoco da solo non dice che un campo è in uso (#1275): resta lì anche mentre l'utente è nella chat. Conta chi
  // ci ha scritto da poco, nella finestra che ha davanti.
  const CAMPI_DI_TESTO = new Set(['text', 'search', 'url', 'email', 'password', 'tel', 'number', '']);
  const IN_USO_MS = 3000;
  const scrittoIl = new WeakMap();
  try { document.addEventListener('input', (e) => { if (e.target && e.target.nodeType === 1) scrittoIl.set(e.target, Date.now()); }, true); } catch (_) {}
  function staUsandoAdesso(el) {
    if (!el || el.nodeType !== 1) return false;
    try { if (el.matches(':active')) return true; } catch (_) {}
    const doc = el.ownerDocument || document;
    if (el !== doc.activeElement) return false;
    if (typeof doc.hasFocus === 'function' && !doc.hasFocus()) return false;
    if (!(Date.now() - (scrittoIl.get(el) || 0) < IN_USO_MS)) return false;
    if (el.isContentEditable) return true;
    if (el.tagName === 'TEXTAREA') return true;
    return el.tagName === 'INPUT' && CAMPI_DI_TESTO.has(String(el.type || '').toLowerCase());
  }

  // Colori (richiesta esplicita dell'utente): l'opzione SELEZIONATA e quella in
  // HOVER usano lo stesso arancione (--sn-accent) a due opacità diverse
  // (maggiore per la selezionata); quando un'opzione è insieme selezionata e in
  // hover le due opacità si SOMMANO, così l'hover sull'opzione già selezionata
  // dà comunque una risposta visiva. Mai il blu di sistema. (Vedi theme.css.)
  //
  // L'editor è escluso: il suo <select> del font ha una gestione speciale del
  // focus/selezione del documento e si resetta a un placeholder (nessuna
  // opzione persistente da evidenziare).
  function enhanceSelect(select) {
    if (!select || select.dataset.snEnhanced) return;
    if (select.multiple || select.size > 1) return;
    if (select.hasAttribute('data-sn-no-enhance')) return;
    select.dataset.snEnhanced = '1';

    const wrap = document.createElement('div');
    wrap.className = 'sn-select-wrap';
    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sn-select-button';
    button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-expanded', 'false');
    const aria = select.getAttribute('aria-label') || select.getAttribute('title');
    if (aria) button.setAttribute('aria-label', aria);
    const valueEl = document.createElement('span');
    valueEl.className = 'sn-select-value';
    button.appendChild(valueEl);
    const chevron = document.createElement('span');
    chevron.className = 'sn-select-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.textContent = '▾';
    button.appendChild(chevron);
    wrap.appendChild(button);

    const pop = document.createElement('div');
    pop.className = 'sn-select-pop';
    pop.setAttribute('role', 'listbox');
    pop.hidden = true;
    wrap.appendChild(pop);

    let optionEls = [];
    let hoverEl = null;

    function setHover(o) {
      if (hoverEl === o) return;
      if (hoverEl) hoverEl.classList.remove('sn-hover');
      hoverEl = o || null;
      if (hoverEl) hoverEl.classList.add('sn-hover');
    }

    function syncFromSelect() {
      const cur = select.options[select.selectedIndex];
      valueEl.textContent = cur ? cur.textContent : '';
      for (const o of optionEls) {
        const isSel = !!cur && o.dataset.value === cur.value;
        o.classList.toggle('sn-selected', isSel);
        o.setAttribute('aria-selected', isSel ? 'true' : 'false');
      }
    }

    function buildOptions() {
      pop.textContent = '';
      optionEls = [];
      hoverEl = null;
      for (const opt of Array.from(select.options)) {
        const o = document.createElement('div');
        o.className = 'sn-select-option';
        o.setAttribute('role', 'option');
        o.dataset.value = opt.value;
        o.textContent = opt.textContent;
        if (opt.disabled) o.setAttribute('aria-disabled', 'true');
        o.addEventListener('mousemove', () => setHover(o));
        o.addEventListener('click', () => {
          if (opt.disabled) return;
          pick(opt.value);
          close();
          button.focus();
        });
        pop.appendChild(o);
        optionEls.push(o);
      }
      syncFromSelect();
    }

    function pick(value) {
      // Dal setter nativo (l'override più sotto risincronizza la UI), e si notificano i listener.
      select.value = value;
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function moveHover(dir) {
      if (!optionEls.length) return;
      let i = optionEls.indexOf(hoverEl);
      for (let n = 0; n < optionEls.length; n++) {
        i = (i + dir + optionEls.length) % optionEls.length;
        if (optionEls[i].getAttribute('aria-disabled') !== 'true') break;
      }
      setHover(optionEls[i]);
      hoverEl.scrollIntoView({ block: 'nearest' });
    }

    function onDocDown(e) { if (!wrap.contains(e.target)) close(); }
    function onKey(e) {
      if (pop.hidden) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); moveHover(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); moveHover(-1); }
      else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (hoverEl) { pick(hoverEl.dataset.value); close(); button.focus(); }
      } else if (e.key === 'Escape' || e.key === 'Tab') {
        if (e.key === 'Escape') e.preventDefault();
        close();
      }
    }

    function open() {
      // Il bottone non eredita `disabled` dal <select>: senza, una tendina spenta si apriva e cambiava valore.
      if (!pop.hidden || select.disabled) return;
      buildOptions();
      pop.hidden = false;
      wrap.classList.add('sn-open');
      button.setAttribute('aria-expanded', 'true');
      const selEl = optionEls.find((o) => o.classList.contains('sn-selected'));
      setHover(selEl || optionEls[0] || null);
      if (hoverEl) hoverEl.scrollIntoView({ block: 'nearest' });
      document.addEventListener('mousedown', onDocDown, true);
      document.addEventListener('keydown', onKey, true);
    }
    function close() {
      if (pop.hidden) return;
      pop.hidden = true;
      wrap.classList.remove('sn-open');
      button.setAttribute('aria-expanded', 'false');
      setHover(null);
      document.removeEventListener('mousedown', onDocDown, true);
      document.removeEventListener('keydown', onKey, true);
    }

    button.addEventListener('click', () => { pop.hidden ? open() : close(); });
    button.addEventListener('keydown', (e) => {
      if (pop.hidden && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        open();
      }
    });

    // Override di `value`/`selectedIndex` su QUESTA istanza, così i set programmatici
    // risincronizzano la UI custom; i cambi dalla UI passano invece dall'evento `change`.
    const sproto = Object.getPrototypeOf(select);
    for (const prop of ['value', 'selectedIndex']) {
      const d = Object.getOwnPropertyDescriptor(sproto, prop);
      if (!d || !d.set || !d.get) continue;
      Object.defineProperty(select, prop, {
        configurable: true,
        get() { return d.get.call(this); },
        set(v) { d.set.call(this, v); syncFromSelect(); },
      });
    }
    select.addEventListener('change', syncFromSelect);

    // Se le <option> cambiano dopo l'enhancement (preset popolati a runtime) si ricostruisce il
    // popup. Debounce su microtask per non rifare il lavoro a ogni <option> aggiunta in loop.
    let rebuildQueued = false;
    const mo = new MutationObserver(() => {
      if (rebuildQueued) return;
      rebuildQueued = true;
      queueMicrotask(() => {
        rebuildQueued = false;
        if (pop.hidden) syncFromSelect(); else buildOptions();
        // A popup chiuso non serve ricostruire i div finché non si riapre.
      });
    });
    // Anche la scritta di un'opzione cambiata dopo (la scelta di serie che si completa col valore letto): senza, la
    // tendina chiusa mostrava quella di prima (#1412).
    mo.observe(select, { childList: true, subtree: true, characterData: true });

    buildOptions();
  }

  function enhanceSelects(root) {
    const scope = root && root.querySelectorAll ? root : document;
    const list = scope.querySelectorAll
      ? scope.querySelectorAll('select')
      : [];
    list.forEach(enhanceSelect);
  }

  // L'editor ha select speciali (font picker, config moduli): escluso per intero. Nelle URL
  // filo:// la pagina è l'hostname (filo://editor/editor.html → host «editor»).
  const IS_EDITOR = (location.hostname || '') === 'editor';

  if (!IS_EDITOR) {
    const start = () => {
      enhanceSelects(document);
      const obs = new MutationObserver((records) => {
        for (const rec of records) {
          for (const node of rec.addedNodes) {
            if (node.nodeType !== 1) continue;
            if (node.tagName === 'SELECT') enhanceSelect(node);
            // Una lista ne aggiunge migliaia, senza select: si guarda se ce n'è uno prima di cercarli tutti (#3413).
            else if (node.firstElementChild && node.getElementsByTagName('select').length) enhanceSelects(node);
          }
        }
      });
      obs.observe(document.documentElement, { childList: true, subtree: true });
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', start);
    } else {
      start();
    }
  }

  window.SN_PAGE_BOOTSTRAP = { applyTheme, applyTextScale, applyThemeTokens, tokenSalvati: () => tokenSalvati, enhanceSelect, enhanceSelects, staUsandoAdesso };
})();
