// La salute del computer (#4268): quando guardare, quando dirlo, il lavoro dopo il sì e come si torna indietro. Cosa si
// può toccare lo decide src/shared/saluteComputer.js, chi lo tocca sta in file.js e avvii.js. I messaggi stanno nel filo
// normale. Regole: patterns/il-modello-propone-e-il-codice-tocca-il-computer.md. Prove: tests/unit/saluteGiro.test.mjs.
'use strict';

const crypto = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const File = require('./file');
const Lettura = require('./lettura');
const Offerte = require('./offerte');
const Passi = require('./passi');
const { variabileDiProva } = require('../../variabiliDiProva');

const S = () => globalThis.SN_SALUTE;
const SS = () => globalThis.SN_SALUTE_SISTEMA; // ciò che chiede l'amministratore (#4269)
const Storage = () => globalThis.SN_STORAGE;
const electron = () => { try { return require('electron'); } catch (_) { return {}; } };

const STATO = 'filo_salute';
const GIRO_MS = 30 * 1000;
const PAUSA_S = 5 * 60;
const GIORNO = 24 * 60 * 60 * 1000;
const PIANI_TENUTI = 20;
const ATTESA_MODELLO_MS = 60 * 1000;
const ATTESA_OFFERTE_MS = 80 * 1000;
const ATTESA_BREVE_MS = 3 * 1000;
const RIPROVA_MS = 10 * 60 * 1000;

const _dip = {
  chiama: null,             // ({ messages, signal }) → { text }; lo dà chiamateModello.js
  annuncia: () => {},       // un messaggio nuovo nel filo
  cambiata: () => {},       // un piano è cambiato: le home aperte lo rileggono
  leggi: (o) => Lettura.leggi(o),
  disco: () => Lettura.disco(),
  processi: () => Lettura.processi(),
  programmi: () => Lettura.programmi(),
  avvii: () => Lettura.avvii(),
  cambiaAvvio: (...a) => Lettura.cambiaAvvio(...a),
  togli: (v, o) => File.togli(v, o),
  offerte: (o) => Offerte.leggi(o),           // Windows Update, NVIDIA, gli account; null fuori da Windows
  dettagli: (programmi) => Offerte.dettagli(programmi),
  poteri: (voci, o) => require('./poteri').apri(voci, o),
  corrente: () => Offerte.corrente(),
  difesa: () => Offerte.difesa(),             // l'antivirus di Windows è acceso? null se non si sa
  riavvia: () => Offerte.riavvia(),
  avviato: () => Date.now() - os.uptime() * 1000,
  sveglio: () => { const b = electron().powerSaveBlocker; if (!b) return () => {}; const n = b.start('prevent-app-suspension'); return () => b.stop(n); },
  adesso: () => Date.now(),
  fermo: () => electron().powerMonitor.getSystemIdleTime(),
  cartella: () => path.join(require('../datiFilo').cartella(), 'custodia-salute'),
  scaricamenti: () => require('../downloads').downloadsDir(),
  intervista: async () => { const o = await globalThis.SN_FILO_MEMORY.getOnboarding(); return { finita: !o || !!o.done, da: Date.parse(o && o.startedAt) || 0 }; },
  turnoInCorso: () => require('../turniInCorso').occupato(),
  conta: (esito) => { try { require('../contatoriHomePagina').misura('proposta', 'salute_computer', esito); } catch (_) {} },
};
function imposta(d) { Object.assign(_dip, d || {}); }

const normale = (fn) => require('../../shim/storage').runNormale(fn);
const config = async () => S().normalizza((await Storage().getSettings()).salute);

// ── Lo stato ────────────────────────────────────────────────────────────────
// Una copia in memoria, scritta a ogni passo: se il computer si spegne a metà si sa dove si era arrivati.
let stato = null;
async function carica() {
  if (stato) return stato;
  const s = await normale(() => Storage().getRaw(STATO, null));
  if (stato) return stato;
  // `trovati`, `disco`, `base`, `visti`, `cerca`, `spesa`: della lettura lunga e dei controlli (lunga.js).
  stato = { letta: 0, proposta: 0, detta: null, daNonToccare: [], spenti: {}, riaccesi: [], dubbiChiusi: [], piani: [], offerte: null, programmiChiesti: [], tornati: [], biosDetto: '', trovati: [], disco: { visto: 0 }, ...(s && typeof s === 'object' ? s : {}) };
  // Un lavoro rimasto «in corso» è di un Filo che si è chiuso: riprende dal suo «Continua».
  for (const p of stato.piani) if (p.stato === 'lavoro') { p.stato = 'ferma'; p.interrotto = true; p.attende = false; }
  return stato;
}
let scritture = Promise.resolve();
function salva(id) {
  const copia = JSON.parse(JSON.stringify(stato));
  scritture = scritture.then(() => normale(() => Storage().setRaw(STATO, copia))).catch((e) => console.warn('[Filo] salute non salvata:', e?.message || e));
  if (id) _dip.cambiata(id);
  return scritture;
}
const pianoDi = (id) => stato.piani.find((p) => p.id === id) || null;
const ultimo = (stati) => [...stato.piani].reverse().find((p) => stati.includes(p.stato)) || null;
const attivo = (id, stati) => { const p = id ? pianoDi(id) : ultimo(stati); return p && stati.includes(p.stato) ? p : null; };
const passata = (p, v) => p.fatte.some((x) => x.id === v.id) || p.saltate.some((x) => x.id === v.id);
// Una voce con la sua chiave vale per quella cosa sola: il nome di un file non deve fermare un programma che gli somiglia.
const nomiDaLasciare = () => stato.daNonToccare.filter((x) => !x.chiave).map((x) => x.nome);

// ── Scrivere nel filo ───────────────────────────────────────────────────────
// Una richiesta fatta in chat ha la sua risposta: il messaggio aspetta che quel turno finisca, o ci finirebbe in mezzo.
async function dopoIlTurno() {
  for (let n = 0; n < 1200 && _dip.turnoInCorso(); n++) await new Promise((r) => setTimeout(r, 150));
}
async function scrivi(testo, salute, { nome = false } = {}) {
  await dopoIlTurno();
  return normale(async () => {
    const corrente = await require('../codaFilo').chatCorrente();
    const chat = corrente ? corrente.id : crypto.randomUUID();
    // Il dubbio e certe cose trovate (`nome`) portano un nome scritto da altri. Segnare anche gli altri messaggi farebbe
    // chiedere conferma a ogni «non toccare Java».
    const esterno = nome || (salute && salute.tipo === 'dubbio') ? { esterno: globalThis.SN_FILO_CONTESTO.ESTERNO_RACCONTO } : {};
    const scritta = await globalThis.SN_FILO_CHATS.append(chat, { role: 'filo', text: testo, spontaneo: true, ...esterno, salute });
    const i = scritta ? scritta.messages.length - 1 : 0;
    const ts = (scritta && scritta.messages[i] && scritta.messages[i].ts) || new Date().toISOString();
    _dip.annuncia({ chat, i, ts, testo, fuso: false, salute });
    return { chat };
  });
}

// ── Guardare ────────────────────────────────────────────────────────────────
let leggendo = null;
// Su Mac la cartella Download la fa aprire il sistema con una domanda: lì solo se l'ha chiesto l'utente.
function guarda({ chiesto = false } = {}) {
  if (leggendo) return leggendo;
  leggendo = (async () => {
    const l = await _dip.leggi({ scaricamenti: process.platform === 'darwin' && !chiesto ? '' : _dip.scaricamenti() });
    const s = await carica();
    s.letta = _dip.adesso();
    // Un avvio spento da Filo che ora parte: o l'ha riacceso l'utente, o si è rimesso da solo. Si chiede una volta, e il
    // piano non lo ripropone.
    const cfg = await normale(config);
    for (const v of l.avvii) if (s.spenti[v.id]) { lunga.riacceso(s, v, s.spenti[v.id].ts, cfg); delete s.spenti[v.id]; if (!s.riaccesi.includes(v.id)) s.riaccesi.push(v.id); }
    l.avviiTotali = l.avvii.length;
    await salva();
    return l;
  })().finally(() => { leggendo = null; });
  return leggendo;
}
let cercando = null;
const lette = (o) => !!(o && o.windows && o.driver);
// Cercare gli aggiornamenti può durare minuti: la risposta di oggi vale fino a domani, e una mancata non cancella l'ultima
// buona. `driver` false: sono spenti, e a NVIDIA non si chiede.
function cerca({ chiesto = false, driver = null } = {}) {
  cercando = cercando || (async () => {
    const s = await carica();
    const conNvidia = driver ?? (await normale(config)).driver;
    const o = await _dip.offerte({ chiesto, driver: conNvidia, prima: (s.offerte && s.offerte.nvidia) || null });
    const nuove = o && { ...o, conNvidia, quando: _dip.adesso() };
    if (nuove && (lette(nuove) || !lette(s.offerte))) { s.offerte = nuove; await salva(); }
    return nuove;
  })().catch((e) => { console.warn('[Filo] salute, aggiornamenti non letti:', e?.message || e); return { windows: null, driver: null }; }).finally(() => { cercando = null; });
  return cercando;
}
/**
 * `vanno`: le ultime bastano anche se vecchie, e intanto si rinfrescano. `ripiego`: se non arriva risposta valgono le
 * ultime. `cerco: true` in ciò che torna: il tempo è finito e la ricerca va avanti.
 */
