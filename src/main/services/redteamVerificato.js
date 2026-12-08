// Chi ha riscattato un codice Red Team (#991): la voce «Invia attacco» del tasto destro c'è solo per lui.
// Il sì lo dà il server (redteamState); qui una copia per account, che il tasto destro legge senza aspettare.
// La lettura la dà handlers/redteam.js, che la chiede solo con il Red Team visibile. Prove: tests/redteam-verificati.spec.mjs.

'use strict';

const auth = require('../auth/google-auth');

const SCADENZA_MS = 30 * 60_000;
// Rete giù: non si richiede a ogni tasto destro.
const RIPROVA_MS = 60_000;

const copie = new Map();
const ascoltatori = new Set();
let leggi = null;
// Lettura e tentativo fallito valgono per l'account che li ha fatti: chi entra dopo legge il suo (#991.1).
let inCorso = null;
let inCorsoPer = null;
let fallita = { per: null, il: 0 };

// Le schede già aperte tengono la loro copia: un cambio va detto a loro, non aspetta il loro tasto destro.
function suCambio(fn) {
  if (typeof fn === 'function') ascoltatori.add(fn);
  return () => ascoltatori.delete(fn);
}

function avvisa() {
  for (const fn of ascoltatori) { try { fn(); } catch (_) {} }
}

// Un altro account ha un'altra copia: le schede aperte richiedono la voce subito, non al secondo tasto destro (#991.1).
if (typeof auth.suAccount === 'function') auth.suAccount(avvisa);

function chi() {
  if (!auth.isSignedIn()) return null;
  return String(auth.getProfile()?.email || '');
}

function leggiCon(fn) { leggi = typeof fn === 'function' ? fn : null; }

// Solo una risposta del server col suo sì o no: un errore o la pausa non dicono niente.
function ricorda(risposta, account = chi()) {
  if (account == null || !risposta || risposta.paused || risposta.error || typeof risposta.verified !== 'boolean') return;
  const prima = !!copie.get(account)?.verificato;
  copie.set(account, { verificato: risposta.verified, letto: Date.now() });
  if (prima === risposta.verified) return;
  avvisa();
}

function rileggi() {
  const account = chi();
  if (inCorso && inCorsoPer === account) return inCorso;
  if (account == null || !leggi) return Promise.resolve();
  if (fallita.per === account && Date.now() - fallita.il < RIPROVA_MS) return Promise.resolve();
  const segnaFallita = () => { fallita = { per: account, il: Date.now() }; };
  const lettura = Promise.resolve()
    .then(() => leggi())
    .then((r) => {
      if (r && typeof r.verified === 'boolean' && !r.paused) ricorda(r, account);
      else segnaFallita();
    }, segnaFallita)
    .finally(() => { if (inCorso === lettura) { inCorso = null; inCorsoPer = null; } });
  inCorso = lettura;
  inCorsoPer = account;
  return lettura;
}

// Quello che si sa adesso; una copia mancante o scaduta si rilegge in sottofondo e vale dalla domanda dopo.
function noto() {
  const account = chi();
  if (account == null) return false;
  const copia = copie.get(account);
  if (!copia || Date.now() - copia.letto > SCADENZA_MS) rileggi();
  return !!(copia && copia.verificato);
}

async function assicura() {
  const account = chi();
  if (account == null) return false;
  if (!copie.has(account)) await rileggi();
  return noto();
}

module.exports = { leggiCon, ricorda, noto, assicura, suCambio, SCADENZA_MS };
