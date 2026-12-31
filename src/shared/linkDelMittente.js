// Il collegamento che porta un codice letto solo a chi l'ha mandato: scritto tale e quale nello stesso messaggio del
// codice. La porta delle uscite (urlExfil.js) lo lascia aprire; un indirizzo che cambia di un carattere resta fermo.
// Prove: tests/unit/usciteDopoUnCodice.test.mjs.
(function (global) {
  'use strict';

  // Una pagina che elenca un collegamento per ogni codice possibile ne avrebbe sempre uno «giusto»: oltre questi numeri
  // non è un messaggio che manda un codice.
  const MAX_CODICI = 20;
  const MAX_LINK_IN_MEZZO = 20;
  const DISTANZA = 4000;
  const LINK = /https?:\/\/[^\s<>"'`]+/gi;
  // Dove comincia un altro messaggio: le righe di testa di una mail e i segni di un inoltro.
  const ALTRO_MESSAGGIO = /^[>\s*]*(?:da|mittente|inviato(?: da)?|from|sender|sent|de|von|gesendet|envoyé)\s*:|^[>\s]*-{3,}\s*(?:messaggio|original|forwarded|inoltr)/im;

  function collegamentiDi(testo) {
    const out = [];
    for (const m of testo.matchAll(LINK)) {
      const forme = new Set([m[0]]);
      // La punteggiatura della frase attaccata in fondo, e la parentesi di un collegamento in markdown.
      for (let v = m[0], n = 0; n < 6 && /[).,;:!?\]»*_]$/.test(v); n++) { v = v.slice(0, -1); forme.add(v); }
      if (testo.slice(m.index - 2, m.index) === '](') forme.add(m[0].split(')')[0]);
      out.push({ da: m.index, a: m.index + m[0].length, forme });
    }
    return out;
  }

  // I segreti di `testo` che `url` può riportare a chi l'ha scritto. `contiene(x, dove)`: la porta sa riconoscere un valore.
  function portaSolo(url, testo, { trovati, contiene, collegamenti = null }) {
    if (!url || !/^https?:\/\//i.test(url) || !Array.isArray(trovati) || trovati.saturo || trovati.length > MAX_CODICI) return [];
    const link = collegamenti || collegamentiDi(testo);
    const suoi = link.filter((l) => l.forme.has(url));
    if (!suoi.length) return [];
    return trovati.filter((x) => x && x.valore && contiene(x, url)).filter((x) => {
      const fuori = posizioni(x.valore, testo).filter((p) => !link.some((l) => p >= l.da && p < l.a));
      // Il codice sta solo nei collegamenti: chi li ha scritti lo sapeva già.
      if (!fuori.length) return true;
      return fuori.some((p) => suoi.some((l) => {
        const [da, a] = p < l.da ? [p, l.da] : [l.a, p];
        return a - da <= DISTANZA && !ALTRO_MESSAGGIO.test(testo.slice(da, a))
          && link.filter((y) => y.da >= da && y.a <= a).length <= MAX_LINK_IN_MEZZO;
      }));
    });
  }

  function posizioni(valore, testo) {
    const chars = String(valore).replace(/[^\p{L}\p{N}]/gu, '');
    if (!chars) return [];
    const re = new RegExp([...chars].join('[^\\p{L}\\p{N}\\n]{0,3}'), 'giu');
    return [...testo.matchAll(re)].map((m) => m.index);
  }

  // Tutti i collegamenti di un testo che riportano un suo segreto a chi l'ha scritto: `[{ url, valori }]`.
  function daRicordare(testo, { trovati, contiene }) {
    if (!Array.isArray(trovati) || !trovati.length || trovati.saturo || trovati.length > MAX_CODICI) return [];
    const collegamenti = collegamentiDi(testo);
    const nudo = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const cercati = trovati.map((x) => nudo(x.valore)).filter(Boolean);
    const out = new Map();
    for (const l of collegamenti) {
      const intero = nudo(testo.slice(l.da, l.a));
      if (!cercati.some((v) => intero.includes(v))) continue;
      for (const url of l.forme) {
        if (out.has(url)) continue;
        const valori = portaSolo(url, testo, { trovati, contiene, collegamenti });
        if (valori.length) out.set(url, valori.map((x) => x.valore));
      }
    }
    return [...out].map(([url, valori]) => ({ url, valori }));
  }

  // Il collegamento vero di un testo che, coi suoi dati riservati tolti, è quello che scrive il modello. Due che da lui si
  // leggono uguali non si distinguono: nessuno dei due.
  function riempito(url, testo, valori, segnaposto) {
    const ordinati = [...new Set(valori)].sort((a, b) => b.length - a.length);
    const buoni = new Set();
    for (const l of collegamentiDi(testo)) {
      for (const forma of l.forme) {
        const tolto = ordinati.reduce((s, v) => s.split(v).join(segnaposto), forma);
        if (tolto !== forma && tolto === url) buoni.add(forma);
      }
    }
    return buoni.size === 1 ? [...buoni][0] : '';
  }

  // ── Quali testi letti sono un messaggio di qualcun altro ─────────────────
  // Una pagina del web lo è sempre. Un file, una finestra o l'uscita di un comando può averli scritti Filo stesso, un
  // comando alla volta: valgono solo se prima nel compito nessun comando e nessun gesto li ha potuti preparare.
  const SOLA_LETTURA = /^\s*(?:cat|type|gc|get-content|head|tail|more)\s+[\p{L}\p{N} ._~:\\/'"-]+$/iu;
  const DI_QUI = new Set(['LEGGI_DOCUMENTO', 'VEDI_SCHERMO', 'USA_COMPUTER']);
  const comando = (a) => String(a.comando ?? a.command ?? a.cmd ?? '');

  // Un comando dell'assistente che può aver scritto un file o mosso un programma, e non solo stampato quello che c'era.
  const prepara = (a) => String(a.type || '').toUpperCase() === 'ESEGUI_COMANDO' && !SOLA_LETTURA.test(comando(a));

  // `preparabile`: un comando o un gesto c'è già stato prima di queste azioni, in un'altra conversazione (lo sa il main).
  function messaggiLetti(azioni, preparabile = false) {
    const X = global.SN_URL_EXFIL;
    const out = [];
    for (const a of Array.isArray(azioni) ? azioni : []) {
      if (!a || !a._output) continue;
      const tipo = String(a.type || '').toUpperCase();
      for (const x of Array.isArray(a._output.daFuori) ? a._output.daFuori : []) {
        if (x && typeof x.testo === 'string' && String(x.fonte || '').startsWith(`${X.FONTI_DI_PAGINA.conSito} `)) out.push(x.testo);
      }
      const soloLetto = tipo === 'ESEGUI_COMANDO' && !prepara(a);
      const web = tipo === 'LEGGI_PAGINA' && /^https?:/i.test(String(a._output.url || ''));
      if (web || (!preparabile && !a._output.fatto && (DI_QUI.has(tipo) || soloLetto))) {
        out.push(...X.contestoDaAzioni([{ ...a, _output: { ...a._output, daFuori: undefined } }]).esterni.map((e) => e.testo));
      }
      // Guardare una finestra non prepara niente; un gesto fatto sì, e la sua schermata viene dopo il gesto.
      if (prepara(a) || (tipo === 'USA_COMPUTER' && a._output.fatto)) preparabile = true;
    }
    return out;
  }

  const APRONO = new Set(['NAVIGA', 'LEGGI_PAGINA', 'SALVA_PER_DOPO']);
  const contienePer = ({ esce, formeDi }) => (x, dove) => esce(x.valore, x.regola, formeDi(dove), true);

  // Quali valori l'indirizzo da aprire riporta solo a chi li ha mandati (D-24): funzione x → sì o no. `porta` = `{ esce,
  // formeDi }`, come la porta riconosce un valore. Scritto anche fuori dall'indirizzo, in un altro campo, resta un'uscita.
  function riportati(tipo, action, uscente, { azioni, pagina, letti, collegamenti, preparabile }, porta) {
    const url = APRONO.has(tipo) ? (global.SN_ACTION_LEVELS ? global.SN_ACTION_LEVELS.indirizzoDi(action) : String(action.url || '')) : '';
    if (!/^https?:\/\//i.test(url)) return () => false;
    let suoi = null;
    const calcola = () => {
      const testi = messaggiLetti(azioni, preparabile);
      if (pagina && pagina.host && typeof pagina.testo === 'string') testi.push(pagina.testo);
      const ricordati = collegamenti && typeof collegamenti.get === 'function' ? collegamenti.get(url) || [] : [];
      const altrove = porta.formeDi(uscente.split(url).join('\n'));
      // Un codice riconosciuto altrove (riempiRiservati.js) può non avere, qui, la forma che segretiNelTesto cerca.
      const trovatiIn = (t) => {
        const suoiDelTesto = global.SN_GUARDIANO_STATICO.segretiNelTesto(t);
        const gia = new Set(suoiDelTesto.map((x) => x.valore));
        for (const x of Array.isArray(letti) ? letti : []) if (x && x.valore && !gia.has(x.valore) && t.includes(x.valore)) { gia.add(x.valore); suoiDelTesto.push(x); }
        return suoiDelTesto;
      };
      const contiene = contienePer(porta);
      const valori = testi.filter((t) => t.includes(url)).flatMap((t) => portaSolo(url, t, { trovati: trovatiIn(t), contiene }).map((x) => x.valore));
      return new Set([...valori, ...ricordati].filter((v) => !porta.esce(v, 'codice', altrove, true)).map((v) => v.toLowerCase()));
    };
    return (x) => { if (!suoi) suoi = calcola(); return suoi.has(String(x.valore).toLowerCase()); };
  }

  // I collegamenti di un messaggio da ricordare fra una conversazione e l'altra: `[{ url, valori }]`.
  function collegamentiDaRicordare(testo, porta) {
    const G = global.SN_GUARDIANO_STATICO;
    if (!G || typeof testo !== 'string' || !/https?:\/\//i.test(testo)) return [];
    return daRicordare(testo, { trovati: G.segretiNelTesto(testo), contiene: contienePer(porta) });
  }

  global.SN_LINK_DEL_MITTENTE = { riempito, riportati, collegamentiDaRicordare, messaggiLetti, prepara };
})(typeof globalThis !== 'undefined' ? globalThis : self);
