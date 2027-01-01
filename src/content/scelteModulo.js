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
  const A_SEGNO = '[role="radio" i], [role="checkbox" i]';
  function creaCambiati({ diFilo = () => false } = {}) {
    const primaDi = new WeakMap();
    // Controllo → { base, form, pagina, tolto }: `tolto` dice se, sparito dalla pagina, era ancora da mandare.
    const cambiati = new Map();

    const tipo = (el) => (el.tagName.toUpperCase() === 'SELECT' ? 'select' : el.tagName.toUpperCase() === 'INPUT' ? String(el.type).toLowerCase() : 'segno');
    const gruppo = (el) => [...(el.form ? el.form.elements : el.getRootNode().querySelectorAll('input[type=radio i]'))]
      .filter((x) => String(x.type).toLowerCase() === 'radio' && x.name === el.name && x.form === el.form);
    const pagina = (el) => { try { return el.ownerDocument.defaultView.location.pathname; } catch (_) { return ''; } };
    const scelti = (el, come) => [...el.options].flatMap((o, i) => (o[come] ? [i] : []));

    // Il controllo che fa da chiave: dei pallini con lo stesso nome, il primo.
    function controllo(t) {
      if (!t || t.nodeType !== 1) return null;
      const el = /^(input|select)$/i.test(t.tagName) ? t : t.closest('label')?.control || t;
      if (diFilo(el)) return null;
      const k = tipo(el);
      // Fuori da un modulo un cursore è il volume o l'avanzamento di un lettore.
      if (k === 'select' || k === 'checkbox' || DI_VALORE.test(k) || (k === 'range' && el.form)) return el;
      if (k === 'radio') return (el.name && gruppo(el)[0]) || el;
      return k === 'segno' ? el.closest(A_SEGNO) : null;
    }
    function valore(el) {
      const k = tipo(el);
      if (k === 'select') return scelti(el, 'selected').join();
      if (k === 'radio' && el.name) return String(gruppo(el).findIndex((r) => r.checked));
      if (k === 'radio' || k === 'checkbox') return String(el.checked);
      return k === 'segno' ? String(el.getAttribute('aria-checked') === 'true') : el.value;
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

    // Prima del gesto: certe pagine cambiano anche il valore di partenza insieme a quello scelto.
    function onTocco(t) {
      const el = controllo(t);
      if (el && !primaDi.has(el)) primaDi.set(el, valore(el));
    }
    function onCambio(t) {
      const el = controllo(t);
      if (!el) return;
      const base = primaDi.has(el) ? primaDi.get(el) : diPartenza(el);
      cambiati.set(el, { base, form: el.form || null, pagina: pagina(el), tolto: !/^(checkbox|segno)$/.test(tipo(el)) && valore(el) !== base });
    }
    // Un segno disegnato dalla pagina (i moduli di Google) non manda «change»: si rilegge dopo il clic.
    function onClic(t) {
      const el = controllo(t);
      if (el && tipo(el) === 'segno') setTimeout(() => onCambio(el), 0);
    }
    // Un riquadro in cui Filo arriva dopo il primo tocco, o una pagina ritrovata con Indietro.
    function adotta(elenco) {
      for (const t of elenco) { const el = controllo(t); if (el && tipo(el) !== 'segno' && valore(el) !== diPartenza(el)) onCambio(el); }
    }

    function daPerdere() {
      for (const [el, s] of cambiati) {
        if (el.isConnected && el.ownerDocument.defaultView) { if (valore(el) !== s.base) return true; } else if (s.tolto && pagina(el) === s.pagina) return true;
        else cambiati.delete(el);
      }
      return false;
    }
    // Un modulo mandato: sparito quello, le sue scelte sono arrivate. Partito davvero, non si aspetta che sparisca.
    function inviato(form, partito) {
      for (const [el, s] of cambiati) if (s.form === form) { if (partito) cambiati.delete(el); else s.tolto = false; }
    }
    return { onTocco, onCambio, onClic, adotta, daPerdere, inviato };
  }

  global.SN_SCELTE_MODULO = { crea, creaCambiati, MINIMO, RISULTATI_MS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
