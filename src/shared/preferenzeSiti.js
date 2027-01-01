// Le voci dei siti, a parole: blocchi, eccezioni, siti fidati, riquadri nascosti, siti dove Filo è spento o lascia il
// menu del sito. L'ordine delle voci lo tiene preferences.js: fra questi gruppi mette le categorie e le cartelle.

(function (global) {
  'use strict';

  const { nidifica, dentro } = global.SN_PREFERENZE_COMUNI;
  const { interruttore, dominioDa, opElenco, elenco, sitoLeggibile } = global.SN_PREFERENZE_ELENCHI;

  // #576.2 — i riquadri nascosti nascono dal tasto destro (serve l'elemento); dalla chat si tolgono per sito o tutti.
  function riquadriNascostiDallaChat() {
    const percorso = 'security.riquadriNascosti';
    const R = () => global.SN_RIQUADRI_NASCOSTI || (typeof require === 'function' ? require('./riquadriNascosti.js') : null);
    return {
      keys: ['riquadri_nascosti', 'riquadri nascosti', 'nascondi questo riquadro', 'elementi nascosti', 'annunci nascosti',
        'riquadri nascosti sui siti'],
      scrive: [percorso],
      aiuto: '"togli <siti>" | "svuota" (i riquadri nascosti col tasto destro, «Nascondi questo riquadro»; si tolgono per sito)',
      costo: 1,
      risk: 'Cambia i riquadri che hai nascosto sulle pagine: uno tolto ricompare alla prossima apertura del sito.',
      build(v, attuali) {
        if (!attuali || typeof attuali !== 'object') return null;
        const o = opElenco(v, null);
        if (!o || o.rifiuto) return o;
        if (o.op !== 'togli' && o.voci.length) {
          return { rifiuto: 'un riquadro si nasconde dal tasto destro sulla pagina, con «Nascondi questo riquadro»: dalla chat si tolgono (togli <sito>) o si svuotano' };
        }
        const prima = Array.isArray(dentro(attuali, percorso)) ? dentro(attuali, percorso) : [];
        const dopo = o.op === 'togli' ? R().senzaSiti(prima, o.voci) : [];
        const lista = o.voci.map(sitoLeggibile).join(', ');
        if (o.op === 'togli' && dopo.length === prima.length) return { rifiuto: `nessun riquadro nascosto su ${lista}` };
        const label = o.op === 'togli' ? `Riquadri nascosti → togli quelli di ${lista}` : 'Riquadri nascosti → svuota l\'elenco';
        return { partial: nidifica(percorso, dopo), label };
      },
    };
  }

  // #843 — spegnere Filo su un sito si disfa con una parola e non spegne protezioni (lì tacciono menu, correttore e
  // azioni sulla pagina): costo 1 nei due versi. Un sito alla volta: a costo 1 l'elenco intero non si riscrive.
  function sitiFiloSpento() {
    const base = elenco({
      keys: ['siti_filo_spento', 'domini_esclusi', 'siti dove filo è spento', 'spegni filo sul sito', 'riaccendi filo sul sito',
        'filo spento sul sito', 'domini esclusi', 'siti esclusi', 'blocklist', 'siti dove filo non interviene'],
      percorso: 'blocklist',
      nome: 'Siti dove Filo è spento',
      aiuto: 'siti dove Filo non mette il suo menu del tasto destro, il correttore e le sue azioni sulla pagina; «aggiungi» spegne '
        + 'Filo su quel sito e sui suoi sottodomini, «togli» lo riaccende. Per il sito aperto: «questo sito» (la scheda web davanti)',
      risk: 'Cambia i siti dove Filo si spegne: lì il tasto destro apre il menu del sito, e non ci sono il correttore né le '
        + 'azioni di Filo sulla pagina.',
    });
    return {
      ...base,
      aiuto: base.aiuto.replace(' | "solo <siti>" | "svuota"', ''),
      costo: 1,
      build(v) {
        const o = opElenco(v);
        if (!o || o.rifiuto) return o;
        if (o.op === 'sostituisci') {
          return {
            rifiuto: 'l\'elenco dei siti dove Filo è spento si cambia un sito alla volta',
            perModello: 'Usa «aggiungi <sito>» per spegnere Filo su un sito e «togli <sito>» per riaccenderlo (più siti separati da '
              + 'virgole): l\'elenco intero non si riscrive. Per svuotarlo togli i siti che contiene.',
          };
        }
        const lista = o.voci.map(sitoLeggibile).join(', ');
        const label = o.op === 'aggiungi' ? `Filo spento su ${lista}` : `Filo riacceso su ${lista}`;
        return { partial: nidifica('blocklist', o.voci), label, elenco: { percorso: 'blocklist', op: o.op, voci: o.voci, nome: 'Siti dove Filo è spento' } };
      },
    };
  }

  // #4303 — dove la barra di chi scrive non compare: un sito, o una pagina di Filo (filo://history).
  function sitiSenzaBarra() {
    const percorso = 'scriviOvunque.siti';
    const nome = 'Siti dove la barra non si apre scrivendo';
    return {
      ...elenco({
        keys: ['siti_senza_barra', 'siti senza barra', 'siti dove la barra non si apre', 'siti dove la barra è spenta',
          'non aprire la barra su questo sito', 'riaccendi la barra sul sito', 'scriviovunque.siti'],
        percorso,
        nome,
        aiuto: 'siti (coi sottodomini) dove la barra per chiedere a Filo non compare quando si scrive fuori da una casella: «non aprire '
          + 'la barra qui» è aggiungi, «riaccendila» è togli. Una pagina di Filo si scrive filo://history. Per quello che è davanti: «questo sito»',
      }),
      costo: 1,
      build(v) {
        const o = opElenco(v, null, global.SN_SCRIVI_OVUNQUE.daScritto);
        if (!o || o.rifiuto) return o;
        const lista = o.voci.map(global.SN_SCRIVI_OVUNQUE.leggibile).join(', ');
        const label = o.op === 'aggiungi' ? `La barra non si apre più scrivendo su ${lista}`
          : o.op === 'togli' ? `La barra si apre di nuovo scrivendo su ${lista}`
            : (o.voci.length ? `${nome} → solo ${lista}` : `${nome} → svuota l'elenco`);
        return { partial: nidifica(percorso, o.voci), label, elenco: { percorso, op: o.op, voci: o.voci, nome } };
      },
    };
  }

  // #967 — i siti di cui l'utente si fida: lì l'avviso «sospetto» non torna. Aggiungerne uno abbassa una difesa (costo 3
  // e la parola «conferma», decisione dell'owner D48); toglierlo la rialza (costo 1). La voce è quella del «Continua»
  // (SN_SAFEBROWSE.voceFidata, nel main): il sito, o la pagina su una piattaforma dove chiunque pubblica.
  function voceFidataDa(p) {
    const SB = global.SN_SAFEBROWSE;
    if (!SB || !SB.voceFidata) return dominioDa(p);
    try { return SB.voceFidata(p) || ''; } catch (_) { return ''; }
  }
  function voceFidataLeggibile(x) {
    const s = String(x || '');
    const i = s.indexOf('/');
    return i < 0 ? sitoLeggibile(s) : sitoLeggibile(s.slice(0, i)) + s.slice(i);
  }
  function sitiFidatiAvviso() {
    const percorso = 'security.safeBrowse.trustedSites';
    const nome = 'Siti di cui ti fidi';
    const base = elenco({
      keys: ['siti_di_cui_ti_fidi', 'siti di cui ti fidi', 'siti di cui mi fido', 'siti fidati per gli avvisi',
        'siti fidati avviso sospetto', 'siti senza avviso sospetto', 'fidati del sito', 'mi fido del sito'],
      percorso,
      allentaSe: 'aggiungi',
      nome,
      aiuto: 'siti dove Filo non mostra più l\'avviso «sospetto» né «Non trovo questo indirizzo»; l\'avviso «pericoloso» resta. '
        + 'Aggiungere chiede all\'utente la parola «conferma», togliere no. Per il sito aperto: «questo sito» (la scheda web davanti)',
      risk: 'Su un sito di cui ti fidi Filo non ti mostra più l\'avviso «sospetto»: un nome che somiglia a un marchio, un dominio '
        + 'nato da poco, una password chiesta senza connessione protetta. Restano l\'avviso «pericoloso» e la lista nera di Google.',
    });
    // Il costo dichiarato è quello dell'annullo, che può rimettere un sito tolto; il cambio costa secondo il verso (freno).
    return {
      ...base,
      costo: 2,
      build(v) {
        const o = opElenco(v, null, voceFidataDa);
        if (!o || o.rifiuto) return o;
        const lista = o.voci.map(voceFidataLeggibile).join(', ');
        const label = o.op === 'aggiungi' ? `${nome} → aggiungi ${lista}`
          : o.op === 'togli' ? `${nome} → togli ${lista}`
            : (o.voci.length ? `${nome} → solo ${lista}` : `${nome} → svuota l'elenco`);
        return { partial: nidifica(percorso, o.voci), label, elenco: { percorso, op: o.op, voci: o.voci, nome } };
      },
    };
  }

  // Le protezioni e i loro elenchi, fino ai riquadri nascosti: dopo vengono le categorie (preferenzeCategorie.js).
  const VOCI_BLOCCHI = [
    interruttore({
      keys: ['blocco_pubblicita', 'blocco pubblicità', 'blocco pubblicita', 'blocco della pubblicità', 'blocco delle pubblicità',
        'blocca pubblicità', 'blocca la pubblicità', 'blocca pubblicità e tracker', 'blocco pubblicità e tracker', 'adblock',
        'ad block', 'ad-block', 'blocco annunci', 'blocco tracker', 'blocca tracker'],
      percorso: 'security.adblock.enabled',
      nome: 'Blocco di pubblicità e tracker',
      aiuto: 'true | false (blocca pubblicità e tracker con le liste pubbliche; attivo di serie)',
      risk: 'Controlla il blocco delle pubblicità e dei tracker: le richieste verso i domini delle liste pubbliche '
        + 'si fermano prima di partire. Spegnerlo fa caricare annunci e script che seguono cosa fai da un sito all’altro.',
    }),
    interruttore({
      keys: ['blocco_siti', 'blocco siti', 'blocco dei siti', 'blocca siti', 'blocco siti in blacklist', 'blacklist attiva'],
      percorso: 'security.siteBlock.enabled',
      nome: 'Blocco dei siti in blacklist',
      aiuto: 'true | false (i siti in blacklist non si aprono finché l\'utente non sceglie «Apri comunque»)',
      risk: 'Controlla il blocco dei siti in blacklist: un sito in elenco non si apre da nessuna strada finché non '
        + 'scegli «Apri comunque». Spegnerlo fa aprire anche i siti che hai messo in elenco.',
    }),
    interruttore({
      keys: ['liste_pubbliche_blocco', 'liste pubbliche', 'liste pubbliche come blacklist', 'usa le liste pubbliche'],
      percorso: 'security.siteBlock.useAdblockLists',
      sotto: 'bloccoSiti',
      nome: 'Liste pubbliche come blacklist',
      stati: ['in uso', 'spente'],
      aiuto: 'true | false (tratta come bloccati anche i siti di pubblicità e tracciamento delle liste pubbliche)',
      risk: 'Decide se Filo tratta come bloccati anche i siti di pubblicità e tracciamento delle liste pubbliche, oltre '
        + 'a quelli che hai messo tu. Spegnerlo lascia aprire quei siti.',
    }),
    interruttore({
      keys: ['controlli_rete_siti', 'controlli di rete', 'controlli rete', 'età del dominio', 'eta del dominio'],
      percorso: 'security.safeBrowse.networkSignals',
      sotto: 'sitiPericolosi',
      nome: 'Controlli di rete sui siti',
      stati: ['attivi', 'spenti'],
      aiuto: 'true | false (chiede a servizi pubblici l\'età del dominio e del certificato, per riconoscere le truffe)',
      risk: 'Quando un sito ha già un indizio sospetto, Filo ne manda il nome a due servizi pubblici (rdap.org e crt.sh) '
        + 'per sapere da quanto esistono il dominio e il suo certificato: un sito nato da pochi giorni è un forte segnale '
        + 'di truffa. Spenti, quel nome non esce dal computer, ma l’avviso su un sito appena nato per ingannarti diventa meno probabile.',
    }),
    interruttore({
      keys: ['giudizio_ai_siti', 'giudizio ai', 'giudizio ai sui siti', 'giudizio ai sui casi sospetti'],
      percorso: 'security.safeBrowse.llmJudge',
      sotto: 'sitiPericolosi',
      nome: 'Giudizio AI sui siti sospetti',
      aiuto: 'true | false (un modello valuta gli indizi di identità di un sito rimasto dubbio)',
      risk: 'Quando un sito resta dubbio, Filo ne manda il nome e gli indizi (età, certificato, da dove arriva il link, '
        + 'se chiede password o pagamento) al modello AI scelto per il giudizio dei siti, mai il testo della pagina. '
        + 'Spento, niente esce dal computer, ma un sito sospetto può aprirsi senza avviso.',
    }),
    interruttore({
      keys: ['link_sospetti_isolati', 'finestra isolata', 'link sospetti', 'apri i link sospetti in una finestra isolata',
        'link accorciati', 'destinazione dei link accorciati'],
      percorso: 'security.safeBrowse.sandbox',
      nome: 'Link accorciati in una finestra isolata',
      stati: ['sì', 'no'],
      aiuto: 'true | false (puntatore fermo su un link accorciato: Filo lo apre in una finestra nascosta per scoprire la destinazione prima del clic)',
      risk: 'Controlla la finestra nascosta e isolata in cui Filo apre un link accorciato su cui tieni fermo il puntatore, '
        + 'per scoprire la destinazione prima del clic. Spenta, Filo cerca ancora il link nella lista nera, ma dove porta '
        + 'lo scopre solo quando lo apri.',
    }),
    interruttore({
      keys: ['segnalazione_automatica', 'segnalazione automatica', 'segnalazione automatica dei problemi', 'segnalazioni automatiche', 'feedback automatico'],
      percorso: 'security.autoFeedback',
      spentoAllenta: false,
      nome: 'Segnalazione automatica dei problemi',
      stati: ['attiva', 'disattivata'],
      aiuto: 'true | false (segnala in forma anonima a chi sviluppa Filo quando non riesce a fare una cosa)',
      risk: 'Decide se Filo manda da solo una segnalazione anonima e generica a chi lo sviluppa quando non riesce a fare '
        + 'una cosa: mai indirizzi né testi delle conversazioni.',
    }),
    interruttore({
      keys: ['contatori', 'contatori anonimi', 'contatori d\'uso', 'contatori giornalieri', 'statistiche d\'uso',
        'statistiche anonime', 'telemetria', 'dati d\'uso anonimi', 'contatori.attivi'],
      percorso: 'contatori.attivi',
      spentoAllenta: false,
      nome: 'Contatori anonimi d\'uso',
      stati: ['accesi', 'spenti'],
      aiuto: 'true | false (ogni ora manda a chi sviluppa Filo solo numeri e nomi da elenchi fissi: usi e attese di funzioni '
        + 'e azioni, impostazioni cambiate, ricerche nei pannelli, proposte del correttore, conferme, annulli, errori visti, '
        + 'scelte dell\'intervista, tempi di risposta di ogni clic e di ogni apertura nelle parti di Filo col nome del pezzo '
        + 'dato dal codice, memoria e processori del computer in fasce; spenti, non si conta niente e non parte niente, '
        + 'nemmeno lo spegnimento)',
      risk: 'Decide se Filo manda ogni ora a chi lo sviluppa dei numeri senza contenuto (usi e attese di funzioni e azioni, '
        + 'impostazioni cambiate, ricerche nei pannelli, correttore, conferme, annulli, errori visti, intervista, tempi di '
        + 'risposta per pezzo di Filo con memoria e processori del computer in fasce, versione e sistema), con uno pseudonimo '
        + 'che cambia ogni mese: mai testi, indirizzi, titoli, nomi di file o parole, e niente di quello che c\'è dentro una pagina web.',
    }),
    elenco({
      keys: ['siti_bloccati', 'siti bloccati', 'blacklist', 'domini in blacklist', 'elenco dei siti bloccati', 'lista dei siti bloccati'],
      percorso: 'security.siteBlock.blacklist',
      allentaSe: 'togli',
      sotto: 'bloccoSiti',
      nome: 'Siti bloccati',
      aiuto: 'siti che Filo non apre',
      risk: 'Cambia l’elenco dei siti che Filo non apre. Un sito tolto si riapre da ogni strada; uno aggiunto non si apre '
        + 'più finché non scegli «Apri comunque».',
    }),
    elenco({
      keys: ['pubblicita_consentita', 'pubblicità consentita', 'siti dove la pubblicità passa', 'eccezioni della pubblicità',
        'eccezioni pubblicità', 'consenti la pubblicità', 'pubblicità su questo sito'],
      percorso: 'security.adblock.eccezioni',
      allentaSe: 'aggiungi',
      sotto: 'pubblicita',
      nome: 'Siti dove la pubblicità passa',
      aiuto: 'siti dove il blocco di pubblicità e tracker non vale; gli altri restano bloccati',
      risk: 'Cambia i siti dove Filo lascia passare pubblicità e tracker. Su un sito aggiunto annunci e script che seguono '
        + 'cosa fai si caricano; uno tolto torna bloccato.',
    }),
    elenco({
      keys: ['finestre_consentite', 'finestre consentite', 'popup consentiti', 'siti che possono aprire finestre',
        'consenti i popup', 'consenti popup', 'popup su questo sito'],
      percorso: 'security.popupConsentiti',
      allentaSe: 'aggiungi',
      sotto: 'popup',
      nome: 'Siti che possono aprire finestre',
      aiuto: 'siti dove il blocco dei popup non vale, anche per le loro pubblicità; sugli altri resta',
      risk: 'Cambia i siti che possono aprire finestre da soli, comprese le loro pubblicità. Uno tolto torna a mostrare '
        + 'l’avviso del popup bloccato.',
    }),
    riquadriNascostiDallaChat(),
  ];

  const VOCI_FIDATI = [
    elenco({
      keys: ['siti_fidati_programmi', 'siti fidati per i programmi', 'siti fidati programmi', 'siti fidati download'],
      percorso: 'security.downloads.trustedSites',
      allentaSe: 'aggiungi',
      nome: 'Siti fidati per i programmi',
      aiuto: 'siti da cui un programma scende senza chiedere',
      risk: 'Cambia i siti da cui un programma scaricato non chiede conferma: da un sito in elenco un programma scende '
        + 'e si apre senza domande.',
    }),
    // #575 — li annota Filo dopo un acquisto confermato; l'utente li vede e li toglie da qui.
    elenco({
      keys: ['venditori_usati', 'venditori già usati', 'siti dove ho comprato', 'negozi dove ho comprato', 'venditori usati'],
      percorso: 'acquistiPagina.venditori',
      allentaSe: 'aggiungi',
      nome: 'Siti dove hai già comprato con Filo',
      aiuto: 'siti dove hai già comprato con Filo: lo scontrino di un acquisto dice se il venditore è fra questi',
      risk: 'Cambia i siti che lo scontrino di un acquisto segna come venditore già usato.',
    }),
    elenco({
      keys: ['siti_fidati_cookie', 'siti fidati cookie', 'siti fidati per i cookie', 'tieni l\'accesso', 'tieni l\'accesso su',
        'tieni l\'accesso qui', 'non tenere l\'accesso', 'siti dove l\'accesso resta', 'resta connesso', 'resta connessa',
        'siti dove resto connesso', 'siti dove resto connessa', 'siti connessi', 'resta connesso su', 'resta connessa su',
        'resta connesso qui', 'non restare connesso', 'non restare connessa'],
      percorso: 'security.cookies.trustedSites',
      allentaSe: 'aggiungi',
      nome: 'Siti fidati dove Filo tiene l’accesso',
      aiuto: 'siti dove l’accesso resta anche con la privacy massima dei cookie, e i cui contenuti incorporati in '
        + 'Automatico tengono i cookie: «tieni l’accesso su X» o «resta connesso su X» è aggiungi X, «togli X dai siti '
        + 'connessi» è togli X',
      risk: 'Cambia i siti che fanno eccezione alla privacy massima dei cookie: lì i dati restano fra una visita e '
        + 'l’altra, così l’accesso resta, e il sito ti riconosce.',
    }),
    elenco({
      keys: ['siti_con_banner', 'siti con banner', 'banner visibili', 'siti dove vedo i banner', 'mostra i banner dei cookie',
        'rivedi il banner dei cookie', 'mostra il banner dei cookie', 'rifiuta i cookie in automatico qui'],
      percorso: 'security.cookies.bannerSites',
      allentaSe: 'aggiungi',
      nome: 'Siti dove vedi i banner dei cookie',
      aiuto: 'siti dove Filo non rifiuta i banner dei cookie e li lascia vedere. Per il sito aperto: «questo sito» (la scheda '
        + 'web davanti): «fammi rivedere il banner qui» è aggiungi questo sito, «torna a rifiutarli qui» è togli questo sito; '
        + 'la pagina si ricarica da sola. Per un sito solo si usa questo elenco, mai la modalità dei cookie',
      risk: 'Cambia i siti dove Filo lascia i banner dei cookie a te invece di rifiutarli da solo: lì una scelta '
        + 'sbagliata sul banner fa accettare i cookie di tracciamento.',
    }),
    elenco({
      keys: ['siti_con_accesso', 'siti con accesso', 'siti dove ho fatto l\'accesso', 'siti dove sono entrato',
        'siti dove sono entrata', 'siti dove ho un account', 'siti con account'],
      percorso: 'security.cookies.loggedSites',
      allentaSe: 'aggiungi',
      nome: 'Siti dove hai fatto l’accesso',
      aiuto: 'siti dove Filo ha visto un tuo accesso: i loro cookie restano anche nei contenuti incorporati altrove',
      risk: 'Cambia i siti i cui contenuti incorporati in altre pagine tengono i loro cookie: togliere un sito da qui '
        + 'fa durare i suoi cookie solo per la visita, aggiungerlo glieli fa tenere come a un sito dove hai fatto l’accesso.',
    }),
    elenco({
      keys: ['contenuti_incorporati_cookie', 'cookie dei contenuti incorporati', 'cookie dei riquadri', 'riquadri con i cookie', 'cookie riattivati'],
      percorso: 'security.cookies.embedSites',
      allentaSe: 'aggiungi',
      nome: 'Contenuti incorporati con i cookie riattivati',
      aiuto: 'servizi (post, video, mappe) a cui hai riattivato i cookie quando i loro contenuti dentro altri siti non si vedevano',
      risk: 'Cambia i servizi i cui contenuti incorporati in altre pagine tengono i loro cookie: aggiungerne uno lo lascia '
        + 'ricordare di te fra una visita e l’altra, toglierlo fa durare i suoi cookie solo per la visita.',
    }),
  ];

  const VOCI_FILO = [
    sitiFiloSpento(),
    sitiFidatiAvviso(),
    // #975 — non abbassa niente: cambia quale menu arriva per primo, e l'altro resta a Shift. Costo 1, come un tema.
    {
      ...elenco({
        keys: ['menu_del_sito', 'menu del sito', 'siti col menu del sito', 'menu del sito col tasto destro', 'tasto destro del sito'],
        percorso: 'menuDelSito.siti',
        nome: 'Siti dove il tasto destro apre il menu del sito',
        aiuto: 'siti col loro menu del tasto destro (Google Docs, Figma…) dove il tasto destro apre il menu del sito e quello di Filo '
          + 'resta a Shift + tasto destro; per un sito aperto: il suo nome come in TAB APERTE, o «questo sito» (la scheda web davanti)',
        risk: 'Cambia su quali siti il tasto destro apre il menu del sito invece di quello di Filo; '
          + 'il menu di Filo resta a Shift + tasto destro.',
      }),
      costo: 1,
    },
    sitiSenzaBarra(),
  ];

  global.SN_PREFERENZE_SITI = { VOCI_BLOCCHI, VOCI_FIDATI, VOCI_FILO };
})(typeof globalThis !== 'undefined' ? globalThis : self);
