// La guardia anti-fingerprint nei worker di una scheda (#800.1): nessun preload ci entra, quindi il main li prende dal
// protocollo di DevTools, fermi alla partenza, e ci fa girare la guardia col seme della pagina prima del loro script.
// Il rumore sta in preload/fingerprint-guard.js; prove in tests/fingerprint-worker.spec.mjs.
'use strict';

const { buildWorkerSource } = require('../../preload/fingerprint-guard.js');
const { firmato } = require('../../preload/sembraNativa.js');

const TIPI = ['worker', 'shared_worker'];
const AUTO = { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: TIPI.map((type) => ({ type })) };
const seguiti = new WeakSet();

// Il seme è quello della pagina in cima alla scheda: un worker nasce da lei o da un suo riquadro dello stesso processo,
// cioè del suo sito. Un worker che si presenta con un indirizzo esente (un accesso) resta com'è.
function configDelWorker(wc, url) {
  const F = require('./fingerprint');
  let ambito = '';
  try { ambito = require('../mittente').ambitoIncognitoDi({ wc }) || ''; } catch (_) {}
  const cima = wc.getURL();
  const cfg = F.configForHref(cima, ambito);
  if (!cfg.level) return cfg;
  const u = String(url || '').replace(/^blob:/i, '');
  if (/^https?:/i.test(u) && !F.configForHref(u, ambito).level) return { level: 0, seed: 0 };
  return cfg;
}

// Il worker riparte sempre, anche se la guardia non è entrata: uno fermo per sempre romperebbe la pagina.
async function prepara(wc, dbg, p) {
  const s = p && p.sessionId, info = (p && p.targetInfo) || {};
  if (!s) return;
  try {
    if (TIPI.includes(info.type)) {
      await dbg.sendCommand('Target.setAutoAttach', AUTO, s).catch(() => {});
      const cfg = configDelWorker(wc, info.url);
      const src = cfg.level > 0 ? buildWorkerSource(cfg.seed, cfg.level) : '';
      (globalThis.__fwLog ||= []).push(['cfg', cfg.level, info.url, s]);
      if (src) await dbg.sendCommand('Runtime.evaluate', { expression: firmato(src), silent: true }, s).then((r) => (globalThis.__fwLog ||= []).push(['eval', JSON.stringify(r).slice(0, 300)]), (e) => (globalThis.__fwLog ||= []).push(['eval err', String(e)]));
    }
  } catch (_) {
    // si riparte comunque
  } finally {
    dbg.sendCommand('Runtime.runIfWaitingForDebugger', {}, s).catch(() => {});
  }
}

// Una volta per scheda, prima che carichi: un worker creato dal primo script deve già trovarla in ascolto.
function segui(wc) {
  if (!wc || seguiti.has(wc)) return;
  const dbg = wc.debugger;
  try {
    if (wc.isDestroyed() || !dbg || dbg.isAttached()) return;
    dbg.attach('1.3');
  } catch (_) { return; }
  seguiti.add(wc);
  dbg.on('message', (_e, metodo, params) => {
    (globalThis.__fwLog ||= []).push(['msg', metodo, params && params.targetInfo && params.targetInfo.type]);
    if (metodo === 'Target.attachedToTarget') prepara(wc, dbg, params);
  });
  dbg.on('detach', () => { seguiti.delete(wc); });
  dbg.sendCommand('Target.setAutoAttach', AUTO).then((r) => (globalThis.__fwLog ||= []).push(['auto ok', r]), (e) => (globalThis.__fwLog ||= []).push(['auto err', String(e)]));
}

module.exports = { segui, configDelWorker };
