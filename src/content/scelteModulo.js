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

  // Ogni campo non di testo cambiato a mano, anche uno solo e fuori da un modulo: chiuso Filo, nessuno lo rimette (#4296).
  // Più largo delle scelte qui sopra apposta: aspettare ad aggiornarsi costa poco, tenere aperta una scheda no.
  const DI_VALORE = /^(date|time|month|week|datetime-local|color|file)$/;
  const A_SEGNO = '[role="radio" i], [role="checkbox" i], [role="switch" i], form [aria-pressed]';
  // Una tendina disegnata dalla pagina: la scelta si legge da quello che mostra.
  const TENDINA = '[role="combobox" i], [aria-haspopup="listbox" i]';
  // Parti della pagina che si usano per girarla, non per compilarla.
  const PER_GIRARE = 'nav, search, [role="navigation" i], [role="search" i], [role="menubar" i]';
  const TESTATA = 'header, footer, [role="banner" i], [role="contentinfo" i]';
  const VOCE = 'li, article, tr, a[href], [role="listitem" i], [role="row" i]';
  const CAMPO = 'input:not([type=hidden i]), select, textarea, [contenteditable], [role="option" i], [role^="menuitem" i]';
  const SCRITTO = 'textarea, [contenteditable], input:not([type]), input:is([type=text i], [type=email i], [type=tel i], [type=url i], [type=date i], [type=file i])';
  const A_TESTO = /^(input|textarea)$/i;
  const TEMA = /^(lang|dir)=|dark|light|theme|tema|scheme|scuro|chiaro/i;

  function creaCambiati({ diFilo = () => false, diRicerca = () => false } = {}) {
    const primaDi = new WeakMap();
    // Controllo → { base, form, pagina, tolto }: `tolto` dice se, sparito dalla pagina, era ancora da mandare.
    const cambiati = new Map();

    // `closest` che esce anche dai componenti della pagina.
    function su(el, sel) {
      for (let n = el; n;) {
        const x = n.closest(sel);
        if (x) return x;
        const radice = n.getRootNode();
        n = radice.nodeType === 11 ? radice.host : null;
      }
      return null;
    }
    const moduloDi = (el) => el.form || su(el, 'form');
    function tipo(el) {
      const tag = el.tagName.toUpperCase();
      if (tag === 'SELECT' || tag === 'FORM') return tag.toLowerCase();
      if (el.isContentEditable) return 'editor';
      if (el.matches(TENDINA)) return 'tendina';
      return tag === 'INPUT' ? String(el.type).toLowerCase() : 'segno';
    }
    const gruppo = (el) => [...(el.form ? el.form.elements : el.getRootNode().querySelectorAll('input[type=radio i]'))]
      .filter((x) => String(x.type).toLowerCase() === 'radio' && x.name === el.name && x.form === el.form);
    // Un filtro lasciato in una schermata «#/…» non è più lì; un modulo a passi fatto così invece va avanti.
    function pagina(el, form) {
      try {
        const l = el.ownerDocument.defaultView.location;
        return l.pathname + (!form && /^#!?\//.test(l.hash) ? l.hash.split('?')[0] : '');
      } catch (_) { return ''; }
    }
    const scelti = (el, come) => [...el.options].flatMap((o, i) => (o[come] ? [i] : []));
    function perGirare(el) {
      if (su(el, PER_GIRARE)) return true;
      const t = su(el, TESTATA);
      return !!t && !moduloDi(el) && !t.parentElement?.closest('main, article, section, dialog, [role="dialog" i]');
    }

    // Il controllo che fa da chiave: dei pallini con lo stesso nome, il primo.
    function controllo(t) {
      if (!t || t.nodeType !== 1) return null;
      const el = /^(input|select)$/i.test(t.tagName) ? t : t.closest('label')?.control || t;
      if (diFilo(el)) return null;
      const k = tipo(el);
      if (/^(segno|tendina|editor)$/.test(k)) { const s = su(el, A_SEGNO); return s && !perGirare(s) ? s : null; }
      // Fuori da un modulo un cursore è il volume o l'avanzamento di un lettore.
      if (!(/^(select|checkbox|radio)$/.test(k) || DI_VALORE.test(k) || (k === 'range' && moduloDi(el))) || perGirare(el)) return null;
      return (k === 'radio' && el.name && gruppo(el)[0]) || el;
    }
    function valore(el) {
      const k = tipo(el);
      if (k === 'select') return scelti(el, 'selected').join();
      if (k === 'radio' && el.name) return String(gruppo(el).findIndex((r) => r.checked));
      if (k === 'radio' || k === 'checkbox') return String(el.checked);
      if (k === 'segno') return String(el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-pressed') === 'true');
      // Un'immagine già mandata al sito ha un indirizzo suo.
      if (k === 'editor') return String(el.querySelectorAll('img[src^="data:"], img[src^="blob:"]').length);
      // Un allegato incollato compare nel modulo come un pezzo in più, e mandato o tolto se ne va.
      if (k === 'form') return String(el.querySelectorAll('*').length);
      if (k !== 'tendina') return el.value;
      const campo = A_TESTO.test(el.tagName) ? el : el.querySelector('input');
      // Certe tendine scrivono la voce scelta accanto al campo in cui si cerca.
      return `${campo ? campo.value : ''}\n${(campo === el ? el.parentElement?.parentElement : el)?.textContent || ''}`;
    }
    function diPartenza(el) {
      const k = tipo(el);
      if (k === 'select') {
        const s = scelti(el, 'defaultSelected');
        return String(el.multiple ? s.join() : s.length ? s[s.length - 1] : Math.max(0, [...el.options].findIndex((o) => !o.disabled)));
      }
      if (k === 'radio' && el.name) return String(gruppo(el).findLastIndex((r) => r.defaultChecked));
      if (k === 'radio' || k === 'checkbox') return String(el.defaultChecked);
      if (k === 'segno') return 'false';
      // Un cursore o un colore senza valore scritto nella pagina ne ha comunque uno.
      return el.defaultValue || (k === 'range' || k === 'color' ? el.value : '');
    }
    const ricorda = (el) => { if (!primaDi.has(el)) primaDi.set(el, valore(el)); return primaDi.get(el); };
    function segna(el, base, { tolto = false, comando = true } = {}) {
      if (viste.has(el)) return;
      const form = moduloDi(el);
      cambiati.set(el, { base, form, pagina: pagina(el, form), tolto });
      if (comando) guardaVista(el, form);
    }

    // ── Un comando della pagina non è lavoro a metà: ordina o filtra i risultati, cambia lingua o tema, apre un menu ──
    const viste = new WeakSet();
    const attese = new Map();
    const alti = new WeakMap();
    const indirizzo = (doc) => { try { return doc.defaultView.location.href; } catch (_) { return ''; } };
    const aspetto = (doc) => [doc.documentElement, doc.body].flatMap((n) => (n ? [...n.attributes] : []))
      .flatMap((a) => a.value.split(/[\s;]+/).map((v) => `${a.name}=${v}`)).filter((x) => TEMA.test(x)).join();
    // Una spunta nascosta, senza nome e fuori da un modulo, che fa crescere il suo riquadro: una domanda frequente, un
    // capitolo. Se lì dentro c'è qualcosa da compilare, è una risposta.
    function nascosta(el) {
      const r = el.getBoundingClientRect();
      return r.width < 2 || r.height < 2 || el.ownerDocument.defaultView.getComputedStyle(el).opacity === '0';
    }
    const apre = (el) => tipo(el) === 'checkbox' && !el.name && !moduloDi(el) && alti.has(el) && nascosta(el)
      && Math.abs(el.parentElement.offsetHeight - alti.get(el)) > 4
      && ![...el.parentElement.querySelectorAll(CAMPO)].some((x) => tipo(x) !== 'checkbox');
    // Quante voci di un elenco la pagina ha tolto e messo, fuori dal modulo e da ciò che si compila.
    function vociCambiate(recs, el, form) {
      let tolte = 0;
      let messe = 0;
      for (const r of recs) {
        if ((form && form.contains(r.target)) || diFilo(r.target) || r.target.closest?.('[role="listbox" i]')) continue;
        const quante = (nodi) => [...nodi].reduce((n, x) => (x.nodeType !== 1 || x.contains(el) || x.matches(CAMPO) || x.querySelector(CAMPO) || diFilo(x)
          ? n : n + (x.matches(VOCE) ? 1 : x.querySelectorAll(VOCE).length)), 0);
        tolte += quante(r.removedNodes);
        messe += quante(r.addedNodes);
      }
      return tolte > 0 && tolte + messe > 1;
    }
    function guardaVista(el, form) {
      const doc = el.ownerDocument;
      const win = doc.defaultView;
      if (!win || !win.MutationObserver) return;
      const gia = attese.get(el);
      if (gia) gia.ferma();
      const da = gia ? gia.da : { indirizzo: indirizzo(doc), aspetto: aspetto(doc) };
      // In un modulo in cui si scrive anche, l'elenco che cambia accanto è il riepilogo.
      const compila = !!form && [...form.querySelectorAll(SCRITTO)].some((x) => !diRicerca(x));
      const mo = new win.MutationObserver((recs) => { if (!compila && vociCambiate(recs, el, form)) chiudi(true); });
      const timer = setTimeout(() => chiudi(false), RISULTATI_MS);
      const ferma = () => { mo.disconnect(); clearTimeout(timer); attese.delete(el); };
      function chiudi(risultati) {
        ferma();
        // Una tendina aperta e chiusa senza scegliere non ha cambiato niente.
        const s = cambiati.get(el);
        if (!s || !el.isConnected || !doc.defaultView || valore(el) === s.base) return;
        if (!risultati && indirizzo(doc) === da.indirizzo && aspetto(doc) === da.aspetto && !apre(el)) return;
        for (const x of tipo(el) === 'segno' ? segniVicini(el) : [el]) { viste.add(x); cambiati.delete(x); }
      }
      attese.set(el, { da, ferma, chiudi });
      mo.observe(doc, { childList: true, subtree: true });
    }

    // Prima del gesto: certe pagine cambiano anche il valore di partenza insieme a quello scelto.
    let ultimaTendina = null;
    const segniVicini = (el) => el.closest('[role="radiogroup" i]')?.querySelectorAll(A_SEGNO) || [el];
    function onTocco(t) {
      const el = controllo(t);
      if (el) for (const x of tipo(el) === 'segno' ? segniVicini(el) : [el]) ricorda(x);
      if (el && tipo(el) === 'checkbox' && el.parentElement) alti.set(el, el.parentElement.offsetHeight);
      const d = t && t.nodeType === 1 && su(t, TENDINA);
      if (d && tipo(d) === 'tendina' && !diFilo(d) && !perGirare(d) && !diRicerca(d)) { ultimaTendina = d; ricorda(d); }
      return el;
    }
    // I campi nascosti del modulo prima del clic: le stelle e i tasti disegnati scrivono lì la scelta.
    let nascosti = new Map();
    function fotografa(t) {
      const form = t && t.nodeType === 1 && moduloDi(t);
      nascosti = new Map(form && !perGirare(form) && !diFilo(form)
        ? [...form.elements].filter((x) => x.type === 'hidden' && !x.name.startsWith('__')).map((x) => [x, x.value]) : []);
    }
    function onPressione(t) {
      const el = onTocco(t);
      fotografa(t);
      if (voceDi(t)) scegliVoce();
      // Un altro comando: ciò che succede dopo è suo.
      else if (!el && t?.closest?.('button, a, input, [role="button" i]')) for (const a of [...attese.values()]) a.chiudi(false);
    }
    const voceDi = (t) => t && t.nodeType === 1 && su(t, '[role="option" i]');
    // La voce scritta nella tendina si confronta dopo: una scelta lasciata a metà non la cambia.
    function scegliVoce() {
      const d = ultimaTendina;
      if (!d || !d.isConnected) return;
      const base = ricorda(d);
      segna(d, base);
      setTimeout(() => { const s = cambiati.get(d); if (s && d.isConnected) s.tolto = valore(d) !== base; }, 300);
    }
    function onCambio(t, e = null) {
      const el = controllo(t);
      if (!el) { if (e) dalChiuso(t, e); return; }
      const base = primaDi.has(el) ? primaDi.get(el) : diPartenza(el);
      const file = tipo(el) === 'file';
      segna(el, base, { tolto: !/^(checkbox|segno)$/.test(tipo(el)) && valore(el) !== base, comando: !!e && !file });
      // Molte pagine prendono il file e svuotano il campo.
      if (file && moduloDi(el)) onAllegato(el);
    }
    // Da un componente chiuso il cambio arriva al suo contenitore, che non si legge: nel dubbio c'è qualcosa a metà.
    function dalChiuso(t, e) {
      if (e.type !== 'input' || typeof e.inputType === 'string' || !t || t.nodeType !== 1 || t.isContentEditable) return;
      if (!/^(input|textarea|select)$/i.test(t.tagName) && !diFilo(t) && !perGirare(t)) segna(t, null);
    }
    function onAllegato(t, editor = null) {
      const form = t && t.nodeType === 1 && !diFilo(t) && moduloDi(t);
      for (const x of [editor, form]) if (x && !perGirare(x) && !diRicerca(x) && !cambiati.has(x)) segna(x, valore(x), { comando: false });
    }
    // Un segno disegnato dalla pagina (i moduli di Google) non manda «change»: si segue dal clic o dal tasto, e si confronta dopo.
    function seguiSegno(el) {
      if (el && tipo(el) === 'segno') for (const x of segniVicini(el)) segna(x, ricorda(x), { comando: x === el });
    }
    function onClic(t) {
      seguiSegno(controllo(t));
      const prima = nascosti;
      nascosti = new Map();
      if (prima.size) setTimeout(() => { for (const [x, v] of prima) if (x.value !== v && !cambiati.has(x)) segna(x, v, { tolto: true }); }, 0);
    }
    function onTasto(t, tasto) {
      const scelto = /^(Enter|Tab)$/.test(tasto);
      if (voceDi(t) || (ultimaTendina && ultimaTendina.contains(t)
        && (!A_TESTO.test(t.tagName) || (scelto && t.getAttribute('aria-activedescendant'))))) scegliVoce();
      if (!/^( |Enter|Arrow\w+)$/.test(tasto)) return;
      const el = onTocco(t);
      if (!tasto.startsWith('Arrow')) fotografa(t);
      seguiSegno(el);
    }
    // Un riquadro in cui Filo arriva dopo il primo tocco, o una pagina ritrovata con Indietro.
    function adotta(elenco) {
      for (const t of elenco) { const el = controllo(t); if (el && tipo(el) !== 'segno' && valore(el) !== diPartenza(el)) onCambio(el); }
    }

    function daPerdere() {
      for (const [el, s] of cambiati) {
        if (el.isConnected && el.ownerDocument.defaultView) { if (valore(el) !== s.base) return true; } else if (s.tolto && pagina(el, s.form) === s.pagina) return true;
        else cambiati.delete(el);
      }
      return false;
    }
    // Un modulo mandato: sparito quello, le sue scelte sono arrivate. Partito davvero, non si aspetta che sparisca.
    function inviato(form, partito) {
      for (const [el, s] of cambiati) if (s.form === form) { if (partito) cambiati.delete(el); else s.tolto = false; }
    }
    return { onTocco, onPressione, onCambio, onClic, onTasto, onAllegato, adotta, daPerdere, inviato };
  }

  global.SN_SCELTE_MODULO = { crea, creaCambiati, MINIMO, RISULTATI_MS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
