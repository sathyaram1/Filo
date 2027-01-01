// Un dispositivo Bluetooth abbinato che si accende (#2398): Filo lo collega, chiede o non fa niente, e lo dice con un
// toast. Non legge il sistema e non lo comanda da sé: le presenze arrivano da dispositiviVicini.js, i collegamenti
// passano da comandiSistema.js come quelli della home. Regole: tests/unit/bluetoothAccesi.test.mjs.
'use strict';

// Si collega da Filo solo l'audio: tastiere, mouse e il resto Windows li collega da sé appena accesi.
const AUDIO = new Set(['inEar', 'cuffie', 'cassaPiccola', 'cassaGrande', 'hifi', 'auto']);
const TOAST_SEC = 20;
// Le proposte a cui un toast può ancora rispondere (anche dalla colonna della home): le più vecchie si lasciano.
const PROPOSTE_MAX = 30;

const tipo = (icona) => (AUDIO.has(icona) ? 'audio' : String(icona || 'altro'));
const audio = (d) => !!d && tipo(d.icona) === 'audio';
const nomeDi = (d) => (d && (d.mostrato || d.nome)) || '';

// La scelta che vale per un dispositivo: la sua, se l'utente gliene ha data una, se no quella per tutti. null per
// un dispositivo che Filo non collega (non audio): la scelta non gli serve.
function sceltaPer(settings, d) {
  const C = globalThis.SN_CONST;
  if (!audio(d) || !C) return null;
  const per = C.accesiPerDispositivo(settings && settings.bluetoothAccesiPer);
  return per[d.indirizzo] || C.sceltaAccesi(settings && settings.bluetoothAccesi);
}

// Cosa fare di un dispositivo appena acceso. Collegato da solo: niente da chiedere. Un altro audio già collegato (la
// cassa che suona): si chiede, anche con «collega», perché collegare vuol dire togliergli l'audio.
function decidi(d, { scelta = 'collega', collegati = [] } = {}) {
  if (!audio(d) || d.collegato === true || !scelta || scelta === 'niente') return { fai: 'niente', altri: [] };
  const altri = (Array.isArray(collegati) ? collegati : []).filter((x) => x && x.indirizzo !== d.indirizzo && audio(x));
  if (scelta === 'chiedi' || altri.length) return { fai: 'chiedi', altri };
  return { fai: 'collega', altri: [] };
}

// Le parole dei toast: senza accordi di genere, perché il nome («Cuffiette», «Cassa Trevi») lo sceglie il modello.
function frasi(d, altri = []) {
  const nome = nomeDi(d);
  const al = altri.length ? ` al posto di ${altri.map(nomeDi).join(' e ')}` : '';
  return {
    chiedi: `Collego ${nome}${al}?`,
    collegato: `Audio su ${nome}`,
    fallito: (frase) => `${nome} si è acceso ma non si è collegato${frase ? `: ${frase}` : ''}`,
  };
}

const iconaToast = (d) => (d && typeof d.icona === 'string' && d.icona ? `disp${d.icona[0].toUpperCase()}${d.icona.slice(1)}` : '');

// ── Lo stato di questa sessione ──

// Presente o no all'ultima sonda: un acceso è un passaggio da «no» a «sì» visto in questa sessione, non la storia.
const presenze = new Map();
const proposte = new Map();
let giri = 0;
let avvisa = null;
let ritira = null;
let comandaFinto = null;

function avviso(testo, opts) {
  try {
    if (avvisa) return avvisa(testo, opts);
    return require('./avvisoFinestra').avvisoNellaFinestra(testo, { tipo: 'bluetooth_acceso', ...opts });
  } catch (_) { return false; }
}
function toglie(chiave) {
  try {
    if (ritira) ritira(chiave);
    else require('./avvisoFinestra').ritiraAvviso(chiave);
  } catch (_) {}
}
const chiaveDi = (indirizzo) => `bt-acceso:${indirizzo}`;

function nuovaProposta(p) {
  const id = `${Date.now().toString(36)}-${(giri += 1)}`;
  proposte.set(id, p);
  while (proposte.size > PROPOSTE_MAX) proposte.delete(proposte.keys().next().value);
  return id;
}

