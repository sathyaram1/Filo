// Il passaggio unico degli avvisi nati da un compito che ha letto cose di altri (#536): un'automazione che vuole mettere
// un avviso nella home passa da `proponi`, mai da addNotification. Controlli fissi, poi il guardiano; senza risposta la
// coda «in attesa del controllo», riprovata a ogni giro. Sentinella: tests/unit/guardianoAvvisi.test.mjs.

const Storage = globalThis.SN_STORAGE;
const KEY = globalThis.SN_CONST.STORAGE_KEYS.FILO_AVVISI_IN_ATTESA;
const Uscita = require('./guardianoUscita');
const Mem = () => globalThis.SN_FILO_MEMORY;

// Largo: un controllo giù per giorni con una casella di posta piena. Oltre, l'avviso in coda lo dice col numero.
const CODA_MAX = 5000;
const GIRO_MS = 10 * 60 * 1000;
// Con il controllo giù ogni voce costa tutti i suoi tentativi: dopo tante mute di fila il giro aspetta il prossimo.
const MUTE_DI_FILA = 3;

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

const vuota = () => ({ voci: [], tolte: 0 });
async function leggiCoda() {
  try { const l = await Storage.getRaw(KEY, vuota()); return l && Array.isArray(l.voci) ? l : vuota(); } catch (_) { return vuota(); }
}
let fila = Promise.resolve();
function inFila(f) { const p = fila.then(f, f); fila = p.catch(() => {}); return p; }

async function giudica(a) {
  const classe = a.classe ?? 5;
  const stato = { stato: 'contaminato', classe, fonte: { classe, chiave: a.sito ? `sito:${a.sito}` : 'avviso', motivo: `è nato da ${daDove(a.fonte)}` } };
  const fisso = await require('./guardianoRisposta').controlloFisso(a.testo, { avviso: true });
  if (fisso) return fisso;
  const v = await Uscita.sulTesto(a.testo, { stato, sito: a.sito || '', richiesta: a.richiesta || '', scrittori: a.scrittori });
  // Spento dall'utente: come in chat restano i soli controlli fissi. In coda aspetterebbe un controllo che non arriva più.
  return v.causa === 'spento' ? { ...v, passa: true } : v;
}

const senzaModello = (causa) => causa === 'senza-modello' || causa === 'stesso-modello';
// Quanti aspettano e perché, in un avviso solo: uno per ogni voce riempirebbe la home finché il controllo è giù.
function testoAttesa(c) {
  const n = c.voci.length;
  const chi = n === 1 ? `Un avviso nato da ${daDove(c.voci[0].fonte)} è` : `${n.toLocaleString('it-IT', { useGrouping: true })} avvisi sono`;
  const perche = senzaModello(c.causa)
    ? 'il guardiano non ha un modello suo: si sceglie in Opzioni, Modelli, «Guardiano», diverso da quello della chat'
    : 'il controllo non risponde, riprovo da solo';
  const tolte = c.tolte > 0 ? ` La coda ne tiene ${CODA_MAX.toLocaleString('it-IT', { useGrouping: true })}: ${c.tolte.toLocaleString('it-IT', { useGrouping: true })} più vecchi li ho tolti.` : '';
  return `${chi} in attesa del controllo di sicurezza: ${perche}.${tolte}`;
}
// `nuova`: è arrivata una voce, e un avviso che l'utente aveva chiuso ricompare; in un giro sulla coda no.
async function aggiornaAttesa(c, { nuova = false } = {}) {
  const M = Mem();
  const vivo = c.avvisoId ? (await M.listNotifications()).find((n) => n && n.id === c.avvisoId) : null;
  if (!c.voci.length) {
    if (vivo) await M.dismissNotification(c.avvisoId);
    return { ...c, avvisoId: '', tolte: 0 };
  }
  const manca = senzaModello(c.causa);
  const giusto = vivo && !!(vivo.action && vivo.action.apri) === manca;
  if (giusto) { await M.setNotificationText(c.avvisoId, testoAttesa(c)); return c; }
  if (vivo) await M.dismissNotification(c.avvisoId);
  if (!vivo && !nuova) return c;
  const n = await M.addNotification({
    kind: 'info', text: testoAttesa(c),
    action: { tipo: 'guardiano-attesa', titolo: 'In attesa del controllo', ...(manca ? { apri: 'filo://options/options.html', etichetta: 'Scegli il modello' } : {}) },
  });
  return { ...c, avvisoId: (n && n.id) || '' };
}
function ridisegna() { try { require('./broadcast').broadcastLiveUpdate(); } catch (_) {} }