async function offerte({ chiesto = false, aspetta = true, entro = 0, driver = true, vanno = false, ripiego = false } = {}) {
  const { offerte: o } = await carica();
  if (lette(o) && (o.conNvidia || !driver) && _dip.adesso() - o.quando < GIORNO) return o;
  if (!aspetta) return o;
  const p = cerca({ chiesto: chiesto && !vanno, driver });
  // Quale antivirus è acceso può essere cambiato: su un dato vecchio non si toglie, si chiede.
  if (vanno && lette(o)) return { ...o, antivirus: { ...o.antivirus, difesa: false } };
  let t;
  const r = await (entro ? Promise.race([p, new Promise((ok) => { t = setTimeout(() => ok({ windows: null, driver: null, cerco: true }), entro); })]).finally(() => clearTimeout(t)) : p);
  return ripiego && r && !lette(r) && o ? { ...o, ...r, windows: r.windows || o.windows, driver: r.driver || o.driver, nvidia: r.nvidia || o.nvidia, bios: r.bios || o.bios } : r;
}
// Gli avvii che si possono proporre: dell'utente, e mai uno che ha già voluto riacceso.
const mostrabile = (l) => SS().conNegozio({ ...l, avvii: l.avvii.filter((v) => v.mio && !stato.riaccesi.includes(v.id)) });

async function giudica(l) {
  if (typeof _dip.chiama !== 'function') return null;
  const stop = new AbortController();
  const t = setTimeout(() => stop.abort(), ATTESA_MODELLO_MS);
  let utente = '';
  try { utente = os.userInfo().username; } catch (_) { /* senza nome non c'è niente da togliere */ }
  try {
    const r = await _dip.chiama({ messages: S().messaggi(l, { utente }), signal: stop.signal });
    return S().leggiRisposta(r && r.text, l);
  } catch (e) {
    console.warn('[Filo] salute, giudizio del modello mancato:', e?.message || e);
    return null;
  } finally { clearTimeout(t); }
}

// ── Il piano ────────────────────────────────────────────────────────────────
function ricomponi(p) {
  // La domanda sui programmi e il BIOS hanno voci loro: si può solo toglierne.
  if (p.genere) {
    const via = new Set([...p.fuori, ...nomiDaLasciare().flatMap((n) => S().combaciano(n, p.piano.voci).map((v) => v.id))]);
    p.piano.voci = p.piano.voci.filter((v) => !via.has(v.id) && !via.has(v.tipo));
    return;
  }
  p.piano = S().componi({ lettura: p.lettura, giudizio: p.giudizio, daNonToccare: nomiDaLasciare(), fuori: p.fuori, richiesti: p.richiesti, eliminabili: p.eliminabili || null, solo: p.solo || null, minuti: p.minuti || 0 });
  p.testo = S().testoProposta({ piano: p.piano, lettura: p.lettura, frase: p.giudizio ? p.giudizio.frase : '', chiesto: p.chiesto });
}
// Del computer si tiene ciò che serve al piano: l'elenco dei programmi e dei processi non resta scritto.
function ridotta(l) {
  const { programmi, consumi, memoria, installati, uso, offerte: o, chiedere, bios, ...resto } = l;
  return { ...resto, pezzi: (o && o.pezzi) || null };
}
// Chi chiede degli aggiornamenti di Windows e non ha posto chiede anche lo spazio: senza, non partono.
const soloDi = (gruppo, l) => (gruppo === 'windows' && (S().stretto(l.disco) || S().fermiPerSpazio(l)) ? [...S().DA_TOGLIERE, 'windows'] : [gruppo]);
function nominati(nome, l) {
  const tutti = (l.installati || []).filter((p) => S().tuttoIlNome(nome, p));
  const esatti = tutti.filter((p) => S().piatto(p.nome) === S().piatto(nome));
  return (esatti.length ? esatti : tutti).map((p) => p.id);
}
const daChiedere = (l) => (l.chiedere || []).filter((v) => !stato.programmiChiesti.includes(v.id));
// Ciò su cui l'utente ha già deciso non torna da sé sotto «Sistema tutto». Chi chiede apposta dei driver li rivede.
const giaDeciso = (driverChiesti) => ({ decisi: stato.programmiChiesti, tornati: driverChiesti ? [] : stato.tornati });

/**
 * Guarda, e se c'è qualcosa lo dice. `chiesto`: l'ha chiesto l'utente, quindi la risposta arriva sempre; `avvii`: ha
 * chiesto dei programmi che partono da soli; `richiesti`: i byte che gli servono; `gruppo`: un tipo solo; `nome`: un
 * programma da togliere; `minuti`: il tempo che ha; `promesso`: l'ultima risposta diceva «sto ancora cercando»;
 * `conCalma`: nessuno aspetta, la ricerca degli aggiornamenti dura quanto serve.
 * →{ esito, testo?, piano? }: senza niente da sistemare il testo lo dice chi ha chiesto (la chat, le Preferenze), e nel
 * filo non si scrive un messaggio.
 */
