// In che forma si legge un file di testo (#3493): Markdown impaginato, tabella, voci di un JSON, log dal fondo, o il testo
// com'è. Qui il riconoscimento, le tabelle con la posizione di ogni cella, le righe di un log e i segni persi modificando.
// Logica pura. Sentinella: tests/unit/lettoreFile.test.mjs.

(function (global) {
  'use strict';

  const JSON_DEI_FILE = new Set(['json', 'jsonc', 'json5', 'webmanifest', 'geojson']);
  const TABELLE = new Set(['csv', 'tsv']);

  // ── quale forma ───────────────────────────────────────────────────────────
  // '' quando il testo com'è è l'unica. Vale prima l'estensione; un .txt si guarda dentro.
  function forma(nome, testo, lingua = 'testo') {
    const L = global.SN_LINGUAGGI_CODICE;
    const ext = L ? L.estensione(nome) : '';
    const t = String(testo || '');
    if (!t.trim()) return '';
    if (lingua === 'markdown') return 'markdown';
    if (ext === 'log') return 'log';
    if (TABELLE.has(ext)) return separatore(t, { ext }) ? 'tabella' : '';
    if (lingua === 'json') return 'voci';
    if (lingua !== 'testo') return '';
    if (sembraLog(t)) return 'log';
    const s = separatore(t, { stretto: true });
    return s ? 'tabella' : '';
  }
  const jsonLargo = (nome) => {
    const L = global.SN_LINGUAGGI_CODICE;
    const ext = L ? L.estensione(nome) : '';
    return (JSON_DEI_FILE.has(ext) && (ext === 'jsonc' || ext === 'json5')) || /^(?:tsconfig|jsconfig|settings|launch)\b.*\.json$/i.test(L ? L.nomeDi(nome) : '');
  };

  // ── tabelle ───────────────────────────────────────────────────────────────
  // I confini delle righe, a capo fra virgolette compresi: le celle si leggono solo dove servono.
  function righeTabella(testo, max = Infinity) {
    const t = String(testo);
    const out = [];
    let da = t.charCodeAt(0) === 0xfeff ? 1 : 0;
    // Le prossime virgolette si ricordano da una riga all'altra: cercarle ogni volta fino in fondo a un file che non ne ha
    // fermava la scheda per mezzo minuto.
    let v = t.indexOf('"', da);
    while (da < t.length && out.length < max) {
      let fine = t.indexOf('\n', da);
      if (fine < 0) fine = t.length;
      if (v >= 0 && v < da) v = t.indexOf('"', da);
      if (v >= 0 && v < fine) {
        let dentro = false;
        let i = da;
        for (; i < t.length; i++) {
          const c = t.charCodeAt(i);
          if (c === 34) dentro = !dentro;
          else if (c === 10 && !dentro) break;
        }
        // Virgolette mai chiuse: la riga finisce al suo a capo, se no il resto del file sarebbe una cella sola.
        if (!dentro) fine = i;
      }
      if (fine > da) out.push([da, fine]);
      da = fine + 1;
    }
    return out;
  }

  // Le celle di una riga: { da, a, v }, dove da…a è il pezzo di file (virgolette comprese) e v il valore.
  function celle(testo, [inizio, fondo], sep) {
    // Solo la riga: un separatore che nel file non c'è si cercherebbe fino in fondo, a ogni riga.
    const t = String(testo).slice(inizio, fondo);
    const a = t.length;
    const out = [];
    let i = 0;
    for (;;) {
      let fine;
      let v;
      let k = i;
      while (k < a && t[k] === ' ') k++;
      if (t[k] === '"') {
        let j = k + 1;
        for (; j < a; j++) if (t[j] === '"') { if (t[j + 1] === '"') j++; else break; }
        if (j < a) {
          v = t.slice(k + 1, j).replace(/""/g, '"');
          fine = t.indexOf(sep, j + 1);
          if (fine < 0) fine = a;
        }
      }
      if (v === undefined) {
        fine = t.indexOf(sep, i);
        if (fine < 0) fine = a;
        v = t.slice(i, fine).replace(/\r$/, '');
      }
      out.push({ da: inizio + i, a: inizio + fine, v });
      if (fine >= a) return out;
      i = fine + sep.length;
    }
  }

  // Il separatore che divide quasi tutte le prime righe nello stesso numero di celle. '' se nessuno lo fa.
  function separatore(testo, { ext = '', stretto = false } = {}) {
    const t = String(testo).slice(0, 200000);
    const righe = righeTabella(t, 60).filter(([a, b]) => t.slice(a, b).trim());
    if (!righe.length || (stretto && righe.length < 4)) return '';
    let meglio = '';
    let voto = 0;
    for (const s of ext === 'tsv' ? ['\t', ';', ',', '|'] : [';', '\t', ',', '|']) {
      const conti = righe.map((r) => celle(t, r, s).length);
      const n = {};
      for (const c of conti) n[c] = (n[c] || 0) + 1;
      const [col, volte] = Object.entries(n).sort((x, y) => y[1] - x[1])[0];
      if (Number(col) < 2) continue;
      const quota = volte / conti.length;
      if (quota < (stretto ? 1 : 0.6) || (stretto && (Number(col) < 3 || s === ','))) continue;
      const v = quota * 100 + Math.min(20, Number(col));
      if (v > voto) { voto = v; meglio = s; }
    }
    return meglio;
  }

  // «1.234,56», «3,5», «12 %», «€ 40»: null se non è un numero. Con il punto e virgola a separare, la virgola è decimale.
  function numero(v, sep = ',') {
    let s = String(v == null ? '' : v).trim().replace(/^[€$£]\s*|\s*[€$£%]$/g, '').replace(/[\s'’  ](?=\d{3}\b)/g, '');
    if (!/^[-+]?(?:\d[\d.,]*|[.,]\d+)(?:[eE][-+]?\d+)?$/.test(s)) return null;
    const p = s.lastIndexOf('.');
    const c = s.lastIndexOf(',');
    if (p >= 0 && c >= 0) s = p > c ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    else if (c >= 0) s = (s.split(',').length > 2 || (sep !== ';' && /^[-+]?\d{1,3},\d{3}$/.test(s))) ? s.replace(/,/g, '') : s.replace(',', '.');
    else if (s.split('.').length > 2) s = s.replace(/\./g, '');
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  // La prima riga dà i nomi alle colonne: tutte parole diverse, nessun numero.
  function haIntestazione(prima) {
    const v = prima.map((c) => c.v.trim());
    return v.some(Boolean) && v.every((x) => x === '' || numero(x) === null) && new Set(v.filter(Boolean)).size === v.filter(Boolean).length;
  }

  // Un buco nei dati, comunque lo scriva chi ha fatto la tabella: la riga in cima e il menu della colonna contano lo stesso.
  const manca = (v) => /^(?:|[-–—]+|n\.?\s?[ad]\.?|n\/[ad]|#n\/[ad]|nan|null|none)$/i.test(String(v).trim());

  function conti(valori, sep) {
    let n = 0; let somma = 0; let min = Infinity; let max = -Infinity; let mancanti = 0; let testi = 0;
    for (const v of valori) {
      if (/^(?:|-|—|n\/?a|nan|null|n\.d\.)$/i.test(String(v).trim())) { mancanti++; continue; }
      const x = numero(v, sep);
      if (x === null) { testi++; continue; }
      n++; somma += x; if (x < min) min = x; if (x > max) max = x;
    }
    // Una colonna di numeri con qualche parola resta di numeri: le parole si contano a parte.
    const numerica = n > 0 && n >= testi * 3;
    return { numerica, n, media: numerica ? somma / n : null, min: numerica ? min : null, max: numerica ? max : null, mancanti, testi };
  }

  // Il pezzo di file per un valore nuovo: fra virgolette se serve, o se c'era già.
  function scriviCella(valore, sep, eraScritto = '') {
    const v = String(valore);
    const serve = v.includes(sep) || /["\n\r]/.test(v) || /^\s*"/.test(eraScritto) || (v !== '' && v.trim() !== v);
    return serve ? `"${v.replace(/"/g, '""')}"` : v;
  }

  // ── log ───────────────────────────────────────────────────────────────────
  const ERRORE = /\b(?:error|err|errore|errori|fatal|fatale|critical|crit|severe|panic|emerg|alert|exception|traceback|failed|failure|fallit[oa])\b/i;
  const NIENTE_ERRORE = /\b(?:0|no|zero|nessun)\s+(?:error[ei]?|errors|failures?)\b|\berrors?\s*[:=]\s*0\b/i;
  const AVVISO = /\b(?:warn|warning|avviso|attenzione|deprecated)\b/i;
  const livello = (riga) => (ERRORE.test(riga) && !NIENTE_ERRORE.test(riga) ? 'errore' : AVVISO.test(riga) ? 'avviso' : '');

  const MESI = { jan: 0, gen: 0, feb: 1, mar: 2, apr: 3, may: 4, mag: 4, jun: 5, giu: 5, jul: 6, lug: 6, aug: 7, ago: 7, sep: 8, set: 8, oct: 9, ott: 9, nov: 10, dec: 11, dic: 11 };
  const ORA = '(\\d{1,2}):(\\d{2})(?::(\\d{2}))?';
  const DATE = [
    [new RegExp(`(\\d{4})[-/.](\\d{2})[-/.](\\d{2})[T _]+${ORA}`), (m) => [m[1], m[2] - 1, m[3], m[4], m[5], m[6]]],
    [new RegExp(`(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{4})[ ,T-]+${ORA}`), (m) => [m[3], m[2] - 1, m[1], m[4], m[5], m[6]]],
    [new RegExp(`(\\d{1,2})/([A-Za-z]{3})/(\\d{4}):${ORA}`), (m) => [m[3], MESI[m[2].toLowerCase()], m[1], m[4], m[5], m[6]]],
    [new RegExp(`\\b([A-Za-z]{3}) +(\\d{1,2}) ${ORA}`), (m, anno) => [anno, MESI[m[1].toLowerCase()], m[2], m[3], m[4], m[5]]],
  ];
  // L'istante scritto all'inizio di una riga, in millisecondi locali; null se non c'è. `anno`: per i log che non lo scrivono.
  function quando(riga, anno = new Date().getFullYear()) {
    const s = String(riga).slice(0, 80);
    for (const [re, pezzi] of DATE) {
      const m = re.exec(s);
      if (!m) continue;
      const [a, me, g, h, mi, se] = pezzi(m, anno).map((x) => Number(x || 0));
      const t = new Date(a, me, g, h, mi, se).getTime();
      if (Number.isFinite(t) && me >= 0 && me < 12 && g <= 31) return t;
    }
    return null;
  }

  function sembraLog(testo) {
    const righe = String(testo).slice(0, 40000).split('\n').filter((r) => r.trim()).slice(0, 60);
    if (righe.length < 5) return false;
    return righe.filter((r) => quando(r) !== null).length / righe.length >= 0.7;
  }

  // Ciò che di un log si conta senza un modello.
  function riassuntoLog(righe) {
    let errori = 0; let avvisi = 0; let primo = null; let ultimo = null; let ultimoErrore = -1;
    for (let i = 0; i < righe.length; i++) {
      const l = livello(righe[i]);
      if (l === 'errore') { errori++; ultimoErrore = i; } else if (l === 'avviso') avvisi++;
    }
    for (let i = 0; i < Math.min(righe.length, 200) && primo === null; i++) primo = quando(righe[i]);
    for (let i = righe.length - 1; i >= Math.max(0, righe.length - 200) && ultimo === null; i--) ultimo = quando(righe[i]);
    return { righe: righe.length, errori, avvisi, primo, ultimo, ultimoErrore };
  }

  // ── un segno perso modificando una riga ───────────────────────────────────
  // Lo scheletro di una riga: stringhe e parole diventano un segno, la punteggiatura resta. Due righe con lo stesso
  // scheletro differiscono solo nei valori.
  function scheletro(riga) {
    let out = '';
    const r = String(riga);
    for (let i = 0; i < r.length;) {
      const c = r[i];
      if (c === '"' || c === "'" || c === '`') {
        let j = i + 1;
        while (j < r.length && r[j] !== c) j += r[j] === '\\' ? 2 : 1;
        if (j >= r.length) return `${out}${c}?`;
        out += 'S';
        i = j + 1;
      } else if (/\s/.test(c)) i++;
      else if (/[\p{L}\p{N}_$.@%*-]/u.test(c)) {
        while (i < r.length && /[\p{L}\p{N}_$.@%*-]/u.test(r[i])) i++;
        out += 'W';
      } else { out += c; i++; }
    }
    return out;
  }
  const NOMI_SEGNO = { '"': 'le virgolette', "'": 'l\'apice', '`': 'l\'apice', ',': 'la virgola', ';': 'il punto e virgola', ')': 'la parentesi', '(': 'la parentesi', ']': 'la parentesi quadra', '[': 'la parentesi quadra', '}': 'la parentesi graffa', '{': 'la parentesi graffa', ':': 'i due punti', '=': 'l\'uguale', '>': 'il segno maggiore', '<': 'il segno minore' };
  const SENZA_PUNTO_E_VIRGOLA = new Set(['javascript', 'typescript', 'go', 'kotlin', 'swift', 'python', 'ruby', 'r', 'lua', 'shell', 'powershell', 'scala', 'dart']);
  const COL_GUASTO = new Set(['testo', 'markdown', 'batch', 'json']);

  function inComune(a, b) {
    const max = Math.min(a.length, b.length);
    let i = 0;
    while (i < max && a[i] === b[i]) i++;
    let j = 0;
    while (j < max - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    return i + j;
  }

  // Fra la riga com'era e com'è manca un solo segno: { riga, correzione: { da, a, con, nome } | null }, o null.
  function segnoPerso(prima, dopo, lingua) {
    if (COL_GUASTO.has(lingua) || prima === dopo) return null;
    const cambi = global.SN_CAMBI_RIGHE.cambi(prima, dopo);
    if (cambi.length > 40) return null;
    const righe = String(dopo).split('\n');
    for (const c of cambi) {
      if (c.prima.length !== c.dopo.length || c.prima.length > 20) continue;
      for (let i = 0; i < c.dopo.length; i++) {
        const era = scheletro(c.prima[i]);
        const ora = scheletro(c.dopo[i]);
        if (era === ora || era.endsWith('?')) continue;
        const riga = c.riga + i;
        const testo = c.dopo[i];
        const inizio = righe.slice(0, riga - 1).reduce((n, r) => n + r.length + 1, 0);
        if (testo.length <= 600) {
          for (const segno of ['"', "'", '`', ')', ']', '}', '(', '[', '{', ',', ':', '=', '>', '<', ';']) {
            if (!era.includes(segno) && !(era.includes('S') && ora.endsWith('?') && ora.includes(segno))) continue;
            if (segno === ';' && SENZA_PUNTO_E_VIRGOLA.has(lingua)) continue;
            // Di solito più di un posto torna: vale quello che lascia la riga più simile a com'era.
            let k = -1;
            let meglio = -1;
            for (let p = testo.length; p >= 0; p--) {
              const prova = testo.slice(0, p) + segno + testo.slice(p);
              if (scheletro(prova) !== era) continue;
              const quanto = inComune(prova, c.prima[i]);
              if (quanto > meglio) { meglio = quanto; k = p; }
            }
            if (k >= 0) {
              return { riga, correzione: { da: inizio + k, a: inizio + k, con: segno, nome: `Rimetti ${NOMI_SEGNO[segno]} alla riga ${riga}` } };
            }
          }
        }
        if (ora.endsWith('?')) return { riga, correzione: null };
      }
    }
    return null;
  }

  // Il file non è più valido, o il modo per rimetterlo a posto. `prima`: com'era all'apertura. null: niente da dire.
  function guasto({ nome = '', lingua = 'testo', prima = '', testo = '' }) {
    if (lingua === 'json') return global.SN_JSON_POSTI.guasto(testo, { largo: jsonLargo(nome) });
    return segnoPerso(prima, testo, lingua);
  }

  global.SN_FORME_FILE = Object.freeze({
    forma, jsonLargo, righeTabella, celle, separatore, numero, haIntestazione, conti, scriviCella,
    livello, quando, sembraLog, riassuntoLog, guasto, segnoPerso,
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_FORME_FILE;
})(typeof globalThis !== 'undefined' ? globalThis : this);
