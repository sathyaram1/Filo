// Il limite di peso e i formati che un sito scrive accanto al suo campo per caricare file (#3489). Lo legge il codice e non
// un modello: è un numero con la sua unità, serve prima che la foto si veda, e il testo della pagina non esce dal computer.

(function (global) {
  'use strict';

  // 1 MB vale 1.000.000 di byte: chi conta a 1024 ne accetta di più, e la foto passa in tutti e due i casi.
  const UNITA = { b: 1, k: 1e3, m: 1e6, g: 1e9 };
  const PESO = /(\d{1,3}(?:[.,]\d{3})+|\d{1,6}(?:[.,]\d{1,2})?)\s*(k(?:i?b|o|byte)?|m(?:i?b|o|ega(?:byte|s)?)|g(?:i?b|o|iga(?:byte|s)?)|bytes?)(?![\p{L}\d])/giu;
  const TETTO = /mass|max|máx|limit|fino a|al più|entro|sotto (?:i|gli)|non (?:super|oltre)|super(?:a |ano|ar|at|ior)|ecced|oltrepass|consentit|ammess|accett|allowed|permitted|inferior|minori? di|meno di|up to|at most|no (?:more|larger|bigger) than|less than|smaller than|under|below|exceed|jusqu|moins de|hasta|menos de|até|höchst|bis zu|weniger als/i;
  // «Minimo 200 KB» è un altro limite; «in tutto 20 MB» riguarda l'insieme dei file, non questo.
  const INSIEME = 'total|compless|in tutto|insieme|combined|all files|gesamt';
  const ALTRO = new RegExp(`minim|\\bmin\\b|almeno|at least|mindest|(?<!non )dev\\w+ (?:essere|avere)[^,;]{0,30}superior|${INSIEME}`, 'i');
  const ALTRO_DOPO = new RegExp(`^ ?(?:in |nel |per )?(?:${INSIEME})`, 'i');
  // «3 MB per file», «JPG o PNG, 3 MB»: un limite detto senza la parola.
  const PER_FILE = /^ ?(?:(?:per|a|\/|al|each|pro) ?(?:(?:ogni|singol[oa]) )?(?:file|foto|immagin|allegat|image|photo|picture|datei)|ciascun|cadaun|each|l['’]un)/i;
  const DOPO_I_FORMATI = /(?<!\w\.)\b(?:jpe?g|png|webp|gif|heic|pdf)\b[ ,:–-]*$/i;
  // `foto.jpg` è il nome di un file scelto, non un formato ammesso.
  const FORMATI = [['image/jpeg', /(?<!\w\.)(?:jpe?g|jfif)/i], ['image/png', /(?<!\w\.)png/i], ['image/webp', /(?<!\w\.)webp/i]];
  const ALTRI_FORMATI = /gif|bmp|tiff?|heic|avif|svg|pdf|docx?/i;
  const PARLA_DI_FORMATI = /format|tipi|estension|accett|ammess|consentit|support|allowed|accept|file type|solo|only|nur|types?/i;

  function numero(t) {
    const s = /^\d{1,3}(?:[.,]\d{3})+$/.test(t) ? t.replace(/[.,]/g, '') : t.replace(',', '.');
    return Number(s);
  }

  // I pesi massimi scritti in un testo, in byte.
  function pesi(testo) {
    const s = String(testo || '').replace(/\s+/g, ' ');
    const out = [];
    let fine = 0;
    for (const m of s.matchAll(PESO)) {
      const prima = s.slice(Math.max(fine, m.index - 60), m.index);
      const dopo = s.slice(m.index + m[0].length, m.index + m[0].length + 24).split(/[.;(]/)[0];
      fine = m.index + m[0].length;
      const v = Math.round(numero(m[1]) * UNITA[m[2][0].toLowerCase()]);
      const detto = TETTO.test(prima) || TETTO.test(dopo) || PER_FILE.test(dopo) || (DOPO_I_FORMATI.test(prima) && FORMATI.some(([, re]) => re.test(prima)));
      if (!detto || ALTRO_DOPO.test(dopo)) continue;
      if (ALTRO.test(prima.split(/[.;]/).pop()) || !(v >= 5e3) || v > 5e9) continue;
      out.push(v);
    }
    return out;
  }

  // I formati di immagine che il campo accetta, dai tipi dichiarati o dal testo; [] = non lo dice (vanno bene tutti);
  // null = il campo non prende immagini.
  function formatiDaAccept(accept) {
    const a = String(accept || '').trim();
    if (!a || /image\/\*|\*\/\*|^\*$/.test(a)) return [];
    const si = FORMATI.filter(([, re]) => re.test(a)).map(([id]) => id);
    return si.length ? si : /image\//i.test(a) ? [] : null;
  }
  function formatiDalTesto(testo) {
    const s = String(testo || '').replace(/\s+/g, ' ');
    for (const frase of s.split(/(?<!\b(?:es|max|min))[.;!?](?=\s)|\n/i)) {
      if (frase.length > 160 && !PARLA_DI_FORMATI.test(frase) && !ALTRI_FORMATI.test(frase)) continue;
      const si = FORMATI.filter(([, re]) => re.test(frase)).map(([id]) => id);
      if (si.length) return si;
    }
    return [];
  }

  // `campi`: [{ accept, vicini: [testi, dal più vicino], massimo (MAX_FILE_SIZE) }]; `pagina`: il testo intero.
  function daCampi(campi, pagina = '') {
    let formati = null;
    for (const c of Array.isArray(campi) ? campi : []) {
      const dichiarati = formatiDaAccept(c && c.accept);
      if (dichiarati === null) continue;
      const vicini = Array.isArray(c.vicini) ? c.vicini : [];
      let max = Number(c.massimo) >= 5e3 ? Number(c.massimo) : 0;
      let suoi = dichiarati;
      for (const t of vicini) {
        if (!max) { const p = pesi(t); if (p.length) max = Math.min(...p); }
        if (!suoi.length) suoi = formatiDalTesto(t);
        if (max && suoi.length) break;
      }
      if (max) return { maxByte: max, formati: suoi };
      if (!formati || !formati.length) formati = suoi;
    }
    if (!formati) return null;
    // Il limite può stare lontano dal campo (le istruzioni in cima, l'errore appena comparso): vale se la frase parla di file.
    const dette = String(pagina || '').split(/\n+/).filter((r) => r.length < 600 && /file|foto|immagin|allegat|document|upload|image|photo|picture|attach|datei|fichier|archivo/i.test(r));
    const p = dette.flatMap(pesi);
    return { maxByte: p.length ? Math.min(...p) : 0, formati: formati.length ? formati : (dette.map(formatiDalTesto).find((f) => f.length) || []) };
  }

  global.SN_LIMITE_FILE = Object.freeze({ pesi, formatiDaAccept, formatiDalTesto, daCampi });
})(typeof globalThis !== 'undefined' ? globalThis : this);
