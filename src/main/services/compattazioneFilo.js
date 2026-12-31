// La compattazione del filo (SPEC-CONTESTO fase 4): riassume il pezzo più vecchio del tratto vivo nelle righe delle ore,
// una volta al giorno le ore nei giorni, e tiene le memorie proposte da un tratto sospetto finché l'utente non decide.
// Logica pura in src/shared/filoCompattazione.js; il tratto lo compone src/main/services/contestoFilo.js.

'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');

const L = () => globalThis.SN_FILO_COMPATTAZIONE;
const FC = () => globalThis.SN_FILO_CONTESTO;
const F = () => globalThis.SN_IL_FILO;
const CF = () => require('./contestoFilo');
const FILE = 'livelli.json';
// Le prove lo accorciano per vedere che l'app fa partire davvero il giro dei giorni (tests/compattazione.spec.mjs).
const GIRO_GIORNI_MS = Number(process.env.FILO_TEST_GIRO_GIORNI_MS) > 0 ? Number(process.env.FILO_TEST_GIRO_GIORNI_MS) : 60 * 60 * 1000;

// `nascoste`: le righe del diario tolte dall'utente, { id, testo, tolta, fonti, giorno | null, ora | null, ore }.
const vuoto = () => ({ da: null, a: null, ore: [], giorni: [], inAttesa: [], nascoste: [], guasto: 0 });
const stati = { normale: null, incognito: vuoto() };
let caricando = null;
const inCorso = { normale: null, incognito: null };
const giroGiorni = { normale: null, incognito: null };
// Quante volte il diario è stato svuotato: una compattazione partita prima non lo riempie di nuovo (`svuota`).
const svuotati = { normale: 0, incognito: 0 };
let scrittura = Promise.resolve();
const ascoltatori = new Set();
const ascoltatoriDiario = new Set();
const timerFermo = { normale: null, incognito: null };
// Quanto pesa la richiesta della chat fuori dal tratto (strumenti, parte fissa, CONTESTO), misurata all'ultimo turno: dice
// quanto grezzo può restare dopo una compattazione.
const basi = { normale: null, incognito: null };
let timerGiorni = null;

// Una memoria passa dalla strada di memoria(scrivi) con gli eventi del filo da cui nasce: una che ridice una riga tolta
// dall'utente dallo stesso tratto non entra. → { scritta, rifiuto, riga } come SN_FILO_MEMORY.scriviLezione.
const scriviMemoria = (testo, fonti) => globalThis.SN_FILO_MEMORY.scriviLezione(testo, fonti);

// `chiama({ messages, motivo, incognito })` → il testo del modello; `esamina(memorie)` → il giudizio del guardiano su quelle
// appena nate, che senza di lui aspettano l'utente; `applicaMemoria(testo, { fonti, origine, argomento })` → scriviMemoria
// (o solo true/false); `riordina()` → il riordino delle memorie oltre i tetti. Li dà il main all'avvio (chiamateModello.js),
// le prove li sostituiscono.
const _dip = {
  chiama: null,
  esamina: null,
  applicaMemoria: scriviMemoria,
  riordina: null,
  livello: async () => {
    let aut = {};
    try { aut = (await globalThis.SN_STORAGE.getSettings()).autonomia || {}; } catch (_) {}
    return aut;
  },
  fileDelCodice: () => require('./fileCodice').elenco(),
  fileScaricato: (percorso) => !!require('./downloads').scaricamentoDi({ percorso }) || require('./autonomiaFonti').fileScaricato(percorso),
  cartella: () => path.join(require('../variabiliDiProva').variabileDiProva('FILO_USER_DATA') ||require('electron').app.getPath('userData'), 'filo'),
};

const lato = (incognito) => (incognito ? 'incognito' : 'normale');
const inIncognito = (v) => (v == null ? (() => { try { return require('../shim/storage').inIncognito(); } catch (_) { return false; } })() : !!v);
const id = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function carica() {
  if (stati.normale) return Promise.resolve(stati.normale);
  if (!caricando) {
    caricando = (async () => {
      let s = vuoto();
      try {
        const j = JSON.parse(await fsp.readFile(path.join(_dip.cartella(), FILE), 'utf8'));
        if (j && typeof j === 'object') {
          s = { ...s, ...j };
          for (const k of ['ore', 'giorni', 'inAttesa', 'nascoste']) if (!Array.isArray(s[k])) s[k] = [];
        }
      } catch (e) {
        if (e && e.code !== 'ENOENT') console.warn('[Filo] livelli del filo non letti, riparto senza:', e?.message || e);
      }
      stati.normale = s;
      caricando = null;
      return s;
    })();
  }
  return caricando;
}

// Una scrittura per volta: il temporaneo ha un nome solo, e due insieme se lo porterebbero via.
function salva(incognito) {
  const p = scrittura.then(() => scrivi(incognito));
  scrittura = p.catch(() => {});
  return p;
}
async function scrivi(incognito) {
  if (incognito) return;
  const s = stati.normale;
  if (!s) return;
  const dir = _dip.cartella();
  await fsp.mkdir(dir, { recursive: true });
  const f = path.join(dir, FILE);
  const tmp = `${f}.${process.pid}.tmp`;
  const { guasto, ...daScrivere } = s;
  await fsp.writeFile(tmp, JSON.stringify(daScrivere), 'utf8');
  await fsp.rename(tmp, f);
}

async function stato(incognito) {
  if (!incognito) await carica();
  return stati[lato(incognito)];
}

// Il pezzo di filo compattato, { da, a }: il tratto vivo comincia da `a` (contestoFilo.componi).
function compattato(incognito) {
  const s = stati[lato(inIncognito(incognito))];
  return s && s.a ? { da: s.da, a: s.a } : null;
}

// Una fonte letta prima del punto compattato del suo lato non conta più: il suo testo è uscito dal tratto (SPEC-CONTESTO
// § Il sospetto non passa nel riassunto, punto 2). Una fonte senza ora vale scaduta.
function fonteScaduta(f, incognito) {
  const c = compattato(!!incognito);
  return !!c && !!f && !(Date.parse(f.ts) >= Date.parse(c.a));
}

