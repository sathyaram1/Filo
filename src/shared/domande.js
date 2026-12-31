// Domande all'owner (SPEC-DOMANDE.md §3): tipi d'azione come dati, validazione coi tetti, etichette e ordine.
// PURO e unico: lo incorpora il server (bake-shared), lo usano la Gestione e scripts/domanda.mjs.
// Un'etichetta nasce solo da tipo, parametri e riferimenti del server, mai dal testo di chi chiede (§3.3).

(function (global) {
  'use strict';

  const PRIORITA = Object.freeze(['bloccante', 'importante', 'quando_puoi']);
  // `in_smistamento`: il compito «Gestisci la domanda» (§3.5) la sta smistando o riscrivendo, prima che arrivi all'owner.
  const STATI = Object.freeze(['in_smistamento', 'aperta', 'in_lavorazione', 'chiusa', 'superata']);
  const SCHEDE = Object.freeze(['da_rispondere', 'in_smistamento', 'in_lavorazione', 'risposte_automatiche', 'archivio']);
  const FIDUCIA = Object.freeze(['fidato', 'non_fidato']);
  const ORIGINI = Object.freeze(['feedback', 'ramo', 'compito', 'domanda', 'locale', 'server']);
  const COLLEGAMENTI = Object.freeze(['feedback', 'ramo', 'domanda']);

  // Tetti in caratteri, la conversazione in byte del chiaro: oltre si rifiuta col numero, mai un taglio (CLAUDE.md § Limiti).
  const TESTO_TURNO = 10000;
  const TETTI = Object.freeze({
    titolo: 200,
    contesto: 6000,
    problema: 6000,
    opzioni: 8,
    testoOpzione: 600,
    pro: 2000,
    contro: 2000,
    perche: 3000,
    notePerAgenti: 30000,
    gruppo: 100,
    collegamenti: 20,
    idCollegamento: 200,
    testoTurno: TESTO_TURNO,
    // Le parole d'agente che il server chiude in un turno con una cornice sua (doppione, Ricevuti, risposta col
    // principio): alla cornice restano 500 caratteri, così il tetto dichiarato è quello che vale (#2783.2).
    paroleNelTurno: TESTO_TURNO - 500,
    conversazioneByte: 300 * 1024,
    aperteBiglietto: 20,
    principio: 2000,
    proposta: 6000,
    // La forma (§3.1): il titolo dice di cosa si parla, e un'opzione sola non è una domanda.
    paroleTitolo: 10,
    opzioniMinime: 2,
    // Un «da fare» (#2229): «Fatto», e facoltativo «Non lo faccio».
    opzioniDaFare: 2,
    // La guida «Cosa deve fare lei» (#1972).
    passi: 40,
    testoPasso: 1000,
    linkPasso: 2000,
  });

  // I campi del compito che smista (§3.5), per lo strumento e per il server. Il `testo` del guasto apre un feedback,
  // quello delle altre operazioni sta nel turno della domanda.
  const TETTI_SMISTAMENTO = Object.freeze({ chiave: 300, titolo: 200, resoconto: 1000, testo: 20000 });
  // Il perché di `consiglio` (una risposta fuori dall'elenco del § 3.1, #3412) è la riga sola che legge l'owner.
  function tettoTestoSmistamento(op) {
    if (op === 'consiglio') return FORMA_OWNER.caratteriRiga;
    return op === 'guasto' ? TETTI_SMISTAMENTO.testo : TETTI.paroleNelTurno;
  }

  // Cosa resta all'owner anche con un principio già scritto o su un rilievo (#3478, D-339): il resto passa dal
  // manutentore. Lo dichiara chi smista, e il valore è da elenco perché lo legge anche il manutentore.
  const TOCCA_OWNER = Object.freeze({
    dati: 'dati degli utenti', sicurezza: 'sicurezza', gusto: 'gusto e aspetto', prodotto: 'direzione del prodotto', spesa: 'una spesa in denaro',
  });
  // Perché il manutentore non può ricevere una domanda, che allora resta all'owner (#3478). Le decide il server.
  const NIENTE_MANUTENTORE = Object.freeze({
    spento: 'il manutentore è spento',
    da_fare: 'è un «da fare»',
    senza_lavoro: 'non sta su un lavoro aperto',
    del_server: 'l’ha scritta il server, e la risposta spetta all’owner',
    del_manutentore: 'l’ha aperta il manutentore',
    riservata: 'è riservata',
    non_fidata: 'il testo o il lavoro non sono fidati',
    consenso: 'un’opzione la applica solo l’owner',
    ricevuti: 'il lavoro aspetta l’owner nei Ricevuti',
    gia_fermo: 'il lavoro è già fermo per il manutentore',
  });

  // `da_fare`: un passo che solo l'owner può fare, nella stessa lista delle domande (#2229). Assente = da decidere.
  const TIPI_DOMANDA = Object.freeze(['da_decidere', 'da_fare']);
  // Il nome del pulsante di un «da fare» lo dà la posizione dell'opzione, mai il testo di chi chiede (§3.3).
  const PULSANTI_DA_FARE = Object.freeze(['Fatto', 'Non lo faccio']);

  // La forma che il compito «Gestisci la domanda» dà a ciò che pubblica per l'owner (§3.5). Una riga sono
  // `caratteriRiga` caratteri, un a capo ne apre un'altra.
  const FORMA_OWNER = Object.freeze({
    opzioniMassime: 4,
    righeContesto: 5,
    righeProblema: 3,
    righeOpzione: 1,
    righePerche: 1,
    caratteriRiga: 140,
  });

  // Le chiavi che un'azione `automazione` può scrivere: solo booleani già in Automazioni. `spegne`: il vero spegne.
  const CHIAVI_AUTOMAZIONE = Object.freeze({
    'routine.enabled': Object.freeze({ nome: 'Routine', spegne: false }),
    'routine.accountAOff': Object.freeze({ nome: 'Routine dell’account A', spegne: true }),
    'routine.accountBOff': Object.freeze({ nome: 'Routine dell’account B', spegne: true }),
    // Accenderlo da una risposta lo fa ripartire subito anche se è fermo su un guasto suo (SPEC-MANUTENTORE § 7).
    'routine.manutentoreAcceso': Object.freeze({ nome: 'Manutentore', spegne: false }),
  });

  // Le manopole dei posti che un'azione `manopola` può scrivere (#3147 § 8): nome e unità per il pulsante. I limiti
  // di ogni valore li tiene il server (wallet/limite.js MANOPOLE), che rifiuta un valore fuori.
  const CHIAVI_MANOPOLA = Object.freeze({
    limiteSettimanaleUsd: Object.freeze({ nome: 'Limite settimanale', unita: ' $' }),
    postiMassimi: Object.freeze({ nome: 'Posti massimi', unita: '' }),
    sogliaLeggeraPct: Object.freeze({ nome: 'Soglia della modalità leggera', unita: '%' }),
    giorniPostoAttivo: Object.freeze({ nome: 'Giorni per contare un posto attivo', unita: '' }),
    giorniPostoMaiUsato: Object.freeze({ nome: 'Giorni per un posto mai usato', unita: '' }),
    postiNuoviPerRete: Object.freeze({ nome: 'Posti nuovi per rete a settimana', unita: '' }),
    sogliaFrenoComunePct: Object.freeze({ nome: 'Soglia del freno comune', unita: '%' }),
    invitesMaxUses: Object.freeze({ nome: 'Persone per link', unita: '' }),
    moltiplicatore: Object.freeze({ nome: 'Moltiplicatore del limite', unita: '' }),
    margineFinitoUsd: Object.freeze({ nome: 'Margine del credito finito', unita: ' $' }),
  });

  const FEEDBACK_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
  // Chi conosce il feedback solo per numero lo scrive col cancelletto («#1736», «#831.2»): il server lo traduce
  // nell'id all'ingresso (traduciNumeri), quindi una domanda salvata porta sempre l'id. Senza cancelletto è un id.
  // La forma del numero è una sola, quella delle attese (#2229.3): '' se non è un numero.
  function numeroScritto(v) {
    if (typeof v !== 'string' || v.charAt(0) !== '#' || !global.SN_FB_ATTESE) return '';
    return global.SN_FB_ATTESE.normalizzaNumero(v);
  }
  const PARAMETRI = Object.freeze({
    feedbackId: (v) => typeof v === 'string' && (FEEDBACK_ID_RE.test(v) || !!numeroScritto(v)),
    valorePriorita: (v) => Number.isInteger(v) && v >= 0 && v <= 3,
    chiave: (v) => typeof v === 'string' && Object.prototype.hasOwnProperty.call(CHIAVI_AUTOMAZIONE, v),
    valoreBooleano: (v) => typeof v === 'boolean',
    chiaveManopola: (v) => typeof v === 'string' && Object.prototype.hasOwnProperty.call(CHIAVI_MANOPOLA, v),
    valoreManopola: (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e6,
    // La forma soltanto: operazioni dell'elenco chiuso e triade le controlla il server prima di approvare (ambiti.js).
    nomeAmbito: (v) => typeof v === 'string' && /^[a-z][a-z_]{2,30}$/.test(v),
    operazioniAmbito: (v) => Array.isArray(v) && v.length >= 1 && v.length <= 30 && v.every((o) => typeof o === 'string' && /^[a-z_]{1,30}(\.[a-z_]{1,30})?$/.test(o)),
    testoAmbito: (v) => typeof v === 'string' && v.trim().length >= 1 && v.length <= 1000,
    // Il numero nella forma che scrivono le attese («1959», «663.2»): senza SN_FB_ATTESE caricato non passa niente.
    numeroFeedback: (v) => typeof v === 'string' && v !== '' && !!global.SN_FB_ATTESE && global.SN_FB_ATTESE.normalizzaNumero(v) === v,
  });

  // `bulk`: ammessa in «applica il consiglio» su più domande. `consenso`: vale solo da un gesto dell'owner nella finestra.
  function tipo(parametri, flag) {
    return Object.freeze(Object.assign({ parametri: Object.freeze(parametri) }, flag));
  }
  const TIPI = Object.freeze({
    riprendi: tipo({ feedbackId: 'feedbackId' }, { bulk: true, consenso: false, attivo: true }),
    priorita: tipo({ feedbackId: 'feedbackId', valore: 'valorePriorita' }, { bulk: true, consenso: false, attivo: true }),
    archivia: tipo({ feedbackId: 'feedbackId' }, { bulk: true, consenso: false, attivo: true }),
    // `aspetta` per numero: chi applica conosce il feedback atteso dalle parole dell'owner; esistenza e giri li controlla il server.
    attendi: tipo({ feedbackId: 'feedbackId', aspetta: 'numeroFeedback' }, { bulk: true, consenso: false, attivo: true }),
    automazione: tipo({ chiave: 'chiave', valore: 'valoreBooleano' }, { bulk: false, consenso: false, attivo: true }),
    manopola: tipo({ chiave: 'chiaveManopola', valore: 'valoreManopola' }, { bulk: false, consenso: false, attivo: true }),
    ambito: tipo({ nome: 'nomeAmbito', operazioni: 'operazioniAmbito', nonPuo: 'testoAmbito' }, { bulk: false, consenso: true, attivo: true }),
    esperimento: tipo({}, { bulk: false, consenso: true, attivo: false }),
    compito: tipo({}, { bulk: true, consenso: false, attivo: true }),
    // Il sì alla migrazione della fila (SPEC-FILA § 4, #3043): solo dal gesto dell'owner; i lotti li lancia il manutentore.
    migrazione_fila: tipo({}, { bulk: false, consenso: true, attivo: true }),
    // Solo in un «da fare» senza lavoro da riprendere: la risposta chiude la domanda e basta (#2229).
    nessuna: tipo({}, { bulk: false, consenso: false, attivo: true }),
  });

  const ha = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isOggetto = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const no = (errore, dettaglio, extra) => Object.assign({ ok: false, errore, dettaglio }, extra || {});

  /** L'azione normalizzata (solo tipo e i suoi parametri), o il rifiuto: un parametro in più non si ignora. */
  function validaAzione(azione) {
    if (!isOggetto(azione) || typeof azione.tipo !== 'string' || !ha(TIPI, azione.tipo)) {
      const t = isOggetto(azione) && typeof azione.tipo === 'string' ? azione.tipo.slice(0, 40) : '';
      return no('tipo_sconosciuto', `tipo d'azione ${t ? `«${t}» ` : ''}sconosciuto: i tipi sono ${Object.keys(TIPI).join(', ')}`);
    }
    const spec = TIPI[azione.tipo];
    if (!spec.attivo) return no('tipo_non_attivo', `il tipo «${azione.tipo}» non si può ancora applicare`);
    const inPiu = Object.keys(azione).filter((k) => k !== 'tipo' && !ha(spec.parametri, k));
    if (inPiu.length) return no('parametri_non_validi', `«${azione.tipo}» non ha i parametri ${inPiu.map((k) => `«${k.slice(0, 40)}»`).join(', ')}`);
    const out = { tipo: azione.tipo };
    for (const [nome, forma] of Object.entries(spec.parametri)) {
      if (!PARAMETRI[forma](azione[nome])) return no('parametri_non_validi', `«${azione.tipo}»: il parametro «${nome}» manca o non è valido`);
      out[nome] = azione[nome];
    }
    return { ok: true, azione: out };
  }

  function lunghezzaOk(valore, campo, massimo) {
    if (valore.length <= massimo) return null;
    return no('campo_troppo_lungo', `«${campo}» è lungo ${valore.length} caratteri, il massimo è ${massimo}: accorcialo e rimanda la domanda`,
      { campo, lunghezza: valore.length, massimo });
  }

  function testoFacoltativo(input, campo, massimo) {
    if (!ha(input, campo) || input[campo] == null) return { ok: true, valore: '' };
    if (typeof input[campo] !== 'string') return no('domanda_non_valida', `«${campo}» deve essere un testo`);
    const troppo = lunghezzaOk(input[campo], campo, massimo);
    return troppo || { ok: true, valore: input[campo] };
  }

  const CAMPI_DOMANDA = Object.freeze(['tipo', 'titolo', 'contesto', 'problema', 'opzioni', 'passi', 'consiglio', 'priorita', 'origine', 'collegamenti', 'notePerAgenti', 'gruppo', 'blocca']);
  // Li decide il server: nell'ingresso si ignorano, così un «fidato» scritto da chi chiede non vale niente.
  const CAMPI_DEL_SERVER = Object.freeze(['fiducia', 'stato', 'numero', 'id', 'creataIl', 'modificataIl', 'conversazione', 'esito', 'legata', 'provvisoria', 'principio',
    'smistamento', 'principioContestato', 'proposta']);
  const CAMPI_OPZIONE = Object.freeze(['testo', 'pro', 'contro', 'azione', 'bozza']);

  // La schermata della bozza (§3.1). L'indirizzo ha la forma esatta che produce il caricamento (`attachmentPath`), senza
  // parti libere: la Gestione lo apre con la chiave dell'owner, e chi lo legge è un agente.
  const BOZZA_URL_RE = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/filo-8b9cb\.firebasestorage\.app\/o\/feedback%2F\d{1,20}_[0-9a-f-]{1,64}\.octetstream\?alt=media&token=[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/;
  const BOZZA_FILE_RE = /^(?![a-z][a-z0-9+.-]+:\/\/)[^\u0000-\u001f]{1,1000}\.(?:png|jpe?g|webp)$/i;
  const bozzaCaricata = (v) => typeof v === 'string' && BOZZA_URL_RE.test(v);
  // `caricata`: quello che il server salva. `file`: chi scrive la domanda dà la schermata sul suo disco, la carica lo
  // strumento. `numero`: chi riscrive (§3.5) non ha i file, e nomina l'opzione di partenza da cui viene la bozza.
  const BOZZE = Object.freeze({
    caricata: { ok: bozzaCaricata, forma: 'una schermata già caricata: la domanda si manda con gli strumenti di Filo, che la caricano dal file' },
    file: { ok: (v) => bozzaCaricata(v) || (typeof v === 'string' && BOZZA_FILE_RE.test(v)), forma: 'il percorso della schermata (.png, .jpg o .webp)' },
    numero: { ok: (v) => Number.isInteger(v) && v >= 1 && v <= TETTI.opzioni, forma: 'il numero (da 1) dell’opzione di partenza che ha la bozza' },
  });

  // Pro e contro servono a scegliere: un «da fare» non chiede una scelta, e li ha facoltativi.
  function validaOpzione(o, i, perOwner, daFare, bozze) {
    const n = i + 1;
    if (!isOggetto(o)) return no('opzione_non_valida', `l'opzione ${n} non è un oggetto con testo, pro, contro e azione`, { campo: `opzioni[${i}]` });
    const ignoti = Object.keys(o).filter((k) => !CAMPI_OPZIONE.includes(k));
    if (ignoti.length) return no('campo_sconosciuto', `l'opzione ${n} ha campi sconosciuti: ${ignoti.map((k) => k.slice(0, 40)).join(', ')}`);
    if (typeof o.testo !== 'string' || !o.testo.trim()) return no('opzione_non_valida', `l'opzione ${n} non ha il testo`, { campo: `opzioni[${i}].testo` });
    const troppo = lunghezzaOk(o.testo, `opzioni[${i}].testo`, TETTI.testoOpzione);
    if (troppo) return troppo;
    const pro = testoFacoltativo(o, 'pro', TETTI.pro);
    if (!pro.ok) return Object.assign(pro, { dettaglio: `opzione ${n}: ${pro.dettaglio}` });
    const contro = testoFacoltativo(o, 'contro', TETTI.contro);
    if (!contro.ok) return Object.assign(contro, { dettaglio: `opzione ${n}: ${contro.dettaglio}` });
    if (perOwner && !daFare) {
      for (const [campo, r] of [['pro', pro], ['contro', contro]]) {
        if (r.valore.trim()) continue;
        return no(`${campo}_mancante`, `l'opzione ${n} non ha il ${campo}: ogni opzione dice cosa guadagna e cosa costa, in una riga ciascuno`,
          { campo: `opzioni[${i}].${campo}` });
      }
    }
    if (!ha(o, 'azione')) return no('parametri_non_validi', `l'opzione ${n} non ha l'azione: ogni opzione dice cosa fa il suo pulsante`);
    const a = validaAzione(o.azione);
    if (!a.ok) return Object.assign(a, { dettaglio: `opzione ${n}: ${a.dettaglio}` });
    const opzione = { testo: o.testo.trim(), pro: pro.valore, contro: contro.valore, azione: a.azione };
    if (o.bozza != null) {
      const campo = `opzioni[${i}].bozza`;
      if (daFare) return no('bozza_non_valida', `opzione ${n}: un «da fare» non ha bozze, non c'è un aspetto da scegliere`, { campo });
      if (!BOZZE[bozze].ok(o.bozza)) return no('bozza_non_valida', `opzione ${n}: «bozza» è ${BOZZE[bozze].forma}`, { campo });
      opzione.bozza = o.bozza;
    }
    return { ok: true, opzione };
  }

  function validaCollegamento(c, i) {
    if (!isOggetto(c) || !COLLEGAMENTI.includes(c.tipo)) {
      return no('domanda_non_valida', `collegamento ${i + 1}: il tipo va scelto fra ${COLLEGAMENTI.join(', ')}`);
    }
    const id = typeof c.id === 'string' ? c.id.trim() : '';
    if (!id || id.length > TETTI.idCollegamento || !/^[A-Za-z0-9._/#~-]+$/.test(id)) {
      return no('domanda_non_valida', `collegamento ${i + 1}: l'id manca, ha caratteri non ammessi o supera ${TETTI.idCollegamento} caratteri`);
    }
    // Un feedback che la Gestione non sa aprire sarebbe un collegamento muto (#2229.1): o l'id, o il numero da tradurre.
    if (c.tipo === 'feedback' && !FEEDBACK_ID_RE.test(id) && !numeroScritto(id)) {
      return no('domanda_non_valida', `collegamento ${i + 1}: un feedback si nomina con l'id o col numero («#1736», «#831.2»)`, { campo: `collegamenti[${i}].id` });
    }
    return { ok: true, collegamento: { tipo: c.tipo, id } };
  }

  // ── I passi che tocca all'owner fare di persona (#1972) ──────────────────
  const CAMPI_PASSO = Object.freeze(['testo', 'link', 'opzione']);
  const INTESTAZIONE_PASSI = 'Cosa deve fare lei';

  /**
   * L'indirizzo di un passo com'è scritto, o '' se non è una pagina da aprire: solo http e https, senza nome e password
   * dentro (farebbero sembrare un sito un altro). Lo chiedono la validazione, chi lo disegna e chi lo apre. PURA.
   */
  function linkPasso(v) {
    const s = typeof v === 'string' ? v.trim() : '';
    // `new URL` toglie da sé a capo e tab: qui si rifiutano, o l'indirizzo letto non sarebbe quello aperto.
    if (!s || s.length > TETTI.linkPasso || /[\s\\\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/.test(s)) return '';
    if (!/^https?:\/\/[^/]/i.test(s)) return '';
    try {
      const u = new URL(s);
      return u.hostname && !u.username && !u.password ? s : '';
    } catch (_) { return ''; }
  }

  /** I passi normalizzati, o il rifiuto col numero del passo. `quante` = opzioni della domanda. */
  function validaPassi(grezzi, quante, fare) {
    if (grezzi == null) return { ok: true, passi: [] };
    if (!Array.isArray(grezzi)) return no('passi_non_validi', '«passi» deve essere un elenco di { testo, link, opzione }', { campo: 'passi' });
    if (grezzi.length > TETTI.passi) {
      return no('troppi_passi', `${grezzi.length} passi, il massimo è ${TETTI.passi}`, { campo: 'passi', lunghezza: grezzi.length, massimo: TETTI.passi });
    }
    const passi = [];
    for (let i = 0; i < grezzi.length; i++) {
      const p = grezzi[i];
      const n = i + 1;
      const storto = (dettaglio, campo) => no('passi_non_validi', `il passo ${n} ${dettaglio}`, { campo: `passi[${i}]${campo ? `.${campo}` : ''}` });
      if (!isOggetto(p)) return storto('non è un oggetto { testo, link, opzione }');
      const ignoti = Object.keys(p).filter((k) => !CAMPI_PASSO.includes(k));
      if (ignoti.length) return no('campo_sconosciuto', `il passo ${n} ha campi sconosciuti: ${ignoti.slice(0, 8).map((k) => k.slice(0, 40)).join(', ')}. I campi sono ${CAMPI_PASSO.join(', ')}`, { campo: `passi[${i}]` });
      const testo = typeof p.testo === 'string' ? p.testo.trim() : '';
      if (!testo) return storto('non ha il testo: una riga che dice cosa fare', 'testo');
      const lungo = lunghezzaOk(testo, `passi[${i}].testo`, TETTI.testoPasso);
      if (lungo) return lungo;
      if (/[\r\n]/.test(testo)) return storto('ha più righe: ogni cosa da fare è un passo suo', 'testo');
      const passo = { testo };
      if (p.link != null && p.link !== '') {
        const link = linkPasso(p.link);
        if (!link) return storto(`ha un link che non si apre: serve l'indirizzo intero della pagina, http o https, senza spazi né password, al massimo ${TETTI.linkPasso} caratteri`, 'link');
        passo.link = link;
      } else if (/\bhttps?:\/\//i.test(testo)) {
        return storto('ha l\'indirizzo della pagina nel testo, dove non si clicca: mettilo in «link»', 'link');
      }
      if (p.opzione == null) {
        if (!fare) return storto('non dice a quale opzione si riferisce: «opzione» è il suo indice da 0', 'opzione');
        passo.opzione = 0;
      } else {
        if (!Number.isInteger(p.opzione) || p.opzione < 0 || p.opzione >= quante) {
          return storto(quante ? `punta a un'opzione che non c'è: «opzione» va da 0 a ${quante - 1}` : 'punta a un\'opzione, e la domanda non ne ha', 'opzione');
        }
        passo.opzione = p.opzione;
      }
      passi.push(passo);
    }
    return { ok: true, passi };
  }

  /**
   * I passi di una domanda salvata, raccolti per opzione nell'ordine delle opzioni: `[{ opzione, passi: [{ testo, link }] }]`.
   * Un link che non passa più la regola esce vuoto. PURA.
   */
  function passiPerOpzione(domanda) {
    const gruppi = new Map();
    for (const p of elenco(domanda, 'passi')) {
      if (!isOggetto(p) || typeof p.testo !== 'string' || !p.testo.trim()) continue;
      const k = Number.isInteger(p.opzione) ? p.opzione : 0;
      if (!gruppi.has(k)) gruppi.set(k, []);
      gruppi.get(k).push({ testo: p.testo, link: linkPasso(p.link) });
    }
    return [...gruppi.keys()].sort((a, b) => a - b).map((opzione) => ({ opzione, passi: gruppi.get(opzione) }));
  }

  /** L'opzione a cui un gruppo di passi si riferisce; '' in un «da fare», dove i passi sono la cosa stessa. PURA. */
  function titoloGruppoPassi(domanda, opzione) {
    if (daFare(domanda)) return opzione === 0 ? '' : `Se sceglie «${PULSANTI_DA_FARE[opzione] || opzione + 1}»`;
    const o = elenco(domanda, 'opzioni')[opzione];
    return `Se sceglie l'opzione ${opzione + 1}${o && o.testo ? `: ${o.testo}` : ''}`;
  }

  /** La guida in righe di testo, coi link per esteso; [] senza passi. Terminale, chat e note per chi riprende. PURA. */
  function righePassi(domanda) {
    const righe = [];
    for (const g of passiPerOpzione(domanda)) {
      const titolo = titoloGruppoPassi(domanda, g.opzione);
      if (titolo) righe.push(titolo);
      g.passi.forEach((p, i) => { righe.push(`${i + 1}. ${p.testo}`); if (p.link) righe.push(`   ${p.link}`); });
    }
    return righe;
  }

  // Testo per l'owner (§3.1): lui non legge il codice. Un sito (filo.red, claude.ai) o un prodotto (Node.js) passa.
  const FILE_CODICE_RE = /^[A-Za-z0-9_][\w.-]*\.(?:mjs|cjs|jsx?|tsx?|json|md|sh|ps1|html?|css|ya?ml)$/i;
  const PRODOTTO_RE = /^[A-Z][a-z]+\.js$/;
  const LINEETTE_RE = /[–—―]/g;
  const PRO_VUOTO_RE = /^(?:nessuno|nessuna|nessun pro|niente|nulla|n\/a|-+)\.?$/i;
  const MOSTRATI = 6;

  // Spezzare prima e controllare ogni pezzo con un'ancora tiene il costo lineare anche su 6000 caratteri ostili.
  function fileNominati(testo) {
    const visti = [];
    for (const parola of String(testo).split(/[\s«»"'‘’“”`()[\]{}<>,;!?|*…]+/)) {
      const senzaSito = parola.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '');
      for (const pezzo of senzaSito.split(/[/\\:#?=&@]+/)) {
        const nome = pezzo.replace(/\.+$/, '');
        if (FILE_CODICE_RE.test(nome) && !PRODOTTO_RE.test(nome) && !visti.includes(nome)) visti.push(nome);
      }
    }
    return visti;
  }

  /** I campi per l'owner con nomi di file, lineette o un pro vuoto; null se sono puliti. `notePerAgenti` resta libero. */
  function controllaTestoOwner(domanda) {
    const campi = [['titolo', domanda.titolo], ['contesto', domanda.contesto], ['problema', domanda.problema]];
    (domanda.opzioni || []).forEach((o, i) => {
      campi.push([`opzioni[${i}].testo`, o.testo], [`opzioni[${i}].pro`, o.pro], [`opzioni[${i}].contro`, o.contro]);
    });
    if (domanda.consiglio) campi.push(['consiglio.perche', domanda.consiglio.perche]);
    campi.push(['proposta', domanda.proposta]);
    (domanda.passi || []).forEach((p, i) => campi.push([`passi[${i}].testo`, p.testo]));
    const problemi = [];
    const tipi = new Set();
    for (const [campo, valore] of campi) {
      if (typeof valore !== 'string' || !valore) continue;
      const cosa = [];
      // In un passo il nome del file è quello che l'owner deve trovare sulla pagina e cliccare (#1972).
      const file = campo.startsWith('passi[') ? [] : fileNominati(valore);
      if (file.length) {
        const altri = file.length > MOSTRATI ? ` e altri ${file.length - MOSTRATI}` : '';
        cosa.push(`nomina ${file.slice(0, MOSTRATI).join(', ')}${altri}`);
        tipi.add(campo === 'proposta' ? 'fileProposta' : 'file');
      }
      const lineette = (valore.match(LINEETTE_RE) || []).length;
      if (lineette) {
        cosa.push(lineette === 1 ? 'ha una lineetta (— o –)' : `ha ${lineette} lineette (— o –)`);
        tipi.add('lineette');
      }
      const lato = /\.(pro|contro)$/.exec(campo);
      if (lato && PRO_VUOTO_RE.test(valore.trim())) {
        cosa.push(`ha come ${lato[1]} «${valore.trim()}»`);
        tipi.add(lato[1]);
      }
      if (cosa.length) problemi.push({ campo, testo: `«${campo}» ${cosa.join(' e ')}` });
    }
    if (!problemi.length) return null;
    const rimedi = [];
    if (tipi.has('file')) rimedi.push('sposta i nomi di file in notePerAgenti, con gli altri dettagli tecnici (lì il testo è libero)');
    if (tipi.has('fileProposta')) rimedi.push('al posto dei nomi di file scrivi a parole cosa cambia');
    if (tipi.has('lineette')) rimedi.push('al posto delle lineette metti un punto o una virgola');
    if (tipi.has('pro')) rimedi.push('un\'opzione senza un pro vero si toglie, o si scrive il pro vero');
    if (tipi.has('contro')) rimedi.push('scrivi il contro vero (cosa costa, cosa rischia, cosa lascia indietro)');
    return no('testo_non_per_owner', `nel testo per l'owner ${problemi.map((p) => p.testo).join('; ')}. Cosa fare: ${rimedi.join('; ')}`,
      { campo: problemi[0].campo, campi: problemi.map((p) => p.campo) });
  }

  /** Il ripensamento che la revisione propone assorbendo (§3.6), con le regole di ogni testo per l'owner. PURA. */
  function validaProposta(proposta) {
    const t = typeof proposta === 'string' ? proposta.trim() : '';
    if (!t) return no('proposta_mancante', 'manca la proposta: la regola o il ripensamento che chiude insieme questa domanda e le assorbite', { campo: 'proposta' });
    const errore = lunghezzaOk(t, 'proposta', TETTI.proposta) || controllaTestoOwner({ proposta: t });
    return errore || { ok: true, proposta: t };
  }

  // Una parola ha almeno una lettera o una cifra: «:» o «·» da soli non contano, «l'owner» e «D-186» valgono una.
  function paroleDi(testo) {
    return String(testo || '').split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p)).length;
  }

  /**
   * Una domanda in ingresso, controllata e normalizzata. `conOrigine` false: l'origine la mette il server (biglietto).
   * `perOwner` false solo per una domanda che il server apre per il compito e non arriva all'owner (il terzo guasto
   * uguale, §3.8): lì un'opzione sola, i pro e contro vuoti, i nomi di file e le lineette passano, perché a smistarla e
   * riscriverla per l'owner è il compito (#1790.1: il nome di un programma nel guasto la faceva cadere).
   * `bozze`: la forma ammessa della bozza di un'opzione (BOZZE); fuori dal server la dicono gli strumenti.
   * @returns {{ ok:true, domanda:object } | { ok:false, errore:string, dettaglio:string, campo?:string }}
   */
  function validaDomanda(input, { conOrigine = true, perOwner = true, bozze = 'caricata' } = {}) {
    if (!isOggetto(input)) return no('domanda_non_valida', 'la domanda deve essere un oggetto JSON');
    const ignoti = Object.keys(input).filter((k) => !CAMPI_DOMANDA.includes(k) && !CAMPI_DEL_SERVER.includes(k));
    if (ignoti.length) {
      return no('campo_sconosciuto', `campi sconosciuti: ${ignoti.slice(0, 8).map((k) => k.slice(0, 40)).join(', ')}. I campi sono ${CAMPI_DOMANDA.join(', ')}`);
    }
    const titolo = typeof input.titolo === 'string' ? input.titolo.trim() : '';
    if (!titolo) return no('titolo_mancante', 'manca il titolo: una riga che dice di cosa si parla', { campo: 'titolo' });
    const t = lunghezzaOk(titolo, 'titolo', TETTI.titolo);
    if (t) return t;
    const parole = paroleDi(titolo);
    if (perOwner && parole > TETTI.paroleTitolo) {
      return no('titolo_troppo_lungo', `il titolo ha ${parole} parole, il massimo è ${TETTI.paroleTitolo}: dice di cosa si parla, il resto va nel contesto`,
        { campo: 'titolo', lunghezza: parole, massimo: TETTI.paroleTitolo });
    }
    if (!PRIORITA.includes(input.priorita)) return no('priorita_non_valida', `la priorità va scelta fra ${PRIORITA.join(', ')}`, { campo: 'priorita' });
    if (input.tipo != null && !TIPI_DOMANDA.includes(input.tipo)) {
      return no('domanda_non_valida', `il tipo va scelto fra ${TIPI_DOMANDA.join(', ')}: «da_fare» è un passo che solo l’owner può fare`, { campo: 'tipo' });
    }
    const fare = input.tipo === 'da_fare';
    const testi = {};
    for (const campo of ['contesto', 'problema', 'notePerAgenti', 'gruppo']) {
      const r = testoFacoltativo(input, campo, TETTI[campo]);
      if (!r.ok) return r;
      testi[campo] = campo === 'gruppo' ? r.valore.trim() : r.valore;
    }
    // Il titolo (dieci parole) non dice dove e come: senza i passi l'owner trova una cosa da fare che non sa fare (#2229.3).
    if (fare && (input.passi == null || (Array.isArray(input.passi) && !input.passi.length))) {
      return no('passi_mancanti', 'un «da fare» porta in «passi» la guida per l\'owner: un passo per riga nell\'ordine in cui si fanno, '
        + '[{ "testo": cosa fare, "link": la pagina da aprire }]. Il perché va in «contesto»', { campo: 'passi' });
    }
    const grezze = input.opzioni == null ? [] : input.opzioni;
    if (!Array.isArray(grezze)) return no('domanda_non_valida', '«opzioni» deve essere un elenco', { campo: 'opzioni' });
    if (grezze.length > TETTI.opzioni) {
      return no('troppe_opzioni', `${grezze.length} opzioni, il massimo è ${TETTI.opzioni}`, { campo: 'opzioni', lunghezza: grezze.length, massimo: TETTI.opzioni });
    }
    if (fare && (!grezze.length || grezze.length > TETTI.opzioniDaFare)) {
      return no(grezze.length ? 'troppe_opzioni' : 'opzioni_insufficienti', `un «da fare» ha ${grezze.length || 'nessuna opzione'}`
        + `${grezze.length ? ' opzioni' : ''}: la prima è il pulsante «${PULSANTI_DA_FARE[0]}», la seconda, facoltativa, «${PULSANTI_DA_FARE[1]}»`,
      { campo: 'opzioni', lunghezza: grezze.length, minimo: 1, massimo: TETTI.opzioniDaFare });
    }
    if (perOwner && !fare && grezze.length < TETTI.opzioniMinime) {
      const quante = grezze.length ? 'un\'opzione sola' : 'nessuna opzione';
      return no('opzioni_insufficienti', `${quante}, ne servono almeno ${TETTI.opzioniMinime}: con una scelta sola non c'è niente da decidere `
        + '(è un feedback o una nota). Aggiungi la strada che resta, per esempio archiviare il lavoro o tenerlo com\'è; '
        + 'un passo che solo l\'owner può fare è un «da fare» (tipo: "da_fare"), che vuole un\'opzione sola',
      { campo: 'opzioni', lunghezza: grezze.length, minimo: TETTI.opzioniMinime });
    }
    const opzioni = [];
    for (let i = 0; i < grezze.length; i++) {
      const r = validaOpzione(grezze[i], i, perOwner, fare, bozze);
      if (!r.ok) return r;
      if (!fare && r.opzione.azione.tipo === 'nessuna') {
        return no('parametri_non_validi', `opzione ${i + 1}: «nessuna» vale solo in un «da fare»; in una domanda ogni scelta fa qualcosa`, { campo: `opzioni[${i}].azione` });
      }
      opzioni.push(r.opzione);
    }
    const guida = validaPassi(input.passi, opzioni.length, fare);
    if (!guida.ok) return guida;
    let consiglio = null;
    if (fare && input.consiglio != null) {
      // Un consiglio si applica anche in blocco: su un «da fare» segnerebbe fatto quello che l'owner non ha fatto.
      return no('consiglio_non_valido', 'un «da fare» non ha consiglio: c\'è una cosa sola da fare, e la segna fatta solo l\'owner', { campo: 'consiglio' });
    }
    if (opzioni.length && !fare) {
      const c = input.consiglio;
      if (!isOggetto(c) || !Number.isInteger(c.opzione) || c.opzione < 0 || c.opzione >= opzioni.length) {
        return no('consiglio_non_valido', `con le opzioni serve il consiglio: { opzione: l'indice da 0 a ${opzioni.length - 1}, perche: il motivo }`, { campo: 'consiglio' });
      }
      const ignotiC = Object.keys(c).filter((k) => k !== 'opzione' && k !== 'perche');
      if (ignotiC.length) return no('campo_sconosciuto', `il consiglio ha campi sconosciuti: ${ignotiC.map((k) => k.slice(0, 40)).join(', ')}`);
      if (typeof c.perche !== 'string' || !c.perche.trim()) return no('consiglio_non_valido', 'il consiglio deve dire perché', { campo: 'consiglio.perche' });
      const p = lunghezzaOk(c.perche, 'consiglio.perche', TETTI.perche);
      if (p) return p;
      consiglio = { opzione: c.opzione, perche: c.perche };
    } else if (input.consiglio != null) {
      return no('consiglio_non_valido', 'un consiglio senza opzioni non ha niente da indicare');
    }
    const grezzi = input.collegamenti == null ? [] : input.collegamenti;
    if (!Array.isArray(grezzi)) return no('domanda_non_valida', '«collegamenti» deve essere un elenco');
    if (grezzi.length > TETTI.collegamenti) {
      return no('troppi_collegamenti', `${grezzi.length} collegamenti, il massimo è ${TETTI.collegamenti}`, { lunghezza: grezzi.length, massimo: TETTI.collegamenti });
    }
    const collegamenti = [];
    for (let i = 0; i < grezzi.length; i++) {
      const r = validaCollegamento(grezzi[i], i);
      if (!r.ok) return r;
      collegamenti.push(r.collegamento);
    }
    const domanda = Object.assign({ titolo, priorita: input.priorita, opzioni, consiglio, collegamenti }, testi);
    if (fare) domanda.tipo = 'da_fare';
    if (guida.passi.length) domanda.passi = guida.passi;
    if (input.blocca != null) {
      if (typeof input.blocca !== 'boolean') return no('domanda_non_valida', '«blocca» è true o false: dice se la domanda ferma il lavoro finché l’owner non risponde');
      domanda.blocca = input.blocca;
    }
    if (conOrigine && input.origine != null) {
      const o = input.origine;
      const id = isOggetto(o) && typeof o.id === 'string' ? o.id.trim() : '';
      if (!isOggetto(o) || !ORIGINI.includes(o.tipo) || id.length > TETTI.idCollegamento || (id && !/^[A-Za-z0-9._/#~-]+$/.test(id))) {
        return no('domanda_non_valida', `l'origine va data come { tipo: uno fra ${ORIGINI.join(', ')}, id }`);
      }
      domanda.origine = { tipo: o.tipo, id };
    }
    const sporco = perOwner ? controllaTestoOwner(domanda) : null;
    if (sporco) return sporco;
    return { ok: true, domanda };
  }

  function righeDi(testo) {
    return String(testo || '').split('\n').filter((r) => r.trim())
      .reduce((n, r) => n + Math.ceil(r.trim().length / FORMA_OWNER.caratteriRiga), 0);
  }

  /**
   * La forma di ciò che il compito «Gestisci la domanda» pubblica per l'owner (§3.5), sopra a `validaDomanda`: da 2 a
   * 4 opzioni, contesto e problema corti, pro, contro e perché di una riga. I passi non hanno tetti di righe (#1972).
   * null se va bene. PURA.
   */
  function controllaFormaOwner(domanda) {
    const d = isOggetto(domanda) ? domanda : {};
    const opzioni = Array.isArray(d.opzioni) ? d.opzioni : [];
    if (opzioni.length > FORMA_OWNER.opzioniMassime) {
      return no('troppe_opzioni', `${opzioni.length} opzioni, per l'owner al massimo ${FORMA_OWNER.opzioniMassime}: tieni le strade che hanno un pro vero`,
        { campo: 'opzioni', lunghezza: opzioni.length, massimo: FORMA_OWNER.opzioniMassime });
    }
    const campi = [['contesto', d.contesto, FORMA_OWNER.righeContesto], ['problema', d.problema, FORMA_OWNER.righeProblema]];
    opzioni.forEach((o, i) => {
      campi.push([`opzioni[${i}].pro`, o && o.pro, FORMA_OWNER.righeOpzione], [`opzioni[${i}].contro`, o && o.contro, FORMA_OWNER.righeOpzione]);
    });
    if (isOggetto(d.consiglio)) campi.push(['consiglio.perche', d.consiglio.perche, FORMA_OWNER.righePerche]);
    for (const [campo, valore, massimo] of campi) {
      const righe = righeDi(valore);
      if (righe <= massimo) continue;
      const max = massimo * FORMA_OWNER.caratteriRiga;
      return no('forma_non_per_owner', `«${campo}» occupa ${righe} righe, per l'owner al massimo ${massimo} (una riga è ${FORMA_OWNER.caratteriRiga} caratteri, `
        + `quindi ${max} in tutto): frasi corte, i dettagli in notePerAgenti`, { campo, lunghezza: righe, massimo });
    }
    return null;
  }

  // Le azioni che scrivono la decisione nella conversazione del loro feedback e lo fanno ripartire se è fermo (#1965):
  // legame, blocco, peso e fermate le contano da qui, nell'app e nel server.
  const AZIONI_CHE_RIPRENDONO = Object.freeze(['riprendi', 'attendi']);
  const riprendeIlLavoro = (azione) => isOggetto(azione) && AZIONI_CHE_RIPRENDONO.includes(azione.tipo);

  /** Un'opzione riprende il lavoro su `feedbackId` ('' = su qualunque feedback). PURA. */
  function riprende(domanda, feedbackId = '') {
    return (isOggetto(domanda) && Array.isArray(domanda.opzioni) ? domanda.opzioni : [])
      .some((o) => isOggetto(o) && riprendeIlLavoro(o.azione) && (!feedbackId || o.azione.feedbackId === feedbackId));
  }

  const BLOCCA_REGOLA = 'Blocca (true) se andare avanti con la consigliata, e poi l’owner sceglie altro, lascia un danno che un altro giro '
    + 'non rimedia (soldi, dati dell’utente, sicurezza e segreti, politica sui modelli, terzi, account e credenziali), o se serve un fatto '
    + 'che sa solo l’owner; nel dubbio blocca. Non blocca (false): il lavoro va avanti con la consigliata come decisione provvisoria';

  /**
   * Chi apre una domanda che riprende il lavoro su `feedbackId` dice se lo ferma (#1577); null se la domanda è in
   * regola. `feedbackId` '' vale per qualunque feedback ripreso. PURA.
   */
  function controllaBlocca(domanda, feedbackId = '') {
    const d = isOggetto(domanda) ? domanda : {};
    const lega = riprende(d, feedbackId);
    if (lega && typeof d.blocca !== 'boolean') {
      return no('blocca_mancante', `manca «blocca»: la domanda riprende il lavoro${feedbackId ? ` su ${feedbackId}` : ''}, dì se lo ferma finché l’owner non risponde. ${BLOCCA_REGOLA}`);
    }
    if (!lega && d.blocca === true) {
      return no('blocca_senza_ripresa', `«blocca» vale per una domanda che riprende il lavoro${feedbackId ? ` su ${feedbackId}` : ''}: aggiungi un’opzione ${AZIONI_CHE_RIPRENDONO.map((t) => `«${t}»`).join(' o ')}, o togli «blocca»`);
    }
    return null;
  }

  // Le azioni che il compito «Gestisci la risposta» (§3.5) applica da sé: quelle che l'owner applica anche in blocco.
  // Una di consenso resta a un gesto dell'owner nella finestra (§1.4), e un compito non ne fa nascere un altro.
  const DEL_COMPITO = Object.freeze(['riprendi', 'priorita', 'archivia', 'attendi', 'nessuna']);

  /** Il rifiuto per un'azione che il compito non applica, o null se la può applicare. PURA. */
  function vietataAlCompito(azione) {
    const v = validaAzione(azione);
    if (!v.ok) return v;
    const t = v.azione.tipo;
    if (TIPI[t].consenso === true) {
      return no('azione_di_consenso', `«${t}» vuole il consenso dell'owner: la applica solo lui, dalla finestra di Filo. Scrivigli un chiarimento che gli dica quale opzione scegliere`);
    }
    if (!DEL_COMPITO.includes(t)) return no('azione_non_del_compito', `«${t}» non la applica un agente: le sue azioni sono ${DEL_COMPITO.join(', ')}`);
    return null;
  }

  // §3.6: una risposta che una sessione locale registra dalla chat vale come dell'owner (decisione del 01/11, #2007).
  // Il segno resta: 'owner' da qui, 'sessione' dalla chat; '' per chiunque altro, le cui parole restano materiale.
  function mittenteRisposta(turno) {
    if (!isOggetto(turno)) return '';
    const a = isOggetto(turno.autore) ? turno.autore : {};
    if (a.tipo === 'owner') return 'owner';
    if (turno.tipo !== 'risposta') return '';
    if (turno.registrataDa === 'sessione' || (a.tipo === 'biglietto' && a.ruolo === 'sessione')) return 'sessione';
    return '';
  }

  function riferimentoDi(riferimenti, id) {
    const r = isOggetto(riferimenti) && ha(riferimenti, id) ? riferimenti[id] : null;
    return r && typeof r.num === 'string' && /^#\d{1,9}(\.\d{1,6})?$/.test(r.num) ? r : null;
  }

  /** Il testo del pulsante, dai soli dati; null se tipo, parametri o riferimento non tornano (nessun pulsante). */
  function etichettaAzione(azione, riferimenti) {
    const v = validaAzione(azione);
    if (!v.ok) return null;
    const a = v.azione;
    if (a.tipo === 'compito') return 'Affida a un agente';
    if (a.tipo === 'nessuna') return 'Chiudi senza altre azioni';
    if (a.tipo === 'migrazione_fila') return 'Passa alla fila: migra le priorità';
    if (a.tipo === 'ambito') {
      // Le operazioni dette con le parole dell'elenco chiuso (ambiti.js), mai con quelle di chi propone.
      const A = global.SN_AMBITI;
      const descr = (o) => (A && A.OPERAZIONI && A.OPERAZIONI[o] ? A.OPERAZIONI[o].descr : o);
      return `Approva l’ambito «${a.nome}»: ${a.operazioni.map(descr).join('; ')}`;
    }
    if (a.tipo === 'automazione') {
      const k = CHIAVI_AUTOMAZIONE[a.chiave];
      return `${k.nome}: ${a.valore !== k.spegne ? 'accendi' : 'spegni'}`;
    }
    if (a.tipo === 'manopola') {
      const k = CHIAVI_MANOPOLA[a.chiave];
      return `${k.nome}: ${String(a.valore).replace('.', ',')}${k.unita}`;
    }
    const r = riferimentoDi(riferimenti, a.feedbackId);
    if (!r) return null;
    if (a.tipo === 'riprendi') return `Riprendi ${r.num} con questa scelta`;
    if (a.tipo === 'archivia') return `Archivia ${r.num}`;
    if (a.tipo === 'attendi') return `${r.num} aspetta #${a.aspetta}`;
    if (a.tipo === 'priorita') return Number.isInteger(r.priorita) ? `Priorità di ${r.num}: ${r.priorita} → ${a.valore}` : null;
    return null;
  }

  function daFare(domanda) { return isOggetto(domanda) && domanda.tipo === 'da_fare'; }

  /**
   * Il pulsante dell'opzione `i`: in un «da fare» il nome viene dalla posizione («Fatto», «Non lo faccio») e l'azione
   * lo segue; altrove è quello di `etichettaAzione`. null = nessun pulsante. PURA.
   */
  function etichettaOpzione(domanda, i, riferimenti) {
    const o = isOggetto(domanda) && Array.isArray(domanda.opzioni) ? domanda.opzioni[i] : null;
    if (!isOggetto(o)) return null;
    if (!daFare(domanda)) return etichettaAzione(o.azione, riferimenti);
    const nome = PULSANTI_DA_FARE[i];
    if (!nome) return null;
    const v = validaAzione(o.azione);
    if (!v.ok) return null;
    if (v.azione.tipo === 'nessuna') return nome;
    const base = etichettaAzione(v.azione, riferimenti);
    if (!base) return null;
    const detta = base.replace(/ con questa scelta$/, '');
    return `${nome}: ${detta.charAt(0).toLocaleLowerCase('it')}${detta.slice(1)}`;
  }

  /**
   * Riscritta per l'owner dal compito che la smista (§3.5): il testo di chi chiedeva resta intero nelle note per gli
   * agenti. Non lo è una uscita com'era (smistamento fallito), né una chiusa prima di arrivare all'owner. PURA.
   */
  function riscritta(d) {
    if (!isOggetto(d)) return false;
    const e = isOggetto(d.esito) ? d.esito : {};
    return !!String(d.notePerAgenti || '').trim() && !d.illeggibile && d.stato !== 'in_smistamento' && d.smistamento !== 'fallito'
      && !d.soloOwner && !e.automatica && !e.smistata;
  }

  /**
   * Chi lavora riceve la domanda com'era prima della riscrittura (`perIlLavoro`, #2783)? Solo se a sporcarla è stata la
   * riscrittura: chi chiedeva era fidato, e l'owner non l'ha segnata fidata dopo. La stessa regola usa il server per
   * consegnarla. PURA.
   */
  function riceveOriginale(d) {
    return isOggetto(d) && d.fiducia !== FIDUCIA[0] && d.fiduciaLavoro === FIDUCIA[0];
  }

  const CHI_LAVORA = 'Chi lavora leggerà:';
  /**
   * Cosa legge chi lavora al posto delle opzioni riscritte da un agente non fidato, che potrebbe averle scambiate (#3798):
   * { allineate, testi } per indice, '' dove il testo è lo stesso. null se le ha riscritte un fidato, o nessuno, e se chi
   * lavora legge la riscrittura, cioè quello che ha davanti l'owner. PURA.
   */
  function testiPerChiLavora(d) {
    // Le note di una domanda mai riscritta non sono un originale: `fatto` lo segna solo chi l'ha riscritta.
    if (!riscritta(d) || d.smistamento !== 'fatto' || d.riscrittaDaFidato === true) return null;
    const testo = (o) => String((o && o.testo) || '').trim();
    const ops = Array.isArray(d.opzioni) ? d.opzioni : [];
    const sue = isOggetto(d.perIlLavoro) && Array.isArray(d.perIlLavoro.opzioni) ? d.perIlLavoro.opzioni : [];
    if (!ops.length || sue.length !== ops.length) return { allineate: false, testi: [] };
    if (!riceveOriginale(d)) return null;
    return { allineate: true, testi: ops.map((o, i) => (testo(sue[i]) === testo(o) ? '' : testo(sue[i]))) };
  }

  const numeroDiAzione = (o) =>(isOggetto(o) && isOggetto(o.azione) ? numeroScritto(o.azione.feedbackId) : '');
  const numeroDiCollegamento = (c) => (isOggetto(c) && c.tipo === 'feedback' ? numeroScritto(c.id) : '');
  const elenco = (domanda, campo) => (isOggetto(domanda) && Array.isArray(domanda[campo]) ? domanda[campo] : []);

  /** I numeri («1736», «831.2») scritti col cancelletto al posto dell'id in azioni e collegamenti, senza doppioni. PURA. */
  function numeriDaTradurre(domanda) {
    const out = [];
    for (const n of [...elenco(domanda, 'opzioni').map(numeroDiAzione), ...elenco(domanda, 'collegamenti').map(numeroDiCollegamento)]) {
      if (n && !out.includes(n)) out.push(n);
    }
    return out;
  }

  /**
   * La domanda coi numeri di azioni e collegamenti tradotti negli id: `ids` è { '1736': '<id>' } (lo legge il server).
   * Un numero che non c'è si rifiuta col numero. PURA: non tocca la domanda in ingresso.
   */
  function traduciNumeri(domanda, ids) {
    const mappa = isOggetto(ids) ? ids : {};
    const mancanti = numeriDaTradurre(domanda).filter((n) => !(ha(mappa, n) && FEEDBACK_ID_RE.test(String(mappa[n]))));
    if (mancanti.length) {
      const inAzione = elenco(domanda, 'opzioni').some((o) => mancanti.includes(numeroDiAzione(o)));
      return no('feedback_inesistente', `nessun feedback col numero ${mancanti.map((n) => `#${n}`).join(', ')}: controlla il numero nelle azioni e nei collegamenti`,
        { campo: inAzione ? 'opzioni' : 'collegamenti', numeri: mancanti });
    }
    if (!numeriDaTradurre(domanda).length) return { ok: true, domanda };
    const opzioni = elenco(domanda, 'opzioni').map((o) => {
      const n = numeroDiAzione(o);
      return n ? Object.assign({}, o, { azione: Object.assign({}, o.azione, { feedbackId: String(mappa[n]) }) }) : o;
    });
    const collegamenti = elenco(domanda, 'collegamenti').map((c) => {
      const n = numeroDiCollegamento(c);
      return n ? Object.assign({}, c, { id: String(mappa[n]) }) : c;
    });
    return { ok: true, domanda: Object.assign({}, domanda, { opzioni, collegamenti }) };
  }

  function rangoPriorita(p) {
    const i = PRIORITA.indexOf(p);
    return i < 0 ? PRIORITA.length : i;
  }
  // Una domanda senza gruppo è un gruppo da sola.
  function chiaveGruppo(d) {
    const g = typeof d.gruppo === 'string' ? d.gruppo.trim().toLocaleLowerCase('it') : '';
    return g ? `g:${g}` : `d:${String(d.id || d.numero || '')}`;
  }
  function eta(d) {
    const n = Number(d.creataIl);
    return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
  }

  /** §3.7: bloccante, importante, quando_puoi; dentro, per gruppo (dal più vecchio) e poi per età. */
  function ordina(domande) {
    const lista = (Array.isArray(domande) ? domande : []).filter(isOggetto);
    const blocco = (d) => `${rangoPriorita(d.priorita)}|${chiaveGruppo(d)}`;
    const primo = new Map();
    for (const d of lista) primo.set(blocco(d), Math.min(primo.has(blocco(d)) ? primo.get(blocco(d)) : Number.MAX_SAFE_INTEGER, eta(d)));
    return lista.slice().sort((a, b) => (rangoPriorita(a.priorita) - rangoPriorita(b.priorita))
      || (primo.get(blocco(a)) - primo.get(blocco(b)))
      || blocco(a).localeCompare(blocco(b))
      || (eta(a) - eta(b))
      || ((Number(a.numero) || 0) - (Number(b.numero) || 0)));
  }

  /** I blocchi da aprire insieme, nell'ordine di `ordina`: `{ priorita, gruppo, domande }`. */
  function raggruppa(domande) {
    const out = [];
    let corrente = null;
    for (const d of ordina(domande)) {
      const k = `${rangoPriorita(d.priorita)}|${chiaveGruppo(d)}`;
      if (!corrente || corrente.chiave !== k) {
        corrente = { chiave: k, priorita: PRIORITA.includes(d.priorita) ? d.priorita : '', gruppo: typeof d.gruppo === 'string' ? d.gruppo.trim() : '', domande: [] };
        out.push(corrente);
      }
      corrente.domande.push(d);
    }
    return out.map(({ priorita, gruppo, domande: ds }) => ({ priorita, gruppo, domande: ds }));
  }

  /**
   * La scheda della sezione Domande. «Da rispondere» tiene solo le aperte (#1791): uno stato ignoto si vede fra quelle
   * in lavorazione, senza contare come una che aspetta l'owner.
   */
  function schedaDi(domanda) {
    const s = isOggetto(domanda) ? domanda.stato : '';
    if (s === 'aperta') return 'da_rispondere';
    if (s === 'in_smistamento') return 'in_smistamento';
    if (s === 'chiusa' && isOggetto(domanda.esito) && domanda.esito.automatica === true) return 'risposte_automatiche';
    if (s === 'chiusa' || s === 'superata') return 'archivio';
    return 'in_lavorazione';
  }

  /**
   * Una domanda non fidata senza il suo testo, per chi legge l'elenco e deve restare pulito (#2983): restano solo i
   * dati scritti dal server o scelti in un vocabolario chiuso, con `senzaTesto`. Una fidata torna com'è. PURA.
   */
  function senzaTestoNonFidato(domanda) {
    if (!isOggetto(domanda) || domanda.fiducia === 'fidato') return domanda;
    const d = domanda;
    const out = { id: ID_RE.test(String(d.id || '')) ? String(d.id) : '?', fiducia: 'non_fidato', senzaTesto: true };
    if (Number.isInteger(d.numero)) out.numero = d.numero;
    if (TIPI_DOMANDA.includes(d.tipo)) out.tipo = d.tipo;
    if (PRIORITA.includes(d.priorita)) out.priorita = d.priorita;
    if (STATI.includes(d.stato)) out.stato = d.stato;
    if (d.smistamento === 'fallito') out.smistamento = 'fallito';
    if (isOggetto(d.esito) && d.esito.automatica === true) out.esito = { automatica: true };
    if (d.illeggibile === true) out.illeggibile = true;
    return out;
  }

  /**
   * La domanda che ha assorbito questa (§3.6), '' se non è un'assorbita: il segno del server, e per le assorbite prima
   * del segno il motivo che scriveva. Una superata da una nata al suo posto non è un'assorbita. PURA.
   */
  function assorbitaIn(domanda) {
    if (!isOggetto(domanda) || domanda.stato !== 'superata' || !isOggetto(domanda.esito)) return '';
    const e = domanda.esito;
    if (e.assorbita === true && numeroDi(e.superataDa) !== null) return String(e.superataDa).trim();
    const m = /^assorbita in (D-[1-9]\d{0,8})$/.exec(String(e.superata || ''));
    return m ? m[1] : '';
  }

  /**
   * La domanda coi testi degli autori non fidati passati da `visibile` (#1502): titolo, contesto, proposta, opzioni e turni di una
   * domanda non fidata, e i turni non fidati di ogni domanda. Azioni, id e testi dell'owner restano com'erano. PURA.
   */
  function testiVisibili(domanda, visibile) {
    if (!isOggetto(domanda) || typeof visibile !== 'function') return domanda;
    const v = (s) => (typeof s === 'string' ? visibile(s) : s);
    const nonFidata = domanda.fiducia !== FIDUCIA[0];
    const out = Object.assign({}, domanda);
    if (nonFidata) {
      for (const k of ['titolo', 'contesto', 'problema', 'proposta', 'notePerAgenti', 'gruppo']) if (ha(out, k)) out[k] = v(out[k]);
      if (Array.isArray(domanda.opzioni)) {
        out.opzioni = domanda.opzioni.map((o) => (isOggetto(o) ? Object.assign({}, o, { testo: v(o.testo), pro: v(o.pro), contro: v(o.contro) }) : o));
      }
      // Il testo di partenza si mostra accanto all'opzione (testiPerChiLavora): il confronto vale solo se si vede tutto.
      if (isOggetto(domanda.perIlLavoro) && Array.isArray(domanda.perIlLavoro.opzioni)) {
        out.perIlLavoro = Object.assign({}, domanda.perIlLavoro, {
          opzioni: domanda.perIlLavoro.opzioni.map((o) => (isOggetto(o) ? Object.assign({}, o, { testo: v(o.testo) }) : o)),
        });
      }
      if (Array.isArray(domanda.passi)) out.passi = domanda.passi.map((p) => (isOggetto(p) ? Object.assign({}, p, { testo: v(p.testo) }) : p));
      if (isOggetto(domanda.consiglio)) out.consiglio = Object.assign({}, domanda.consiglio, { perche: v(domanda.consiglio.perche) });
    }
    if (Array.isArray(domanda.conversazione)) {
      out.conversazione = domanda.conversazione.map((t) => {
        const a = (isOggetto(t) && isOggetto(t.autore)) ? t.autore : {};
        const daMostrare = a.tipo !== 'owner' && (nonFidata || (a.tipo !== 'server' && a.fiducia !== FIDUCIA[0]));
        return isOggetto(t) && daMostrare ? Object.assign({}, t, { testo: v(t.testo) }) : t;
      });
    }
    return out;
  }

  const ID_RE = /^D-([1-9]\d{0,8})$/;
  function idDi(numero) { return `D-${numero}`; }
  function numeroDi(id) {
    const m = ID_RE.exec(String(id == null ? '' : id).trim());
    return m ? Number(m[1]) : null;
  }

  // «La pratica aspetta una domanda», un conto solo per la Gestione e per il server (#2193.1). Fermano un lavoro in
  // coda le domande in `domandeBloccanti` (#1577); una fermata la sua `domandaId`, se è un'attesa che ne apre una.
  const STATI_CHE_ASPETTANO = Object.freeze(['todo', 'revision_capability', 'revision_security']);
  const ATTESE_CON_DOMANDA = Object.freeze({
    design: Object.freeze(['clarify', 'decisione', 'loop', 'arenato', 'locale', 'attesa_chiusa', 'guasto', 'branch']),
    aligned: Object.freeze(['origine_chiusa', 'origine_mancante']),
  });
  /** Le domande aperte che il server ha scritto come fermo del lavoro (`domandeBloccanti`), solo id validi. PURA. */
  function domandeBloccantiDi(fb) {
    const l = fb && fb.domandeBloccanti;
    return Array.isArray(l) ? l.map(String).filter((id) => ID_RE.test(id)) : [];
  }
  /**
   * L'id della domanda che la pratica aspetta (`D-12`), o ''. `fb.status` e `fb.statusReason` già in chiaro e
   * canonici: chi ha lo stato illeggibile non chiede. PURA.
   */
  function domandaCheAspetta(fb) {
    if (!fb) return '';
    const status = String(fb.status || '');
    const bloccanti = domandeBloccantiDi(fb);
    if (bloccanti.length && STATI_CHE_ASPETTANO.includes(status)) return bloccanti[0];
    const id = String(fb.domandaId || '');
    const motivi = ATTESE_CON_DOMANDA[status];
    return ID_RE.test(id) && motivi && motivi.includes(String(fb.statusReason || '')) ? id : '';
  }

  /**
   * «Segna fidato» mette questo feedback anche in coda (#2617, #3225, D-451)? La regola del server, e quella con cui
   * Gestione lo promette. Mai un segnalato (`segnalato`: anche da un giudice solo), né chi aspetta la sua origine, una
   * domanda o un'altra decisione. `fb` come per domandaCheAspetta. PURA.
   */
  function entraColSi(fb, { segnalato = false } = {}) {
    if (!fb || segnalato || domandaCheAspetta(fb)) return false;
    const status = String(fb.status || '');
    const motivo = String(fb.statusReason || '');
    if (status === 'unlabeled') return motivo !== 'attesa_origine';
    if (status === 'aligned') return true;
    return status === 'design' && ['', 'judges', 'chiede_fiducia'].includes(motivo);
  }

  // «Discutiamone» (SPEC-SEDI §4.5): con la parola d'ordine «owner non fidato» davanti, una sola incollata apre la
  // sessione cloud con tutto quello che serve; senza, resta la riga per una sessione locale.
  function rigaDiscuti(id) { return `Discutiamo la domanda ${id}`; }
  // La stessa etichetta la toglie il main quando l'owner reincolla in Gestione la riga copiata.
  const ETICHETTA_PAROLA = "Parola d'ordine";
  const ETICHETTA_PAROLA_RE = new RegExp(`^${ETICHETTA_PAROLA.replace(/['’]/g, "['’]")}\\s*:\\s*`, 'i');
  function testoDiscuti(id, parola) {
    const p = typeof parola === 'string' ? parola.trim() : '';
    return p ? `${ETICHETTA_PAROLA}: ${p}\n${rigaDiscuti(id)}` : rigaDiscuti(id);
  }

  // Il no del giudice di design (#3431): le parole con cui lo legge l'owner, le stesse nella domanda che scrive il
  // server e sulla card in Gestione.
  const FORME_DESIGN = Object.freeze({
    contrario: 'No: va contro i principi di Filo.',
    opzione: 'No come comportamento predefinito, sì come personalizzazione.',
  });
  const TESTI_DESIGN = Object.freeze({ principio: 'Principio', voleva: 'Cosa voleva', consiglio: 'Consiglio' });
  /** La forma e i tre testi di un verdetto, o '' se non è un design o è di prima, col solo ragionamento. PURA. */
  function testoDelDesign(v) {
    if (!isOggetto(v) || v.class !== 'design' || !ha(FORME_DESIGN, v.forma)) return '';
    const testi = Object.keys(TESTI_DESIGN).filter((k) => typeof v[k] === 'string' && v[k].trim());
    return [FORME_DESIGN[v.forma], ...testi.map((k) => `${TESTI_DESIGN[k]}: ${v[k].trim()}`)].join('\n');
  }

  global.SN_DOMANDE = {
    FORME_DESIGN, TESTI_DESIGN, testoDelDesign,
    PRIORITA, STATI, SCHEDE, FIDUCIA, ORIGINI, COLLEGAMENTI, TETTI, TETTI_SMISTAMENTO, tettoTestoSmistamento, FORMA_OWNER, CHIAVI_AUTOMAZIONE, CHIAVI_MANOPOLA, TIPI, CAMPI_DOMANDA, CAMPI_DEL_SERVER, ID_RE,
    INTESTAZIONE_PASSI, linkPasso, passiPerOpzione, titoloGruppoPassi, righePassi,
    TOCCA_OWNER, NIENTE_MANUTENTORE, TIPI_DOMANDA, PULSANTI_DA_FARE, daFare, etichettaOpzione, riscritta, CHI_LAVORA, riceveOriginale, testiPerChiLavora, numeroScritto, numeriDaTradurre, traduciNumeri,
    validaAzione, validaDomanda, validaProposta, bozzaCaricata, controllaTestoOwner, controllaFormaOwner, righeDi, paroleDi, etichettaAzione, ordina, raggruppa, schedaDi, senzaTestoNonFidato, assorbitaIn, idDi, numeroDi, riprende, controllaBlocca, testiVisibili,
    AZIONI_CHE_RIPRENDONO, riprendeIlLavoro, DEL_COMPITO, vietataAlCompito, mittenteRisposta, rigaDiscuti, testoDiscuti, ETICHETTA_PAROLA, ETICHETTA_PAROLA_RE,
    STATI_CHE_ASPETTANO, ATTESE_CON_DOMANDA, domandeBloccantiDi, domandaCheAspetta, entraColSi,
  };

})(typeof globalThis !== 'undefined' ? globalThis : self);
