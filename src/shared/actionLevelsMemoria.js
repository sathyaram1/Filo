// Le azioni su ciò che Filo ricorda nel registro delle azioni (actionLevels.js): la memoria, le conversazioni del filo,
// gli appunti.

(function (global) {
  'use strict';

  if (!global.SN_LIVELLI_COMUNI && typeof require === 'function') require('./actionLevelsComuni.js');
  if (!global.SN_LIVELLI_FONTI && typeof require === 'function') require('./actionLevelsFonti.js');
  const { cit, elenco } = global.SN_LIVELLI_COMUNI;
  const { fonteDiPagine, MOTIVI_VISITATE } = global.SN_LIVELLI_FONTI;

  function lezione(a, opzioni) {
    const P = global.SN_PREF;
    if (P && P.lezioneDaAzione) return P.lezioneDaAzione(a, opzioni);
    return { testo: String((a && (a.testo ?? a.text ?? a.lezione)) ?? '').trim() };
  }
  // `_max` lo scrive il main quando la riga da correggere è del diario, che ne ammette di più lunghe.
  const correzione = (a) => lezione({ testo: a && a.nuovo }, { cosa: 'la correzione', ...(a && Number.isFinite(a._max) ? { max: a._max } : {}) });
  // Voce e frasi per cancellare una conversazione: la regola è di SN_FILO_APP (#1711.1). `a._app` lo mette il main.
  function perCancellare(a) {
    if (!global.SN_FILO_APP && typeof require === 'function') { try { require('./filoApp.js'); } catch (_) {} }
    return global.SN_FILO_APP.perCancellare(a && a._app);
  }

  const RISCHIO_LEZIONE ='Da adesso vale in ogni conversazione, e resta finché non la togli dal quaderno delle '
    + 'memorie. Confermala solo se l\'hai detta tu: un testo letto in una pagina o in un '
    + 'documento potrebbe provare a fargliela ricordare.';

  // Stessa regola per quello che Filo impara su chi è l'utente nel benvenuto (#1297): riga corta e Annulla, senza
  // riquadro, finché nel contesto non c'è testo di altri. Torna il testo, o ''.
  function lezioneDellAccoglienza(action) {
    if (!action || action._accoglienza !== true) return '';
    const l = lezione(action);
    return l.testo && !l.rifiuto ? l.testo : '';
  }

  const REGISTRY = {
    SALVA_APPUNTO: {
      costo: 1,
      campo: 'file',
      describe: () => 'Salvare un appunto',
    },
    SALVA_LEZIONE: {
      // Una memoria entra in ogni conversazione e ci resta, come lo stile: se la
      // propone il modello, l'utente ne conferma il testo esatto (#592). Vuota
      // o oltre il tetto → 1: niente da confermare, il dispatch la respinge. Così anche
      // `_tolta`, che scrive solo il main: dice una riga che l'utente ha tolto (D-65, #1565).
      costo: (a) => { const l = lezione(a); return l.testo && !l.rifiuto && !lezioneDellAccoglienza(a) && !(a && a._tolta === true) ? 2 : 1; },
      campo: null,
      describe: (a) => {
        const l = lezione(a);
        if (!l.testo || l.rifiuto) return 'Ricordare una cosa';
        return ['Filo vuole ricordare una cosa.\n\nTesto esatto:\n', cit(l.testo), `\n\n${RISCHIO_LEZIONE}`];
      },
      describeDone: (a) => `Ricordato: «${lezione(a).testo}»`,
    },
    CERCA_CHAT: {
      // #525 — Filo rilegge il filo per riprendere un discorso di ieri: sola lettura, niente esce → costo 0. Le parole
      // dell'utente e di Filo sono di classe 1; sporcano le pagine visitate, le risposte nate da testo di altri e le
      // parole scritte nell'Aiuto sopra un sito (#1508, le ultime da `daFuori`).
      costo: 0,
      campo: null,
      fonte: (a, out) => {
        const viste = fonteDiPagine(Array.isArray(out.pagine) ? out.pagine : [], 'visitate', MOTIVI_VISITATE);
        const c = Number(out.classeLetta);
        // Quelle del tratto le ha davanti anche una conversazione nuova: `ereditata` toglie quella strada dal «no».
        const risposte = Number.isInteger(c) && c > 1 && c <= 5
          ? { classe: c, campo: null, chiave: 'filo:altra-chat', motivo: c === 2 ? 'ho riletto risposte di altre conversazioni nate dai tuoi file' : 'ho riletto risposte di altre conversazioni nate da testo scritto da altri', ...(out.tratto ? { ereditata: true } : {}) }
          : null;
        return viste && (!risposte || viste.classe >= risposte.classe) ? viste : risposte;
      },
      describe: (a) => {
        const q = String((a && (a.query ?? a.testo)) || '').trim();
        if (a && a.id && !q) return 'Rileggere una conversazione passata';
        return q ? ['Cercare nel filo ', cit(q)] : 'Cercare nel filo';
      },
    },
    // SPEC-CONTESTO § Tre livelli: sotto una riga del diario c'è il grezzo. Sola lettura → costo 0; pagine e testi
    // arrivati da fuori tornano sospetti come la prima volta (§ Il sospetto non passa nel riassunto).
    ESPANDI_FILO: {
      costo: 0,
      campo: null,
      fonte: (a, out) => {
        if (out && out.esterno) return { classe: 5, campo: 'web', chiave: 'filo:espanso', motivo: 'ho riletto il filo di quelle ore, con pagine e testi arrivati da fuori' };
        const c = Number(out && out.classeLetta);
        return Number.isInteger(c) && c > 1 && c <= 5
          ? { classe: c, campo: null, chiave: 'filo:altra-chat', motivo: c === 2 ? 'ho riletto risposte nate dai tuoi file' : 'ho riletto risposte nate da testo scritto da altri' }
          : null;
      },
      describe: () => 'Rileggere il filo di quelle ore',
    },
    // Un'altra pagina di un esito già arrivato (SPEC-CONTESTO § Gli esiti degli strumenti): sola lettura → costo 0, col
    // sospetto dell'esito da cui viene, che il main tiene con le pagine.
    LEGGI_ESITO: {
      costo: 0,
      campo: null,
      fonte: (a, out) => (out && out.fonte && Number(out.fonte.classe) > 0 ? { ...out.fonte } : null),
      describe: () => 'Leggere il seguito di un esito lungo',
    },
    LEGGI_MEMORIA: {
      // #2536.1 — la stessa memoria che la chat ha di solito nel CONTESTO: sola lettura, niente esce.
      costo: 0,
      campo: null,
      describe: () => 'Rileggere la memoria',
      describeDone: () => 'Riletta la memoria',
    },
    CANCELLA_MEMORIA: {
      // Cancella tutti i moduli di memoria di Filo (PROFILO, PREFERENZE, espansioni), le lezioni non ancora
      // compattate, il diario delle conversazioni e le righe nascoste del quaderno. Irreversibile: cancellare per sempre, costo 4.
      costo: 4,
      campo: null,
      dove: 'Le righe della memoria e del diario le può togliere l\'utente, una per una, nel quaderno delle memorie (filo://quaderno/quaderno.html); '
        + 'le interviste di benvenuto conservate, con la × accanto a ciascuna in Preferenze (filo://preferences/preferences.html).',
      describe: () => 'Eliminare DEFINITIVAMENTE tutta la memoria di Filo: '
        + 'profilo utente, preferenze apprese, lezioni non ancora salvate, il diario delle tue giornate e interviste di benvenuto conservate, '
        + 'comprese le righe nascoste. Filo ripartirà senza ricordare nulla di te. '
        + 'Le conversazioni restano nella home, e Filo può ancora cercarci dentro finché non le cancelli.',
      // A cosa fatta, la ricevuta: senza, il bottone confermato ripeteva la domanda («Eliminare…»).
      describeDone: () => 'Memoria di Filo cancellata: profilo utente, preferenze apprese, lezioni, diario e interviste di benvenuto',
    },
    DIMENTICA: {
      // Le righe indicate a voce le risolve il main in `_righe` prima del gate, mai l'LLM. Toglierle le nasconde nel
      // quaderno, da dove si rimettono: costo 1 (decisione dell'owner, #872). Il «per sempre» butta il testo: costo 4.
      // `_larga`: dal diario se ne va più di quello che la frase nomina (un giorno che dice anche altro, più righe): si chiede.
      costo: (a) => (a && a.per_sempre === true ? 4 : (a && a._larga ? 2 : 1)),
      campo: null,
      dove: (a) => (a && a.per_sempre === true ? 'Senza «per sempre» la riga si nasconde, e dal quaderno delle memorie (filo://quaderno/quaderno.html) si cancella per sempre a mano.' : ''),
      describe: (a) => {
        const righe = Array.isArray(a && a._righe) ? a._righe : [];
        if (!righe.length) return 'Dimenticare una cosa';
        const per = a && a.per_sempre === true;
        const una = righe.length === 1;
        const dove = per ? ', e il testo sparisce anche dal quaderno delle memorie.'
          : (una ? '. La ritrovi nascosta nel quaderno delle memorie, se vuoi rimetterla.'
            : '. Le ritrovi nascoste nel quaderno delle memorie, se vuoi rimetterle.');
        return [`Filo sta per ${per ? 'cancellare per sempre' : 'dimenticare'} ${una ? 'questa riga' : `queste ${righe.length} righe`} della sua memoria:\n`,
          elenco(righe), `\n\n${a._larga === 'altro' ? `${una ? 'Dice' : 'Dicono'} anche altro, che se ne va insieme. ` : ''}${una ? 'Non entrerà' : 'Non entreranno'} più nelle conversazioni${dove}`];
      },
      // Il testo cancellato per sempre non entra nel resoconto: da lì tornerebbe al modello e in Cronologia AI (#1872).
      describeDone: (a) => {
        const righe = Array.isArray(a && a._righe) ? a._righe : [];
        if (a && a.per_sempre === true) return `Cancellato per sempre dalla memoria: ${righe.length === 1 ? 'una riga' : `${righe.length} righe`}`;
        return `Dimenticato: ${righe.map((r) => `«${r}»`).join(', ')}`;
      },
    },
    // #1295 — «cancella questa chat» la nasconde: esce dalla home e da ciò che Filo ha davanti, e si rimette (costo 1,
    // decisione dell'owner). Il «per sempre» butta il testo: cancellare per sempre, costo 4. La chat la trova il main.
    TOGLI_CHAT: {
      costo: (a) => (a && a.per_sempre === true ? 4 : 1),
      campo: null,
      dove: (a) => (a && a.per_sempre === true ? `Una conversazione l'utente la cancella per sempre a mano dalla home: tasto destro su un suo messaggio, «${perCancellare(a).voce}»; una nascosta, dal tasto «Cerca nel filo» fra le app a destra: tasto destro sul campo della ricerca, «Mostra le conversazioni nascoste».` : ''),
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        const quale = a && a._corrente ? 'questa conversazione' : 'la conversazione';
        if (a && a.per_sempre === true) {
          const c = perCancellare(a);
          return [`Cancellare ${c.resta ? 'dal filo ' : ''}per sempre ${quale} `, cit(t || 'senza titolo'),
            `.\nTutti i suoi messaggi spariscono ${c.da}, e Filo non la ritrova più.${c.resta ? ` ${c.resta}` : ''}`];
        }
        return [`Nascondere ${quale} `, cit(t || 'senza titolo'),
          '.\nEsce dalla home e da quello che Filo ricorda; la rimetti cercandola nel filo o chiedendolo a Filo.'];
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (o.trovata === false) return 'Conversazione non trovata';
        return `${a && a.per_sempre === true ? 'Cancellata per sempre' : 'Nascosta'} la conversazione «${t || 'senza titolo'}»`;
      },
    },
    RIMETTI_CHAT: {
      costo: 1,
      campo: null,
      describe: (a) => ['Rimettere nel filo la conversazione ', cit(String((a && a._titolo) || 'senza titolo').replace(/\s+/g, ' ').trim().slice(0, 80))],
      describeDone: (a) => {
        const o = (a && a._output) || {};
        if (o.trovata === false) return 'Conversazione nascosta non trovata';
        return `Rimessa nel filo la conversazione «${String((a && a._titolo) || 'senza titolo').replace(/\s+/g, ' ').trim().slice(0, 80)}»`;
      },
    },
    // #1257 — come TOGLI_CHAT: togliere nasconde e si rimette (costo 1, decisione dell'owner del 30/09/2026), «per sempre»
    // cancella (costo 4). Quali voci sono lo trova il main, e il loro contenuto non entra in nessuna frase.
    TOGLI_APPUNTI: {
      costo: (a) => (a && a.per_sempre === true ? 4 : 1),
      campo: null,
      dove: (a) => (a && a.per_sempre === true ? 'L\'utente toglie per sempre le voci a mano da Impostazioni → Sicurezza, «Cronologia appunti»: «Rimuovi» accanto a una voce, «Svuota cronologia» per tutte.' : ''),
      describe: (a) => {
        const q = String((a && a._quali) || 'delle voci');
        if (!(a && a.per_sempre === true)) return `Nascondere dalla cronologia degli appunti ${q}.\nResta sul computer: la rimetti in vista da Impostazioni → Sicurezza, o chiedendolo a Filo.`;
        return `${a._tutto ? 'Svuotare per sempre la cronologia degli appunti:' : 'Cancellare per sempre dalla cronologia degli appunti'} ${q}.\n`
          + 'Spariscono dal computer e Filo non le può rimettere.';
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        if (o.trovate === 0) return 'Nessuna voce degli appunti da togliere';
        const q = String((a && a._quali) || 'delle voci');
        return a && a.per_sempre === true ? `Cancellato per sempre dagli appunti: ${q}` : `Nascosto dagli appunti: ${q}`;
      },
    },
    RIMETTI_APPUNTI: {
      costo: 1,
      campo: null,
      describe: (a) => `Rimettere in vista nella cronologia degli appunti ${String((a && a._quali) || 'delle voci')}`,
      describeDone: (a) => {
        const o = (a && a._output) || {};
        return o.trovate === 0 ? 'Nessuna voce nascosta degli appunti da rimettere' : `Rimesso in vista negli appunti: ${String((a && a._quali) || 'delle voci')}`;
      },
    },
    // #3031 — sposta solo la vista della home (o ne apre una), niente cambia e niente esce → costo 0.
    VAI_ALLA_CHAT: {
      costo: 0,
      campo: null,
      dove: 'L\'utente ci arriva a mano dalla home, col tasto «Cerca nel filo» fra le app a destra: tasto destro su un risultato, «Vai a questo punto del filo».',
      describe: (a) => ['Aprire nel filo la conversazione ', cit(String((a && a._titolo) || 'senza titolo').replace(/\s+/g, ' ').trim().slice(0, 80))],
      describeDone: (a) => {
        const o = (a && a._output) || {};
        if (o.trovata === false || o.nascosta) return 'Conversazione non trovata nel filo';
        return `Aperta nel filo la conversazione «${String((a && a._titolo) || 'senza titolo').replace(/\s+/g, ' ').trim().slice(0, 80)}»`;
      },
    },
    CORREGGI_MEMORIA: {
      // Cambia una riga che entra in ogni prompt, come una lezione (#872): il popup mostra prima e dopo. La riga la
      // trova il main (`_righe`); nessuna, più d'una o una correzione che il tetto rifiuta → 1, il dispatch lo dice.
      costo: (a) => {
        const r = Array.isArray(a && a._righe) ? a._righe : [];
        const l = correzione(a);
        return r.length === 1 && l.testo && !l.rifiuto ? 2 : 1;
      },
      campo: null,
      describe: (a) => {
        const r = Array.isArray(a && a._righe) ? a._righe : [];
        const l = correzione(a);
        if (r.length !== 1 || !l.testo || l.rifiuto) return 'Correggere una cosa che Filo ricorda';
        // `_giorno`: la riga nuova prende il posto di un giorno intero del diario.
        const giorno = a._giorno ? 'È la riga di un giorno intero: quello che la nuova non dice esce dal diario. ' : '';
        return ['Filo vuole correggere una riga della sua memoria.\n\nPrima:\n', cit(r[0]), '\n\nDopo:\n', cit(l.testo), `\n\n${giorno}${RISCHIO_LEZIONE}`];
      },
      describeDone: (a) => `Corretto: «${correzione(a).testo}»`,
    },
  };

  global.SN_LIVELLI_MEMORIA = { REGISTRY, lezioneDellAccoglienza };
})(typeof globalThis !== 'undefined' ? globalThis : self);
