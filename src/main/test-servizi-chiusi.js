// Nelle prove (NODE_ENV=test, FILO_SERVIZI_CHIUSI=1 dal pilota, GitHub Actions):i servizi veri di Filo (schede, funzioni, identità)
// non si raggiungono da nessuna porta, né dalle pagine né dal main: una prova parte uguale ovunque e non paga la produzione
// (#735.1, #2470). Chi li vuole li finge sopra (FILO_FUNCTIONS_BASE e simili). Sentinella: tests/unit/testServiziChiusi.test.mjs.

'use strict';

// Ogni lancio di prova creava un utente anonimo vero e chiamava le funzioni: 13 mila iscrizioni al giorno (#2470).
const HOST_CHIUSI = [
  'firestore.googleapis.com',
  'firebasestorage.googleapis.com',
  'europe-west1-filo-8b9cb.cloudfunctions.net',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
];

/** Vero se `url` punta a un servizio chiuso durante i test. PURA. */
function hostChiuso(url) {
  let host = '';
  try { host = new URL(String(url)).hostname.toLowerCase().replace(/\.$/, ''); } catch (_) { return false; }
  return HOST_CHIUSI.includes(host);
}

// Una prova col modello finto chiude anche il resto della rete del main (#2177): la chiave finta andava a OpenRouter e i
// cambi a frankfurter.dev, e il turno durava diverso fra GitHub e il contenitore. Resta aperta solo questa macchina.
const RETE_CHIUSA = Symbol.for('filo.test.reteChiusa');
const AVVOLTA = Symbol.for('filo.test.fetchAvvolta');

/** Vero se `url` è http(s) verso una macchina che non è questa. PURA. */
function fuoriDaQui(url) {
  let u;
  try { u = new URL(String(url)); } catch (_) { return false; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  const h = u.hostname.toLowerCase().replace(/\.$/, '');
  return !(h === 'localhost' || h.endsWith('.localhost') || h === '[::1]' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h));
}

function urlDi(input) {
  if (typeof input === 'string') return input;
  if (input && typeof input.url === 'string') return input.url;
  return String(input || '');
}

/**
 * Avvolge `target.fetch` (quello di Node nel main): verso un host chiuso fallisce come
 * fallirebbe senza rete, il resto passa invariato. Ritorna true se ha avvolto.
 * `porta`/`nome`: un'altra strada del main verso la rete (il trasporto di safe-fetch), chiusa insieme al fetch di `target`.
 */
function chiudiFetch(target = globalThis, avvisa = () => {}, porta = target, nome = 'fetch') {
  if (!porta || typeof porta[nome] !== 'function' || porta[nome].__filoServiziChiusi) return false;
  const vera = porta[nome];
  const avvisati = new Set();
  const chiusa = function fetch(input, init) {
    const url = urlDi(input);
    const servizio = hostChiuso(url);
    if (servizio || (target[RETE_CHIUSA] === true && fuoriDaQui(url))) {
      const host = new URL(url).hostname;
      if (!avvisati.has(host)) { avvisati.add(host); avvisa(`[test] ${servizio ? 'servizio chiuso' : 'rete chiusa'}: ${host}`); }
      return Promise.reject(new TypeError('fetch failed'));
    }
    return vera.call(this, input, init);
  };
  chiusa.__filoServiziChiusi = true;
  porta[nome] = chiusa;
  if (porta === target) target[AVVOLTA] = true;
  return true;
}

/**
 * Da qui in poi il fetch del main non esce da questa macchina, nemmeno sotto i finti che una prova mette dopo: la
 * chiusura sta sotto di loro. Falso se il fetch non è avvolto (Filo non aperto per una prova): chi chiede lo dice.
 */
function chiudiTuttaLaRete(target = globalThis) {
  if (!target || target[AVVOLTA] !== true) return false;
  target[RETE_CHIUSA] = true;
  return true;
}

/**
 * Vero in modalità test, quando chi apre Filo per una prova lo chiede a parte (il pilota degli agenti non è in modalità
 * test), dentro GitHub Actions e nelle sessioni cloud delle routine: lì Filo è sempre una prova, anche il pacchetto vero che
 * verifica-linux apre (#2067) e un `npm start` a mano (#4444).
 */
function serviziChiusiRichiesti(env = process.env) {
  return require('./test-window-mode').inModalitaTest(env)
    || (!!env && (env.FILO_SERVIZI_CHIUSI === '1' || env.GITHUB_ACTIONS === 'true' || env.CLAUDE_CODE_REMOTE === 'true'));
}

/**
 * Nelle prove chiude i servizi su ogni porta: il fetch del main e ogni sessione
 * delle pagine, anche quelle nate dopo (incognito, privacy). No-op altrimenti.
 */
function chiudiServiziNeiTest({
  inTest = serviziChiusiRichiesti(),
  app,
  cookies,
  avvisa = (riga) => { try { process.stderr.write(riga + '\n'); } catch (_) {} },
} = {}) {
  if (!inTest) return false;
  app = app || require('electron').app;
  cookies = cookies || require('./services/cookies');
  chiudiFetch(globalThis, avvisa);
  chiudiFetch(globalThis, avvisa, require('./services/safe-fetch')._dip, 'trasporto');
  cookies.chiudiHost(hostChiuso);
  app.on('session-created', (ses) => { cookies.ensureRequestHook(ses); });
  app.whenReady().then(() => {
    try { cookies.ensureRequestHook(require('electron').session.defaultSession); } catch (_) {}
  }).catch(() => {});
  return true;
}

module.exports = { HOST_CHIUSI, hostChiuso, fuoriDaQui, chiudiFetch, chiudiTuttaLaRete, serviziChiusiRichiesti, chiudiServiziNeiTest };
