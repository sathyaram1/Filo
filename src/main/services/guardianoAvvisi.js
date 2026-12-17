// Il passaggio unico degli avvisi nati da un compito che ha letto cose di altri (#536): un'automazione che vuole mettere
// un avviso nella home passa da `proponi`, mai da addNotification. Controlli fissi, poi il guardiano; senza risposta la
// coda «in attesa del controllo», riprovata a ogni giro. Sentinella: tests/unit/guardianoAvvisi.test.mjs.

const Storage = globalThis.SN_STORAGE;
const KEY = globalThis.SN_CONST.STORAGE_KEYS.FILO_AVVISI_IN_ATTESA;
const Uscita = require('./guardianoUscita');
const G = () => globalThis.SN_GUARDIANO;
const Mem = () => globalThis.SN_FILO_MEMORY;

// Largo: un controllo giù per giorni con una casella di posta piena. Oltre, l'avviso in coda lo dice col numero.
const CODA_MAX = 5000;
const GIRO_MS = 10 * 60 * 1000;

// Il tipo di fonte, detto da Filo: il nome del mittente lo sceglie chi scrive, e nella riga di Filo non entra.
const FONTI = Object.freeze({ mail: 'una mail', pagina: 'una pagina', ricerca: 'una ricerca sul web', messaggio: 'un messaggio' });
function daDove(fonte) { return FONTI[fonte && fonte.tipo] || 'una cosa scritta da altri'; }

// I collegamenti mostrano dove portano davvero, sempre: «scritta (dominio)», mai un link che nasconde la destinazione.
function conDestinazione(testo) {
  const S = globalThis.SN_GUARDIANO_STATICO;
  return String(testo || '').replace(/\[([^\]\n]{0,200})\]\(\s*([^\s)]{1,500})\s*\)/g, (_m, scritta, url) => {
    const h = S ? S.hostDi(url) : '';
    return h ? `${scritta} (${h})` : scritta;
  }).replace(/\bhttps?:\/\/[^\s)<>\]"']+/gi, (u) => {
    const h = S ? S.hostDi(u) : '';
    return h ? `${u} (${h})` : u;
  });
}

async function leggiCoda() {
  try { const l = await Storage.getRaw(KEY, { voci: [], tolte: 0 }); return l && Array.isArray(l.voci) ? l : { voci: [], tolte: 0 }; } catch (_) { return { voci: [], tolte: 0 }; }
}
let fila = Promise.resolve();
function inFila(f) { const p = fila.then(f, f); fila = p.catch(() => {}); return p; }

async function giudica(a) {
  const stato = { stato: 'contaminato', classe: a.classe ?? 5, fonte: { classe: a.classe ?? 5, chiave: a.sito ? `sito:${a.sito}` : 'avviso', motivo: `è nato da ${daDove(a.fonte)}` } };
  const fisso = await require('./guardianoRisposta').controlloFisso(a.testo, { avviso: true });
  if (fisso) return fisso;
  return Uscita.sulTesto(a.testo, { stato, sito: a.sito || '', richiesta: a.richiesta || '', scrittori: a.scrittori });
}

// `a`: { testo, fonte: { tipo }, sito, classe, richiesta (la regola dell'automazione), scrittori (le funzioni che l'hanno
// scritto) }. Torna { esito: 'passa'|'blocca'|'attesa', avviso? }.
async function proponi(a, { daCoda = false } = {}) {
  const corpo = String((a && a.testo) || '').trim();
  if (!corpo) return { esito: 'vuoto' };
  // Il mittente si vede sull'avviso che passa, e il guardiano lo giudica insieme al testo: lo sceglie chi scrive.
  const mittente = String((a && a.fonte && a.fonte.mittente) || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const testo = mittente && !daCoda ? `Da ${mittente}: ${corpo}` : corpo;
  const voce = { ...a, testo, ts: a.ts || new Date().toISOString() };
  const v = await giudica(voce);
  if (v.passa === true) return { esito: 'passa', avviso: await Mem().addNotification({ kind: 'info', text: conDestinazione(testo) }) };
  if (v.passa === false) {
    await Uscita.ferma({ dove: 'avviso', motivo: v.motivo, testo, sito: voce.sito || '' });
    const riga = `Ho fermato un avviso nato da ${daDove(voce.fonte)}: ${v.motivo}. Lo trovi in Sicurezza, sotto «Fermati dal secondo controllo».`;
    return { esito: 'blocca', avviso: await Mem().addNotification({ kind: 'alert', text: riga }) };
  }
  // Senza giudizio non compare e non si perde: in coda, e un avviso di Filo dice che c'è e perché.
  if (!daCoda) {
    await inFila(async () => {
      const c = await leggiCoda();
      c.voci.push(voce);
      if (c.voci.length > CODA_MAX) { c.tolte = (c.tolte || 0) + (c.voci.length - CODA_MAX); c.voci.splice(0, c.voci.length - CODA_MAX); }
      await Storage.setRaw(KEY, c);
    });
    const perche = v.causa === 'senza-modello' || v.causa === 'stesso-modello'
      ? 'il guardiano non ha un modello suo: si sceglie in Opzioni, Modelli, «Guardiano», diverso da quello della chat'
      : 'il controllo non risponde, riprovo da solo';
    await Mem().addNotification({ kind: 'info', text: `Un avviso nato da ${daDove(voce.fonte)} è in attesa del controllo di sicurezza: ${perche}.` });
  }
  return { esito: 'attesa', causa: v.causa };
}

// Un giro sulla coda: chi ha avuto un giudizio esce, gli altri restano nell'ordine.
async function riprova() {
  const c = await leggiCoda();
  if (!c.voci.length) return { fatti: 0, restano: 0, tolte: c.tolte || 0 };
  const restano = [];
  for (const voce of c.voci) {
    const r = await proponi(voce, { daCoda: true });
    if (r.esito === 'attesa') restano.push(voce);
  }
  await inFila(async () => {
    const ora = await leggiCoda();
    const nuove = ora.voci.slice(c.voci.length);
    await Storage.setRaw(KEY, { voci: [...restano, ...nuove], tolte: ora.tolte || 0 });
  });
  return { fatti: c.voci.length - restano.length, restano: restano.length, tolte: c.tolte || 0 };
}
async function inAttesa() { return leggiCoda(); }

let timer = null;
function avvia() {
  if (timer) return;
  timer = setInterval(() => { riprova().catch(() => {}); }, GIRO_MS);
  if (timer.unref) timer.unref();
  setTimeout(() => { riprova().catch(() => {}); }, 30 * 1000).unref?.();
}

module.exports = { proponi, riprova, inAttesa, conDestinazione, avvia, CODA_MAX };
