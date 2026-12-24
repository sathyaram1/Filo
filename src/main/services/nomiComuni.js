// Le parole che il pavimento può leggere come nomi comuni accanto a «codice» («Codice Abbonamento», «Event code:»,
// #1834): le conosce il dizionario del correttore e non sono un servizio che manda codici d'accesso.
// Prove: tests/unit/pavimentoEtichetteMaiuscole.test.mjs.

'use strict';

const Dizionario = require('./dizionarioDiFilo');
const { BRANDS } = require('./safebrowse/brands');

// I servizi col nome di una parola comune, oltre ai marchi di brands.js: uno che manca lascia uscire il suo codice.
const SERVIZI = new Set([
  ...BRANDS.map((b) => b.token),
  // Messaggi e social
  'signal', 'line', 'messenger', 'skype', 'slack', 'zoom', 'teams', 'meta', 'threads', 'medium', 'kick', 'rumble', 'clubhouse', 'snap',
  'twitch', 'tinder', 'bumble', 'hinge', 'libero', 'alice', 'tiscali', 'virgilio', 'session', 'wire', 'element', 'matrix', 'mastodon', 'truth', 'match',
  'happn', 'raya', 'once', 'badoo',
  // Banche, pagamenti, investimenti
  'agricole', 'citi', 'republic', 'tide', 'trust', 'ledger', 'current', 'scalable', 'illimity', 'isybank', 'postale', 'postepay', 'popolare', 'sella', 'prima', 'hype', 'buddy', 'young', 'conio', 'visa', 'square', 'cash', 'affirm', 'chime', 'varo', 'starling', 'capital', 'ally',
  'express', 'karma', 'fidelity', 'vanguard', 'discover', 'stash', 'acorns', 'plaid', 'toast', 'clover', 'curve', 'oval', 'vivid', 'gemini',
  'blockchain', 'exodus', 'phantom', 'bolt',
  // Telefonia, tv, energia
  'vodafone', 'wind', 'sky', 'orange', 'three', 'sprint', 'mint', 'cricket', 'boost', 'visible', 'edison', 'octopus', 'max', 'paramount',
  'peacock', 'tidal', 'pandora', 'audible', 'kindle', 'disney', 'prime', 'tre', 'very', 'iliad', 'fastweb', 'now', 'plenitude', 'verti', 'iren', 'hera',
  // Viaggi, casa, acquisti
  'uber', 'lime', 'grab', 'hopper', 'kayak', 'italo', 'booking', 'subito', 'generali', 'wish', 'shop', 'coop', 'penny', 'decathlon', 'nike',
  'zara', 'mango', 'indeed', 'monster', 'nest', 'ring', 'blink', 'echo', 'eat', 'target', 'idealista', 'immobiliare', 'enjoy', 'bird', 'dott', 'free',
  // Giochi e scommesse
  'sisal', 'snai', 'bet', 'better', 'planet', 'origin', 'epic', 'riot', 'blizzard', 'battle', 'nintendo', 'playstation', 'xbox', 'clash', 'rockstar',
  // Account e lavoro
  'duo', 'authenticator', 'keeper', 'samsung', 'sony', 'adobe', 'notion', 'obsidian', 'azure', 'oracle', 'loom', 'miro', 'intercom',
  'superhuman', 'box', 'mega', 'linear', 'cursor', 'render', 'plus', 'canvas', 'clever', 'brave', 'opera', 'chrome', 'firefox', 'safari', 'perplexity', 'copilot', 'mistral',
]);

// Oltre, la chiamata al modello non aspetta il dizionario: le etichette incerte restano coperte.
const ATTESA_MAX_MS = 5000;
const RICORDATE_MAX = 20000;
const ricordate = new Map();

function entro(promessa, ms) {
  let timer;
  return Promise.race([promessa, new Promise((ok) => { timer = setTimeout(() => ok(null), ms); })]).finally(() => clearTimeout(timer));
}

async function chiedi(parole) {
  // La prima domanda fa partire il caricamento con la lingua del sistema, se l'avvio non è ancora arrivato lì.
  const subito = await Dizionario.sbagliate(parole);
  if (subito) return subito;
  await Dizionario.prepara();
  return Dizionario.sbagliate(parole);
}

/** Fra queste parole minuscole, i nomi comuni; quelle che il dizionario non ha potuto dire mancano. */
async function comuni(parole) {
  const nuove = parole.filter((p) => !ricordate.has(p));
  if (nuove.length) {
    let risposta = null;
    try { risposta = await entro(chiedi(nuove), ATTESA_MAX_MS); } catch (_) {}
    if (Array.isArray(risposta) && risposta.length === nuove.length) {
      if (ricordate.size + nuove.length > RICORDATE_MAX) ricordate.clear();
      nuove.forEach((p, i) => ricordate.set(p, !risposta[i] && !SERVIZI.has(p)));
    }
  }
  return parole.filter((p) => ricordate.get(p) === true);
}

module.exports = { comuni, SERVIZI };