// Un comando come quelli della home, nel filo con chi l'ha voluto: Filo da sé, o l'utente dal toast.
async function comanda(richiesta, via) {
  if (comandaFinto) return comandaFinto(richiesta);
  const C = require('./comandiSistema');
  return require('./registroCambi').con(via === 'filo' ? { via: 'filo' } : { via: 'interfaccia', dove: 'avviso' }, () => C.comanda(richiesta));
}
const richiesta = (d, collega) => ({ cosa: 'bluetooth', dispositivo: d.nome || nomeDi(d), indirizzo: d.indirizzo, collega });

function toastCollegato(d, scollegati) {
  const id = nuovaProposta({ d, altri: scollegati, fatto: true });
  avviso(frasi(d).collegato, {
    chiave: chiaveDi(d.indirizzo), durataSec: TOAST_SEC, icona: iconaToast(d),
    azioni: [{ label: 'Annulla', verbo: 'undo', btAcceso: { id, fai: 'annulla' } }],
  });
}
function toastFallito(d, altri, r) {
  const id = nuovaProposta({ d, altri, fatto: false });
  avviso(frasi(d).fallito(r && r.frase), {
    chiave: chiaveDi(d.indirizzo), durataSec: TOAST_SEC, icona: 'warning',
    azioni: [{ label: 'Riprova', verbo: 'reload', btAcceso: { id, fai: 'collega' } }],
  });
}

// Collega `d` togliendo l'audio agli `altri`; se non riesce, gli altri tornano com'erano. → { ok, gia?, r }
// Lo dice il toast: l'avviso al centro (#4306) tace, salvo per chi si era collegato da solo, che il toast non ha.
async function collegaAlPosto(d, altri, via) {
  const centro = globalThis.SN_AVVISI_CENTRO_MAIN;
  const ids = [d, ...altri].map((x) => x.indirizzo);
  if (centro) centro.taci(ids);
  let esito = null;
  try { return (esito = await collegaOra(d, altri, via)); } finally { if (centro) centro.libera(ids, { mostra: !!(esito && esito.ok && esito.gia) }); }
}
async function collegaOra(d, altri, via) {
  const scollegati = [];
  for (const x of altri) {
    const s = await comanda(richiesta(x, false), via);
    if (s && s.ok) scollegati.push(x);
  }
  const r = await comanda(richiesta(d, true), via);
  if (r && r.ok) return { ok: true, gia: r.gia === true, r, scollegati };
  for (const x of scollegati) await comanda(richiesta(x, true), via);
  return { ok: false, r, scollegati: [] };
}

// Il dispositivo si è acceso: la scelta, poi il collegamento o la domanda.
async function acceso(indirizzo) {
  const V = require('./dispositiviVicini');
  const stato = await V.statoPerAccesi();
  const d = stato && stato.dispositivi.find((x) => x.indirizzo === indirizzo);
  if (!d) return;
  let s = {};
  try { s = await globalThis.SN_STORAGE.getSettings(); } catch (_) {}
  const scelta = sceltaPer(s, d);
  const dec = decidi(d, { scelta, collegati: stato.dispositivi.filter((x) => x.collegato === true) });
  if (dec.fai === 'collega') {
    const esito = await collegaAlPosto(d, [], 'filo');
    // Già collegato quando il comando è arrivato: si è collegato da solo, e non si dice niente.
    if (esito.ok && !esito.gia) toastCollegato(d, []);
    else if (!esito.ok) toastFallito(d, [], esito.r);
  } else if (dec.fai === 'chiedi') {
    const id = nuovaProposta({ d, altri: dec.altri, fatto: false });
    avviso(frasi(d, dec.altri).chiedi, {
      chiave: chiaveDi(d.indirizzo), durataSec: TOAST_SEC, icona: iconaToast(d),
      azioni: [{ label: 'Collega', verbo: 'bluetooth', btAcceso: { id, fai: 'collega' } }],
    });
  }
}

