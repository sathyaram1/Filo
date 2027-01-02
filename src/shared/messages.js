// Protocollo messaggi tra content script, background e pagine. I tipi stanno in messages/<dominio>.js e qui si compongono:
// uno nuovo va nella sua parte. Alle pagine filo:// le parti arrivano dentro questo file, le mette src/main/protocol.js.
// Un tipo che un content script chiede dentro i siti va anche in DOMANDE_WEB (services/impostazioniPerOrigine.js).

(function (global) {
  'use strict';

  // I require sono scritti per esteso: il pacchetto dei preload include solo quelli che riesce a leggere.
  const PARTI = {
    comuni: () => require('./messages/comuni.js'),
    schede: () => require('./messages/schede.js'),
    siti: () => require('./messages/siti.js'),
    scaricamenti: () => require('./messages/scaricamenti.js'),
    documenti: () => require('./messages/documenti.js'),
    cartelle: () => require('./messages/cartelle.js'),
    chat: () => require('./messages/chat.js'),
    filo: () => require('./messages/filo.js'),
    wallet: () => require('./messages/wallet.js'),
    giochi: () => require('./messages/giochi.js'),
    feedback: () => require('./messages/feedback.js'),
    gestione: () => require('./messages/gestione.js'),
    redteam: () => require('./messages/redteam.js'),
  };

  const MSG = {};
  const caricate = () => global.SN_MSG_PARTI || {};
  for (const nome of Object.keys(PARTI)) {
    if (!caricate()[nome] && typeof require === 'function') PARTI[nome]();
    if (!caricate()[nome]) throw new Error(`Manca la parte «${nome}» dei messaggi: si carica prima di shared/messages.js`);
    for (const [chiave, tipo] of Object.entries(caricate()[nome])) {
      if (Object.hasOwn(MSG, chiave)) throw new Error(`Il messaggio ${chiave} è scritto in due parti: la seconda è messages/${nome}.js`);
      MSG[chiave] = tipo;
    }
  }

  // Port-based streaming
  const PORTS = {
    AI_STREAM: 'ai_stream',
  };

  global.SN_MSG = { MSG, PORTS };
})(typeof globalThis !== 'undefined' ? globalThis : self);
