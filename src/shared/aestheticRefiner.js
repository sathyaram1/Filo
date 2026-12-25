// Box di raffinamento estetico (#146.4).
//
// Quando Filo cambia un token estetico su richiesta in chat ("rendi i bottoni
// verdi"), applica SUBITO un valore ragionevole; poi la bolla mostra un bottone
// che apre QUESTO box in sovrimpressione per scegliere il valore esatto, con
// anteprima LIVE. Il tipo di controllo deriva dal tipo del token nel registro
// (themeTokens.js): colore → color picker, opacità, raggio, larghezza, durata e
// moltiplicatore → slider, font → menu di famiglie.
//
// È un modulo condiviso (IIFE su globalThis) ma puramente DOM: lo usa la
// dashboard, e si testa in isolamento passando callback-spia (applyLive /
// persist). Le dipendenze arrivano da fuori (Tokens, tema corrente, override
// correnti, applyLive, persist), così il box non sa nulla di IPC o storage.
//
// deps = {
//   Tokens,                 // SN_THEME_TOKENS
//   theme,                  // 'light' | 'dark'
//   overrides,              // mappa { token: valore } corrente (include il
//                           //   valore appena messo da Filo)
//   correnti(),             // facoltativo: la mappa salvata adesso, per gli altri token
//   applyLive(overrides),   // applica live alle superfici, SENZA persistere
//   persist(overrides, token), // persiste il solo `token` (il chiamante può
//                           //   debouncare e fondere con lo stato fresco)
//   doc,                    // document (default: globalThis.document)
// }

