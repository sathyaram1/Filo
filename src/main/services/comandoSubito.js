// Cosa il turno della chat smette di aspettare quando la corsia veloce ha già risposto (#3269): la preparazione, se il
// messaggio è un comando; i ricordi, se non dice che servono. Una corsia lenta costa al più ATTESA_CORSIA_MS.
// Prove: tests/unit/comandoSubito.test.mjs, tests/chat-comando-subito.spec.mjs.

'use strict';

const { giaPronta, NON_ANCORA } = require('./corsiaVeloce');

const SALTA = Symbol('comando');
const MAI = new Promise(() => {});

// Quanto si aspetta la corsia se un ricordo, o un lavoro lungo, è pronto prima di lei: sul banco il 90% delle risposte
// sta sotto 0,32 s, e la domanda è partita prima della preparazione.
const ATTESA_CORSIA_MS = 400;

function entroIl(p, ms, ripiego) {
  let timer = null;
  return Promise.race([p, new Promise((ok) => { timer = setTimeout(() => ok(ripiego), ms); })])
    .finally(() => clearTimeout(timer));
}

// `corsia`: la promessa dell'esito, che non fallisce mai, o null.
function crea(corsia) {
  let preso = false;
  const arrivo = corsia ? corsia.then((e) => (e && e.chiamata ? SALTA : MAI)) : null;

  // Un passo della preparazione, abbandonato appena si sa che il messaggio è un comando: al suo posto `ripiego`, e i
  // passi dopo non partono più.
  async function passo(fn, ripiego) {
    if (preso) return ripiego;
    const lavoro = Promise.resolve(fn());
    if (!arrivo) return lavoro;
    const primo = await Promise.race([lavoro, arrivo]);
    if (primo !== SALTA) return primo;
    lavoro.catch(() => {});
    preso = true;
    return ripiego;
  }

  // La ricerca parte insieme alla corsia, e non parte se manca chi dice che serve o se ha già detto di no.
  async function cerca(fn) {
    const e = corsia ? await giaPronta(corsia) : null;
    return e === NON_ANCORA || (e && e.ricordi) ? fn() : [];
  }

  // Un ricordo entra solo se la corsia dice che serve (#3271): dopo un no, un silenzio o una ricerca a vuoto il turno
  // non aspetta niente. Senza, il modello della chat può cercare da sé (CERCA_CHAT).
  async function ricordi(trovati, attesaMs) {
    if (!corsia) return [];
    const serve = await entroIl(Promise.race([
      corsia.then((e) => !!(e && e.ricordi)),
      trovati.then((l) => (l.length ? MAI : false)),
    ]), ATTESA_CORSIA_MS, false);
    return serve ? entroIl(trovati, attesaMs, []) : [];
  }

  // Prima di un lavoro di secondi: il messaggio è un comando?
  async function arriva() {
    const e = corsia ? await entroIl(corsia, ATTESA_CORSIA_MS, null) : null;
    return !!(e && e.chiamata);
  }

  // Quante cose chiede il messaggio, null se la corsia non lo dice: a fine giro è quasi sempre già arrivata.
  async function cose() {
    const e = corsia ? await entroIl(corsia, ATTESA_CORSIA_MS, null) : null;
    return (e && e.cose) || null;
  }

  return { passo, preso: () => preso, cerca, ricordi, arriva, cose };
}

module.exports = { crea, entroIl };