async function proponi({ chiesto = false, avvii = false, richiesti = 0, lettura = null, gruppo = '', nome = '', minuti = 0, promesso = false, conCalma = false } = {}) {
  const s = await carica();
  const impostazioni = await normale(() => Storage().getSettings());
  const scelte = S().normalizza(impostazioni.salute);
  if (S().INTERRUTTORI[gruppo]) scelte[S().INTERRUTTORI[gruppo]] = true; // chiesto apposta: vale per questa volta
  const delSistema = !avvii && !richiesti && !nome && (!gruppo || SS().DEL_SISTEMA.has(gruppo));
  // Chi chiede degli aggiornamenti aspetta la ricerca; chi chiede del computer ha subito una risposta.
  const aggiornamenti = ['windows', 'driver', 'bios'].includes(gruppo);
  const veloce = chiesto && !aggiornamenti;
  const [letta, o] = await Promise.all([lettura || guarda({ chiesto }), offerte({ chiesto, aspetta: delSistema, driver: scelte.driver, vanno: veloce, entro: veloce ? ATTESA_BREVE_MS : chiesto || (lettura && !conCalma) ? ATTESA_OFFERTE_MS : 0 })]);
  const l = mostrabile({ ...letta, offerte: o, ricerca: delSistema && gruppo !== 'programma' && o && !lette(o) ? (o.cerco ? 'cerco' : 'muto') : '' });
  const suoi = nome ? nominati(nome, l) : [];
  if (nome && !suoi.length) return { esito: 'niente', testo: 'Fra i programmi installati non trovo quello che dici.' };
  const guardaPassi = (aggressivi) => Passi.prepara(l, { dip: _dip, scelte, aggressivi, nominati: suoi, ...giaDeciso(gruppo === 'driver') });
  await guardaPassi([]);
  const resta = nome && !l.nonAdmin && !l.passi.some((v) => v.tipo === 'programma') && l.lasciati.find((v) => v.tipo === 'programma');
  if (resta) return { esito: 'niente', testo: `Quello non lo tolgo: ${resta.motivo}.` };
  if (gruppo === 'bios') return l.bios ? proponiBios(l.bios) : { esito: 'niente', testo: SS().niente('bios', o, { nonAdmin: !!o && o.admin === false }) };
  const firma = S().firma(l, { avvii: l.avvii.filter((v) => !S().protetto(v)).length });
  if (!chiesto) {
    const presto = !promesso && s.proposta && _dip.adesso() - s.proposta < S().FRA_PROPOSTE;
    if (!S().valeLaPena(l)) {
      if (!l.bios || presto || s.biosDetto === l.bios.nuova.versione) return { esito: 'niente' };
      s.parlato = oggi();
      return proponiBios(l.bios);
    }
    if (!S().peggiora(s.detta, firma) || presto) return { esito: 'già detto' };
  }
  const solo = nome ? ['programma'] : gruppo ? soloDi(gruppo, l) : null;
  const serveIlModello = !suoi.length && (!solo || solo.some((t) => ['avvio', 'installatore', 'programma'].includes(t)));
  const chiuso = !serveIlModello || (globalThis.SN_LIVELLI_PRIVACY.regola(impostazioni).livello === 'sempre' && !(chiesto && avvii));
  const giudizio = chiuso ? null : await giudica(l);
  if (giudizio && giudizio.aggressivi && giudizio.aggressivi.length) await guardaPassi(giudizio.aggressivi);
  // A ricerca in corso non si sa chi altro usa il computer: la domanda sui programmi aspetta, o varrebbe già come fatta.
  const dubbi = l.ricerca === 'cerco' || (solo && !solo.includes('programma')) ? [] : gruppo ? l.chiedere : daChiedere(l);
  const p = {
    id: crypto.randomUUID(), ts: _dip.adesso(), stato: 'proposta', chiesto, richiesti, giudizio, alModello: !chiuso && !!giudizio, lettura: ridotta(l), fuori: [], fatte: [], saltate: [],
    solo, minuti, nominati: suoi, chiedere: dubbi, bios: solo ? null : l.bios,
  };
  ricomponi(p);
  const taciuto = !p.testo || (!chiesto && !S().problemi(l).length && (giudizio ? !giudizio.parla : p.piano.libera + p.piano.dopo < S().GB && !SS().valeLaPena(l)));
  // Tacere non è averlo detto: la settimana dopo si rigiudica, e un driver intanto è invecchiato.
  if (taciuto && !chiesto) { await salva(); return { esito: 'niente' }; }
  // Senza la risposta del modello non si è deciso niente: la prossima lettura riprova.
  if (giudizio || chiuso) s.detta = firma;
  if (chiesto && l.ricerca === 'cerco') s.daDire = 'promessa';
  if (chiesto && !p.piano.voci.length) {
    await salva();
    if (p.chiedere.length) return chiediProgrammi(p.chiedere, '', S().inSospeso(l));
    if (p.bios) return proponiBios(p.bios);
    return { esito: 'niente', testo: minuti && l.passi.length ? 'In quel tempo non ci sta niente di quello che serve: scegli un momento più lungo.' : solo && (nome || SS().DEL_SISTEMA.has(gruppo)) ? SS().niente(gruppo || 'programma', o, { nonAdmin: l.nonAdmin }) || p.testo : p.testo };
  }
  s.detta = firma;
  if (!chiesto) { s.proposta = _dip.adesso(); s.parlato = oggi(); }
  if (!p.piano.voci.length) p.stato = 'solo testo';
  const { detto } = await presenta(p, 'proposta');
  if (!chiesto) await detto;
  if (p.piano.voci.length) _dip.conta('mostrata');
  return { esito: 'detto', id: p.id, testo: p.testo, piano: p.piano };
}
const oggi = () => globalThis.SN_RIFLESSIONE.giornoDi(_dip.adesso());
const IN_ATTESA = ['proposta', 'scelta', 'vuota', 'ferma'];
const suoiId = (x) => (x.scelte || x.piano.voci).map((v) => v.id);
// Una proposta nuova prende il posto di una vecchia solo se dice già ciò che diceva lei: «togli Opera» non butta via il
// BIOS che aspetta, né ciò che Filo ha promesso di ripetere a un'ora.
function prendeIlPosto(p, x) {
  if (!IN_ATTESA.includes(x.stato) || x.rimandata || (x.genere || '') !== (p.genere || '')) return false;
  const tuttoIlComputer = !p.genere && !p.solo && !p.minuti && !(x.nominati || []).length;
  const sue = new Set(suoiId(p));
  return p.genere === 'bios' || tuttoIlComputer || suoiId(x).every((v) => sue.has(v));
}
// Il piano entra nello stato e il suo messaggio nel filo. `detto` è a parte: in chat il messaggio aspetta la fine del turno,
// e chi lo aspettasse da lì dentro non finirebbe mai.
async function presenta(p, tipo) {
  const prima = stato.piani.filter((x) => prendeIlPosto(p, x));
  for (const x of prima) x.stato = 'superata';
  p.detto = _dip.adesso();
  const vecchi = stato.piani.length + 1 - PIANI_TENUTI;
  stato.piani = [...stato.piani.filter((x, n) => n >= vecchi || x.rimandata), p];
  await salva();
  for (const x of prima) _dip.cambiata(x.id);
  const detto = scrivi(p.testo, { id: p.id, tipo }).then((dove) => { p.chat = dove.chat; return salva(); });
  detto.catch((e) => console.warn('[Filo] salute, messaggio non scritto:', e?.message || e));
  return { detto };
}

// ── Ciò che si chiede a parte (#4269) ───────────────────────────────────────
const pianoFisso = (genere, voci, testo, altro) => ({
  id: crypto.randomUUID(), ts: _dip.adesso(), stato: 'proposta', genere, chiesto: true, giudizio: null, alModello: false, fuori: [], fatte: [], saltate: [],
  lettura: { quando: _dip.adesso(), file: [], avvii: [] }, piano: { voci, lasciati: [], libera: 0, dopo: 0 }, testo, ...altro,
});
/** Una domanda sola per tutti i programmi dubbi: nessuno è già scelto, e non rispondere vuol dire lasciarli. */
async function chiediProgrammi(voci, di = '', poi = []) {
  const p = pianoFisso('programmi', [], SS().testoProgrammi(voci, poi), { stato: 'scelta', scelte: voci, di });
  stato.programmiChiesti.push(...voci.map((v) => v.id).filter((id) => !stato.programmiChiesti.includes(id)));
  await presenta(p, 'programmi');
  return { esito: 'detto', id: p.id, testo: p.testo, piano: p.piano, aParte: 'programmi' };
}
async function proponiBios(voce, di = '') {
  // L'età è quella della ricerca: un BIOS trovato la settimana scorsa si ricontrolla al sì.
  const p = pianoFisso('bios', [voce], SS().testoBios(voce), { di, ts: voce.letto || _dip.adesso() });
  stato.biosDetto = voce.nuova.versione;
  await presenta(p, 'bios');
  return { esito: 'detto', id: p.id, testo: p.testo, piano: p.piano, aParte: 'bios' };
}
async function scegli(id, ids) {
  await carica();
  const p = pianoDi(id);
  if (!p || p.stato !== 'scelta') return no(NON_CE);
  const voci = p.scelte.filter((v) => ids.includes(v.id));
  if (!voci.length) return no('non hai scelto niente');
  if (inLavoro()) return no(OCCUPATO);
  p.piano.voci = SS().ordina(voci);
  p.stato = 'proposta';
  return sistema(id);
}
async function rimanda(minuti) {
  await carica();
  const p = attivo('', ['proposta']);
  if (!p) return no(NON_CE);
  p.rimandata = _dip.adesso() + minuti * 60 * 1000;
  await salva(p.id);
  return { ok: true, quando: p.rimandata };
}
async function riavvia(id) {
  await carica();
  const p = pianoDi(id);
  if (!p || !daRiavviare(p)) return no('non c\'è più niente che aspetta un riavvio');
  if (inLavoro()) return no(OCCUPATO);
  return await _dip.riavvia() ? { ok: true } : no('Windows non ha voluto: riavvialo dal menu Start');
}
const daRiavviare = (p) => p.fatte.some((v) => v.riavvio && !v.tornata);
// Il driver che sta tornando: { id, voce, attende }. Non si scrive: a Filo chiuso a metà il resoconto è quello di prima.
let tornando = null;
async function indietro(id, voce) {
  await carica();
  const p = pianoDi(id);
  const v = p && p.fatte.find((x) => x.id === voce);
  if (!v || !SS().tornaDriver(v)) return no('il driver di prima non c\'è più');
  if (inLavoro()) return no(OCCUPATO);
  tornando = { id, voce, attende: false };
  const passo = { id: v.id, tipo: 'indietro', classe: v.classe, hw: v.hw, inf: v.ora ? v.ora.inf : '', prima: v.adesso.inf };
  const giro = Passi.giro([passo], { dip: _dip, aspetta: async (si) => { if (tornando.attende !== si) { tornando.attende = si; _dip.cambiata(id); } } });
  const lasciaDormire = _dip.sveglio();
  _dip.cambiata(id);
  try {
    const r = await giro.fai(passo);
    if (!r.ok) return no(SS().lasciatoPer(r.causa));
    v.tornata = true;
    stato.tornati.push(SS().tornato(v));
    return { ok: true };
  } finally {
    giro.chiudi();
    lasciaDormire();
    tornando = null;
    await salva(id);
  }
}

// ── Il lavoro ───────────────────────────────────────────────────────────────
const VECCHIO_MS = 12 * 60 * 60 * 1000;
const fermate = new Set();
const no = (error) => ({ ok: false, error });
const NON_CE = 'questo piano non c\'è più: chiedimi di guardare di nuovo il computer';
const OCCUPATO = 'sto ancora finendo un altro lavoro sul computer';
const inLavoro = () => !!tornando || stato.piani.some((p) => p.stato === 'lavoro');