// Una lettura sopra la soglia di pulito del livello di autonomia: chi compatta non ne vede il testo (§ Il sospetto, punto 1).
async function giudice() {
  const A = globalThis.SN_AUTONOMIA;
  const Lv = globalThis.SN_ACTION_LEVELS;
  const aut = await _dip.livello();
  const livello = A.livelloAttivo(aut.livello);
  const sopra = (fonti) => A.stato({ fonti, livello, spostamenti: aut.fonti, manopole: aut.manopole }).stato === 'contaminato';
  return {
    // La stessa regola che decide la sicurezza della chat: una lettura senza fonte non ha portato dentro niente di fuori.
    sospetta: (a) => {
      const f = Lv && Lv.fonteDi(a);
      return !!f && sopra([f]);
    },
    classeSospetta: (c) => sopra([{ classe: c, campo: 'web', chiave: 'filo:tratto', motivo: '' }]),
    fontiSospette: sopra,
  };
}

// Le fonti del nome nella riga di una conversazione dell'Editor o dei Mazzi. Un file del codice uscito dall'elenco vale
// scaricato: da dove veniva non lo dice più nessuno.
async function fontiDelleRighe(pezzo) {
  if (!pezzo.some((m) => m && m.riga)) return () => [];
  let file = [];
  try { file = await _dip.fileDelCodice(); } catch (_) {}
  const perId = new Map(file.map((f) => [f.id, f.percorso]));
  return (m) => {
    const f = globalThis.SN_ACTION_LEVELS.fonteDellaConversazione(m, {
      scaricato: (id) => !perId.has(id) || _dip.fileScaricato(perId.get(id)),
    });
    return f ? [f] : [];
  };
}

// I messaggi del filo che il tratto può ancora avere davanti e non sono compattati, in ordine di tempo.
async function daCompattare(incognito, { ora, tetti }) {
  const s = await stato(incognito);
  const tutti = CF().messaggiDi(await F().chats({ incognito }));
  const inizio = s.a ? Date.parse(s.a) : FC().taglio(ora, tetti.giorni);
  return tutti.filter((m) => Date.parse(m.ts) >= inizio && Date.parse(m.ts) <= ora);
}

// I punti del filo dei messaggi `chat|ts`: le fonti con cui il quaderno rimanda a dove una riga è nata. `lette`: le
// conversazioni già lette, per chi chiede di tante righe insieme.
async function puntiDeiMessaggi(chiavi, incognito = false, lette = new Map()) {
  const out = [];
  const perChat = new Map();
  for (const k of Array.isArray(chiavi) ? chiavi : []) {
    const i = String(k).indexOf('|');
    if (i <= 0) continue;
    const chat = k.slice(0, i);
    if (!perChat.has(chat)) perChat.set(chat, new Set());
    perChat.get(chat).add(k.slice(i + 1));
  }
  for (const [chat, tss] of perChat) {
    if (!lette.has(chat)) {
      let c = null;
      try { c = await F().chat(chat, { incognito, ids: true }); } catch (_) {}
      lette.set(chat, c);
    }
    const c = lette.get(chat);
    if (!c || !Array.isArray(c.eids)) continue;
    c.messages.forEach((m, i) => { if (m && tss.has(m.ts) && c.eids[i]) out.push({ id: c.eids[i], ts: m.ts, chat, i, role: m.role, app: c.app || null }); });
  }
  return out;
}
const eventiDeiMessaggi = async (chiavi) => [...new Set((await puntiDeiMessaggi(chiavi)).map((p) => p.id))];

// Compatta il pezzo più vecchio del tratto vivo. `grezzo`: { ore, turni } che restano grezzi (le costanti di serie se
// mancano). Ritorna { fatto, motivo, ricevuto, ore, memorie, inAttesa }. Due richieste insieme fanno una compattazione sola.
function compatta(opts = {}) {
  const incognito = inIncognito(opts.incognito);
  const k = lato(incognito);
  if (inCorso[k]) return inCorso[k];
  inCorso[k] = (async () => {
    try { return await compattaOra({ ...opts, incognito }); } finally { inCorso[k] = null; }
  })();
  return inCorso[k];
}

