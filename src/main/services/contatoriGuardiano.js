// Le misure del guardiano (#4508): i suoi giudizi, le attese, le azioni che il codice non riconosce e cosa succede dopo un
// blocco. Passa nomi da elenchi chiusi al servizio dei contatori, che tiene interruttore e incognito; mai la richiesta, ciò
// che è stato fermato o il perché. Forma: src/shared/contatoriGuardiano.js.

function crea(dip = {}) {
  const contatori = dip.contatori;
  const G = dip.G || globalThis.SN_CONTATORI_GUARDIANO;
  const scrivi = (campo, tipo, info, voce) => { contatori.guardiano((ora) => G.registra(ora, campo, tipo, info, voce)); };

  // `info`: { livello, costo }. `e`: l'esito del guardiano, con la sua attesa in `ms`.
  function giudizio(tipo, info, e) {
    scrivi('giudizi', tipo, info, e.esito);
    const fascia = Number.isFinite(e.ms) ? globalThis.SN_CONTATORI.fasciaDi(e.ms) : '';
    if (fascia) scrivi('attesa', tipo, info, fascia);
  }
  const ignota = (tipo, info) => scrivi('ignote', tipo, info, 'portata');
  const script = (tipo, info, esito) => scrivi('script', tipo, info, esito);

  // I blocchi ancora senza seguito della richiesta in corso, per il posto da cui parte (azioniGuardate.js): tipo → { livello, costo }.
  const aperti = new WeakMap();
  function apertiDi(posto, domanda) {
    const nuovo = { domanda: String(domanda || ''), tipi: new Map() };
    if (!posto || typeof posto !== 'object') return nuovo;
    const v = aperti.get(posto);
    if (v && v.domanda === nuovo.domanda) return v;
    aperti.set(posto, nuovo);
    return nuovo;
  }

  // Un'azione bloccata due volte nella stessa richiesta è un blocco solo: la seconda volta porta la domanda all'utente, e
  // contarla farebbe sembrare smentito a metà un guardiano smentito sempre.
  function bloccata(tipo, info, e, { posto = null, domanda = '', chiede = false } = {}) {
    const a = apertiDi(posto, domanda);
    const prima = a.tipi.get(tipo);
    if (!prima) giudizio(tipo, info, e);
    if (chiede) a.tipi.delete(tipo); else if (!prima) a.tipi.set(tipo, info);
    return prima || info;
  }
  // Un'azione partita dopo un blocco nella stessa richiesta: Filo ha trovato un'altra strada. Non lo sono i gesti dentro Filo
  // (costo 1: un timer, il tema), che con ciò che è stato fermato non c'entrano.
  function partita(tipo, costo, { posto = null, domanda = '' } = {}) {
    if (!posto || typeof posto !== 'object' || !aperti.has(posto)) return;
    const a = apertiDi(posto, domanda);
    if (costo === 1 && !a.tipi.has(tipo)) return;
    for (const [t, info] of a.tipi) scrivi('dopo_blocco', t, info, 'altra_strada');
    a.tipi.clear();
  }
  const dopoIlBlocco = (tipo, info, voce) => scrivi('dopo_blocco', tipo, info, voce);

  return { giudizio, ignota, script, bloccata, partita, dopoIlBlocco };
}

// Per gli agganci: una misura che non c'è o che si rompe non ferma mai chi la chiama.
function misura(nome, ...args) {
  try {
    const m = globalThis.SN_CONTATORI_GUARDIANO_MAIN;
    return m && typeof m[nome] === 'function' ? m[nome](...args) : undefined;
  } catch (_) { return undefined; }
}

module.exports = { crea, misura };