// Un sì dato molto dopo: si rilegge. Se il piano di adesso toglie cose che il messaggio non diceva, serve un altro sì.
async function rileggi(p) {
  const prima = new Map(p.piano.voci.map((v) => [v.id, v]));
  const scelte = await normale(config);
  for (const t of p.solo || []) if (S().INTERRUTTORI[t]) scelte[S().INTERRUTTORI[t]] = true;
  // Senza risposta resta ciò che l'utente ha letto: ogni aggiornamento si ricontrolla comunque quando si installa.
  const [letta, o] = await Promise.all([p.genere ? null : guarda({ chiesto: p.chiesto }), p.genere === 'programmi' ? null : offerte({ chiesto: true, entro: ATTESA_OFFERTE_MS, driver: scelte.driver, ripiego: true, aspetta: p.genere === 'bios' || p.piano.voci.some((v) => SS().DEL_SISTEMA.has(v.tipo)) })]);
  p.ts = _dip.adesso();
  if (p.genere) {
    // Un programma lo ricontrolla per nome chi lo toglie; un BIOS si propone di nuovo solo se è ancora quello giusto.
    if (p.genere === 'bios') p.piano.voci = [SS().aggiornamenti(o || {}).bios].filter(Boolean);
    if (p.genere === 'bios' && p.piano.voci.length) p.testo = SS().testoBios(p.piano.voci[0]);
    return p.piano.voci.every((v) => prima.has(v.id));
  }
  const l = mostrabile({ ...letta, offerte: o });
  await Passi.prepara(l, { dip: _dip, scelte, aggressivi: (p.giudizio && p.giudizio.aggressivi) || [], nominati: p.nominati || [], ...giaDeciso((p.solo || []).includes('driver')) });
  p.lettura = ridotta(l);
  p.eliminabili = null;
  ricomponi(p);
  return p.piano.voci.every((v) => { const x = prima.get(v.id); return x && (x.subito || !v.subito) && (v.peso || 0) <= (x.peso || 0) * 1.1 + 50 * 1024 ** 2; });
}

// Il piano che un sì può far partire, per la conferma e per l'esecuzione. Senza id, l'ultimo in attesa.
function eseguibile(id) {
  const p = attivo(id, ['proposta', 'ferma']);
  if (!p) return no(NON_CE);
  // Un sì vale su ciò che l'utente ha letto: nel turno in cui nasce, la proposta non è ancora arrivata.
  if (!p.chat) return no('l\'utente non ha ancora visto la proposta: aspetta il suo sì');
  return inLavoro() ? no(OCCUPATO) : { ok: true, p };
}
// Ciò che la conferma mostra, e con cui si riconosce se intanto il piano è cambiato.
async function daConfermare() {
  const t = await inBallo();
  if (t) {
    const v = await lunga.vista(t.id);
    const testo = v.testo.replace(/\*/g, '');
    // Quale copia resta lo legge chi conferma; al modello va la frase senza il nome della cartella.
    return { id: t.id, testo: v.resta ? `${testo} ${v.resta}` : testo, perModello: testo, impronta: crypto.createHash('sha1').update(JSON.stringify([v.pulsanti[0], v.righe.map((x) => [x.id, x.nome, x.peso])])).digest('hex') };
  }
  await carica();
  const { p, error } = eseguibile('');
  if (!p) return { error };
  const voci = JSON.stringify(p.piano.voci.filter((v) => !passata(p, v)).map((v) => [v.id, !!v.subito]));
  return { id: p.id, testo: p.testo.replace(/\*/g, ''), impronta: crypto.createHash('sha1').update(voci).digest('hex') };
}

async function sistema(id) {
  const s = await carica();
  const domanda = id && await lunga.vista(id);
  if (domanda) return domanda.pulsanti.length ? { domanda: true, ...(await lunga.rispondi(id, domanda.pulsanti[0].risposta)) } : no(NON_CE);
  const e = id ? eseguibile(id) : no(NON_CE);
  if (!e.ok) return e;
  const { p } = e;
  if (p.genere === 'bios') {
    const manca = SS().mancaPerIlBios(await _dip.corrente());
    if (manca) { p.manca = manca; await salva(p.id); return no(manca.replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase())); }
  }
  if (p.stato === 'proposta' && !p.fatte.length && _dip.adesso() - p.ts > VECCHIO_MS) {
    p.stato = 'rilegge';
    await salva(p.id);
    let uguale = false;
    try { uguale = await rileggi(p); } finally { p.stato = p.piano.voci.length ? 'proposta' : 'solo testo'; }
    if (!uguale || !p.piano.voci.length) {
      p.testo = p.piano.voci.length ? `Da allora qualcosa è cambiato, ecco il piano di adesso. ${p.testo}` : p.genere ? 'Windows Update non lo propone più: resta quello che hai.' : [S().testoInOrdine(p.lettura, { richiesti: p.richiesti }), ...S().inSospeso(p.lettura)].join(' ');
      await salva(p.id);
      return { ok: true, cambiato: true, testo: p.testo };
    }
  }
  // Fra il controllo e qui si è aspettato il computer: può essere partito altro.
  if (inLavoro()) return no(OCCUPATO);
  fermate.delete(p.id);
  p.stato = 'lavoro';
  p.interrotto = false;
  p.rimandata = null;
  // Il piano può cambiare anche a lavoro partito: ciò che nel sì andava in custodia non diventa da eliminare.
  p.eliminabili = p.eliminabili || p.piano.voci.filter((v) => v.subito).map((v) => v.id);
  if (!p.prima) _dip.conta('accettata');
  await salva(p.id);
  const fine = lavora(p, s).catch(async (e) => {
    console.warn('[Filo] salute, lavoro fermato:', e?.message || e);
    p.stato = 'ferma';
    await salva(p.id);
  });
  return { ok: true, id: p.id, fine };
}