// Da dispositiviVicini.js, a ogni sonda. Un toast ignorato non torna: si richiede solo dopo un «non c'è».
// → la promessa della decisione, che il giro non aspetta.
function sondato(indirizzo, presente) {
  if (typeof presente !== 'boolean' || !indirizzo) return null;
  const prima = presenze.get(indirizzo);
  presenze.set(indirizzo, presente);
  if (!presente) { toglie(chiaveDi(indirizzo)); return null; }
  if (prima !== false) return null;
  ultima = acceso(indirizzo).catch((e) => console.warn('[Filo] dispositivo Bluetooth acceso:', e && e.message ? e.message : e));
  return ultima;
}
let ultima = null;

// Da dispositiviVicini.js: collegato senza che Filo lo chiedesse (molte cuffie cercano da sole l'ultimo computer).
// Conta come acceso e collegato: la domanda ancora aperta non serve più.
function collegatoDaSolo(indirizzo) {
  if (!indirizzo) return;
  presenze.set(indirizzo, true);
  for (const [id, p] of proposte) {
    if (p.d.indirizzo === indirizzo && !p.fatto) { proposte.delete(id); toglie(chiaveDi(indirizzo)); }
  }
}

// Dal toast: { id, fai: 'collega' | 'annulla' } → { ok, frase? }. Vale solo per una proposta di questa sessione.
async function azione(msg) {
  const id = String((msg && msg.id) || '');
  const p = proposte.get(id);
  if (!p) return { ok: false, frase: 'Questa proposta è scaduta: collega il dispositivo dal Bluetooth della home.' };
  proposte.delete(id);
  if (msg.fai === 'collega' && !p.fatto) {
    const esito = await collegaAlPosto(p.d, p.altri, 'interfaccia');
    if (esito.ok) toastCollegato(p.d, esito.scollegati);
    else toastFallito(p.d, p.altri, esito.r);
    return { ok: esito.ok };
  }
  if (msg.fai === 'annulla' && p.fatto) {
    toglie(chiaveDi(p.d.indirizzo));
    const r = await comanda(richiesta(p.d, false), 'interfaccia');
    for (const x of p.altri) await comanda(richiesta(x, true), 'interfaccia');
    if (!r || !r.ok) {
      avviso(`${nomeDi(p.d)} non si è scollegato${r && r.frase ? `: ${r.frase}` : ''}`, { icona: 'warning', durataSec: TOAST_SEC });
    }
    return { ok: !!(r && r.ok) };
  }
  return { ok: false };
}

// La scelta di un dispositivo solo (tasto destro, chat): uguale a quella per tutti non resta scritta.
async function segnaScelta(d, scelta) {
  const C = globalThis.SN_CONST;
  const s = await globalThis.SN_STORAGE.getSettings();
  const prima = C.accesiPerDispositivo(s.bluetoothAccesiPer);
  const dopo = { ...prima };
  if (scelta && scelta !== C.sceltaAccesi(s.bluetoothAccesi)) dopo[d.indirizzo] = scelta;
  else delete dopo[d.indirizzo];
  if (JSON.stringify(dopo) === JSON.stringify(prima)) return;
  if (scriviFinto) await scriviFinto({ bluetoothAccesiPer: dopo });
  else await require('./handlers').applySettingsUpdate({ bluetoothAccesiPer: dopo });
}
let scriviFinto = null;

const _perProve = {
  azzera() { presenze.clear(); proposte.clear(); ultima = null; },
  // La decisione dell'ultimo acceso, finita.
  decisa: () => ultima || Promise.resolve(),
  // Le prove senza Electron sentono i toast e danno i comandi qui.
  usaAvviso(fn, fnRitira) { avvisa = typeof fn === 'function' ? fn : null; ritira = typeof fnRitira === 'function' ? fnRitira : null; },
  usaComanda(fn) { comandaFinto = typeof fn === 'function' ? fn : null; },
  usaScrivi(fn) { scriviFinto = typeof fn === 'function' ? fn : null; },
  proposte: () => [...proposte.entries()].map(([id, p]) => ({ id, indirizzo: p.d.indirizzo, fatto: p.fatto, altri: p.altri.map((x) => x.indirizzo) })),
};

const api = { sondato, collegatoDaSolo, azione, segnaScelta, sceltaPer, _perProve };
globalThis.SN_BLUETOOTH_ACCESI = api;

module.exports = { ...api, decidi, frasi, tipo, iconaToast, AUDIO, TOAST_SEC };