async function compattaOra({ incognito, motivo = 'soglia', ora = Date.now(), tetti = null, grezzo = null, forza = false }) {
  const s = await stato(incognito);
  if (!forza && s.guasto && ora - s.guasto < L().PAUSA_DOPO_GUASTO_MS) return { fatto: false, motivo: 'pausa' };
  if (typeof _dip.chiama !== 'function') return { fatto: false, motivo: 'senza_modello' };
  const t = tetti || FC().tetti(null, null);
  const lista = await daCompattare(incognito, { ora, tetti: t });
  const taglio = L().puntoDiTaglio(lista, {
    ora, ore: grezzo && grezzo.ore != null ? grezzo.ore : L().ORE_GREZZE, turni: grezzo && grezzo.turni != null ? grezzo.turni : L().TURNI_GREZZI,
    maxToken: limitiDi(lista, incognito, t.soglia).grezzo, peso: pesoDi,
  });
  // Un pezzo enorme (il primo giro su giorni di filo mai compattati) va a pezzi: il resto lo prende la prossima. Con la
  // parte dell'utente davanti, chi compatta resta sotto il listino.
  const foto = CF().ultimaFotografia(incognito);
  const parteUtente = foto ? foto.perCompattare : '';
  const budget = Math.max(L().MAX_MESSAGGIO, Math.min(L().MAX_INGRESSO, L().LISTINO - L().MARGINE - FC().stimaToken(L().ISTRUZIONI + parteUtente)));
  let fine = 0;
  let peso = 0;
  while (fine < taglio) {
    const m = lista[fine];
    let p = L().testoPerChiCompatta(m.text).length;
    if (m.role !== 'user') for (const a of CF().esitiPerCompattare(m).azioni) p += 200 + String((a && a._output && a._output.titolo) || '').length;
    if (fine > 0 && peso + p > budget * FC().CARATTERI_PER_TOKEN) break;
    peso += p;
    fine++;
  }
  while (fine > 0 && fine < taglio && lista[fine].role !== 'user') fine--;
  // Il primo turno da solo passa il pezzo: va lui intero, domanda e risposte, non tutto il tratto.
  if (fine === 0 && taglio > 0) {
    fine = 1;
    while (fine < taglio && lista[fine].role !== 'user') fine++;
  }
  const pezzo = lista.slice(0, fine);
  if (!pezzo.length) return { fatto: false, motivo: 'niente' };
  const g = await giudice();
  const { righe, sospetto, sospette } = L().righePerChiCompatta(pezzo, {
    esiti: CF().esitiPerCompattare, preambolo: CF().preamboloPerCompattare, fontiRiga: await fontiDelleRighe(pezzo), ...g,
  });
  const messages = L().richiesta({ parteUtente, righe });
  const volta = svuotati[lato(incognito)];
  const svuotato = () => svuotati[lato(incognito)] !== volta;
  let testo = '';
  try {
    testo = String(await _dip.chiama({ messages, motivo, incognito }) || '');
  } catch (e) {
    s.guasto = ora;
    console.warn('[Filo] compattazione non riuscita, il tratto resta com\'è:', e?.message || e);
    return { fatto: false, motivo: 'guasto', errore: e };
  }
  const letto = L().leggiRisposta(testo, righe, { id });
  if (!letto) {
    s.guasto = ora;
    console.warn('[Filo] compattazione: risposta illeggibile, il tratto resta com\'è');
    return { fatto: false, motivo: 'illeggibile' };
  }
  // Le cose successe (pagine, azioni fuori dalla chat) vanno con le righe del messaggio in testa al quale il modello le
  // legge, o con quelle della sua risposta, anche se accadute prima del pezzo: tolte dal filo, quelle righe escono con
  // loro. Se nessuna cita quel turno, o nessun messaggio le porta, vanno con la riga che copre la loro ora, se c'è: la più
  // vicina uscirebbe cancellando una cosa che non racconta. Quelle oltre il limite dei giorni, mai lette, con nessuna.
  let fontiDa = Infinity;
  try {
    const lega = (ev, delTurno = []) => {
      const t0 = Date.parse(ev && ev.ts);
      if (!ev || !ev.id || !Number.isFinite(t0) || ev.tipo === 'cambio') return;
      const sue = delTurno.length ? delTurno : letto.ore.filter((o) => t0 >= Date.parse(o.da) && t0 <= Date.parse(o.a)).slice(0, 1);
      if (!sue.length) return;
      for (const r of sue) if (!r.fonti.includes(ev.id)) r.fonti.push(ev.id);
      fontiDa = Math.min(fontiDa, t0);
    };
    const cheCitano = (chiavi) => letto.ore.filter((o) => chiavi.some((k) => o.fonti.includes(k)));
    const risposteA = (i) => {
      const dopo = pezzo.slice(i + 1).filter((m) => m.chat === pezzo[i].chat);
      const altra = dopo.findIndex((m) => m.role === 'user');
      return (altra < 0 ? dopo : dopo.slice(0, altra)).map((m) => FC().chiave(m));
    };
    const inizio = Date.parse(pezzo[0].ts);
    const { perMessaggio, eventi, saltati } = await CF().eventiDavanti({ dal: inizio, giorni: t.giorni, incognito });
    const davanti = new Set([...perMessaggio.values()].flat());
    pezzo.forEach((m, i) => {
      const k = FC().chiave(m);
      const suoi = perMessaggio.get(k) || [];
      if (!suoi.length) return;
      const citano = cheCitano([k]);
      const sue = citano.length ? citano : cheCitano(risposteA(i));
      for (const ev of suoi) lega(ev, sue);
    });
    const limite = Date.parse(lista[fine] ? lista[fine].ts : pezzo[pezzo.length - 1].ts);
    for (const ev of eventi) {
      const t0 = Date.parse(ev && ev.ts);
      if (davanti.has(ev) || saltati.has(ev) ||!(t0 >= inizio && t0 < limite)) continue;
      lega(ev);
    }
  } catch (_) {}
  if (svuotato()) return { fatto: false, motivo: 'svuotato' };
  const prima = { a: s.a, da: s.da, fontiDa: s.fontiDa };
  s.ore.push(...letto.ore);
  // Il pezzo comincia dal suo primo messaggio, citato o no: è quello che il tratto conta come compattato.
  s.da = s.da || new Date(Math.min(Date.parse(pezzo[0].ts), Date.parse(letto.ore[0].da))).toISOString();
  s.a = lista[fine] ? lista[fine].ts : new Date(Date.parse(pezzo[pezzo.length - 1].ts) + 1).toISOString();
  // Da dove `sezione` cerca le fonti delle righe: una cosa successa prima di `da`, letta in testa al primo messaggio,
  // non ritrovata farebbe uscire la riga come cancellata. `da` resta l'inizio dei messaggi compattati. Un millisecondo
  // prima: gli accaduti si cercano dopo `da`, esclusa.
  if (Number.isFinite(fontiDa) && !(Date.parse(s.fontiDa) < fontiDa)) s.fontiDa = new Date(fontiDa - 1).toISOString();
  s.guasto = 0;
  const inAttesa = [];
  // Ogni memoria passa dal guardiano (#4500), che ne vede le conversazioni (`chats`); dall'incognito non ne nasce nessuna.
  // Ogni memoria tiene i messaggi che la dicono (`origine`: il controllo delle righe tolte guarda quelli) e, da un tratto
  // sospetto, anche la lettura che lo rende tale. Senza messaggi citati le fonti sono tutto il pezzo e `origine` resta
  // vuota: decide il testo.
  if (!incognito) {
    const lette = sospetto && letto.memorie.length ? await eventiDeiMessaggi(sospette) : [];
    let tuttoIlPezzo = null;
    for (const m of letto.memorie) {
      const origine = m.fonti.length ? await eventiDeiMessaggi(m.fonti) : [];
      if (!origine.length && !tuttoIlPezzo) tuttoIlPezzo = await eventiDeiMessaggi(pezzo.map((x) => FC().chiave(x)));
      if (svuotato()) break;
      const fonti = origine.length ? origine : tuttoIlPezzo;
      // La riga in chat sta al più recente dei messaggi che la dicono, o in fondo al pezzo (#1835.1).
      const suoi = pezzo.filter((x) => m.fonti.includes(FC().chiave(x)));
      const daDove = suoi.length ? suoi : pezzo;
      const ultimo = daDove.reduce((a, b) => (Date.parse(b.ts) >= Date.parse(a.ts) ? b : a));
      const p = {
        id: id(), mossa: 'scrivi', testo: m.testo, ts: new Date(ora).toISOString(), fonti: globalThis.SN_QUADERNO.unisci(fonti, lette), origine,
        chat: ultimo.chat, chats: [...new Set(daDove.map((x) => x.chat))], dopo: ultimo.ts,
        ...(m.argomento ? { argomento: m.argomento } : {}),
      };
      s.inAttesa.push(p);
      inAttesa.push(p);
      if (typeof _dip.esamina === 'function') inEsame.add(p.id);
    }
    // La parte dell'utente si rifotografa adesso: chi è e preferenze oltre il loro tetto si riordinano prima (§ Le memorie).
    if (typeof _dip.riordina === 'function') {
      try { await _dip.riordina(); } catch (e) { console.warn('[Filo] riordino delle memorie:', e?.message || e); }
    }
  }
  try { await salva(incognito); } catch (e) {
    // Per id: intanto l'utente può aver corretto o tolto una riga nel quaderno.
    const nuove = new Set(letto.ore.map((r) => r.id));
    s.ore = s.ore.filter((r) => !nuove.has(r.id));
    if (!svuotato()) Object.assign(s, prima);
    console.warn('[Filo] livelli del filo non salvati, il tratto resta com\'è:', e?.message || e);
    return { fatto: false, motivo: 'disco' };
  }
  if (svuotato()) return { fatto: false, motivo: 'svuotato' };
  CF().riparti(incognito);
  for (const fn of ascoltatori) { try { fn({ incognito, fino: s.a, motivo, inAttesa: inAttesa.length }); } catch (_) {} }
  diarioCambiato();
  // Il giudizio non trattiene la compattazione: chi ha bisogno dell'esito aspetta `esame`.
  const esame = (async () => {
    if (!inAttesa.length) return;
    if (typeof _dip.esamina === 'function') await _dip.esamina(inAttesa);
    const ferme = (await module.exports.inAttesa()).filter((p) => inAttesa.some((x) => x.id === p.id)).length;
    if (ferme) avvisaInAttesa(ferme);
  })().catch((e) => console.warn('[Filo] memorie del riassunto:', e?.message || e));
  return {
    fatto: true, motivo, ricevuto: messages.map((x) => x.content).join('\n\n'), ore: letto.ore, memorie: letto.memorie.map((m) => m.testo), inAttesa, esame,
    fino: s.a, sospetto,
  };
}