(function (global) {
  'use strict';

  function deepGetDoc(deps) {
    return (deps && deps.doc) || (typeof document !== 'undefined' ? document : null);
  }

  function controlTypeFor(name, Tokens) {
    const t = Tokens && Tokens.get && Tokens.get(name);
    const type = t && t.type;
    if (type === 'color' || type === 'opacity' || type === 'size' || type === 'font' || type === 'time' || type === 'factor' || type === 'linea' || type === 'pixel' || type === 'scelta') return type;
    return 'color';
  }

  // Cosa succede al click, per tipo di controllo: sta nell'hover del bottone,
  // non nella sua etichetta (vedi triggerLabel).
  const HINTS = {
    opacity: 'Regola l’opacità',
    size: 'Regola la dimensione',
    font: 'Cambia il font',
    time: 'Regola la durata',
    factor: 'Regola col cursore',
    linea: 'Cambia lo stile della linea',
    pixel: 'Regola la larghezza',
    scelta: 'Scegli fra i valori',
    color: 'Scegli il colore esatto',
  };
  const NOMI_LINEA = { dotted: 'Puntini', dashed: 'Trattini', wavy: 'Onda', solid: 'Linea', double: 'Doppia' };
  function triggerHint(name, Tokens) {
    return HINTS[controlTypeFor(name, Tokens)] || HINTS.color;
  }

  // Etichetta del bottone: il NOME dell'impostazione dal registro. Col solo
  // verbo, una risposta che cambiava cinque colori metteva cinque bottoni
  // identici e nessuno diceva quale colore regolasse (#726).
  function triggerLabel(name, Tokens) {
    const t = Tokens && Tokens.get && Tokens.get(name);
    return (t && t.label) || triggerHint(name, Tokens);
  }

  // '#000000' se il valore non è interpretabile: per un token colore non dovrebbe capitare.
  function toHexColor(value, Tokens) {
    const triplet = Tokens && Tokens.toRgbTriplet ? Tokens.toRgbTriplet(value) : null;
    if (!triplet) return '#000000';
    const [r, g, b] = triplet.split(',').map((x) => Math.max(0, Math.min(255, parseInt(x, 10) || 0)));
    const h = (n) => n.toString(16).padStart(2, '0');
    return `#${h(r)}${h(g)}${h(b)}`;
  }

  // Tutte passano la whitelist di themeTokens.validate.
  const FONT_CHOICES = [
    { label: 'Sistema (predefinito)', value: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" },
    { label: 'Serif (Georgia)', value: "Georgia, 'Times New Roman', serif" },
    { label: 'Sans (Verdana)', value: 'Verdana, Geneva, sans-serif' },
    { label: 'Monospazio', value: "'Courier New', ui-monospace, monospace" },
    { label: 'Tondo (Trebuchet)', value: "'Trebuchet MS', Tahoma, sans-serif" },
  ];

  // Come si legge un moltiplicatore delle animazioni: il numero da solo non dice se è lento o veloce.
  function factorLabel(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n === 1) return 'Normali';
    if (n === 0) return 'Nessuna animazione';
    const x = `×${String(n).replace('.', ',')}`;
    return n < 1 ? `Più veloci (${x})` : `Più lente (${x})`;
  }

  let openEl = null; // un solo box alla volta

  function close() {
    if (openEl && openEl.parentNode) openEl.parentNode.removeChild(openEl);
    if (openEl && openEl._onKey) global.removeEventListener('keydown', openEl._onKey, true);
    openEl = null;
  }

  // Ritorna l'overlay (utile ai test) o null se manca il contesto.
  function openOverlay(action, deps) {
    const doc = deepGetDoc(deps);
    const Tokens = deps && deps.Tokens;
    if (!doc || !Tokens) return null;
    const name = action.token ?? action.nome ?? action.name ?? action.chiave ?? action.elemento;
    const t = Tokens.get && Tokens.get(name);
    if (!t) return null;

    close(); // mai due box insieme

    const theme = deps.theme === 'dark' ? 'dark' : 'light';
    const type = controlTypeFor(name, Tokens);
    // Il box possiede il suo token soltanto: gli altri si leggono vivi a ogni passo (`deps.correnti`), perché una
    // fotografia dell'apertura cancellava a schermo e in memoria quelli cambiati altrove (#667, #1895).
    const startOverrides = { ...(deps.overrides || {}) };
    const iniziale = startOverrides[name];
    let valore = iniziale;
    let toccato = false;
    const correnti = () => {
      try { const c = typeof deps.correnti === 'function' && deps.correnti(); if (c) return c; } catch (_) {}
      return startOverrides;
    };
    const mappa = () => Tokens.conModifica(correnti(), { [name]: valore });
    let working = mappa();

    const apply = () => { try { deps.applyLive && deps.applyLive({ ...working }); } catch (_) {} };
    // Aprire e chiudere senza toccare non scrive niente: il token può essere cambiato altrove nel frattempo.
    const save = () => { if (toccato) try { deps.persist && deps.persist({ ...working }, name); } catch (_) {} };

    function setValue(rawVal) {
      const v = String(rawVal == null ? '' : rawVal).trim();
      if (v === '' || v === Tokens.defaultValue(name, theme)) valore = undefined;
      else if (Tokens.validate(name, v)) valore = v;
      else return; // valore non valido: ignora (i controlli nativi non li producono)
      toccato = true;
      working = mappa();
      updateSample();
      apply();
      save();
    }

    const overlay = doc.createElement('div');
    overlay.className = 'sn-refine-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');

    const panel = doc.createElement('div');
    panel.className = 'sn-refine-panel';
    overlay.appendChild(panel);

    const title = doc.createElement('div');
    title.className = 'sn-refine-title';
    title.textContent = `Regola: ${t.label || name}`;
    panel.appendChild(title);

    // L'anteprima riflette il valore di lavoro; le superfici dietro le aggiorna applyLive.
    const sample = doc.createElement('div');
    sample.className = 'sn-refine-sample';
    panel.appendChild(sample);

    function updateSample() {
      const eff = Tokens.effectiveValue(name, working, theme) || '';
      const bg = Tokens.effectiveValue('background', working, theme);
      const fg = Tokens.effectiveValue('text', working, theme);
      sample.style.background = bg;
      sample.style.color = fg;
      sample.textContent = '';
      if (type === 'color') {
        const sw = doc.createElement('span');
        sw.className = 'sn-refine-swatch';
        sw.style.background = eff;
        sample.appendChild(sw);
        const btn = doc.createElement('span');
        btn.className = 'sn-refine-sample-btn';
        // Sullo sfondo se il token è del bottone, altrimenti su testo e accento.
        if (name === 'button.bg' || name === 'background') { btn.style.background = eff; btn.style.color = Tokens.effectiveValue('button.fg', working, theme); }
        else if (name === 'button.fg' || name === 'text') { btn.style.color = eff; }
        else { btn.style.background = Tokens.effectiveValue('button.bg', working, theme); btn.style.color = eff; }
        btn.textContent = 'Bottone';
        sample.appendChild(btn);
        const txt = doc.createElement('span');
        txt.className = 'sn-refine-sample-text';
        if (name === 'link.color' || name === 'accent' || name === 'selection.color') txt.style.color = eff;
        txt.textContent = 'Testo di esempio';
        sample.appendChild(txt);
      } else if (type === 'opacity' && name === 'shadow') {
        const box = doc.createElement('span');
        box.className = 'sn-refine-sample-box sn-refine-sample-ombra';
        box.style.boxShadow = `0 4px 16px rgba(0, 0, 0, ${eff})`;
        sample.appendChild(box);
        const lbl = doc.createElement('span');
        lbl.className = 'sn-refine-sample-text';
        lbl.textContent = `${Math.round(Number(eff) * 100)}%`;
        sample.appendChild(lbl);
      } else if (type === 'opacity') {
        const mark = doc.createElement('span');
        mark.className = 'sn-refine-sample-text';
        const selColor = Tokens.effectiveValue('selection.color', working, theme);
        const rgb = Tokens.toRgbTriplet(selColor) || '196, 90, 59';
        mark.style.background = `rgba(${rgb}, ${eff})`;
        mark.textContent = 'Testo selezionato';
        sample.appendChild(mark);
      } else if (type === 'size') {
        const box = doc.createElement('span');
        box.className = 'sn-refine-sample-box';
        box.style.borderRadius = eff;
        box.style.background = Tokens.effectiveValue('accent', working, theme);
        sample.appendChild(box);
        const lbl = doc.createElement('span');
        lbl.className = 'sn-refine-sample-text';
        lbl.textContent = eff;
        sample.appendChild(lbl);
      } else if (type === 'time' || type === 'pixel') {
        const txt = doc.createElement('span');
        txt.className = 'sn-refine-sample-text';
        txt.textContent = eff;
        sample.appendChild(txt);
      } else if (type === 'factor') {
        // Il pallino si muove con la variabile vera, che applyLive ha appena aggiornato.
        const track = doc.createElement('span');
        track.className = 'sn-refine-sample-track';
        const dot = doc.createElement('span');
        dot.className = 'sn-refine-sample-dot';
        track.appendChild(dot);
        sample.appendChild(track);
        const lbl = doc.createElement('span');
        lbl.className = 'sn-refine-sample-text';
        lbl.textContent = factorLabel(eff);
        sample.appendChild(lbl);
      } else if (type === 'linea') {
        const txt = doc.createElement('span');
        txt.className = 'sn-refine-sample-text';
        txt.style.textDecoration = `underline ${eff}`;
        txt.style.textUnderlineOffset = '4px';
        txt.textContent = 'Testo di esempio';
        sample.appendChild(txt);
      } else if (type === 'scelta') {
        const txt = doc.createElement('span');
        txt.className = 'sn-refine-sample-text';
        txt.textContent = (t.scelte.find((s) => s.valore === eff) || t.scelte[0]).nome;
        sample.appendChild(txt);
      } else if (type === 'font') {
        const txt = doc.createElement('span');
        txt.className = 'sn-refine-sample-text';
        txt.style.fontFamily = eff;
        if (name === 'link.font') {
          txt.style.color = Tokens.effectiveValue('link.color', working, theme);
          txt.style.textDecoration = 'underline';
          txt.textContent = 'Un link di esempio';
        } else {
          txt.textContent = 'Aa — Testo di esempio 123';
        }
        sample.appendChild(txt);
      }
    }

    const controlWrap = doc.createElement('div');
    controlWrap.className = 'sn-refine-control';
    panel.appendChild(controlWrap);

    const startEff = Tokens.effectiveValue(name, working, theme) || '';
    let control;
    if (type === 'color') {
      control = doc.createElement('input');
      control.type = 'color';
      control.className = 'sn-refine-input sn-refine-color';
      control.value = toHexColor(startEff, Tokens);
      control.setAttribute('aria-label', t.label || name);
      control.addEventListener('input', () => setValue(control.value));
    } else if (type === 'opacity') {
      control = doc.createElement('input');
      control.type = 'range';
      control.className = 'sn-refine-input sn-refine-range';
      control.min = '0'; control.max = '1'; control.step = '0.05';
      control.value = String(parseFloat(startEff) || 0);
      control.setAttribute('aria-label', t.label || name);
      control.addEventListener('input', () => {
        const n = Math.round((parseFloat(control.value) || 0) * 20) / 20;
        setValue(String(n));
      });
    } else if (type === 'size') {
      control = doc.createElement('input');
      control.type = 'range';
      control.className = 'sn-refine-input sn-refine-range';
      control.min = '0'; control.max = '24'; control.step = '1';
      control.value = String(parseInt(startEff, 10) || 0);
      control.setAttribute('aria-label', t.label || name);
      control.addEventListener('input', () => setValue(`${parseInt(control.value, 10) || 0}px`));
    } else if (type === 'pixel') {
      control = doc.createElement('input');
      control.type = 'range';
      control.className = 'sn-refine-input sn-refine-range';
      control.min = String(t.min); control.max = String(t.max); control.step = '10';
      control.value = String(parseInt(startEff, 10) || t.min);
      control.setAttribute('aria-label', t.label || name);
      control.addEventListener('input', () => setValue(`${parseInt(control.value, 10) || t.min}px`));
    } else if (type === 'time') {
      control = doc.createElement('input');
      control.type = 'range';
      control.className = 'sn-refine-input sn-refine-range';
      control.min = '0'; control.max = '3000'; control.step = '50';
      const m = String(startEff).match(/^(\d+(?:\.\d+)?)(ms|s)$/);
      control.value = String(m ? Math.round(Number(m[1]) * (m[2] === 's' ? 1000 : 1)) : 0);
      control.setAttribute('aria-label', t.label || name);
      control.addEventListener('input', () => setValue(`${parseInt(control.value, 10) || 0}ms`));
    } else if (type === 'factor') {
      const max = Tokens.FACTOR_MAX || 3;
      control = doc.createElement('input');
      control.type = 'range';
      control.className = 'sn-refine-input sn-refine-range';
      control.min = '0'; control.max = String(max); control.step = '0.25';
      control.value = String(Number(startEff) || 0);
      control.setAttribute('aria-label', t.label || name);
      control.addEventListener('input', () => {
        const n = Math.min(max, Math.max(0, Math.round((parseFloat(control.value) || 0) * 4) / 4));
        setValue(String(n));
      });
    } else if (type === 'linea' || type === 'scelta') {
      control = doc.createElement('select');
      control.className = 'sn-refine-input sn-refine-select';
      control.setAttribute('aria-label', t.label || name);
      const nomi = type === 'scelta' ? Object.fromEntries(t.scelte.map((s) => [s.valore, s.nome])) : NOMI_LINEA;
      for (const v of type === 'scelta' ? Object.keys(nomi) : Tokens.STILI_LINEA || []) {
        const o = doc.createElement('option');
        o.value = v; o.textContent = nomi[v] || v;
        if (v === startEff) o.selected = true;
        control.appendChild(o);
      }
      control.addEventListener('change', () => setValue(control.value));
    } else { // font
      control = doc.createElement('select');
      control.className = 'sn-refine-input sn-refine-select';
      control.setAttribute('aria-label', t.label || name);
      let matched = false;
      for (const f of FONT_CHOICES) {
        const o = doc.createElement('option');
        o.value = f.value; o.textContent = f.label;
        if (f.value === startEff) { o.selected = true; matched = true; }
        control.appendChild(o);
      }
      if (!matched) {
        const o = doc.createElement('option');
        o.value = startEff; o.textContent = 'Attuale'; o.selected = true;
        control.insertBefore(o, control.firstChild);
      }
      control.addEventListener('change', () => setValue(control.value));
    }
    controlWrap.appendChild(control);

    const footer = doc.createElement('div');
    footer.className = 'sn-refine-footer';

    const cancel = doc.createElement('button');
    cancel.type = 'button';
    cancel.className = 'sn-refine-btn sn-refine-cancel';
    cancel.textContent = 'Annulla';
    cancel.addEventListener('click', () => {
      // Rimette il valore di apertura (quello messo da Filo) del solo suo token, se l'utente l'aveva cambiato.
      if (toccato) {
        valore = iniziale;
        working = mappa();
        apply();
        save();
      }
      close();
    });
    footer.appendChild(cancel);

    const done = doc.createElement('button');
    done.type = 'button';
    done.className = 'sn-refine-btn sn-refine-done';
    done.textContent = 'Fatto';
    done.addEventListener('click', () => { save(); close(); });
    footer.appendChild(done);

    panel.appendChild(footer);

    // Click fuori dal pannello o Esc: si chiude tenendo il valore, già persistito.
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) { save(); close(); } });
    const onKey = (e) => { if (e.key === 'Escape') { save(); close(); } };
    global.addEventListener('keydown', onKey, true);
    overlay._onKey = onKey;

    updateSample();
    (doc.body || doc.documentElement).appendChild(overlay);
    openEl = overlay;
    try { control.focus(); } catch (_) {}
    return overlay;
  }

  function buildButton(action, deps) {
    const doc = deepGetDoc(deps);
    const Tokens = deps && deps.Tokens;
    if (!doc || !Tokens) return null;
    const name = action.token ?? action.nome ?? action.name ?? action.chiave ?? action.elemento;
    // Token sconosciuto: openOverlay non aprirebbe nulla e resterebbe un
    // bottone che al click non fa niente (PATTERNS: in chat non deve esistere).
    if (!(Tokens.get && Tokens.get(name))) return null;
    // Un token senza cursore (l'immagine della home, #2649) si ritocca da quello che lo regola: quanto si vede.
    const ritocco = Tokens.get(name).ritocco;
    if (ritocco && ritocco !== name) return buildButton({ token: ritocco }, deps);
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'dash-action-btn sn-refine-trigger';
    btn.title = triggerHint(name, Tokens);
    // Campione del colore appena applicato: distingue due bottoni vicini prima
    // ancora di leggerne il nome. Il valore passa dalla whitelist dei token.
    const value = action.valore ?? action.value ?? action.val ?? action.colore;
    const mark = doc.createElement('span');
    mark.setAttribute('aria-hidden', 'true');
    if (controlTypeFor(name, Tokens) === 'color' && Tokens.validate(name, value)) {
      mark.className = 'sn-refine-trigger-swatch';
      mark.style.background = String(value).trim();
    } else {
      mark.className = 'sn-refine-trigger-icon';
      mark.textContent = '🎨';
    }
    btn.appendChild(mark);
    const text = doc.createElement('span');
    text.className = 'sn-refine-trigger-name';
    text.textContent = triggerLabel(name, Tokens);
    btn.appendChild(text);
    btn.addEventListener('click', () => {
      // Le dipendenze si possono risolvere pigramente (deps.resolve), per leggere gli override
      // più freschi al momento del click.
      const resolved = typeof deps.resolve === 'function' ? deps.resolve() : deps;
      Promise.resolve(resolved).then((d) => {
        const dd = { ...(d || deps) };
        // Il campione segue ogni ritocco (e l'Annulla che lo disfa): un
        // campione fermo sul colore di partenza direbbe il falso.
        if (mark.className === 'sn-refine-trigger-swatch') {
          const live = dd.applyLive;
          dd.applyLive = (ov) => {
            try { mark.style.background = Tokens.effectiveValue(name, ov, dd.theme) || mark.style.background; } catch (_) {}
            if (live) live(ov);
          };
        }
        openOverlay(action, dd);
      });
    });
    return btn;
  }

  global.SN_AESTHETIC_REFINER = {
    controlTypeFor,
    triggerLabel,
    triggerHint,
    toHexColor,
    buildButton,
    openOverlay,
    close,
    FONT_CHOICES,
    factorLabel,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
