// La configurazione dei modelli che non arriva (#3305): i motivi di una lettura fallita (elenco chiuso, che esce anche
// nei contatori), come si dicono a una persona, la frase di chat, home e Opzioni, e quando una copia vale. Logica pura.
// Prove: tests/unit/configModelliCopie.test.mjs.

(function (global) {
  'use strict';

  const MOTIVI = Object.freeze(['tempo', 'nome', 'certificato', 'rifiutata', 'rete',
    'http_401', 'http_403', 'http_429', 'http_5xx', 'http_altro', 'formato', 'manutenzione']);
  // Contato a parte: la lettura è riuscita solo con la rete del sistema, non con quella di Node (l'ipotesi G di #3305).
  const SOLO_SISTEMA = 'sistema';

  const IN_PAROLE = Object.freeze({
    tempo: 'il server non ha risposto in tempo',
    nome: 'il computer non ha trovato l\'indirizzo del server, di solito perché manca la connessione',
    certificato: 'la connessione sicura non si è aperta: succede con alcuni antivirus o reti aziendali che controllano il traffico',
    rifiutata: 'la connessione al server è stata rifiutata',
    rete: 'la rete non ha lasciato passare la richiesta',
    http_401: 'il server ha rifiutato la richiesta',
    http_403: 'il server ha rifiutato la richiesta',
    http_429: 'il server aveva troppe richieste e ha chiesto di aspettare',
    http_5xx: 'il server ha avuto un problema',
    http_altro: 'il server ha dato una risposta inattesa',
    formato: 'la risposta del server non si leggeva',
    manutenzione: 'il server era in manutenzione',
  });

  const FRASE = 'Non riesco a scaricare l\'elenco dei modelli di Filo. Controlla la connessione e riprova.';
  const FRASE_MANUTENZIONE = 'Il server di Filo è in manutenzione: appena torna scarico l\'elenco dei modelli.';
  const PAROLA = 'l\'elenco dei modelli';

  function spiegazione(motivo) {
    const quale = IN_PAROLE[motivo];
    return 'Filo scarica da internet l\'elenco dei modelli con cui risponde.'
      + (quale ? ` All'ultimo tentativo ${quale}.` : '')
      + ' Appena arriva, Filo riparte da solo.';
  }

  // Quello che una superficie mostra: la frase, la parola in corsivo e la sua spiegazione al passaggio.
  function avviso(motivo) {
    return { frase: motivo === 'manutenzione' ? FRASE_MANUTENZIONE : FRASE, parola: PAROLA, spiegazione: spiegazione(motivo) };
  }

  function motivoDaRisposta(status) {
    const s = Number(status) || 0;
    if (s === 401) return 'http_401';
    if (s === 403) return 'http_403';
    if (s === 429) return 'http_429';
    if (s >= 500 && s <= 599) return 'http_5xx';
    return 'http_altro';
  }

  // Il fetch di Node mette il codice vero nella causa (ENOTFOUND, CERT_HAS_EXPIRED…), net.fetch di Electron nel
  // messaggio (net::ERR_NAME_NOT_RESOLVED…): si guardano tutti e due, fino a tre livelli.
  function motivoDaErrore(e) {
    const pezzi = [];
    for (let x = e, i = 0; x && i < 3; x = x.cause, i += 1) {
      pezzi.push(String(x.code || ''), String(x.name || ''), String(x.message || ''));
    }
    const t = pezzi.join(' ');
    if (/ENOTFOUND|EAI_AGAIN|NAME_NOT_RESOLVED|NAME_RESOLUTION_FAILED/i.test(t)) return 'nome';
    if (/CERT|SSL|TLS|SELF_SIGNED|UNABLE_TO_VERIFY|UNABLE_TO_GET_ISSUER/i.test(t)) return 'certificato';
    if (/ECONNREFUSED|CONNECTION_REFUSED/i.test(t)) return 'rifiutata';
    if (/timeout|ETIMEDOUT|TIMED_OUT|AbortError/i.test(t)) return 'tempo';
    return 'rete';
  }

  const pieno = (o) => Boolean(o) && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length > 0;
  // Una copia (su disco o nell'installer) vale solo se porta catene e registro: una vuota lascerebbe Filo muto come prima.
  function copiaValida(doc) {
    return pieno(doc) && pieno(doc.models) && pieno(doc.modelRegistry)
      && Object.values(doc.models).some((v) => typeof v === 'string' && v.trim());
  }

  global.SN_CONFIG_MODELLI = Object.freeze({
    MOTIVI, SOLO_SISTEMA, IN_PAROLE, FRASE, PAROLA, spiegazione, avviso, motivoDaRisposta, motivoDaErrore, copiaValida,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
