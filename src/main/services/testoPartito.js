'use strict';

// Il messaggio è arrivato al sito? Il campo non c'è più o la pagina è già un'altra, e la risposta del sito può venire prima
// o dopo: qui le richieste di una scheda e i testi che le aspettano si incontrano (#3727). Non tiene niente sul disco.
// Chi decide cosa fare del testo è testoDeiCampi.js; prove in tests/unit/testoPartito.test.mjs.

const { porta } = require('../../shared/testoScritto.js');
const { testoDellaRichiesta } = require('./testoInviato');

// Un allegato pesante può metterci minuti.
const ATTESA_MS = 10 * 60 * 1000;
// Una richiesta finita un attimo prima che la pagina dica che il campo è sparito.
const RICORDO_MS = 30 * 1000;
const RICORDATE = 8;

// Scheda (id del WebContents) → { richieste, attese }
const schede = new Map();

function dellaScheda(id) {
  const ora = Date.now();
  for (const [k, s] of schede) {
    s.richieste = s.richieste.filter((r) => ora - r.finita < RICORDO_MS);
    s.attese = s.attese.filter((a) => ora - a.da < ATTESA_MS);
    if (!s.richieste.length && !s.attese.length && k !== id) schede.delete(k);
  }
  if (!schede.has(id)) schede.set(id, { richieste: [], attese: [] });
  return schede.get(id);
}

// Vero se quella richiesta ha deciso. Una partita prima del gesto è il salvataggio della bozza. Verso un altro sito può
// essere il servizio che tiene i commenti, o chi registra la sessione: vale solo dopo un pulsante che dice «manda».
function decide(a, r) {
  if (r.partita < a.da || (r.altrove && !a.mandato)) return false;
  if (r.respinto && !a.tolto) return false;
  if (!porta((r.testo ??= testoDellaRichiesta(r)), a.testo)) return false;
  if (r.respinto) a.rimetti();
  else if (!a.tolto) a.togli();
  return true;
}

// `r` { partita, respinto?, altrove?, testo | url, corpo }
function richiesta(id, r) {
  if (!id) return;
  const s = dellaScheda(id);
  r.finita = Date.now();
  s.attese = s.attese.filter((a) => !decide(a, r));
  s.richieste.push(r);
  if (s.richieste.length > RICORDATE) s.richieste.shift();
}

// `a` { da (l'ora del gesto), testo, mandato, tolto, togli, rimetti }. `tolto`: il gesto è bastato a toglierlo, e un no del
// sito lo rimette; altrimenti è ancora tenuto, e lo toglie la richiesta riuscita.
function attende(id, a) {
  if (!id) return;
  const s = dellaScheda(id);
  if (!s.richieste.some((r) => decide(a, r))) s.attese.push(a);
}

const aspetta = (id) => schede.has(id) && dellaScheda(id).attese.length > 0;

function annulla() { schede.clear(); }

module.exports = { richiesta, attende, aspetta, annulla, ATTESA_MS };
