// Le voci delle schede, a parole: archiviazione, colore, anteprima, Control+Tab. Stanno in gruppi separati perché
// preferences.js, che le usa, tiene l'ordine: una chiave vaga («schede») resta di chi la prendeva prima.

(function (global) {
  'use strict';

  const {
    parsePrefBool, parseItalianNumber, cifre, delCodice, partenzaDi, ritorno, durataDetta, msDaTesto,
  } = global.SN_PREFERENZE_COMUNI;

  // I sei parametri del colore delle tab, uno per uno come nella pagina (#949). Range e nomi li dà tabColor.js.
  function metaColoreTab(chiave) {
    const TC = global.SN_TAB_COLOR;
    return TC && Array.isArray(TC.IDENTITY_PARAM_META) ? TC.IDENTITY_PARAM_META.find((m) => m.key === chiave) : null;
  }
  const PARAMETRI_COLORE_TAB = ['saturazione_tab', 'luminosita_tab', 'opacita_tab', 'soglia_saturazione', 'peso_centralita', 'bucket_tinta'];
  function parametroColoreTab(chiave) {
    return {
      costo: 1,
      keys: [chiave, chiave.replace(/_/g, ' '), `${chiave.replace(/_/g, ' ')} delle tab`],
      scrive: [`tabColor.${chiave}`],
      aiuto: () => {
        const m = metaColoreTab(chiave);
        return m ? `numero ${m.min}-${m.max} (${m.label.toLowerCase()} del colore delle tab, predefinito ${partenzaDi(`tabColor.${chiave}`)})` : 'numero';
      },
      build(v) {
        const m = metaColoreTab(chiave);
        if (!m) return null;
        const s = String(v == null ? '' : v).trim().toLowerCase();
        let n = parseItalianNumber(s);
        if (!Number.isFinite(n)) return null;
        if (n < m.min || n > m.max) return { rifiuto: `${m.label.toLowerCase()} va da ${m.min} a ${m.max}, e ${s} è fuori` };
        if (m.step >= 1) n = Math.round(n);
        return { partial: { tabColor: { [chiave]: n } }, label: `Colore delle tab, ${m.label.toLowerCase()} → ${String(n).replace('.', ',')}` };
      },
    };
  }

  // L'attesa della prima carta d'anteprima (#430.1). Un numero senza unità sotto 4 è in secondi: il tetto è 3.000 ms.
  function ritardoAnteprima(v) {
    const s = String(v == null ? '' : v).trim().toLowerCase();
    const n = ['subito', 'zero', 'niente', 'nessuna', 'senza attesa', 'immediata'].includes(s) ? 0 : msDaTesto(v, 4);
    if (n == null || n.rifiuto) return n;
    const [min, max] = global.SN_CONST.ANTEPRIMA_SCHEDE_LIMITI.ritardoMs;
    if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
    return { partial: { tabPreview: { ritardoMs: n } }, label: `Attesa dell'anteprima delle schede → ${cifre(n)} ms` };
  }

  // Control+Tab (#2376): il modo, a parole o col suo nome; un sì/no accende quello di partenza o lo spegne. Un «sì» con la
  // partenza spenta dall'owner lo accende lo stesso.
  const MODI_CTRL_TAB = {
    recenti: 'recenti', recente: 'recenti', 'uso recente': 'recenti', 'per uso recente': 'recenti', 'come alt tab': 'recenti',
    'usata prima': 'recenti', 'ultima usata': 'recenti', mru: 'recenti',
    barra: 'barra', 'ordine della barra': 'barra', ordine: 'barra', 'scheda dopo': 'barra', 'come chrome': 'barra', posizione: 'barra',
    spento: 'spento', spenta: 'spento', niente: 'spento', disattivato: 'spento', off: 'spento',
  };
  const NOMI_CTRL_TAB = { recenti: 'la scheda usata prima', barra: 'la scheda dopo nella barra', spento: 'spento' };
  function modoCtrlTab(v) {
    const s = String(v == null ? '' : v).trim().toLowerCase();
    let modo = MODI_CTRL_TAB[s];
    if (!modo) {
      const b = parsePrefBool(v);
      if (b === null) return null;
      modo = b ? [partenzaDi('ctrlTab.modo'), delCodice('ctrlTab.modo')].find((x) => x !== 'spento') : 'spento';
    }
    return { partial: { ctrlTab: { modo } }, label: `Il tasto che cambia scheda → ${NOMI_CTRL_TAB[modo]}` };
  }

  function modoScriviFila(v) {
    const s = String(v == null ? '' : v).trim().toLowerCase();
    let modo = { puntatore: 'puntatore', mouse: 'puntatore', 'basta il puntatore': 'puntatore', clic: 'clic', click: 'clic',
      'dopo un clic': 'clic', 'solo dopo un clic': 'clic', spento: 'spento', spenta: 'spento', niente: 'spento' }[s];
    if (!modo) {
      const b = parsePrefBool(v);
      if (b === null) return null;
      modo = b ? [partenzaDi('scriviNellaFila'), delCodice('scriviNellaFila')].find((x) => x !== 'spento') : 'spento';
    }
    const detto = { puntatore: 'basta il puntatore', clic: 'dopo un clic', spento: 'spento' }[modo];
    return { partial: { scriviNellaFila: modo }, label: `Scrivere accanto al «+» → ${detto}` };
  }

  // Le voci della barra che si apre scrivendo (#4303); l'elenco dei siti sta in preferenzeSiti.js.
  function pausaScriviOvunque(v) {
    const s = String(v == null ? '' : v).trim().toLowerCase();
    const n = ['subito', 'zero', 'niente', 'nessuna', 'senza pausa'].includes(s) ? 0 : msDaTesto(v, 11);
    if (n == null || n.rifiuto) return n;
    const [min, max] = global.SN_SCRIVI_OVUNQUE.LIMITI.pausaMs;
    if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
    return { partial: { scriviOvunque: { pausaMs: n } }, label: `Pausa prima che la barra si apra dove il sito usa i tasti → ${cifre(n)} ms` };
  }

  function attesaElencoRecenti(v) {
    const s = String(v == null ? '' : v).trim().toLowerCase();
    const n = ['subito', 'zero', 'niente', 'nessuna', 'senza attesa', 'immediata'].includes(s) ? 0 : msDaTesto(v, 3);
    if (n == null || n.rifiuto) return n;
    const [min, max] = global.SN_CONST.CTRL_TAB_LIMITI.elencoMs;
    if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
    return { partial: { ctrlTab: { elencoMs: n } }, label: `Attesa dell'elenco delle schede recenti → ${cifre(n)} ms` };
  }

  const VOCI_ARCHIVIO = [
    {
      scrive: ['autoArchive.enabled'],
      aiuto: 'true | false (riordino e archiviazione automatici delle schede)',
      costo: 1,
      keys: ['archiviazione_automatica', 'archiviazione automatica', 'gestione automatica delle schede', 'gestione automatica schede', 'autoarchive', 'archiviazione', 'archivia automaticamente'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { autoArchive: { enabled: b } }, label: `Archiviazione automatica → ${b ? 'attiva' : 'disattivata'}` };
      },
    },
    {
      scrive: ['autoArchive.onClose'],
      aiuto: 'true | false (riordina anche alla riapertura di Filo)',
      costo: 1,
      keys: ['archivia_alla_riapertura', 'riordina alla riapertura', 'archivia alla riapertura', 'autoarchiveonclose'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { autoArchive: { onClose: b } }, label: `Riordino alla riapertura → ${b ? 'attivo' : 'disattivato'}` };
      },
    },
    {
      scrive: ['autoArchive.idleHours'],
      aiuto: 'numero 1-168 (dopo quante ore di inattività archiviare)',
      costo: 1,
      keys: ['ore_inattivita', 'ore inattivita', 'ore di inattivita', 'ore_inattivita_archivio', 'idlehours', 'ore inattività'],
      build(v) {
        // La pagina tiene ore intere: si arrotonda all'ora, e fuori da 1-168 è un rifiuto col numero, mai un taglio.
        let n = durataDetta(v, 'h');
        if (n == null || n.rifiuto) return n;
        n = Math.round(n);
        if (n < 1 || n > 168) return { rifiuto: `le ore di inattività vanno da 1 a 168, e ${cifre(n)} è fuori` };
        return { partial: { autoArchive: { idleHours: n } }, label: `Archivia dopo ${n} ${n === 1 ? 'ora' : 'ore'} di inattività` };
      },
    },
  ];

  const VOCI_INATTIVO = [
    {
      scrive: ['autoArchive.onIdle'],
      aiuto: 'true | false (archivia quando Filo resta inattivo)',
      costo: 1,
      keys: ['archivia_se_inattivo', 'archivia quando inattivo', 'archiviazione su inattivita', 'archivia se inattivo', 'archiviazione inattivita'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { autoArchive: { onIdle: b } }, label: `Archivia quando inattivo → ${b ? 'attivo' : 'disattivato'}` };
      },
    },
  ];

  const VOCI_COLORE = [
    // ── Colore identità delle tab — cosmetico, reversibile → costo 1 ──
    // Mappa le richieste verbali ("voglio colori più vivaci nelle tab", "rendile
    // più neutre", "niente colore", "Poste è verde non gialla") sui sei parametri
    // di src/shared/tabColor.js. I valori sono preset ASSOLUTI (non delta: il
    // setter non vede lo stato corrente), così il risultato è deterministico e
    // l'utente vede subito cambiare il colore delle tab. Il merge in storage è
    // profondo su `tabColor`, quindi un preset parziale lascia intatti gli altri
    // parametri. La regolazione fine dei singoli numeri sta nelle Preferenze.
    {
      scrive: PARAMETRI_COLORE_TAB.map((k) => `tabColor.${k}`),
      tornaDetto: 'Colore delle tab → la partenza', // sei valori in fila non si leggono
      aiuto: '"più vivaci" | "più neutre" | "nessuno" | "più preciso" | "predefinito" (colore identità delle tab: "vivaci"=tinte accese, "neutre"=tinte spente, "nessuno"=tab senza colore, "più preciso"=estrai meglio quando la tab prende il colore sbagliato, "predefinito"=ripristina; i sei valori uno per uno hanno le loro chiavi qui sotto)',
      costo: 1,
      keys: ['colore_tab', 'colore delle tab', 'colore tab', 'colori tab', 'colori delle tab',
        'colore schede', 'colori schede', 'tinta tab', 'tinta delle tab', 'vivacita tab', 'vivacità tab'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        if (!s) return null;
        if (/(nessun|niente|senza colore|togli|spegn|spent|via il colore|incolore|0)/.test(s)) {
          return { partial: { tabColor: { opacita_tab: 0 } }, label: 'Colore delle tab → nessuno' };
        }
        if (/(vivac|vivid|acces|caric|forte|forti|intens|brillant|sgargian|più colore|piu colore|più colorat|piu colorat)/.test(s)) {
          return { partial: { tabColor: { saturazione_tab: 1, opacita_tab: 0.9 } }, label: 'Colore delle tab → più vivace' };
        }
        if (/(neutr|spent|tenu|delicat|sobri|smorzat|pastell|meno colore|meno colorat|legger)/.test(s)) {
          return { partial: { tabColor: { saturazione_tab: 0.5, opacita_tab: 0.35 } }, label: 'Colore delle tab → più neutro' };
        }
        if (/(precis|sensibil|sbagliat|corregg|verde non gial|tinta giust|esatt|migliora estr)/.test(s)) {
          return { partial: { tabColor: { soglia_saturazione: 0.4, peso_centralita: 7 } }, label: 'Colore delle tab → estrazione più precisa' };
        }
        if (/(default|predefinit|di serie|partenza|normal|standard|ripristin|reset|original)/.test(s)) return ritorno(this.scrive, this.tornaDetto);
        return null;
      },
    },
  ];

  const VOCI_ANTEPRIMA = [
    // ── Anteprima delle schede (#430) — reversibile, innocua → costo 1 ──
    {
      scrive: ['tabPreview.enabled', 'tabPreview.size'],
      aiuto: 'true | false | "piccola" | "media" | "grande" (carta con l\'anteprima di una scheda al passaggio del mouse sulla barra)',
      costo: 1,
      keys: ['anteprima_schede', 'anteprima delle schede', 'anteprima schede', 'anteprima delle tab', 'anteprima tab', 'tabpreview'],
      // In fondo all'elenco: una chiave vaga («tab», «schede») resta di chi la prendeva prima.
      // Un sì/no la accende o la spegne; una misura la accende a quella misura.
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const MISURE = { piccola: 'piccola', piccole: 'piccola', 'più piccola': 'piccola', small: 'piccola',
          media: 'media', normale: 'media', medie: 'media', medium: 'media',
          grande: 'grande', grandi: 'grande', 'più grande': 'grande', large: 'grande' };
        if (MISURE[s]) {
          const size = MISURE[s];
          return { partial: { tabPreview: { enabled: true, size } }, label: `Anteprima delle schede → ${size}` };
        }
        // «300 ms», «mezzo secondo» detti alla voce generale sono l'attesa, non un sì/no («0» la spegnerebbe).
        if (/\d/.test(s) && /\bms\b|millisecond|\bs(ec|econd[oi])?\b/.test(s)) return ritardoAnteprima(v);
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { tabPreview: { enabled: b } }, label: `Anteprima delle schede → ${b ? 'accesa' : 'spenta'}` };
      },
    },
    {
      scrive: ['tabPreview.ritardoMs'],
      costo: 1,
      aiuto: 'millisecondi 0-3000 (quanto aspetta la prima carta d\'anteprima di una scheda prima di comparire; 0 = subito)',
      keys: ['ritardo_anteprima', 'ritardo anteprima', 'ritardo dell\'anteprima', 'ritardo anteprima delle schede',
        'ritardo dell\'anteprima delle schede', 'attesa anteprima', 'attesa dell\'anteprima', 'attesa anteprima delle schede',
        'attesa dell\'anteprima delle schede', 'attesa della carta dell\'anteprima', 'tabpreview delay'],
      build: (v) => ritardoAnteprima(v),
    },

    // ── Scrivere accanto al «+» (#4023) — reversibile, innocua → costo 1 ──
    {
      scrive: ['scriviNellaFila'],
      costo: 1,
      aiuto: '"puntatore" (col mouse sul «+» o nello spazio vuoto alla sua destra, ciò che si batte compare lì e Invio apre una scheda nuova) | "clic" (solo dopo un clic in quello spazio) | "spento"',
      keys: ['scrivi_nella_fila', 'scrivi nella fila', 'scrivinellafila', 'scrivere accanto al +', 'scrivere accanto al più', 'scrivere nella fila delle schede',
        'scrivere nello spazio accanto al +', 'scrittura accanto alle schede'],
      build: (v) => modoScriviFila(v),
    },

    // ── La barra che si apre scrivendo (#4303) — reversibile, innocua → costo 1 ──
    {
      scrive: ['scriviOvunque.acceso'],
      costo: 1,
      aiuto: 'true | false (chi scrive fuori da una casella, su un sito o una pagina di Filo, vede comparire in basso la barra per '
        + 'chiedere a Filo; per un sito solo si usa siti_senza_barra)',
      keys: ['scrivi_ovunque', 'scrivi ovunque', 'scriviovunque', 'scrivi ovunque per chiedere a filo', 'barra quando scrivo',
        'barra che si apre quando scrivo', 'barra che si apre scrivendo', 'barra che compare quando scrivo', 'scriviovunque.acceso'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { scriviOvunque: { acceso: b } }, label: `Barra che si apre scrivendo → ${b ? 'attiva' : 'disattivata'}` };
      },
    },
    {
      scrive: ['scriviOvunque.pausaMs'],
      costo: 1,
      aiuto: 'millisecondi 0-10000 (su un sito che usa i tasti, quanto stare senza scrivere perché la barra possa di nuovo comparire)',
      keys: ['pausa_scrivi_ovunque', 'pausa scrivi ovunque', 'pausa della barra che si apre scrivendo', 'scriviovunque.pausams'],
      build: (v) => pausaScriviOvunque(v),
    },

    // ── Control+Tab (#2376) — reversibile, innocua → costo 1 ──
    {
      scrive: ['ctrlTab.modo'],
      costo: 1,
      aiuto: '"recenti" (Control e Tab tornano alla scheda usata prima; tenendo Control si sceglie fra le recenti, come Alt e Tab nel sistema) | "barra" (la scheda dopo nella barra, come Control e PagGiù) | "spento" (il tasto resta ai siti)',
      keys: ['ctrl_tab', 'ctrl+tab', 'ctrl tab', 'ctrltab', 'ctrltab.modo', 'control+tab', 'control tab', 'tasto per cambiare scheda',
        'cambio scheda da tastiera', 'scorciatoia per cambiare scheda'],
      build: (v) => modoCtrlTab(v),
    },
    {
      scrive: ['ctrlTab.elencoMs'],
      costo: 1,
      aiuto: 'millisecondi 0-2000 (quanto tenere premuto Control dopo il primo Tab perché compaia l\'elenco delle schede recenti; al secondo Tab compare subito)',
      keys: ['attesa_elenco_recenti', 'attesa elenco recenti', 'attesa dell\'elenco delle schede recenti', 'ritardo elenco recenti',
        'ctrltab.elencoms', 'attesa ctrl tab', 'ritardo ctrl tab'],
      build: (v) => attesaElencoRecenti(v),
    },
    {
      scrive: ['schedeAperte.leggere'],
      aiuto: 'true | false (Filo legge e guida le schede aperte, la posta di Gmail compresa)',
      keys: ['leggere_schede', 'leggere le schede', 'leggere le schede aperte', 'leggi le schede', 'lettura delle schede',
        'lettura schede', 'schede aperte', 'filo può leggere le schede aperte', 'leggere la posta dalla scheda'],
      // Da acceso Filo legge le pagine dove l'utente è già entrato: riaccenderla abbassa una difesa.
      costo: 2,
      allenta: (r) => r.partial.schedeAperte.leggere === true,
      risk: 'Da accesa, Filo può leggere il testo delle schede che hai aperto (la posta di Gmail compresa, dove hai '
        + 'già fatto l\'accesso), cliccarci e scrivere nei campi, per esempio una bozza che poi invii tu. '
        + 'Quello che legge da una pagina lo tratta come scritto da altri. Da spenta, dalla chat non legge nessuna scheda e non ci lavora dentro.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { schedeAperte: { leggere: b } }, label: `Lettura delle schede aperte → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    {
      scrive: ['posta.sottofondo'],
      aiuto: 'true | false (Filo legge da solo le mail nuove di Gmail, ne tiene un riassunto e avvisa nella home; spenta, la posta la legge solo quando glielo chiedi)',
      keys: ['posta_in_sottofondo', 'posta in sottofondo', 'leggere la posta in sottofondo', 'lettura della posta in sottofondo', 'filo legge la posta in sottofondo',
        'leggere la posta da solo', 'avvisi della posta', 'posta.sottofondo'],
      // Da accesa ogni mail nuova va a un modello senza che l'utente lo chieda.
      costo: 2,
      allenta: (r) => r.partial.posta.sottofondo === true,
      risk: 'Da accesa, Filo apre da solo le mail nuove della tua Gmail, le fa leggere a un modello e ne tiene un riassunto sul tuo computer. '
        + 'Non risponde e non fa niente di ciò che chiedono: al massimo te lo propone.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { posta: { sottofondo: b } }, label: `Lettura della posta in sottofondo → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    {
      scrive: ['posta.parallelo'],
      costo: 1,
      aiuto: () => `numero ${global.SN_CONST.POSTA_LIMITI.parallelo.join('-')} (quante mail Filo legge insieme in sottofondo)`,
      keys: ['mail_insieme', 'mail lette insieme', 'mail in parallelo', 'posta.parallelo'],
      build(v) {
        const n = parseItalianNumber(v);
        if (!Number.isFinite(n)) return null;
        const [min, max] = global.SN_CONST.POSTA_LIMITI.parallelo;
        if (n < min || n > max) return { rifiuto: `${cifre(n)} è fuori dai limiti: da ${min} a ${max}` };
        return { partial: { posta: { parallelo: Math.round(n) } }, label: `Mail lette insieme in sottofondo → ${Math.round(n)}` };
      },
    },
  ];

  // ── #949: le voci che mancavano. In fondo, così una chiave vaga resta di chi la prendeva prima ──
  const VOCI_PARAMETRI_COLORE = [
    ...PARAMETRI_COLORE_TAB.map(parametroColoreTab),
  ];

  global.SN_PREFERENZE_SCHEDE = {
    VOCI_ARCHIVIO, VOCI_INATTIVO, VOCI_COLORE, VOCI_ANTEPRIMA, VOCI_PARAMETRI_COLORE, PARAMETRI_COLORE_TAB,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
