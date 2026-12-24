// Cosa di una pagina si vede, come lo vede l'utente: la regola sola della lettura (pageRead.js, paginaResa.js), del motore
// che agisce nelle pagine (motorePagina.js) e del preload (qualcosaInVista.js). Le due funzioni girano DENTRO la pagina e viaggiano come testo
// (`toString`): niente riferimenti fuori da sé. Prove: tests/unit/pageRead.test.mjs e tests/leggi-pagina-resa.spec.mjs.

'use strict';

// Cosa nasconde lo stile calcolato a chi guarda.
function regoleVisibilita() {
  // Nelle notazioni nuove i numeri non sono rosso, verde e blu (`oklch(1 0 0)` è bianco): si dipinge un punto e si rilegge.
  let punto = null;
  const dipinti = new Map();
  const dipinto = (s) => {
    if (dipinti.has(s)) return dipinti.get(s);
    let c = null;
    try {
      punto = punto || new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
      punto.clearRect(0, 0, 1, 1);
      punto.fillStyle = s;
      punto.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = punto.getImageData(0, 0, 1, 1).data;
      c = { r, g, b, a: a / 255 };
    } catch (_) {}
    dipinti.set(s, c);
    return c;
  };
  const colore = (s) => {
    const m = /^\s*rgba?\(([^)]*)\)/.exec(s || '');
    if (!m) return /^\s*(?:color|(?:ok)?lab|(?:ok)?lch)\(/.test(s || '') ? dipinto(s) : null;
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const px = (v) => parseFloat(v);
  // Lo stile si chiede alla finestra del documento dell'elemento: un riquadro incorporato ha la sua.
  const stile = (el) => (el.ownerDocument && el.ownerDocument.defaultView ? el.ownerDocument.defaultView : window).getComputedStyle(el);
  // Una dissolvenza in attesa (parte quando l'utente scorre fin lì) non è testo nascosto: l'utente lo vedrà.
  const animato = (cs) => (cs.transitionDuration && /[1-9]/.test(cs.transitionDuration))
    || (cs.animationName && cs.animationName !== 'none')
    || /opacity|transform/.test(cs.willChange || '')
    || (cs.transform && cs.transform !== 'none');
  // Dove nessun gesto lo mostra: trasparente, fuori dallo schermo, ritagliato, rimpicciolito a zero.
  const invisibile = (cs) => {
    if ((px(cs.opacity) <= 0.05 || /\bopacity\(0(?:\.0\d*)?\)/.test(cs.filter || '')) && !animato(cs)) return true;
    if (/absolute|fixed/.test(cs.position) && [cs.left, cs.top, cs.right, cs.bottom].some((v) => px(v) <= -999)) return true;
    if (px(cs.textIndent) <= -999) return true;
    if (/rect\(\s*(?:0|1)px,?\s*(?:0|1)px/.test(cs.clip || '') || /inset\(\s*(?:50|100)%|circle\(\s*0/.test(cs.clipPath || '')) return true;
    if (/^matrix\(\s*0,\s*0,\s*0,\s*0,/.test(cs.transform || '')) return true;
    if (/hidden|clip/.test(`${cs.overflow} ${cs.overflowX} ${cs.overflowY}`) && (px(cs.maxHeight) === 0 || px(cs.height) <= 1)) return true;
    return false;
  };
  // Un elemento che lo stile spegne con tutto quello che contiene.
  const spento = (cs) => cs.display === 'none' || cs.contentVisibility === 'hidden' || invisibile(cs);
  // Il colore sotto un elemento, o null se non si sa (un'immagine di sfondo, un riquadro posato sopra qualcos'altro).
  const sfondi = new Map();
  const sfondoDi = (el) => {
    const visti = [];
    let esito = null;
    for (let x = el; x && x.nodeType === 1; x = x.parentElement) {
      if (sfondi.has(x)) { esito = sfondi.get(x); break; }
      visti.push(x);
      let cs = null;
      try { cs = stile(x); } catch (_) { break; }
      if (cs.backgroundImage && cs.backgroundImage !== 'none') break;
      // Un'immagine o un video fra i figli può stare sotto il testo: lì il colore di fondo non dice cosa si vede.
      if (x.querySelector && x.querySelector(':scope > img, :scope > video, :scope > picture, :scope > canvas, :scope > svg, :scope > iframe')) break;
      const c = colore(cs.backgroundColor);
      if (c && c.a >= 0.9) { esito = c; break; }
      if (cs.position !== 'static' && x !== x.ownerDocument.body && x !== x.ownerDocument.documentElement) break;
    }
    for (const v of visti) sfondi.set(v, esito);
    return esito;
  };
  const testoInvisibile = (cs, el) => {
    if (cs.visibility !== 'visible') return true;
    if (px(cs.fontSize) < 2) return true;
    const riempi = colore(cs.webkitTextFillColor) || colore(cs.color);
    if (riempi && riempi.a <= 0.05) {
      const sfumato = (cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text') && cs.backgroundImage !== 'none';
      if (!sfumato) return true;
    }
    if (riempi && riempi.a > 0.5) {
      const bg = sfondoDi(el);
      if (bg && Math.abs(bg.r - riempi.r) + Math.abs(bg.g - riempi.g) + Math.abs(bg.b - riempi.b) < 24) return true;
    }
    return false;
  };
  return { px, stile, colore, invisibile, spento, testoInvisibile };
}

// Serializza solo ciò che si vede, senza script, entrando nelle shadow root aperte. Le schede in secondo piano sono
// grandi 0×0: qui si guarda lo stile calcolato, mai le misure a schermo.
function serializzaVisibile(opz, regole) {
  const { px, stile: stileDi, colore, spento, testoInvisibile } = regole();
  // Con la pagina impaginata conta anche DOVE sta il testo (#757 r1): fuori da dove si arriva scorrendo, ritagliato da
  // un contenitore, sotto uno sfondo pieno. Solo nel documento principale; senza misure decide lo stile, come prima.
  const geo = !(opz && opz.senzaMisure) && typeof innerWidth === 'number' && innerWidth > 2 && innerHeight > 2
    && typeof document.elementsFromPoint === 'function' && typeof scrollTo === 'function';
  const partenza = geo ? { left: scrollX, top: scrollY } : null;
  const rtl = geo && getComputedStyle(document.documentElement).direction === 'rtl';
  const TUTTO = { l: -Infinity, t: -Infinity, r: Infinity, b: Infinity };
  // Un ritaglio `fisso` è in coordinate della finestra: sotto uno strato fisso scorrere non sposta niente, quindi conta
  // solo se il testo sta dentro la finestra (#757.1: un menu laterale chiuso con una traslazione, uno strato sopra il bordo).
  const vista = () => ({ l: 0, t: 0, r: innerWidth, b: innerHeight, fisso: true });
  const taglia = (a, b) => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b), fisso: a.fisso });
  const pieno = (r) => r.r - r.l > 0.5 && r.b - r.t > 0.5;
  const nelDoc = (r) => ({ l: r.left + scrollX, t: r.top + scrollY, r: r.right + scrollX, b: r.bottom + scrollY });
  const inVista = (r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  const irraggiungibile = (r) => r.b <= 0 || (rtl ? r.l >= innerWidth : r.r <= 0);
  // Un antenato trasformato, filtrato o contenuto fa da riferimento a chi è fisso: lì lo strato scorre con la pagina.
  const tieneFissi = (cs) => ['transform', 'translate', 'rotate', 'scale', 'perspective', 'filter', 'backdropFilter']
    .some((k) => cs[k] && cs[k] !== 'none')
    || /paint|layout|strict|content/.test(cs.contain || '') || /transform|perspective|filter/.test(cs.willChange || '')
    || /size/.test(cs.containerType || '') || cs.contentVisibility === 'auto';
  const sopra = (x) => x.parentElement || (x.parentNode && x.parentNode.host) || null;
  const ancorato = (el) => {
    for (let x = sopra(el); x && x.nodeType === 1; x = sopra(x)) {
      try { if (tieneFissi(stileDi(x))) return true; } catch (_) { return false; }
    }
    return false;
  };
  const scorreVia = (el) => {
    for (let x = el; x && x.nodeType === 1; x = x.parentElement) if (/fixed|sticky/.test(stileDi(x).position)) return true;
    return false;
  };
  // Uno strato fisso (banner, intestazione) scorre via e non nasconde niente; uno sfondo pieno che sta sopra sì.
  const copre = (el) => {
    const cs = stileDi(el);
    const c = colore(cs.backgroundColor);
    return !!c && c.a >= 0.9 && px(cs.opacity) >= 0.9 && !scorreVia(el);
  };
  let prove = 0;
  const copertoIn = (x, y, el) => {
    if (x - scrollX < 0 || y - scrollY < 0 || x - scrollX >= innerWidth || y - scrollY >= innerHeight) {
      const left = rtl ? x - innerWidth / 2 : Math.max(0, x - innerWidth / 2);
      try { scrollTo({ left, top: Math.max(0, y - innerHeight / 2), behavior: 'instant' }); } catch (_) { return false; }
    }
    const vx = x - scrollX;
    const vy = y - scrollY;
    if (vx < 0 || vy < 0 || vx >= innerWidth || vy >= innerHeight) return false;
    // La pila dei colpi elenca anche ciò che sta sotto: se l'elemento non c'è (un <details> chiuso) non si sa, e resta.
    const pila = document.elementsFromPoint(vx, vy);
    const mio = pila.findIndex((h) => h === el || el.contains(h));
    return mio > 0 && pila.slice(0, mio).some(copre);
  };
  const nonSiVede = (testo, el, cs, taglio, scorre) => {
    let rr = [];
    try {
      const g = document.createRange();
      g.selectNodeContents(testo);
      rr = Array.from(g.getClientRects()).map(taglio.fisso ? inVista : nelDoc).filter(pieno);
    } catch (_) { return false; }
    // Niente misure (un <details> chiuso, un testo non impaginato): resta la regola dello stile.
    if (!rr.length) return false;
    const viste = rr.map((r) => taglia(r, taglio)).filter((r) => pieno(r) && (taglio.fisso || !irraggiungibile(r)));
    if (!viste.length) return true;
    // Sopra uno strato fisso il colpo non si prova: le sue misure non cambiano scorrendo, e non lo copre lo sfondo.
    if (taglio.fisso) return false;
    // Chi lascia passare i clic (pointer-events: none) non si misura col colpo: lì decide solo il resto.
    if (prove >= 5000 || testo.parentNode !== el || el.getRootNode() !== document || (cs && cs.pointerEvents === 'none')) return false;
    prove++;
    for (const r of viste.slice(0, 3)) {
      const x = (r.l + r.r) / 2;
      const y = (r.t + r.b) / 2;
      if (x < scorre.l || x > scorre.r || y < scorre.t || y > scorre.b) return false;
      if (!copertoIn(x, y, el)) return false;
    }
    return true;
  };
  const TETTO = 4000000;
  const MAX_ELEMENTI = 150000;
  const MAX_PROFONDITA = 400;
  // Oltre `scadenza` (ora assoluta) si smette come oltre il tetto, ma solo dopo `minimo` caratteri: in ritardo arriva
  // almeno il primo pezzo. Senza scadenza la scheda in ritardo la ferma solo chi aspetta fuori, e non arriva niente.
  const scadenza = opz && Number(opz.scadenza) > 0 ? Number(opz.scadenza) : Infinity;
  const minimo = opz && Number(opz.minimo) > 0 ? Number(opz.minimo) : 0;
  // Oltre `limite` si smette anche sotto il minimo: una prima parte senza testo (migliaia di elementi nascosti) non lo
  // raggiunge mai, e la lettura arrivava alla scadenza esterna senza consegnare niente (#1130.3).
  const limite = opz && Number(opz.limite) > 0 ? Number(opz.limite) : Infinity;
  let fuoriTempo = false;
  const SALTA = {
    SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, SVG: 1, CANVAS: 1, VIDEO: 1,
    AUDIO: 1, PICTURE: 1, TEXTAREA: 1, LINK: 1, META: 1, DATALIST: 1,
  };
  const INCORPORATI = { IFRAME: 1, FRAME: 1, OBJECT: 1, EMBED: 1 };
  // Niente `hidden` né stile: se si vede lo ha già deciso lo stile calcolato, e una classe può riaccendere un [hidden].
  const TIENI = ['id', 'class', 'role', 'href', 'open', 'itemprop', 'data-sn-ui', 'aria-hidden'];
  const VUOTI = { BR: 1, HR: 1, WBR: 1 };
  const out = [];
  let n = 0;
  let elementi = 0;
  let tagliata = false;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const escA = (s) => esc(s).replace(/"/g, '&quot;');
  const figli = (el) => {
    if (el.shadowRoot) return el.shadowRoot.childNodes;
    if (el.tagName === 'SLOT' && el.assignedNodes) {
      const a = el.assignedNodes({ flatten: true });
      if (a.length) return a;
    }
    return el.childNodes;
  };
  // `taglio`: dove i contenitori che ritagliano lasciano vedere (null = senza misure); `scorre`: dove quelli che scorrono
  // mostrano adesso, fuori dal quale il colpo non si prova. Tutti e due in coordinate del documento.
  const visita = (nodo, prof, csPadre, padre, taglio = null, scorre = TUTTO) => {
    if (fuoriTempo || n > TETTO || elementi > MAX_ELEMENTI || prof > MAX_PROFONDITA) { tagliata = true; return; }
    if (nodo.nodeType === 3) {
      const t = nodo.nodeValue;
      if (!t) return;
      if (/\S/.test(t) && csPadre && testoInvisibile(csPadre, padre)) return;
      if (taglio && padre && /\S/.test(t) && nonSiVede(nodo, padre, csPadre, taglio, scorre)) return;
      out.push(esc(t));
      n += t.length;
      return;
    }
    if (nodo.nodeType !== 1) return;
    const tag = String(nodo.tagName || '').toUpperCase();
    if (SALTA[tag]) return;
    elementi++;
    if ((elementi & 63) === 0 && ((n >= minimo && Date.now() > scadenza) || Date.now() > limite)) {
      fuoriTempo = true;
      tagliata = true;
      return;
    }
    let cs = null;
    try { cs = stileDi(nodo); } catch (_) {}
    if (cs && spento(cs)) return;
    const nome = tag.toLowerCase();
    // Quello che la pagina mostra preso da un altro indirizzo: dello stesso sito si legge come il resto, di un altro
    // resta l'indirizzo, perché il modello sappia che c'è e possa leggerlo. Un pixel di tracciamento non conta.
    if (INCORPORATI[tag]) {
      if (cs && (px(cs.width) <= 2 || px(cs.height) <= 2)) return;
      let doc = null;
      try { doc = nodo.contentDocument; } catch (_) {}
      if (doc && doc.body) {
        out.push('<div>');
        visita(doc.body, prof + 1, null, null);
        out.push('</div>');
        return;
      }
      const src = nodo.src || nodo.data || '';
      if (/^https?:/i.test(src)) out.push(`<iframe src="${escA(src)}" title="${escA(nodo.title || '')}"></iframe>`);
      return;
    }
    // Due pezzi che lo stile mette uno sotto l'altro o affiancati (i figli di una riga flessibile, un blocco) si vedono
    // staccati anche se nel codice stanno attaccati: uno spazio li separa come li vede l'utente.
    const stacca = cs && cs.display !== 'contents' && !/^inline/.test(cs.display) ? ' ' : '';
    // Le voci di una tendina, l'etichetta di un bottone di modulo, il testo di un'immagine: niente valori scritti
    // dall'utente nei campi.
    if (tag === 'SELECT') {
      const voci = Array.from(nodo.options || []).map((o) => `<option>${esc(o.text || '')}</option>`).join('');
      out.push(`<select>${voci}</select>`);
      return;
    }
    if (tag === 'INPUT') {
      const tipo = String(nodo.type || '').toLowerCase();
      if (/^(submit|button|reset)$/.test(tipo) && nodo.value) out.push(`<input type="${tipo}" value="${escA(nodo.value)}">`);
      return;
    }
    if (tag === 'IMG') {
      if (nodo.alt) out.push(`<img alt="${escA(nodo.alt)}">`);
      return;
    }
    let attrs = '';
    for (const a of TIENI) {
      const v = nodo.getAttribute(a);
      if (v == null) continue;
      attrs += ` ${a}="${escA(a === 'href' && typeof nodo.href === 'string' ? nodo.href : v)}"`;
    }
    out.push(`${stacca}<${nome}${attrs}>`);
    if (VUOTI[tag]) return;
    let tFigli = taglio;
    let sFigli = scorre;
    if (taglio && cs) {
      // Uno posizionato a parte sfugge al ritaglio di chi lo contiene; uno fisso si misura sulla finestra.
      if (cs.position === 'fixed' && (taglio.fisso || !ancorato(nodo))) { tFigli = vista(); sFigli = TUTTO; }
      else if (/absolute|fixed/.test(cs.position)) { tFigli = taglio.fisso ? vista() : TUTTO; sFigli = TUTTO; }
      const ox = /hidden|clip/.test(cs.overflowX);
      const oy = /hidden|clip/.test(cs.overflowY);
      const vx = /auto|scroll/.test(cs.overflowX);
      const vy = /auto|scroll/.test(cs.overflowY);
      if ((ox || oy || vx || vy) && nodo !== document.body && nodo !== document.documentElement) {
        let b = null;
        try { b = (tFigli.fisso ? inVista : nelDoc)(nodo.getBoundingClientRect()); } catch (_) {}
        if (b) {
          const lato = (x, y) => ({ l: x ? b.l : -Infinity, r: x ? b.r : Infinity, t: y ? b.t : -Infinity, b: y ? b.b : Infinity });
          if (ox || oy) tFigli = taglia(tFigli, lato(ox, oy));
          if ((vx || vy) && tFigli.fisso) {
            // Dentro uno strato fisso chi scorre porta in vista tutto il suo contenuto, purché lui stesso si veda.
            if (!pieno(taglia(tFigli, b))) tFigli = { l: 0, t: 0, r: 0, b: 0, fisso: true };
            else tFigli = { ...tFigli, ...(vx ? { l: -Infinity, r: Infinity } : {}), ...(vy ? { t: -Infinity, b: Infinity } : {}) };
          } else if (vx || vy) sFigli = taglia(sFigli, lato(vx, vy));
        }
      }
    }
    for (const c of Array.from(figli(nodo))) visita(c, prof + 1, cs, nodo, tFigli, sFigli);
    out.push(`</${nome}>${stacca}`);
  };
  const d = document;
  try {
    visita(d.body || d.documentElement, 0, null, null, geo ? TUTTO : null, TUTTO);
  } finally {
    if (geo && (scrollX !== partenza.left || scrollY !== partenza.top)) {
      try { scrollTo({ ...partenza, behavior: 'instant' }); } catch (_) {}
    }
  }
  const lang = d.documentElement.getAttribute('lang') || '';
  const m = d.querySelector('meta[name="description"]');
  const desc = (m && m.getAttribute('content')) || '';
  return {
    url: location.href,
    tagliata,
    html: `<html lang="${escA(lang)}"><head><title>${esc(d.title || '')}</title>`
      + `<meta name="description" content="${escA(desc)}"></head>${out.join('')}</html>`,
  };
}

module.exports = { regoleVisibilita, serializzaVisibile };
