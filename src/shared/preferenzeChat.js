// Le voci della chat, a parole: la scheda osservata, la ricerca nel filo, quanto contesto e quanto lunghe le risposte,
// la corsia veloce, i ricordi. Le usa preferences.js.

(function (global) {
  'use strict';

  const {
    parsePrefBool, parseItalianNumber, cifre, predefinito,msSecondiDentro, durataDetta, msDaTesto,
  } = global.SN_PREFERENZE_COMUNI;

  function limitiOsserva(campo) {
    const [min, max] = global.SN_CONST.OSSERVA_LIMITI[campo];
    return `${cifre(min)}-${cifre(max)}`;
  }

  // I limiti dei due tetti stanno con la loro regola (filoContesto.js), che nel main è già caricata.
  function contestoFilo() {
    if (!global.SN_FILO_CONTESTO && typeof require === 'function') require('./filoContesto.js');
    return global.SN_FILO_CONTESTO;
  }

  // Un tetto del contesto chiesto a parole («50 mila», «2 milioni»): i limiti e l'arrotondamento sono quelli dei campi
  // di Preferenze e Modelli predefiniti (numeroDelTetto). null se non è un numero.
  function tettoAParole(k, v) {
    const s = String(v == null ? '' : v).trim().toLowerCase();
    let n = parseItalianNumber(s);
    if (!Number.isFinite(n)) return null;
    if (/\d\s*(k|mila)\b/.test(s)) n *= 1000;
    else if (/\d\s*(m|milion[ei])\b/.test(s)) n *= 1000000;
    return contestoFilo().numeroDelTetto(k, n);
  }
  // Il cambio a parole di un tetto in token e la sua riga nella cronologia: uno per tutti i tetti, come i campi.
  const cambioDelTetto = (k, nome) => (v) => {
    if (predefinito(v)) return { partial: { contestoFilo: { [k]: null } }, label: `${nome} → come i predefiniti` };
    const n = tettoAParole(k, v);
    if (n == null) return null;
    return { partial: { contestoFilo: { [k]: n } }, label: `${nome} → ${n.toLocaleString('it-IT', { useGrouping: true })}` };
  };
  const limitiDelTetto = (k) => contestoFilo().LIMITI[k].map((n) => n.toLocaleString('it-IT', { useGrouping: true })).join('-');

  function lunghezzaRisposte() {
    if (!global.SN_LUNGHEZZA_RISPOSTE && typeof require === 'function') require('./lunghezzaRisposte.js');
    return global.SN_LUNGHEZZA_RISPOSTE;
  }

  function domandeTurno() {
    if (!global.SN_DOMANDE_TURNO && typeof require === 'function') { require('./corsiaVeloce.js'); require('./domandeTurno.js'); }
    return global.SN_DOMANDE_TURNO;
  }

  // Il tetto delle risposte di una famiglia di funzioni (#1097.3): «16 mila», «32k», «predefinito».
  function setterLunghezza(famiglia, nome, keys) {
    return {
      scrive: [`lunghezzaRisposte.${famiglia}`],
      aiuto: `token 1.024-262.144, o "predefinito" (quanto può essere lunga una risposta per ${nome}; oltre si ferma e lo dice)`,
      keys,
      costo: 2,
      risk: 'Un tetto più alto lascia finire le risposte lunghe, ma un modello che si incarta costa di più prima di fermarsi, e qualche fornitore che non regge il tetto viene scartato; uno più basso costa meno e interrompe prima le risposte lunghe.',
      build(v) {
        const nomeTetto = `Lunghezza massima delle risposte per ${nome}`;
        if (predefinito(v)) return { partial: { lunghezzaRisposte: { [famiglia]: null } }, label: `${nomeTetto} → come i predefiniti` };
        const s = String(v == null ? '' : v).trim().toLowerCase();
        let n = parseItalianNumber(s);
        if (!Number.isFinite(n)) return null;
        if (/\d\s*(k|mila)\b/.test(s)) n *= 1000;
        const token = lunghezzaRisposte().numeroIn(n);
        return { partial: { lunghezzaRisposte: { [famiglia]: token } }, label: `${nomeTetto} → ${token.toLocaleString('it-IT', { useGrouping: true })} token` };
      },
    };
  }

  const VOCI_OSSERVA = [
    // #2876 — i freni della scheda osservata.
    {
      scrive: ['osserva.attesaMs'],
      costo: 1,
      // I limiti si leggono dalla regola: copiati qui, Filo direbbe un intervallo vecchio quando la regola cambia.
      get aiuto() {
        return `millisecondi ${limitiOsserva('attesaMs')} (quanto silenzio aspetta la scheda osservata dopo l'ultimo messaggio prima di leggerla: i messaggi ravvicinati fanno un turno solo)`;
      },
      keys: ['attesa_osserva', 'attesa della scheda osservata', 'attesa scheda osservata', 'attesa osservazione', 'messaggi ravvicinati'],
      build(v) {
        return msSecondiDentro(v, global.SN_CONST.OSSERVA_LIMITI.attesaMs,
          (n) => ({ partial: { osserva: { attesaMs: n } }, label: `Attesa della scheda osservata → ${cifre(n)} ms` }));
      },
    },
    {
      scrive: ['osserva.turniOra'],
      costo: 1,
      get aiuto() { return `numero ${limitiOsserva('turniOra')} (quanti turni in un'ora la scheda osservata può far partire prima di spegnersi con un avviso)`; },
      keys: ['turni_ora_osserva', 'tetto della scheda osservata', 'turni all\'ora della scheda osservata', 'tetto osservazione', 'turni osservazione'],
      build(v) {
        const [min, max] = global.SN_CONST.OSSERVA_LIMITI.turniOra;
        const m = String(v == null ? '' : v).replace(/\./g, '').match(/\d+/);
        const n = m ? Number(m[0]) : NaN;
        if (!Number.isFinite(n)) return { rifiuto: 'serve un numero di turni, per esempio 60' };
        if (n < min || n > max) return { rifiuto: `i turni in un'ora vanno da ${min} a ${max}, e ${cifre(n)} è fuori` };
        return { partial: { osserva: { turniOra: n } }, label: `Turni in un'ora della scheda osservata → ${cifre(n)}` };
      },
    },
  ];

  const VOCI_RICERCA = [
    {
      scrive: ['ricercaFilo.pausaMs'],
      costo: 1,
      aiuto: 'millisecondi 0-3000 (la pausa nello scrivere prima che la ricerca nel filo porti il centro della home sul risultato più probabile)',
      keys: ['pausa_ricerca', 'pausa ricerca', 'pausa della ricerca', 'pausa ricerca nel filo', 'attesa ricerca nel filo', 'scorrimento della ricerca'],
      build(v) {
        const n = msDaTesto(v);
        if (n == null || n.rifiuto) return n;
        const [min, max] = global.SN_CONST.RICERCA_FILO_LIMITI.pausaMs;
        if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
        return { partial: { ricercaFilo: { pausaMs: n } }, label: `Pausa della ricerca nel filo → ${cifre(n)} ms` };
      },
    },
  ];

  const VOCI_CONTESTO = [
    // ── #868: quanto filo la chat ha davanti (vince il minore dei due tetti) ──
    {
      scrive: ['contestoFilo.giorni'],
      aiuto: 'giorni 0,5-365, o "predefinito" (quanti giorni di conversazioni, da tutte le schede, la chat ha davanti a ogni messaggio)',
      keys: ['giorni_ricordati', 'giorni ricordati', 'giorni di memoria della chat', 'giorni di conversazione', 'giorni del contesto',
        'memoria della chat in giorni', 'contestofilo.giorni'],
      costo: 2,
      risk: 'Più giorni: Filo ricorda più conversazioni senza cercarle, ma ogni messaggio costa di più e la risposta può arrivare più tardi. Meno giorni: costa meno, e il resto lo ritrova cercando.',
      build(v) {
        if (predefinito(v)) return { partial: { contestoFilo: { giorni: null } }, label: 'Giorni di conversazioni che la chat ricorda → come i predefiniti' };
        const n = durataDetta(v, 'g');
        if (n == null || n.rifiuto) return n;
        const giorni = contestoFilo().numeroIn(n, contestoFilo().LIMITI.giorni);
        return { partial: { contestoFilo: { giorni } }, label: `Giorni di conversazioni che la chat ricorda → ${String(giorni).replace('.', ',')}` };
      },
    },
    {
      scrive: ['contestoFilo.token'],
      aiuto: () => `token ${limitiDelTetto('token')}, o "predefinito" (il tetto in token di quello che la chat ha davanti; vince il minore fra questo e i giorni)`,
      keys: ['token_ricordati', 'token ricordati', 'tetto del contesto', 'tetto di token', 'token del contesto', 'contestofilo.token'],
      costo: 2,
      risk: 'Un tetto più alto fa ricordare più conversazioni a ogni messaggio, e ogni messaggio costa di più; uno più basso costa meno e ricorda meno senza cercare.',
      build: cambioDelTetto('token', 'Tetto in token della chat'),
    },
    {
      scrive: ['contestoFilo.soglia'],
      aiuto: () => `token ${limitiDelTetto('soglia')}, o "predefinito" (oltre questa misura la chat riassume la parte più vecchia della conversazione prima di rispondere)`,
      keys: ['soglia_compattazione', 'soglia di compattazione', 'soglia della compattazione', 'compattazione della chat', 'contestofilo.soglia'],
      costo: 2,
      risk: 'Una soglia più bassa riassume più spesso (più chiamate, e ogni tanto una risposta aspetta qualche secondo); una più alta manda richieste più grosse, e sopra i 100.000 token Haiku costa cinque volte tanto.',
      build: cambioDelTetto('soglia', 'Soglia di compattazione della chat'),
    },
    {
      scrive: ['contestoFilo.esito'],
      aiuto: () => `token ${limitiDelTetto('esito')}, o "predefinito" (oltre questa misura l'esito di un'azione arriva al modello a pagine, e lui legge il seguito se gli serve)`,
      keys: ['tetto_esito', 'tetto di un esito', 'tetto degli esiti', 'lunghezza massima di un esito', 'esiti a pagine', 'contestofilo.esito'],
      costo: 2,
      risk: 'Un tetto più alto fa leggere a Filo documenti e pagine lunghe in un colpo, e ogni messaggio dopo costa di più finché restano nella conversazione; uno più basso li legge a pagine, con qualche passo in più.',
      build: cambioDelTetto('esito', 'Tetto di un esito della chat'),
    },
    {
      scrive: ['contestoFilo.budget'],
      aiuto: () => `token ${limitiDelTetto('budget')}, o "predefinito" (i token che le richieste di un messaggio possono mandare in tutto: oltre, Filo si ferma e lo dice, con «Continua»)`,
      keys: ['budget_messaggio', 'budget di un messaggio', 'budget del turno', 'budget in token', 'passi di un messaggio', 'contestofilo.budget'],
      costo: 2,
      risk: 'Un budget più alto lascia lavorare Filo più a lungo su un compito, e un messaggio che gira a vuoto costa di più prima di fermarsi; uno più basso lo ferma prima, e i compiti lunghi chiedono «Continua».',
      build: cambioDelTetto('budget', 'Budget in token di un messaggio della chat'),
    },
    // ── #1565: le memorie che vanno a ogni messaggio ──
    {
      scrive: ['contestoFilo.memoria'],
      aiuto: () => `token ${limitiDelTetto('memoria')}, o "predefinito" (quanto possono essere lunghi insieme chi è l'utente e le preferenze, che vanno a ogni messaggio: oltre, Filo sposta i dettagli in memorie per argomento)`,
      keys: ['tetto_memoria', 'tetto della memoria', 'tetto di chi sei e preferenze', 'memoria a ogni messaggio', 'contestofilo.memoria'],
      costo: 2,
      risk: 'Un tetto più alto tiene più dettagli davanti a ogni messaggio, e ogni messaggio costa un po\' di più; uno più basso li sposta prima nelle memorie per argomento, che Filo legge quando gli servono.',
      build: cambioDelTetto('memoria', 'Tetto di chi sei e preferenze'),
    },
    {
      scrive: ['contestoFilo.indice'],
      aiuto: () => `token ${limitiDelTetto('indice')}, o "predefinito" (l'indice delle memorie per argomento, un titolo e una frase ciascuna, che va a ogni messaggio: oltre, restano i titoli e Filo unisce gli argomenti simili)`,
      keys: ['tetto_indice', 'tetto dell\'indice', 'indice delle memorie', 'tetto delle memorie per argomento', 'contestofilo.indice'],
      costo: 2,
      risk: 'Un indice più lungo fa vedere a Filo più argomenti con la loro frase a ogni messaggio, e ogni messaggio costa un po\' di più; uno più corto unisce prima gli argomenti.',
      build: cambioDelTetto('indice', 'Tetto dell\'indice delle memorie'),
    },
    {
      scrive: ['contestoFilo.cache'],
      aiuto: '"5 minuti", "un\'ora" o "predefinito" (quanto il modello tiene da parte le istruzioni fisse della chat; vale coi modelli Anthropic)',
      keys: ['durata_cache', 'durata della cache', 'cache della chat', 'durata della cache della chat', 'cache del prompt', 'contestofilo.cache'],
      costo: 2,
      risk: 'Un\'ora: metterle da parte costa il doppio, ma le rilegge a prezzo basso anche chi scrive un messaggio ogni tanto. Cinque minuti: metterle da parte costa meno, e dopo una pausa più lunga si ripagano per intero.',
      build(v) {
        if (predefinito(v)) return { partial: { contestoFilo: { cache: null } }, label: 'Durata della cache della chat → come i predefiniti' };
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const cache = contestoFilo().durataIn(s)
          || (/\b(1|un|una)\s*(h|or[ae])\b|un'ora|\b60\s*(m|min)/.test(s) ? '1h' : null)
          || (/\b5\s*(m|min|minuti)?\b|cinque\s*minuti/.test(s) ? '5m' : null);
        if (!cache) return null;
        return { partial: { contestoFilo: { cache } }, label: `Durata della cache della chat → ${cache === '1h' ? 'un\'ora' : '5 minuti'}` };
      },
    },
    // ── #1097.3: quanto può essere lunga una risposta, per famiglia di funzioni ──
    setterLunghezza('conversazioni', 'la chat e le conversazioni', ['lunghezza_risposte_chat', 'lunghezza delle risposte della chat',
      'risposte della chat', 'tetto delle risposte della chat', 'lunghezzarisposte.conversazioni']),
    setterLunghezza('testi', 'traduzioni, riscritture e riassunti', ['lunghezza_risposte_testi', 'lunghezza delle traduzioni',
      'lunghezza dei riassunti', 'tetto delle traduzioni', 'lunghezzarisposte.testi']),
    setterLunghezza('brevi', 'le risposte brevi (spiegazioni, titoli, correttore)', ['lunghezza_risposte_brevi', 'lunghezza delle spiegazioni',
      'tetto delle risposte brevi', 'lunghezzarisposte.brevi']),
    // ── #3178: quanto deve essere sicura la corsia veloce della chat per agire da sola ──
    {
      scrive: ['corsiaVeloce.soglia'],
      aiuto: 'fra 50% e 100%, o "predefinito" (sopra questa sicurezza la corsia veloce esegue il comando senza aspettare il modello della chat)',
      keys: ['soglia_corsia_veloce', 'soglia della corsia veloce', 'sicurezza della corsia veloce', 'corsia veloce', 'corsiaveloce.soglia'],
      costo: 2,
      risk: 'Una soglia più alta fa agire la corsia meno spesso ma quasi mai a torto; una più bassa la fa agire più spesso, anche su comandi capiti male. Il costo e i tempi non cambiano.',
      build(v) {
        const nome = 'Sicurezza che serve alla corsia veloce della chat';
        if (predefinito(v)) return { partial: { corsiaVeloce: { soglia: null } }, label: `${nome} → come i predefiniti` };
        if (!global.SN_CORSIA_VELOCE && typeof require === 'function') require('./corsiaVeloce.js');
        const soglia = global.SN_CORSIA_VELOCE.sogliaIn(v);
        if (soglia == null) return null;
        return { partial: { corsiaVeloce: { soglia } }, label: `${nome} → ${Math.round(soglia * 100)}%` };
      },
    },
    // ── #3271: la bozza letta prima dell'invio, e i ricordi che entrano da soli ──
    {
      scrive: ['corsiaVeloce.bozza'],
      aiuto: 'true | false (mentre l\'utente scrive nella home, a ogni pausa il testo va al modello della corsia veloce, anche se poi lo cancella: all\'invio la risposta parte circa 0,3 secondi prima; costa circa cinque letture a messaggio invece di una, e la cifra al mese sta accanto all\'interruttore in Preferenze; spento, il testo parte solo quando lo manda)',
      costo: 1,
      keys: ['prepara_mentre_scrivo', 'preparati mentre scrivo', 'prepararsi mentre scrivo', 'prepara la risposta mentre scrivo', 'leggi mentre scrivo',
        'leggere mentre scrivo', 'bozza della chat', 'bozza mentre scrivo', 'corsiaveloce.bozza'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { corsiaVeloce: { bozza: b } }, label: `Preparazione mentre scrivi nella home → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    {
      scrive: ['ricordi.soglia'],
      aiuto: 'fra 5% e 100%, o "predefinito" (sopra questa sicurezza che serva, Filo cerca da solo una vecchia conversazione per un messaggio)',
      keys: ['soglia_ricordi', 'soglia dei ricordi', 'sicurezza dei ricordi', 'ricordi.soglia'],
      costo: 2,
      risk: 'Una soglia più alta fa entrare meno vecchie conversazioni e a volte ne manca una che serviva; una più bassa ne fa entrare di più, anche inutili, e ognuna aggiunge circa 800 token al messaggio.',
      build(v) {
        const nome = 'Sicurezza per cercare un ricordo';
        if (predefinito(v)) return { partial: { ricordi: { soglia: null } }, label: `${nome} → quella di partenza` };
        const soglia = domandeTurno().sogliaIn(v);
        if (soglia == null) return null;
        return { partial: { ricordi: { soglia } }, label: `${nome} → ${Math.round(soglia * 100)}%` };
      },
    },
    {
      scrive: ['ricordi.massimo'],
      aiuto: 'numero 0-10, o "predefinito" (quante vecchie conversazioni entrano da sole in un messaggio quando serve ricordarle; 0 nessuna, e il modello le cerca solo se decide lui)',
      keys: ['massimo_ricordi', 'numero massimo di ricordi', 'ricordi in un messaggio', 'ricordi automatici', 'ricordi.massimo'],
      costo: 2,
      risk: 'Ogni ricordo in più aggiunge circa 800 token al messaggio che lo riceve, e i secondi e i terzi quasi sempre non c\'entrano con la domanda.',
      build(v) {
        const nome = 'Ricordi in un messaggio';
        if (predefinito(v)) return { partial: { ricordi: { massimo: null } }, label: `${nome} → come di partenza` };
        const massimo = parsePrefBool(v) === false && !/\d/.test(String(v)) ? 0 : domandeTurno().massimoIn(v);
        if (massimo == null) return null;
        return { partial: { ricordi: { massimo } }, label: `${nome} → ${massimo === 0 ? 'nessuno' : `al massimo ${massimo}`}` };
      },
    },
  ];

  global.SN_PREFERENZE_CHAT = { VOCI_OSSERVA, VOCI_RICERCA, VOCI_CONTESTO };
})(typeof globalThis !== 'undefined' ? globalThis : self);
