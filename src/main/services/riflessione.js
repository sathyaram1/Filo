// La riflessione (#3450): quando l'utente è fermo, un modello rilegge la giornata, un argomento per volta. Qui le fonti, il
// giro col modello, la ripresa e la riga del filo; quando parte e cosa è permesso lo decide src/shared/riflessione.js.
// Regole: patterns/la-riflessione-ha-argomenti-di-testo-e-promesse-nel-codice.md.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { variabileDiProva } = require('../variabiliDiProva');
const { mentreFermo } = require('./mentreFermo');

const R = () => globalThis.SN_RIFLESSIONE;
const P = () => globalThis.SN_PAROLE_BARRA;
const T = () => globalThis.SN_FILO_EVENTI.TIPI;
const Tools = () => globalThis.SN_ACTION_TOOLS;
const Storage = () => globalThis.SN_STORAGE;
const Filo = () => require('./ilFilo');

const CARTELLA = path.join(__dirname, '..', '..', 'argomenti');
const STATO = 'filo_riflessione';
const GIRO_MS = 30 * 1000;
const MAX_GIORNATA = 90000;
const MINUTO = 60 * 1000;
// Quanto si aspetta prima di riprovare, per tipo di errore.
const ATTESE = { crediti: 180 * MINUTO, config: 60 * MINUTO, errore: 15 * MINUTO };
const CONFIG = new Set(['NO_API_KEY', 'NO_MODEL_FOR_ACTION', 'SPENTA_IN_LEGGERA', 'LIMIT_REACHED', 'NO_OPEN_WEIGHTS_MODEL', 'NO_ALLOWED_HOST']);

const electron = () => { try { return require('electron'); } catch (_) { return {}; } };

// `chiama` e `stima` li dà chiamateModello.js, `annuncia` l'handler; il resto lo sostituiscono le prove.
const _dip = {
  chiama: null,
  stima: async () => null,
  annuncia: () => {},
  esegui: (action, opzioni) => require('./autonomiaFonti').executeFiloAction(action, opzioni),
  adesso: () => Date.now(),
  // Nelle prove la macchina è sempre ferma: lì parte solo quando lo dice la prova.
  fermo: () => (variabileDiProva('FILO_USER_DATA') ? 0 : electron().powerMonitor.getSystemIdleTime()),
  batteria: async () => {
    const S = globalThis.SN_SISTEMA_MAIN;
    if (!S || !S.sullaBatteria()) return null;
    const s = await S.leggiAdesso();
    return (s && s.batteria) || null;
  },
  incognito: () => electron().BrowserWindow.getAllWindows().some((w) => !w.isDestroyed() && w._filoIncognito),
};
function imposta(d) { Object.assign(_dip, d || {}); }

// ── Gli argomenti ───────────────────────────────────────────────────────────
let argomenti = null;
function leggiArgomenti() {
  if (argomenti) return argomenti;
  let file = [];
  try { file = fs.readdirSync(CARTELLA).filter((f) => f.endsWith('.txt')).sort(); } catch (e) { console.warn('[Filo] argomenti della riflessione non letti:', e?.message || e); }
  const letti = file.map((f) => R().leggiArgomento(f.slice(0, -4), fs.readFileSync(path.join(CARTELLA, f), 'utf8')));
  for (const a of letti) if (a.errore) console.warn(`[Filo] argomento «${a.id}» non valido: ${a.errore}`);
  argomenti = letti.filter((a) => !a.errore);
  R().conosci(argomenti);
  return argomenti;
}
const frasiFatte = () => Object.fromEntries(leggiArgomenti().map((a) => [a.id, a.fatto]));

// ── Lo stato e la riga ──────────────────────────────────────────────────────
const leggiStato = async () => (await Storage().getRaw(STATO, null)) || {};
const salvaStato = (s) => Storage().setRaw(STATO, s);
const config = async () => R().normalizza((await Storage().getSettings()).riflessione);