async function lavora(p, s) {
  const { inizia } = require('../lavoriInCorso');
  const chiudi = inizia({ tipo: 'salute', chat: p.chat || null, testo: 'Sistemo il computer' });
  const delSistema = p.piano.voci.filter((v) => SS().DEL_SISTEMA.has(v.tipo) && !passata(p, v));
  const aspetta = async (si) => { if (!!p.attende === si) return; p.attende = si; await salva(p.id); };
  const giro = delSistema.length ? Passi.giro(delSistema, { dip: _dip, aspetta }) : null;
  const lasciaDormire = giro ? _dip.sveglio() : () => {};
  try {
    if (!p.prima) {
      const [d, a] = await Promise.all([_dip.disco(), _dip.avvii().catch(() => null)]);
      p.prima = { liberi: d ? d.liberi : null, avvii: a ? a.length : null };
    }
    const programmi = (p.lettura.file || []).some((v) => v.tipo === 'installatore') ? await _dip.programmi().catch(() => []) : [];
    const dir = _dip.cartella();
    // Ciò che era finito in custodia un istante prima di uno spegnimento è già fatto.
    const gia = new Map((await File.custoditi(dir)).map((c) => [c.percorso, c.id]));
    // Il piano si rilegge a ogni voce: «non toccare Java» scritto adesso vale anche per questo lavoro.
    for (let v; (v = p.piano.voci.find((x) => !passata(p, x)));) {
      if (fermate.has(p.id)) { p.stato = 'ferma'; break; }
      // «Comincio» si scrive prima: se il computer si spegne a metà, si sa su cosa.
      p.ora = v.id;
      await salva(p.id);
      console.info(`[Filo] salute, comincio: ${v.tipo} ${v.id}`);
      let r;
      if (SS().DEL_SISTEMA.has(v.tipo)) r = await giro.fai(v);
      else if (v.tipo === 'avvio') r = await Passi.conTempo(spegni(v, s), SS().massimo(v));
      else if (v.percorso && gia.has(v.percorso)) r = { ok: true, peso: v.peso, custodia: gia.get(v.percorso) };
      else r = await Passi.conTempo(_dip.togli(v, { dir, programmi, processi: await _dip.processi(), adesso: _dip.adesso() }), SS().massimo(v));
      if (r.ok) p.fatte.push({ ...v, peso: r.peso == null ? v.peso : r.peso, custodia: r.custodia || '', quando: _dip.adesso(), ...(r.riavvio ? { riavvio: true } : {}), ...(r.ora ? { ora: r.ora } : {}), ...('difesa' in r ? { difesa: r.difesa } : {}) });
      else p.saltate.push({ id: v.id, tipo: v.tipo, nome: v.nome, programma: v.programma || '', causa: r.causa, ...(r.manca ? { manca: r.manca } : {}) });
      // Tolto da Filo e ritrovato: l'ha rimesso l'utente.
      if (r.ok && v.tipo === 'programma' && !s.programmiChiesti.includes(v.id)) s.programmiChiesti.push(v.id);
    }
  } finally {
    p.ora = null;
    p.attende = false;
    if (giro) { giro.chiudi(); s.offerte = Passi.offerteDopo(s.offerte, p.fatte); }
    lasciaDormire();
    chiudi();
  }
  if (p.stato === 'ferma') { await salva(p.id); return; }
  await finisci(p);
}
async function spegni(v, s) {
  // Se c'è già, lo stava spegnendo un Filo che si è chiuso: lo stato di prima è quello scritto allora.
  const gia = s.spenti[v.id];
  if (!gia) { s.spenti[v.id] = { ...v, prima: '', ts: _dip.adesso() }; await salva(); }
  const r = await _dip.cambiaAvvio(v, false);
  if (!r.ok) { delete s.spenti[v.id]; return { ok: false, causa: r.causa || 'permesso' }; }
  if (!gia) s.spenti[v.id].prima = r.prima || '';
  return { ok: true };
}
async function finisci(p) {
  const [d, a] = await Promise.all([_dip.disco(), _dip.avvii().catch(() => null)]);
  p.dopo = { liberi: d ? d.liberi : null, avvii: a ? a.length : null };
  const tolte = p.fatte.filter((v) => !v.tornata);
  lunga.pulito(stato);
  p.stato = tolte.length ? 'fatto' : 'niente fatto';
  p.scade = _dip.adesso() + S().GIORNI_CUSTODIA * GIORNO;
  const rifatto = !!p.resoconto; // «Rifai»: il messaggio e la domanda ci sono già
  p.finito = _dip.adesso();
  p.resoconto = testoFinale(p);
  await togliDaChiAspetta(p);
  // Un aggiornamento nuovo, il mese prossimo, è un'altra cosa da dire.
  if (stato.detta) stato.detta = { ...stato.detta, sistema: [] };
  if (rifatto) { await salva(p.id); return; }
  if (p.genere) {
    await salva(p.id);
    await scrivi(p.resoconto, { id: p.id, tipo: 'resoconto' });
    // Il sì al BIOS era «Aggiorna e riavvia»: il riavvio ne fa parte.
    if (p.genere === 'bios' && daRiavviare(p)) await _dip.riavvia();
    else await prossimoDubbio(pianoDi(p.di));
    return;
  }
  p.dubbi = S().dubbi(p.lettura, [...stato.dubbiChiusi, ...p.piano.lasciati.filter((x) => x.chiesto).map((x) => x.id)]).slice(0, 3).map((voce) => ({ voce, stato: 'da chiedere' }));
  await salva(p.id);
  await scrivi(p.resoconto, { id: p.id, tipo: 'resoconto' });
  await prossimoDubbio(p);
}
// Ciò che questo lavoro ha fatto esce dalle proposte che aspettano ancora, anche da quella rimandata a stasera.
async function togliDaChiAspetta(p) {
  const fatte = new Set(p.fatte.filter((v) => !v.tornata).map((v) => v.id));
  const resta = (v) => !fatte.has(v.id);
  for (const x of stato.piani) {
    const sue = x.scelte || x.piano.voci;
    if (x === p || !['proposta', 'scelta'].includes(x.stato) || sue.every(resta)) continue;
    if (!sue.some(resta))Object.assign(x, { stato: 'superata', rimandata: null });
    else if (x.scelte) Object.assign(x, { scelte: x.scelte.filter(resta), testo: SS().testoProgrammi(x.scelte.filter(resta)) });
    else {
      for (const k of ['file', 'avvii', 'passi']) if (x.lettura[k]) x.lettura[k] = x.lettura[k].filter(resta);
      ricomponi(x);
    }
    await salva(x.id);
  }
}
const testoFinale = (p) => {
  const fatte = p.fatte.filter((v) => !v.tornata);
  return p.genere === 'bios' ? SS().resocontoBios({ fatte, saltate: p.saltate })
    : S().testoResoconto({ prima: p.prima, dopo: p.dopo, fatte, saltate: p.saltate, piano: p.piano, scade: p.scade, mancaSpazio: Math.max(0, ...p.saltate.map((v) => v.manca || 0)), pezzi: p.lettura.pezzi });
};
// Una cosa alla volta: i programmi in una domanda sola, poi i file grossi, e per ultimo il BIOS col suo sì.
async function prossimoDubbio(p) {
  if (!p || stato.piani.some((x) => x.di === p.id && ['scelta', 'proposta', 'lavoro', 'ferma'].includes(x.stato))) return;
  const programmi = (p.chiedere || []).filter((v) => !stato.programmiChiesti.includes(v.id));
  p.chiedere = [];
  if (programmi.length) { await chiediProgrammi(programmi, p.id); return; }
  if ((p.dubbi || []).some((x) => x.stato === 'attesa')) return;
  const d = (p.dubbi || []).find((x) => x.stato === 'da chiedere');
  if (d) {
    d.stato = 'attesa';
    await salva();
    await scrivi(S().testoDubbio(d.voce), { id: p.id, tipo: 'dubbio', voce: d.voce.id });
    return;
  }
  // Con un riavvio in sospeso Windows non prepara un BIOS: si riprende da qui dopo.
  if (!p.bios || daRiavviare(p)) return;
  const b = p.bios;
  p.bios = null;
  if ((await normale(config)).bios && stato.biosDetto !== b.nuova.versione) await proponiBios(b, p.id);
}

async function ferma(id) {
  await carica();
  const p = pianoDi(id) || (id ? null : ultimo(['lavoro']));
  if (!p || p.stato !== 'lavoro') return no('non sto lavorando sul computer');
  fermate.add(p.id);
  return { ok: true };
}

// ── Tornare indietro ────────────────────────────────────────────────────────
async function riaccendi(v) {
  const r = await _dip.cambiaAvvio(v, true, v.prima);
  if (r.ok) delete stato.spenti[v.id];
  return r.ok;
}
const NON_TORNA = {
  installatore: 'gli installatori si riscaricano', windows: 'gli aggiornamenti di Windows restano', programma: 'i programmi tolti si reinstallano dal tasto destro sulla riga', driver: 'i driver tornano uno per uno, dal tasto destro sulla riga', bios: 'il BIOS resta quello nuovo',
};
// Rimette file e avvii di un piano, o solo quelli nominati. Ciò che non torna lo dice.
async function annulla(id, { voce = '' } = {}) {
  await carica();
  // Un lavoro fermato e poi superato da una proposta nuova ha ancora ciò che aveva tolto.
  const p = pianoDi(id) || (id ? null : [...stato.piani].reverse().find((x) => ['fatto', 'ferma'].includes(x.stato) || (x.stato === 'superata' && x.fatte.some((v) => !v.tornata))));
  if (!p) return no(NON_CE);
  const dir = _dip.cartella();
  const quali = p.fatte.filter((v) => !v.tornata && (!voce || v.id === voce));
  const tornati = { file: 0, avvii: 0 };
  let persi = 0;
  const nonTornano = new Set();
  for (const v of quali) {
    if (v.tipo === 'avvio') {
      if (!stato.spenti[v.id] || await riaccendi(stato.spenti[v.id])) { v.tornata = true; tornati.avvii += 1; } else persi += 1;
    } else if (v.custodia) {
      const r = await File.rimetti(dir, v.custodia);
      if (r.ok) { v.tornata = true; v.nome = r.nome; v.percorso = r.percorso; tornati.file += 1; } else persi += 1;
    } else nonTornano.add(NON_TORNA[v.tipo] || 'le cache se le ricreano i programmi');
  }
  if (!voce && (tornati.file || tornati.avvii)) { p.stato = 'annullato'; _dip.conta('annullata'); }
  const pezzi = [tornati.file ? (tornati.file === 1 ? 'un file' : `${tornati.file} file`) : '', tornati.avvii ? (tornati.avvii === 1 ? 'un programma che parte da solo' : `${tornati.avvii} programmi che partono da soli`) : ''].filter(Boolean);
  const testo = `${pezzi.length ? `Ho rimesso ${pezzi.join(' e ')}.` : 'Non c\'era più niente da rimettere.'}${nonTornano.size ? ` Il resto non torna: ${[...nonTornano].join(', ')}.` : ''}${persi ? ` ${persi === 1 ? 'Una cosa non mi è riuscito rimetterla' : `${persi} cose non mi è riuscito rimetterle`}: riprova da Preferenze, «Tolti da Filo».` : ''}`;
  if (!voce) p.dopoAnnulla = testo;
  await salva(p.id);
  return { ok: pezzi.length > 0, testo, ...(pezzi.length ? {} : { error: testo }) };
}
async function rifai(id) {
  await carica();
  const p = pianoDi(id);
  if (!p || p.stato !== 'annullato') return no(NON_CE);
  if (inLavoro()) return no(OCCUPATO);
  // Un file rimesso può avere un altro nome: vale quello di adesso. I numeri di partenza restano quelli veri.
  const tornate = new Map(p.fatte.filter((v) => v.tornata).map(({ tornata, custodia, quando, ...v }) => [v.id, v]));
  p.fatte = p.fatte.filter((v) => !v.tornata);
  p.piano.voci = p.piano.voci.map((v) => tornate.get(v.id) || v);
  p.dopoAnnulla = '';
  p.stato = 'ferma';
  return sistema(id);
}

