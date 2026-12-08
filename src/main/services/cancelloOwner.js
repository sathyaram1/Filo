// Una funzione in pausa per chi non è owner (#896, #1592): visibile = interruttore acceso, oppure owner.
// Non dice mai «visibile» per un interruttore mai letto: assente o illeggibile vale «in pausa», come sul server.
// Lo usano redteamGate.js e inPausa.js; le porte che chiude stanno in tests/in-pausa.spec.mjs e redteam-pausa.spec.mjs.

'use strict';

const auth = require('../auth/google-auth');

// La riaccensione arriva alle altre installazioni entro questo tempo, senza riavvio; sull'installazione
// dell'owner subito. Un quarto d'ora tiene basse le letture di Firestore per utente.
const SCADENZA_MS = 15 * 60 * 1000;
// Un tentativo andato a vuoto (rete giù) si ripete presto: l'owner che riapre non deve aspettare la scadenza lunga.
const RIPROVA_MS = 30 * 1000;
// Quanto aspetta chi serve la pagina o un handler la PRIMA lettura, prima di rispondere «in pausa».
const ATTESA_PRIMA_LETTURA_MS = 4000;

function owner() {
  try { return Boolean(auth.isAdmin()); } catch (_) { return false; }
}

/**
 * `leggi()` → { risposto, aperto }; `scrivi(on, idToken)` → il valore scritto. Si chiamano a ogni uso:
 * le prove sostituiscono le funzioni del magazzino dopo il caricamento.
 */
function creaCancello({ leggi, scrivi, soloOwner }) {
  let aperto = false;
  let lettoAlle = 0;
  let tentatoAlle = 0;
  let inCorso = null;
  let adesso = () => Date.now();
  let ultimoStato = null;
  const ascoltatori = new Set();

  function stato() {
    const isOwner = owner();
    return { visible: aperto || isOwner, owner: isOwner, openToAll: aperto, letto: lettoAlle > 0 };
  }

  // Chi ascolta (il main, che lo dice alle pagine) sente solo i cambi di «visibile».
  function notificaSeCambia() {
    const s = stato();
    const prima = ultimoStato;
    ultimoStato = s;
    if (prima && prima.visible === s.visible && prima.openToAll === s.openToAll) return;
    for (const fn of ascoltatori) {
      try { fn(s); } catch (_) {}
    }
  }

  function rileggi() {
    if (inCorso) return inCorso;
    tentatoAlle = adesso();
    inCorso = (async () => {
      try {
        const r = await leggi();
        if (r && r.risposto) {
          aperto = r.aperto === true;
          lettoAlle = adesso();
        }
      } catch (_) {
        // Rete giù: resta l'ultima risposta del server (o «in pausa» se non ce n'è mai stata una).
      } finally {
        inCorso = null;
      }
      notificaSeCambia();
      return stato();
    })();
    return inCorso;
  }

  function scaduto() {
    const t = adesso();
    if (!lettoAlle) return t - tentatoAlle >= RIPROVA_MS || !tentatoAlle;
    return t - lettoAlle >= SCADENZA_MS && t - tentatoAlle >= RIPROVA_MS;
  }

  /** Rilegge se la copia è vecchia (o se `forza`), senza far aspettare chi chiede: torna lo stato di adesso. */
  function aggiorna({ forza = false } = {}) {
    if (forza || scaduto()) rileggi().catch(() => {});
    return stato();
  }

  /** Per chi deve decidere adesso (pagina, handler): alla prima lettura aspetta un poco, poi risponde. */
  async function assicura() {
    // L'owner la vede comunque: la lettura parte, ma lui non la aspetta.
    if (!lettoAlle && owner()) return aggiorna();
    if (!lettoAlle) {
      const lettura = scaduto() || inCorso ? rileggi() : null;
      if (lettura) {
        await Promise.race([lettura, new Promise((r) => setTimeout(r, ATTESA_PRIMA_LETTURA_MS))]);
      }
    } else {
      aggiorna();
    }
    return stato();
  }

  /** Il gesto dell'owner in Gestione: scrive il documento e vale subito su questa installazione. */
  async function impostaApertoATutti(on) {
    if (!owner()) throw new Error(soloOwner);
    const idToken = await auth.getIdToken();
    const scritto = await scrivi(Boolean(on), idToken);
    aperto = scritto;
    lettoAlle = adesso();
    tentatoAlle = lettoAlle;
    notificaSeCambia();
    return stato();
  }

  function suCambio(fn) {
    if (typeof fn === 'function') ascoltatori.add(fn);
    return () => ascoltatori.delete(fn);
  }

  // Chi entra o esce cambia «visibile» senza che l'interruttore si muova: da ogni porta, anche il rinnovo
  // rifiutato e la sessione ricaricata, non solo dal menu del Profilo (#991.2).
  if (typeof auth.suAccount === 'function') auth.suAccount(notificaSeCambia);

  return {
    SCADENZA_MS,
    stato,
    visibile: () => stato().visible,
    aggiorna,
    assicura,
    rileggiOra: () => rileggi(),
    impostaApertoATutti,
    suCambio,
    // Chi è entrato o uscito cambia «visibile» senza che l'interruttore si muova.
    accessoCambiato: () => notificaSeCambia(),
    _setAdesso: (fn) => { adesso = typeof fn === 'function' ? fn : () => Date.now(); },
  };
}

module.exports = { creaCancello, SCADENZA_MS };
