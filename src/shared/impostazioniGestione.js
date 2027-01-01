// Le impostazioni di Gestione che la chat dell'owner legge e cambia (#2249): nome, valori ammessi, quale messaggio della
// pagina le legge e le scrive. Logica pura: niente rete. I limiti vengono dai moduli delle pagine, mai copiati qui.
// Le usa src/main/services/azioni/gestione.js; prove in tests/unit/gestioneDaChat.test.mjs.
(function (global) {
  'use strict';

  const A = () => global.SN_CONST.AUTOMATION;
  const cifra = (n) => global.SN_NUMERI.cifra(n, { min: 0, max: 2 });

  const SEZIONI = Object.freeze({
    utenti: 'Inviti e utenti', automation: 'Automazioni', crediti: 'Crediti', stats: 'In pausa', predefiniti: 'Modelli predefiniti',
  });
  const indirizzo = (v) => `filo://manage/manage.html#${v.sezione}`;
  const dove = (v) => `L'utente lo cambia a mano in Gestione, scheda «${SEZIONI[v.sezione]}» (${indirizzo(v)}).`;

  // Un messaggio di lettura per gruppo. `guardia`: la lettura che fallisce quando il documento non si legge, dove quella
  // del gruppo risponde col valore di fabbrica e un «spento» non letto passerebbe per vero.
  const LETTURE = Object.freeze({
    utenti: { type: 'WALLET_OWNER_OVERVIEW' },
    ingresso: { type: 'AUTOMATION_GET', guardia: 'AUTOMATION_JUDGE_BUDGET_GET' },
    routine: { type: 'AUTOMATION_GET', guardia: 'AUTOMATION_SESSIONS_GET' },
    bilanci: { type: 'AUTOMATION_CAPS_GET' },
    sessioni: { type: 'AUTOMATION_SESSIONS_GET' },
    manutentore: { type: 'MANUTENTORE_RECAP_GET' },
    classi: { type: 'AUTOMATION_CLASSI_GET' },
    fasi: { type: 'AUTOMATION_ROLE_MODELS_GET' },
    giudici: { type: 'AUTOMATION_JUDGE_BUDGET_GET' },
    tempoGiudici: { type: 'SUPPORT_MODELS_GET' },
    crediti: { type: 'ROUTINE_CREDITI_GET' },
    redteam: { type: 'REDTEAM_OPEN_GET' },
    tentativi: { type: 'REDTEAM_LIMITI' },
    bacheca: { type: 'IN_PAUSA_GET', campi: { nome: 'bacheca' } },
    mazzi: { type: 'IN_PAUSA_GET', campi: { nome: 'mazzi' } },
    predefiniti: { type: 'DEFAULTS_GET' },
    supporto: { type: 'SUPPORT_MODELS_GET' },
    chiusura: { type: 'ROUTINE_CHIUSURA_GET' },
    versioni: { type: 'VERSIONI_RITIRATE_GET' },
  });

  // ── Costruttori ─────────────────────────────────────────────────────────────
  const interruttore = (v) => ({ tipo: 'bool', ...v });
  // Un campo semplice: stesso nome nella risposta e nel messaggio che scrive.
  const campo = (type, k, resto = {}) => ({
    scrivi: (x) => ({ type, [k]: x === null && resto.vuotoSulFilo !== undefined ? resto.vuotoSulFilo : x }),
    dentro: (r) => r[k],
    ...resto,
  });

  function utenti() {
    const M = global.SN_MANOPOLE_LIMITE;
    const scrivi = (k) => (x) => ({ type: 'WALLET_OWNER_KNOBS_SET', patch: { [k]: x } });
    const dentro = (k) => (r) => (r.knobs || (r.overview && r.overview.config) || {})[k];
    const valida = (k) => (x) => M.controlla({ [k]: x });
    const comuni = (k) => ({ gruppo: 'utenti', sezione: 'utenti', campo: k, scrivi: scrivi(k), dentro: dentro(k), valida: valida(k) });
    return [
      ...M.NUMERICHE.map((n) => ({
        ...comuni(n.chiave), chiave: n.chiave, nome: n.etichetta, tipo: 'num', unita: n.unita, min: n.min, max: n.max, intero: n.intero, aiuto: n.aiuto,
        // Il tetto elargibile non esiste più (#3148): chi lo chiede con quel nome trova il limite che l'ha sostituito.
        ...(n.chiave === 'limiteSettimanaleUsd' ? {
          alias: ['tetto elargibile', 'tetto elargibile dei crediti', 'tetto dei crediti', 'crediti elargibili', 'tetto dei regali', 'quota crediti'],
          nota: 'Il tetto elargibile dei crediti non c\'è più: i crediti non si regalano, ogni posto ha questo limite a settimana. Chi resta fuori perché Filo è pieno dipende da «Posti massimi».',
        } : {}),
        ...(n.chiave === 'postiMassimi' ? { alias: ['persone massime', 'quante persone possono entrare'] } : {}),
      })),
      { ...comuni('chiaviAnthropic'), chiave: 'chiaviAnthropic', nome: 'Chiavi Anthropic', tipo: 'chiavi', alias: ['credito mensile', 'credito anthropic'], aiuto: M.AIUTO_CHIAVE },
      interruttore({ ...comuni('ripiegoPagamento'), chiave: 'ripiegoPagamento', nome: 'Ripiego a pagamento', aiuto: M.AIUTO_RIPIEGO }),
    ];
  }

  function interruttoriDellAutomazione() {
    const auto = (g, nome, alias, aiuto) => interruttore({
      gruppo: 'ingresso', sezione: 'automation', campo: `autoApprove.${g}`, chiave: `autoApprove.${g}`, nome, alias, aiuto, allenta: 'acceso',
      dentro: (r) => (r.autoApprove || {})[g], scrivi: (x) => ({ type: 'AUTOMATION_SET', autoApprove: { [g]: x } }),
    });
    const uno = (gruppo, k, nome, alias, aiuto) => interruttore({
      gruppo, sezione: 'automation', campo: k, chiave: k, nome, alias, aiuto, allenta: 'acceso', ...campo('AUTOMATION_SET', k),
    });
    return [
      { ...uno('routine', 'routinesEnabled', 'Routine autonome', ['routine', 'lavoro autonomo'], 'Spente, le sessioni automatiche partono ma non fanno niente e i feedback restano in coda.'), allenta: null },
      uno('ingresso', 'enabled', 'Modalità automatica', ['automatismo', 'approvazione automatica'], 'Accesa, i feedback giudicati sicuri entrano in coda da soli. Spenta, li approvi tu uno per uno.'),
      auto('fidato', 'Entrano in coda da soli: fidati', ['fidati'], 'Ritrovamenti delle routine e allarmi nati da un lavoro rimasto pulito.'),
      auto('non_fidato', 'Entrano in coda da soli: non fidati', ['non fidati'], 'Utenti, Filo per conto di un utente, e quello che scrive un lavoro che ha letto testo di utenti.'),
      uno('routine', 'lavoriServer', 'Lavori server alle routine', ['lavori server'], 'Le routine lavorano anche i lavori server fidati, su filo-security.'),
    ];
  }

  function bilanci() {
    const num = (k, nome, min, max, aiuto, resto = {}) => ({
      gruppo: 'bilanci', sezione: 'automation', campo: k, chiave: k, nome, tipo: 'num', intero: true, unita: '', min, max, aiuto,
      ...campo('AUTOMATION_CAPS_SET', k, resto),
    });
    const { CAP_MIN, CAP_MAX } = A();
    return [
      num('cap3', 'Correzioni per i lavori che non risolvono (livello 3)', CAP_MIN, CAP_MAX, 'Quante volte torna indietro un lavoro che non risolve il problema nella maggior parte dei casi.'),
      num('cap2', 'Correzioni per i lavori a metà (livello 2)', CAP_MIN, CAP_MAX, 'Quante volte torna indietro un lavoro che in una parte non rara dei casi non risolve.'),
      num('cap1', 'Correzioni per i casi rari (livello 1)', CAP_MIN, CAP_MAX, 'Quante volte torna indietro un lavoro per un caso molto raro.'),
      num('tettoVerifiche', 'Verifiche in tutto per un lavoro', A().TETTO_VERIFICHE_MIN, A().TETTO_VERIFICHE_MAX, 'Superato il tetto il lavoro si ferma come coi bilanci finiti.'),
      num('costiTettoGiorno', 'Allarme oltre $/giorno', A().COSTI_TETTO_MIN, A().COSTI_TETTO_MAX,
        'Se in un giorno OpenRouter o Google Cloud spendono di più, il manutentore cerca il perché.',
        { unita: '$', vuoto: 'nessun tetto', vuotoSulFilo: false, alias: ['allarme di spesa', 'tetto di spesa al giorno'] }),
      num('googleSogliaGiorno', 'Soglia Google, €/giorno', A().GOOGLE_SOGLIA_MIN, A().GOOGLE_SOGLIA_MAX,
        'Se la stima del conto Google di ieri la supera, il manutentore viene svegliato; tre giorni di fila sopra, un allarme in Gestione.',
        {
          unita: '€', intero: false, vuoto: 'nessuna soglia, nessun allarme', vuotoSulFilo: false, alias: ['soglia del conto Google', 'allarme del conto Google'],
          // Il salvataggio arrotonda al centesimo: detto prima, non dopo il sì.
          valida: (x) => (Math.abs(x * 100 - Math.round(x * 100)) < 1e-6 ? { ok: true } : { ok: false, testo: 'Soglia Google: al massimo due decimali' }),
        }),
      {
        gruppo: 'bilanci', sezione: 'automation', campo: 'fixInstructions', chiave: 'fixInstructions', nome: 'Istruzioni per chi corregge', tipo: 'testo', max: A().FIX_INSTRUCTIONS_MAX,
        // È un ordine agli agenti che scrivono il codice di Filo: chi lo cambia lo deve voler fare.
        allenta: 'sempre', vuoto: 'vale il testo del server', aiuto: 'Il testo che chi corregge riceve quando una verifica trova qualcosa.', ...campo('AUTOMATION_CAPS_SET', 'fixInstructions'),
      },
    ];
  }

  function sessioni() {
    const S = global.SN_ROUTINE_SESSIONI;
    const { min, max } = S.limiti();
    const base = (k, nome, resto) => ({
      gruppo: 'sessioni', sezione: 'automation', campo: k, chiave: k, nome, ...campo('AUTOMATION_SESSIONS_SET', k), valida: (x) => S.valida({ [k]: x }), ...resto,
    });
    const num = (k, nome, lo, hi, aiuto, resto = {}) => base(k, nome, { tipo: 'num', intero: true, unita: '', min: lo, max: hi, aiuto, ...resto });
    const acceso = (k, nome, aiuto, resto = {}) => base(k, nome, interruttore({ aiuto, ...resto }));
    // Sul server questi tre sono «escluso», in pagina «in uso»: qui vale il verso della pagina.
    const alContrario = (k, chiave, nome, aiuto, resto) => acceso(k, nome, aiuto, {
      chiave, dentro: (r) => (typeof r[k] === 'boolean' ? !r[k] : undefined), scrivi: (x) => ({ type: 'AUTOMATION_SESSIONS_SET', [k]: !x }), valida: (x) => S.valida({ [k]: !x }), ...resto,
    });
    const G = S.GIRO_NUMERI;
    const giro = (k, aiuto) => num(k, G[k][2], G[k][0], G[k][1], aiuto);
    return [
      num('maxSessions', 'Freno d\'emergenza', min, max, 'Il massimo di sessioni insieme. Quante ne lavorano lo decide il manutentore, mai oltre questo numero.', { alias: ['sessioni in parallelo', 'sessioni insieme'] }),
      base('priorityAccount', 'Account prioritario', { tipo: 'scelta', opzioni: [['', 'Si alternano'], ['A', 'Prima A'], ['B', 'Prima B']], alias: ['prima a', 'prima b'], aiuto: 'Si parte sempre da quello scelto finché non è esaurito o in pausa.' }),
      alContrario('accountAOff', 'accountA', 'Account A in uso', 'Escluso, da lì non parte più nessuna sessione.', { alias: ['account a'] }),
      alContrario('accountBOff', 'accountB', 'Account B in uso', 'Escluso, da lì non parte più nessuna sessione.', { alias: ['account b'] }),
      acceso('manutentoreAcceso', 'Manutentore', 'Acceso, sceglie cosa lavorare e quanto in parallelo, e scrive il recap.'),
      alContrario('riservatiOff', 'riservati', 'Routine riservati', 'Accesa, il manutentore e i compiti senza feedback partono da lì.', { alias: ['riservati'] }),
      num('riservatiTetto', 'Sessioni della routine riservati insieme', 1, max, 'Per i compiti; contano anche fra le sessioni in parallelo.', { alias: ['sessioni sue insieme'] }),
      acceso('filaAccesa', 'Fila', 'Accesa, l\'ordine dei lavori lo dà la fila. Spenta, quello del manutentore.', { alias: ['fila accesa'] }),
      num('filaTetto', 'Tetto della fila', 1, S.FILA_TETTO_MAX, 'Oltre questo numero di lavori in fila il manutentore non ne aggiunge altri.'),
      base('filaSogliaIncagliatoOre', 'Incagliato dopo (ore)', { tipo: 'num', intero: false, unita: 'ore', min: 0.01, max: S.FILA_SOGLIA_MAX_ORE, aiuto: 'Dopo quante ore un lavoro che blocca gli altri viene segnalato.' }),
      base('filaEsclusi', 'File esclusi dal confronto', { tipo: 'elenco', aiuto: 'Due lavori che toccano questi file partono lo stesso. Una cartella finisce con «/».' }),
      giro('filaMinimo', 'Quanti lavori in fila cerca di tenere il manutentore: sotto, fa leggere altri feedback.'),
      giro('giroQuanti', 'Quanti feedback legge un giro di lettura.'),
      giro('giroMaxFila', 'Quanti ne può mettere in fila un giro, al massimo.'),
      giro('giroControlloDopoGiorni', 'Un feedback nato da più giorni di così si confronta prima col codice di adesso.'),
      {
        gruppo: 'manutentore', sezione: 'automation', campo: 'ordine', chiave: 'ordineManutentore', nome: 'Ordine del manutentore', tipo: 'elenco', vuoto: 'per priorità',
        aiuto: 'I numeri dei feedback che si accendono per primi, in ordine.', ...campo('MANUTENTORE_ORDINE_SET', 'ordine'), dentro: (r) => (r.stato ? r.stato.ordine : r.ordine),
        valida: (x) => {
          if (!x.length) return { ok: true };
          const o = global.SN_MANUTENTORE_ORDINE.leggiOrdine(x.join(' '));
          return o.ok ? { ok: true, valori: { ordine: o.numeri } } : { ok: false, testo: `Ordine del manutentore: ${o.motivo}` };
        },
      },
    ];
  }

  const NOMI_CLASSE = Object.freeze({ visibile: 'visibile', nascosto: 'nascosto', irreparabile: 'irreparabile' });
  function classi() {
    const C = global.SN_CONSEGNA;
    const parti = global.SN_ROUTINE_MODELLI.NOMI_PARTI;
    return C.CLASSI.flatMap((classe) => C.CAMPI_CLASSE.map((k) => ({
      gruppo: 'classi', sezione: 'automation', campo: `${classe}.${k}`, chiave: `classe.${classe}.${k}`,
      nome: k === 'parte' ? `Dopo la consegna, classe ${NOMI_CLASSE[classe]}: cosa parte` : `Dopo la consegna, classe ${NOMI_CLASSE[classe]}: correzioni di livello ${k.slice(3)}`,
      ...(k === 'parte' ? { tipo: 'scelta', opzioni: C.PARTI.map((p) => [p, parti[p]]), aiuto: 'Una verifica sola col mandato corto, o verifiche piene dopo ogni correzione.' }
        : { tipo: 'num', intero: true, unita: '', min: C.CAP_MIN, max: C.CAP_MAX, vuoto: 'quello generale', aiuto: 'Quante correzioni si pagano per i lavori di questa classe.' }),
      dentro: (r) => ((r.classi || {})[classe] || {})[k],
      scrivi: (x) => ({ type: 'AUTOMATION_CLASSI_SET', classe, campo: k, valore: x }),
      valida: (x) => C.validaSceltaClasse({ classe, campo: k, valore: x }),
    })));
  }

  function fasi() {
    const R = global.SN_ROUTINE_MODELLI;
    return R.RUOLI.flatMap((ruolo) => Object.keys(R.SCELTE).map((k) => ({
      gruppo: 'fasi', sezione: 'automation', campo: `${ruolo.id}.${k}`, chiave: `fase.${ruolo.id}.${k}`,
      nome: `${k === 'model' ? 'Modello' : 'Sforzo'} della fase «${ruolo.nome}»`, tipo: 'scelta',
      opzioni: [['', R.vuotoDi(ruolo.id, k)], ...R.SCELTE[k].map((s) => [s.id, s.nome])],
      aiuto: 'Con cosa lavora questa fase, dal prossimo biglietto.',
      dentro: (r) => ((r.roleModels || {})[ruolo.id] || {})[k],
      scrivi: (x) => ({ type: 'AUTOMATION_ROLE_MODELS_SET', ruolo: ruolo.id, campo: k, valore: x }),
      valida: (x) => R.valida({ ruolo: ruolo.id, campo: k, valore: x }),
    })));
  }

  function giudici() {
    const R = global.SN_SPESA_GIUDICI.REGOLE;
    const uno = (k, regola, nome, resto) => ({
      gruppo: 'giudici', sezione: 'automation', campo: k, chiave: k, nome, tipo: 'num', min: regola.min, max: regola.max, fabbrica: regola.fabbrica,
      ...campo('AUTOMATION_JUDGE_BUDGET_SET', k), valida: (x) => global.SN_SPESA_GIUDICI.valida({ [k]: x }), ...resto,
    });
    return [
      uno('tettoUsd', R.tetto, 'Tetto di spesa dei giudici (dollari al giorno)', { unita: '$', intero: false, alias: ['tetto dei giudici', 'tetto di spesa dei giudici', 'tetto di spesa dei giudici al giorno'], aiuto: 'Quanto possono spendere in un giorno i giudici per i feedback di chi non è fidato.' }),
      uno('maxCaratteri', R.caratteri, 'Feedback più lungo che i giudici leggono (caratteri)', { unita: 'caratteri', intero: true, aiuto: 'Un feedback più lungo non passa dai giudici.' }),
      uno('settimanaUsd', R.settimana, 'Budget dei modelli del server (dollari a settimana)', {
        unita: '$', intero: false, alias: ['budget dei giudici', 'budget settimanale dei giudici', 'spesa dei giudici questa settimana', 'quanto hanno speso i giudici questa settimana'],
        aiuto: 'Quanto possono costare in una settimana giudici, riassunto e pulizia del testo: un cambio di modello che porterebbe oltre viene rifiutato.',
        // La spesa vera accanto al budget: un messaggio in più, chiesto solo quando la voce si legge da vicino.
        numeri: { type: 'COSTI_MODELLI_GET', frase: (r, budget) => {
          const SG = global.SN_SPESA_GIUDICI;
          const riga = SG.rigaBudget(r.conto, budget);
          return `${riga.speso}, ${riga.previsto}. ${(SG.perPosto(r.righe) || []).join('; ')}`.trim();
        } },
      }),
      {
        gruppo: 'tempoGiudici', sezione: 'automation', campo: 'judgeTimeoutMs', chiave: 'judgeTimeoutSecondi', nome: 'Timeout dei giudici (secondi)', tipo: 'num', intero: true, unita: 'secondi',
        min: A().JUDGE_TIMEOUT_MIN_S, max: A().JUDGE_TIMEOUT_MAX_S, fabbrica: A().JUDGE_TIMEOUT_DEFAULT_S, aiuto: 'Quanto Filo aspetta la risposta di ogni giudice.',
        dentro: (r) => (r.models ? (Number(r.models.judgeTimeoutMs) > 0 ? Math.round(r.models.judgeTimeoutMs / 1000) : A().JUDGE_TIMEOUT_DEFAULT_S) : undefined),
        scrivi: (x) => ({ type: 'SUPPORT_MODELS_UPDATE', judgeTimeoutMs: x * 1000 }),
      },
    ];
  }

  function crediti() {
    const C = global.SN_ROUTINE_CREDITI;
    const uno = (k, nome, resto) => ({
      gruppo: 'crediti', sezione: 'crediti', campo: k, chiave: k, nome, min: C.REGOLE[k].min, max: C.REGOLE[k].max, tipo: C.RINNOVI.includes(k) ? 'data' : 'num', intero: false,
      dentro: (r) => (r.numeri || {})[k], scrivi: (x) => ({ type: 'ROUTINE_CREDITI_SET', [k]: x }), valida: (x) => C.valida({ [k]: x }), ...resto,
    });
    return [
      uno('riservaA', 'Riserva dell\'account A', { unita: '%', vuoto: 'nessuna', aiuto: 'La parte della settimana di A che resta alle tue sessioni.' }),
      uno('tettoB', 'Tetto dell\'account B', { unita: '%', vuoto: 'nessuno', aiuto: 'Fin dove le routine possono usare la settimana di B.' }),
      uno('usdPer100', 'Taratura', { unita: '$', vuoto: `di partenza (${cifra(C.TARATURA_PREDEFINITA)} $)`, aiuto: 'Quanti dollari di routine valgono il 100% di una settimana.' }),
      uno('rinnovoA', 'Rinnovo dell\'account A', { vuoto: `${C.RINNOVI_PREDEFINITI.rinnovoA} (ora di Roma)`, aiuto: 'Un rinnovo qualsiasi della settimana di A: vale ogni sette giorni da lì.' }),
      uno('rinnovoB', 'Rinnovo dell\'account B', { vuoto: `${C.RINNOVI_PREDEFINITI.rinnovoB} (ora di Roma)`, aiuto: 'Un rinnovo qualsiasi della settimana di B: vale ogni sette giorni da lì.' }),
      uno('provaFino', 'Prova fino a', { unita: '%', vuoto: `di partenza (${cifra(C.PROVA_FINO_PREDEFINITA)}%)`, aiuto: 'Oltre il 100% stimato si prova un lavoro alla volta, fino a qui.' }),
    ];
  }

  function inPausa() {
    const limite = (k, etichetta, aiuto) => ({
      gruppo: 'tentativi', sezione: 'stats', campo: k, chiave: `redteam.${k}`, nome: `Red Team: ${etichetta.toLowerCase()}`, alias: [etichetta], tipo: 'num', intero: true, unita: '', ...campo('REDTEAM_LIMITI', k), aiuto,
      // Gli intervalli li sa solo il server, che li manda con la lettura.
      regole: (r) => (r && r.regole && r.regole[k]) || null,
    });
    const aperto = (gruppo, nome, aiuto, scrivi) => interruttore({
      gruppo, sezione: 'stats', campo: 'openToAll', chiave: `aperto.${gruppo}`, nome, aiuto, allenta: 'acceso', dentro: (r) => r.openToAll, scrivi,
    });
    return [
      aperto('redteam', 'Red Team aperto a tutti', 'Spento, il Red Team lo vedi solo tu.', (x) => ({ type: 'REDTEAM_OPEN_SET', openToAll: x })),
      limite('perUserDay', 'Tentativi al giorno per account', 'Quanti attacchi può mandare un account in un giorno.'),
      limite('globalDay', 'Tentativi al giorno in tutto', 'Quanti attacchi in un giorno, sommando tutti.'),
      aperto('bacheca', 'Bacheca aperta a tutti', 'Spenta, gli altri trovano solo le loro segnalazioni.', (x) => ({ type: 'IN_PAUSA_SET', nome: 'bacheca', openToAll: x })),
      aperto('mazzi', 'Deck builder aperto a tutti', 'Spento, il Deck builder dei Mazzi lo vedi solo tu.', (x) => ({ type: 'IN_PAUSA_SET', nome: 'mazzi', openToAll: x })),
    ];
  }

  let elenco = null;
  function voci() {
    if (!elenco) {
      elenco = Object.freeze([
        ...utenti(), ...interruttoriDellAutomazione(), ...sessioni(), ...bilanci(), ...classi(), ...fasi(), ...giudici(), ...crediti(), ...inPausa(), global.SN_VERSIONI_RITIRATE.voce(),
        ...global.SN_IMPOSTAZIONI_GESTIONE_MODELLI.voci(),
      ].map((v) => Object.freeze(v)));
    }
    return elenco;
  }
  const FUORI = 'Chiavi e parole d’ordine, inviti, limiti personali, compiti ricorrenti con la loro domanda finale, e l’elenco dei soprannomi dei modelli (ragionamento e host di ognuno) si cambiano solo nella pagina Gestione.';

  // ── Trovare una voce ────────────────────────────────────────────────────────
  const senzaAccenti = (t) => String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/([a-z])([A-Z])/g, '$1 $2');
  const piano = (t) => senzaAccenti(t).toLowerCase().replace(/[^a-z0-9$%]+/g, ' ').trim();
  const VUOTE = new Set(['il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'una', 'di', 'del', 'dei', 'della', 'delle', 'degli', 'dell', 'per', 'e', 'al', 'ai', 'da', 'in', 'l', 'che', 'filo', 'gestione', 'impostazione', 'impostazioni']);
  // «Tetto dell'account A» nomina un account, «tetto a 80» no: la lettera è un nome se è maiuscola dentro la frase, dopo
  // «account» o in fondo. Presa per una preposizione, «A» trovava la voce di B.
  function parole(t) {
    const p = senzaAccenti(t).split(/[^A-Za-z0-9$%]+/).filter(Boolean);
    const eNome = (x, i) => i > 0 && (x === 'A' || i === p.length - 1 || /^account$/i.test(p[i - 1]));
    return p.filter((x, i) => (/^a$/i.test(x) ? eNome(x, i) : !VUOTE.has(x.toLowerCase()))).map((x) => x.toLowerCase());
  }
  const nomiDi = (v) => [v.chiave, v.nome, ...(v.alias || [])];
  // La regola delle parole è quella della lettura delle Preferenze: «posto» trova «posti».
  const R = () => global.SN_VOCI_IMPOSTAZIONI;
  let indice = null;
  function indici() {
    if (!indice) {
      indice = voci().map((v) => {
        const nomi = nomiDi(v).flatMap(parole);
        return { v, detti: new Set(nomiDi(v).map((n) => parole(n).join(' '))), nomi, tutto: [...nomi, ...parole(v.aiuto), ...parole(SEZIONI[v.sezione])] };
      });
    }
    return indice;
  }

  /** La voce che `testo` nomina: { voce } | { candidate } (più d'una o nessuna). Per cambiare: mai a indovinare. PURA. */
  function trova(testo) {
    const t = piano(testo);
    const p = parole(testo);
    if (!t || !p.length) return { candidate: [] };
    const sua = voci().filter((v) => piano(v.chiave) === t);
    if (sua.length === 1) return { voce: sua[0] };
    const passi = [
      (x) => x.detti.has(p.join(' ')),
      (x) => p.every((w) => x.nomi.some((n) => R().stessaParola(n, w))),
      (x) => p.every((w) => R().combacia(x.nomi.join(' '), w)),
    ];
    for (const passo of passi) {
      const buone = indici().filter(passo).map((x) => x.v);
      if (buone.length === 1) return { voce: buone[0] };
      if (buone.length) return { candidate: buone };
    }
    return { candidate: [] };
  }

  /** Le voci che c'entrano con la ricerca, per leggere: tutte le parole, se no almeno una, se no tutte. PURA. */
  function cerca(testo) {
    const p = parole(testo).filter((w) => !R().NON_CERCARE.has(w));
    if (!p.length) return { voci: voci(), trovate: true };
    for (const come of ['every', 'some']) {
      const buone = indici().filter((x) => p[come]((w) => R().combacia(x.tutto.join(' '), w))).map((x) => x.v);
      if (buone.length) return { voci: buone, trovate: true };
    }
    return { voci: voci(), trovate: false };
  }

  // ── Leggere un valore dalle risposte ────────────────────────────────────────
  /** Il valore dentro la risposta del suo gruppo; `undefined` = non letto, mai scambiato per spento o zero. PURA. */
  function valoreIn(v, risposta) {
    if (!risposta || risposta.ok === false || risposta.letto === false) return undefined;
    let x;
    try { x = v.dentro(risposta); } catch (_) { return undefined; }
    if (x === undefined) return undefined;
    if (x === null) return v.tipo === 'bool' ? undefined : null;
    return x;
  }

  // ── Scrivere un valore ──────────────────────────────────────────────────────
  const VUOTO_DETTO = /^(vuoto|nessuno|nessuna|niente|togli|toglilo|toglila|predefinito|di partenza|default|di fabbrica|generale|null)$/i;
  // Per un elenco che ha una sua lista di partenza: «togli» lo svuota, «predefinito» la rimette.
  const TOLTO = /^(vuoto|nessuno|nessuna|niente|togli|toglilo|toglila|null)$/i;
  const UNITA = Object.freeze({
    $: '\\$|usd|dollari|dollaro', '€': '€|eur|euro', '%': '%|per ?cento', minuti: 'min(?:uti|uto)?', ore: 'h|or[ae]', secondi: 's|sec(?:ondi|ondo)?', giorni: 'giorn[io]', caratteri: 'caratteri', token: 'token', '×': 'x|×',
  });
  const no = (testo) => ({ ok: false, testo: String(testo).replace(/\s*Non salvato\.\s*$/, '').replace(/\.\s*$/, '') });

  function numero(v, raw, regole) {
    let t = String(raw).trim();
    if (/^\+/.test(t)) return no(`${v.nome}: serve il valore finale, non quanto aggiungere`);
    const u = UNITA[v.unita];
    if (u) t = t.replace(new RegExp(`^(?:${u})\\s*(?=\\d)`, 'i'), '').replace(new RegExp(`(\\d)\\s*(?:${u})$`, 'i'), '$1').trim();
    // «1.500 $» sono millecinquecento anche dove i decimali valgono; un numero vero è già un numero.
    const m = typeof raw === 'number' ? NaN : global.SN_NUMERI.migliaia(t);
    const r = global.SN_CAMPO_NUMERO.controlla(Number.isFinite(m) ? m : t, { min: regole.min, max: regole.max, intero: v.intero, etichetta: v.nome });
    return r.ok ? { ok: true, valore: r.valore } : no(r.testo);
  }

  function lista(raw) {
    return (Array.isArray(raw) ? raw : String(raw).split(/[\n,]/)).map((x) => String(x).trim()).filter(Boolean);
  }
  function elencoNuovo(raw, attuale) {
    const m = typeof raw === 'string' ? /^\s*(aggiungi|togli)\s*:?\s+([\s\S]+)$/i.exec(raw) : null;
    if (!m) return lista(raw);
    const ora = Array.isArray(attuale) ? attuale : [];
    const pezzi = lista(m[2]);
    const via = new Set(pezzi.map((x) => x.toLowerCase()));
    return m[1].toLowerCase() === 'togli' ? ora.filter((x) => !via.has(String(x).toLowerCase())) : [...ora, ...pezzi];
  }

  function chiaviDa(raw) {
    if (Array.isArray(raw)) return raw;
    const t = String(raw).trim();
    if (t.startsWith('[')) { try { return JSON.parse(t); } catch (_) { return null; } }
    const out = [];
    for (const p of t.split(/\s*[;\n]\s*/).filter(Boolean)) {
      const m = /^(?:giorno\s*)?(\d{1,2})\s*[:=]\s*\$?\s*([\d.,]+)\s*(?:\$|usd|dollari)?$/i.exec(p);
      if (!m) return null;
      const migliaia = global.SN_NUMERI.migliaia(m[2]);
      out.push({ rinnovoGiorno: Number(m[1]), importoUsd: Number.isFinite(migliaia) ? migliaia : Number(m[2].replace(',', '.')) });
    }
    return out;
  }

  /**
   * Il valore scritto a parole nella forma che la pagina manderebbe: { ok, valore } o { ok:false, testo }. Niente si
   * aggiusta in silenzio. `attuale`: il valore di adesso, per «aggiungi»/«togli» di un elenco; `risposta`: la lettura del gruppo. PURA.
   */
  function normalizza(v, raw, { attuale, risposta } = {}) {
    const vuoto = raw === null || raw === undefined || (typeof raw === 'string' && (!raw.trim() || VUOTO_DETTO.test(raw.trim())));
    let r;
    if (v.tipo === 'testo') {
      const t = raw === null || raw === undefined || (typeof raw === 'string' && VUOTO_DETTO.test(raw.trim())) ? '' : String(raw).trim();
      if (v.max && t.length > v.max) return no(`${v.nome}: ${cifra(t.length)} caratteri, ne stanno ${cifra(v.max)}`);
      return { ok: true, valore: t };
    }
    // Un campo vuoto mandato per sbaglio non toglie niente: per togliere serve la parola.
    if (raw === undefined || raw === null || (typeof raw === 'string' && !raw.trim())) return no(`${v.nome}: manca il valore`);
    // Una voce coi controlli suoi (una catena di modelli); `undefined` = vale la regola del suo tipo.
    const suoi = v.daTesto ? v.daTesto(raw, { attuale, risposta, vuoto }) : undefined;
    if (suoi) return suoi.ok ? suoi : no(suoi.testo);
    if (v.tipo === 'num' || v.tipo === 'data') {
      if (vuoto) {
        if (v.fabbrica !== undefined) return { ok: true, valore: v.fabbrica };
        return v.vuoto ? { ok: true, valore: null } : no(`${v.nome}: ci vuole un numero`);
      }
      if (typeof raw === 'boolean') return no(`${v.nome}: ci vuole ${v.tipo === 'data' ? 'un giorno e un\'ora' : 'un numero'}`);
    }
    if (v.tipo === 'num') {
      const regole = v.regole ? v.regole(risposta) : v;
      if (!regole) return no(`${v.nome}: non so quali valori sono ammessi, il server non li ha detti`);
      r = numero(v, raw, regole);
    } else if (v.tipo === 'data') {
      r = typeof raw === 'number' ? { ok: true, valore: raw } : { ok: true, valore: String(raw).trim().replace(/^(\d{4}-\d{2}-\d{2})\s+/, '$1T') };
    } else if (v.tipo === 'bool') {
      const t = piano(raw);
      const b = /^(apert[ao]( a tutti)?|apri|in uso)$/.test(t) ? true : /^(chius[ao]|chiudi|in pausa|esclus[ao]|solo per me)$/.test(t) ? false : global.SN_PREF.parsePrefBool(raw);
      r = typeof b === 'boolean' ? { ok: true, valore: b } : no(`${v.nome}: vale acceso o spento`);
    } else if (v.tipo === 'scelta') {
      const t = piano(raw);
      const o = v.opzioni.find(([id, nome]) => piano(id) === t || piano(nome) === t) || (vuoto ? v.opzioni.find(([id]) => id === '') : null);
      r = o ? { ok: true, valore: o[0] } : no(`${v.nome}: vale uno fra ${ammessi(v)}`);
    } else if (v.tipo === 'elenco') {
      const lista = vuoto ? (v.diSerie && !TOLTO.test(String(raw).trim()) ? v.diSerie() : []) : elencoNuovo(raw, attuale);
      r = { ok: true, valore: v.pulisci ? v.pulisci(lista) : lista };
    } else {
      const c = vuoto ? null : chiaviDa(raw);
      r = c ? { ok: true, valore: c } : no(`${v.nome}: ${ammessi(v)}`);
    }
    if (!r.ok || !v.valida || r.valore === null) return r;
    const e = v.valida(r.valore);
    if (!e.ok) return no(e.testo);
    // La forma che il validatore della pagina scrive: un rinnovo diventa un istante, un elenco perde i doppioni.
    const suo = ['data', 'elenco', 'chiavi'].includes(v.tipo) && e.valori ? e.valori[v.campo] : undefined;
    return { ok: true, valore: suo === undefined ? r.valore : suo };
  }

  const uguali = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // ── Dirlo a parole ──────────────────────────────────────────────────────────
  const conUnita = (n, u) => (!u ? cifra(n) : u === '%' ? `${cifra(n)}%` : u === '×' ? `×${cifra(n)}` : `${cifra(n)} ${u}`);
  function data(ms) {
    try { return new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ms)); } catch (_) { return String(ms); }
  }
  /** Un valore in parole; non letto è un trattino. PURA. */
  function dillo(v, x) {
    if (x === undefined) return '—';
    if (v.detto) return v.detto(x);
    if (x === null || (x === '' && (v.tipo === 'testo' || v.tipo === 'modelli'))) return v.vuoto || 'non impostato';
    switch (v.tipo) {
      case 'num': return Number.isFinite(Number(x)) ? conUnita(Number(x), v.unita) : String(x);
      case 'bool': return x ? 'acceso' : 'spento';
      case 'scelta': return (v.opzioni.find(([id]) => id === x) || [x, String(x)])[1];
      case 'data': return data(x);
      case 'elenco': return Array.isArray(x) && x.length ? x.join(', ') : (v.vuoto || 'nessuno');
      case 'chiavi': return Array.isArray(x) && x.length ? x.map((k) => `giorno ${k && k.rinnovoGiorno}: ${cifra(k && k.importoUsd)} $`).join('; ') : 'nessuna';
      default: return String(x);
    }
  }
  /** I valori ammessi in poche parole, per il modello e per un rifiuto. PURA. */
  function ammessi(v, risposta) {
    if (v.ammessi) return v.ammessi();
    switch (v.tipo) {
      case 'num': {
        const r = v.regole ? v.regole(risposta) : v;
        const f = r ? `da ${cifra(r.min)} a ${conUnita(r.max, v.unita)}` : 'un numero';
        return v.vuoto ? `${f}, o «togli»` : f;
      }
      case 'bool': return 'acceso o spento';
      case 'scelta': return v.opzioni.map(([id, nome]) => (id ? id : `«${nome}»`)).join(', ');
      case 'data': return 'giorno e ora, come 2026-12-22 19:00, o «togli»';
      case 'elenco': return 'l\'elenco intero separato da virgole, o «aggiungi …», «togli …»';
      case 'chiavi': return 'tutte le chiavi, come «5: 100; 20: 50» (giorno di rinnovo: dollari)';
      default: return `un testo${v.max ? ` fino a ${cifra(v.max)} caratteri` : ''}, o «togli»`;
    }
  }

  /** Passare da `prima` a `dopo` toglie un controllo? Allora serve la parola «conferma». PURA. */
  function allenta(v, dopo, prima) {
    if (v.allenta === 'toglie') return !Array.isArray(prima) || !Array.isArray(dopo) || prima.some((x) => !dopo.includes(x));
    return v.allenta === 'sempre' || (v.allenta === 'acceso' && dopo === true);
  }
  /** Il riquadro con la parola, per chi annulla da un tasto un cambio che metteva un controllo. PURA. */
  function confermaAnnullo(fraseCambio) {
    return {
      title: 'Gestione: rimetti com\'era',
      text: `Com'era prima c'era un controllo in meno, e vale per tutto Filo, non solo per te.\n\nRimetti com'era prima di: ${String(fraseCambio || '').trim()}.`,
      okLabel: 'Rimetti', reversibile: true,
    };
  }
  /** Di un elenco lungo, cosa entra e cosa esce: due liste intere una sotto l'altra non lo fanno vedere. PURA. */
  function differenza(v, prima, dopo) {
    if (v.tipo !== 'elenco' || !Array.isArray(prima) || !Array.isArray(dopo) || !prima.length) return '';
    const [entra, esce] = [dopo.filter((x) => !prima.includes(x)), prima.filter((x) => !dopo.includes(x))];
    return [entra.length ? `Entra: ${entra.join(', ')}.` : '', esce.length ? `Esce: ${esce.join(', ')}.` : ''].filter(Boolean).join(' ');
  }
  /** Il valore è un testo che non ha scritto Filo? Nelle frasi sta in un riquadro. PURA. */
  const libera = (v) => v.tipo === 'testo' || v.tipo === 'elenco';
  /** Si può riscrivere questo valore? «Non impostato» no, dove la pagina non ha un modo di toglierlo. PURA. */
  function riscrivibile(v, x) {
    return x !== undefined && (x !== null || !!v.vuoto);
  }

  global.SN_IMPOSTAZIONI_GESTIONE = Object.freeze({
    SEZIONI, LETTURE, FUORI, voci, trova, cerca, valoreIn, normalizza, uguali, dillo, ammessi, allenta, differenza, confermaAnnullo, libera, riscrivibile, dove, indirizzo,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