// Ciò che non è riuscito e che un altro tentativo può cambiare: il permesso perso, la rete caduta, un programma aperto.
const daRiprovare = (p) => ['fatto', 'niente fatto'].includes(p.stato) && p.saltate.some((v) => SS().SI_RIPROVA.has(v.causa));
async function riprova(id) {
  await carica();
  const p = pianoDi(id);
  if (!p || !daRiprovare(p)) return no(NON_CE);
  if (inLavoro()) return no(OCCUPATO);
  const era = { stato: p.stato, saltate: p.saltate };
  p.saltate = p.saltate.filter((v) => !SS().SI_RIPROVA.has(v.causa));
  p.stato = 'ferma';
  const r = await sistema(id);
  if (!r.ok) { Object.assign(p, era); await salva(p.id); }
  return r;
}

// Ciò che Filo ha tolto, anche settimane dopo e anche senza il messaggio: `ref` è l'id della custodia o dell'avvio.
async function tolti() {
  await carica();
  const file = (await File.custoditi(_dip.cartella())).map((c) => ({ ref: c.id, tipo: c.tipo, nome: c.nome, peso: c.peso, scade: c.scade }));
  const spenti = Object.values(stato.spenti).map((v) => ({ ref: v.id, tipo: 'avvio', nome: v.nome, peso: null, scade: null }));
  return [...file, ...spenti];
}
async function rimetti({ refs = [], nome = '', gruppo = '' } = {}) {
  const tutti = await tolti();
  const scelti = refs.length ? tutti.filter((t) => refs.includes(t.ref)) : gruppo ? tutti.filter((t) => t.tipo === gruppo) : nome ? S().combaciano(nome, tutti.map((t) => ({ ...t, id: t.ref }))).map((t) => tutti.find((x) => x.ref === t.ref)) : tutti;
  const fatti = [];
  for (const t of scelti) {
    const buono = t.tipo === 'avvio' ? await riaccendi(stato.spenti[t.ref]) : (await File.rimetti(_dip.cartella(), t.ref)).ok;
    if (!buono) continue;
    fatti.push(t.nome);
    for (const p of stato.piani) for (const v of p.fatte || []) if (v.custodia === t.ref || (v.tipo === 'avvio' && v.id === t.ref)) v.tornata = true;
    for (const x of stato.trovati) if (x.custodia === t.ref || (x.stato === 'spento' && x.avvio.id === t.ref)) Object.assign(x, { stato: 'detto', custodia: '' });
  }
  await salva('*');
  return fatti.length ? { ok: true, rimessi: fatti } : no(scelti.length ? 'non mi è riuscito: la cartella di prima non si lascia scrivere' : 'fra le cose che ho tolto non c\'è');
}

