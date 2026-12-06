// Punto di nascita delle sessioni: ogni sessione che Filo crea (default, Privacy, incognito, proxy, servizio) passa di
// qui e riceve ogni protezione registrata con allaNascita, senza che chi la crea lo ricordi (#753).
// Non crea sessioni. Regole: tests/unit/sessioniNascita.test.mjs.

'use strict';

function creaNascita({ app, sessioneDefault } = {}) {
  const protezioni = [];   // { nome, fn }
  const nate = new Set();  // Electron non libera le sessioni: tenerle vive non costa.
  const tipi = new WeakMap();
  const ambiti = new WeakMap();
  const inCorso = [];   // { tipo, ambito }
  let installata = false;

  function applica(p, ses) {
    try { p.fn(ses); } catch (e) {
      try { console.error(`[Filo sessioni] protezione "${p.nome}" fallita`, e); } catch (_) {}
    }
  }

  function nasce(ses) {
    if (!ses || nate.has(ses)) return;
    // Il marchio va messo prima delle protezioni: sono loro a leggerlo.
    const marchio = inCorso[inCorso.length - 1];
    if (marchio) {
      tipi.set(ses, marchio.tipo);
      if (marchio.ambito) ambiti.set(ses, marchio.ambito);
    }
    nate.add(ses);
    for (const p of protezioni) applica(p, ses);
  }

  // Le sessioni già nate la ricevono subito: l'ordine dei require non conta.
  function allaNascita(nome, fn) {
    if (typeof fn !== 'function') throw new TypeError('allaNascita: serve una funzione');
    installa();
    const p = { nome: String(nome || 'anonima'), fn };
    protezioni.push(p);
    for (const ses of nate) applica(p, ses);
  }

  function installa() {
    if (installata || !app || typeof app.on !== 'function') return;
    installata = true;
    // Electron lo emette in modo sincrono dentro fromPartition, anche per le partizioni implicite.
    app.on('session-created', nasce);
    const prendiDefault = () => {
      try { const d = sessioneDefault && sessioneDefault(); if (d) nasce(d); } catch (_) {}
    };
    if (typeof app.isReady === 'function' && app.isReady()) prendiDefault();
    else if (typeof app.whenReady === 'function') app.whenReady().then(prendiDefault).catch(() => {});
  }

  // Una sessione già nata tiene il suo marchio: richiederla dentro `come` non la cambia.
  function come(tipo, crea, ambito = '') {
    installa();
    inCorso.push({ tipo, ambito: String(ambito || '') });
    try { return crea(); } finally { inCorso.pop(); }
  }

  return {
    installa,
    allaNascita,
    // Servizio: apre pagine al posto dell'utente (la detonazione di Safe Browse); la sentinella tiene l'elenco.
    diServizio: (crea) => come('servizio', crea),
    // Incognito: segue le impostazioni del profilo incognito (#754), non quelle del profilo normale. `finestra`: la
    // partizione della finestra incognito a cui la sessione appartiene, anche quando è il jar di un suo sito (#777).
    diIncognito: (crea, finestra) => come('incognito', crea, finestra),
    // Pagine nelle bolle (#2385): codice scritto dal modello, nessuno risponde per lui, quindi no a tutto.
    diPagineBolle: (crea) => come('pagine-bolle', crea),
    nate: () => [...nate],
    protezioni: () => protezioni.map((p) => p.nome),
    eNata: (ses) => nate.has(ses),
    eDiServizio: (ses) => !!ses && tipi.get(ses) === 'servizio',
    eDiIncognito: (ses) => !!ses && tipi.get(ses) === 'incognito',
    // La finestra incognito della sessione, '' per una sessione che non è dell'incognito.
    finestraIncognito: (ses) => (ses && tipi.get(ses) === 'incognito' && ambiti.get(ses)) || '',
    eDiPagineBolle: (ses) => !!ses && tipi.get(ses) === 'pagine-bolle',
  };
}

let predefinita = null;
function nascita() {
  if (predefinita) return predefinita;
  let electron = null;
  try { electron = require('electron'); } catch (_) {}
  predefinita = creaNascita({
    app: electron && electron.app,
    sessioneDefault: () => electron && electron.session && electron.session.defaultSession,
  });
  return predefinita;
}

module.exports = {
  creaNascita,
  installa: () => nascita().installa(),
  allaNascita: (nome, fn) => nascita().allaNascita(nome, fn),
  diServizio: (crea) => nascita().diServizio(crea),
  diIncognito: (crea, finestra) => nascita().diIncognito(crea, finestra),
  diPagineBolle: (crea) => nascita().diPagineBolle(crea),
  nate: () => nascita().nate(),
  protezioni: () => nascita().protezioni(),
  eNata: (ses) => nascita().eNata(ses),
  eDiServizio: (ses) => nascita().eDiServizio(ses),
  eDiIncognito: (ses) => nascita().eDiIncognito(ses),
  finestraIncognito: (ses) => nascita().finestraIncognito(ses),
  eDiPagineBolle: (ses) => nascita().eDiPagineBolle(ses),
};
