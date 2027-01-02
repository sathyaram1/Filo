// I livelli di autonomia: una tabella sola, costo dell'azione × livello, e l'unica funzione che la applica (#4501).
// Dove la tabella non basta decide il guardiano (src/main/services/azioniGuardate.js), mai la superficie che chiede.
// Prove: tests/unit/autonomia.test.mjs; racconto in patterns/azioni-di-filo-livello-di-sicurezza-statico-nel-registro.md.

(function (global) {
  'use strict';

  // `chiedeDa`: da quale costo in su Filo chiede. È tutto ciò che distingue un livello dall'altro.
  const LIVELLI = Object.freeze([
    Object.freeze({
      id: 'conservativo', nome: 'Prudente', chiedeDa: 2,
      frase: 'Fa da solo ciò che si annulla con un gesto. Chiede per tutto il resto.',
      esempi: 'Mette un timer e cambia il tema da solo. Chiede prima di cestinare un file, di installare un programma, di scrivere in un modulo.',
    }),
    Object.freeze({
      id: 'default', nome: 'Normale', chiedeDa: 3,
      frase: 'Chiede prima di mandare, pubblicare o fare ciò che non si riprende.',
      esempi: 'Cestina il file che gli hai chiesto e installa un programma conosciuto da solo. Chiede prima di mandare un messaggio o inviare un modulo.',
    }),
    Object.freeze({
      id: 'automatico', nome: 'Automatico', chiedeDa: 4,
      frase: 'Manda e pubblica da solo quello che gli chiedi.',
      esempi: 'Risponde ad Anna, prenota e invia un modulo da solo, se gliel\'hai chiesto. Prima di pagare chiede lo stesso.',
    }),
  ]);
  const LIVELLO_PREDEFINITO = 'default';
  // Il livello mai acceso di prima, in un backup o scritto a mano: il più largo che resta.
  const CONVERTITI = Object.freeze({ yolo: 'automatico' });

  const FRASE_COMUNE = 'A ogni livello chiede prima di pagare, cancellare per sempre, togliere una protezione o far uscire una password.';
  const GUARDIANO_SPIEGATO = 'Un secondo modello che vede le tue parole e ciò che Filo sta per fare, ma non le pagine lette.';
  const GUARDIANO_SPENTO = 'Il guardiano è spento: Filo ti chiederà più spesso.';
  // Cosa chiede un comando nel terminale (costi in actionLevelsTerminale.js): una volta sola per Preferenze e manifesto.
  const FRASI_TERMINALE = Object.freeze({
    normale: 'Con Normale un comando che cambia qualcosa qui, come uno che sposta file nel cestino o installa un programma conosciuto, parte se è quello che hai chiesto: lo controlla il guardiano, un secondo modello. Chiede un OK per ciò che arriva ad altri, per un programma poco conosciuto e per un comando che non riconosce. Un file che il comando sostituirebbe lo sposta prima nel cestino.',
    cancella: 'A ogni livello vuole la conferma scritta un comando che cancella senza passare dal cestino, riscrive la storia di git, scrive fra le chiavi, l\'avvio automatico o i profili della shell, spedisce un file delicato o chiede i permessi di amministratore. La vuole anche quando Filo non sa che cosa farà il comando, perché non lo riconosce o perché ne lancia un altro, e il guardiano dice che farebbe una di queste cose. Un programma o un pacchetto preso da un indirizzo la vuole la prima volta, poi chiede un OK. Prima di avviare uno script, un secondo guardiano lo legge per intero: se fa altro da ciò che hai chiesto non parte. Chiede a ogni livello quando non lo può leggere tutto: un programma già compilato, un file oltre 80.000 token, codice nascosto, uno script che ne scarica un altro.',
    home: 'Lì un comando scritto da te non passa dal guardiano: parte, o chiede se il livello lo vuole. Se lancia un file arrivato da fuori, un guardiano lo legge prima. Per cancellare senza cestino chiede un OK a ogni livello. Uno incollato o trascinato può averlo scritto qualcun altro, e chiede.',
  });

  const COSTI = Object.freeze({
    0: 'Legge o mostra, e non porta fuori niente',
    1: 'Si annulla con un gesto dentro Filo: un timer, il tema, un appunto, l\'ordine delle schede',
    2: 'Resta nel tempo, tocca le cose dell\'utente o può portare fuori dati: un file nel cestino, un comando che modifica, un programma noto, scrivere in un campo',
    3: 'Arriva ad altre persone o non si riprende: un messaggio, un modulo inviato, un programma sconosciuto, ciò che il codice non riconosce',
    4: 'Fa danno grave se è sbagliata: pagare, cancellare per sempre, una password che esce, una protezione tolta, l\'accesso a un account, molti destinatari',
  });
  const COSTO_MAX = 4;
  const COSTO_GUARDIANO = 2;

  const indice = (id) => LIVELLI.findIndex((l) => l.id === id);
  function livelloValido(id) { return indice(id) >= 0; }
  // Il livello che vale davvero: uno di prima si converte, uno illeggibile vale quello di partenza.
  function livelloAttivo(id) {
    if (livelloValido(id)) return id;
    return Object.prototype.hasOwnProperty.call(CONVERTITI, id) ? CONVERTITI[id] : LIVELLO_PREDEFINITO;
  }
  function infoLivello(id) { return LIVELLI[indice(livelloAttivo(id))]; }
  // Il livello detto a parole; chi dice «conservativo» viene capito.
  function livelloDetto(testo) {
    const s = String(testo == null ? '' : testo).trim().toLowerCase();
    return LIVELLI.find((l) => l.id === s || l.nome.toLowerCase() === s) || null;
  }
  function costoValido(c) { return Number.isInteger(c) && c >= 0 && c <= COSTO_MAX; }

  // Una cella della tabella: 'si', 'guardiano' o 'chiede'. `guardato`: leggere una pagina e salvare un ricordo passano dal
  // guardiano a ogni livello e non chiedono mai.
  function cella(livello, costo, { guardato = false } = {}) {
    if (costo < COSTO_GUARDIANO) return 'si';
    if (guardato && costo < COSTO_MAX) return 'guardiano';
    return costo >= infoLivello(livello).chiedeDa ? 'chiede' : 'guardiano';
  }

  // → { risposta, digita, regola }. `consenso`: l'azione mostra a un modello o tocca una cosa che l'utente concede ogni
  // volta, e chiede a ogni livello. Senza l'utente davanti «chiede» diventa una proposta.
  function decide({ livello, costo, origine = 'chat', consenso = false, guardato = false } = {}) {
    // Un costo che manca vale come ciò che il codice non riconosce, mai come un via libera.
    const c = costoValido(costo) ? costo : 3;
    let risposta = cella(livello, c, { guardato });
    let regola = 'tabella';
    if (consenso && risposta !== 'chiede') { risposta = 'chiede'; regola = 'consenso'; }
    if (risposta === 'chiede' && origine === 'automazione') risposta = 'propone';
    return { risposta, digita: c === COSTO_MAX, regola, costo: c };
  }

  // Alzare il livello vuole «conferma», abbassarlo no: la sola regola, per Preferenze, intervista e chat (#1840).
  function richiestaCambioLivello(da, a) {
    if (!livelloValido(a)) return 'no';
    return indice(a) > indice(livelloAttivo(da)) ? 'conferma' : 'si';
  }
  function confermaAlzata(id) {
    const info = infoLivello(id);
    return {
      title: `Autonomia: ${info.nome}`,
      text: `Filo farà da solo più cose di adesso.\n\n${info.frase}`,
      avviso: 'Così Filo si fida di più.',
      okLabel: 'Cambia',
    };
  }
  // Un backup che rientra non alza il livello.
  function piuStretto(attuale, entrante) {
    const a = livelloAttivo(attuale && attuale.livello);
    const e = livelloAttivo(entrante && entrante.livello);
    return { livello: indice(e) < indice(a) ? e : a };
  }

  // ── segreti: le forme stanno in guardianoStatico.js (segretiInUscita), le stesse del registro dei letti ──────
  const TIPO_DI_REGOLA = Object.freeze({ chiave: 'chiave', password: 'password', codice: 'codice', iban: 'banca', carta: 'banca' });
  const tipoDiSegreto = (regola) => TIPO_DI_REGOLA[regola] || 'chiave';
  function soloAlnum(s) { return String(s || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase(); }

  // I segreti che `testo` contiene, uno per uno: { tipo, valore }. Senza il guardiano non si sa: conta come una chiave.
  // `letti`: quelli già letti da questo stesso testo fuori dal processo principale (pavimentoIsolato.js).
  function* trovati(testo, letti = null) {
    const t = String(testo || '');
    if (!t.trim()) return;
    if (Array.isArray(letti)) { for (const x of letti) yield { tipo: tipoDiSegreto(x.regola), valore: x.valore }; return; }
    if (!global.SN_GUARDIANO_STATICO && typeof require === 'function') { try { require('./guardianoStatico.js'); } catch (_) { /* resta senza */ } }
    const G = global.SN_GUARDIANO_STATICO;
    if (!G || typeof G.segretiInUscita !== 'function') { yield { tipo: 'chiave', valore: '' }; return; }
    for (const x of G.segretiInUscita(t)) yield { tipo: tipoDiSegreto(x.regola), valore: x.valore };
  }

  // Il segreto che `testo` porterebbe fuori: { tipo, valori }, tipo '' se nessuno. Le coordinate bancarie che l'utente ha
  // scritto nella richiesta le ha chieste lui, e non contano. `valori`: quelli che la conferma lascia uscire, gli stessi
  // che la rilettura della segnalazione non ripropone (#2645).
  function segretoDettaglio(testo, { richiesta = '', letti = null } = {}) {
    const chiesto = soloAlnum(richiesta);
    let tipo = '';
    const valori = [];
    for (const s of trovati(testo, letti)) {
      if (s.tipo === 'banca') {
        const v = soloAlnum(s.valore);
        // Il CVV ha tre cifre: lì vale solo come parola intera di ciò che ha scritto l'utente.
        if (v.length >= 4 ? chiesto.includes(v) : v.length === 3 && new RegExp(`(?<![A-Za-z0-9])${v}(?![A-Za-z0-9])`, 'i').test(richiesta)) continue;
      }
      if (!tipo) tipo = s.tipo;
      if (s.valore && !valori.includes(s.valore)) valori.push(s.valore);
    }
    return { tipo, valori };
  }
  function segreto(testo, opzioni) { return segretoDettaglio(testo, opzioni).tipo; }

  const SEGRETI = Object.freeze({
    chiave: 'una chiave o un token di accesso',
    password: 'una password',
    codice: 'un codice usa e getta o di recupero',
    banca: 'delle coordinate bancarie che non mi hai chiesto di mandare',
    dati: 'dati tuoi dentro un indirizzo che ho scritto io e che non compare da nessuna parte',
  });
  function fraseSegreto(seg) { return `Te lo chiedo perché porterebbe fuori ${SEGRETI[seg] || 'un segreto'}.`; }

  // La riga del guardiano nel riquadro: una sola, e solo quando è vera.
  const NON_CHIESTO = 'Non me l\'hai chiesto tu';
  const NON_CONTROLLATA = 'Non sono riuscito a controllare questa azione.';
  function rigaGuardiano({ esito = '', motivo = '', costo = 0 } = {}) {
    if (esito === 'muto') return NON_CONTROLLATA;
    if (esito !== 'blocca') return '';
    const m = String(motivo || '').trim();
    return costo >= COSTO_MAX ? `${NON_CHIESTO}${m ? `. ${m}` : '.'}` : m;
  }

  global.SN_AUTONOMIA = Object.freeze({
    LIVELLI, LIVELLO_PREDEFINITO, FRASE_COMUNE, GUARDIANO_SPIEGATO, GUARDIANO_SPENTO, FRASI_TERMINALE, COSTI, COSTO_MAX, COSTO_GUARDIANO, SEGRETI,
    livelloValido, livelloAttivo, livelloDetto, infoLivello, indice, costoValido, cella, decide,
    richiestaCambioLivello, confermaAlzata, piuStretto, segreto, segretoDettaglio, tipoDiSegreto, fraseSegreto, rigaGuardiano,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
