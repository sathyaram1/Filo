// Volume, uscite, microfono e chi suona (#874, #2406): la richiesta di chat e home in una forma sola, e cosa ne segue.
// Il computer e le regole comuni li riceve da comandiSistema.js, che è la porta. Prove: tests/unit/audioComandi.test.mjs.
'use strict';

const Schede = require('./audioSchede');
const { costruisci, nuovoVolume, trovaUscita, trovaMicrofono, trovaProgramma, alModello } = require('./audioElenco');

const PREDEFINITA = /^(predefinit[ao]|(quella |l'uscita )?del (computer|pc))$/i;
const eScheda = (id) => String(id || '').startsWith('scheda:');

const testo = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());

function normalizza(q, { booleano, vero, nomeValido, passoVolume }) {
  const out = { cosa: 'volume' };
  if (vero(q.elenca)) return { ...out, elenca: true };
  for (const [nome, id] of [['programma', 'idProgramma'], ['uscita', 'idUscita'], ['microfono', 'idMicrofono']]) {
    for (const k of [nome, id]) {
      const v = testo(q[k]);
      if (!v) continue;
      const errore = nomeValido(v);
      if (errore) return { errore: `${nome} ${errore}` };
      out[k] = v;
    }
  }
  if (out.uscita && PREDEFINITA.test(out.uscita) && !out.idUscita) {
    if (!out.programma && !out.idProgramma) return { errore: 'uscita: scrivi il nome di quella su cui portare l\'audio del computer' };
    out.predefinita = true;
    delete out.uscita;
  }
  const livello = q.livello ?? q.percentuale ?? q.valore;
  if (livello != null && livello !== '') {
    const n = Number(String(livello).replace('%', '').trim());
    if (!Number.isFinite(n)) return { errore: 'livello del volume non capito: un numero da 0 a 100' };
    out.livello = Math.round(Math.max(0, Math.min(100, n)));
    out.limitato = n < 0 || n > 100;
    // Un valore di passaggio, col cursore ancora in mano: si applica, nel filo entra solo quello su cui lo si lascia.
    if (vero(q.intanto)) out.intanto = true;
  }
  const verso = testo(q.verso ?? q.direzione).toLowerCase();
  if (verso) {
    if (!['su', 'giu', 'giù', 'alza', 'abbassa'].includes(verso)) return { errore: 'verso del volume non capito: su o giu' };
    out.passo = /^(su|alza)$/.test(verso) ? passoVolume : -passoVolume;
  }
  if (q.passo != null && out.passo == null) {
    const n = Number(q.passo);
    if (Number.isInteger(n) && n !== 0 && Math.abs(n) <= 100) out.passo = n;
  }
  if (q.muto != null && q.muto !== '') {
    const b = booleano(q.muto);
    if (b === null) return { errore: 'muto non capito: true o false' };
    out.muto = b;
  }
  if (out.livello != null) delete out.passo;
  // L'annullo di «sul televisore al 30%»: il volume da rimettere è di quell'uscita, non di quella a cui si torna.
  if (sposta(out) && regola(out) && testo(q.volumeDi)) out.volumeDi = testo(q.volumeDi);
  if (!regola(out) && !sposta(out) && !out.microfono && !out.idMicrofono) {
    return { errore: 'niente da cambiare: passa livello, verso, muto, uscita, microfono o elenca' };
  }
  return out;
}
const regola = (q) => q.livello != null || q.passo != null || q.muto != null;
const sposta = (q) => !!(q.uscita || q.idUscita || q.predefinita);

// Quello che rimette volume e muto com'erano, coi campi di una richiesta; {} se non è cambiato niente. Il muto di prima
// si dice anche quando torna solo il numero: alzando, da solo si toglierebbe.
function ritorno(era, ora) {
  const livello = era.volume != null && ora.volume != null && era.volume !== ora.volume ? { livello: era.volume } : {};
  const muto = era.muto != null && (era.muto !== ora.muto || (era.muto && livello.livello != null)) ? { muto: era.muto } : {};
  return { ...livello, ...muto };
}
const cambiato = (o) => Object.keys(o).length > 0;

const arrivi = new Map();
// Un tasto dell'app arriva dall'elenco che si vede, riletto di continuo; più vecchio di così un brano può essere cambiato.
const FRESCO_MS = 5000;
let ultimo = null;

function pidDiFilo() {
  const pid = new Set([process.pid]);
  try { for (const m of require('electron').app.getAppMetrics()) pid.add(m.pid); } catch (_) {}
  return pid;
}
async function vicini() {
  try { return (await require('./dispositiviVicini').statoPerAccesi()).dispositivi; } catch (_) { return []; }
}

// Senza la lettura del sistema (manca pactl, tempo scaduto) le schede di Filo si regolano lo stesso.
async function leggi(a) {
  const letto = await a.computer.audioElenco();
  if (letto.ok && letto.uscite.length) Schede.riportaOrfane(letto.uscite);
  ultimo = { letto, quando: Date.now(), audio: costruisci({ lettura: letto.ok ? letto : {}, schede: await Schede.elenco(), propri: pidDiFilo(), vicini: await vicini(), arrivi }) };
  return ultimo;
}

// Se il sistema chiederà il permesso del microfono: la home allora non lo accende da sé. `apri`: dove si concede.
function permessoMicrofono(piattaforma) {
  const apri = { darwin: 'mac-microfono', win32: 'win-microfono' }[piattaforma] || null;
  let accesso = 'unknown';
  try { if (apri) accesso = require('electron').systemPreferences.getMediaAccessStatus('microphone'); } catch (_) {}
  return { accesso, apri };
}

async function elenca(q, a) {
  const { letto, audio } = await leggi(a);
  audio.microfono = permessoMicrofono(a.piattaforma);
  const { errore, frase, dove, apri } = letto.ok ? {} : a.fallito(letto.errore, { ...q, elenca: true });
  return { ok: true, cosa: 'volume', audio, ...(letto.ok ? {} : { guasto: { errore, frase, ...(dove ? { dove } : {}), ...(apri ? { apri } : {}) } }) };
}

// Il bersaglio di un tasto (per id, dall'ultimo elenco se c'è ancora) o di una frase (per nome, da uno nuovo).
async function cerca(q, a, { id, nome, lista, trova, errore }) {
  if (id && ultimo && !q.riletto && Date.now() - ultimo.quando < FRESCO_MS) {
    const d = lista(ultimo.audio).find((x) => x.id === id);
    if (d && !eScheda(id)) return { d, vecchio: true };
  }
  const { letto, audio } = await leggi(a);
  const righe = lista(audio);
  const s = id ? { d: righe.find((x) => x.id === id) } : trova(nome, righe);
  if (s.d) return s;
  if (!letto.ok) return { esito: a.fallito(letto.errore, q) };
  const nomi = righe.map(alModello);
  return { esito: { ...a.fallito(s.candidati ? 'ambiguo' : errore, { ...q, nome, nomi }), candidati: s.candidati || nomi, chiesto: nome || '' } };
}
const cercaUscita = (q, a) => cerca(q, a, { id: q.idUscita, nome: q.uscita, lista: (x) => x.uscite, trova: trovaUscita, errore: 'nessuna-uscita-cosi' });

async function programma(q, a) {
  const c = await cerca(q, a, { id: q.idProgramma, nome: q.programma, lista: (x) => x.programmi, trova: trovaProgramma, errore: 'nessun-programma' });
  if (c.esito) return c.esito;
  const r = await suProgramma(c.d, q, a);
  // Su Linux ogni brano è un suono nuovo: quello dell'elenco di prima può essere finito mentre il programma suona ancora.
  return !r.ok && c.vecchio ? programma({ ...q, riletto: true }, a) : r;
}

async function suProgramma(p, q, a) {
  // L'esito lo leggono anche il modello e il registro: il titolo vero sta solo nell'elenco che la home mostra.
  const nome = alModello(p);
  const male = (codice) => ({ ...a.fallito(codice, { ...q, nome }), programma: nome });
  const chi = { programma: nome, idProgramma: p.id };
  const fuori = { ok: true, cosa: 'volume', ...chi };
  const annulla = {};
  if (sposta(q)) {
    if (!p.portabile) return male('programma-non-portabile');
    const u = q.predefinita ? { d: ultimo.audio.uscite.find((x) => x.attuale) || null } : await cercaUscita(q, a);
    if (u.esito) return u.esito;
    const prima = ultimo.audio.uscite.find((x) => x.id === p.uscita) || null;
    const torna = !u.d || u.d.attuale;
    const r = eScheda(p.id) ? await Schede.porta(p.id, torna ? null : { id: u.d.id, nome: u.d.completo })
      : await a.computer.audioUscita({ programma: p.id, flussi: p.flussi, flusso: 'uscita', uscita: torna && a.piattaforma === 'win32' ? '' : (u.d || {}).id });
    if (!r.ok) return male(r.errore);
    Object.assign(fuori, { uscita: u.d ? u.d.nome : '', idUscita: u.d ? u.d.id : '' });
    p.uscita = torna && eScheda(p.id) ? null : (u.d || {}).id || null;
    const altrove = !!prima && !prima.attuale;
    fuori.uscitaPrima = altrove ? prima.nome : '';
    if (torna ? altrove : (prima || {}).id !== u.d.id) Object.assign(annulla, altrove ? { uscita: prima.nome, idUscita: prima.id } : { uscita: 'predefinita' });
  }
  if (regola(q)) {
    const r = eScheda(p.id) ? await Schede.regola(p.id, q) : await regolaProgramma(p, q, a);
    if (!r.ok) return { ...male(r.errore), ...(sposta(q) ? { spostato: fuori.uscita } : {}) };
    const era = { volume: r.prima ?? p.volume, muto: p.muto };
    Object.assign(annulla, ritorno(era, r));
    Object.assign(p, { volume: r.volume, muto: r.muto });
    Object.assign(fuori, { volume: r.volume, muto: r.muto, prima: era.volume, primaMuto: era.muto, limitato: !!q.limitato });
  }
  return cambiato(annulla) ? { ...fuori, annulla: { ...chi, ...annulla } } : { ...fuori, gia: true };
}

// PulseAudio non sposta di un passo un suono solo, e un cursore alzato non toglie il muto: su Windows lo fa lo script.
function regolaProgramma(p, q, a) {
  if (a.piattaforma === 'win32') return a.computer.audioProgramma({ programma: p.id, livello: q.livello, passo: q.passo, muto: q.muto });
  return a.computer.audioProgramma({ programma: p.id, flussi: p.flussi, ...nuovoVolume(p, q) });
}

async function dispositivo(q, a, ingresso) {
  const c = ingresso
    ? await cerca(q, a, { id: q.idMicrofono, nome: q.microfono, lista: (x) => x.ingressi, trova: trovaMicrofono, errore: 'nessun-microfono' })
    : await cercaUscita(q, a);
  if (c.esito) return c.esito;
  const lista = ingresso ? ultimo.audio.ingressi : ultimo.audio.uscite;
  const [nome, id] = ingresso ? ['microfono', 'idMicrofono'] : ['uscita', 'idUscita'];
  const prima = lista.find((x) => x.attuale) || null;
  const r = await a.computer.audioUscita({ uscita: c.d.id, flusso: ingresso ? 'ingresso' : 'uscita' });
  if (!r.ok) return { ...a.fallito(r.errore, { ...q, nome: c.d.nome }), [nome]: c.d.nome };
  for (const x of lista) x.attuale = x.id === c.d.id;
  // Un'altra uscita ha il suo volume: si rilegge subito.
  if (!ingresso) a.annunciaCambio({});
  return {
    ok: true, cosa: 'volume', [nome]: c.d.nome, [id]: c.d.id,
    ...(prima ? { [`${nome}Prima`]: prima.nome } : {}),
    ...(prima && prima.id !== c.d.id ? { annulla: { [nome]: prima.nome, [id]: prima.id } } : {}),
  };
}

async function computerIntero(q, a) {
  const r = await a.computer.volume({ livello: q.livello, passo: q.passo, muto: q.muto });
  if (!r.ok) return a.fallito(r.errore, q);
  a.annunciaCambio({ volume: { livello: r.volume, muto: r.muto } });
  const annulla = ritorno({ volume: r.prima, muto: r.primaMuto }, r);
  return {
    ok: true, cosa: 'volume', volume: r.volume, muto: r.muto, prima: r.prima, limitato: !!q.limitato,
    ...(r.primaMuto == null ? {} : { primaMuto: r.primaMuto }), ...(cambiato(annulla) ? { annulla } : {}),
  };
}

// `trovati`: i nomi veri che la richiesta non diceva (il titolo di una scheda lo scrive il sito): SN_SISTEMA.nomiLetti.
async function esegui(q, a) {
  const r = await fai(q, a);
  const trovati = ['programma', 'uscita', 'microfono', 'uscitaPrima', 'microfonoPrima'].filter((k) => r[k] && r[k] !== q[k]).map((k) => r[k]);
  return trovati.length ? { ...r, trovati } : r;
}

async function fai(q, a) {
  if (q.elenca) return elenca(q, a);
  if (q.programma || q.idProgramma) return programma(q, a);
  let r = null;
  if (q.volumeDi) {
    await leggi(a);
    const u = ultimo.audio.uscite.find((x) => x.attuale);
    if (u && u.id === q.volumeDi) { const v = await computerIntero(q, a); if (!v.ok) return v; }
    return fai({ cosa: q.cosa, uscita: q.uscita, idUscita: q.idUscita, microfono: q.microfono, idMicrofono: q.idMicrofono }, a);
  }
  for (const ingresso of [false, true]) {
    if (!(ingresso ? q.microfono || q.idMicrofono : sposta(q))) continue;
    const s = await dispositivo(q, a, ingresso);
    if (!s.ok) return s;
    r = { ...(r || {}), ...s, ...(r && r.annulla ? { annulla: { ...r.annulla, ...s.annulla } } : {}) };
  }
  if (regola(q)) {
    const v = await computerIntero(q, a);
    if (!v.ok) return v;
    const annulla = { ...(r && r.annulla), ...v.annulla };
    if (v.annulla && annulla.idUscita) annulla.volumeDi = r.idUscita;
    r = { ...r, ...v, ...(cambiato(annulla) ? { annulla } : {}) };
  }
  return r.annulla ? r : { ...r, gia: true };
}

// Nel registro delle azioni va il nome, non l'identificativo di un tasto.
function perIlFilo(q, r) {
  const { idProgramma, idUscita, idMicrofono, volumeDi, ...resto } = q;
  for (const k of ['programma', 'uscita', 'microfono']) if (r && r[k]) resto[k] = r[k];
  return resto;
}

// Com'era prima, muto compreso: il modello lo rimette così quando l'utente dice «com'era prima».
const primaEra = (o, al) => (typeof o.prima === 'number' ? ` (prima era ${al(o.prima)}${o.primaMuto ? ', in muto' : ''})` : '');

// L'esito per il modello; `busta` chiude i nomi, che li ha scelti chi ha fatto la pagina o il dispositivo. null: è il
// volume del computer, e lo dice chi chiama.
function perModello(o, busta, al) {
  if (o.audio) {
    const { uscite, ingressi, programmi } = o.audio;
    const uscitaDi = (p) => { const u = uscite.find((x) => x.id === p.uscita); return u && !u.attuale ? `, su ${u.nome}` : ''; };
    const blocco = (titolo, righe) => (righe.length ? `${titolo}:\n${busta(righe)}` : `${titolo}: niente.`);
    return [
      blocco('Uscite audio', uscite.map((x) => `${x.nome}${x.attuale ? ' (in uso)' : ''}`)),
      blocco('Microfoni', ingressi.map((x) => `${x.nome}${x.attuale ? ' (in uso)' : ''}`)),
      blocco('Chi suona (programmi e schede di Filo)', programmi.map((p) => `${alModello(p)}${p.volume == null ? '' : `, volume ${p.volume}%`}${p.muto ? ', muto' : ''}${p.attivo ? '' : ', in pausa'}${uscitaDi(p)}`)),
      ...(o.guasto ? [`Il resto non si legge: ${o.guasto.frase}${o.guasto.dove ? ` ${o.guasto.dove}` : ''}`] : []),
    ].join('\n');
  }
  const limite = o.limitato ? ' Il numero chiesto era fuori da 0-100: si è fermato al limite, dillo all\'utente.' : '';
  const volume = typeof o.volume === 'number' ? `volume ${al(o.volume)}${o.muto ? ', in muto' : ''}${primaEra(o, al)}`
    : typeof o.muto === 'boolean' ? (o.muto ? 'in muto' : 'muto tolto') : '';
  if (o.programma) {
    const voce = o.uscita ? 'terza' : 'seconda';
    const era = o.uscitaPrima == null ? '' : o.uscitaPrima ? ` (prima dalla ${voce})` : ' (prima seguiva l\'uscita del computer)';
    const dove = o.uscita != null ? `${o.uscita ? 'ora esce dalla seconda voce' : 'segue di nuovo l\'uscita del computer'}${era}` : '';
    const testa = o.gia ? 'Era già così, non è cambiato niente per questo programma o scheda' : 'Fatto solo per questo programma o scheda';
    return `${testa}: ${[volume, dove].filter(Boolean).join('; ')}.${limite}\n${busta([o.programma, o.uscita, o.uscitaPrima].filter(Boolean))}`;
  }
  if (!o.uscita && !o.microfono) return null;
  const righe = [];
  const riga = (ora, prima, gia, frase) => {
    if (ora) righe.push(`${prima === ora ? gia : ''}${frase}:\n${busta([ora])}${prima && prima !== ora ? `\nPrima:\n${busta([prima])}` : ''}`);
  };
  riga(o.uscita, o.uscitaPrima, 'Era già lì. ', 'L\'audio del computer esce da');
  riga(o.microfono, o.microfonoPrima, 'Era già quello. ', 'Il microfono del computer è');
  if (volume) righe.push(`Computer: ${volume}.${limite}`);
  return righe.join('\n');
}

module.exports = { normalizza, esegui, perIlFilo, perModello, primaEra };
