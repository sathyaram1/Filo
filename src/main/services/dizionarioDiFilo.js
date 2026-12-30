// Il dizionario con cui il correttore sa quali parole non conosce (#1585), col motore (dizionarioMotore.js) in un thread:
// caricarlo tiene la CPU per un decimo di secondo, e il processo principale non deve fermarsi. Non sceglie i segni.
// Non quello del browser: su Windows dà per giusta ogni parola delle lingue del sistema. Prove: tests/unit/dizionarioDiFilo.test.mjs.

'use strict';

const { Worker } = require('node:worker_threads');
const Motore = require('./dizionarioMotore');

const MOTORE = require.resolve('./dizionarioMotore');
// La pagina che chiede resta ferma finché non ha la risposta: oltre, risponde il browser.
const RISPOSTA_MAX_MS = 5000;
// Un caricamento vero sta sotto il secondo: oltre, il thread è bloccato e il dizionario si carica nel processo.
const CARICA_MAX_MS = 60_000;

const CORPO_THREAD = `
const { parentPort, workerData } = require('node:worker_threads');
require(workerData.motore).carica(workerData.lingue).then((m) => {
  parentPort.on('message', ({ id, tipo, dato, lingue }) => {
    let res = null;
    try { res = tipo === 'proposte' ? m.proposte(dato, lingue) : m.sbagliate(dato, lingue); } catch (_) {}
    parentPort.postMessage({ id, res });
  });
  parentPort.postMessage({ pronto: { lingue: m.lingue, errori: m.errori } });
});
`;

/** Le lingue di serie, come il correttore del browser: valgono quando la lingua del testo non si sa. */
function scegli(locale) {
  if (!globalThis.SN_SPELL_LANG) require('../../shared/spellLanguages.js');
  return globalThis.SN_SPELL_LANG.select(Motore.LINGUE, locale, Motore.LINGUE);
}

const base = (l) => String(l || '').toLowerCase().split('-')[0];
// Si carica anche l'inglese, anche su un sistema italiano: un testo scritto in inglese si controlla in inglese (#2756).
function daCaricare(locale) {
  const inglese = scegli(/^en(?:[-_]|$)/i.test(String(locale || '')) ? locale : 'en-US').find((l) => base(l) === 'en');
  const serie = scegli(locale);
  return inglese && !serie.includes(inglese) ? [...serie, inglese] : serie;
}

const stato = { fase: 'spento', lingue: [], predefinite: [], errori: [], dove: '' };
// I codici da consultare per la lingua di un testo ('it', 'en'); senza, o una che non c'è, quelli di serie.
function codiciPer(lingua) {
  const scelti = typeof lingua === 'string' && lingua ? stato.lingue.filter((l) => base(l) === lingua.toLowerCase()) : [];
  return scelti.length ? scelti : stato.predefinite;
}
// (tipo, dato, lingue) → Promise della risposta, finché il dizionario è pronto.
let chiedi = null;
let promessa = null;
let programmato = null;
let atteso = null;

// Il dizionario si è perso (il thread è morto): la prossima domanda lo ricarica, e intanto risponde il browser.
function perso(motivo) {
  chiedi = null;
  promessa = null;
  stato.fase = 'spento';
  stato.lingue = [];
  stato.errori.push(motivo);
}

