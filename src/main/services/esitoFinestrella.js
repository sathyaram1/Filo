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

// 'si', 'no' o 'dubbio'. `sito`: della scheda che l'ha aperta. `pagine`: gli indirizzi che la finestrella ha mostrato,
// in ordine. `daSola`: non l'ha chiusa l'utente né Filo, ma la pagina (window.close()) o la scheda che l'aveva aperta.
// 'dubbio': chiusa da sola fuori dal sito, dove un esito e un «Annulla» passati alla pagina col messaggio si chiudono
// uguali (#1725.2); decide nuovoAccesso.
function esito({ sito, pagine = [], daSola = false } = {}) {
  const viste = (Array.isArray(pagine) ? pagine : []).filter((u) => sitoDi(u));
  if (!sito || !viste.length) return 'no';
  const ultima = viste[viste.length - 1];
  if (rifiuto(ultima)) return 'no';
  const fuori = (u) => suIdentita(u) || !stessoContenitore(sitoDi(u), sito);
  if (daSola) return fuori(ultima) ? 'dubbio' : 'si';
  // Chiusa dall'utente: riuscito solo se era tornata al sito dopo la pagina d'accesso.
  const uscita = viste.findIndex(fuori);
  return uscita >= 0 && !fuori(ultima) ? 'si' : 'no';
}

// I segni d'accesso del sito (cookie e chiavi della memoria della pagina, come «nome=valore»): uno comparso o cambiato
// dall'apertura della finestrella è una sessione nuova. Quelli che c'erano già, come la sessione che il negozio apre a
// chi arriva, no.
function nuovoAccesso(prima = [], dopo = []) {
  const c = new Set(Array.isArray(prima) ? prima : []);
  return (Array.isArray(dopo) ? dopo : []).some((s) => !c.has(s));
}

// La pagina ha già reagito da sé alla finestrella, da come è cambiato il suo testo: impronte all'apertura, alla chiusura
// e adesso (null: non lette). Una pagina che cambia anche da sola conta come reazione solo se ha mandato qualcosa al
// sito dopo la chiusura (`scritto`). Nel dubbio no: la ricarica, a pagina ferma, costa meno di un accesso che non si vede.
function haReagito({ apertura = null, chiusura = null, adesso = null, scritto = false } = {}) {
  if (chiusura == null || adesso == null) return false;
  const prima = apertura == null ? chiusura : apertura;
  if (chiusura !== adesso) return prima === chiusura || !!scritto;
  return prima !== chiusura;
}

module.exports = { esito, nuovoAccesso, haReagito, stessoContenitore, sitoDi, suIdentita };