// Una memoria che aspetta e nessuno la vede aspetterebbe per sempre: lo si dice una volta, col salto al quaderno.
function avvisaInAttesa(n) {
  try {
    require('./avvisoFinestra').avvisoQuandoPronta(
      n === 1 ? 'Ho una cosa da ricordare che aspetta il tuo sì: è nel quaderno delle memorie.' : `Ho ${n} cose da ricordare che aspettano il tuo sì: sono nel quaderno delle memorie.`,
      { chiave: 'memorie-in-attesa', tipo: 'memorie_in_attesa', azioni: [{ label: 'Apri il quaderno', openUrl: 'filo://quaderno/quaderno.html' }] },
    );
  } catch (_) {}
}

// Chi tiene copie di quello che il tratto ha letto (le fonti delle chat) le pota quando il tratto si chiude.
function suCompattazione(fn) { if (typeof fn === 'function') ascoltatori.add(fn); return () => ascoltatori.delete(fn); }

// Chi mostra il diario lo rilegge quando cambia: una compattazione, un giorno riassunto, una riga corretta o tolta.
function suDiario(fn) { if (typeof fn === 'function') ascoltatoriDiario.add(fn); return () => ascoltatoriDiario.delete(fn); }
function diarioCambiato() { for (const fn of ascoltatoriDiario) { try { fn(); } catch (_) {} } }

// Il livello «giorni»: una riga per ogni giorno passato, rifatta con tutte le sue ore se ne arrivano di nuove dopo.
// Un giro per volta: due insieme pagherebbero due volte lo stesso giorno.
function riassumiGiorni({ incognito = false, ora = Date.now() } = {}) {
  return inGiro(incognito, () => riassumiOra(incognito, ora));
}
function inGiro(incognito, fn) {
  const k = lato(incognito);
  const prima = giroGiorni[k] || Promise.resolve();
  const p = prima.catch(() => {}).then(fn);
  giroGiorni[k] = p;
  return p;
}

// Un giorno corretto dall'utente le cui ore dicono ancora l'errore: caduto lui, quelle non tornano davanti al modello.
// Un modello che risponde senza farsi leggere non si richiama a ogni giro.
const PROVE_ORE = 3;
const oreVecchie = (g) => !!(g && g.corretta && !g.oreGiuste);
const statoOre = (v) => (v ? { daCorreggere: v.daCorreggere, prove: v.prove } : { oreGiuste: true });
async function correggiOre(incognito) {
  const s = await stato(incognito);
  if (typeof _dip.chiama !== 'function') return;
  let cambiate = false;
  for (const { id: idGiorno } of s.giorni.filter((g) => oreVecchie(g) && !(g.prove >= PROVE_ORE))) {
    const leggi = () => { const g = conId(s.giorni, idGiorno); return g ? { g, ore: s.ore.filter(L().coperte(s.ore, [g])) } : null; };
    const letto = leggi();
    if (!letto) continue;
    const { g, ore } = letto;
    let nuove = new Map();
    if (ore.length) {
      try {
        nuove = L().leggiOre(await _dip.chiama({
          messages: L().richiestaOre({ prima: g.daCorreggere || (g.prima || [])[0], dopo: g.testo, ore }), motivo: 'correzione', incognito,
        }), ore);
      } catch (e) {
        console.warn('[Filo] ore di un giorno corretto, riprovo al prossimo giro:', e?.message || e);
        break;
      }
    }
    // Corretto di nuovo, tolto o cancellato intanto: la risposta parla di un giorno che non c'è più.
    if (JSON.stringify(leggi()) !== JSON.stringify(letto)) continue;
    const { daCorreggere, prove, ...resto } = g;
    s.giorni = s.giorni.map((x) => (x.id !== idGiorno ? x : (nuove ? { ...resto, oreGiuste: true } : { ...g, prove: (prove || 0) + 1 })));
    if (nuove) {
      s.ore = s.ore.map((r) => {
        if (!nuove.has(r.id)) return r;
        const { smentita, ...com } = r;
        const t = nuove.get(r.id);
        return t ? conPrima({ ...com, testo: t }, [r]) : { ...com, smentita: true };
      });
    }
    cambiate = true;
  }
  if (cambiate) {
    try { await salva(incognito); } catch (e) { console.warn('[Filo] livelli del filo non salvati:', e?.message || e); }
    diarioCambiato();
  }
}

