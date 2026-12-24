// L'audio di una scheda: la firma dell'evento del motore, se sta suonando adesso, quando ha suonato l'ultima volta.
// Pura: lo stato sta sulla scheda e lo aggiorna src/main/tabs/eventi.js.
// Regole e prove: tests/unit/audioState.test.mjs.

(function (global) {
  'use strict';

  // Un suono che finisce prima è l'avviso di una posta o di una chat, non la musica da rimettere (#1686.2).
  const AVVISO_MS = 10_000;

  // `audio-state-changed` ha due firme: `audible` sull'evento o nel secondo argomento. Leggendo solo il secondo
  // l'indicatore audio delle schede non si accende mai (#193).
  function audibleFromEvent(eventArg, secondArg) {
    if (eventArg && typeof eventArg === 'object' && 'audible' in eventArg) {
      return !!eventArg.audible;
    }
    if (secondArg && typeof secondArg === 'object' && 'audible' in secondArg) {
      return !!secondArg.audible;
    }
    if (typeof secondArg === 'boolean') return secondArg;
    return false;
  }

  // L'unica regola per «sta suonando adesso»: un lettore in corsa e il motore che lo sente. Un video muto o un suono
  // senza lettore non bastano. `audible` da solo risponde a un'altra domanda, «si sente qualcosa?»: serve all'icona
  // sulla linguetta e a non archiviare la scheda.
  function suonaAdesso(tab) {
    return !!(tab && tab.audible && tab._mediaInCorso);
  }

  // Dopo un evento dell'audio. Torna { da, fine } di un suono breve appena finito, che forse era un avviso: chi chiama lo
  // chiede alla pagina e risponde con `giudicato`. Intanto vale come musica: la scheda può chiudersi prima della risposta.
  function aggiorna(tab, ora = Date.now()) {
    if (suonaAdesso(tab)) {
      if (!tab._suonaDa) tab._suonaDa = ora;
      return null;
    }
    const da = tab._suonaDa;
    if (!da) return null;
    tab._suonaDa = 0;
    if (ora - da >= AVVISO_MS) { tab.audioAt = ora; return null; }
    tab._suonoInForse = ora;
    return { da, fine: ora };
  }

  function giudicato(tab, breve, avviso) {
    if (tab._suonoInForse === breve.fine) tab._suonoInForse = 0;
    if (!avviso) tab.audioAt = Math.max(tab.audioAt || 0, breve.fine);
  }

  // L'ultima volta che la scheda ha suonato (#1397), o 0: se suona ancora è adesso, non quando è partita. Chi la chiude o
  // salva la sessione mentre suona la legge da qui, o perderebbe contro un video fermato dopo l'inizio della musica.
  function ultimoSuono(tab) {
    if (!tab) return 0;
    return suonaAdesso(tab) ? Date.now() : Math.max(tab.audioAt || 0, tab._suonoInForse || 0);
  }

  global.SN_AUDIO_STATE = { AVVISO_MS, audibleFromEvent, suonaAdesso, aggiorna, giudicato, ultimoSuono };
})(typeof globalThis !== 'undefined' ? globalThis : self);
