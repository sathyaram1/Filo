// I feedback di chi non ha la credenziale dell'owner: partono e si ritirano solo da due funzioni del server, con
// l'identità dell'installazione (#1400). Il documento lo compone src/shared/feedback.js; qui non si ritenta, lo fa la coda.
// Prove: tests/unit/feedbackIngresso.test.mjs, tests/feedback-dal-server.spec.mjs.
'use strict';

const { createHash } = require('node:crypto');
const { impronta } = require('./identitaMacchina');

// Il server si dà 60 secondi: oltre, la risposta non arriva più e la coda riprova con lo stesso id.
const ATTESA_MS = 65000;

function entro(promessa, ms) {
  let timer = null;
  const tetto = new Promise((_, no) => {
    timer = setTimeout(() => no(Object.assign(new Error('timeout: il server non ha risposto'), { code: 'timeout' })), ms);
    if (typeof timer.unref === 'function') timer.unref();
  });
  return Promise.race([promessa, tetto]).finally(() => clearTimeout(timer));
}

const collegatoConGoogle = () => { try { return !!require('../auth/google-auth').isSignedIn(); } catch (_) { return false; } };

// L'identità dell'installazione persa per sempre non deve lasciare muto chi ha un accesso Google: si passa da quello.
const PERSA = {
  feedbackSubmit: 'La tua segnalazione non è partita: il server non riconosce più questa copia di Filo. '
    + 'Accedi con Google dal menu del profilo, poi rimandala.',
  // Rimandarla o accedere non servirebbe: la segnalazione è arrivata, e la può ritirare solo l'identità che l'ha mandata.
  feedbackRitira: 'Non si può più ritirare da qui: il server non riconosce più questa copia di Filo, che l’aveva mandata.',
};

async function chiama(nome, data) {
  const W = globalThis.SN_WALLET_MAIN;
  if (!W || typeof W.chiama !== 'function') throw new Error('le funzioni del server non sono ancora pronte');
  try {
    return await entro(W.chiama(nome, data), ATTESA_MS);
  } catch (e) {
    if (!e || (e.code !== 'identity_lost' && e.code !== 'identity_unreadable')) throw e;
    if (collegatoConGoogle()) return entro(W.chiama(nome, data, { conGoogle: true }), ATTESA_MS);
    if (e.code === 'identity_unreadable') throw e;
    throw Object.assign(new Error(PERSA[nome]), { rifiutato: true, reason: 'identita_persa' });
  }
}

/**
 * Il segno di chi manda da qui adesso, con la stessa scelta d'identità di `chiama`: scritto su una segnalazione all'invio,
 * dice poi se il server la lascerà ritirare a questa copia. Un'impronta: l'uid non finisce nell'elenco né nel backup.
 * '' = nessuna identità nota. Con l'identità dell'installazione non fa rete.
 */
async function mittente() {
  let uid = '';
  try { uid = require('../auth/anon-auth').uidNoto(); } catch (_) {}
  if (!uid && collegatoConGoogle()) uid = await require('../auth/google-auth').getUid().catch(() => '');
  return uid ? createHash('sha256').update(`mittente:${uid}`).digest('hex').slice(0, 32) : '';
}

// Un sì o un no motivato; il resto è un guasto, e chi chiama riprova.
function risposta(r) {
  if (r && (r.ok === true || (r.ok === false && r.reason && r.reason !== 'server_error'))) return r;
  throw new Error('il server non ha risposto come doveva');
}

/** `data`: i campi pronti da feedback.js. → { ok:true, stato, id, num } | { ok:false, reason, campo }. Un guasto lancia. */
async function invia(data) {
  const macchina = await impronta().catch(() => '');
  return risposta(await chiama('feedbackSubmit', { ...data, ...(macchina ? { macchina } : {}) }));
}

/** → { ok:true, stato:'ritirata' } | { ok:false, reason:'non_tuo'|'gia_risolto' }. Un guasto lancia. */
async function ritira(id) {
  return risposta(await chiama('feedbackRitira', { id: String(id || '') }));
}

globalThis.SN_FEEDBACK_INGRESSO = { invia, ritira, mittente };
module.exports = { invia, ritira, mittente };