async function riassumiOra(incognito, ora) {
  await correggiOre(incognito);
  const s = await stato(incognito);
  if (typeof _dip.chiama !== 'function') return 0;
  let fatti = 0;
  for (const giorno of L().giorniDaRiassumere(s.ore, s.giorni, ora)) {
    // Quello che l'utente ha corretto vale al posto delle ore da cui era nato: rifatto da quelle, l'errore tornerebbe.
    const leggi = () => {
      const corrette = s.giorni.filter((g) => g && g.giorno === giorno && g.corretta);
      const dette = L().coperte(s.ore, corrette);
      // In ordine di tempo: una rimessa dall'utente è in fondo alla lista.
      const ore = s.ore.filter((r) => L().giornoDi(r.a) === giorno).sort((x, y) => Date.parse(x.da) - Date.parse(y.da));
      return { corrette, ore, nuove: ore.filter((r) => !dette(r) && !r.smentita) };
    };
    const { corrette, ore, nuove } = leggi();
    const firma = JSON.stringify([corrette, ore]);
    let riga = '';
    try {
      const detto = await _dip.chiama({ messages: L().richiestaGiorno(giorno, nuove, corrette), motivo: 'giorni', incognito });
      riga = corrette.length ? L().conAggiunta(corrette.map((r) => r.testo), detto) : L().leggiGiorno(detto);
    } catch (e) {
      console.warn('[Filo] riassunto del giorno non riuscito, riprovo al prossimo giro:', e?.message || e);
      break;
    }
    // Una riga corretta, tolta o cancellata mentre il modello scriveva: il riassunto la direbbe ancora com'era.
    const adesso = leggi();
    if (!riga || JSON.stringify([adesso.corrette, adesso.ore]) !== firma) continue;
    // L'id resta: chi sta correggendo la riga nel quaderno la ritrova.
    const vecchie = s.giorni.filter((g) => g && g.giorno === giorno);
    s.giorni = s.giorni.filter((g) => !g || g.giorno !== giorno);
    s.giorni.push(conPrima({
      id: vecchie.length ? vecchie[0].id : id(), giorno, testo: riga, ore: ore.map((r) => r.id),
      fonti: [...new Set([...corrette, ...ore].flatMap((r) => r.fonti || []))],
      ...(corrette.length ? { corretta: corrette[corrette.length - 1].corretta, ...statoOre(corrette.find(oreVecchie)) } : {}),
    }, vecchie));
    fatti++;
  }
  if (fatti) {
    try { await salva(incognito); } catch (e) { console.warn('[Filo] livelli del filo non salvati:', e?.message || e); }
    diarioCambiato();
  }
  return fatti;
}

// Una riga corretta o riassunta di nuovo tiene in `prima` i testi che aveva: cancellata per sempre, se ne vanno dalle copie
// anche loro. `detti`: tutto quello che una riga ha detto; una nascosta anche con le ore che portava con sé.
const detti = (r) => (r ? [r.testo, ...(r.prima || []), ...[r.giorno, r.ora, ...(Array.isArray(r.ore) ? r.ore : [])].flatMap((x) => (x && x.testo ? detti(x) : []))] : []);
const soli = (testi) => [...new Set(testi.filter(Boolean))];
function conPrima(r, vecchie) {
  const prima = soli([...(r.prima || []), ...vecchie.flatMap(detti)]).filter((t) => t !== r.testo);
  return prima.length ? { ...r, prima } : r;
}

// I testi che il modello ha ancora davanti dal diario: una riga cancellata che ne ridice uno non lo porta via.
const testiVivi = () => [stati.normale, stati.incognito].flatMap((s) => (s ? [...s.ore, ...s.giorni].map((r) => r && !r.smentita && r.testo) : [])).filter(Boolean);

const chatDellaFonte = (f) => (String(f).includes('|') ? String(f).split('|')[0] : null);

// Giorni, ore e righe tolte che il filo ha ancora. Una riga nata da una conversazione o una pagina cancellata esce, anche
// dal disco: quello che è cancellato non torna dal riassunto (#868.1). Una nata da una conversazione nascosta resta sul
// disco e sta fuori finché la conversazione non torna (#1295: nascondere si disfa).
async function vive(incognito) {
  const s = await stato(incognito);
  if (!s.ore.length && !s.giorni.length && !s.nascoste.length) return { ore: [], giorni: [], nascoste: [] };
  const tutte = await F().chats({ incognito, nascoste: true });
  const chats = new Set(tutte.map((c) => c && c.id));
  const nascoste = new Set(tutte.filter((c) => c && c.nascosta).map((c) => c.id));
  const eventi = await eventiDopoCancellazione(s, incognito);
  await togli(s, incognito, (f) => (chatDellaFonte(f) != null ? chats.has(chatDellaFonte(f)) : (!eventi || eventi.has(f))));
  const visibile = (f) => !nascoste.has(chatDellaFonte(f));
  const giorni = L().senzaCancellate(s.giorni, visibile);
  const vecchie = L().coperte(s.ore, s.giorni.filter((g) => oreVecchie(g) && !giorni.includes(g)));
  return { ore: L().senzaCancellate(s.ore, visibile).filter((r) => !r.smentita && !vecchie(r)), giorni, nascoste: L().senzaCancellate(s.nascoste, visibile) };
}

// La sezione del CONTESTO.
async function sezione(incognito) {
  const { ore, giorni } = await vive(inIncognito(incognito));
  return ore.length || giorni.length ? L().rendiFiloCompattato({ ore, giorni }) : '';
}

// Le pagine e gli accaduti che il filo ha ancora, riletti solo dopo una cancellazione nuova: null se non ce n'è una o
// se non si leggono (allora non si toglie niente).
async function eventiDopoCancellazione(s, incognito) {
  let tolte = null;
  try { tolte = await F().cancellazioni({ incognito }); } catch (_) { return null; }
  if (tolte == null || tolte === s.tolte || !s.da) return null;
  const da = Date.parse(s.fontiDa) < Date.parse(s.da) ? s.fontiDa : s.da;
  try {
    const [acc, pag] = await Promise.all([F().accaduti({ da }, { incognito }), F().pagine({ da, a: null }, { incognito })]);
    s.tolte = tolte;
    return new Set([...acc, ...pag].map((ev) => ev && ev.id));
  } catch (_) { return null; }
}