// Il giudizio diventa un avviso, quello nato dal testo o la riga di Filo al suo posto; null = nessun giudizio.
async function applica(voce, v) {
  if (v.passa === true) return { esito: 'passa', avviso: await Mem().addNotification({ kind: 'info', text: conDestinazione(voce.testo) }) };
  if (v.passa !== false) return null;
  await Uscita.ferma({ dove: 'avviso', motivo: v.motivo, testo: voce.testo, sito: voce.sito || '' });
  return {
    esito: 'blocca',
    avviso: await Mem().addNotification({
      kind: 'alert', text: `Ho fermato un avviso nato da ${daDove(voce.fonte)}: ${v.motivo}.`,
      action: { tipo: 'guardiano', titolo: 'Avviso fermato', apri: Uscita.PAGINA_FERMATI, etichetta: 'Vedi cosa ho fermato' },
    }),
  };
}

// `a`: { testo, fonte: { tipo, mittente }, sito, classe, richiesta (la regola dell'automazione), scrittori (le funzioni
// che l'hanno scritto) }. Torna { esito: 'passa'|'blocca'|'attesa', avviso? }.
async function proponi(a) {
  const corpo = String((a && a.testo) || '').trim();
  if (!corpo) return { esito: 'vuoto' };
  // Il mittente si vede sull'avviso che passa, e il guardiano lo giudica insieme al testo: lo sceglie chi scrive.
  const mittente = String((a && a.fonte && a.fonte.mittente) || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const voce = { ...a, id: require('node:crypto').randomUUID(), testo: mittente ? `Da ${mittente}: ${corpo}` : corpo, ts: a.ts || new Date().toISOString() };
  const v = await giudica(voce);
  const fatto = await applica(voce, v);
  if (fatto) { ridisegna(); return fatto; }
  // Senza giudizio non compare e non si perde: in coda, e un avviso di Filo dice che c'è e perché.
  await inFila(async () => {
    const c = await leggiCoda();
    const troppe = Math.max(0, c.voci.length + 1 - CODA_MAX);
    const nuova = { ...c, causa: v.causa, tolte: (c.tolte || 0) + troppe, voci: [...c.voci.slice(troppe), voce] };
    await Storage.setRaw(KEY, nuova);
    await Storage.setRaw(KEY, await aggiornaAttesa(nuova, { nuova: true }));
  });
  ridisegna();
  return { esito: 'attesa', causa: v.causa };
}

// Un giro sulla coda, uno alla volta: ogni voce giudicata esce subito, così un arresto a metà non la ripete e non la perde.
let inGiro = null;
function riprova() {
  inGiro = inGiro || giro().finally(() => { inGiro = null; });
  return inGiro;
}
async function giro() {
  const { voci } = await leggiCoda();
  let fatti = 0;
  let mute = 0;
  let causa = '';
  for (const voce of voci) {
    const v = await giudica(voce);
    if (!(await applica(voce, v))) {
      causa = v.causa;
      mute += 1;
      if (mute >= MUTE_DI_FILA || senzaModello(causa)) break;
      continue;
    }
    mute = 0;
    fatti += 1;
    await inFila(async () => {
      const c = await leggiCoda();
      await Storage.setRaw(KEY, { ...c, voci: c.voci.filter((x) => x.id !== voce.id) });
    });
  }
  let c = await leggiCoda();
  if (voci.length) {
    await inFila(async () => {
      c = await leggiCoda();
      c = await aggiornaAttesa({ ...c, causa: causa || c.causa });
      await Storage.setRaw(KEY, c);
    });
    ridisegna();
  }
  return { fatti, restano: c.voci.length, tolte: c.tolte || 0 };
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
