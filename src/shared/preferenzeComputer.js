// Le voci di ciò che Filo fa sul computer, a parole: terminale, strumenti per sviluppatori, file di codice, schermo,
// altre applicazioni, nomi dei file scaricati, aggiornamenti. Le usa preferences.js.

(function (global) {
  'use strict';

  const { parsePrefBool, partenzaDi, durataDetta } = global.SN_PREFERENZE_COMUNI;

  function appPermesse() {
    if (!global.SN_APP_PERMESSE && typeof require === 'function') require('./appPermesse.js');
    return global.SN_APP_PERMESSE;
  }

  // Il lettore dei file (#3493): le voci stanno in un file loro.
  function lettore() {
    if (!global.SN_PREFERENZE_LETTORE && typeof require === 'function') require('./preferenzeLettore.js');
    const P = global.SN_PREFERENZE_LETTORE;
    return P ? P.setters({ parsePrefBool }) : [];
  }

  const VOCI = [
    {
      scrive: ['terminal.enabled'],
      aiuto: 'true | false',
      keys: ['modalita_terminale', 'modalità terminale', 'modalita terminale', 'terminale', 'terminal'],
      // La modalità terminale dà a Filo accesso alla shell: conferma esplicita.
      costo: 2,
      allenta: (r) => r.partial.terminal.enabled === true,
      // Le frasi su cosa chiede un comando stanno coi livelli (SN_AUTONOMIA.FRASI_TERMINALE), uguali in Preferenze.
      get risk() {
        if (!global.SN_AUTONOMIA && typeof require === 'function') require('./autonomia.js');
        const F = (global.SN_AUTONOMIA && global.SN_AUTONOMIA.FRASI_TERMINALE) || {};
        return ['Questa impostazione decide se Filo può eseguire comandi nella shell del tuo computer, cioè nel terminale.',
          'Da acceso, quello che legge parte subito.', F.normale, F.cancella,
          'Da spento, Filo non esegue nessun comando.'].filter(Boolean).join(' ');
      },
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { terminal: { enabled: b } }, label: `Modalità terminale → ${b ? 'attiva' : 'disattivata'}` };
      },
    },
    // D73 (#981): solo sui siti. Accenderli allenta una difesa, quindi costo 4 con la parola scritta (D48); spegnerli 1.
    {
      scrive: ['strumentiSviluppo.enabled'],
      aiuto: 'true | false (sui siti, F12, la scorciatoia dei browser e «Ispeziona» nel tasto destro aprono gli strumenti per sviluppatori; mai sulle pagine di Filo)',
      keys: ['strumenti_sviluppatori', 'strumenti per sviluppatori', 'strumenti sviluppatori', 'strumenti di sviluppo',
        'devtools', 'dev tools', 'ispeziona', 'console', 'f12', 'strumentisviluppo', 'strumentisviluppo.enabled'],
      costo: 2,
      allenta: (r) => r.partial.strumentiSviluppo.enabled === true,
      get risk() {
        if (!global.SN_CONST && typeof require === 'function') require('./constants.js');
        return `Accesi, sui siti i tasti dei browser e «Ispeziona» aprono la console. ${global.SN_CONST.RISCHIO_STRUMENTI_SVILUPPO}`;
      },
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { strumentiSviluppo: { enabled: b } }, label: `Strumenti per sviluppatori sui siti → ${b ? 'attivi' : 'spenti'}` };
      },
    },
    // #1435 e #3493: quelle che cambiano il sistema chiedono conferma, come gli interruttori che escono da Filo.
    ...lettore(),
    {
      scrive: ['schermo.guarda'],
      aiuto: 'true | false (Filo guarda una finestra o lo schermo quando glielo chiedi in chat)',
      keys: ['guarda_schermo', 'filo può guardare lo schermo', 'filo puo guardare lo schermo', 'guardare lo schermo',
        'guarda lo schermo', 'vedi schermo', 'vedi_schermo', 'guarda le finestre'],
      costo: 2,
      // Accenderla vuole sempre un OK, a ogni livello di autonomia: un clic, non la parola (#778). Non abbassa una
      // difesa: anche accesa, la prima occhiata a ogni finestra di un'altra app chiede.
      chiede: (r) => r.partial.schermo.guarda === true,
      stringe: (r) => r.partial.schermo.guarda === false,
      risk: 'Da accesa, quando glielo chiedi in chat Filo cattura l\'immagine di una finestra o dello schermo e la fa leggere '
        + 'a un modello che vede le immagini, insieme alla tua domanda. Quello che si vede in quella finestra arriva quindi al modello. '
        + 'La prima volta che guarda una finestra di un\'altra app, a ogni tua richiesta, ti chiede l\'OK dicendoti quale. '
        + 'Filo guarda soltanto: non clicca, non scrive e non salva l\'immagine. Da spenta, guarda solo le pagine di Filo, tranne quelle delicate come banca e posta.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { schermo: { guarda: b } }, label: `Guardare lo schermo → ${b ? 'acceso' : 'spento'}` };
      },
    },
    // #3494 — i documenti Word e LibreOffice.
    {
      scrive: ['documenti.apriQui'],
      aiuto: 'true | false (i documenti Word .docx e LibreOffice .odt si aprono in una scheda di Filo; spento, col programma del computer)',
      costo: 1,
      keys: ['documenti_word_in_filo', 'documenti word in filo', 'apri i documenti in filo', 'apri i word in filo', 'documenti.apriqui'],
      build(v) {
        const b = parsePrefBool(v);
        return b === null ? null : { partial: { documenti: { apriQui: b } }, label: `Documenti Word e LibreOffice → ${b ? 'si aprono in Filo' : 'si aprono col loro programma'}` };
      },
    },
    {
      scrive: ['documenti.apriScaricati'],
      aiuto: 'true | false (un documento Word o LibreOffice scaricato si apre da solo in Filo appena arriva)',
      costo: 1,
      keys: ['apri_documenti_scaricati', 'apri i documenti scaricati', 'documenti scaricati', 'documenti.apriscaricati'],
      build(v) {
        const b = parsePrefBool(v);
        return b === null ? null : { partial: { documenti: { apriScaricati: b } }, label: `Documenti scaricati → ${b ? 'si aprono da soli' : 'non si aprono da soli'}` };
      },
    },
    {
      scrive: ['documenti.ricordaDati'],
      aiuto: 'true | false (nei moduli Word Filo propone i dati che l\'utente ha già scritto in altri moduli; restano sul computer; per toglierne uno si va in Preferenze, «Documenti Word e LibreOffice»)',
      costo: 1,
      keys: ['ricorda_dati_moduli', 'ricorda i dati dei moduli', 'dati dei moduli', 'documenti.ricordadati'],
      build(v) {
        const b = parsePrefBool(v);
        return b === null ? null : { partial: { documenti: { ricordaDati: b } }, label: `Dati dei moduli → ${b ? 'ricordati' : 'non più ricordati'}` };
      },
    },
    {
      scrive: ['schermo.fotoAllAssistente'],
      aiuto: 'true | false (quando guardi una pagina di Filo ricevi anche la foto, non solo la descrizione di un altro modello; spenta, resta la descrizione e ogni sguardo costa un po\' meno)',
      costo: 1,
      keys: ['foto_assistente', 'foto all\'assistente', 'foto delle pagine di filo', 'l\'assistente vede la foto', 'assistente vede la foto',
        'schermo.fotoallassistente'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { schermo: { fotoAllAssistente: b } }, label: `L'assistente vede la foto delle pagine di Filo → ${b ? 'sì' : 'no'}` };
      },
    },
    {
      scrive: ['fogli.inFilo'],
      aiuto: 'true | false (fogli di calcolo e CSV si aprono come tabella in Filo; spento, col loro programma e i CSV come testo)',
      costo: 1,
      keys: ['fogli_in_filo', 'apri i fogli di calcolo in filo', 'fogli di calcolo in filo', 'fogli di calcolo', 'lettore dei fogli', 'fogli.infilo'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { fogli: { inFilo: b } }, label: `Fogli di calcolo aperti in Filo → ${b ? 'sì' : 'no'}` };
      },
    },
    {
      scrive: ['altreApp.enabled'],
      aiuto: 'true | false (accesa scarica e installa il componente con cui Filo legge e usa le altre applicazioni; spenta lo toglie)',
      keys: ['altre_applicazioni', 'filo può usare le altre applicazioni', 'filo puo usare le altre applicazioni', 'altre applicazioni',
        'usa le altre applicazioni', 'altre app', 'uso del computer', 'driver delle applicazioni', 'componente altre applicazioni'],
      // Accenderla installa un programma di terzi che legge le finestre del computer: conferma esplicita.
      costo: 2,
      nascosta: () => !(global.SN_CONST && global.SN_CONST.altreAppOfferta && global.SN_CONST.altreAppOfferta()),
      allenta: (r) => r.partial.altreApp.enabled === true,
      risk: 'Da accesa, Filo scarica da GitHub un componente esterno (Cua Driver, di trycua, circa 35-50 MB), ne controlla '
        + 'l\'impronta e lo installa nella sua cartella dei dati. Con il componente, quando glielo chiedi in chat, Filo legge le '
        + 'finestre delle altre applicazioni e ci clicca e ci scrive, un gesto alla volta: ogni gesto che cambia qualcosa ti chiede '
        + 'prima l\'OK, pagare, inviare o eliminare la parola «conferma», e password, dati della carta, terminali e impostazioni '
        + 'del sistema li lascia a te. '
        + 'Da spenta il componente si toglie e Filo non tocca le altre applicazioni.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return {
          partial: { altreApp: { enabled: b } },
          label: `Filo può usare le altre applicazioni → ${b ? 'attiva (scarico il componente: l\'avanzamento è in Preferenze)' : 'spenta (il componente si toglie)'}`,
        };
      },
    },
    // #1007 — il confine per applicazione: stringere 1, allargare una segnata «mai» 4 con la parola scritta, il resto un OK.
    {
      scrive: ['altreApp.applicazioni.*'],
      aiuto: '"<applicazione>: usa | guarda | mai | chiede", più d\'una separate da ; (usa = può guardarla e usarla, guarda = '
        + 'solo guardarla, mai = non la tocca né la vede, chiede = torna a chiedere la prima volta). Il nome come lo dice '
        + 'l\'elenco delle finestre di computer(usa)',
      keys: ['applicazioni_permesse', 'applicazioni permesse', 'permessi delle applicazioni', 'accesso alle applicazioni',
        'quali applicazioni', 'applicazioni che filo può usare', 'applicazioni che filo puo usare', 'app permesse',
        'applicazioni vietate', 'altreapp.applicazioni'],
      costo: 2,
      costoDi: (r, at) => appPermesse().costoDelPezzo(r.partial.altreApp.applicazioni, at),
      // Per l'annullo e il ripristino, che giudicano il pezzo senza passare da qui: allargare una «mai» toglie un freno.
      allenta: (r, at) => appPermesse().costoDelPezzo(r.partial.altreApp.applicazioni, at) === 4,
      nascosta: () => !(global.SN_CONST && global.SN_CONST.altreAppOfferta && global.SN_CONST.altreAppOfferta()),
      risk: 'Decide quali applicazioni del computer Filo può guardare e usare. «Può usarla»: legge le finestre e ci fa i gesti '
        + 'che chiedi, e quelli che cambiano qualcosa te li chiede prima. «Solo guardarla»: le legge e basta. «Mai»: non le legge, '
        + 'non le tocca e non le vede nell\'elenco delle finestre. Le applicazioni mai viste chiedono la prima volta.',
      build(v, attuali) {
        const P = appPermesse();
        const r = P.leggiValore(v);
        if (r.rifiuto) return { rifiuto: r.rifiuto, perModello: 'Valore: "<applicazione>: usa | guarda | mai | chiede".' };
        // L'etichetta dice le voci che si scrivono davvero: «Banca Sella» detto cambia la «Banca» già scelta.
        const partial = P.partialDi(r.voci, attuali);
        const righe = Object.entries(partial.altreApp.applicazioni).map(([n, s]) => `${n} → ${P.ETICHETTE[s].toLowerCase()}`).join(', ');
        return { partial, label: `Applicazioni che Filo può usare: ${righe}` };
      },
    },
    {
      scrive: ['nomiSensati.scaricamenti'],
      aiuto: 'true | false (nome sensato da solo ai file scaricati col nome che non dice niente)',
      keys: ['nomi_sensati_scaricamenti', 'nome sensato agli scaricamenti', 'nomi sensati', 'rinomina scaricamenti',
        'rinomina i file scaricati', 'nomi dei file scaricati', 'nomisensati'],
      // Da accesa il contenuto dei file scaricati va a un modello senza una richiesta per ciascuno: conferma.
      costo: 2,
      allenta: (r) => r.partial.nomiSensati.scaricamenti === true,
      risk: 'Da accesa, ogni file che scarichi con un nome che non dice niente («scan_00231.pdf», «IMG_2026…») '
        + 'viene letto da un modello (l\'inizio del testo o una miniatura) e rinominato con un nome che dice cosa '
        + 'contiene. L\'avviso che compare ha «Annulla». I nomi scelti da qualcuno restano com\'erano.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { nomiSensati: { scaricamenti: b } }, label: `Nome sensato ai file scaricati → ${b ? 'attivo' : 'spento'}` };
      },
    },
    {
      scrive: ['scaricamenti.riprendiDaSoli'],
      aiuto: 'true | false (un download interrotto riparte da solo; spento si ferma e aspetta «Riprova»)',
      keys: ['riprendi_download', 'riprendi da soli i download interrotti', 'riprendi i download', 'ripresa dei download',
        'riprendi gli scaricamenti', 'download interrotti', 'scaricamenti interrotti'],
      costo: 1,
      build(v) {
        const b = parsePrefBool(v);
        return b === null ? null : { partial: { scaricamenti: { riprendiDaSoli: b } }, label: `Riprendi da soli i download interrotti → ${b ? 'acceso' : 'spento'}` };
      },
    },
    {
      scrive: ['archivi.inFilo'],
      aiuto: 'true | false (apre in Filo gli archivi .zip, .7z e .rar; spento li apre il loro programma)',
      keys: ['archivi_in_filo', 'archivi in filo', 'apri gli archivi in filo', 'apri gli zip in filo', 'zip in filo'],
      costo: 1,
      build(v) {
        const b = parsePrefBool(v);
        return b === null ? null : { partial: { archivi: { inFilo: b } }, label: `Archivi aperti in Filo → ${b ? 'attivo' : 'spento'}` };
      },
    },
    {
      scrive: ['archivi.leggiDentro'],
      aiuto: 'true | false (legge sul computer i documenti dentro un archivio aperto, per cercarci e rispondere)',
      keys: ['archivi_leggi_dentro', 'leggi dentro gli archivi', 'leggi i documenti degli archivi', 'lettura degli archivi'],
      costo: 1,
      build(v) {
        const b = parsePrefBool(v);
        return b === null ? null : { partial: { archivi: { leggiDentro: b } }, label: `Lettura dei documenti dentro gli archivi → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    {
      scrive: ['aggiornamenti.automatici'],
      aiuto: 'true | false (scarica e installa da solo le versioni nuove; spento avvisa e aspetta «Installa»)',
      keys: ['aggiornamenti_automatici', 'aggiornamenti automatici', 'installa gli aggiornamenti da solo',
        'aggiornamento automatico', 'aggiornati da solo', 'aggiornamenti', 'autoupdate', 'auto update'],
      // Spento lascia aperti i problemi di sicurezza già corretti: chi lo spegne lo sa prima.
      costo: 2,
      allenta: (r) => r.partial.aggiornamenti.automatici === false,
      risk: 'Decide se Filo scarica e installa da solo le versioni nuove. Da spento, a ogni avvio controlla '
        + 'comunque e ti avvisa nella home, ma non scarica niente finché non premi «Installa». Fino ad allora '
        + 'restano aperti anche i problemi di sicurezza già corretti nelle versioni nuove.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { aggiornamenti: { automatici: b } }, label: `Installa gli aggiornamenti da solo → ${b ? 'acceso' : 'spento'}` };
      },
    },
    {
      scrive: ['aggiornamenti.installa'],
      aiuto: '"apertura" | "chiusura", o true per "in silenzio" (solo su Windows: una versione nuova di Filo già scaricata si installa la prossima volta che lo apri, con la barra di avanzamento, oppure in silenzio quando lo chiudi)',
      keys: ['installazione_aggiornamenti', 'installazione aggiornamenti', 'installazione degli aggiornamenti',
        'quando installare gli aggiornamenti', 'aggiornamenti silenziosi', 'aggiornamento silenzioso', 'aggiornamenti in silenzio',
        'installa aggiornamenti'],
      costo: 1,
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const map = {
          avvio: 'avvio', apertura: 'avvio', 'all\'apertura': 'avvio', 'all\'avvio': 'avvio', 'con la barra': 'avvio',
          visibile: 'avvio', predefinito: 'avvio', predefinita: 'avvio', 'di serie': 'avvio',
          chiusura: 'chiusura', 'alla chiusura': 'chiusura', 'quando chiudo': 'chiusura', 'in silenzio': 'chiusura',
          silenzioso: 'chiusura', silenziosa: 'chiusura', silenzio: 'chiusura',
        };
        const silenzio = parsePrefBool(v);
        const modo = map[s] || (silenzio === null ? null : (silenzio ? 'chiusura' : 'avvio'));
        if (!modo) return null;
        const A = global.SN_AGGIORNAMENTI;
        const altrove = A && A.sceltaNonVale ? A.sceltaNonVale() : null;
        if (altrove) return { rifiuto: altrove };
        return {
          partial: { aggiornamenti: { installa: modo } },
          label: `Installazione degli aggiornamenti → ${modo === 'avvio' ? 'all\'apertura, con la barra' : 'in silenzio alla chiusura'}`,
        };
      },
    },
    // #3013 — controllare più o meno spesso non cede niente e non costa: senza conferma.
    {
      scrive: ['aggiornamenti.ogniOre'],
      aiuto: () => `${global.SN_CONST.AGGIORNAMENTI_ORE.join(' | ')} (ogni quante ore Filo, finché resta aperto, controlla se c'è una versione nuova; di serie ${partenzaDi('aggiornamenti.ogniOre')})`,
      keys: ['aggiornamenti_ogni_ore', 'ogni quanto cercare aggiornamenti', 'controllo aggiornamenti', 'cerca aggiornamenti ogni',
        'cerca versioni nuove', 'frequenza aggiornamenti', 'intervallo aggiornamenti', 'controlla aggiornamenti ogni'],
      costo: 1,
      build(v) {
        const ore = global.SN_CONST.AGGIORNAMENTI_ORE;
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/^ogni\s+/, '');
        const h = /^(un'?\s*)?ora$/.test(s) ? 1 : durataDetta(s, 'h');
        if (h && h.rifiuto) return h;
        if (!ore.includes(h)) return { rifiuto: `Filo può cercare le versioni nuove ogni ${ore.join(', ')} ore: scegline uno.` };
        return { partial: { aggiornamenti: { ogniOre: h } }, label: `Cerca versioni nuove → ${h === 1 ? 'ogni ora' : `ogni ${h} ore`}` };
      },
    },
    // #4296 — quanto il computer resta fermo prima che Filo si aggiorni e si riapra da sé.
    {
      scrive: ['aggiornamenti.fermoMinuti'],
      aiuto: () => `${global.SN_CONST.AGGIORNAMENTI_FERMO_MINUTI.join(' | ')} (minuti di computer fermo prima che Filo si aggiorni da solo e si riapra com'era; di serie ${partenzaDi('aggiornamenti.fermoMinuti')})`,
      keys: ['aggiornamenti_fermo_minuti', 'aspetta che il computer sia fermo da', 'aggiornati quando sono via', 'attesa prima di aggiornarsi',
        'aggiornamento a computer fermo', 'minuti fermo aggiornamento'],
      costo: 1,
      build(v) {
        const ammessi = global.SN_CONST.AGGIORNAMENTI_FERMO_MINUTI;
        const m = durataDetta(String(v == null ? '' : v).trim(), 'min');
        if (m && m.rifiuto) return m;
        if (!ammessi.includes(m)) return { rifiuto: `Filo può aspettare che il computer sia fermo da ${ammessi.join(', ')} minuti: scegline uno.` };
        return { partial: { aggiornamenti: { fermoMinuti: m } }, label: `Si aggiorna a computer fermo → da ${m} minuti` };
      },
    },
    // Il canale (SPEC-DOMANDE.md §4.2): la scelta vale su ogni sistema, anche dove l'installazione è a mano.
    {
      scrive: ['aggiornamenti.canale'],
      aiuto: '"veloce" | "stabile", o true per "stabile" (veloce prende ogni versione di Filo appena esce, di solito una al giorno, stabile una versione a settimana, il lunedì, che non esce se c\'è un problema di sicurezza ancora aperto)',
      keys: ['canale_aggiornamenti', 'canale aggiornamenti', 'canale degli aggiornamenti', 'canale di aggiornamento',
        'canale stabile', 'canale veloce', 'aggiornamenti stabili', 'versione stabile', 'aggiornamenti settimanali',
        'quali versioni'],
      costo: 1,
      build(v, attuali, chiave) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const map = {
          veloce: 'veloce', rapido: 'veloce', subito: 'veloce', 'ogni versione': 'veloce', tutte: 'veloce', frequente: 'veloce',
          predefinito: 'veloce', 'di serie': 'veloce',
          stabile: 'stabile', settimanale: 'stabile', 'una a settimana': 'stabile', lunedì: 'stabile', lunedi: 'stabile',
          'il lunedì': 'stabile', tranquillo: 'stabile', 'meno spesso': 'stabile',
        };
        // Il sì o il no vale per il canale che la chiave nomina: «canale veloce: sì» è il veloce, «canale stabile: sì» lo stabile.
        const si = parsePrefBool(v);
        const chiedeVeloce = /veloc|rapid/.test(String(chiave == null ? '' : chiave).toLowerCase());
        const canale = map[s] || map[s.replace(/^canale /, '')] || (si === null ? null : (si !== chiedeVeloce ? 'stabile' : 'veloce'));
        if (!canale) return null;
        return {
          partial: { aggiornamenti: { canale } },
          label: `Canale degli aggiornamenti → ${canale === 'stabile' ? 'stabile, una versione il lunedì' : 'veloce, ogni versione'}`,
        };
      },
    },
    {
      scrive: ['batteriaSuggerimenti'],
      aiuto: 'true | false (nell\'app Batteria della home un modello guarda cosa consuma, l\'ora e il livello, e quando vale la pena propone come far durare di più la batteria: circa 0,01 $ al mese; spenta, durata e consumi restano e il suggerimento no)',
      costo: 1,
      keys: ['suggerimenti_batteria', 'suggerimenti della batteria', 'suggerimento della batteria', 'consigli della batteria',
        'consigli sulla batteria', 'batteriasuggerimenti'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { batteriaSuggerimenti: b }, label: `Suggerimenti dell'app Batteria → ${b ? 'attivi' : 'spenti'}` };
      },
    },
    // #4486 — l'app File della home.
    ...[
      ['attiva', 'App File', 'l\'app della home per guardare le cartelle del computer; spenta, «Mostra nella cartella» apre il programma del computer',
        ['app_file', 'app file', 'file nella home', 'cartelle in filo', 'esplora file in filo']],
      ['cercaScrivendo', 'Ricerca dei file mentre scrivi', 'nell\'app File le parole scritte nella barra cercano anche i file; spenta, vanno sempre a Filo',
        ['cerca_file_scrivendo', 'ricerca dei file mentre scrivo', 'cerca i file mentre scrivo']],
      ['miniature', 'Miniature automatiche', 'le cartelle piene di foto o video si aprono con le miniature invece dell\'elenco',
        ['miniature_automatiche', 'miniature automatiche', 'miniature delle cartelle', 'miniature nelle cartelle']],
      ['nomi', 'Proposta di un nome che si capisce', 'nell\'app File, sopra la barra, per i file con un nome che non dice niente',
        ['proponi_nomi_file', 'proposta del nome dei file', 'dagli un nome che si capisce', 'proponi i nomi dei file']],
      ['clicAllarga', 'Clic su un file nella colonna', 'nella colonna dell\'app File un clic su un file allarga l\'app a tutta scheda col file in grande; spento, lo seleziona soltanto',
        ['file_clic_allarga', 'clic su un file allarga', 'allarga file al clic', 'allarga i file con un clic']],
    ].map(([k, nome, aiuto, keys]) => ({
      scrive: [`appFile.${k}`],
      aiuto: `true | false (${aiuto})`,
      costo: 1,
      keys: [...keys, `appfile.${k.toLowerCase()}`],
      build(v) {
        const b = parsePrefBool(v);
        return b === null ? null : { partial: { appFile: { [k]: b } }, label: `${nome} → ${b ? 'sì' : 'no'}` };
      },
    })),
  ];

  const VOCI_SHELL = [
    {
      scrive: ['terminal.shell'],
      aiuto: (ctx) => ctx.shellPref,
      keys: ['shell_terminale', 'shell terminale', 'shell'],
      costo: 2,
      risk: 'Sceglie quale shell usa Filo per eseguire i comandi del terminale (su Windows '
        + 'PowerShell, Prompt dei comandi o Bash; su Mac e Linux sh o Bash). Cambia come '
        + 'vengono interpretati i comandi che Filo lancia.',
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        // 'sh' e 'zsh' sono i nomi che ha senso pronunciare su Mac e Linux, dove powershell e cmd
        // non esistono: il main ricade comunque su /bin/sh, ma la richiesta per nome deve arrivare.
        const map = {
          powershell: 'powershell', ps: 'powershell',
          cmd: 'cmd', 'prompt dei comandi': 'cmd', prompt: 'cmd',
          bash: 'bash', wsl: 'bash',
          sh: 'sh', zsh: 'sh', 'shell di sistema': 'sh',
        };
        const shell = map[s];
        if (!shell) return null;
        return { partial: { terminal: { shell } }, label: `Shell del terminale → ${shell}` };
      },
    },
  ];

  global.SN_PREFERENZE_COMPUTER = { VOCI, VOCI_SHELL };
})(typeof globalThis !== 'undefined' ? globalThis : self);