// Una riga per giorno, com'è adesso: l'evento riscritto per ultimo.
const tutte = async () => [...new Map((await Filo().accaduti({ tipi: [T().RIFLESSIONE] }, { incognito: false })).map((e) => [e.giorno, e])).values()];
const rigaDi = async (giorno) => (await tutte()).find((e) => e.giorno === giorno) || null;
const vocePer = async ({ giorno, voce }) => ((await rigaDi(giorno)) || { voci: [] }).voci.find((v) => v.id === voce) || null;
// Le voci stanno solo nel filo: si riscrive l'evento intero, uno per volta, partendo sempre dall'ultimo.
let codaRiga = Promise.resolve();
function cambiaRiga(giorno, da, fn) {
  const p = codaRiga.then(async () => {
    const prima = await rigaDi(giorno);
    const r = { ts: (prima && prima.ts) || new Date(_dip.adesso()).toISOString(), da: (prima && prima.da) || da, voci: (prima && prima.voci) || [], ...(prima && prima.crediti ? { crediti: true } : {}) };
    const dopo = fn(r) || r;
    await require('./accaduti').riflessione({ ...dopo, giorno, titolo: R().titoloRiga(dopo, frasiFatte()) });
    return dopo;
  });
  codaRiga = p.then(() => {}, () => {});
  return p;
}
// Le novità di un compito ricorrente (#3452). Una riga nata da un giro chiesto a mano prende l'ora della riflessione che ci
// scrive dopo: resterebbe indietro nel filo, già letta.
async function aggiungiVoci(giorno, da, nuove) {
  await cambiaRiga(giorno, da, (r) => {
    const mie = nuove.some((v) => !v.chiesto) && r.voci.every((v) => v.chiesto);
    return { ...r, ts: mie ? new Date(_dip.adesso()).toISOString() : r.ts, da: da && da < r.da ? da : r.da, voci: [...r.voci, ...nuove] };
  });
  annuncia(nuove);
}
const annuncia = (voci, altro) => { try { _dip.annuncia((voci || []).flatMap((v) => v.cambi || []), altro); } catch (_) {} };
// Delle voci tolte: una riga rimasta vuota nel filo non c'è più, e la home aperta la toglie solo se rilegge tutto.
const righeCambiate = () => annuncia([], { righe: true });

// ── Le fonti ────────────────────────────────────────────────────────────────
const ora = (ts) => new Date(ts).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
const busta = (tipo, testo) => globalThis.SN_ESTERNO.imbusta({ tipo, testo, conIntestazione: true, max: Infinity });

const risponde = (e, parole) => (e.dove === 'comando' ? P().comandoPer(e.testo, parole) : require('./codaFilo').rispostaImparata(e.testo, parole, { incognito: false }));
// Le ricerche e i comandi a vuoto che nessuna parola imparata copre: una per testo, la prima volta. Che la ricerca adesso
// trovi qualcosa non basta a scartarla: può essere la domanda fatta in chat subito dopo, con la stessa parola.
async function aVuoto(eventi, parole) {
  const viste = new Map();
  for (const e of eventi) {
    const k = `${e.dove}|${P().pulisci(e.testo)}`;
    if (e.risultati === 0 && !viste.has(k)) viste.set(k, e);
  }
  const out = [];
  for (const e of viste.values()) {
    if (!(await risponde(e, parole))) out.push(e);
  }
  return out;
}
// Cosa troverebbe adesso la stessa ricerca, per dire al modello se la risposta c'è già. La ricerca serve la home e dà i
// dati del disco: le pagine passano dallo stesso filtro della giornata, e senza `pagine` restano fuori.
async function adessoTrova(e, { pagine }) {
  if (e.dove === 'comando') return '';
  const r = await require('./codaFilo').cerca(e.testo, { incognito: false });
  const cose = new Set();
  if (pagine) {
    const trovate = r.pagine.map((p, i) => ({ ...p, id: `t${i}`, ts: p.ts || new Date(0).toISOString() }));
    const voci = await require('./contestoFilo').vociDiPagine(trovate, [], { chiuse: true }).catch(() => []);
    // Trovata solo nel contenuto: di una delicata nemmeno il sito, o si direbbe che quella parola è scritta lì.
    const nelContenuto = new Set(trovate.filter((p) => p.estratto).map((p) => p.id));
    for (const v of voci) if (!((v.delicata || v.casa) && nelContenuto.has(v.id))) cose.add(breve(globalThis.SN_TRATTO_VIVO.frasePagina(v), 160));
  }
  for (const m of r.messaggi) cose.add(`«${breve(m.testo, 120)}»`);
  return cose.size ? `; adesso trova ${[...cose].slice(0, 3).join(', ')}` : '';
}
// Chi ha fatto un cambio, fra le vie del registro, quando l'ha fatto Filo: un cambio a mano annullato non è un suo errore.
const VIE_DI_FILO = new Set(['chat', 'assistente', 'riflessione', 'posta', 'filo']);