// Toglie dal diario, anche dal disco e dalle copie, le righe con una fonte che `vivo` non riconosce più.
async function togli(s, incognito, vivo) {
  const tutte = [...s.ore, ...s.giorni, ...s.nascoste];
  const restano = new Set(L().senzaCancellate(tutte, vivo));
  const via = tutte.filter((r) => !restano.has(r));
  if (!via.length) return 0;
  const vecchie = L().coperte(s.ore, s.giorni.filter((g) => oreVecchie(g) && !restano.has(g)));
  for (const k of ['ore', 'giorni', 'nascoste']) s[k] = s[k].filter((r) => restano.has(r));
  // Il resto di un giorno corretto, se le sue ore dicono ancora l'errore: fra le nascoste, dove l'utente lo ritrova.
  s.nascoste = [...s.nascoste, ...s.ore.filter(vecchie).map(nascostaDi)];
  s.ore = s.ore.filter((r) => !vecchie(r));
  try { await salva(incognito); } catch (e) { console.warn('[Filo] diario non salvato dopo una cancellazione:', e?.message || e); }
  try { await globalThis.SN_FILO_CHATS?.dimenticaMemoria([], { diario: soli(via.flatMap(detti)) }); } catch (e) { console.warn('[Filo] copie del diario dopo una cancellazione:', e?.message || e); }
  diarioCambiato();
  return via.length;
}

// Una pagina tolta dal filo (Cronologia, chat, «svuota») porta via subito le righe del diario nate da lei, anche dal
// disco, come una conversazione cancellata: non aspetta il prossimo messaggio a Filo. Il filo lo chiama a ogni pagina
// entrata o tolta; senza una cancellazione nuova non legge niente.
async function dimenticaPagine(incognito) {
  incognito = inIncognito(incognito);
  const s = await stato(incognito);
  if (!s.ore.length && !s.giorni.length && !s.nascoste.length) return 0;
  const eventi = await eventiDopoCancellazione(s, incognito);
  if (!eventi) return 0;
  return togli(s, incognito, (f) => chatDellaFonte(f) != null || eventi.has(f));
}

// Una conversazione cancellata (null: tutte) porta via subito le righe del diario nate da lei, anche dal disco, come le
// sue altre copie (filoChats.js, dimenticaCopie). `sezione` resta la rete per una compattazione che era in corso.
async function dimenticaChat(chatId) {
  const incognito = inIncognito(null);
  const s = await stato(incognito);
  const tocca = (f) => chatDellaFonte(f) != null && (chatId == null || chatDellaFonte(f) === String(chatId));
  return togli(s, incognito, (f) => !tocca(f));
}

// Quanto pesa un messaggio del tratto, in token, come parte: testo, quello che Filo gli scrive in testa, esiti.
function pesoDi(m) {
  let caratteri = String((m && m.text) || '').length;
  if (m && m.role === 'user' && typeof CF().caratteriPreambolo === 'function') caratteri += CF().caratteriPreambolo(m);
  if (m && m.role !== 'user') {
    for (const a of CF().esitiPerCompattare(m).azioni) { try { caratteri += JSON.stringify(a._output || '').length; } catch (_) {} }
  }
  return caratteri / FC().CARATTERI_PER_TOKEN;
}

// Quanto pesa il tratto vivo, senza comporlo: i messaggi dopo il punto compattato.
async function tokenDelTratto(incognito, { ora = Date.now(), tetti = null } = {}) {
  return pesoDelTratto(await daCompattare(!!incognito, { ora, tetti: tetti || FC().tetti(null, null) }));
}
const pesoDelTratto = (lista) => Math.ceil(lista.reduce((n, m) => n + pesoDi(m), 0));

function segnaBase(incognito, base) {
  const b = Number(base);
  basi[lato(inIncognito(incognito))] = Number.isFinite(b) && b > 0 ? b : null;
}
function base(incognito) { return basi[lato(inIncognito(incognito))]; }

// Soglia vera, anticipo e grezzo (SN_FILO_COMPATTAZIONE.limiti) dalla parte fissa misurata all'ultimo turno e dal peso
// dei turni del tratto: la stessa misura per la richiesta, la risposta, il timer da fermo e il taglio. Il peso viene dai
// soli turni chiusi: la domanda in corso non ha ancora i suoi ricordi, e l'anticipo dopo la risposta deciderebbe su un
// peso diverso da quello della richiesta dopo (#2473).
function limitiDi(lista, incognito, soglia) {
  const ultimo = lista[lista.length - 1];
  const chiusi = ultimo && ultimo.role === 'user' && !ultimo.riga && !ultimo.seguito ? lista.slice(0, -1) : lista;
  return L().limiti({ soglia, base: basi[lato(incognito)], turno: L().pesoTurno(chiusi, pesoDi) });
}
async function limiti(incognito, { ora = Date.now(), tetti = null } = {}) {
  const inc = inIncognito(incognito);
  const t = tetti || FC().tetti(null, null);
  const lista = await daCompattare(inc, { ora, tetti: t });
  return { ...limitiDi(lista, inc, t.soglia), tokenTratto: pesoDelTratto(lista) };
}

async function righe(incognito) {
  const s = await stato(inIncognito(incognito));
  return { ore: s.ore.slice(), giorni: s.giorni.slice(), da: s.da, a: s.a };
}

// ── Il diario nel quaderno delle memorie (#1563.2): l'utente lo legge, lo corregge e lo toglie ─────────────
// Le righe che il modello ha davanti, dalla più vecchia, ognuna coi suoi punti del filo in ordine di tempo: da quale
// cominciare lo sceglie la pagina, come per una riga della memoria.
async function diario(incognito = null) {
  incognito = inIncognito(incognito);
  const v = await vive(incognito);
  const { ore, giorni } = L().righeInVista(v);
  const lette = new Map();
  const conPunto = async (r, fonti, resto) => {
    const punti = (await puntiDeiMessaggi(fonti, incognito, lette)).sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
    return { id: r.id, testo: r.testo, fonti: punti, ...resto };
  };
  const out = { ore: [], giorni: [], nascoste: [] };
  for (const r of ore) out.ore.push(await conPunto(r, r.fonti, { nata: r.da, corretta: r.corretta || null }));
  for (const g of giorni) out.giorni.push(await conPunto(g, g.fonti, { giorno: g.giorno, corretta: g.corretta || null }));
  for (const n of v.nascoste) out.nascoste.push(await conPunto(n, n.fonti, { tolta: n.tolta }));
  return out;
}

