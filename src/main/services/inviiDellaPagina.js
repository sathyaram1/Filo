// Cosa le pagine hanno mandato al loro sito, e quali sono nate da un invio: chi chiude Filo da solo deve sapere se ciò che
// c'era in una pagina è già arrivato, e se quella pagina si può riaprire (#4296, tabs/primaDiAggiornare.js). Cosa è un
// invio, e di quale pagina, si decide solo qui: lo chiedono anche tabs/precaricoScaduto.js e richiesteDellaPagina.js.
'use strict';

const Cookies = require('./cookies');

const TETTO = 500;
const LEGGE = /^(GET|HEAD|OPTIONS)$/i;
const documenti = new Map(); // «id della pagina, indirizzo» → vero se l'ultima volta è arrivato con un invio
const inViaggio = new Map();
const arrivati = []; // { webContentsId, url, da }

const senzaAncora = (url) => String(url || '').split('#')[0];
const inTetto = (m) => { if (m.size > TETTO) m.delete(m.keys().next().value); };
const sitoDi = (url) => { try { return Cookies.registrableOf(url) || new URL(url).hostname; } catch (_) { return ''; } };

const scrive = (d) => !LEGGE.test(String(d.method || 'GET'));
// Un «ping» è una statistica: non porta niente di ciò che l'utente ha fatto.
const invio = (d) => scrive(d) && d.resourceType !== 'ping';
// Una richiesta passata dal lavoratore del sito non dice da quale pagina viene: la si riconosce dal sito.
const vieneDa = (d, id, url) => (d.webContentsId ? d.webContentsId === id : sitoDi(d.url) === sitoDi(url));

function partita(d) {
  if (!d) return;
  // A ogni rimando si ripassa di qui col metodo nuovo: un invio che finisce su una pagina normale si riapre.
  if (d.resourceType === 'mainFrame') {
    const k = `${d.webContentsId} ${senzaAncora(d.url)}`;
    documenti.delete(k);
    documenti.set(k, scrive(d));
    inTetto(documenti);
  }
  if (!invio(d) || inViaggio.has(d.id)) return;
  inViaggio.set(d.id, Date.now());
  inTetto(inViaggio);
}
function finita(d, riuscita) {
  const da = d && inViaggio.get(d.id);
  if (!da) return;
  inViaggio.delete(d.id);
  if (!riuscita || d.statusCode >= 400) return;
  arrivati.push({ webContentsId: d.webContentsId || null, url: d.url, da });
  if (arrivati.length > TETTO) arrivati.shift();
}

const avvia = () => Cookies.osservaRichieste(partita, finita);

const natoDaUnInvio = (id, url) => documenti.get(`${id} ${senzaAncora(url)}`) === true;
// Gli invii riusciti della pagina partiti da `dal`.
function dopo(id, url, dal) {
  return arrivati.filter((x) => x.da >= dal && vieneDa(x, id, url)).map((x) => ({ da: x.da, dove: x.url }));
}

module.exports = { avvia, partita, finita, natoDaUnInvio, dopo, scrive, invio, sitoDi, vieneDa };