// ── Cambiare il piano ───────────────────────────────────────────────────────
// Si può solo togliere, o rimettere ciò che il codice aveva già ammesso. Un nome vale anche per le letture future.
const ATTIVI = ['proposta', 'ferma', 'lavoro'];
const mancano = (p) => p.piano.voci.filter((v) => !passata(p, v) && v.id !== p.ora);
async function lascia({ id = '', voce = '', nome = '', gruppo = '' } = {}) {
  await carica();
  const p = attivo(id, ATTIVI);
  // «Non toccare i driver» vale anche per le volte dopo: è il suo interruttore nelle Preferenze.
  const interruttore = S().INTERRUTTORI[gruppo];
  if (interruttore) await normale(() => Storage().updateSettings({ salute: { [interruttore]: false } }));
  if (gruppo && (interruttore || S().TIPI[gruppo])) { if (!p && !interruttore) return no(NON_CE); if (p) p.fuori.push(gruppo); }
  const v = voce && p ? p.piano.voci.find((x) => x.id === voce) : null;
  const detto = String((v && v.nome) || nome || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (v) p.fuori.push(v.id);
  if (detto && !stato.daNonToccare.some((x) => S().piatto(x.nome) === S().piatto(detto))) stato.daNonToccare.push({ nome: detto, ts: _dip.adesso() });
  if (!gruppo && !detto) return no('dimmi cosa lasciare');
  if (!p) { await salva(); return { ok: true, lasciati: 0, gia: 0, testo: '' }; }
  // Ciò che a lavoro partito è già stato tolto, o lo è in questo momento: chi lo nomina deve saperlo.
  const gia = [...p.fatte.filter((x) => !x.tornata), ...p.piano.voci.filter((x) => x.id === p.ora)];
  const giaTolte = (gruppo ? gia.filter((x) => x.tipo === gruppo) : S().combaciano(detto, gia)).length;
  const lasciati = new Set();
  // «Non toccare i driver» vale per ogni proposta che aspetta, non solo per l'ultima.
  for (const x of stato.piani.filter((y) => ATTIVI.includes(y.stato))) {
    const prima = mancano(x);
    if (x !== p && gruppo) x.fuori.push(gruppo);
    await aggiorna(x);
    const resta = new Set(x.piano.voci.map((y) => y.id));
    for (const y of prima) if (!resta.has(y.id)) lasciati.add(y.id);
  }
  return { ok: true, lasciati: lasciati.size, gia: giaTolte, testo: p.testo };
}
async function riammetti({ id = '', nome = '', gruppo = '' } = {}) {
  await carica();
  const p = attivo(id, [...ATTIVI, 'vuota']);
  const interruttore = S().INTERRUTTORI[gruppo];
  if (interruttore) await normale(() => Storage().updateSettings({ salute: { [interruttore]: true } }));
  if (p && p.stato === 'lavoro') return no('sto lavorando sul piano a cui l\'utente ha detto sì: si rimette quando ho finito');
  const via = new Set(nome ? S().combaciano(nome, stato.daNonToccare.map((x, n) => ({ id: String(n), nome: x.nome }))).map((x) => Number(x.id)) : []);
  const tolte = stato.daNonToccare.filter((_, n) => via.has(n)).map((x) => x.nome);
  lunga.riammessa(stato, stato.daNonToccare.filter((_, n) => via.has(n)).map((x) => x.chiave).filter(Boolean));
  stato.daNonToccare = stato.daNonToccare.filter((_, n) => !via.has(n));
  if (!p) await salva();
  for (const q of p ? [p, ...stato.piani.filter((x) => x !== p && [...ATTIVI, 'vuota'].includes(x.stato))] : []) {
    const nomi = new Set(q.piano.lasciati.filter((x) => tolte.includes(x.nome)).map((x) => x.id));
    q.fuori = q.fuori.filter((x) => x !== gruppo && !nomi.has(x));
    await aggiorna(q);
  }
  return tolte.length || gruppo ? { ok: true, testo: p ? p.testo : '' } : no('fra le cose da non toccare non c\'è');
}
async function aggiorna(p) {
  const prima = new Set(p.piano.voci.map((v) => v.id));
  ricomponi(p);
  // A lavoro partito il piano può solo accorciarsi: ciò che nel sì non c'era non vi rientra.
  const nuove = p.stato === 'lavoro' ? p.piano.voci.filter((v) => !prima.has(v.id)) : [];
  if (nuove.length) { p.fuori.push(...nuove.map((v) => v.id)); ricomponi(p); }
  const resta = p.piano.voci.some((v) => !passata(p, v));
  const cominciato = p.fatte.length > 0 || p.saltate.length > 0 || !!p.ora;
  if (!resta) p.testo = cominciato ? 'Va bene, il resto lo lascio com\'è.' : 'Va bene, lascio tutto com\'è.';
  if (p.stato !== 'lavoro' && !(p.stato === 'ferma' && (resta || cominciato))) p.stato = resta ? 'proposta' : 'vuota';
  await salva(p.id);
  // Fermato a metà e senza più niente da fare: il lavoro è finito, e arriva il resoconto.
  if (p.stato === 'ferma' && !resta) await sistema(p.id);
}
async function rifiuta(id, { sempre = false } = {}) {
  const t = id || sempre ? null : await inBallo();
  if (t) return lunga.rispondi(t.id, 'lascia');
  await carica();
  const p = pianoDi(id) || ultimo(['proposta', 'scelta']);
  if (p && ['proposta', 'scelta'].includes(p.stato)) { p.stato = 'rifiutata'; p.rimandata = null; }
  // Un programma chiesto una volta non si richiede; del BIOS si spegne la proposta, non tutta la salute.
  if (sempre && !(p && p.genere === 'programmi')) await normale(() => Storage().updateSettings({ salute: p && p.genere === 'bios' ? { bios: false } : { acceso: false } }));
  await salva(p && p.id);
  if (p && p.di) prossimoDubbio(pianoDi(p.di)).catch((e) => console.warn('[Filo] salute, domanda non scritta:', e?.message || e));
  return p || sempre ? { ok: true } : no(NON_CE);
}

async function dubbio({ id, voce, risposta }) {
  await carica();
  const p = pianoDi(id);
  const d = p && (p.dubbi || []).find((x) => x.voce.id === voce);
  if (!d) return no(NON_CE);
  if (risposta === 'annulla') {
    if (d.stato !== 'tolto') return no(NON_CE);
    const r = await File.rimetti(_dip.cartella(), d.custodia);
    if (!r.ok) return no('non mi è riuscito rimetterlo');
    d.stato = 'lasciato';
    await salva(p.id);
    return { ok: true };
  }
  if (d.stato !== 'attesa') return no(NON_CE);
  if (risposta === 'togli') {
    const r = await _dip.togli({ ...d.voce, confermato: true, subito: false }, { dir: _dip.cartella(), programmi: [], processi: [], adesso: _dip.adesso() });
    if (!r.ok) return no(r.causa === 'in_uso' ? 'il file è aperto in un altro programma: chiudilo e riprova' : 'quel file nel frattempo è cambiato, lo lascio');
    Object.assign(d, { stato: 'tolto', custodia: r.custodia });
  } else if (risposta === 'lascia' || risposta === 'mai') d.stato = 'lasciato';
  else return no('risposta sconosciuta');
  // Chiesto una volta: la risposta vale anche per le letture dopo.
  stato.dubbiChiusi.push(voce);
  if (risposta === 'mai') for (const x of p.dubbi) if (x.stato === 'da chiedere') x.stato = 'lasciato';
  await salva(p.id);
  prossimoDubbio(p).catch((e) => console.warn('[Filo] salute, domanda non scritta:', e?.message || e));
  return { ok: true };
}

// ── Cosa vedono le pagine ───────────────────────────────────────────────────
const ASPETTO_WINDOWS = 'aspetto il tuo sì nella finestra di Windows';
// Mai un percorso: la pagina rimanda l'id, e il percorso lo ritrova il main.
async function vista({ id, tipo = 'proposta', voce = '' }) {
  await carica();
  if (tipo === 'trovato') return lunga.vista(id);
  const p = pianoDi(id);
  if (!p) return null;
  if (tipo === 'dubbio') {
    const d = (p.dubbi || []).find((x) => x.voce.id === voce);
    return d ? { id, tipo, voce, stato: d.stato, testo: S().testoDubbio(d.voce), nome: d.voce.nome, peso: d.voce.peso } : null;
  }
  if (tipo === 'programmi' && p.stato === 'scelta') {
    return { id, tipo, stato: p.stato, testo: p.testo, annulla: false, gruppi: [], lasciati: [], scelte: p.scelte.map((v) => ({ id: v.id, nome: v.nome, ...SS().riga(v) })) };
  }
  if (tipo === 'bios' && p.stato === 'proposta') p.manca = SS().mancaPerIlBios(await _dip.corrente());
  // Dopo i 30 giorni, o rimesso dalle Preferenze, non c'è più niente da annullare.
  const ciSono = new Set((await File.custoditi(_dip.cartella())).map((c) => c.id));
  const torna = (v) => !v.tornata && (v.tipo === 'avvio' ? !!stato.spenti[v.id] : ciSono.has(v.custodia));
  const annulla = !(tornando && tornando.id === id) && p.fatte.some(torna);
  // Ciò che è già tolto resta al suo posto nell'elenco e si riconosce; ciò che si è chiesto di lasciare dopo va in fondo.
  const gia = new Map(p.fatte.map((v) => [v.id, v]));
  const nelPiano = new Set(p.piano.voci.map((v) => v.id));
  const voci = [...p.piano.voci.map((v) => gia.get(v.id) || v), ...p.fatte.filter((v) => !nelPiano.has(v.id))];
  const torno = tipo === 'resoconto' && tornando && tornando.id === id ? tornando : null;
  const esito = (v) => (torno && torno.voce === v.id ? 'ora' : v.tornata ? 'rimesso' : tipo === 'resoconto' ? '' : gia.has(v.id) ? 'tolto' : p.saltate.some((x) => x.id === v.id) ? 'lasciato' : v.id === p.ora ? 'ora' : '');
  const gesto = (v) => (p.stato === 'lavoro' || torno || !gia.has(v.id) ? '' : SS().tornaDriver(v) ? 'indietro' : v.tipo === 'programma' && !v.tornata ? 'reinstalla' : '');
  const righe = (tipo === 'resoconto' ? p.fatte : voci).map((v) => ({ ...v, esito: esito(v), menu: gesto(v), torna: p.stato !== 'lavoro' && !torno && gia.has(v.id) && torna(v) }));
  const somma = (l) => l.reduce((t, v) => t + (v.tipo === 'avvio' ? 0 : v.peso || 0), 0);
  const totale = somma(voci);
  const fatto = somma(p.fatte.filter((v) => !v.tornata));
  const ora = p.ora && voci.find((v) => v.id === p.ora);
  // Dopo il resoconto «Annulla» e «Rifai» stanno lì: la proposta è conclusa.
  const conclusa = tipo !== 'resoconto' && !!p.resoconto;
  const saltata = (v) => (SS().DEL_SISTEMA.has(v.tipo) ? { id: v.id, tipo: v.tipo, nome: v.nome, motivo: SS().lasciatoPer(v.causa), menu: 'perche' } : { id: v.id, nome: v.nome, motivo: v.causa === 'aperto' || v.causa === 'in_uso' ? 'era aperto' : 'era cambiato' });
  const delSistema = ora && SS().DEL_SISTEMA.has(ora.tipo);
  const passo = `${Math.min(voci.length, p.fatte.length + p.saltate.length + (p.ora ? 1 : 0))} di ${voci.length}`;
  return {
    ...(tipo === 'resoconto' && !torno && daRiavviare(p) ? { riavvio: true } : {}), ...(tipo === 'resoconto' && !torno && daRiprovare(p) ? { riprova: true } : {}), ...(p.genere === 'bios' ? { manca: p.stato === 'proposta' ? p.manca || '' : '', spiega: SS().SPIEGA_BIOS } : {}),
    ...(p.rimandata && p.stato === 'proposta' ? { rimandata: p.rimandata } : {}),
    id, tipo, stato: conclusa ? 'fatto' : p.stato, testo: tipo === 'resoconto' ? p.resoconto : SS().coiNomi(p.testo, p.piano.voci), annulla, dopoAnnulla: conclusa ? '' : p.dopoAnnulla || '',
    interrotto: !!p.interrotto, gruppi: S().gruppi(righe),
    lasciati: tipo === 'resoconto' ? p.saltate.map(saltata) : p.piano.lasciati.slice().sort((a, b) => (b.peso || 0) - (a.peso || 0)),
    alModello: p.alModello ? 'Al modello sono andati pesi, conteggi e nomi dei programmi. Nessun nome di file.' : 'Al modello non è andato niente.',
    avanzamento: torno ? { testo: 'Rimetto il driver di prima', ora: torno.attende ? ASPETTO_WINDOWS : SS().eVideo(p.fatte.find((v) => v.id === torno.voce)) ? 'lo schermo può diventare nero qualche secondo' : '' } : !conclusa && (p.stato === 'lavoro' || p.stato === 'ferma') ? {
      fatte: p.fatte.length + p.saltate.length, voci: voci.length,
      testo: delSistema || !totale ? (p.stato === 'ferma' ? `Mi sono fermato a ${p.fatte.length} di ${voci.length}` : passo) : totale ? `${p.stato === 'ferma' ? 'Mi sono fermato a' : 'Tolti'} ${fatto ? S().peso(fatto) : '0'} di ${S().peso(totale)}` : `${p.fatte.length} di ${voci.length}`,
      ora: p.attende ? ASPETTO_WINDOWS : ora ? (delSistema ? SS().faccio(ora) : ora.tipo === 'avvio' ? `spengo ${ora.nome}` : ora.nome) : '',
    } : null,
  };
}
// Il percorso di una voce, per «Mostra nella cartella»: di ciò che è ancora dov'era, o della sua custodia.
async function dove({ id, voce, ref }) {
  await carica();
  if (ref) return ((await File.custoditi(_dip.cartella())).find((c) => c.id === ref) || {}).file || '';
  if (await lunga.trova(id)) return lunga.dove(id, voce);
  const p = pianoDi(id);
  const v = p && [...p.fatte, ...p.piano.voci, ...(p.lettura.file || [])].find((x) => x.id === voce);
  if (!v) return '';
  if (v.custodia && !v.tornata) return dove({ ref: v.custodia });
  return v.percorso || (v.parti && v.parti[0]) || '';
}
// La proposta ancora aperta, per la home che mostra l'intervista lasciata a metà al posto del filo.
async function aperta() {
  await carica();
  const p = ultimo(ATTIVI);
  return p && p.chat ? { testo: p.testo, salute: { id: p.id, tipo: p.genere || 'proposta' } } : null;
}
async function perPreferenze() {
  await carica();
  return { tolti: await tolti(), daNonToccare: [...new Set(stato.daNonToccare.map((x) => x.nome))], letta: stato.letta || null, guardando: !!leggendo, lunga: await lunga.stato(), domande: await lunga.inAttesa() };
}
async function toglieDaNonToccare(nome) {
  await carica();
  lunga.riammessa(stato, stato.daNonToccare.filter((x) => x.nome === nome).map((x) => x.chiave).filter(Boolean));
  stato.daNonToccare = stato.daNonToccare.filter((x) => x.nome !== nome);
  await salva('*');
  return { ok: true };
}
// Per la chat: cosa c'è in ballo, in parole e numeri, senza nomi di file.
async function inBreve() {
  await carica();
  const p = ultimo(['proposta', 'lavoro', 'ferma', 'fatto', 'annullato']);
  const t = await tolti();
  return {
    piano: p ? { stato: p.stato, testo: p.stato === 'fatto' ? p.resoconto : p.testo, avvii: p.piano.voci.filter((v) => v.tipo === 'avvio').map((v) => v.nome) } : null,
    inCustodia: t.filter((x) => x.tipo !== 'avvio').length, avviiSpenti: t.filter((x) => x.tipo === 'avvio').map((x) => x.nome), daNonToccare: stato.daNonToccare.length,
  };
}

// ── Da solo ─────────────────────────────────────────────────────────────────
let inAttesa = null; // la lettura fatta mentre l'intervista va avanti
let alLavoro = false;
let trovataAMeta = null; // l'intervista era già a metà quando Filo si è aperto
async function controlla() {
  if (alLavoro) return 'occupata';
  alLavoro = true;
  try {
    const cfg = await normale(config);
    const s = await carica();
    // Senza il nome del file: ciò che sta nel filo arriva al modello coi messaggi dopo.
    const tornati = (await File.scaduti(_dip.cartella(), _dip.adesso())).length;
    if (tornati) await scrivi(`Ho rimesso al suo posto ${tornati === 1 ? 'un file che tenevo' : `${tornati} file che tenevo`} da parte: l'altra copia nel frattempo è cambiata o non c'è più, e l'originale è questo.`, undefined);
    // «Fallo stasera»: il messaggio torna in fondo al filo, e il sì si dà lì.
    for (const p of s.piani.filter((x) => x.rimandata && x.stato === 'proposta' && x.rimandata <= _dip.adesso())) {
      p.rimandata = null;
      p.detto = _dip.adesso();
      await scrivi(p.testo,{ id: p.id, tipo: p.genere || 'proposta' });
      await salva(p.id);
    }
    await dopoIlRiavvio();
    await guardaDifesa();
    const promesso = s.daDire === 'promessa';
    if (!cfg.acceso) { await lunga.dimentica(s, { tutto: true }); if (!promesso) return 'spenta'; }
    const { finita, da = 0 } = await _dip.intervista();
    if (finita) trovataAMeta = false; else if (trovataAMeta === null) trovataAMeta = !!s.letta;
    const lasciata = !finita && (trovataAMeta || (da > 0 && _dip.adesso() - da > GIORNO));
    if (!finita && !lasciata) {
      // `daDire` resta scritto: a Filo chiuso a metà intervista la lettura si perde, la promessa di dirlo no.
      if (!s.letta && !inAttesa) { s.daDire = true; cerca(); inAttesa = await guarda(); }
      return 'intervista';
    }
    if ((inAttesa || s.daDire) && !inLavoro()) {
      const l = lasciata ? null : inAttesa;
      inAttesa = null;
      s.daDire = false;
      await salva();
      return (await proponi({ lettura: l, promesso })).esito;
    }
    if (!cfg.acceso) return 'spenta';
    const fermoS = _dip.fermo();
    if (fermoS < lunga.PRESENTE_S && await lunga.parla(cfg, _dip.disco)) return 'detto';
    // Un calo di spazio appena visto si riguarda il giorno dopo.
    if (s.letta && _dip.adesso() - s.letta < (s.calo ? 1 : cfg.ogniGiorni) * GIORNO) return (await lunga.lavora(cfg, fermoS)) || 'attesa';
    if (fermoS < PAUSA_S) return 'in uso';
    const l = await guarda();
    const { esito } = await proponi({ lettura: l, conCalma: true });
    await lunga.leggero(l, cfg);
    return esito;
  } finally { alLavoro = false; }
}
// «Guarda adesso»: il piano, e anche ciò che il controllo leggero guarda da solo.
async function guardaAdesso() {
  const l = await guarda({ chiesto: true });
  const r = await proponi({ chiesto: true, lettura: l });
  await lunga.leggero(l, await normale(config), { chiesto: true });
  return { ...r, domande: (await lunga.inAttesa()).length };
}
// Il resoconto si completa nello stesso messaggio, con ciò che il computer dice adesso.
async function dopoIlRiavvio() {
  const p = stato.piani.find((x) => x.finito && daRiavviare(x) && _dip.avviato() > x.finito && !(x.riprova > _dip.adesso()));
  if (!p) return;
  if (!Passi.dopoRiavvio(p, await cerca())) { p.riprova = _dip.adesso() + RIPROVA_MS; await salva(); return; }
  p.stato = p.fatte.some((v) => !v.tornata) ? 'fatto' : 'niente fatto';
  p.resoconto = testoFinale(p);
  await salva(p.id);
  await prossimoDubbio(p.di ? pianoDi(p.di) : p);
}
// L'antivirus di Windows lo può accendere anche l'utente, senza riavviare: l'allarme nel resoconto se ne va da solo.
let prossimaDifesa = 0;
async function guardaDifesa() {
  const ora = _dip.adesso();
  const scoperti = stato.piani.filter((p) => p.finito && ora - p.finito < 7 * GIORNO && p.fatte.some(SS().scoperto));
  if (!scoperti.length || ora < prossimaDifesa) return;
  prossimaDifesa = ora + RIPROVA_MS;
  if (await _dip.difesa() !== true) return;
  for (const p of scoperti) {
    p.fatte = p.fatte.map((v) => (SS().scoperto(v) ? { ...v, difesa: true, riavvio: false } : v));
    p.resoconto = testoFinale(p);
    await salva(p.id);
  }
}
// Il pulsante del BIOS segue il caricatore: chi lo collega non deve cercare dove riprovare.
function guardaCorrente() {
  const p = stato && stato.piani.find((x) => x.genere === 'bios' && x.stato === 'proposta' && x.manca);
  if (p) _dip.cambiata(p.id);
}

const lunga = require('./lunga')({
  _dip, carica, salva, scrivi, proponi, spegni, riaccendi, inLavoro, impostazioni: () => normale(() => Storage().getSettings()),
});
// Un sì o un no scritto in chat vale per l'ultima cosa che Filo ha detto: una domanda, o il piano. `detto` e non `ts`: un
// BIOS porta la data della sua ricerca, e un piano rimandato torna in fondo al filo più tardi.
async function inBallo() {
  await carica();
  const t = await lunga.ultima();
  return t && !stato.piani.some((p) => ['proposta', 'scelta', 'ferma'].includes(p.stato) && Math.max(p.ts, p.detto || 0) > t.detto) ? t : null;
}
let timer = null;
function avvia() {
  // Nelle prove dell'app il computer è quello di chi le lancia: lì si guarda solo quando lo chiede una prova.
  if (timer || variabileDiProva('FILO_USER_DATA')) return;
  const giro = () => { guardaCorrente(); controlla().catch((e) => console.warn('[Filo] salute:', e?.message || e)); };
  const pm = electron().powerMonitor;
  if (pm) for (const e of ['on-ac', 'on-battery']) pm.on(e, guardaCorrente);
  timer = setInterval(giro, GIRO_MS);
  if (timer.unref) timer.unref();
  const primo = setTimeout(giro, 3000);
  if (primo.unref) primo.unref();
}

// Prima di «Cancella tutti i dati»: i file in custodia sono dell'utente, e con lo stato se ne andrebbe anche il ricordo
// dei programmi spenti. Tornano tutti com'erano.
async function rimettiTutto() {
  await carica();
  const n = { file: 0, avvii: 0 };
  for (const p of stato.piani) if (p.stato === 'lavoro') fermate.add(p.id);
  const dir = _dip.cartella();
  for (const c of await File.custoditi(dir)) if ((await File.rimetti(dir, c.id)).ok) n.file += 1;
  for (const v of Object.values(stato.spenti)) if (await riaccendi(v).catch(() => false)) n.avvii += 1;
  await salva();
  return n;
}

module.exports = {
  imposta, avvia, controlla, guarda, proponi, daConfermare, sistema, ferma, annulla, rifai, tolti, rimetti, lascia, riammetti, rifiuta, dubbio,
  scegli, rimanda, riavvia, indietro, riprova, guardaCorrente, vista, dove, aperta, perPreferenze, toglieDaNonToccare, inBreve, rimettiTutto, guardaAdesso,
  esportato: async (id) => { const t = await lunga.trova(id); return !!t && t.tipo === 'segreto' && t.k === 'esportato'; },
  rispondi: lunga.rispondi, leggiTutto: lunga.comincia, fermaLettura: lunga.ferma, chiHaPreso: lunga.chiHaPreso, dimmi: lunga.dimmi, buttato: lunga.buttato,
  _azzera() { stato = null; inAttesa = null; alLavoro = false; trovataAMeta = null; tornando = null; prossimaDifesa = 0; fermate.clear(); lunga._azzera(); },
};
globalThis.SN_SALUTE_MAIN = module.exports;
