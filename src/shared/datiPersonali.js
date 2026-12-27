// I dati personali che si riconoscono dalla loro forma (#3489): email, IBAN, codice fiscale, telefono, carta. Li cerca il
// codice e non il modello perché coprirli deve funzionare anche senza rete, e perché il testo di una cattura non esca dal
// computer. Nomi e indirizzi, che una forma non ce l'hanno, li trova il modello (PHOTO_DATA).

(function (global) {
  'use strict';

  // L'ordine è quello in cui si nominano nelle proposte.
  const TIPI = Object.freeze(['nome', 'codice fiscale', 'data di nascita', 'indirizzo', 'telefono', 'email', 'IBAN', 'carta', 'documento', 'targa', 'firma', 'password', 'altri dati']);
  // Il tipo di un dato che il modello chiama con una parola fuori elenco: si copre lo stesso.
  const ALTRI = 'altri dati';
  // Oltre, è una pagina di soli dati (una rubrica): la copre comunque tutta fin qui, e il modello di norma ne dà poche decine.
  const TETTO = 800;

  function guardiano() {
    if (!global.SN_GUARDIANO_STATICO && typeof require === 'function') require('./guardianoStatico.js');
    return global.SN_GUARDIANO_STATICO;
  }
  // La forma del codice fiscale la tiene pathsSafety.js: è l'unico dei due che il server incorpora, e là gira da solo.
  function codiceFiscale() {
    if (!global.SN_PATHS_SAFETY && typeof require === 'function') require('./pathsSafety.js');
    return global.SN_PATHS_SAFETY.CF_RE;
  }

  // Quanto è lungo l'IBAN di un paese: senza, una parola seguita da cifre passerebbe i conti una volta su cento.
  const LUNGO = {};
  for (const [n, paesi] of Object.entries({ 15: 'NO', 16: 'BE', 18: 'DK FI NL', 19: 'SI', 20: 'AT BA EE LT LU', 21: 'CH HR LI LV', 22: 'BG DE GB IE ME RS', 23: 'GI', 24: 'AD CZ ES MD PK RO SA SE SK', 25: 'PT', 26: 'IS TR', 27: 'FR GR IT MC SM', 28: 'AL CY HU LB PL', 29: 'UA', 31: 'MT' })) {
    for (const p of paesi.split(' ')) LUNGO[p] = Number(n);
  }
  function ibanOk(t) {
    const n = LUNGO[t.slice(0, 2).toUpperCase()];
    return (n ? t.replace(/ /g, '').length === n : !/^\S\S /.test(t)) && guardiano().ibanValido(t);
  }

  // Le parole prima di un numero dicono che non è un telefono, o che lo è anche scritto tutto attaccato.
  const NON_TELEFONO = /\b(?:fatt(?:ura)?|prot(?:ocollo)?|pratica|ordine|codice|cod|matricola|polizza|contratto|bolletta|ddt|rif(?:erimento)?|p\.? ?iva|partita iva|data|scadenza|orario|dalle|ore)\b\.?(?: (?!tel|cell|fax|mobile)\w+)?(?: (?:n|nr|num|numero)\b)?[.:°º#]* ?$/i;
  const TELEFONO = /\b(?:tel|telefono|cell|cellulare|fax|mobile|phone|chiam\w+|whatsapp|recapito|centralino)\b[^\d]{0,12}$/i;
  const GIORNO = '(?:0[1-9]|[12]\\d|3[01])';
  // Date, orari, «02-2026-1184» e importi a migliaia hanno cifre quante un telefono.
  const NON_E = new RegExp(`^${GIORNO}[.\\-/ ](?:0[1-9]|1[0-2])[.\\-/ ](?:19|20)\\d\\d(?!\\d)|^${GIORNO}([.\\-/])(?:0[1-9]|1[0-2])\\1\\d\\d(?!\\d|\\1\\d)|^[01]\\d[.:][0-5]\\d ?- ?[0-2]\\d[.:][0-5]\\d(?![.\\d])|^0\\d{0,2}[-/](?:19|20)\\d\\d[-/.]|^\\d{3}(?:\\.\\d{3}){2}$`);
  function telefonoOk(t, prima) {
    const estero = /^(?:\+|00)(?!39)/.test(t);
    const cifre = t.replace(/\D/g, '');
    const qui = /^(?:\+|00)/.test(t) ? cifre.replace(/^(?:00)?39/, '') : cifre;
    if (cifre.length < 8 || cifre.length > 15 || (!estero && qui.length > (qui[0] === '3' ? 10 : 11))) return false;
    if (t[0] === '+') return true;
    if (NON_TELEFONO.test(prima)) return false;
    // Undici cifre attaccate sono anche una partita IVA: telefono solo se la parola prima lo dice.
    return TELEFONO.test(prima) || !(NON_E.test(t) || /^0[1-9]\d{9}$/.test(t));
  }

  const FORME = [
    { tipo: 'email', re: () => /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g },
    { tipo: 'codice fiscale', conti: true, re: codiceFiscale },
    { tipo: 'IBAN', conti: true, re: () => /(?<![A-Za-z0-9])[A-Z]{2} ?\d{2}(?: ?[A-Z0-9]){11,30}(?![A-Za-z0-9])/gi, ok: ibanOk },
    { tipo: 'carta', conti: true, re: () => /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g, ok: (t) => guardiano().cartaValida(t) },
    // Prefisso internazionale, cellulare italiano, fisso, forma americana. Un pezzo di data («15.02.2026») non comincia qui.
    { tipo: 'telefono', re: () => /(?<![\w+]|\d[.\-/])(?:(?:\+|00)[1-9]\d{0,2}[ .\-/]?(?:\(?\d{1,4}\)?[ .\-/]?){2,5}\d{2,4}|3\d{2}[ .\-/]?\d{3}[ .\-]?\d{3,4}|3\d{2}(?:[ .\-]\d{2,3}){3}|0[1-9]\d{0,2}[ .\-/]\d{2,4}(?:[ .\-]?\d{2,4}){1,3}|0[1-9]\d{7,9}|\(0\d{1,3}\) ?\d{5,8}|\(\d{3}\) ?\d{3}-\d{4})(?!\w)/g, ok: telefonoOk },
  ];

  // [{ tipo, da, a }] nel testo, senza sovrapposizioni: vince la forma più in alto nell'elenco. `soloConti`: le sole forme
  // che si verificano coi conti, per un testo messo insieme da riquadri affiancati.
  function trova(testo, soloConti = false) {
    const grezzo = String(testo || '');
    // Gli spazi si leggono come li mostra la pagina: uno solo, anche se sono fissi o se il codice va a capo in mezzo.
    const s = grezzo.replace(/\s+/g, ' ');
    let posto = (i) => i;
    if (s.length !== grezzo.length) {
      const dove = [];
      for (let i = 0; i < grezzo.length; i++) if (!/\s/.test(grezzo[i]) || i === 0 || !/\s/.test(grezzo[i - 1])) dove.push(i);
      posto = (i) => dove[i];
    }
    const out = [];
    const libero = (da, a) => !out.some((x) => da < x.a && a > x.da);
    for (const f of FORME) {
      if (soloConti && !f.conti) continue;
      const re = f.re();
      re.lastIndex = 0;
      for (let m = re.exec(s); m; m = re.exec(s)) {
        let t = m[0];
        const prima = s.slice(Math.max(0, m.index - 40), m.index);
        // «IT60 X054… intestato a», «06 4455 6677 12»: ciò che segue può restare attaccato; si toglie finché i conti tornano.
        while (f.ok && t && !f.ok(t, prima)) { const k = Math.max(...[' ', '-', '.', '/'].map((c) => t.lastIndexOf(c))); t = k > 0 ? t.slice(0, k) : ''; }
        // Da un numero scartato si riparte subito dopo: quello buono può cominciare lì dentro.
        if (!t) { re.lastIndex = m.index + 1; continue; }
        const a = m.index + t.length;
        re.lastIndex = a;
        if (libero(m.index, a)) out.push({ tipo: f.tipo, da: m.index, a });
        if (out.length >= TETTO) break;
      }
    }
    return out.sort((a, b) => a.da - b.da).map((x) => ({ tipo: x.tipo, da: posto(x.da), a: posto(x.a - 1) + 1 }));
  }

  // ── nella pagina catturata: dove stanno, in pixel della finestra ──
  const SALTA = /^(script|style|noscript|template|textarea|select|option|svg|canvas|iframe)$/i;
  function inPagina(win, giu = 0) {
    const doc = win.document;
    const vw = win.innerWidth;
    const vh = win.innerHeight;
    const out = [];
    const metti = (tipo, r) => {
      const x = Math.max(0, r.left); const y = Math.max(0, r.top);
      const w = Math.min(vw, r.right) - x; const h = Math.min(vh, r.bottom) - y;
      const gia = out.some((d) => d.tipo === tipo && Math.abs(d.x - x) + Math.abs(d.y - y) + Math.abs(d.w - w) + Math.abs(d.h - h) < 1);
      if (w >= 2 && h >= 2 && !gia && out.length < TETTO) out.push({ tipo, x, y, w, h });
    };
    // Coperto da un altro elemento (una finestra della pagina) nella foto non c'è: coprirlo nasconderebbe altro.
    const siVede = (el, r) => {
      const x = Math.min(vw - 1, Math.max(0, (r.left + r.right) / 2));
      const y = Math.min(vh - 1, Math.max(0, (r.top + r.bottom) / 2));
      const radice = el.getRootNode && el.getRootNode();
      const sopra = (radice && radice.elementFromPoint ? radice : doc).elementFromPoint(x, y);
      return !sopra || sopra === el || el.contains(sopra) || sopra.contains(el);
    };
    // `nodi`: i nodi di testo, e ' ' dove due pezzi sono staccati senza uno spazio scritto.
    const cerca = (nodi, soloConti = false) => {
      const lungo = (n) => (typeof n === 'string' ? n.length : n.data.length);
      const testo = nodi.map((n) => (typeof n === 'string' ? n : n.data)).join('');
      if (testo.length < 8) return;
      for (const t of trova(testo, soloConti)) {
        let k = 0;
        // I gruppi dello stesso dato su una riga sono un riquadro solo: contati uno per uno sembrerebbero sette dati.
        const suoi = [];
        const aggiungi = (r) => {
          const p = suoi[suoi.length - 1];
          const h = r.bottom - r.top;
          if (p && Math.min(p.bottom, r.bottom) - Math.max(p.top, r.top) > h * 0.6 && r.left >= p.left && r.left - p.right < h * 1.5) {
            Object.assign(p, { top: Math.min(p.top, r.top), right: Math.max(p.right, r.right), bottom: Math.max(p.bottom, r.bottom) });
          } else suoi.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
        };
        for (const n of nodi) {
          const da = Math.max(0, t.da - k);
          const a = Math.min(lungo(n), t.a - k);
          k += lungo(n);
          if (typeof n === 'string' || da >= a) continue;
          // Ogni pezzo si guarda nel suo elemento: un gruppo di cifre con uno stile suo non sta dentro il primo.
          const rg = doc.createRange();
          rg.setStart(n, da);
          rg.setEnd(n, a);
          for (const r of rg.getClientRects()) if (r.width && siVede(n.parentElement, r)) aggiungi(r);
        }
        for (const r of suoi) metti(t.tipo, r);
      }
    };
    // Il messaggio di una webmail sta in un riquadro suo. Quello di un altro sito non si legge da qui: lì cerca il modello.
    const dentro = (f) => {
      let w = null;
      try { w = f.contentDocument && f.contentDocument.body ? f.contentWindow : null; } catch (_) { /* di un altro sito */ }
      const q = f.getBoundingClientRect();
      if (!w || giu > 4 || !f.offsetWidth || q.right <= 0 || q.bottom <= 0 || q.left >= vw || q.top >= vh) return;
      const st = win.getComputedStyle(f);
      const k = q.width / f.offsetWidth;
      const x0 = q.left + (f.clientLeft + parseFloat(st.paddingLeft)) * k;
      const y0 = q.top + (f.clientTop + parseFloat(st.paddingTop)) * k;
      for (const d of inPagina(w, giu + 1)) {
        const r = { left: x0 + d.x * k, top: y0 + d.y * k, right: x0 + (d.x + d.w) * k, bottom: y0 + (d.y + d.h) * k };
        if (siVede(f, r)) metti(d.tipo, r);
      }
    };
    // Un IBAN può essere spezzato fra più pezzi colorati della stessa riga: si legge per blocchi, non per nodi.
    const forma = (el) => win.getComputedStyle(el).display;
    const radici = [doc.body];
    for (let i = 0; i < radici.length; i++) {
      if (!radici[i]) continue;
      const giro = doc.createTreeWalker(radici[i], win.NodeFilter.SHOW_ELEMENT | win.NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => (n.nodeType === 1 && (SALTA.test(n.localName) || n.hasAttribute('data-sn-ui')) ? win.NodeFilter.FILTER_REJECT : win.NodeFilter.FILTER_ACCEPT),
      });
      let nodi = [];
      let blocco = null;
      let pezzo = null;
      const affiancati = new Map();
      for (let n = giro.nextNode(); n; n = giro.nextNode()) {
        if (n.nodeType === 1) {
          if (n.shadowRoot) radici.push(n.shadowRoot);
          if (n.localName === 'br') { cerca(nodi); nodi = []; }
          continue;
        }
        let el = n.parentElement;
        let suo = null;
        for (let d = el && forma(el); el && el.parentElement && /^inline|^contents$/.test(d); d = forma(el)) { if (!suo && d !== 'inline' && d !== 'contents') suo = el; el = el.parentElement; }
        if (el !== blocco) { cerca(nodi); nodi = []; blocco = el; } else if (suo !== pezzo) nodi.push(' ');
        pezzo = suo;
        nodi.push(n);
        // I quattro gruppi di una carta messi in fila da un contenitore flessibile sono blocchi loro.
        const fila = el && el.parentElement;
        if (fila && n.data.trim() && /flex|grid/.test(forma(fila))) {
          const gia = affiancati.get(fila) || [];
          affiancati.set(fila, gia);
          if (gia.length && gia.ultimo !== el) gia.push(' ');
          gia.ultimo = el;
          gia.push(n);
        }
      }
      cerca(nodi);
      for (const v of affiancati.values()) if (v.includes(' ')) cerca(v, true);
      for (const f of radici[i].querySelectorAll('iframe')) dentro(f);
      for (const c of radici[i].querySelectorAll('input, textarea')) {
        if (/^(password|hidden|checkbox|radio|file|range|color|image)$/i.test(c.type) || !c.value) continue;
        const trovati = trova(c.value);
        if (!trovati.length) continue;
        const r = c.getBoundingClientRect();
        if (siVede(c, r)) metti(trovati[0].tipo, r);
      }
    }
    return out;
  }

  // Da pixel della finestra a frazioni della foto catturata (`pezzo` = la parte scelta col mirino).
  function inFrazioni(dati, vista, pezzo = null) {
    const p = pezzo || { x: 0, y: 0, w: vista.w, h: vista.h };
    return pulisci((dati || []).map((d) => ({ tipo: d.tipo, x: (d.x - p.x) / p.w, y: (d.y - p.y) / p.h, w: d.w / p.w, h: d.h / p.h })));
  }

  // Riquadri che arrivano da una pagina o da un modello: solo tipi noti e numeri dentro la foto. `anche`: un dato trovato
  // dal modello con un nome fuori elenco si tiene fra gli altri, perché scartarlo lo lascerebbe leggibile in silenzio.
  function pulisci(v, anche = false) {
    const out = [];
    for (const d of Array.isArray(v) ? v.slice(0, TETTO * 2) : []) {
      if (!d || ![d.x, d.y, d.w, d.h].every((n) => Number.isFinite(n))) continue;
      const tipo = TIPI.find((t) => t.toLowerCase() === String(d.tipo || '').trim().toLowerCase()) || (anche ? ALTRI : '');
      if (!tipo) continue;
      const x = Math.max(0, d.x); const y = Math.max(0, d.y);
      const w = Math.min(1, d.x + d.w) - x; const h = Math.min(1, d.y + d.h) - y;
      // Sotto il millesimo non è un dato: è il bordo di uno che sta fuori dal ritaglio.
      if (w < 0.001 || h < 0.001) continue;
      out.push({ tipo, x, y, w, h });
      if (out.length >= TETTO) break;
    }
    return out;
  }

  // Una scritta sola per lo stesso dato trovato due volte (dalla forma e dal modello): conta quanto si coprono a vicenda.
  function unisci(primi, altri) {
    const out = [...primi];
    for (const d of altri) {
      const doppio = primi.some((p) => {
        const w = Math.min(p.x + p.w, d.x + d.w) - Math.max(p.x, d.x);
        const h = Math.min(p.y + p.h, d.y + d.h) - Math.max(p.y, d.y);
        return w > 0 && h > 0 && w * h > 0.6 * Math.min(p.w * p.h, d.w * d.h);
      });
      if (!doppio) out.push(d);
    }
    return out;
  }

  // «email e IBAN», «nome, telefono e IBAN».
  const tipiDi = (dati) => TIPI.filter((t) => (dati || []).some((d) => d.tipo === t));
  const elenco = (nomi) => (nomi.length < 2 ? nomi.join('') : `${nomi.slice(0, -1).join(', ')} e ${nomi[nomi.length - 1]}`);

  global.SN_DATI_PERSONALI = Object.freeze({ TIPI, ALTRI, TETTO, trova, inPagina, inFrazioni, pulisci, unisci, tipiDi, elenco });
})(typeof globalThis !== 'undefined' ? globalThis : this);
