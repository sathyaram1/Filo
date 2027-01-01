// Cosa le pagine hanno mandato al loro sito, e quali sono nate da un invio: chi chiude Filo da solo deve sapere se ciò che
// c'era in una pagina è già arrivato, e se quella pagina si può riaprire (#4296, tabs/primaDiAggiornare.js).
'use strict';

const Cookies = require('./cookies');

const TETTO = 500;
const LEGGE = /^(GET|HEAD|OPTIONS)$/i;
const documenti = new Map(); // «id della pagina, indirizzo» → vero se l'ultima volta è arrivato con un invio
const inViaggio = new Map();
const arrivati = []; // { chi, da, dove }

const senzaAncora = (url) => String(url || '').split('#')[0];
const inTetto = (m) => { if (m.size > TETTO) m.delete(m.keys().next().value); };
const sito = (url) => { try { return Cookies.registrableOf(url) || new URL(url).hostname; } catch (_) { return ''; } };

function partita(d) {
  if (!d) return;
  const invio = !LEGGE.test(String(d.method || 'GET'));
  // A ogni rimando si ripassa di qui col metodo nuovo: un invio che finisce su una pagina normale si riapre.
  if (d.resourceType === 'mainFrame') {
    const k = `${d.webContentsId} ${senzaAncora(d.url)}`;
    documenti.delete(k);
    documenti.set(k, invio);
    inTetto(documenti);
  }
  // Un «ping» è una statistica: non porta niente di ciò che l'utente ha fatto.
  if (!invio || d.resourceType === 'ping' || inViaggio.has(d.id)) return;
  inViaggio.set(d.id, Date.now());
  inTetto(inViaggio);
}
function finita(d, riuscita) {
  const da = d && inViaggio.get(d.id);
  if (!da) return;
  inViaggio.delete(d.id);
  if (!riuscita || d.statusCode >= 400) return;
  // Una richiesta passata dal lavoratore del sito non dice da quale pagina viene: la si riconosce dal sito.
  arrivati.push({ chi: d.webContentsId || null, da, dove: d.url });
  if (arrivati.length > TETTO) arrivati.shift();
}

const avvia = () => Cookies.osservaRichieste(partita, finita);

const natoDaUnInvio = (id, url) => documenti.get(`${id} ${senzaAncora(url)}`) === true;
// Gli invii riusciti della pagina partiti da `dal`, col segno di quelli al suo stesso sito.
function dopo(id, url, dal) {
  const qui = sito(url);
  return arrivati.filter((x) => x.da >= dal && (x.chi === id || (!x.chi && sito(x.dove) === qui)))
    .map((x) => ({ da: x.da, dove: x.dove, stessoSito: sito(x.dove) === qui }));
}

module.exports = { avvia, partita, finita, natoDaUnInvio, dopo };