// Le righe che una richiesta a parole può indicare: quelle in vista, e di un giorno riassunto dal modello anche le ore, così
// «dimentica» toglie solo il pezzo. Un giorno dice quante ne ha (`ore`), un'ora di quale è (`giorno`). Le ore sotto un
// giorno corretto no: lì valgono le parole dell'utente.
async function aParole(incognito = null) {
  const v = await vive(inIncognito(incognito));
  const { ore, giorni } = L().righeInVista(v);
  const sotto = new Map(giorni.map((g) => [g.id, g.corretta ? [] : v.ore.filter(L().coperte(v.ore, [g]))]));
  return [
    ...giorni.map((g) => ({ id: g.id, testo: g.testo, ore: sotto.get(g.id).length })),
    ...ore.map((r) => ({ id: r.id, testo: r.testo })),
    ...giorni.flatMap((g) => sotto.get(g.id).map((r) => ({ id: r.id, testo: r.testo, giorno: g.id }))),
  ];
}

// Un'ora corretta o tolta dopo che il suo giorno è stato riassunto: la riga del giorno la dice ancora com'era, e si rifà
// dalle ore che restano, che ne tengono il testo in `prima`. Una corretta dall'utente resta: sono parole sue.
function scopri(s, r) {
  const cadute = s.giorni.filter((g) => g && !g.corretta && L().coperte(s.ore, [g])(r));
  if (!cadute.length) return false;
  const sue = L().coperte(s.ore, cadute);
  s.giorni = s.giorni.filter((g) => !cadute.includes(g));
  s.ore = s.ore.map((x) => (sue(x) ? conPrima(x, cadute) : x));
  return true;
}

// Un gesto dell'utente sul diario: `fn(s)` cambia lo stato e torna { esito, rifai }, o null se la riga non c'è più. Se il
// disco non lo tiene il diario resta com'era, e chi ha chiesto riceve l'errore.
async function cambia(incognito, fn) {
  incognito = inIncognito(incognito);
  const s = await stato(incognito);
  const com = { ...s };
  const r = fn(s);
  if (!r) return null;
  const toccate = Object.keys(s).filter((k) => s[k] !== com[k]);
  try { await salva(incognito); } catch (e) { for (const k of toccate) s[k] = com[k]; throw e; }
  diarioCambiato();
  if (r.rifai) riassumiGiorni({ incognito }).catch((e) => console.warn('[Filo] giro dei giorni:', e?.message || e));
  else if (r.ore) inGiro(incognito, () => correggiOre(incognito)).catch((e) => console.warn('[Filo] ore di un giorno corretto:', e?.message || e));
  return r.esito;
}
const nascostaDi = (r) => ({ id: r.id, testo: r.testo, tolta: new Date().toISOString(), giorno: null, ora: r, ore: [], fonti: r.fonti || [] });
const conId = (l, idRiga) => l.find((x) => x && x.id === idRiga) || null;
const senza = (l, x) => l.filter((y) => y !== x);

// → il testo com'è adesso, o null se la riga non c'è più. Un testo vuoto non corregge: chi chiama toglie la riga.
const correggiRiga = (idRiga, testo, incognito = null) => cambia(incognito, (s) => {
  const g = conId(s.giorni, idRiga);
  const r = g || conId(s.ore, idRiga);
  const t = r && L().conTesta(r.testo, testo);
  if (!t) return null;
  const nuova = (l, altro) => l.map((x) => (x.id === r.id ? conPrima({ ...x, testo: t, corretta: new Date().toISOString(), ...altro }, [r]) : x));
  if (g) {
    s.giorni = nuova(s.giorni, { oreGiuste: false, daCorreggere: (oreVecchie(g) && g.daCorreggere) || g.testo, prove: 0 });
    return { esito: t, ore: true };
  }
  const rifai = scopri(s, r);
  s.ore = nuova(s.ore);
  return { esito: t, rifai };
});

// Esce dal contesto e resta fra le nascoste del quaderno, come una riga della memoria. Un giorno porta con sé le ore che
// riassume: senza di lui tornerebbero loro davanti al modello, e il giro dopo lo riscriverebbe. → l'id della nascosta.
const togliRiga = (idRiga, incognito = null) => cambia(incognito, (s) => {
  const g = conId(s.giorni, idRiga);
  let r = g ? null : conId(s.ore, idRiga);
  if (!g && !r) return null;
  let rifai = false;
  let ore = [];
  if (g) {
    const sua = L().coperte(s.ore, [g]);
    ore = s.ore.filter(sua);
    s.giorni = senza(s.giorni, g);
    s.ore = s.ore.filter((x) => !sua(x));
  } else {
    rifai = scopri(s, r);
    r = conId(s.ore, idRiga);
    s.ore = senza(s.ore, r);
  }
  const fonti = [...new Set([g || r, ...ore].flatMap((x) => x.fonti || []))];
  s.nascoste = [...s.nascoste, { id: idRiga, testo: (g || r).testo, tolta: new Date().toISOString(), giorno: g, ora: r, ore, fonti }];
  return { esito: idRiga, rifai };
});

const rimettiRiga = (idRiga, incognito = null) => cambia(incognito, (s) => {
  const n = conId(s.nascoste, idRiga);
  if (!n) return null;
  s.nascoste = senza(s.nascoste, n);
  // Intanto il giorno può averne avuta un'altra, dalle ore arrivate dopo: ne resta una sola, rifatta con tutte.
  const doppia = n.giorno && s.giorni.find((g) => g && g.giorno === n.giorno.giorno && !g.corretta);
  if (n.giorno) s.giorni = [...senza(s.giorni, doppia), n.giorno];
  s.ore = [...s.ore, ...n.ore, ...(n.ora ? [n.ora] : [])];
  // Un'ora di un giorno già riassunto torna anche nella sua riga.
  return { esito: true, rifai: !!(n.ora || doppia) };
});

// → i testi che se ne sono andati, da togliere anche dalle copie, o null.
const cancellaRiga = (idRiga, incognito = null) => cambia(incognito, (s) => {
  const n = conId(s.nascoste, idRiga);
  if (!n) return null;
  s.nascoste = senza(s.nascoste, n);
  return { esito: soli(detti(n)) };
});

