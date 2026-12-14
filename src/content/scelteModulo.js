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

  global.SN_SCELTE_MODULO = { crea, MINIMO, RISULTATI_MS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
