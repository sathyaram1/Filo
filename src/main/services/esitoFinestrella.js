// Se l'accesso nella finestrella di «Continua con Google» e simili è riuscito, da come si è chiusa (#1725.1): da sola, o
// dall'utente dopo il ritorno sul sito che l'ha aperta. I cookie non decidono: il sito ne mette anche a chi non entra.
// Logica pura, per la ricarica della scheda e per la proposta «Resta connesso». Sentinella: tests/unit/esitoFinestrella.test.mjs.

'use strict';

const Sito = require('../../shared/stessoSito');
const Google = require('../../shared/dominiGoogle');
require('../../shared/authPopup');

function sitoDi(url) {
  return /^https?:/i.test(String(url || '')) ? (Sito.sitoDi(url) || null) : null;
}

// Google, i suoi domini nazionali e YouTube sono un accesso solo (dominiGoogle.js).
function stessoContenitore(a, b) {
  return !!a && !!b && (a === b || (Google.diGoogle(a) && Google.diGoogle(b)));
}

function suIdentita(url) {
  const AP = globalThis.SN_AUTH_POPUP;
  return !!(AP && AP.isIdentityAuthSurface(url));
}

// Un ritorno col rifiuto (consenso negato, accesso annullato) porta `error` nell'indirizzo, come vuole OAuth.
function rifiuto(url) {
  try {
    const u = new URL(url);
    return u.searchParams.has('error') || new URLSearchParams(u.hash.replace(/^#/, '')).has('error');
  } catch (_) { return false; }
}

// `sito`: della scheda che l'ha aperta. `pagine`: gli indirizzi che la finestrella ha mostrato, in ordine. `daSola`: non
// l'ha chiusa l'utente né Filo, ma la pagina (window.close() a flusso finito) o la scheda che l'aveva aperta.
function accessoRiuscito({ sito, pagine = [], daSola = false } = {}) {
  const viste = (Array.isArray(pagine) ? pagine : []).filter((u) => sitoDi(u));
  if (!sito || !viste.length) return false;
  const ultima = viste[viste.length - 1];
  if (rifiuto(ultima)) return false;
  if (daSola) return true;
  // Chiusa dall'utente: riuscito solo se era tornata al sito dopo la pagina d'accesso.
  const fuori = (u) => suIdentita(u) || !stessoContenitore(sitoDi(u), sito);
  const uscita = viste.findIndex(fuori);
  return uscita >= 0 && !fuori(ultima);
}

module.exports = { accessoRiuscito, stessoContenitore, sitoDi, suIdentita };