// `pagine`: l'interruttore «Manda al modello le pagine visitate». La riflessione parte da sola: spento, non ne vede.
const FONTI = {
  async giornata({ da, a, pagine = false }) {
    const r = await require('./osservazioniPerModello').espandiFilo(da, a, { max: MAX_GIORNATA, pagine });
    if (!r || !r.righe) return { cose: 0, testo: 'Niente nel filo.' };
    const taglio = r.righe < r.totale ? `\n[La giornata è più lunga: qui le prime ${r.righe} righe di ${r.totale}.]` : '';
    return { cose: r.righe, testo: busta('FILO_ACCADUTI', r.testo) + taglio };
  },
  async barra({ da, a, parole, pagine = false }) {
    const eventi = (await Filo().accaduti({ tipi: [T().BARRA], da }, { incognito: false })).filter((e) => e.ts < a);
    const vuote = await aVuoto(eventi, parole);
    const righe = [];
    for (const e of eventi) {
      const esito = e.risultati ? (e.dove === 'comando' ? 'riconosciuto' : `${e.risultati} risultati`) : (vuote.includes(e) ? `niente, da guardare${await adessoTrova(e, { pagine })}` : 'niente');
      righe.push(`- ${ora(e.ts)} ${e.dove === 'comando' ? 'comando' : 'ricerca nel filo'} «${e.testo}»: ${esito}`);
    }
    const note = P().voci(parole).map((v) => `- ${v.chiave}`);
    return {
      cose: vuote.length, vuote,
      testo: [
        busta('TESTO_SALVATO', righe.join('\n')),
        `Comandi ammessi a destra:\n${Object.entries(P().COMANDI).map(([k, v]) => `- ${k}: ${v}`).join('\n')}`,
        ...(note.length ? [`Parole già imparate:\n${busta('TESTO_SALVATO', note.join('\n'))}`] : []),
      ].join('\n\n'),
    };
  },
  async correzioni({ da, a }) {
    const tutti = await globalThis.SN_REGISTRO_CAMBI.tutti();
    const quando = new Map(tutti.map((e) => [e.id, e.ts]));
    // Dal cambio, non dal suo annullo: uno rimesso con «Rifai» non è più annullato, e l'annullo da solo non lo direbbe.
    const righe = tutti.map((e) => ({ e, ts: !e.annulla && VIE_DI_FILO.has(e.via) && e.annullatoDa ? quando.get(e.annullatoDa) : null }))
      .filter(({ ts }) => ts && ts >= da && ts < a).map(({ e, ts }) => `- ${ora(ts)} annullato: ${e.frase} (${e.provenienza})`);
    return { cose: righe.length, testo: righe.length ? busta('TESTO_SALVATO', righe.join('\n')) : 'Nessuna.' };
  },
  async impostazioni() {
    const action = { type: 'LEGGI_IMPOSTAZIONI' };
    const r = await require('./azioni/impostazioni').LEGGI_IMPOSTAZIONI(action, {});
    return { cose: 1, testo: require('./osservazioniPerModello').observationsForPrompt([{ ...action, _output: r.output }]) };
  },
};

