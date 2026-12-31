// Le voci di ciò che Filo fa sulle pagine visitate, a parole: Aiuto, riassunti, spiegazione anticipata, link preparati,
// commenti, traduzione, appunti, immagini. Le usa preferences.js.

(function (global) {
  'use strict';

  const { parsePrefBool, parseItalianNumber, cifre, dentro } = global.SN_PREFERENZE_COMUNI;

  function proposteFoto() {
    if (!global.SN_CONST && typeof require === 'function') require('./constants.js');
    return global.SN_CONST.PROPOSTE_FOTO;
  }

  const VOCI_AIUTO = [
    {
      scrive: ['featureFlags.help'],
      aiuto: 'true | false (l\'Aiuto nelle pagine: la sua voce nel tasto destro e la sua scorciatoia)',
      costo: 1,
      keys: ['sidebar_aiuto', 'sidebar aiuto', 'pannello aiuto', 'aiuto', 'help', 'assistente aiuto', 'aiuto nelle pagine', 'assistente di pagina', 'assistente della pagina'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { featureFlags: { help: b } }, label: `Aiuto nelle pagine → ${b ? 'acceso' : 'spento'}` };
      },
    },
  ];

  const VOCI_LETTURA = [
    // ── #1004: cosa delle pagine va ai modelli senza che l'utente lo chieda ──
    {
      scrive: ['riassuntoSchede.enabled'],
      aiuto: 'true | false (riassunto e indice delle schede chiuse per ritrovarle nel filo della home anche per significato; spento, di una scheda chiusa non va niente ai modelli e la si ritrova per parole)',
      costo: 1,
      keys: ['riassunto_schede_chiuse', 'riassunto delle schede chiuse', 'riassunto schede chiuse', 'riassunti delle schede chiuse',
        'riassunto delle schede', 'riassunto schede', 'riassuntoschede'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { riassuntoSchede: { enabled: b } }, label: `Riassunto delle schede chiuse → ${b ? 'attivo' : 'spento'}` };
      },
    },
    // #1299: le righe delle pagine visitate nel contesto della chat (quelle dell'incognito mai, comunque).
    {
      scrive: ['pagineAlModello.enabled'],
      aiuto: 'true | false (le pagine visitate negli ultimi giorni, raccolte per sito, davanti al modello della chat a ogni messaggio, e quelle della giornata davanti alla riflessione; spento, non le hanno davanti e la chat le ritrova solo se gliele chiedi)',
      costo: 1,
      keys: ['pagine_al_modello', 'manda al modello le pagine visitate', 'pagine visitate al modello', 'pagine visitate nel contesto',
        'pagine visitate nella chat', 'manda le pagine visitate', 'invia le pagine visitate', 'pagine visitate', 'paginealmodello', 'paginealmodello.enabled'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { pagineAlModello: { enabled: b } }, label: `Pagine visitate al modello della chat → ${b ? 'mandate' : 'non mandate'}` };
      },
    },
    // ── #818: il pre-calcolo della spiegazione ──
    {
      scrive: ['spiegaAnticipata.enabled'],
      aiuto: 'true | false (prepara la spiegazione appena si seleziona un testo, così al tasto destro è già pronta; spenta, parte solo dal tasto destro e consuma meno la settimana)',
      costo: 1,
      keys: ['spiegazione_anticipata', 'spiegazione anticipata', 'spiega in anticipo', 'prepara la spiegazione',
        'spiegazione alla selezione', 'pre-calcolo delle spiegazioni', 'spieganticipata', 'spiegaanticipata.enabled'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { spiegaAnticipata: { enabled: b } }, label: `Spiegazione preparata alla selezione → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    // ── #1985: i link preparati prima del clic (la pressione del tasto resta sempre) ──
    {
      scrive: ['precarico.visibili'],
      aiuto: 'true | false (un modello dice quali link a schermo fanno un\'azione, e gli altri Filo li scarica in anticipo, a schermo e al passaggio del mouse: circa 2 $ al mese; spento, al modello non va niente e un link si scarica solo quando si preme il tasto)',
      costo: 1,
      keys: ['precarico_link_visibili', 'precarico dei link', 'precarica i link', 'precaricamento dei link', 'precarico delle pagine',
        'precarica le pagine', 'link precaricati', 'prefetch', 'precarico.visibili'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { precarico: { visibili: b } }, label: `Link preparati prima del clic → ${b ? 'attivo' : 'spento'}` };
      },
    },
    // ── #3491: il lettore dei file video ──
    ...[
      ['attivo', 'lettore_video', ['lettore video', 'lettore dei video', 'lettore video di filo'], 'Lettore video di Filo',
        'i video del computer e i link a un file video si aprono nel lettore di Filo; spento, in quello del browser'],
      ['riprendi', 'video_riprendi', ['riprendi i video', 'ripresa dei video', 'riprendi il video da dove ero'], 'Video da dove eri',
        'un video riaperto riparte da dove eri, con velocità, specchio e pezzo segnato'],
      ['figurine', 'video_figurine', ['figurine dei video', 'anteprime sulla barra del video'], 'Figurine sulla barra dei video',
        'le figurine della barra del tempo si preparano in sottofondo'],
      ['proposte.ripeti', 'video_proponi_ripeti', ['proposta di ripetere il pezzo'], 'Proposta «Ripeti»',
        'tornando tre volte sullo stesso tratto di un video, Filo propone di ripeterlo'],
      ['proposte.salvaPezzo', 'video_proponi_pezzo', ['proposta di salvare il pezzo'], 'Proposta «Salva solo questo pezzo»',
        'rivisto un pezzo segnato, Filo propone di salvarlo'],
      ['proposte.tieniCopia', 'video_proponi_copia', ['proposta di tenere una copia'], 'Proposta «Tieni una copia»',
        'su un video lungo aperto da un link, Filo propone di tenerne una copia'],
    ].map(([dove, chiave, nomi, nome, cosa]) => ({
      scrive: [`lettoreVideo.${dove}`],
      aiuto: `true | false (${cosa})`,
      costo: 1,
      keys: [chiave, ...nomi, `lettoreVideo.${dove}`.toLowerCase()],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        const [a, sotto] = dove.split('.');
        return { partial: { lettoreVideo: { [a]: sotto ? { [sotto]: b } : b } }, label: `${nome} → ${b ? 'sì' : 'no'}` };
      },
    })),
    {
      scrive: ['precarico.paginaPronta'],
      aiuto: '"spina" | "sempre" | "mai" (la pagina del link su cui il mouse è fermo si apre già di nascosto, e al clic compare in circa 0,1 s: "spina" solo con la spina attaccata, "sempre" è «niente attesa» e lo fa anche a batteria, che dura meno, "mai" la costruisce al clic; vale solo coi link preparati prima del clic accesi)',
      costo: 1,
      keys: ['pagina_pronta_link', 'pagina già aperta sotto il mouse', 'pagina pronta sotto il mouse', 'pagina preparata sotto il mouse',
        'prerender', 'pre-rendering', 'prerendering', 'precarico.paginapronta'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const parole = {
          spina: ['spina', 'solo con la spina', 'con la spina', 'con la spina attaccata', 'a corrente', 'in carica', 'di serie', 'predefinito'],
          sempre: ['sempre', 'niente attesa', 'anche a batteria', 'a batteria'],
          mai: ['mai'],
        };
        const b = parsePrefBool(v);
        const modo = Object.keys(parole).find((k) => parole[k].includes(s)) || (b === null ? null : (b ? 'spina' : 'mai'));
        if (!modo) return null;
        return {
          partial: { precarico: { paginaPronta: modo } },
          label: `Pagina già aperta sotto il mouse → ${{ spina: 'con la spina attaccata', sempre: 'niente attesa, anche a batteria', mai: 'mai' }[modo]}`,
        };
      },
    },
    // ── #3254: le schede che una pagina apre da sé, giudicate prima di comparire ──
    {
      scrive: ['schedePagine.giudizio'],
      aiuto: 'true | false (quando un clic fa aprire alla pagina una scheda di un altro sito, un modello dice se l\'utente la voleva o se è pubblicità, che si chiude con un avviso: circa 0,05 $ al mese; spento, al modello non va niente e la scheda si apre sempre)',
      costo: 1,
      keys: ['schede_pagine_giudizio', 'giudizio delle schede', 'schede aperte dalle pagine', 'schede pubblicitarie', 'schede di pubblicità',
        'pubblicità in una nuova scheda', 'schede che si aprono da sole', 'riconosci le schede pubblicitarie', 'schedePagine.giudizio'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { schedePagine: { giudizio: b } }, label: `Schede pubblicitarie riconosciute da un modello → ${b ? 'attivo' : 'spento'}` };
      },
    },
    {
      scrive: ['feedbackRilettura.enabled'],
      aiuto: 'true | false (prima che un feedback parta, Filo lo rilegge in cerca di dati sensibili e cose mandate per sbaglio e, se trova qualcosa, lo mostra prima di mandarlo; spenta, il feedback parte com\'è)',
      costo: 1,
      keys: ['rilettura_feedback', 'rilettura del feedback', 'rileggi il feedback', 'controllo del feedback prima dell\'invio',
        'l0', 'feedbackrilettura', 'feedbackrilettura.enabled'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { feedbackRilettura: { enabled: b } }, label: `Rilettura del feedback prima dell'invio → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    {
      scrive: ['menuNelloStrato.righeSelezione'],
      aiuto: `righe ${(global.SN_CONST && global.SN_CONST.RIGHE_SELEZIONE_LIMITI || [0, 20]).join('-')} (col tasto destro su un testo selezionato il menu si apre sotto o sopra la selezione, senza coprirla, se il suo bordo sta entro queste righe dal puntatore; più lontano si apre al puntatore; 0 lo apre sempre al puntatore)`,
      costo: 1,
      keys: ['menu_righe_selezione', 'distanza del menu dalla selezione', 'distanza del tasto destro dalla selezione',
        'menu accanto alla selezione', 'righe dalla selezione', 'menunellostrato.righeselezione'],
      build(v) {
        const n = Math.round(parseItalianNumber(String(v == null ? '' : v).trim().replace(/[^0-9.,-]/g, '')));
        if (!Number.isFinite(n)) return null;
        const [min, max] = global.SN_CONST.RIGHE_SELEZIONE_LIMITI;
        if (n < min || n > max) return { rifiuto: `${cifre(n)} righe è fuori dai limiti: da ${cifre(min)} a ${cifre(max)}` };
        return { partial: { menuNelloStrato: { righeSelezione: n } }, label: `Tasto destro su una selezione → entro ${cifre(n)} ${n === 1 ? 'riga' : 'righe'} dal puntatore` };
      },
    },
    {
      scrive: ['aiutoCommenti.enabled'],
      aiuto: 'true | false (su una pagina con dei commenti, come un video di YouTube, l\'Aiuto legge anche quelli già caricati, fuori schermo e risposte aperte comprese; spenta, vede solo la parte visibile e spende un po\' meno)',
      costo: 1,
      keys: ['commenti_aiuto', 'commenti nell\'aiuto', 'aiuto legge i commenti', 'leggi i commenti', 'commenti della pagina',
        'aiutocommenti', 'aiutocommenti.enabled'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { aiutoCommenti: { enabled: b } }, label: `L'Aiuto legge i commenti della pagina → ${b ? 'sì' : 'no'}` };
      },
    },
    {
      scrive: ['commentiTutti.modo'],
      aiuto: '"riassunto" | "votati" | "spento" (quando chiedi tutti i commenti di una pagina e sono troppi per leggerli interi: "riassunto" un modello li legge a pezzi e ne dà temi e obiezioni, più i più votati parola per parola; "votati" solo i più votati, e spende meno; "spento" Filo legge solo quelli già caricati)',
      costo: 1,
      keys: ['commenti_tutti', 'tutti i commenti', 'raccolta di tutti i commenti', 'riassunto dei commenti', 'commentitutti.modo'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const { RIASSUNTO, VOTATI, SPENTO } = global.SN_CONST.COMMENTI_TUTTI;
        const parole = {
          [RIASSUNTO]: ['riassunto', 'riassunti', 'riassumili', 'di serie', 'predefinito'],
          [VOTATI]: ['votati', 'più votati', 'piu votati', 'i più votati', 'solo i più votati', 'senza riassunto'],
          [SPENTO]: ['spento', 'spenta', 'mai', 'solo quelli caricati'],
        };
        const b = parsePrefBool(v);
        const modo = Object.keys(parole).find((k) => parole[k].includes(s)) || (b === null ? null : (b ? RIASSUNTO : SPENTO));
        if (!modo) return null;
        const detto = { [RIASSUNTO]: 'un riassunto di tutti e i più votati', [VOTATI]: 'solo i più votati', [SPENTO]: 'mai' }[modo];
        return { partial: { commentiTutti: { modo } }, label: `Tutti i commenti di una pagina, quando li chiedi → ${detto}` };
      },
    },
    // D61 (#1290): «traduci tutto» o «traduci solo quando apro». Un sì (tradurle) vale «subito», un no «quando le apro»:
    // per questo nessuna chiave nomina una delle due scelte, che rovescerebbe il senso del sì.
    {
      scrive: ['traduzionePagina.nascoste'],
      aiuto: '"subito" | "apertura" (le sezioni chiuse e nascoste di una pagina: "subito" le traduce in sottofondo dopo quel che si vede, così aprendole sono già tradotte; "apertura" le traduce solo quando le apri, da sole appena si vedono, e spende meno)',
      costo: 1,
      keys: ['traduzione_sezioni_nascoste', 'traduzione delle sezioni nascoste', 'traduzione delle sezioni chiuse',
        'tradurre le sezioni chiuse', 'sezioni chiuse da tradurre', 'traduzionepagina.nascoste'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const { TRADUCI, RIMANDA } = global.SN_CONST.NASCOSTE_TRADUZIONE;
        const parole = {
          [TRADUCI]: ['subito', 'tutto', 'traduci tutto', 'sempre', 'in sottofondo', 'di serie', 'predefinito'],
          [RIMANDA]: ['apertura', 'aperte', 'quando apro', 'quando le apro', 'solo quando apro', 'traduci solo quando apro',
            'all\'apertura', 'dopo', 'su richiesta'],
        };
        const b = parsePrefBool(v);
        const modo = Object.keys(parole).find((k) => parole[k].includes(s)) || (b === null ? null : (b ? TRADUCI : RIMANDA));
        if (!modo) return null;
        return {
          partial: { traduzionePagina: { nascoste: modo } },
          label: `Sezioni chiuse di una pagina → ${modo === TRADUCI ? 'tradotte subito, insieme al resto' : 'tradotte solo quando le apri'}`,
        };
      },
    },
    // #757 — dove si aprono le pagine che Filo legge: coi login dell'utente una pagina di sconosciuti guida un agente
    // che ha le sue credenziali, quindi aprirle «con» allenta.
    {
      scrive: ['letturaPagineAccessi'],
      aiuto: '"senza" | "con" (le pagine che Filo apre per leggerle: "senza" in una finestra usa-e-getta, senza i tuoi accessi ai siti; "con" coi tuoi accessi, così legge anche le pagine riservate a te)',
      costo: 2,
      keys: ['lettura_pagine_accessi', 'accessi nella lettura delle pagine', 'leggere le pagine coi miei accessi',
        'pagine lette coi miei login', 'lettura delle pagine con i login', 'letturapagineaccessi'],
      allenta: (r) => r.partial.letturaPagineAccessi === global.SN_CONST.ACCESSI_LETTURA.CON,
      risk: 'Con i tuoi accessi Filo apre le pagine da leggere coi tuoi login: legge anche quello che è riservato a te, ma una '
        + 'pagina scritta da sconosciuti si trova davanti un assistente con le tue credenziali.',
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const { SENZA, CON } = global.SN_CONST.ACCESSI_LETTURA;
        const parole = {
          [SENZA]: ['senza', 'senza accessi', 'senza login', 'usa e getta', 'di serie', 'predefinito'],
          [CON]: ['con', 'con accessi', 'coi miei accessi', 'con i miei accessi', 'con login', 'coi miei login'],
        };
        const b = parsePrefBool(v);
        const modo = Object.keys(parole).find((k) => parole[k].includes(s)) || (b === null ? null : (b ? CON : SENZA));
        if (!modo) return null;
        return {
          partial: { letturaPagineAccessi: modo },
          label: `Pagine che Filo apre per leggerle → ${modo === CON ? 'coi tuoi accessi' : 'senza i tuoi accessi'}`,
        };
      },
    },
  ];

  const VOCI_COPIE = [
    // La cronologia degli appunti: se si tiene (#1257) e cosa ci entra (#2557). Una chiave sola, o «solo filo» detto a
    // quella dell'interruttore non varrebbe niente.
    {
      scrive: ['security.cronologiaAppunti', 'appuntiDa'],
      aiuto: 'true | false | "tutti" | "solo filo" (cronologia di ciò che si copia, solo su questo computer, da riproporre in «Incolla»: tenuta o no, anche dagli altri programmi o solo le copie fatte in Filo; spenta non ne aggiunge, e quelle già tenute restano finché non si tolgono con filo(togli_appunti))',
      costo: 2,
      stringe: (r) => dentro(r.partial, 'security.cronologiaAppunti') === false,
      risk: 'Cambia quali copie Filo tiene nella cronologia degli appunti, su questo computer. Con «tutti» ci entra anche il testo copiato negli altri programmi mentre Filo è aperto, comprese le password che il programma non segna come riservate. Spenta, le copie nuove non restano; quelle già tenute sì, finché non le togli.',
      keys: ['cronologia_appunti', 'cronologia appunti', 'cronologia degli appunti', 'tieni la cronologia degli appunti',
        'cronologia incolla', 'cronologia copiati', 'cronologia del copia e incolla', 'cronologia delle copie', 'cronologiaappunti'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const { TUTTI, FILO, SPENTA } = global.SN_CONST.APPUNTI_DA;
        const parole = {
          [TUTTI]: ['tutti', 'tutto', 'anche gli altri programmi', 'anche dagli altri programmi', 'altri programmi', 'di serie', 'predefinito'],
          [FILO]: ['filo', 'solo filo', 'solo da filo', 'solo in filo', 'solo le copie fatte in filo'],
          [SPENTA]: ['spenta', 'spento', 'niente', 'nulla', 'mai'],
        };
        const b = parsePrefBool(v);
        const quale = Object.keys(parole).find((k) => parole[k].includes(s)) || (b === false ? SPENTA : null);
        if (!quale && b === null) return null;
        // Spegnerla o riaccenderla lascia com'era la scelta di cosa ci entra.
        const da = quale === TUTTI || quale === FILO ? { appuntiDa: quale } : {};
        return {
          partial: { security: { cronologiaAppunti: quale !== SPENTA }, ...da },
          label: `Cronologia degli appunti → ${quale ? global.SN_CONST.APPUNTI_DETTI[quale] : 'tenuta'}`,
        };
      },
    },
    {
      scrive: ['descriviImmagini.enabled'],
      aiuto: 'true | false (ogni screenshot, intero o di una parte, e ogni immagine copiata da una pagina va intera al modello delle immagini, che ne scrive il nome del file e la riga della cronologia appunti; spenta, l\'immagine non parte e il file si chiama con data e ora. Da una pagina delicata non parte mai)',
      costo: 1,
      keys: ['descrizione_immagini', 'descrizione automatica delle immagini', 'descrivi le immagini', 'descrivi gli screenshot',
        'nome degli screenshot', 'nomi degli screenshot', 'descrizione degli screenshot', 'descrizione delle immagini copiate',
        'descriviimmagini', 'descriviimmagini.enabled'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { descriviImmagini: { enabled: b } }, label: `Descrizione di screenshot e immagini copiate → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    {
      scrive: ['creaImmagini.enabled'],
      aiuto: 'true | false (Filo disegna in chat le immagini che l\'utente chiede di creare: la descrizione va a un produttore di modelli di immagini, e ognuna consuma un po\' del limite della settimana, o costa qualche centesimo di dollaro con una chiave OpenRouter dell\'utente. Spenta, non ne crea; le foto dal web restano)',
      costo: 1,
      keys: ['creazione_immagini', 'creazione di immagini', 'crea immagini', 'creare immagini', 'crea immagini in chat', 'disegna immagini',
        'disegnare immagini', 'genera immagini', 'generazione di immagini', 'immagini create', 'creaimmagini', 'creaimmagini.enabled'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { creaImmagini: { enabled: b } }, label: `Creazione di immagini in chat → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    {
      scrive: ['creaImmagini.quattroProposte'],
      aiuto: 'true | false (uno sfondo della home da creare arriva in quattro proposte invece di una: costa quattro volte tanto)',
      costo: 1,
      keys: ['quattro_proposte_sfondo', 'quattro proposte sfondo', 'quattro proposte', '4 proposte', 'crea subito 4 proposte', 'proposte di sfondo',
        'creaimmagini.quattroproposte'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { creaImmagini: { quattroProposte: b } }, label: `Quattro proposte per uno sfondo creato → ${b ? 'attive' : 'spente'}` };
      },
    },
    {
      scrive: ['caroselloSfondo.ogni'],
      aiuto: '30m | 1h | 6h | giorno | settimana (ogni quanto cambia lo sfondo della home quando gira fra più immagini)',
      costo: 1,
      keys: ['carosello_sfondo_ogni', 'ogni quanto cambia lo sfondo', 'intervallo del carosello', 'intervallo carosello', 'carosellosfondo.ogni'],
      build(v) {
        if (!global.SN_SFONDO_HOME && typeof require === 'function') require('./sfondoHome.js');
        const S = global.SN_SFONDO_HOME;
        const id = S ? S.ogniValido(v) : '';
        if (!id) return null;
        return { partial: { caroselloSfondo: { ogni: id } }, label: `Lo sfondo del carosello cambia ogni ${S.nomeOgni(id)}` };
      },
    },
    {
      scrive: ['rifiutoModello.enabled'],
      aiuto: 'true | false (la riga sotto un rifiuto, in ogni chat: dice se il limite è di Filo o del modello in uso, offre «Segnala» e, se è del modello, il bottone per cercare su Google le parole dell\'utente o aprire l\'indirizzo che ha scritto)',
      costo: 1,
      keys: ['rifiuto_modello', 'riga sotto i rifiuti', 'riga sotto un rifiuto', 'bottone sotto i rifiuti', 'uscita dai rifiuti', 'rifiuti del modello', 'cerca su google sotto i rifiuti',
        'rifiutomodello', 'rifiutomodello.enabled'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { rifiutoModello: { enabled: b } }, label: `Riga sotto i rifiuti → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    // #3489 — ogni proposta sotto una foto aperta si spegne e si riaccende da sola.
    ...Object.entries(proposteFoto()).map(([chiave, { nome, aiuto, nomi }]) => ({
      scrive: [`foto.${chiave}`],
      aiuto: `true | false (sotto una foto aperta Filo propone «${nome}»: ${aiuto})`,
      costo: 1,
      keys: [`foto.${chiave.toLowerCase()}`, `proposta ${nome.toLowerCase()}`, ...nomi],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { foto: { [chiave]: b } }, label: `Proposta «${nome}» sulle foto → ${b ? 'attiva' : 'spenta'}` };
      },
    })),
    {
      scrive: ['security.riquadriRotti.modello'],
      aiuto: 'true | false (un contenuto incorporato di un altro sito rimasto vuoto, che Filo non riconosce da solo, va in foto a un modello per capire se sono i cookie rifiutati; spento, nessuna foto parte e quel riquadro si riattiva col tasto destro)',
      costo: 1,
      keys: ['riquadri_rotti_modello', 'contenuti incorporati rotti', 'riconoscimento dei contenuti incorporati rotti',
        'riconosci con un modello i contenuti incorporati rotti', 'riquadri rotti', 'riquadri rotti dai cookie', 'foto dei riquadri'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { security: { riquadriRotti: { modello: b } } }, label: `Contenuti incorporati rotti guardati da un modello → ${b ? 'sì' : 'no'}` };
      },
    },
  ];

  global.SN_PREFERENZE_PAGINE = { VOCI_AIUTO, VOCI_LETTURA, VOCI_COPIE };
})(typeof globalThis !== 'undefined' ? globalThis : self);
