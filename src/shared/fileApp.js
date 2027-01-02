// L'app «File» (#4486), le regole senza disco né pagina: famiglie dei file, ordine dell'elenco, parole che trovano un
// nome, date e pesi come si leggono. Le usano la home (dashboard-file*.js) e il servizio (src/main/services/cartelle/).
// Regole: tests/unit/cartelleElenco.test.mjs.

(function (global) {
  'use strict';
  if (!global.SN_NUMERI && typeof require === 'function') require('./numeri.js');

  const insieme = (s) => new Set(s.split(/\s+/).filter(Boolean));
  const TIPI = {
    foto: insieme('jpg jpeg jfif png gif webp avif bmp svg ico apng heic heif tif tiff raw cr2 cr3 nef arw dng'),
    pdf: insieme('pdf'),
    doc: insieme('docx docm dotx odt ott doc rtf pages pptx ppt odp key epub'),
    foglio: insieme('xlsx xlsm xls xltx ods csv tsv numbers'),
    video: insieme('mp4 m4v webm ogv mov mkv avi wmv flv mpg mpeg 3gp mts m2ts'),
    audio: insieme('mp3 m4a aac wav flac ogg oga opus wma aiff aif mid midi amr'),
    archivio: insieme('zip 7z rar tar gz tgz bz2 xz p7m iso'),
    pagina: insieme('html htm xhtml mhtml'),
    testo: insieme(`txt md markdown log json jsonl xml yml yaml ini cfg conf toml srt vtt tex bib js mjs cjs ts tsx jsx py rb
      php java kt c h cpp hpp cs go rs swift lua pl r sql sh bash zsh bat cmd ps1 css scss less vue svelte gradle properties`),
  };
  const NOMI = {
    cartella: 'Cartella', foto: 'Foto', pdf: 'PDF', doc: 'Documento', foglio: 'Foglio di calcolo', video: 'Video', audio: 'Audio',
    archivio: 'Archivio', pagina: 'Pagina web', testo: 'Testo', programma: 'Programma', altro: 'File',
  };
  const PROGRAMMI = insieme('exe msi bat cmd com scr ps1 app dmg pkg deb rpm appimage apk jar vbs lnk url desktop');
  // Le foto che Chromium disegna da sé; per le altre si chiede una miniatura al sistema.
  const FOTO_IN_PAGINA = insieme('jpg jpeg jfif png gif webp avif bmp svg ico apng');

  function estensione(nome) {
    const s = String(nome || '');
    const i = s.lastIndexOf('.');
    return i > 0 && i < s.length - 1 ? s.slice(i + 1).toLowerCase() : '';
  }
  function famiglia(nome, cartella) {
    if (cartella) return 'cartella';
    const e = estensione(nome);
    for (const k of Object.keys(TIPI)) if (TIPI[k].has(e)) return k;
    return PROGRAMMI.has(e) ? 'programma' : 'altro';
  }
  function nomeDelTipo(v) {
    if (!v) return '';
    if (v.c) return NOMI.cartella;
    const e = estensione(v.n).toUpperCase();
    if (/^(PPTX?|ODP|KEY)$/.test(e)) return 'Presentazione';
    const f = famiglia(v.n);
    return f === 'altro' && e ? `File ${e}` : NOMI[f];
  }

  // ── L'ordine ──
  const confronta = new Intl.Collator('it', { numeric: true, sensitivity: 'base' }).compare;
  const ORDINI = { nome: 1, data: -1, peso: -1 };
  /** Le voci ordinate: cartelle prima, numeri come numeri, a parità il nome. `verso` 1 dal basso, -1 dall'alto. PURA. */
  function ordina(voci, chiave = 'nome', verso = ORDINI[chiave] || 1) {
    const val = chiave === 'data' ? (v) => v.d || 0 : chiave === 'peso' ? (v) => (v.c ? 0 : v.s || 0) : null;
    return voci.slice().sort((a, b) => (b.c ? 1 : 0) - (a.c ? 1 : 0)
      || (val ? verso * (val(a) - val(b)) : verso * confronta(a.n, b.n))
      || confronta(a.n, b.n) || (a.n < b.n ? -1 : a.n > b.n ? 1 : 0));
  }
  // Nei Download si cerca quasi sempre ciò che è appena arrivato.
  const ordineDiPartenza = (posto) => (posto === 'download' ? { k: 'data', v: -1 } : { k: 'nome', v: 1 });
  /** Miniature di partenza: le foto e i video sono più della metà dei file. PURA. */
  function prevalgonoFoto(voci) {
    let f = 0; let tot = 0;
    for (const v of voci) { if (v.c) continue; tot += 1; const t = v.t || famiglia(v.n); if (t === 'foto' || t === 'video') f += 1; }
    return tot >= 3 && f > tot / 2;
  }

  // ── Le parole che trovano un file ──
  const VUOTE = insieme(`a ad al allo alla ai agli alle all da dal dallo dalla dai dagli dalle dall di del dello della dei
    degli delle dell in nel nello nella nei negli nelle nell con su sul sullo sulla sui sugli sulle sull per tra fra il lo la
    i gli le l un uno una e ed o che chi cui non si mi ti ci vi mio mia miei mie tuo tua suo sua the of and`);
  const piega = (s) => String(s == null ? '' : s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const spezza = (s) => piega(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  /** Le parole di ciò che si sta scrivendo; [] se non bastano a cercare (meno di tre lettere in tutto). PURA. */
  function parole(scritto) {
    const q = [...new Set(spezza(scritto).filter((p) => !VUOTE.has(p)))];
    return q.join('').length < 3 || q.length > 12 ? [] : q;
  }
  // Distanza di battitura: uno scambio fra due lettere vicine («cotnratto») è un errore solo.
  function distanza(a, b, tetto) {
    if (Math.abs(a.length - b.length) > tetto) return tetto + 1;
    let pp = null;
    let p = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const r = [i];
      let min = i;
      for (let j = 1; j <= b.length; j++) {
        let v = Math.min(p[j] + 1, r[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (pp && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, pp[j - 2] + 1);
        r.push(v);
        if (v < min) min = v;
      }
      if (min > tetto) return tetto + 1;
      pp = p; p = r;
    }
    return p[b.length];
  }
  const erroriAmmessi = (q) => (/\d/.test(q) || q.length < 4 ? 0 : q.length > 6 ? 2 : 1);
  /** Quanto una parola scritta somiglia a una del nome: 0 uguale, 1 inizio, 2 in mezzo, 3 con errori, -1 no. PURA. */
  function somiglia(q, parola) {
    if (parola === q) return 0;
    if (parola.startsWith(q)) return 1;
    if (q.length >= 4 && parola.includes(q)) return 2;
    const t = erroriAmmessi(q);
    // L'inizio con errori («contrta» per «contratto») vale quanto la parola intera: si sta ancora scrivendo.
    if (!t || parola[0] !== q[0]) return -1;
    if (distanza(q, parola, t) <= t) return 3;
    return q.length >= 5 && parola.length > q.length && distanza(q, parola.slice(0, q.length), 1) <= 1 ? 3 : -1;
  }

  // ── Come si leggono ──
  const MESI = 'gen feb mar apr mag giu lug ago set ott nov dic'.split(' ');
  const due = (n) => String(n).padStart(2, '0');
  function quando(ms, adesso = Date.now()) {
    if (!(ms > 0)) return '—';
    const d = new Date(ms); const o = new Date(adesso);
    if (d.toDateString() === o.toDateString()) return `${due(d.getHours())}:${due(d.getMinutes())}`;
    return `${d.getDate()} ${MESI[d.getMonth()]}${d.getFullYear() === o.getFullYear() ? '' : ` ${d.getFullYear()}`}`;
  }
  const quandoIntero = (ms) => (ms > 0 ? `${quando(ms, 0)}, ${due(new Date(ms).getHours())}:${due(new Date(ms).getMinutes())}` : '—');
  function peso(byte) {
    if (!Number.isFinite(byte) || byte < 0) return '—';
    if (byte < 1000) return `${byte} B`;
    const u = ['KB', 'MB', 'GB', 'TB'];
    let n = byte / 1000; let i = 0;
    while (n >= 999.5 && i < u.length - 1) { n /= 1000; i += 1; }
    return `${global.SN_NUMERI.cifra(n, n < 9.95 && i > 0 ? 1 : 0)} ${u[i]}`;
  }
  const elementi = (n) => (n === 1 ? '1 elemento' : `${global.SN_NUMERI.cifra(n)} elementi`);

  // ── Il nome da proporre ──
  /** I file scelti il cui nome non dice niente e che Filo sa leggere; mai foto e video. PURA. */
  function daNominare(voci) {
    const N = global.SN_NOMI_FILE;
    if (!N) return [];
    return voci.filter((v) => v && !v.c && !v.w && !/^(foto|video|audio)$/.test(v.t || famiglia(v.n)) && N.tipoDi(v.n) && N.nomeSenzaSenso(v.n));
  }

  // ── Ciò che il messaggio in chat porta con sé ──
  const NOMI_IN_CHAT = 200;
  /** La cartella aperta e i file scelti, per il modello: pochi nomi e il totale. PURA. */
  function perLaChat({ percorso = '', voci = [], scelti = [] } = {}) {
    if (!percorso && !scelti.length) return null;
    return {
      cartella: String(percorso),
      totale: voci.length,
      nomi: voci.slice(0, NOMI_IN_CHAT).map((v) => (v.c ? `${v.n}/` : v.n)),
      scelti: scelti.slice(0, NOMI_IN_CHAT).map((v) => v.p),
      quantiScelti: scelti.length,
    };
  }

  global.SN_FILE_APP = {
    TIPI, FOTO_IN_PAGINA, ORDINI, NOMI_IN_CHAT, estensione, famiglia, nomeDelTipo, ordina, ordineDiPartenza, prevalgonoFoto,
    piega, spezza, parole, distanza, somiglia, quando, quandoIntero, peso, elementi, daNominare, perLaChat,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
