// I numeri che l'utente legge, in italiano: importi, dimensioni, durate e percentuali, col punto delle migliaia e la
// virgola dei decimali. Nessun numero mostrato si scrive a mano con toFixed: lo controlla tests/unit/numeriAMano.test.mjs.

(function (global) {
  'use strict';

  const formati = new Map();
  function formato(min, max) {
    const chiave = `${min}:${max}`;
    let f = formati.get(chiave);
    if (!f) {
      f = new Intl.NumberFormat('it-IT', { useGrouping: true, minimumFractionDigits: min, maximumFractionDigits: max });
      formati.set(chiave, f);
    }
    return f;
  }

  // `decimali` un numero li fissa («1.234,50»); { min, max } lascia cadere gli zeri in fondo oltre il minimo.
  function cifra(n, decimali = 0) {
    const x = typeof n === 'number' ? n : (n == null || n === '' ? NaN : Number(n));
    if (!Number.isFinite(x)) return '—';
    const d = decimali && typeof decimali === 'object' ? decimali : { min: decimali, max: decimali };
    const max = Math.max(0, Math.min(20, Math.floor(Number(d.max) || 0)));
    const min = Math.max(0, Math.min(max, Math.floor(Number(d.min) || 0)));
    // -0,00 non è un importo: un residuo appena negativo che arrotonda a zero si legge zero.
    const s = formato(min, max).format(x);
    return /^-[0,.]+$/.test(s) ? s.slice(1) : s;
  }

  const euro = (n, decimali = 2) => `${cifra(n, decimali)} €`;
  const dollari = (n, decimali = 2) => `${cifra(n, decimali)} $`;
  const percento = (n, decimali = 1) => `${cifra(n, decimali)}%`;
  const secondi = (ms, decimali = 1) => `${cifra(Number(ms) / 1000, decimali)} s`;

  const KB = 1024;
  const MB = KB * 1024;
  const GB = MB * 1024;
  // Per eccesso dove la cifra si confronta con un tetto: un file appena sopra i 4 MB non deve leggersi «4,0 MB».
  function byte(n, { perEccesso = false } = {}) {
    const x = Math.max(0, Number(n) || 0);
    const giro = (v, d) => (perEccesso ? Math.ceil(v * 10 ** d) / 10 ** d : v);
    if (x < KB) return `${cifra(perEccesso ? Math.ceil(x) : Math.round(x))} B`;
    if (x < MB) return `${cifra(giro(x / KB, 0), 0)} KB`;
    if (x < GB) return `${cifra(giro(x / MB, 1), 1)} MB`;
    return `${cifra(giro(x / GB, 2), 2)} GB`;
  }

  // Il verso opposto, per chi legge un numero scritto: «1.500» o «12'000» interi, NaN se il testo non è fatto di migliaia.
  // Un primo gruppo che comincia per zero non è mai migliaia: «0.500» è mezzo, e chi chiama lo legge da decimale (#1261.1).
  function migliaia(testo) {
    const t = String(testo == null ? '' : testo).trim();
    return /^-?[1-9]\d{0,2}([.'’]\d{3})+$/.test(t) ? Number(t.replace(/[.'’]/g, '')) : NaN;
  }

  global.SN_NUMERI = { cifra, euro, dollari, percento, secondi, byte, migliaia };
})(typeof globalThis !== 'undefined' ? globalThis : self);
