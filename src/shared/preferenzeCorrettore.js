// Le voci del correttore, a parole: errori, suggerimenti, segnaposto, tempi, correzione automatica. Le usa preferences.js.

(function (global) {
  'use strict';

  const { parsePrefBool, parseItalianNumber, cifre, msDaTesto } = global.SN_PREFERENZE_COMUNI;

  // I tempi del correttore (#1446): come quelli della barra, «mezzo secondo» o «800 ms»; fuori dai limiti si rifiuta col numero.
  function msCorrettore(v, campo, etichetta) {
    const n = msDaTesto(v, 100);
    if (n == null || n.rifiuto) return n;
    const { min, max } = global.SN_CONST.CORRETTORE_TEMPI[campo];
    if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
    return { partial: { correttore: { [campo]: n } }, label: etichetta(cifre(n)) };
  }

  // Quante volte serve per imparare, nella correzione automatica (#1447): un numero intero dentro i limiti.
  function volteCorrettore(v, campo, etichetta) {
    const n = parseItalianNumber(String(v == null ? '' : v).trim().toLowerCase().replace(/[^0-9.,-]/g, ''));
    if (!Number.isFinite(n)) return null;
    const volte = Math.round(n);
    const { min, max } = global.SN_CONST.CORRETTORE_SOGLIE[campo];
    if (volte < min || volte > max) return { rifiuto: `${cifre(volte)} volte è fuori dai limiti: da ${cifre(min)} a ${cifre(max)}` };
    return { partial: { correttore: { [campo]: volte } }, label: etichetta(cifre(volte)) };
  }

  const VOCI = [
    // ── Funzionalità (interruttori) — reversibili, nessun rischio → costo 1 ──
    // Il correttore (#1446): «Errori» e «Suggerimenti», la parte del modello degli errori, le ripetizioni, i tempi.
    {
      scrive: ['featureFlags.spellcheck'],
      aiuto: 'true | false (gli ERRORI del correttore: parole sbagliate, grammatica, fatti sbagliati, con l\'onda sotto; spento toglie anche la sottolineatura del browser)',
      costo: 1,
      keys: ['correttore', 'correttore ortografico', 'correttore_ortografico', 'controllo ortografico', 'spellcheck', 'correzione', 'errori', 'errori del correttore', 'segna errori', 'zigzag blu', 'sottolineatura rossa'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { featureFlags: { spellcheck: b } }, label: `Errori del correttore → ${b ? 'attivi' : 'spenti'}` };
      },
    },
    {
      scrive: ['featureFlags.spellcheckContext'],
      aiuto: 'true | false (i SUGGERIMENTI del correttore, che decide l\'utente: frasi poco chiare, date e giorni che non tornano, contraddizioni con la pagina, coi puntini sotto)',
      costo: 1,
      keys: ['suggerimenti', 'suggerimenti del correttore', 'coerenza', 'controllo coerenza', 'controllo di coerenza', 'coerenza col contesto', 'puntini ocra', 'sottolineatura ocra', 'incoerenze', 'contraddizioni'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { featureFlags: { spellcheckContext: b } }, label: `Suggerimenti del correttore → ${b ? 'attivi' : 'spenti'}` };
      },
    },
    {
      scrive: ['correttore.modelloErrori'],
      aiuto: 'true | false (un modello controlla gli errori del correttore; spento restano solo quelli che Filo trova da sé, sbiaditi i dubbi, e non si spende)',
      costo: 1,
      keys: ['modello errori', 'controllo rapido', 'correttore col modello', 'correttore senza modello', 'correttore senza ai', 'modello del correttore'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { correttore: { modelloErrori: b } }, label: `Controllo degli errori col modello → ${b ? 'attivo' : 'spento'}` };
      },
    },
    {
      scrive: ['correttore.ripetizioni'],
      aiuto: 'true | false (il correttore segna le parole ripetute per sbaglio, come «il il»)',
      costo: 1,
      keys: ['ripetizioni', 'parole ripetute', 'il il', 'segna ripetizioni'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { correttore: { ripetizioni: b } }, label: `Parole ripetute nel correttore → ${b ? 'segnate' : 'non segnate'}` };
      },
    },
    {
      scrive: ['correttore.segnaposti'],
      aiuto: 'true | false (i SEGNAPOSTO del correttore: l\'utente scrive delle x al posto di un dato che non ricorda, «nel 14xx», e Filo lo trova e lo propone sopra le x)',
      costo: 1,
      keys: ['segnaposto', 'segnaposti', 'dati mancanti', 'riempi le x', 'xx', 'dato da trovare', 'completa i dati'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { correttore: { segnaposti: b } }, label: `Segnaposto del correttore → ${b ? 'attivi' : 'spenti'}` };
      },
    },
    {
      scrive: ['correttore.segnapostiWeb'],
      aiuto: 'true | false (per un segnaposto con un dato che cambia nel tempo, come prezzi e quotazioni, il correttore cerca anche sul web, circa 0,8 centesimi a ricerca; spento cerca solo su Wikipedia)',
      costo: 1,
      keys: ['cerca sul web per i segnaposto', 'ricerca web segnaposto', 'segnaposto sul web', 'segnaposti web'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { correttore: { segnapostiWeb: b } }, label: `Ricerca sul web per i segnaposto → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    {
      scrive: ['correttore.pausaRapidoMs'],
      costo: 1,
      aiuto: 'millisecondi 200-5000 (pausa nello scrivere prima del controllo degli errori)',
      keys: ['pausa errori', 'attesa correttore', 'pausa del correttore', 'controllo rapido dopo'],
      build(v) { return msCorrettore(v, 'pausaRapidoMs', (n) => `Controllo degli errori dopo ${n} ms di pausa`); },
    },
    {
      scrive: ['correttore.ogniRapidoMs'],
      costo: 1,
      aiuto: 'millisecondi 1000-60000 (mentre si scrive senza pause, ogni quanto parte il controllo degli errori)',
      keys: ['ogni quanto errori', 'controllo rapido ogni', 'frequenza correttore'],
      build(v) { return msCorrettore(v, 'ogniRapidoMs', (n) => `Controllo degli errori al più ogni ${n} ms mentre scrivi`); },
    },
    {
      scrive: ['correttore.pausaRagionatoMs'],
      costo: 1,
      aiuto: 'millisecondi 1000-30000 (pausa nello scrivere prima del controllo dei suggerimenti)',
      keys: ['pausa suggerimenti', 'controllo ragionato dopo', 'attesa suggerimenti'],
      build(v) { return msCorrettore(v, 'pausaRagionatoMs', (n) => `Controllo dei suggerimenti dopo ${n} ms di pausa`); },
    },
    {
      scrive: ['correttore.automatica'],
      aiuto: 'true | false (la correzione automatica a fine parola: «perchè» → «perché», «marco» → «Marco»; si annulla subito dopo con la scorciatoia di annulla o col tasto destro sulla parola)',
      costo: 1,
      keys: ['correzione automatica', 'autocorrezione', 'autocorrect', 'correggi da solo', 'correggi in automatico', 'correzione a fine parola', 'maiuscole dei nomi'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { correttore: { automatica: b } }, label: `Correzione automatica → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    {
      scrive: ['correttore.accettiPerImparare'],
      costo: 1,
      aiuto: 'volte 1-100 (quante volte una correzione scelta dal tasto destro per la stessa parola serve perché diventi automatica)',
      keys: ['correzioni accettate', 'accetti per imparare', 'volte per correzione automatica', 'quante volte accettare'],
      build(v) { return volteCorrettore(v, 'accettiPerImparare', (n) => `Una correzione scelta ${n} volte diventa automatica`); },
    },
    {
      scrive: ['correttore.annulliPerImparare'],
      costo: 1,
      aiuto: 'volte 1-100 (quante volte una correzione automatica annullata per la stessa parola serve perché non torni più)',
      keys: ['correzioni annullate', 'annulli per imparare', 'quante volte annullare'],
      build(v) { return volteCorrettore(v, 'annulliPerImparare', (n) => `Una correzione automatica annullata ${n} volte non torna più`); },
    },
    {
      scrive: ['correttore.riscrittePerImparare'],
      costo: 1,
      aiuto: 'volte 1-100 (quante volte una parola che il correttore non conosce, scritta uguale e non corretta, serve perché non sia più segnata)',
      keys: ['parole imparate', 'riscritte per imparare', 'quante volte riscrivere', 'impara le parole'],
      build(v) { return volteCorrettore(v, 'riscrittePerImparare', (n) => `Una parola scritta uguale ${n} volte non è più segnata`); },
    },
  ];

  global.SN_PREFERENZE_CORRETTORE = { VOCI };
})(typeof globalThis !== 'undefined' ? globalThis : self);
