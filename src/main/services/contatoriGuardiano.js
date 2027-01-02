// Le misure del guardiano (#4508): i suoi giudizi, le attese, le azioni che il codice non riconosce e cosa succede dopo un
// blocco. Passa nomi da elenchi chiusi al servizio dei contatori, che tiene interruttore e incognito; mai la richiesta, ciò
// che è stato fermato o il perché. Forma: src/shared/contatoriGuardiano.js.

function crea(dip = {}) {
  const contatori = dip.contatori;
  const G = dip.G || globalThis.SN_CONTATORI_GUARDIANO;
  const scrivi = (campo, tipo, info, voce) => { contatori.guardiano((ora) => G.registra(ora, campo, tipo, info, voce)); };
  const tipoDi = (action) => String((action && action.type) || '').toUpperCase();

  // `info`: { livello, costo }. `e`: l'esito del guardiano, con la sua attesa in `ms`.
  function giudizio(tipo, info, e) {
    scrivi('giudizi', tipo, info, e.esito);
    const fascia = Number.isFinite(e.ms) ? globalThis.SN_CONTATORI.fasciaDi(e.ms) : '';
    if (fascia) scrivi('attesa', tipo, info, fascia);
  }
  const ignota = (tipo, info) => scrivi('ignote', tipo, info, 'portata');
  const script = (tipo, info, esito) => scrivi('script', tipo, info, esito);

  // I blocchi ancora senza seguito della richiesta in corso, per il posto da cui parte: il turno della chat (l'elenco delle
  // sue azioni), che è una richiesta sola anche se l'utente aggiunge qualcosa a metà, o la pagina dell'Aiuto.
  const aperti = new WeakMap();
  const delTurno = (posto) => Array.isArray(posto);
  function apertiDi(posto, detta) {
    const domanda = delTurno(posto) ? '' : String(detta || '');
    const v = posto && typeof posto === 'object' ? aperti.get(posto) : null;
    if (v && v.domanda === domanda) return v.blocchi;
    const blocchi = [];
    if (posto && typeof posto === 'object') aperti.set(posto, { domanda, blocchi });
    return blocchi;
  }

  // Un'azione bloccata due volte nella stessa richiesta è un blocco solo: contarne due farebbe sembrare smentito a metà un
  // guardiano smentito sempre. È la stessa se è scritta uguale, o se torna a chiedere, riscritta, in un altro giro (`giro`).
  function bloccata(action, info, e, { posto = null, domanda = '', giro = null, chiede = false } = {}) {
    const tipo = tipoDi(action);
    const firma = globalThis.SN_ACTION_LEVELS.firmaModifica(action);
    const blocchi = apertiDi(posto, domanda);
    let b = blocchi.find((x) => x.firma === firma)
      || (chiede ? blocchi.findLast((x) => x.tipo === tipo && (giro === null || x.giro !== giro)) : null);
    if (!b) {
      giudizio(tipo, info, e);
      b = { tipo, firma, info, giro, lettura: globalThis.SN_ACTION_LEVELS.diSolaLettura(action) };
      blocchi.push(b);
    }
    b.superato = false;
    if (chiede) blocchi.splice(blocchi.indexOf(b), 1);
    return b.info;
  }
  // Un'azione partita dopo un blocco: se l'azione fermata non torna, Filo ha trovato un'altra strada. Non lo sono i gesti
  // dentro Filo (costo 1: un timer, il tema), né leggere qualcosa quando a essere fermato non era una lettura.
  function partita(action, costo, { posto = null, domanda = '' } = {}) {
    if (!posto || typeof posto !== 'object' || !aperti.has(posto)) return;
    const tipo = tipoDi(action);
    const lettura = globalThis.SN_ACTION_LEVELS.diSolaLettura(action);
    for (const b of apertiDi(posto, domanda)) {
      if (b.tipo === tipo || (costo !== 1 && (!lettura || b.lettura))) b.superato = true;
    }
    // L'Aiuto fa un'azione per messaggio, e non ha una fine da aspettare.
    if (!delTurno(posto)) finita(posto);
  }
  function finita(posto) {
    const v = aperti.get(posto);
    if (!v) return;
    for (const b of v.blocchi) if (b.superato) scrivi('dopo_blocco', b.tipo, b.info, 'altra_strada');
    v.blocchi = v.blocchi.filter((b) => !b.superato);
  }
  const dopoIlBlocco = (tipo, info, voce) => scrivi('dopo_blocco', tipo, info, voce);

  return { giudizio, ignota, script, bloccata, partita, finita, dopoIlBlocco };
}

// Per gli agganci: una misura che non c'è o che si rompe non ferma mai chi la chiama.
function misura(nome, ...args) {
  try {
    const m = globalThis.SN_CONTATORI_GUARDIANO_MAIN;
    return m && typeof m[nome] === 'function' ? m[nome](...args) : undefined;
  } catch (_) { return undefined; }
}

module.exports = { crea, misura };