// ── Le azioni ───────────────────────────────────────────────────────────────
// Una parola imparata vale solo se nasce da una ricerca vera di quella giornata, se a destra c'è qualcosa che la barra
// trova davvero, e se l'utente non l'ha già tolta: lo garantisce il codice, qualunque cosa abbia letto il modello.
async function controllaParola(action, { fonti, parole }) {
  const r = P().daTesto(action.valore, parole);
  // Quello che il controllo non sa leggere si ferma qui: l'esecutore potrebbe leggerlo in un altro modo.
  if (!r || r.rifiuto) return { errore: (r && r.rifiuto) || 'scrivi la parola e a cosa risponde: «bollette = enel energia»' };
  if (!r.parola) return { errore: 'qui si aggiungono parole, non si tolgono' };
  const chiave = P().chiaveDi(r.parola, r.a);
  if (parole[chiave]) return { errore: 'questa parola è già imparata' };
  const cambi = await Filo().cambi({ incognito: false });
  if (cambi.some((c) => (c.cambi || []).some((x) => x.chiave === `paroleBarra.${chiave}` && !x.dopo))) return { errore: 'la persona questa parola l\'ha già tolta: non si rimette' };
  const sola = { [chiave]: 2 };
  for (const e of (fonti.barra && fonti.barra.vuote) || []) {
    if (e.dove === 'comando' ? P().comandoPer(e.testo, sola) !== r.a : !P().alternative(e.testo, sola).length) continue;
    if (!(await risponde(e, sola))) return { errore: `«${r.a}» nel filo non trova niente: usa meno parole, che stiano tutte insieme in un titolo o in un messaggio` };
    return { fonte: `Alle ${ora(e.ts)} hai ${e.dove === 'comando' ? `scritto «${e.testo}»` : `cercato «${e.testo}»`} e non c'era niente` };
  }
  return { errore: 'a sinistra va la parola di una ricerca o di un comando segnati «da guardare»' };
}
const CONTROLLI = { paroleBarra: controllaParola };

const breve = (s, n = 300) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// L'azione sta fra quelle dell'argomento? Si guarda prima di proporla e di nuovo al sì.
function esamina(argomento, action) {
  const setter = action.type === 'IMPOSTA_PREFERENZA' ? globalThis.SN_PREF.setterDellaChiave(action.chiave) : null;
  const scrive = setter && Array.isArray(setter.scrive) ? setter.scrive : [];
  return { setter, scrive, permessa: R().permessa(argomento, action.type, scrive) };
}
// Cosa farebbe un sì, con la frase che la stessa cosa ha una volta fatta: la voce non cambia parole fra prima e dopo.
// '' se non cambierebbe niente.
async function frasePrima(action, setter, describe) {
  if (setter) {
    try {
      const ora = await Storage().getSettings();
      const K = globalThis.SN_CAMBI;
      const cambi = K.cambiImpostazioni(ora, { ...ora, ...setter.build(action.valore, ora).partial }, Storage().normalizza);
      if (!cambi.length) return '';
      const f = K.frase({ tipo: 'impostazioni', cambi });
      if (f) return breve(f);
    } catch (_) {}
  }
  return breve(String(describe || '').split('\n')[0]);
}
// La proposta salvata può arrivare da un filo importato: al sì si fa solo se l'argomento la prevede e se è quello che la
// voce dice, mai un'altra cosa sotto la stessa frase. → l'azione da eseguire, coi soli campi guardati qui, o null.
async function eQuelloCheDice(v) {
  try {
    const { azione } = Tools().allaLettera(v.azione);
    if (!azione) return null;
    const { setter, permessa } = esamina(leggiArgomenti().find((a) => a.id === v.argomento), azione);
    if (!permessa) return null;
    const frase = await frasePrima(azione, setter, globalThis.SN_ACTION_LEVELS.describe(azione));
    return !frase || frase === v.testo ? azione : null;
  } catch (_) { return null; }
}
const rifiutata = async (firma) => (await Filo().accaduti({ tipi: [T().RIFLESSIONE] }, { incognito: false }))
  .some((e) => e.voci.some((v) => v.firma === firma && v.stato === 'no'));

