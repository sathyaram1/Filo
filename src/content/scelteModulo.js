// Le scelte fatte a mano in un modulo non inviato (pallini, spunte, tendine) per la pulizia delle schede: le legge
// startFormTracker in content.js. Non salva né manda il contenuto delle scelte. Regole: tests/pulizia-quanto-proteggere.spec.mjs.

(function (global) {
  // Una scelta che fa cambiare la pagina fuori dal modulo entro questo tempo è un filtro o un ordinamento: carica risultati.
  const RISULTATI_MS = 3000;
  // Almeno due: una spunta sola è un «ricordami» o un'iscrizione alla newsletter, non un questionario a metà.
  const MINIMO = 2;
  const NON_CONTENUTO = /^(script|style|link|meta|noscript|template|iframe)$/i;

  function crea({ diFilo = () => false, cambiato = () => {} } = {}) {
    // Controllo (per i pallini col nome, il primo del gruppo) → { el, form }.
    const fatte = new Map();
    const filtri = new WeakSet();

    const gruppo = (el, form) => [...form.elements].filter((x) => String(x.type).toLowerCase() === 'radio' && x.name === el.name);
    const pallinoConNome = (el) => String(el.type || '').toLowerCase() === 'radio' && !!el.name;
    const chiave = (el, form) => (pallinoConNome(el) ? gruppo(el, form)[0] || el : el);
    function diversa(el, form) {
      if (el.tagName.toUpperCase() === 'SELECT') return [...el.options].some((o) => o.selected !== o.defaultSelected);
      if (pallinoConNome(el)) return gruppo(el, form).some((r) => r.checked !== r.defaultChecked);
      return el.checked !== el.defaultChecked;
    }
    function sceltaDa(t) {
      if (!t || t.nodeType !== 1) return null;
      const tag = t.tagName.toUpperCase();
      if (tag === 'SELECT') return t;
      if (tag === 'INPUT' && /^(radio|checkbox)$/i.test(String(t.type))) return t;
      return null;
    }
    // Un accesso non è un questionario: il «ricordami» e simili restano fuori, come la password.
    function formValido(form) {
      if (!form || !form.isConnected) return false;
      try { return !form.querySelector('input[type=password i]'); } catch (_) { return false; }
    }

    // Guarda la pagina fuori dal modulo per poco: nodi aggiunti o tolti, o un indirizzo nuovo, dicono «risultati».
    function osservaRisultati(form) {
      const doc = form.ownerDocument;
      const win = doc.defaultView;
      if (!win || !win.MutationObserver) return;
      let indirizzo = '';
      try { indirizzo = win.location.href; } catch (_) {}
      const fuori = (n) => n && n.nodeType === 1 && !NON_CONTENUTO.test(n.tagName) && !form.contains(n) && !diFilo(n);
      const mo = new win.MutationObserver((recs) => {
        for (const r of recs) {
          if (form.contains(r.target) || diFilo(r.target)) continue;
          if ([...r.addedNodes].some(fuori) || [...r.removedNodes].some((n) => fuori(n) && !n.contains(form))) { segna(); return; }
        }
      });
      function segna() {
        mo.disconnect();
        clearTimeout(timer);
        if (filtri.has(form)) return;
        filtri.add(form);
        cambiato();
      }
      const timer = setTimeout(() => {
        mo.disconnect();
        let ora = '';
        try { ora = win.location.href; } catch (_) {}
        if (ora && ora !== indirizzo) segna();
      }, RISULTATI_MS);
      try { mo.observe(doc.documentElement || doc, { childList: true, subtree: true }); } catch (_) {}
    }

    function onCambio(bersaglio) {
      const el = sceltaDa(bersaglio);
      if (!el || diFilo(el)) return;
      const form = el.form || null;
      if (!formValido(form) || filtri.has(form)) return;
      fatte.set(chiave(el, form), { el, form });
      osservaRisultati(form);
      cambiato();
    }

    function conta(form) {
      let n = 0;
      for (const [k, s] of fatte) {
        if (!s.el.isConnected || !s.form.isConnected) { fatte.delete(k); continue; }
        if (s.form !== form || filtri.has(s.form)) continue;
        if (diversa(s.el, s.form)) n++;
      }
      return n;
    }
    function contaNel(form) { return !!form && conta(form) >= MINIMO; }
    function daInviare() {
      const forms = new Set([...fatte.values()].map((s) => s.form));
      for (const f of forms) if (contaNel(f)) return true;
      return false;
    }
    // Inviate: le scelte del modulo non sono più a rischio qui (un invio respinto lo segue il main, come il testo).
    function spegni(form) {
      for (const [k, s] of fatte) if (s.form === form) fatte.delete(k);
    }
    return { onCambio, daInviare, contaNel, spegni };
  }

  // Cosa l'utente ha fatto in una pagina, testo a parte, prima che Filo si chiuda da solo (#4296): un gesto conta se la
  // pagina è cambiata o se un suo campo ha un altro valore. Se andrebbe perso non lo decide una regola su com'è fatta la
  // pagina, ogni sito la fa a modo suo: lo giudica il modello (src/main/services/giudizioRiapertura.js).
  const TETTO_CAMPI = 3000;
  const TETTO_GESTI = 500;
  const NON_CAMBIA = /^(Tab|Escape|Shift|Control|Alt|AltGraph|Meta|CapsLock|NumLock|PageUp|PageDown|Home|End|ContextMenu|F\d+)$/;
  const SENZA_VALORE = /^(password|file|submit|button|image|reset)$/;
  const CON_NOME = 'button, a, label, summary, li, td, input, select, textarea, canvas, [role], [aria-label]';

  // `gesto(e)`: l'evento è dell'utente. `campoDiTesto(el)`: l'area in cui si scrive. `fuori(el)`: un campo che non si guarda
  // qui (il testo seguito per conto suo, una ricerca).
  function creaGesti({ gesto = (e) => e.isTrusted, diFilo = () => false, campoDiTesto = () => null, fuori = () => false } = {}) {
    const campi = new Map(); // campo → { base, t, da, form }
    let fatti = []; // { t, come, nome, volte, nellIndirizzo, form }
    let giro = null; // il gesto di adesso, con la pagina sotto osservazione
    let ultimo = null;

    const indirizzo = (doc) => { try { return doc.defaultView.location.href; } catch (_) { return ''; } };
    // Solo la parte dopo il «?» è cambiata: riaprendo, la pagina torna da lì.
    function nuovaRicerca(da, a) {
      try { const x = new URL(da); const y = new URL(a); return x.origin + x.pathname === y.origin + y.pathname && x.search !== y.search; } catch (_) { return false; }
    }
    const tipo = (el) => (el.tagName.toUpperCase() === 'INPUT' ? String(el.type).toLowerCase() : el.tagName.toLowerCase());
    const aSpunta = (el) => /^(checkbox|radio)$/.test(tipo(el));
    function valore(el) {
      if (tipo(el) === 'select') return [...el.options].flatMap((o, i) => (o.selected ? [i] : [])).join();
      return aSpunta(el) ? String(el.checked) : el.value;
    }
    function diPartenza(el) {
      if (tipo(el) === 'select') {
        const s = [...el.options].flatMap((o, i) => (o.defaultSelected ? [i] : []));
        return String(el.multiple ? s.join() : s.length ? s[s.length - 1] : Math.max(0, [...el.options].findIndex((o) => !o.disabled)));
      }
      if (aSpunta(el)) return String(el.defaultChecked);
      // Un cursore o un colore senza valore scritto nella pagina ne ha comunque uno.
      return el.defaultValue || (/^(range|color)$/.test(tipo(el)) ? el.value : '');
    }
    const sceltaIn = (t) => (t && t.nodeType === 1 && /^(input|select)$/i.test(t.tagName) && !SENZA_VALORE.test(tipo(t)) && !campoDiTesto(t) ? t : null);

    // Il documento e i componenti aperti in cui sta l'elemento.
    function radici(el) {
      const out = [];
      for (let n = el; n;) { const r = n.getRootNode(); out.push(r); n = r.host || null; }
      return out;
    }
    function fotografa(el) {
      const out = new Map();
      for (const r of radici(el)) for (const x of r.querySelectorAll('input, select, textarea')) {
        // «__» davanti al nome: il conto che il server tiene per sé, non una scelta.
        if (out.size >= TETTO_CAMPI || SENZA_VALORE.test(tipo(x)) || (tipo(x) === 'hidden' && x.name.startsWith('__'))) continue;
        out.set(x, valore(x));
      }
      return out;
    }
    const corto = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    function nome(el) {
      const c = el.closest(CON_NOME) || el;
      const campo = /^(input|select|textarea)$/i.test(c.tagName);
      const scritto = c.getAttribute('aria-label') || (campo ? c.labels?.[0]?.innerText || c.title || c.getAttribute('placeholder') || c.name : c.innerText || c.title);
      return corto(scritto) || c.tagName.toLowerCase();
    }
    const formDi = (el) => el.form || el.closest('form');

    function segna({ t, come, el, form, da }) {
      const nellIndirizzo = nuovaRicerca(da, indirizzo(el.ownerDocument));
      const n = nome(el);
      const x = fatti[fatti.length - 1];
      if (x && x.nome === n && x.come === come && x.form === form) { x.volte++; x.t = t; x.nellIndirizzo = x.nellIndirizzo && nellIndirizzo; return; }
      fatti.push({ t, come, nome: n, volte: 1, nellIndirizzo, form });
      if (fatti.length > TETTO_GESTI) fatti.shift();
    }
    const voce = (el, come) => { ultimo = el; return { t: Date.now(), come, el, form: formDi(el), da: indirizzo(el.ownerDocument) }; };

    // ── La pagina dopo il gesto ──
    const UI = () => global.SN_FILO_UI;
    const nostro = (n) => { try { return !!UI()?.inside?.(n) || diFilo(n); } catch (_) { return false; } };
    const contenuto = (n) => n.nodeType === 3 ? !!n.data.trim() : n.nodeType === 1 && !NON_CONTENUTO.test(n.tagName) && !nostro(n);
    function conta(r) {
      const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (el && (nostro(el) || el.closest('head') || NON_CONTENUTO.test(el.tagName))) return false;
      if (r.type === 'attributes') return !/^data-(sn|filo)/.test(r.attributeName);
      // Il testo di un editor lo segue chi segue il testo.
      if (el && campoDiTesto(el)) return false;
      return r.type === 'characterData' || [...r.addedNodes, ...r.removedNodes].some(contenuto);
    }
    function confronta(g) {
      for (const [el, prima] of g.prima) if (valore(el) !== prima) registra(el, prima, g);
    }
    function registra(el, base, g) {
      if (nostro(el)) return;
      // Il testo lo segue chi segue il testo; se l'ha scritto la pagina, conta il gesto: un suggerimento preso con Invio.
      if (fuori(el)) { g.cambiata = true; return; }
      const c = campi.get(el);
      if (c) c.t = g.t; else campi.set(el, { base, t: g.t, da: g.da, form: formDi(el) });
    }
    // `scorre`: un tasto che di suo fa scorrere la pagina. Conta solo se la pagina se lo prende, come un gioco.
    const daSola = (g) => !!g.scorre && !g.scorre.defaultPrevented;
    function comincia(el, come, { premuto = false, scorre = null } = {}) {
      chiudi();
      const win = el.ownerDocument.defaultView;
      if (!win || !win.MutationObserver) return;
      const g = { ...voce(el, come), prima: fotografa(el), timer: null, scorre };
      // Un disegno non cambia la pagina: si vede solo il tratto. Un gioco disegnato i tasti li prende dalla pagina intera.
      g.cambiata = el.tagName.toUpperCase() === 'CANVAS' || (/^(body|html)$/i.test(el.tagName) && !!el.ownerDocument.querySelector('canvas'));
      g.mo = new win.MutationObserver((recs) => { if (recs.some(conta)) { g.cambiata = true; g.mo.disconnect(); } });
      if (!g.cambiata) for (const r of radici(el)) g.mo.observe(r, { subtree: true, childList: true, attributes: true, characterData: true });
      giro = g;
      // Finché il tasto è giù il gesto non è finito: una firma, un elenco riordinato trascinando.
      if (!premuto) prolunga();
    }
    function prolunga() {
      if (!giro) return;
      clearTimeout(giro.timer);
      giro.timer = setTimeout(chiudi, RISULTATI_MS);
    }
    function chiudi() {
      const g = giro;
      giro = null;
      if (!g) return;
      clearTimeout(g.timer);
      g.mo.disconnect();
      if (daSola(g)) return;
      confronta(g);
      if (g.cambiata) segna(g);
    }

    // ── I gesti ──
    const bersaglio = (e) => (e.composedPath && e.composedPath()[0]) || e.target;
    // Mettere il cursore in una casella non è ancora niente, e il clic su un lettore lo ferma o lo fa partire.
    function utile(el) {
      if (!el || el.nodeType !== 1 || nostro(el) || el.closest('video, audio')) return false;
      const campo = campoDiTesto(el.closest('label')?.control || el);
      return !campo || !!campo.readOnly;
    }
    const conFile = (dati) => [...(dati?.types || [])].includes('Files');
    function subito(el, come) { if (el && el.nodeType === 1 && !nostro(el)) segna(voce(el, come)); }

    function onPressione(e) { if (gesto(e) && !e.button && utile(bersaglio(e))) comincia(bersaglio(e), 'clic', { premuto: true }); }
    function onFine() { prolunga(); }
    function onClic(e) {
      if (!gesto(e) || e.button) return;
      if (giro) prolunga(); else if (utile(bersaglio(e))) comincia(bersaglio(e), 'clic');
    }
    function onLascia(e) {
      if (!gesto(e)) return;
      if (conFile(e.dataTransfer)) subito(bersaglio(e), 'file');
      else if (giro) prolunga(); else if (utile(bersaglio(e))) comincia(bersaglio(e), 'trascinamento');
    }
    function onIncolla(e) { if (gesto(e) && conFile(e.clipboardData)) subito(bersaglio(e), 'file'); }
    function onTasto(e) {
      const tasto = String(e.key);
      const el = bersaglio(e);
      if (!gesto(e) || e.ctrlKey || e.metaKey || e.altKey || NON_CAMBIA.test(tasto) || !el || el.nodeType !== 1 || nostro(el)) return;
      if (tasto !== 'Enter' && campoDiTesto(el)) { if (giro) confronta(giro); return; }
      const scorre = /^(body|html)$/i.test(el.tagName) && /^( |Arrow\w+)$/.test(tasto) ? e : null;
      // Tenuto premuto, il primo basta: rileggere i campi a ogni ripetizione rallenterebbe lo scorrimento.
      if (scorre && e.repeat) { prolunga(); return; }
      comincia(el, 'tasto', { scorre });
    }
    function onCambio(e) {
      const t = bersaglio(e);
      if (!t || t.nodeType !== 1 || nostro(t)) return;
      // Un file lo sceglie sempre l'utente, anche quando a metterlo nel campo è la pagina. Molte lo prendono e svuotano il campo.
      if (e.type === 'change' && /^input$/i.test(t.tagName) && tipo(t) === 'file') { if (t.files?.length) subito(t, 'file'); return; }
      if (!gesto(e)) return;
      if (giro && giro.prima.has(t) && campoDiTesto(t)) { giro.prima.set(t, valore(t)); return; }
      if (sceltaIn(t)) {
        if (giro && giro.prima.has(t)) { confronta(giro); prolunga(); } else registra(t, diPartenza(t), voce(t, 'scelta'));
      // Da un componente chiuso il cambio arriva al suo contenitore, che non si legge.
      } else if (e.type === 'input' && typeof e.inputType !== 'string' && !t.isContentEditable && !/^(input|textarea|select)$/i.test(t.tagName)) subito(t, 'componente');
    }
    function ascolta(win) {
      const o = { passive: true, capture: true };
      for (const [nomeEvento, fn] of [['pointerdown', onPressione], ['pointerup', onFine], ['dragend', onFine], ['click', onClic], ['drop', onLascia],
        ['paste', onIncolla], ['keydown', onTasto], ['input', onCambio], ['change', onCambio]]) win.addEventListener(nomeEvento, fn, o);
    }

    // Un riquadro in cui Filo arriva dopo il primo tocco, o una pagina ritrovata con Indietro.
    function adotta(elenco) {
      for (const t of elenco) { const el = sceltaIn(t); if (el && valore(el) !== diPartenza(el)) registra(el, diPartenza(el), voce(el, 'scelta')); }
    }
    // Il tocco che ha fatto arrivare Filo in un riquadro: com'era la pagina prima non si sa più, e vale come cambiata.
    function primoGesto(e) {
      if (e.type === 'keydown') onTasto(e);
      else if (gesto(e) && !e.button && utile(e.target)) comincia(e.target, 'clic');
      if (giro) giro.cambiata = true;
    }
    // Il modulo è partito: il browser l'ha mandato davvero.
    function inviato(form) {
      if (giro) { clearTimeout(giro.timer); giro.mo.disconnect(); giro = null; }
      for (const [el, c] of campi) if (c.form === form) campi.delete(el);
      fatti = fatti.filter((x) => x.form !== form);
    }

    function nellaRicerca(el, da) {
      const a = indirizzo(el.ownerDocument);
      if (!nuovaRicerca(da, a)) return false;
      const v = tipo(el) === 'select' ? el.value : aSpunta(el) && (el.value === 'on' || !el.checked) ? el.name : el.value;
      try { return !!v && [...new URL(a).searchParams].flat().includes(v); } catch (_) { return false; }
    }
    // Il testo attorno all'ultimo gesto: in cima a una pagina lunga ci sono spesso solo i menu.
    function intorno() {
      let n = ultimo && ultimo.isConnected ? ultimo : null;
      while (n && n.parentElement && (n.innerText || '').length < 300) n = n.parentElement;
      return n ? String(n.innerText || '').slice(0, 1500) : '';
    }
    // { gesti: [{ t, come, nome, volte, nellIndirizzo }], testo, intorno }: nomi e testo della pagina, mai il valore di un campo.
    function stato() {
      const g = giro && !daSola(giro) ? giro : null;
      if (g) confronta(g);
      const gesti = fatti.map(({ form, ...x }) => x);
      if (g && g.cambiata) gesti.push({ t: g.t, come: g.come, nome: nome(g.el), volte: 1, nellIndirizzo: nuovaRicerca(g.da, indirizzo(g.el.ownerDocument)) });
      for (const [el, c] of campi) {
        if (valore(el) !== c.base) gesti.push({ t: c.t, come: 'scelta', nome: nome(el), volte: 1, nellIndirizzo: nellaRicerca(el, c.da) });
      }
      return gesti.length ? { gesti, testo: String(document.body?.innerText || '').slice(0, 2500), intorno: intorno() } : { gesti };
    }
    return { ascolta, adotta, primoGesto, inviato, stato, nome };
  }

  global.SN_SCELTE_MODULO = { crea, creaGesti, MINIMO, RISULTATI_MS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
