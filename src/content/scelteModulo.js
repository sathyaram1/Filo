// Le scelte fatte a mano in un modulo non inviato (pallini, spunte, tendine): `crea` per la pulizia delle schede, `creaTocchi`
// per il loro riposo. Le legge startFormTracker in content.js. Non salva né manda il contenuto delle scelte.
// Regole: tests/pulizia-quanto-proteggere.spec.mjs e tests/schede-a-riposo.spec.mjs.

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

  const TESTO = /^(text|search|email|url|tel|password|number|hidden|submit|button|image|reset)$/i;
  const nativo = (el) => /^select$/i.test(el.tagName) || (/^input$/i.test(el.tagName) && !TESTO.test(String(el.type)));
  const A_MANO = ['checkbox', 'radio', 'switch', 'option', 'listbox', 'menuitemcheckbox', 'menuitemradio', 'slider', 'spinbutton', 'treeitem']
    .map((r) => `[role="${r}" i]`).join(',');
  const PULSANTE = 'button,[role="button" i],[aria-pressed],[onclick],[tabindex="0"]';
  const APRE = '[aria-expanded],[aria-haspopup],[role="tab" i],summary';
  const PORTA_VIA = 'a[href]:not([href^="#"]):not([href^="javascript:" i])';
  const STATI = ['aria-pressed', 'aria-checked', 'aria-selected', 'aria-current', 'aria-valuenow', 'data-state', 'data-selected', 'data-checked', 'data-active', 'selected', 'checked', 'active'];
  // Classi che dicono il gesto o un riquadro aperto, non una scelta che resta.
  const PASSEGGERE = /focus|hover|ripple|press(?!ed)|touch|mouse|anim|transition|load|busy|(^|[-_])(in|open|opened|expanded|collapsed|collapsing|show|shown)$/i;
  const RIVEDI_MS = [600, 3000];
  const TRATTO_PX = 8;

  const bersaglio = (e) => { const t = (e.composedPath && e.composedPath()[0]) || e.target; return t && t.nodeType === 3 ? t.parentElement : t; };
  const ospite = (el) => (el.getRootNode && el.getRootNode().host) || null;
  // Come `closest`, ma uscendo dai componenti: un modulo può stare fuori dal componente che ne disegna un controllo.
  function risali(el, sel) {
    for (let n = el; n && n.closest; n = ospite(n)) { const c = n.closest(sel); if (c) return c; }
    return null;
  }

  // Un pulsante di scelta (la taglia, il colore) non ha un valore: la scelta è l'aspetto che gli resta dopo il clic.
  function pulsanteDi(t) {
    if (!t || t.nodeType !== 1 || risali(t, PORTA_VIA)) return null;
    const conManina = (n) => { try { return n.ownerDocument.defaultView.getComputedStyle(n).cursor === 'pointer'; } catch (_) { return false; } };
    const c = risali(t, PULSANTE);
    let p = c;
    if (!c || !conManina(c)) for (let n = t, i = 0; n && n !== c && i < 4; n = n.parentElement, i++) if (conManina(n)) p = n;
    return p && !p.matches(APRE) ? p : null;
  }
  function firma(p) {
    const su = p.parentElement || ospite(p);
    const visti = su && (su.children.length === 1 || /^(li|label)$/i.test(su.tagName) || !p.parentElement) ? [su, p] : [p];
    const dentro = p.getElementsByTagName('*');
    for (let i = 0; i < dentro.length && i < 40; i++) visti.push(dentro[i]);
    return visti.map((el) => STATI.map((a) => el.getAttribute(a)).join('|')
      + [...el.classList].filter((c) => !PASSEGGERE.test(c)).sort().join(' ')).join('\n');
  }
  function fotografa(t) {
    try {
      const el = pulsanteDi(t && t.nodeType === 3 ? t.parentElement : t);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { el, prima: firma(el), testo: el.textContent, x: r.left + r.width / 2, y: r.top + r.height / 2, diverso: false };
    } catch (_) { return null; }
  }
  // Molti siti ridisegnano il gruppo a ogni scelta: il pulsante di prima non c'è più, e al suo posto ce n'è uno uguale.
  function ritrova(p) {
    if (p.el.isConnected) return p.el;
    let n = p.el.ownerDocument.elementFromPoint(p.x, p.y);
    while (n && n.shadowRoot) { const d = n.shadowRoot.elementFromPoint(p.x, p.y); if (!d || d === n) break; n = d; }
    const el = n && risali(n, p.el.tagName);
    if (!el || el.textContent !== p.testo) return null;
    p.el = el;
    return el;
  }

  // Per il riposo delle schede basta un tocco solo, anche fuori da un modulo: spegnere la pagina butta via la scelta, e
  // tenerla accesa costa solo memoria. Vale finché il modulo parte o la pagina cambia (src/main/tabs/riposo.js).
  function creaTocchi({ diFilo = () => false, gesto = (e) => e.isTrusted, manda = () => {} } = {}) {
    const toccati = new Map(); // modulo, o 'pagina' → i suoi controlli toccati
    const premuti = new Map(); // pulsante → com'era prima del primo clic
    const radici = new WeakSet();
    const moduloDi = (el) => el.form || risali(el, 'form') || 'pagina';
    const scelti = () => [...premuti.values()].filter((p) => p.diverso);
    const altriDa = (form) => [...toccati.keys()].some((m) => m !== form) || scelti().some((p) => p.modulo !== form);

    function segna(el) {
      if (diFilo(el)) return;
      const m = moduloDi(el);
      if (!toccati.has(m)) toccati.set(m, new Set());
      toccati.get(m).add(el);
      ascoltaInvio(m);
      manda({ toccato: true });
    }
    // «submit» non esce da un componente: lo si ascolta lì dentro.
    function ascoltaInvio(m) {
      const radice = m !== 'pagina' && m.getRootNode ? m.getRootNode() : null;
      if (!radice || !radice.host || radici.has(radice)) return;
      radici.add(radice);
      radice.addEventListener('submit', onInvio, { passive: true, capture: true });
    }

    // «change» non esce da un componente, «input» sì; da uno chiuso si vede solo l'ospite, e senza `inputType` non è testo.
    function onCambio(e) {
      const t = bersaglio(e);
      if (!t || t.nodeType !== 1 || !gesto(e)) return;
      const daChiuso = e.type === 'input' && typeof e.inputType !== 'string' && !t.isContentEditable && !/^(input|textarea|select)$/i.test(t.tagName);
      if (daChiuso || nativo(t)) segna(t);
    }
    // I controlli disegnati dal sito non mandano «change»: li dice il ruolo di ciò che si è premuto, o come resta.
    function onClic(e) {
      const t = bersaglio(e);
      if (!t || t.nodeType !== 1 || !gesto(e)) return;
      const c = risali(t, A_MANO);
      if (c) { segna(c); return; }
      premi(t, e.pulsante);
      if (premuti.size) for (const ms of RIVEDI_MS) setTimeout(rivedi, ms);
    }
    function onTasto(e) { if (e.key === ' ' || e.key === 'Enter' || /^Arrow/.test(e.key)) { const c = gesto(e) && risali(bersaglio(e), A_MANO); if (c) segna(c); } }
    function premi(t, foto = null) {
      const p = foto || fotografa(t);
      if (!p || premuti.has(p.el) || diFilo(p.el)) return;
      p.modulo = moduloDi(p.el);
      premuti.set(p.el, p);
    }
    function rivedi() {
      let nuovo = false;
      let tolto = false;
      for (const [k, p] of [...premuti]) {
        const el = ritrova(p);
        const ora = el ? firma(el) !== p.prima : p.diverso;
        if (ora && !p.diverso) { nuovo = true; ascoltaInvio(p.modulo); }
        if (!ora && p.diverso) tolto = true;
        p.diverso = ora;
        premuti.delete(k);
        if (ora) premuti.set(p.el, p);
      }
      if (nuovo) manda({ toccato: true });
      else if (tolto && !toccati.size && !premuti.size) manda({ toccato: false });
    }

    // Un disegno (una firma) non lascia niente nella pagina che si possa leggere: lo dice il tratto.
    let tratto = null;
    function onGiu(e) {
      const t = bersaglio(e);
      if (!t || t.nodeType !== 1 || !gesto(e)) return;
      premi(t);
      const foglio = e.button === 0 && !risali(t, PORTA_VIA) ? risali(t, 'canvas,svg') : null;
      const r = foglio && foglio.getBoundingClientRect();
      if (!r || r.width < 80 || r.height < 40 || (!/^canvas$/i.test(foglio.tagName) && risali(foglio, PULSANTE))) return;
      tratto = { foglio, id: e.pointerId, x: e.clientX, y: e.clientY, lungo: false };
      e.view.addEventListener('pointermove', onMuove, { passive: true, capture: true });
    }
    function onMuove(e) {
      if (!tratto) e.view.removeEventListener('pointermove', onMuove, true);
      else if (e.pointerId === tratto.id && Math.hypot(e.clientX - tratto.x, e.clientY - tratto.y) >= TRATTO_PX) tratto.lungo = true;
    }
    // Un tratto annullato era lo scorrimento della pagina col dito.
    function onSu(e) {
      if (!tratto || e.pointerId !== tratto.id) return;
      const { foglio, lungo } = tratto;
      tratto = null;
      if (lungo && e.type === 'pointerup') segna(foglio);
    }
    // Un file lasciato in un riquadro o una voce messa in ordine: la pagina ha preso il rilascio. Il testo lo segue content.js.
    function onLascia(e) {
      const t = bersaglio(e);
      if (!t || t.nodeType !== 1 || !gesto(e) || t.isContentEditable || (/^(input|textarea)$/i.test(t.tagName) && !nativo(t))) return;
      setTimeout(() => { if (e.defaultPrevented) segna(t); }, 0);
    }

    function onInvio(e) {
      const form = e.target;
      if (form) setTimeout(() => { if (e.defaultPrevented) trattenuto(form); else partito(form); }, 0);
    }
    function partito(form) {
      let c = toccati.delete(form);
      for (const [k, p] of premuti) if (p.modulo === form) { c = c || p.diverso; premuti.delete(k); }
      if (c) manda({ toccato: toccati.size > 0 || scelti().length > 0 });
    }
    function comeNato(el) {
      if (!/^select$/i.test(el.tagName)) return /^(checkbox|radio)$/i.test(el.type) ? el.checked === el.defaultChecked : el.value === el.defaultValue;
      const voci = [...el.options];
      if (!el.multiple && !voci.some((o) => o.defaultSelected)) return el.selectedIndex <= 0;
      return voci.every((o) => o.selected === o.defaultSelected);
    }
    // Mandato da uno script della pagina: che sia arrivato lo sa il main, dalla richiesta riuscita che porta le scelte
    // (`prove`: per ognuna i nomi con cui può viaggiare). Un sito manda anche altro, quando ferma un modulo.
    function trattenuto(form) {
      const suoi = [...(toccati.get(form) || [])];
      const pulsanti = scelti().filter((p) => p.modulo === form).map((p) => p.el);
      if (!suoi.length && !pulsanti.length) return;
      const nomi = (el) => [el.name, el.id, el.getAttribute('data-value'), el.getAttribute('aria-label'), nativo(el) ? el.value : el.textContent]
        .filter((s) => typeof s === 'string' && s).map((s) => s.slice(0, 200));
      const daPortare = [...suoi.filter((el) => !(nativo(el) && comeNato(el))), ...pulsanti];
      manda({ invioToccato: true, altriToccati: altriDa(form), prove: daPortare.slice(0, 200).map(nomi) });
      // Azzerato dopo l'invio: di quelle scelte non resta niente da tenere.
      setTimeout(() => { if (!pulsanti.length && suoi.every((el) => nativo(el) && comeNato(el))) partito(form); }, RIVEDI_MS[1]);
    }

    /** Ascolta un documento. Rifarlo non duplica gli ascoltatori. */
    function osserva(win) {
      const o = { passive: true, capture: true };
      for (const [tipo, fn] of [['pointerdown', onGiu], ['pointerup', onSu], ['pointercancel', onSu], ['click', onClic], ['keydown', onTasto],
        ['input', onCambio], ['change', onCambio], ['drop', onLascia], ['submit', onInvio]]) win.addEventListener(tipo, fn, o);
    }
    // Un gesto fatto prima che questo script arrivasse.
    function rigioca(e) { if (e.type === 'click') onClic(e); else if (/^(input|change)$/.test(e.type)) onCambio(e); }
    return { osserva, rigioca };
  }

  global.SN_SCELTE_MODULO = { crea, creaTocchi, fotografa, MINIMO, RISULTATI_MS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
