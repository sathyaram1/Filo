// La bozza nel campo della home (#3271): a ogni pausa il modello di decisione la legge, e se all'invio il testo è identico
// la risposta è già pronta. Qui niente si esegue, si scrive in chat o si archivia: lo fa il turno, dopo l'invio.
// Prove: tests/unit/bozzaChat.test.mjs, tests/chat-non-aspetta.spec.mjs.

'use strict';

const Corsia = require('./corsiaVeloce');
const RicordiFilo = require('./ricordiFilo');

// Oltre, le impostazioni con cui è stata letta possono essere altre.
const VALE_MS = 10 * 60 * 1000;

// Una bozza è un testo a metà: «la password è» non ha ancora il valore che `segretiInUscita` cerca, e «fam» è già parte
// di quello che viene dopo. Basta il nome di un segreto, un numero lungo o una parola mista per aspettare l'invio. I nomi
// stanno nel pavimento, con quelli che oscurano i dati riservati: qui niente elenchi.
const NUMERO_LUNGO = /\d(?:[\s.\-]?\d){5,}/;
const PAROLA_MISTA = /(?=[^\s/.]*\p{L})(?=[^\s/.]*\d)[^\s/.]{8,}/u;
function sembraSegreto(testo) {
  const t = String(testo || '');
  if (NUMERO_LUNGO.test(t) || PAROLA_MISTA.test(t) || globalThis.SN_PAVIMENTO.nominaUnSegreto(t)) return true;
  // Un codice d'invito si riscatta dalla casella e al modello non arriva mai.
  const W = globalThis.SN_WALLET;
  if (W && W.codesFromInput && W.codesFromInput(t).length) return true;
  const trovati = globalThis.SN_GUARDIANO_STATICO.segretiInUscita(t);
  return trovati.length > 0 || trovati.saturo === true;
}

// «Chiedi sempre» non anticipa niente; in incognito vale il suo livello.
function livelloConsente(settings, incognito) {
  const r = globalThis.SN_LIVELLI_PRIVACY.regola(settings);
  return (incognito ? r.incognito : r.livello) !== 'sempre';
}
// L'interruttore e il livello di privacy insieme: chi manda la bozza e chi ne conta il costo leggono da qui.
function siPrepara(settings, incognito = false) {
  const s = settings || {};
  return !(s.corsiaVeloce && s.corsiaVeloce.bozza === false) && livelloConsente(s, incognito);
}

function crea({ corsia, vettoreDi, impostazioni, incognito, ora = Date.now } = {}) {
  const bozze = new WeakMap();
  const giri = new WeakMap();

  function scarta(scheda) {
    if (!scheda) return;
    giri.set(scheda, (giri.get(scheda) || 0) + 1);
    const b = bozze.get(scheda);
    bozze.delete(scheda);
    if (b) b.ctrl.abort();
  }

  async function ammessa(testo) {
    const req = globalThis.SN_DOMANDE_TURNO.richiesta(testo);
    // Oltre la misura della corsia resta la sola domanda sui ricordi, che all'invio non fa aspettare nessuno.
    if (!req || !req.voci.length || sembraSegreto(testo)) return false;
    const s = await impostazioni();
    if (s.corsiaVeloce && s.corsiaVeloce.bozza === false) return false;
    return livelloConsente(s, incognito()) && corsia.accesa(s);
  }

  // Torna true se la lettura è partita. Una bozza nuova butta quella di prima, anche se è ancora in volo.
  async function prepara(scheda, testo) {
    if (!scheda) return false;
    const t = String(testo == null ? '' : testo).trim();
    const prima = bozze.get(scheda);
    if (t && prima && prima.testo === t) return true;
    scarta(scheda);
    if (!t) return false;
    const giro = giri.get(scheda);
    if (!(await ammessa(t)) || giri.get(scheda) !== giro) return false;
    const ctrl = new AbortController();
    const b = { testo: t, ctrl, alle: ora(), esito: null, vettore: null, letta: corsia.prepara(t, { signal: ctrl.signal }) };
    bozze.set(scheda, b);
    // Il vettore manda il testo a un secondo modello: parte solo se il primo dice che un ricordo serve.
    b.letta.esito.then((e) => {
      b.esito = e;
      if (e && e.ricordi && bozze.get(scheda) === b) b.vettore = vettoreDi(t);
    });
    return true;
  }

  // L'invio: la lettura della bozza se il testo è identico, se no null e la si butta.
  function prendi(scheda, testo, { signal } = {}) {
    const b = scheda ? bozze.get(scheda) : null;
    const vale = b && testo != null && b.testo === String(testo).trim() && ora() - b.alle < VALE_MS;
    if (!vale) { scarta(scheda); return null; }
    bozze.delete(scheda);
    giri.set(scheda, (giri.get(scheda) || 0) + 1);
    if (signal) {
      if (signal.aborted) b.ctrl.abort();
      else signal.addEventListener('abort', () => b.ctrl.abort(), { once: true });
    }
    b.letta.scrivi();
    return {
      // Una lettura fallita sulla bozza si rifà: l'invio non deve valere meno di senza bozza.
      esito: b.esito ? Promise.resolve(b.esito)
        : b.letta.esito.then((e) => e || (signal && signal.aborted ? null : corsia.avvia(testo, { signal }))),
      vettore: () => b.vettore || vettoreDi(testo),
    };
  }

  return { prepara, prendi, scarta };
}

let istanza = null;
function app() {
  if (!istanza) {
    istanza = crea({
      corsia: Corsia, vettoreDi: RicordiFilo.vettoreDi,
      impostazioni: () => require('./impostazioniEffettive').getEffectiveSettings(),
      incognito: () => !!require('../shim/storage').inIncognito(),
    });
  }
  return istanza;
}

// La corsia di un turno e il vettore del suo messaggio (#3271): dalla bozza se il testo è lo stesso, se no partono adesso
// insieme. Se la risposta è già qui e dice no, il vettore non parte; se dice no dopo, si butta e nessuno lo aspetta.
function delTurno(scheda, testo, { signal } = {}) {
  const b = app().prendi(scheda, testo, { signal });
  const corsia = b ? b.esito : Corsia.avvia(testo, { signal });
  const vettore = Corsia.giaPronta(corsia).then((e) => {
    if (e !== Corsia.NON_ANCORA && !(e && e.ricordi)) return null;
    return b ? b.vettore() : RicordiFilo.vettoreDi(testo);
  }).catch(() => null);
  return { corsia, vettore };
}

module.exports = {
  crea, sembraSegreto, livelloConsente, delTurno,
  prepara: (scheda, testo) => app().prepara(scheda, testo),
  scarta: (scheda) => app().scarta(scheda),
};
