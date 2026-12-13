// La tastiera su schermo (#1982): disposizioni, strati, cosa manda ogni tasto, misure e impostazioni. Logica pura per il
// main (src/main/tastieraSchermo.js), la pagina (src/pages/tastiera/) e le Preferenze; niente Electron, niente DOM.
// Sentinella: tests/unit/tastieraSchermo.test.mjs.

(function (global) {
  'use strict';

  const DISPOSIZIONI = Object.freeze(['auto', 'it', 'en']);
  const NOMI_DISPOSIZIONE = Object.freeze({ auto: 'Segue la lingua di Filo', it: 'Italiana', en: 'Inglese' });
  // Il lato di un tasto in px: la tastiera è larga quanto le sue righe, quindi piccola, media e grande sono tre valori di
  // questo stesso numero, e la maniglia lo cambia tirando l'angolo.
  const TASTO = Object.freeze({ min: 26, max: 96, def: 44 });
  const DIMENSIONI = Object.freeze({ piccola: 34, media: 44, grande: 58 });
  const NOMI_DIMENSIONE = Object.freeze({ piccola: 'Piccola', media: 'Media', grande: 'Grande' });
  // In percento: sotto il 30 i tasti non si leggono più su una pagina chiara.
  const OPACITA = Object.freeze({ min: 30, max: 100, def: 100 });
  const OPACITA_MENU = Object.freeze([100, 80, 60]);

  const DEFAULT = Object.freeze({ disposizione: 'auto', tasto: TASTO.def, opacita: OPACITA.def });

  const intero = (v, { min, max, def }) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };

  // Le impostazioni salvate, riportate nei loro limiti: un valore fuori forma torna quello di serie.
  function opzioni(salvate) {
    const s = salvate && typeof salvate === 'object' ? salvate : {};
    let tasto = s.tasto;
    if (typeof tasto === 'string' && Object.prototype.hasOwnProperty.call(DIMENSIONI, tasto)) tasto = DIMENSIONI[tasto];
    return {
      disposizione: DISPOSIZIONI.includes(s.disposizione) ? s.disposizione : DEFAULT.disposizione,
      tasto: intero(tasto, TASTO),
      opacita: intero(s.opacita, OPACITA),
    };
  }

  // Quale delle tre dimensioni è il lato `tasto`, o '' se è una misura tirata a mano.
  function dimensioneDi(tasto) {
    const n = intero(tasto, TASTO);
    return Object.keys(DIMENSIONI).find((k) => DIMENSIONI[k] === n) || '';
  }

  // «auto» segue la lingua di Filo; una lingua che la tastiera non ha prende l'italiana.
  function disposizioneEffettiva(scelta, linguaApp = 'it') {
    if (scelta === 'it' || scelta === 'en') return scelta;
    const l = String(linguaApp || '').slice(0, 2).toLowerCase();
    return l === 'en' ? 'en' : 'it';
  }

  // ── I tasti ─────────────────────────────────────────────────────────────
  // `c`: scrive un carattere (una lettera la fanno grande Maiusc e Bloc Maiusc); `sh`: con Maiusc scrive quello, e Bloc
  // Maiusc non lo tocca, come su una tastiera vera; `t`: un tasto che non scrive (o non solo); `w`: quanto è largo.
  const S = (t, w = 1) => Object.freeze({ t, w });
  const L = (c) => Object.freeze({ c });
  const P = (c, sh) => Object.freeze({ c, sh });
  const lettere = (s) => s.split('').map(L);

  const FONDO = Object.freeze([S('Strato', 1.5), S('Escape', 1.25), S('Spazio', 6), S('Left'), S('Up'), S('Down'), S('Right')]);
  const RIGHE = Object.freeze({
    it: Object.freeze([
      [S('Tab', 1.5), ...lettere('qwertyuiop'), L('è'), L('é'), S('Backspace', 1.5)],
      [S('CapsLock', 1.75), ...lettere('asdfghjkl'), L('ò'), L('à'), L('ù'), S('Enter', 1.75)],
      [S('Shift', 1.5), ...lettere('zxcvbnm'), P(',', ';'), P('.', ':'), P('\'', '?'), L('ì'), P('-', '_'), S('Shift', 1.5)],
      FONDO,
    ]),
    en: Object.freeze([
      [S('Tab', 1.5), ...lettere('qwertyuiop'), P('[', '{'), P(']', '}'), S('Backspace', 1.5)],
      [S('CapsLock', 1.75), ...lettere('asdfghjkl'), P(';', ':'), P('\'', '"'), S('Enter', 1.75)],
      [S('Shift', 1.5), ...lettere('zxcvbnm'), P(',', '<'), P('.', '>'), P('/', '?'), P('-', '_'), S('Shift', 1.5)],
      FONDO,
    ]),
    simboli: Object.freeze([
      [S('Tab', 1.5), P('1', '!'), P('2', '"'), P('3', '£'), P('4', '$'), P('5', '%'), P('6', '&'), P('7', '/'),
        P('8', '('), P('9', ')'), P('0', '='), S('Backspace', 1.5)],
      [S('CapsLock', 1.75), P('@', '#'), P('€', '¥'), P('+', '*'), P('-', '_'), P('=', '≠'), P('(', '['), P(')', ']'),
        P('{', '<'), P('}', '>'), P('°', '§'), S('Enter', 1.75)],
      [S('Shift', 1.5), P('!', '¡'), P('?', '¿'), P('"', '`'), P('\'', '^'), P(':', '|'), P(';', '~'), P('/', '\\'),
        P('*', '·'), P('&', '%'), P('#', '$'), S('Shift', 1.5)],
      FONDO,
    ]),
  });

  // Le righe da disegnare: lo strato dei simboli è uno solo per le due lingue.
  function righe(disposizione, strato = 'lettere') {
    if (strato === 'simboli') return RIGHE.simboli;
    return RIGHE[disposizione === 'en' ? 'en' : 'it'];
  }

  // Quanto è larga la riga più larga, in tasti: la finestra si misura su questa.
  function larghezzaInTasti(disposizione) {
    const somma = (r) => r.reduce((n, k) => n + (k.w || 1), 0);
    return Math.max(...['lettere', 'simboli'].flatMap((s) => righe(disposizione, s).map(somma)));
  }

  const SPAZIO = 4;
  const TESTATA = 26;
  const BORDO = 8;
  // La finestra di una tastiera col tasto di lato `tasto`: righe, spazi fra i tasti, testata e bordo.
  function misura(disposizione, tasto) {
    const l = intero(tasto, TASTO);
    const n = larghezzaInTasti(disposizione);
    const file = RIGHE.it.length;
    return {
      width: Math.round(n * l + (Math.ceil(n) - 1) * SPAZIO + BORDO * 2),
      height: Math.round(file * l + (file - 1) * SPAZIO + TESTATA + BORDO * 2),
    };
  }

  // Il lato del tasto per una finestra larga `larghezza`: la maniglia dell'angolo tira la larghezza, l'altezza segue.
  function tastoPerLarghezza(disposizione, larghezza) {
    const n = larghezzaInTasti(disposizione);
    const l = (Number(larghezza) - BORDO * 2 - (Math.ceil(n) - 1) * SPAZIO) / n;
    return intero(l, TASTO);
  }

  // Cosa scrive un tasto che scrive, con Maiusc (`shift`) e Bloc Maiusc (`caps`).
  function carattere(k, { shift = false, caps = false } = {}) {
    if (!k || typeof k.c !== 'string') return '';
    if (k.sh) return shift ? k.sh : k.c;
    const grande = shift !== caps;
    return grande ? k.c.toUpperCase() : k.c;
  }

  // Il nome che Electron conosce per il tasto fisico di un carattere, o '' se non ce l'ha (le accentate: arrivano
  // solo come carattere, come da una tastiera che le scrive con un tasto morto).
  function codiceDi(ch) {
    if (/^[a-z]$/i.test(ch)) return ch.toUpperCase();
    if (/^[0-9]$/.test(ch)) return ch;
    if (ch === ' ') return 'Space';
    return /^[,./;'[\]\\=`-]$/.test(ch) ? ch : '';
  }

  const SPECIALI = Object.freeze({
    Backspace: 'Backspace', Enter: 'Return', Tab: 'Tab', Escape: 'Escape',
    Left: 'Left', Right: 'Right', Up: 'Up', Down: 'Down',
  });

  // Gli eventi da dare alla pagina per un tasto premuto, e lo stato che resta: Maiusc vale per il tasto dopo, poi si
  // spegne (col mouse tenerlo premuto non si può); Bloc Maiusc resta finché non lo si ripreme.
  // stato: { shift, caps, strato: 'lettere'|'simboli' }. Ogni evento ha la forma di webContents.sendInputEvent.
  function premi(k, stato = {}) {
    const st = { shift: !!stato.shift, caps: !!stato.caps, strato: stato.strato === 'simboli' ? 'simboli' : 'lettere' };
    if (!k) return { eventi: [], stato: st };
    const mod = st.shift ? ['shift'] : [];
    if (typeof k.c === 'string') {
      const ch = carattere(k, st);
      const codice = codiceDi(ch);
      const giu = codice ? [{ type: 'keyDown', keyCode: codice, modifiers: mod }] : [];
      const su = codice ? [{ type: 'keyUp', keyCode: codice, modifiers: mod }] : [];
      return { eventi: [...giu, { type: 'char', keyCode: ch, modifiers: mod }, ...su], stato: { ...st, shift: false } };
    }
    switch (k.t) {
      case 'Shift': return { eventi: [], stato: { ...st, shift: !st.shift } };
      case 'CapsLock': return { eventi: [], stato: { ...st, caps: !st.caps, shift: false } };
      case 'Strato': return { eventi: [], stato: { ...st, strato: st.strato === 'simboli' ? 'lettere' : 'simboli', shift: false } };
      case 'Spazio': return premi(L(' '), st);
      case 'Enter': {
        const ev = (type) => ({ type, keyCode: 'Return', modifiers: mod });
        // Il carattere fra i due è quello che fa partire il modulo, come il tasto vero.
        return { eventi: [ev('keyDown'), { type: 'char', keyCode: '\r', modifiers: mod }, ev('keyUp')], stato: { ...st, shift: false } };
      }
      default: {
        const codice = SPECIALI[k.t];
        if (!codice) return { eventi: [], stato: st };
        const eventi = [{ type: 'keyDown', keyCode: codice, modifiers: mod }, { type: 'keyUp', keyCode: codice, modifiers: mod }];
        // Maiusc resta acceso sulle frecce: si seleziona un pezzo di testo come con la tastiera vera.
        const resta = ['Left', 'Right', 'Up', 'Down'].includes(k.t);
        return { eventi, stato: { ...st, shift: resta ? st.shift : false } };
      }
    }
  }

  // Tenuto premuto si ripete come una tastiera vera; Maiusc, Bloc Maiusc, lo strato ed Esc no.
  function siRipete(k) {
    return !!k && (typeof k.c === 'string' || ['Spazio', 'Backspace', 'Enter', 'Tab', 'Left', 'Right', 'Up', 'Down'].includes(k.t));
  }
  const RIPETI = Object.freeze({ attesaMs: 450, ogniMs: 55 });

  // Il tasto alla riga r, posto i, dello strato: è così che la pagina lo nomina al main, che non si fida di un evento
  // costruito altrove.
  function tastoA(disposizione, strato, r, i) {
    const riga = righe(disposizione, strato)[Number(r)];
    const k = riga && riga[Number(i)];
    return k || null;
  }

  // ── La posizione ────────────────────────────────────────────────────────
  // La posa salvata è relativa all'area della finestra madre: { x, y } dall'angolo in alto a sinistra. Si tiene tutta
  // dentro l'area, così la tastiera non si perde mai fuori dalla finestra. Senza posa sta in basso al centro, ma non
  // sopra il campo in cui si scrive (`evita`, nell'area): lì va appena sopra, o sotto, o in cima.
  const sovrappone = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  function dentro(posa, area, dim, evita = null) {
    const a = area || { x: 0, y: 0, width: 0, height: 0 };
    const w = Math.min(dim.width, Math.max(1, a.width));
    const h = Math.min(dim.height, Math.max(1, a.height));
    const p = posa && Number.isFinite(posa.x) && Number.isFinite(posa.y) ? posa : null;
    const x = p ? p.x : Math.round((a.width - w) / 2);
    let y = p ? p.y : a.height - h - 16;
    const e = evita && [evita.x, evita.y, evita.width, evita.height].every(Number.isFinite) ? evita : null;
    if (!p && e && sovrappone({ x, y, width: w, height: h }, e)) {
      const sopra = e.y - h - 12;
      const sotto = e.y + e.height + 12;
      y = sopra >= 0 ? sopra : sotto + h <= a.height ? sotto : 0;
    }
    return {
      x: Math.round(Math.min(Math.max(0, x), Math.max(0, a.width - w))),
      y: Math.round(Math.min(Math.max(0, y), Math.max(0, a.height - h))),
      width: Math.round(w),
      height: Math.round(h),
    };
  }

  global.SN_TASTIERA_SCHERMO = {
    DISPOSIZIONI, NOMI_DISPOSIZIONE, TASTO, DIMENSIONI, NOMI_DIMENSIONE, OPACITA, OPACITA_MENU, DEFAULT, RIGHE, RIPETI,
    TESTATA, BORDO, SPAZIO,
    opzioni, dimensioneDi, disposizioneEffettiva, righe, larghezzaInTasti, misura, tastoPerLarghezza, carattere, codiceDi,
    premi, siRipete, tastoA, dentro,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
