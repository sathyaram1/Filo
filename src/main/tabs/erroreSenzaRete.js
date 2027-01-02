// Una scheda che non trova il nome del sito: se a mancare è Internet (router senza linea) la pagina d'errore lo dice,
// invece di «refuso», e la scheda riapre il sito da sola quando la rete torna (#2988.1). La regola su «sito o rete»
// sta in services/hostResolve.js; qui solo quando chiederla e la riapertura.

'use strict';

const { statoHost } = require('../services/hostResolve');

// ERR_NAME_NOT_RESOLVED, ERR_NAME_RESOLUTION_FAILED.
const NOME_NON_TROVATO = new Set([-105, -137]);
const RIPROVA_MS = 3000;
// Chromium ha già provato il nome senza proxy: il controllo del proxy di hostResolve qui non serve.
const DIRETTO = async () => true;

const attese = new WeakMap();

function hostDi(url) {
  try { return new URL(String(url)).hostname; } catch (_) { return ''; }
}

function daControllare(code) {
  return NOME_NON_TROVATO.has(Number(code));
}

async function senzaRete(failedUrl, { stato = statoHost } = {}) {
  const host = hostDi(failedUrl);
  if (!host) return false;
  try { return (await stato(host, { diretto: DIRETTO })) === 'senza_rete'; } catch (_) { return false; }
}

// Finché la scheda resta sulla pagina «senza Internet» di `failedUrl`, ogni RIPROVA_MS chiede della rete; tornata,
// riapre il sito. Una seconda attesa sulla stessa scheda sostituisce la prima: il sito si riapre una volta.
function riapriAlRitorno(wc, failedUrl, { stato = statoHost, ogni = RIPROVA_MS } = {}) {
  const NE = globalThis.SN_NET_ERROR;
  const mia = {};
  attese.set(wc, mia);
  const ancoraQui = () => {
    try {
      if (attese.get(wc) !== mia || wc.isDestroyed()) return false;
      const p = NE && NE.parse(wc.getURL());
      return !!p && p.senzaRete && p.target === failedUrl;
    } catch (_) { return false; }
  };
  // #4309 — la pagina non ha canali col main: che Filo sta per cambiare rete glielo dice lui, e solo quando cambia.
  let detto = false;
  const diceIlCambio = () => {
    const M = globalThis.SN_RETE_MIGLIORE_MAIN;
    const sta = !!(M && M.regia() && M.regia().staPerCambiare());
    if (sta === detto) return;
    detto = sta;
    try { wc.executeJavaScript(`window.filoCambiaRete && window.filoCambiaRete(${sta})`).catch(() => {}); } catch (_) {}
  };
  const giro = async () => {
    if (!ancoraQui()) return;
    const ancoraGiu = await senzaRete(failedUrl, { stato });
    if (!ancoraQui()) return;
    if (ancoraGiu) { diceIlCambio(); setTimeout(giro, ogni); return; }
    attese.delete(wc);
    try { wc.loadURL(failedUrl); } catch (_) {}
  };
  setTimeout(giro, ogni);
}

module.exports = { daControllare, senzaRete, riapriAlRitorno, RIPROVA_MS };
