// Le voci dell'aspetto e della home, a parole: tema, testo, messaggi di Filo, cosa mostra la home, stile di scrittura.
// Le usa preferences.js.

(function (global) {
  'use strict';

  const { parsePrefBool, testoVisibile, parseItalianNumber, cifre } = global.SN_PREFERENZE_COMUNI;

  // Nel main il loader carica sistema.js prima; negli unit test che caricano solo questo file lo porta require.
  function vociSistema() {
    if (!global.SN_SISTEMA && typeof require === 'function') require('./sistema.js');
    return global.SN_SISTEMA.CATALOGO;
  }
  const NESSUNO_STILE = ['nessuno', 'nessuna', 'niente', 'predefinito', 'default', 'togli', 'toglilo', 'rimuovi',
    'cancella', 'azzera', 'reset', 'nessuno stile', 'nessuno (predefinito)'];
  function tettoStile() {
    const C = global.SN_CONST;
    return C && C.AGENT_STYLE_MAX ? `al massimo ${C.AGENT_STYLE_MAX} caratteri` : 'con un tetto di lunghezza';
  }

  const VOCI = [
    {
      scrive: ['theme'],
      aiuto: '"sistema" | "chiaro" | "scuro"',
      costo: 1,
      keys: ['tema', 'theme', 'aspetto'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const map = {
          scuro: 'dark', dark: 'dark', buio: 'dark', nero: 'dark', notte: 'dark',
          chiaro: 'light', light: 'light', bianco: 'light', giorno: 'light',
          sistema: 'system', system: 'system', auto: 'system', automatico: 'system', 'come il sistema': 'system',
        };
        const theme = map[s];
        if (!theme) return null;
        const label = { dark: 'Scuro', light: 'Chiaro', system: 'Come il sistema' }[theme];
        return { partial: { theme }, label: `Tema → ${label}` };
      },
    },
    {
      scrive: ['textScale'],
      aiuto: '"piccolo" | "normale" | "grande" | "molto grande" | "enorme" (o una percentuale)',
      costo: 1,
      keys: ['dimensione_testo', 'dimensione testo', 'dimensione del testo', 'textscale', 'grandezza testo', 'grandezza del testo', 'testo', 'font'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const byLabel = { piccolo: 0.9, normale: 1, medio: 1, grande: 1.1, 'molto grande': 1.25, enorme: 1.5, grandissimo: 1.5 };
        let scale = byLabel[s];
        if (scale === undefined) {
          let n = parseItalianNumber(s.replace('%', ''));
          if (Number.isFinite(n)) {
            if (n > 3) n = n / 100; // "110" → 1.1
            const allowed = [0.9, 1, 1.1, 1.25, 1.5];
            scale = allowed.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
          }
        }
        if (scale === undefined) return null;
        return { partial: { textScale: scale }, label: `Dimensione del testo → ${Math.round(scale * 100)}%` };
      },
    },
    {
      scrive: ['showHomeMessage'],
      aiuto: 'true | false (Filo scrive per primo nella home quando succede qualcosa)',
      costo: 1,
      keys: ['scrive_per_primo', 'filo scrive per primo', 'scrive per primo', 'commento_home', 'commento nella home', 'commento home', 'messaggio home', 'messaggio nella home', 'showhomemessage', 'commento'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { showHomeMessage: b }, label: `Filo scrive per primo → ${b ? 'sì' : 'no'}` };
      },
    },
    // #2294 — i minuti fra due messaggi sui download finiti a utente assente: un numero diventa la scelta più vicina.
    {
      scrive: ['filoParla.downloadOgniMin'],
      aiuto: 'minuti 2 | 5 | 10 | 30 | 60 (quanto spesso al massimo Filo scrive da sé dei download finiti mentre l\'utente non c\'era; quelli arrivati intanto finiscono nel messaggio dopo; un\'ora = 60)',
      costo: 1,
      keys: ['messaggi_download', 'messaggi sui download', 'ritmo dei download', 'quanto spesso scrive dei download',
        'filo scrive dei download', 'download finiti mentre non c\'ero', 'filoparla.downloadognimin'],
      build(v) {
        const C = global.SN_CONST;
        const n = C.minutiDaTesto(v);
        if (!Number.isFinite(n) || n <= 0) return null;
        const min = C.minutiFraDownload({ downloadOgniMin: n });
        return { partial: { filoParla: { downloadOgniMin: min } }, label: `Messaggi sui download → ${C.nomeRitmoDownload(min)}` };
      },
    },
    // #756.1 — in Privacy massima quanto aspetta Filo prima di dimenticare un sito lasciato: subito, qualche minuto, un'ora.
    {
      scrive: ['security.cookies.dimenticaDopoMin'],
      aiuto: '"subito" | "qualche minuto" | "un\'ora" (con la privacy massima dei cookie, quanto aspetta Filo dopo l\'ultima scheda chiusa di un sito prima di dimenticarlo; per un sito solo, adesso, c\'è dimentica_sito)',
      costo: 1,
      keys: ['dimentica_sito_dopo', 'margine prima di dimenticare', 'quando dimenticare i siti', 'dimentica i siti',
        'dimentica i siti subito', 'margine privacy', 'margine di uscita', 'security.cookies.dimenticadopomin'],
      build(v) {
        const C = global.SN_CONST;
        const s = String(v == null ? '' : v).trim().toLowerCase();
        let n = /^(subito|adesso|immediatamente|zero|0)\b/.test(s) ? 0
          : /qualche minut|pochi minut|predefinit|di serie/.test(s) ? C.DEFAULT_SETTINGS.security.cookies.dimenticaDopoMin
            : C.minutiDaTesto(s);
        if (!Number.isFinite(n) || n < 0) return null;
        const min = C.minutiPrimaDiDimenticare({ dimenticaDopoMin: n });
        return { partial: { security: { cookies: { dimenticaDopoMin: min } } }, label: `Dimenticare un sito lasciato → ${C.nomeMargineDimentica(min)}` };
      },
    },
    // Ora, batteria, rete, Bluetooth e volume nella home (#873, #874): una voce per chiave, le altre restano come sono.
    // Voci e nomi sono quelli della griglia (src/shared/sistema.js): «la connessione» vale qui come in CARTA_HOME.
    ...vociSistema().map(({ id: voce, detto: nome, nomi }) => ({
      scrive: [`homeSistema.${voce}`],
      aiuto: `true | false (${nome} nella colonna destra della home)`,
      costo: 1,
      keys: [`${voce}_home`, `${voce} nella home`, `${voce} home`, ...nomi.filter((x) => x !== voce).map((x) => `${x}_home`)],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { homeSistema: { [voce]: b } }, label: `Home → ${b ? 'mostra' : 'nascondi'} ${nome}` };
      },
    })),
    {
      scrive: ['agentStyle'],
      aiuto: () => `testo libero, ${tettoStile()} (come deve scrivere Filo; "nessuno" lo toglie)`,
      keys: ['stile_agente', 'stile agente', "stile dell'agente", 'agentstyle', 'stile'],
      // Entra in ogni prompt conversazionale e ci resta, come una lezione: costo 2, e
      // quando si chiede il popup mostra il testo esatto (#592). Anche toglierlo, che lo perde.
      costo: 2,
      risk: 'Lo stile di scrittura decide come Filo ti scrive in ogni conversazione (chat, editor e pagine di Filo; '
        + 'sui siti no) e resta finché non lo cambi. Confermalo solo se l\'hai chiesto tu: un testo letto in una '
        + 'pagina o in un documento potrebbe provare a cambiarlo.',
      build(v) {
        const s = testoVisibile(v);
        if (!s || NESSUNO_STILE.includes(s.toLowerCase().replace(/[.!]+$/, ''))) {
          return { partial: { agentStyle: '' }, label: "Stile dell'agente → nessuno (risposte predefinite)" };
        }
        const C = global.SN_CONST;
        const n = C.agentStyleLength(s);
        if (n > C.AGENT_STYLE_MAX) {
          return { rifiuto: `lo stile è lungo ${cifre(n)} caratteri e il massimo è ${cifre(C.AGENT_STYLE_MAX)}` };
        }
        return { partial: { agentStyle: s }, label: "Stile dell'agente", testo: s };
      },
    },
  ];

  global.SN_PREFERENZE_ASPETTO = { VOCI };
})(typeof globalThis !== 'undefined' ? globalThis : self);
