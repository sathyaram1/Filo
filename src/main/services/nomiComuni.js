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
  'signal', 'line', 'messenger', 'skype', 'slack', 'zoom', 'teams', 'meta', 'threads', 'medium', 'kick', 'rumble', 'clubhouse', 'skylight',
  'tinder', 'bumble', 'hinge', 'match', 'once', 'happen', 'snap', 'twitch', 'viber', 'kakao', 'element', 'wire', 'session',
  // Banche, pagamenti, investimenti
  'sella', 'prima', 'hype', 'buddy', 'young', 'conio', 'visa', 'square', 'cash', 'affirm', 'zip', 'chime', 'varo', 'current', 'starling', 'monzo',
  'capital', 'ally', 'fidelity', 'vanguard', 'discover', 'citizens', 'stash', 'acorns', 'public', 'plaid', 'brex', 'mercury', 'ramp', 'toast',
  'clover', 'curve', 'oval', 'vivid', 'gemini', 'blockchain', 'exodus', 'phantom', 'crypto', 'uphold', 'bolt', 'swift',
  // Telefonia, tv, energia
  'vodafone', 'wind', 'sky', 'orange', 'three', 'sprint', 'mint', 'cricket', 'boost', 'visible', 'very', 'eolo', 'edison', 'octopus',
  'hulu', 'max', 'paramount', 'peacock', 'tidal', 'pandora', 'audible', 'kindle', 'disney', 'roku', 'plex',
  // Viaggi, casa, acquisti
  'uber', 'lime', 'bird', 'grab', 'free', 'via', 'hopper', 'kayak', 'italo', 'booking', 'subito', 'generali', 'wish', 'target', 'shop', 'instacart',
  'coop', 'penny', 'decathlon', 'nike', 'zara', 'mango', 'indeed', 'monster', 'handy', 'nest', 'ring', 'blink', 'echo', 'alexa', 'siri',
  // Giochi
  'epic', 'riot', 'blizzard', 'battle', 'nintendo', 'playstation', 'xbox', 'origin', 'clash', 'supercell', 'rockstar',
  // Account e lavoro
  'duo', 'authenticator', 'keeper', 'dashlane', 'bitwarden', 'okta', 'samsung', 'sony', 'nintendo', 'adobe', 'box', 'notion', 'obsidian', 'azure',
  'oracle', 'linear', 'loom', 'miro', 'intercom', 'drift', 'front', 'spark', 'superhuman', 'arc', 'brave', 'opera', 'chrome', 'firefox', 'safari',
  'perplexity', 'copilot', 'claude', 'mistral', 'gusto', 'rippling', 'workday', 'bill', 'canvas', 'blackboard', 'epson', 'garmin',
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
