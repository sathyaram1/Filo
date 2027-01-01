// La memoria della posta (#535): per ogni mail letta chi la manda, quando, l'oggetto, un riassunto e i fatti con
// la loro provenienza. Fatti sul mondo scritti da altri, mai regole per Filo: niente di qui diventa una lezione.
// Logica pura; il disco è di src/main/services/postaArchivio.js. Sentinella: tests/unit/postaMemoria.test.mjs.

(function (global) {
  'use strict';

  const TIPI_FATTO = Object.freeze(['data', 'scadenza', 'importo', 'luogo', 'altro']);
  const RIASSUNTO_MAX = 400;
  const FATTO_MAX = 300;
  const FATTI_MAX = 12;
  const OGGETTO_MAX = 300;
  const SEZIONE_MAX = 16000;

  const testo = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
  const riga = (v, max) => {
    const t = testo(v).replace(/\s+/g, ' ').trim();
    return t.length > max ? `${t.slice(0, max - 1)}…` : t;
  };
  const isoValida = (s) => typeof s === 'string' && s.length >= 10 && !Number.isNaN(Date.parse(s));

  function indirizzoValido(v) {
    const t = testo(v).trim().toLowerCase();
    return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(t) ? t : '';
  }

  // «Mario Rossi <mario@x.it>», {indirizzo, nome} o il solo indirizzo: chi legge la scheda non sempre ha i due pezzi.
  function mittente(v) {
    if (v && typeof v === 'object') {
      return { indirizzo: indirizzoValido(v.indirizzo), nome: riga(v.nome, 120) };
    }
    const t = testo(v).trim();
    const m = t.match(/^(.*?)<([^<>]+)>\s*$/);
    if (m) return { indirizzo: indirizzoValido(m[2]), nome: riga(m[1].replace(/^["'\s]+|["'\s]+$/g, ''), 120) };
    return { indirizzo: indirizzoValido(t), nome: indirizzoValido(t) ? '' : riga(t, 120) };
  }

  // I campi che dicono DI QUALE mail si parla vengono dalla mail, mai dal modello che l'ha letta.
  function daMail(mail) {
    const m = mail || {};
    return {
      id: riga(m.id, 200),
      da: mittente(m.da ?? m.mittente),
      data: isoValida(testo(m.data)) ? new Date(Date.parse(m.data)).toISOString() : '',
      oggetto: riga(m.oggetto, OGGETTO_MAX),
    };
  }

  function fatto(f) {
    if (!f || typeof f !== 'object') {
      const t = riga(f, FATTO_MAX);
      return t ? { tipo: 'altro', testo: t, quando: '' } : null;
    }
    const t = riga(f.testo, FATTO_MAX);
    if (!t) return null;
    const tipo = TIPI_FATTO.includes(testo(f.tipo).toLowerCase()) ? testo(f.tipo).toLowerCase() : 'altro';
    const quando = isoValida(testo(f.quando)) ? testo(f.quando).trim().slice(0, 40) : '';
    return { tipo, testo: t, quando };
  }

  // `risposta` è quello che il compito ha estratto: riassunto e fatti. Il resto lo mette il motore.
  function voce(mail, risposta, ora = Date.now()) {
    const r = risposta && typeof risposta === 'object' ? risposta : {};
    const fatti = (Array.isArray(r.fatti) ? r.fatti : []).map(fatto).filter(Boolean).slice(0, FATTI_MAX);
    return { ...daMail(mail), riassunto: riga(r.riassunto, RIASSUNTO_MAX), fatti, letta: new Date(ora).toISOString() };
  }

  const tempo = (v) => (v && v.data ? Date.parse(v.data) : 0) || 0;
  const piuRecenti = (a, b) => tempo(b) - tempo(a);

  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const NOMI_MESE = { gen: 0, jan: 0, feb: 1, mar: 2, apr: 3, mag: 4, may: 4, giu: 5, jun: 5, lug: 6, jul: 6, ago: 7, aug: 7, set: 8, sep: 8, ott: 9, oct: 9, nov: 10, dic: 11, dec: 11 };

  // La data come la scrive Gmail, in italiano o in inglese: «ven 3 ott 2026, 10:12», «Oct 3, 2026, 10:12 AM»,
  // «3/10/26, 10:12», «3 ott», «10:12». '' se non si riconosce: una data inventata sarebbe una provenienza falsa.
  function dataGmail(scritta, ora = Date.now()) {
    const t = testo(scritta).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!t) return '';
    const oggi = new Date(ora);
    const h = t.match(/\b(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*(am|pm)?\b/);
    let ore = h ? Number(h[1]) : 0;
    if (h && h[3]) ore = (ore % 12) + (h[3] === 'pm' ? 12 : 0);
    const minuti = h ? Number(h[2]) : 0;
    const senzaOra = h ? t.replace(h[0], ' ') : t;
    let g; let m; let a;
    const nomi = `(${Object.keys(NOMI_MESE).join('|')})[a-z]*\\.?`;
    let x = senzaOra.match(new RegExp(`\\b(\\d{1,2}) ${nomi}(?: (\\d{4}))?`));
    if (x) [g, m, a] = [Number(x[1]), NOMI_MESE[x[2]], x[3]];
    else {
      x = senzaOra.match(new RegExp(`\\b${nomi} (\\d{1,2})\\b(?:,? (\\d{4}))?`));
      if (x) [g, m, a] = [Number(x[2]), NOMI_MESE[x[1]], x[3]];
      else {
        x = senzaOra.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
        // Con AM e PM la data è all'americana: prima il mese.
        if (x) [g, m, a] = h && h[3] ? [Number(x[2]), Number(x[1]) - 1, x[3]] : [Number(x[1]), Number(x[2]) - 1, x[3]];
        else if (h) [g, m, a] = [oggi.getDate(), oggi.getMonth(), String(oggi.getFullYear())];
      }
    }
    if (!g || m === undefined || m > 11 || g > 31 || ore > 23 || minuti > 59) return '';
    let anno = a ? Number(a) : oggi.getFullYear();
    if (anno < 100) anno += 2000;
    let d = new Date(anno, m, g, ore, minuti);
    // Senza l'anno Gmail intende gli ultimi dodici mesi.
    if (!a && d.getTime() > ora + 86400e3) d = new Date(anno - 1, m, g, ore, minuti);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString();
  }

  function giorno(iso) {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return '';
    const d = new Date(t);
    return `${d.getDate()} ${MESI[d.getMonth()]} ${d.getFullYear()}`;
  }

  function chi(v) {
    const da = (v && v.da) || {};
    return da.indirizzo || da.nome || 'mittente sconosciuto';
  }

  function provenienza(v) {
    const g = giorno(v && v.data);
    return g ? `da una mail di ${chi(v)} del ${g}` : `da una mail di ${chi(v)}`;
  }

  const VUOTE = new Set(('il lo la i gli le un uno una di a da in con su per tra fra e ed o che chi cosa come dove quando '
    + 'quale quali ho hai ha abbiamo hanno mi ti ci si vi del dello della dei degli delle al allo alla ai agli alle dal '
    + 'dalla dai nel nella nei nelle sul sulla sui sono sei era mio mia miei mie tuo tua non piu gia ancora the of to and')
    .split(' '));

  function radici(t) {
    return testo(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .split(/[^a-z0-9@.]+/).map((p) => p.replace(/^\.+|\.+$/g, ''))
      .filter((p) => p.length >= 3 && !VUOTE.has(p))
      .map((p) => (p.includes('@') ? p : p.slice(0, Math.max(3, Math.min(p.length - 1, 6)))));
  }

  // Le radici di una voce si calcolano una volta: chi cerca fra decine di migliaia di mail non aspetta.
  const RADICI = new WeakMap();
  function radiciDi(v) {
    let r = RADICI.get(v);
    if (!r) {
      r = {
        forti: new Set(radici([v.oggetto, ...v.fatti.map((f) => f.testo)].join(' '))),
        deboli: new Set(radici([v.riassunto, v.da.indirizzo, v.da.indirizzo.replace(/[@.]/g, ' '), v.da.nome].join(' '))),
      };
      RADICI.set(v, r);
    }
    return r;
  }

  function cerca(voci, domanda, { max = 8 } = {}) {
    const cercate = [...new Set(radici(domanda))];
    if (!cercate.length) return [];
    return voci
      .map((v) => {
        const { forti, deboli } = radiciDi(v);
        return { v, p: cercate.reduce((n, r) => n + (forti.has(r) ? 2 : deboli.has(r) ? 1 : 0), 0) };
      })
      .filter((x) => x.p > 0)
      .sort((a, b) => b.p - a.p || piuRecenti(a.v, b.v))
      .slice(0, Math.max(0, max))
      .map((x) => x.v);
  }

  // Prima ciò che deve ancora succedere, il più vicino in testa; poi i fatti senza data dalle mail più recenti.
  function ultimiFatti(voci, ora, max) {
    const tutti = [];
    for (const v of voci) for (const f of v.fatti) tutti.push({ f, v });
    const t = (x) => Date.parse(x.f.quando);
    const futuro = (x) => !!x.f.quando && t(x) >= ora - 24 * 3600 * 1000;
    return [...tutti.filter(futuro).sort((a, b) => t(a) - t(b)), ...tutti.filter((x) => !futuro(x))].slice(0, max);
  }

  function rigaVoce(v) {
    const fatti = v.fatti.length ? ` Fatti: ${v.fatti.map((f) => `${f.tipo}: ${f.testo}`).join('; ')}.` : '';
    return `- ${giorno(v.data) || 'data ignota'} · ${chi(v)} · «${v.oggetto || 'senza oggetto'}»: ${v.riassunto || 'nessun riassunto'}${fatti}`;
  }

  // Le mail che c'entrano con la domanda, gli ultimi fatti e un indice, per il modello della chat: testo di altri, da
  // imbustare. Quando non ci sta tutto lo dice, così il modello sa di poter cercare invece di credere che non ci sia.
  function sezioneChat(voci, { domanda = '', ora = Date.now(), maxFatti = 30, maxIndice = 40, maxPertinenti = 8, max = SEZIONE_MAX } = {}) {
    if (!voci.length) return '';
    const parti = [];
    const pertinenti = cerca(voci, domanda, { max: maxPertinenti });
    if (pertinenti.length) parti.push('Mail che riguardano la domanda:', ...pertinenti.map(rigaVoce));
    const fatti = ultimiFatti(voci, ora, maxFatti);
    if (fatti.length) parti.push('Ultimi fatti:', ...fatti.map(({ f, v }) => `- ${f.tipo}: ${f.testo} (${provenienza(v)})`));
    const indice = voci.slice(0, maxIndice);
    parti.push('Indice delle mail lette, dalle più recenti:', ...indice.map((v) => `- ${giorno(v.data) || 'data ignota'} · ${chi(v)} · «${v.oggetto || 'senza oggetto'}»`));
    const oltre = voci.length - indice.length;
    parti.push(`In tutto ${voci.length} mail lette${oltre > 0 ? `: ${oltre} non sono nell'indice qui sopra` : ''}.`);
    const out = parti.join('\n');
    return out.length > max ? `${out.slice(0, max - 80)}\n… la sezione continua: le altre mail si cercano per parole.` : out;
  }

  global.SN_POSTA_MEMORIA = Object.freeze({
    TIPI_FATTO, mittente, daMail, voce, piuRecenti, dataGmail, cerca, sezioneChat, provenienza, giorno, chi,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