// «Cancella tutto quello che sai di me»: righe, nascoste e memorie proposte se ne vanno, e il tratto riparte dalla domanda
// di `chat` che lo chiede, come dopo una compattazione: il grezzo rimasto davanti le riscriverebbe al giro dopo.
// → i testi che se ne sono andati, da togliere anche dalle copie.
async function svuota({ chat = null, incognito = null } = {}) {
  incognito = inIncognito(incognito);
  const s = await stato(incognito);
  const tratto = await daCompattare(incognito, { ora: Date.now(), tetti: FC().tetti(null, null) });
  const domande = tratto.filter((m) => m.role === 'user' && !m.riga);
  const ultima = domande.filter((m) => chat && m.chat === chat).at(-1) || domande.at(-1);
  svuotati[lato(incognito)]++;
  const testi = await cambia(incognito, () => {
    const via = soli([...s.ore, ...s.giorni, ...s.nascoste, ...s.inAttesa].flatMap(detti));
    Object.assign(s, { ore: [], giorni: [], nascoste: [], inAttesa: [] });
    if (ultima) Object.assign(s, { da: s.da || tratto[0].ts, a: ultima.ts });
    return { esito: via };
  });
  // Cancellato tutto, neanche l'«Annulla» di una proposta scartata la riporta.
  if (!incognito) ultimaScartata = null;
  CF().riparti(incognito);
  for (const fn of ascoltatori) { try { fn({ incognito, fino: s.a, motivo: 'svuotato', inAttesa: 0 }); } catch (_) {} }
  return testi;
}

// ── I ricordi che aspettano: il guardiano, o l'utente se il guardiano non risponde (#4500) ──────────
// Quelli sotto giudizio adesso: restano su disco, ma a chi li elenca si dicono solo quando il guardiano non ha risposto.
const inEsame = new Set();
async function inAttesa() {
  return (await stato(false)).inAttesa.filter((p) => p && !inEsame.has(p.id));
}
async function metti(ps) {
  const s = await stato(false);
  for (const p of ps) { inEsame.add(p.id); s.inAttesa.push(p); }
  await salva(false);
}
const finitoEsame = (idProposta) => inEsame.delete(idProposta);
async function esci(idProposta) {
  const s = await stato(false);
  inEsame.delete(idProposta);
  if (!s.inAttesa.some((p) => p && p.id === idProposta)) return;
  s.inAttesa = s.inAttesa.filter((p) => !p || p.id !== idProposta);
  await salva(false);
}
// Scartata per sbaglio si rimette dall'avviso (#2556): basta l'ultima, e solo finché Filo è aperto.
let ultimaScartata = null;
async function rimettiProposta(idProposta) {
  const s = await stato(false);
  if (!ultimaScartata || ultimaScartata.p.id !== idProposta || s.inAttesa.some((p) => p && p.id === idProposta)) return false;
  const { p, i } = ultimaScartata;
  s.inAttesa.splice(i, 0, p);
  ultimaScartata = null;
  await salva(false);
  return p;
}
// `daSola`: lo tiene il guardiano e non l'utente; se nessuno sa dire da dove viene resta all'utente (`soloUtente`).
// → { ok, scritta, rifiuto, p, w }.
async function decidi(idProposta, tieni, { testo = '', daSola = false } = {}) {
  const s = await stato(false);
  const i = s.inAttesa.findIndex((p) => p && p.id === idProposta);
  if (i < 0) return { ok: false };
  const [vecchia] = s.inAttesa.splice(i, 1);
  const p = testo ? { ...vecchia, testo } : vecchia;
  inEsame.delete(idProposta);
  if (!tieni) ultimaScartata = { p, i };
  let w = false;
  if (tieni && p.mossa && p.mossa !== 'scrivi') {
    try { w = await require('./ricordiGuardati').applica(p); } catch (e) { s.inAttesa.splice(i, 0, vecchia); throw e; }
  } else if (tieni) {
    // Tenuta, la riga resta legata al punto del filo da cui è nata, o alle fonti se nessuno l'ha citato (`origine` vuota: decide
    // il testo). Le proposte di prima hanno solo le fonti.
    const senzaPunto = Array.isArray(p.origine) && !p.origine.length;
    const fonti = !senzaPunto && Array.isArray(p.origine) ? p.origine : (Array.isArray(p.fonti) ? p.fonti : []);
    try { w = await _dip.applicaMemoria(p.testo, { fonti, ...(senzaPunto ? { origine: [] } : {}), ...(p.argomento ? { argomento: p.argomento } : {}), ...(daSola ? { daSola } : {}) }); } catch (e) { s.inAttesa.splice(i, 0, vecchia); throw e; }
    if (w && w.daConfermare) s.inAttesa.splice(i, 0, { ...p, soloUtente: true });
  }
  await salva(false);
  return { ok: true, scritta: scritta(w), ...(w && w.rifiuto ? { rifiuto: w.rifiuto } : {}), p, w };
}
function scritta(w) { return w === true || !!(w && w.scritta); }

// ── Le porte che non sono una richiesta: fermo e giorni ─────────────────────
// `fn` null: un turno è cominciato, la compattazione da fermo non parte sotto di lui. Un timer per lato: un messaggio in
// incognito non cancella la pausa della finestra normale.
function programmaFermo(fn, ms, incognito = null) {
  const k = lato(inIncognito(incognito));
  if (timerFermo[k]) clearTimeout(timerFermo[k]);
  timerFermo[k] = null;
  if (typeof fn !== 'function') return;
  timerFermo[k] = setTimeout(() => { timerFermo[k] = null; Promise.resolve().then(fn).catch((e) => console.warn('[Filo] compattazione da fermo:', e?.message || e)); }, ms);
  if (timerFermo[k].unref) timerFermo[k].unref();
}
function avvia() {
  if (timerGiorni) return;
  const giro = () => riassumiGiorni().catch((e) => console.warn('[Filo] giro dei giorni:', e?.message || e));
  timerGiorni = setInterval(giro, GIRO_GIORNI_MS);
  if (timerGiorni.unref) timerGiorni.unref();
  const primo = setTimeout(giro, Math.min(2 * 60 * 1000, GIRO_GIORNI_MS));
  if (primo.unref) primo.unref();
}

function dimenticaIncognito() { stati.incognito = vuoto(); basi.incognito = null; }
// Le prove ripartono da un filo nuovo.
function azzera() { ultimaScartata = null; stati.normale = null; stati.incognito = vuoto(); caricando = null; basi.normale = null; basi.incognito = null; }
function imposta(dip) { Object.assign(_dip, dip || {}); }

module.exports = {
  _dip, imposta, carica, compattato, fonteScaduta, compatta, riassumiGiorni, sezione, dimenticaChat, dimenticaPagine, righe, tokenDelTratto,
  diario, aParole, testiVivi, correggiRiga, togliRiga, rimettiRiga, cancellaRiga, svuota, suDiario,
  segnaBase, base, limiti, scriviMemoria, inAttesa, metti, esci, finitoEsame, decidi, rimettiProposta, suCompattazione, programmaFermo, avvia, dimenticaIncognito, azzera,
};
globalThis.SN_COMPATTAZIONE = module.exports;
