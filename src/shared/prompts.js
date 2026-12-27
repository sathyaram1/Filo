// I prompt di sistema: SN_PROMPTS.crea(dipendenze) li compone dalle parti prompts*.js, una per funzione che li usa, e
// constants.js li espone pigri come SN_CONST.PROMPTS. Qui stanno solo i pezzi comuni a più parti. Un testo nuovo va nella
// sua parte, una parte nuova in PARTI, nel loader e nelle pagine. Sentinella: tests/unit/promptsParti.test.mjs.

(function (global) {
  'use strict';

  // I require sono scritti per esteso: il pacchetto dei preload include solo quelli che riesce a leggere.
  const PARTI = {
    selezione: () => require('./promptsSelezione.js'),
    immaginiVoce: () => require('./promptsImmaginiVoce.js'),
    aiuto: () => require('./promptsAiuto.js'),
    aiutoEditor: () => require('./promptsAiutoEditor.js'),
    aiutoTurno: () => require('./promptsAiutoTurno.js'),
    correttore: () => require('./promptsCorrettore.js'),
    percorsi: () => require('./promptsPercorsi.js'),
    chat: () => require('./promptsChat.js'),
    chatContesto: () => require('./promptsChatContesto.js'),
    home: () => require('./promptsHome.js'),
    mazzi: () => require('./promptsMazzi.js'),
  };

  // Una parte che manca toglierebbe dei prompt in silenzio: meglio un errore col suo nome.
  function parteDi(nome) {
    const caricate = () => global.SN_PROMPTS_PARTI || {};
    if (!caricate()[nome] && typeof require === 'function') PARTI[nome]();
    if (!caricate()[nome]) throw new Error(`Manca la parte «${nome}» dei prompt: si carica prima di shared/prompts.js`);
    return caricate()[nome];
  }

  function crea(dipendenze) {
  const { GENERE_UTENTE, NUMERI_NEL_MARKER } = dipendenze;
  // Lo stile delle risposte di ogni chat di Filo (#2388), in un posto solo. Il marcatore {{termine|spiegazione}} lo
  // disegna src/shared/filoMarkdown.js; il tipo «pagina» ({{pagina:termine|…}}) qui non si insegna finché non ha la sua porta.
  const STILE_SCRITTURA =
    `Come scrivi la risposta: in prosa. Il grassetto solo per la cosa che l'utente deve trovare scorrendo, al massimo una per risposta. Nessun titolo: una risposta che ha bisogno di titoli è un documento, e un documento va in una pagina. Elenchi solo per cose davvero in sequenza (passi, opzioni); il resto in prosa. Al massimo un'immagine disegnata da te, quella che è la risposta.\n` +
    `Spiegazioni al passaggio: un termine che per QUESTO utente non è ovvio lo scrivi {{termine|spiegazione}}; Filo lo mostra in corsivo, e passandoci sopra si legge la spiegazione. Così rispondi breve senza perdere chi non conosce la parola. Decidi guardando quello che sai di lui (profilo, preferenze, memorie): «algoritmo» non lo spieghi a chi ha studiato informatica, a un quattordicenne sì. La spiegazione è breve (una o due frasi), su una riga sola; può contenere un disegno SVG (<svg …>…</svg>, che Filo mostra come immagine: niente script, niente immagini prese da fuori) o un'altra spiegazione per un termine che usa. Con parsimonia: mai su parole comuni, e quasi sempre nessuna o una o due per risposta. Il corsivo per altro non c'è: *parola* esce dritta.\n`;
  const STILE_RISPOSTE = STILE_SCRITTURA + GENERE_UTENTE;
  // La regola dei conti delle chat (home, Aiuto della pagina, chat dell'editor: #724.1, #724.5); `cerca` dice come
  // quella chat trova una valuta che non è fra i cambi. Sta nella parte fissa della home: ogni parola pesa sul tetto.
  const CONTI_IN_CHAT = (cerca) =>
    `Conti: ogni numero che esce da un'operazione lo scrivi come [[calc: <espressione>]] e Filo lo sostituisce col risultato esatto (+ - * / ^, parentesi, sqrt, log, ln, exp, abs, round, pi, e; ${NUMERI_NEL_MARKER}; un'operazione per marker). ` +
    `Le valute solo coi cambi di CAMBI: in euro [[calc: X/<tasso> | eur da <SIGLA>]] €, da euro [[calc: X*<tasso> | valuta da EUR]] <SIGLA>, da A a B [[calc: X/<tasso A>*<tasso B> | valuta da A]] B, e di' di che giorno è il cambio. ${cerca}`;

  // Le parti si chiamano fra loro attraverso PROMPTS, che ricevono prima che sia pieno: vale dentro le funzioni, mai
  // mentre la parte si compone.
  const PROMPTS = {};
  const pezzi = { ...dipendenze, STILE_SCRITTURA, STILE_RISPOSTE, CONTI_IN_CHAT, PROMPTS };
  for (const nome of Object.keys(PARTI)) Object.assign(PROMPTS, parteDi(nome)(pezzi));
  return PROMPTS;
  }

  global.SN_PROMPTS = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : self);
