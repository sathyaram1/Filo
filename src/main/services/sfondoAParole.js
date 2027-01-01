// Lo sfondo della home descritto nelle Preferenze (#3498): il modello della chat sceglie da dove prenderlo, e l'azione è la
// stessa della chat, coi suoi livelli e le sue conferme. Due passi, così la pagina dice cosa sta aspettando.
// Prove: tests/sfondo-a-parole.spec.mjs.

'use strict';

const TIPI = ['IMMAGINI_WEB', 'GENERA_IMMAGINE', 'CERCA_FOTO', 'CAROSELLO'];
const TESTO_MAX = 2000;

const riga = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const tipoDi = (a) => String((a && a.type) || '').toUpperCase();
const maiuscola = (t) => { const s = riga(t); return s ? s[0].toUpperCase() + s.slice(1).replace(/([^.!?…])$/, '$1.') : ''; };

// Primo passo → { ok, azione } | { ok: false, frase }.
async function scegli(testo) {
  const chiesto = riga(testo);
  if (!chiesto) return { ok: false, frase: 'Scrivi che sfondo vuoi.' };
  if (chiesto.length > TESTO_MAX) return { ok: false, frase: `La descrizione è di ${chiesto.length} caratteri, il massimo è ${TESTO_MAX}: accorciala.` };
  const { SN_CONST: C, SN_ACTION_TOOLS: T } = globalThis;
  const { Gate } = require('./impostazioniEffettive');
  let r = null;
  try {
    r = await Gate.complete({
      action: C.ACTIONS.FILO_CHAT, messages: C.PROMPTS.sfondoAParole({ testo: chiesto }), tools: T.definizioniDi(TIPI.map((tipo) => ({ tipo }))),
    });
  } catch (e) {
    return { ok: false, frase: globalThis.SN_CHAT_ERRORS.friendly(e) };
  }
  const azione = T.toolCallsToActions(r.toolCalls || []).find((a) => TIPI.includes(tipoDi(a)));
  if (!azione) return { ok: false, frase: maiuscola(r.text) || 'Non ho capito che sfondo vuoi: prova a descriverlo.' };
  // Il campo promette uno sfondo: un modello che dimentica di dirlo mostrerebbe soltanto delle immagini.
  if (tipoDi(azione) !== 'CAROSELLO' && !globalThis.SN_SFONDO_HOME.modo(azione)) azione.sfondo = 'metti';
  return { ok: true, azione };
}

// Perché non c'è uno sfondo nuovo, in una frase per l'utente.
function frasePer(azione, o) {
  if (o.carosello && o.carosello.errore) return `${maiuscola(o.carosello.errore)} ${maiuscola(o.carosello.saltate)}`.trim();
  if (o.nonMesso) return maiuscola(o.nonMesso);
  if (o.blocked === 'guardiano') return `Non l'ho fatto. ${maiuscola(o.motivo)}`.trim();
  if (o.cartellaMancante) return `La cartella «${riga(o.cartellaMancante)}» non c'è.`;
  if (o.error || o.reason) return maiuscola(o.error || o.reason);
  if (tipoDi(azione) === 'CERCA_FOTO') {
    const n = (o.foto && o.foto.guardate) || 0;
    const saltate = maiuscola(o.foto && o.foto.saltate);
    return `${n ? `Ho guardato ${n} foto e non l'ho trovata.` : 'Non ho trovato foto da guardare: indica la cartella dove stanno.'} ${saltate}`.trim();
  }
  return 'Non ho trovato immagini grandi quanto il tuo schermo: prova con altre parole.';
}

// Cosa manca a un risultato riuscito, in una frase per l'utente.
function avvisoPer(o) {
  const c = o.carosello || {};
  return [
    o.chieste ? `ne ho disegnate ${o.massimo} delle ${o.chieste} chieste: il massimo è ${o.massimo} per volta` : '',
    c.trovate ? `la cartella ha ${c.trovate} foto: nel carosello ne stanno ${c.massimo}` : '',
    c.saltate, o.foto && o.foto.saltate,
  ].map(maiuscola).filter(Boolean).join(' ');
}

// Secondo passo → { ok, immagini, avviso? } |{ ok, conferma: { livello, testo, parti }, azione } | { ok: false, frase }.
async function esegui({ testo, azione, confermata, sender }, executeFiloAction) {
  if (!TIPI.includes(tipoDi(azione))) return { ok: false, frase: 'Questa richiesta non è uno sfondo.' };
  const parole = riga(testo).slice(0, TESTO_MAX);
  const fai = (a, confirmed) => executeFiloAction(a, { sender, parole: [parole], domanda: parole, richiesta: parole, confirmed, turnoDellUtente: true });
  const conferma = (r, a) => ({ ok: true, conferma: { livello: r.needsConfirm, testo: r.describe || '', parti: r.parti || null, guardiano: r.guardiano || '' }, azione: a });
  const r = await fai(azione, confermata === true);
  if (r && r.needsConfirm) return conferma(r, azione);
  const o = (r && r.output) || {};
  const immagini = Array.isArray(o.immagini) ? o.immagini : [];
  // Non era fra le foto guardate e ne restano: la domanda «continuo?» la fa la stessa conferma, col numero e il costo.
  if (!immagini.length && o.foto && o.foto.resto) {
    const altra = { ...azione, da: o.foto.seguito };
    const s = await fai(altra, false);
    if (s && s.needsConfirm) return conferma(s, altra);
  }
  const fatto = !(o.carosello && o.carosello.errore) && (immagini.length > 0 || !!(r && r.executed && o.carosello));
  if (!fatto || o.nonMesso) return { ok: false, frase: frasePer(azione, o), immagini };
  const avviso = avvisoPer(o);
  return { ok: true, immagini, ...(avviso ? { avviso } : {}) };
}

module.exports = { scegli, esegui };