// Risolve quando il thread ha caricato quello che poteva; rifiuta se non parte o muore prima.
function nelThread(lingue) {
  return new Promise((resolve, reject) => {
    const w = new Worker(CORPO_THREAD, { eval: true, workerData: { motore: MOTORE, lingue } });
    const attese = new Map();
    let prossimo = 1;
    let pronto = false;
    let finito = false;
    const limite = setTimeout(() => { w.terminate().catch(() => {}); }, CARICA_MAX_MS);
    const domanda = (tipo, dato, codici) => new Promise((ok) => {
      if (finito) { ok(null); return; }
      const id = prossimo++;
      const timer = setTimeout(() => { attese.delete(id); ok(null); }, RISPOSTA_MAX_MS);
      attese.set(id, { ok, timer });
      try { w.postMessage({ id, tipo, dato, lingue: codici }); } catch (_) { clearTimeout(timer); attese.delete(id); ok(null); }
    });
    const fine = (motivo) => {
      if (finito) return;
      finito = true;
      clearTimeout(limite);
      for (const a of attese.values()) { clearTimeout(a.timer); a.ok(null); }
      attese.clear();
      if (!pronto) reject(new Error(motivo));
      else if (chiedi === domanda) perso(motivo);
    };
    w.on('message', (msg) => {
      if (msg && msg.pronto) {
        clearTimeout(limite);
        pronto = true;
        if (!msg.pronto.lingue.length) w.terminate().catch(() => {});
        resolve({ lingue: msg.pronto.lingue, errori: msg.pronto.errori, chiedi: domanda });
        return;
      }
      const a = msg && attese.get(msg.id);
      if (!a) return;
      attese.delete(msg.id);
      clearTimeout(a.timer);
      a.ok(msg.res ?? null);
    });
    w.on('error', (e) => fine(`thread: ${e?.message || e}`));
    w.on('exit', () => fine('thread chiuso'));
    // Dopo gli ascoltatori: aggiungerli riaggancia il thread al ciclo e Filo non uscirebbe più.
    w.unref();
  });
}

// `dopoMs`: all'avvio si carica quando la finestra c'è già; una domanda arrivata prima lo fa partire subito.
function prepara({ locale = '', dopoMs = 0 } = {}) {
  if (promessa) return promessa;
  if (dopoMs > 0) {
    if (!programmato) {
      atteso = { locale };
      programmato = setTimeout(avviaSeAtteso, dopoMs);
      programmato.unref?.();
    }
    return null;
  }
  atteso = { locale };
  clearTimeout(programmato);
  programmato = null;
  stato.fase = 'in caricamento';
  promessa = (async () => {
    const lingue = daCaricare(locale);
    let r = await nelThread(lingue).catch((e) => ({ lingue: [], errori: [e.message] }));
    stato.errori.push(...r.errori);
    stato.dove = 'thread';
    if (!r.lingue.length) {
      // Senza il thread il motore si carica qui: meglio il processo fermo un decimo di secondo che nessun dizionario.
      const m = await Motore.carica(lingue);
      stato.errori.push(...m.errori);
      r = { lingue: m.lingue, chiedi: async (tipo, dato, codici) => (tipo === 'proposte' ? m.proposte(dato, codici) : m.sbagliate(dato, codici)) };
      stato.dove = 'processo';
    }
    chiedi = r.lingue.length ? r.chiedi : null;
    stato.lingue = r.lingue.slice();
    stato.predefinite = scegli(locale).filter((l) => stato.lingue.includes(l));
    stato.fase = r.lingue.length ? 'pronto' : 'guasto';
    if (stato.errori.length) console.warn('[Filo] dizionario del correttore:', stato.errori.join('; '));
    return stato.fase === 'pronto';
  })();
  return promessa;
}

function avviaSeAtteso() {
  if (!promessa && atteso) prepara({ locale: atteso.locale });
}

function domanda(tipo, dato, lingua) {
  if (!chiedi) { avviaSeAtteso(); return Promise.resolve(null); }
  const codici = codiciPer(lingua);
  return chiedi(tipo, dato, tipo === 'sbagliate' && codici === stato.predefinite ? stato.lingue.slice() : codici);
}

/**
 * Per ogni parola, se nessuna lingua caricata la conosce: «feature» in una frase italiana è una parola inglese, non un
 * errore (#2756). Con `lingua` ('it', 'en') solo quella, per riconoscere la lingua di un testo. `null` finché non è pronto.
 */
function sbagliate(parole, lingua) {
  if (!Array.isArray(parole) || parole.length > Motore.RICHIESTA_MAX) return Promise.resolve(null);
  return domanda('sbagliate', parole, lingua);
}

/** Le correzioni, alternate fra le lingue come fa Chromium; `null` finché il dizionario non è pronto. */
function proposte(parola, lingua) {
  return domanda('proposte', parola, lingua);
}

function descrivi() {
  return {
    fase: stato.fase, lingue: stato.lingue.slice(), predefinite: stato.predefinite.slice(), errori: stato.errori.slice(), dove: stato.dove,
  };
}

module.exports = { prepara, sbagliate, proposte, stato: descrivi, scegli, daCaricare, LINGUE: Motore.LINGUE };