// Una chiamata del modello → { voce? , risposta }. Fuori dall'elenco dell'argomento non arriva nemmeno al gate.
async function unaAzione(grezza, giro) {
  const { fonte, perche } = grezza;
  if (grezza._argsError) return { risposta: `Errore: ${grezza._argsError}` };
  const { argomento, eseguite, voci } = giro;
  // Il controllo e l'esecutore leggono gli stessi campi, comunque il modello abbia chiamato lo strumento.
  const { azione: action, errore } = Tools().allaLettera(grezza);
  if (errore) return { risposta: `Errore: ${errore}.` };
  const { setter, scrive, permessa } = esamina(argomento, action);
  if (!permessa) return { risposta: 'Errore: questo argomento non può farlo.' };
  let daCodice = {};
  for (const k of scrive) {
    const controllo = CONTROLLI[k.replace(/\.\*$/, '')];
    if (controllo) daCodice = await controllo(action, { fonti: giro.fonti, parole: (await Storage().getSettings()).paroleBarra || {} });
    if (daCodice.errore) return { risposta: `Errore: ${daCodice.errore}.` };
  }
  const firma = JSON.stringify({ ...action, _callId: undefined });
  if (voci.some((v) => v.firma === firma)) return { risposta: 'Già proposto: decide la persona.' };
  if (await rifiutata(firma)) return { risposta: 'Errore: la persona ha già detto di no.' };
  const res = await _dip.esegui(action, { via: 'riflessione', origine: 'automazione', contesto: eseguite });
  const voce = {
    id: `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, argomento: argomento.id, titolo: argomento.titolo,
    fonte: daCodice.fonte || breve(fonte), perche: breve(perche, 600), letto: argomento.fonti.map((f) => R().NOMI_FONTI[f]).join(', '),
  };
  if (res && res.needsConfirm) {
    const testo = await frasePrima(action, setter, res.describe);
    if (!testo) return { risposta: 'Era già così.' };
    return {
      voce: { ...voce, k: 'proposta', stato: 'attesa', firma, testo, azione: action, ...(res.needsConfirm === 3 ? { digita: { testo: String(res.describe || ''), avviso: res.avviso || '', guardiano: res.guardiano || '' } } : {}) },
      risposta: 'Proposto: decide la persona quando torna.',
    };
  }
  if (!res || !res.executed) return { risposta: `Non riuscito: ${breve((res && (res.error || (res.output && (res.output.perModello || res.output.error)))) || 'non si può fare', 600)}` };
  if (Tools().haRisultato(action.type)) {
    eseguite.push({ ...action, _output: res.output, _executed: true });
    return { risposta: require('./osservazioniPerModello').observationsForPrompt(eseguite.slice(-1)) || 'Fatto.' };
  }
  if (!res.cambi && res.output && res.output.invariato) return { risposta: 'Era già così.' };
  const cambi = (res.cambi || []).map((c) => c.id);
  const testo = (res.cambi || []).map((c) => c.frase).filter(Boolean).join('; ')
    || String(globalThis.SN_ACTION_LEVELS.describeDone({ ...action, _output: res.output }) || '').split('\n')[0];
  return { voce: { ...voce, k: 'fatta', testo: breve(testo), ...(cambi.length ? { cambi } : {}) }, risposta: `Fatto: ${testo}` };
}

// ── Il giro ─────────────────────────────────────────────────────────────────
class Interrotta extends Error {}

// Un argomento, dal primo messaggio all'esito: 'niente' (non c'era da chiedere), 'fatto', 'tetto', 'giri'.
async function unArgomento(argomento, s, cfg, segnale) {
  const imp = await Storage().getSettings();
  const contesto = { da: s.da, a: s.a, parole: imp.paroleBarra || {}, pagine: globalThis.SN_FILO_CONTESTO.pagineAlModello(imp) };
  const fonti = {};
  if (argomento.serve) {
    fonti[argomento.serve] = await FONTI[argomento.serve](contesto);
    if (!fonti[argomento.serve].cose) return 'niente';
  }
  for (const f of argomento.fonti) if (!fonti[f]) fonti[f] = await FONTI[f](contesto);
  const riga = await rigaDi(s.giorno);
  const voci = ((riga && riga.voci) || []).filter((v) => v.argomento === argomento.id);
  const testi = Object.fromEntries(Object.entries(fonti).map(([k, v]) => [k, v.testo]));
  const messages = R().messaggi(argomento, testi, voci);
  const tools = Tools().definizioniDi(argomento.azioni, { fonte: { type: 'string' }, perche: { type: 'string' } });
  const giro = { argomento, fonti, voci, eseguite: [] };
  const suo = s.argomenti[argomento.id] || (s.argomenti[argomento.id] = { tentativi: 0 });
  for (let n = 0; n < R().GIRI; n++) {
    if (segnale.aborted) throw new Interrotta();
    let costo = null;
    try { costo = await _dip.stima(globalThis.SN_FILO_CONTESTO.stimaToken(JSON.stringify({ messages, tools }))); } catch (_) {}
    if (!(costo > 0)) costo = R().COSTO_IGNOTO;
    if (!R().entroIlTetto(cfg, s.speso, costo)) return 'tetto';
    // La spesa stimata si scrive prima: se Filo si chiude a metà chiamata, quella chiamata si è pagata lo stesso.
    if (!n) suo.tentativi += 1;
    s.speso += costo;
    await salvaStato(s);
    let r;
    const partita = Date.now();
    try { r = await _dip.chiama({ messages, tools, signal: segnale }); } catch (e) {
      if (segnale.aborted) throw new Interrotta();
      if (CONFIG.has(e && e.code) || globalThis.SN_WALLET.isTettoRaggiunto(e)) { s.speso -= costo; suo.tentativi -= n ? 0 : 1; }
      throw e;
    }
    if (r.usd > 0) s.speso += r.usd - costo;
    s.modelloMs = (s.modelloMs || 0) + Date.now() - partita;
    s.creditiDetti = false;
    await salvaStato(s);
    const toolCalls = (r.toolCalls || []).map((c, i) => ({ ...c, id: c.id || `r${n}_${i}` }));
    if (!toolCalls.length) return 'fatto';
    messages.push(Tools().assistantMessage({ text: r.text, toolCalls, reasoningDetails: r.reasoningDetails }));
    for (const action of Tools().toolCallsToActions(toolCalls)) {
      if (segnale.aborted) throw new Interrotta();
      const { voce, risposta } = await unaAzione(action, giro);
      if (voce) {
        voci.push(voce);
        await cambiaRiga(s.giorno, s.da, (x) => ({ ts: x.ts, da: x.da, voci: [...x.voci, voce] }));
      }
      messages.push(Tools().toolMessage(action._callId, risposta));
    }
  }
  return 'giri';
}

let inCorso = null;
// Tutta la giornata, dal punto in cui era. → { giorno, esito: 'finita' | 'interrotta' | 'crediti' | 'config' | 'errore' }.
function rifletti(giorno, segnale) {
  if (inCorso) return inCorso;
  inCorso = (async () => {
    const cfg = await config();
    const vecchio = await leggiStato();
    const s = R().statoPer(vecchio, giorno, R().finestra(giorno, { finePrima: vecchio.finePrima, adesso: _dip.adesso() }));
    delete s.riprovaDopo;
    const ferma = async (perche, extra) => { Object.assign(s, extra); await salvaStato(s); return { giorno, esito: perche }; };
    let guasto = false;
    for (const a of R().daFare(s, leggiArgomenti(), cfg)) {
      const prima = ((await rigaDi(giorno)) || { voci: [] }).voci.length;
      const mostra = async () => { const r = await rigaDi(giorno); if (r && r.voci.length > prima) annuncia(r.voci.slice(prima)); };
      try {
        const esito = await unArgomento(a, s, cfg, segnale);
        s.argomenti[a.id] = { ...(s.argomenti[a.id] || {}), esito };
        await salvaStato(s);
        await mostra();
      } catch (e) {
        await mostra();
        if (e instanceof Interrotta) return ferma('interrotta');
        if (globalThis.SN_WALLET.isTettoRaggiunto(e)) {
          // Una volta sola, finché il limite non si azzera: una riga ogni mattina sarebbe un sollecito.
          if (!s.creditiDetti) { await cambiaRiga(giorno, s.da, (x) => ({ ...x, crediti: true })); annuncia([]); }
          return ferma('crediti', { creditiDetti: true, riprovaDopo: _dip.adesso() + ATTESE.crediti });
        }
        if (CONFIG.has(e && e.code)) return ferma('config', { riprovaDopo: _dip.adesso() + ATTESE.config });
        console.warn(`[Filo] riflessione, argomento «${a.id}»:`, e?.message || e);
        guasto = true;
      }
    }
    // Un argomento guasto si riprova più tardi, finché gli restano tentativi: gli altri sono già chiusi.
    if (guasto && R().daFare(s, leggiArgomenti(), cfg).length) return ferma('errore', { riprovaDopo: _dip.adesso() + ATTESE.errore });
    // Riletta, anche se dopo: la riga che diceva il contrario se ne va.
    if (((await rigaDi(giorno)) || {}).crediti) { await cambiaRiga(giorno, s.da, (x) => ({ ts: x.ts, da: x.da, voci: x.voci })); annuncia([]); }
    await salvaStato(R().chiudiGiorno(s));
    return { giorno, esito: 'finita' };
  })().finally(() => { inCorso = null; });
  return inCorso;
}

// L'ultima giornata prima di oggi in cui Filo è stato usato, fra gli ultimi sette giorni: si cerca una volta al giorno.
let usoDi = { oggi: null, giorno: null };
const NON_USO = () => new Set([T().SISTEMA, T().NOTIFICA, T().TIMER_SCATTATO, T().RIFLESSIONE]);
async function ultimoUso(oggi) {
  if (usoDi.oggi === oggi) return usoDi.giorno;
  const inizio = R().inizioDi(oggi);
  const da = new Date(inizio - 7 * 86400e3).toISOString();
  const eventi = await require('./contestoFilo').eventiDa(da, false);
  const messaggi = (await globalThis.SN_FILO_CHATS.list()).flatMap((c) => (c.messages || []).filter((m) => m.role === 'user').map((m) => m.ts));
  const ts = [...eventi.filter((e) => !NON_USO().has(e.tipo) && e.via !== 'riflessione' && e.autore !== 'automazione').map((e) => e.ts), ...messaggi];
  const ultimo = Math.max(0, ...ts.map((t) => Date.parse(t)).filter((t) => t >= Date.parse(da) && t < inizio));
  usoDi = { oggi, giorno: ultimo ? R().giornoDi(ultimo) : null };
  return usoDi.giorno;
}

// Dopo la giornata, i compiti ricorrenti che toccano oggi (#3452), nella stessa riga. Hanno un tetto loro.
async function poiCompiti(d, segnale) {
  if (segnale.aborted || d.esito === 'interrotta' || d.esito === 'crediti') return d;
  const Compiti = require('./compitiRicorrenti');
  if (!(await Compiti.daFareOggi())) return d;
  const compiti = await Compiti.notte({ segnale, giorno: d.giorno });
  if (ATTESE[compiti]) await salvaStato({ ...(await leggiStato()), riprovaDopo: _dip.adesso() + ATTESE[compiti] });
  return { ...d, compiti: compiti || 'finiti' };
}

// Un'occhiata: se è il momento, riflette; mentre lavora guarda se l'utente torna.
let alLavoro = false;
// Il lavoro vero, non l'occhiata: chi chiude Filo per aggiornarlo lo lascia finire (#4296).
let riflette = false;
const staRiflettendo = () => riflette || !!inCorso;
async function controlla() {
  if (alLavoro) return { parte: false, perche: 'occupata' };
  alLavoro = true;
  try { return await guarda(); } finally { alLavoro = false; }
}
async function guarda() {
  if (inCorso || typeof _dip.chiama !== 'function') return { parte: false, perche: 'occupata' };
  const fermoS = _dip.fermo();
  if (fermoS < R().LIMITI.pausaMin[0] * 60) return { parte: false, perche: 'in uso' };
  const cfg = await config();
  if (!cfg.acceso || fermoS < cfg.pausaMin * 60) return { parte: false, perche: cfg.acceso ? 'in uso' : 'spenta' };
  const s = await leggiStato();
  const adesso = _dip.adesso();
  if (s.riprovaDopo > adesso) return { parte: false, perche: 'attesa' };
  const base = { ora: adesso, cfg, fermoS, incognito: _dip.incognito(), fatti: s.fatti || [], ultimoUso: await ultimoUso(R().giornoDi(adesso)) };
  // La batteria si legge per ultima: è l'unica domanda che accende qualcosa.
  let d = R().decidi(base);
  // Con la giornata già riletta un compito che tocca oggi (nato stasera, o fermato prima) parte lo stesso.
  const soloCompiti = (x) => !x.parte && x.perche === 'già fatta';
  if (!d.parte && !(soloCompiti(d) && await require('./compitiRicorrenti').daFareOggi())) return d;
  d = R().decidi({ ...base, batteria: await _dip.batteria() });
  if (!d.parte && !soloCompiti(d)) return d;
  riflette = true;
  try {
    return await mentreFermo(async (segnale) => {
      if (!d.parte) return poiCompiti({ parte: true, giorno: R().giornoDi(adesso) }, segnale);
      return poiCompiti({ ...d, ...(await rifletti(d.giorno, segnale)) }, segnale);
    }, { fermo: () => _dip.fermo(), basta: () => _dip.incognito() });
  } finally { riflette = false; }
}

// Quello che Preferenze dice accanto al costo: quanto è durata l'ultima, e se l'ha fermata il tetto.
async function ultimaVolta() {
  const s = await leggiStato();
  return { durataMs: s.durataMs || null, alTetto: Object.values(s.argomenti || {}).some((v) => v && v.esito === 'tetto') };
}

let timer = null;
function avvia() {
  leggiArgomenti();
  if (timer) return;
  timer = setInterval(() => { controlla().catch((e) => console.warn('[Filo] riflessione:', e?.message || e)); }, GIRO_MS);
  if (timer.unref) timer.unref();
}

// ── Le risposte dell'utente ─────────────────────────────────────────────────
const rispondendo = new Set();
async function rispondi({ giorno, voce: id, si, confermato = false }, sender) {
  const v = ((await rigaDi(giorno)) || { voci: [] }).voci.find((x) => x.id === id && x.k === 'proposta');
  if (!v || v.stato !== 'attesa' || rispondendo.has(id)) return { ok: false, error: 'questa proposta non c\'è più' };
  if (si && v.digita && !confermato) return { ok: false, error: 'conferma', digita: v.digita };
  rispondendo.add(id);
  try {
    let dopo = { stato: 'no' };
    if (si) {
      const azione = await eQuelloCheDice(v);
      if (!azione) return { ok: false, error: 'questa proposta non è una cosa che la riflessione può fare', nonVale: true };
      const res = await _dip.esegui(azione, { via: 'riflessione', confirmed: true, nelFilo: 'conferma', sender });
      if (!res || !res.executed) return { ok: false, error: breve((res && (res.error || (res.output && res.output.error))) || 'non è riuscito') };
      const cambi = (res.cambi || []).map((c) => c.id);
      const testo = breve((res.cambi || []).map((c) => c.frase).filter(Boolean).join('; '));
      dopo = { stato: 'fatta', ...(testo ? { testo } : {}), ...(cambi.length ? { cambi } : {}) };
    }
    const nuova = { ...v, ...dopo };
    await cambiaRiga(giorno, null, (x) => ({ ...x, voci: x.voci.map((y) => (y.id === id ? nuova : y)) }));
    annuncia([nuova]);
    return { ok: true };
  } finally { rispondendo.delete(id); }
}
// Uno scarto ripensato (#4505), o con `da: 'fatta'` un sì disfatto: la proposta torna ad aspettare.
async function ripensa({ giorno, voce: id, da = 'no' }) {
  let tornata = null;
  const torna = ({ cambi, ...v }) => (tornata = { ...v, stato: 'attesa' });
  await cambiaRiga(giorno, null, (r) => ({ ...r, voci: r.voci.map((v) => (v.id === id && v.k === 'proposta' && v.stato === da ? torna(v) : v)) }));
  if (!tornata) return { ok: false, error: 'questa proposta non c\'è più' };
  annuncia([tornata]);
  return { ok: true };
}

module.exports = { CONFIG, cambiaRiga, righeCambiate, aggiungiVoci, imposta, avvia, controlla, staRiflettendo, rifletti, rispondi, ripensa, tutte, vocePer,leggiArgomenti, ultimoUso, ultimaVolta, FONTI, _dip, _dimenticaUso: () => { usoDi = { oggi: null, giorno: null }; } };
globalThis.SN_RIFLESSIONE_MAIN = module.exports;
