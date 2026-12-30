// La consegna di chi lavora (#2505): criteri con la prova, elementi nuovi, classe di rischio col minimo dai percorsi e cosa
// parte dopo per classe (#2506). Unica fonte per canale, Gestione e server (bake-shared → routine/consegnaCondivisa.js).
// Prove: tests/unit/consegna.test.mjs e functions/test/consegna-2505.test.js.

(function (global) {
  'use strict';

  const VERSIONE = 1;
  // I nomi in grassetto di routines/roles/_criteri-verifica.md, nell'ordine: la sentinella li confronta col file.
  const CRITERI = Object.freeze([
    'La lamentela', 'Strade equivalenti', 'Stress', 'Sicurezza funzionale', 'Aspetto',
    'Completezza', 'Pattern', 'Miglioramenti', 'Una causa, tutte le porte', 'Oggetti e tipi', 'Prove',
    'Chi decide',
  ].map((nome, i) => Object.freeze({ n: i + 1, nome })));
  const ESITI = Object.freeze(['fatto', 'non si applica']);
  // In ordine di gravità: la classe finale è la più alta fra la dichiarata e il minimo.
  const CLASSI = Object.freeze(['visibile', 'nascosto', 'irreparabile']);
  const AZIONI = Object.freeze(['clic', 'destro', 'trascina', 'hover']);
  // Una tabella di una riga per criterio e una ventina di elementi stanno in pochi KB: il tetto ferma solo un file sbagliato.
  const MAX_BYTE = 64 * 1024;
  const MIN_PROVA = 10;
  // «L'ho guardato» non vale (#2505), in nessuna forma: una prova fatta SOLO di parole che dicono «ho controllato» senza
  // dire cosa è vaga. Basta una parola fuori da qui (un file, un caso, una strada) perché un altro abbia cosa controllare.
  const PAROLE_VAGHE = new Set(('l lo la li le ho ha abbiamo è e ed a al ai con di da in nel nella nell su sul sulla io ci '
    + 'mano occhio bene tutto tutti tutte ok okay si sì no fatto fatta fatti visto vista guardato guardata guardati '
    + 'verificato verificata verificati controllato controllata controllati provato provata provati testato testata testati '
    + 'funziona funzionano funzionante correttamente regolarmente va vanno nessun nessuno problema problemi errore errori '
    + 'manualmente già anche sempre come atteso previsto passa passano verde verdi').split(' '));

  // Le sei zone dell'irreparabile, riconosciute da ciò che il ramo tocca: elenco STRETTO, le prove non contano mai. Una voce
  // per file (o famiglia): la sentinella vuole un file vero per ognuna, nell'app e nel clone del server (#2505.1).
  const r = (s) => new RegExp(s);
  const nomi = (prima, elenco, dopo) => elenco.map((n) => r(`${prima}${n}${dopo}`));
  const ZONE = Object.freeze([
    { chiave: 'dati', nome: 'formato dei dati salvati e migrazioni',
      app: [...nomi('^src/', ['shared/storage', 'main/shim/storage', 'main/services/scritturaAtomica', 'main/cancellaTutto'], '\\.js$'),
        r('(^|/)[^/]*Migrazione\\.js$'), r('^scripts/[^/]*-migra\\.mjs$'), ...nomi('^', ['firestore', 'storage'], '\\.rules$')],
      server: [r('(^|/)[^/]*Migrazione\\.js$')] },
    // Il classificatore dei comandi e il registro delle azioni sono divisi in parti: ognuna decide livelli e conferme.
    { chiave: 'conferme', nome: 'conferme prima di un\'azione o di un comando',
      app: [...nomi('^src/shared/', ['autonomia', 'cmd[A-Z]\\w*', 'actionLevels\\w*', 'confirmUi', 'confermaSulPosto', 'eseguibili'], '\\.js$'),
        r('^src/main/confermeSopraPagina\\.js$')],
      server: [] },
    { chiave: 'uscite', nome: 'cosa esce dalla macchina',
      app: [...nomi('^src/shared/', ['urlExfil', 'livelliPrivacy', 'campiSegreti', 'feedbackCrypto', 'feedbackPublicKey'], '\\.js$'),
        ...nomi('^src/main/services/', ['segretiCustoditi', 'segretiLetti', 'testoInviato', 'safe-fetch'], '\\.js$'), r('^src/main/services/segreto/')],
      server: nomi('^functions/src/', ['feedbackCrypto', 'feedbackDecrypt'], '\\.js$') },
    // L'identità dell'installazione porta crediti e chiave personale: se non si rilegge, quelli di prima non tornano.
    { chiave: 'crediti', nome: 'crediti',
      app: [...nomi('^src/', ['shared/wallet', 'main/services/costTracker', 'main/auth/anon-auth', 'main/auth/wallet-store'], '\\.js$')],
      server: [r('^functions/src/wallet/'), r('^functions/src/routine/crediti\\.js$')] },
    { chiave: 'aggiornamento', nome: 'aggiornamento e installatore',
      app: [...nomi('^src/main/', ['updater', 'aggiornamentoRegole', 'aggiornamentoDisco', 'ancoraRilascio', 'sostitutaRilascio', 'services/versioniRitirate'], '\\.js$'), r('^src/shared/versioniRitirate\\.js$'), r('^scripts/after-pack[^/]*\\.js$'),
        r('^scripts/release-[^/]*\\.mjs$'), r('^build/'), r('^\\.github/workflows/release[^/]*\\.ya?ml$')],
      server: [] },
    // Anche chi decide se una correzione salta la seconda verifica (#4245), questo elenco compreso: o si toglierebbe da sé.
    { chiave: 'fusione', nome: 'chi può fondere o è fidato',
      app: [...nomi('^src/shared/', ['mergeApprovals', 'mittenti', 'ambiti', 'consegna'], '\\.js$'),
        ...nomi('^src/main/services/', ['mergeApprovalSignal', 'cancelloOwner'], '\\.js$'),
        ...nomi('^scripts/', ['fiducia-[^/]*', 'finish-local', 'lib/branch-integrity', 'lib/owner-merge'], '\\.mjs$'), r('^\\.github/workflows/')],
      // Anche chi decide la fiducia di un feedback o di una risposta (alla nascita, dalle radici, dalla conferma) e chi
      // decide se il controllo di sicurezza si salta (#2508).
      server: [...nomi('^functions/src/', ['fiducia[^/]*', 'fermoFiducia', 'autoApprove', 'ambitiApprovati', 'nascita', 'mittente', 'fidatoDallOwner', 'radici[^/]*'], '\\.js$'),
        ...nomi('^functions/src/domande/', ['modello', 'fiduciaAperte', 'conferma'], '\\.js$'), r('^functions/src/l5/'),
        ...nomi('^functions/src/routine/', ['mergeGate', 'ownerMerge', 'mergeApprovals', 'fusioneServer', 'ownerFiducia', 'fiduciaSessione', 'deliver', 'correzioneDiretta', 'consegna(?:Condivisa)?', 'classiVerifica', 'controlloSicurezza', 'regolaDelServer'], '\\.js$'),
        r('^\\.github/workflows/')] },
  ].map((z) => Object.freeze(z)));

  const PROVA_DI = [r('^tests/'), r('(^|/)test/'), r('\\.(test|spec)\\.[cm]?js$')];
  const INTERFACCIA = [r('^src/(pages|renderer|content|styles)/'), r('^src/.*\\.(html|css)$'), r('^site/')];

  const pulito = (p) => String(p == null ? '' : p).replace(/\\/g, '/').replace(/^\.\//, '');
  const eUnaProva = (p) => PROVA_DI.some((re) => re.test(p));

  /** I percorsi dell'app che fanno del ramo un lavoro sull'interfaccia (vuoto = non lo è). PURA. */
  function lavoroDiInterfaccia(percorsiApp) {
    return (Array.isArray(percorsiApp) ? percorsiApp : []).map(pulito)
      .filter((p) => p && !eUnaProva(p) && INTERFACCIA.some((re) => re.test(p)));
  }

  /** Il minimo senza modello: «irreparabile» se il ramo tocca una delle sei zone, altrimenti nessuno. PURA. */
  function minimoDaiPercorsi({ app = [], server = [] } = {}) {
    const zone = [];
    for (const z of ZONE) {
      const tocca = (lista, regole) => (Array.isArray(lista) ? lista : []).map(pulito)
        .filter((p) => p && !eUnaProva(p) && regole.some((re) => re.test(p)));
      const percorsi = [...tocca(app, z.app), ...tocca(server, z.server).map((p) => `server: ${p}`)];
      if (percorsi.length) zone.push({ chiave: z.chiave, nome: z.nome, percorsi });
    }
    return { classe: zone.length ? 'irreparabile' : '', zone };
  }

  /** Vale la più alta fra la dichiarata e il minimo; `decisaDa` dice quale delle due ha vinto. PURA. */
  function classeFinale(dichiarata, minimo) {
    const d = CLASSI.indexOf(String(dichiarata || ''));
    const m = CLASSI.indexOf(String(minimo || ''));
    if (m > d) return { classe: CLASSI[m], decisaDa: 'minimo' };
    return { classe: d >= 0 ? CLASSI[d] : '', decisaDa: 'chi lavora' };
  }

  const testo = (v) => (typeof v === 'string' ? v.trim() : '');
  const vaga = (t) => t.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).every((p) => PAROLE_VAGHE.has(p));
  // Una prova porta qualcosa che un altro controlla (#2505.1): un percorso o un file, un comando, un nome fra virgolette,
  // un elenco di almeno due voci (dopo i due punti, o a righe). Le parole comuni («tutto a posto») non bastano mai.
  const FILE_O_PERCORSO = /[\w.-]\/[\w.-]|\b[\w-]+\.(?:[cm]?js|ts|json|png|jpe?g|webp|md|html|css|txt|ya?ml)\b/i;
  const COMANDO = /\b(?:npm|npx|node|git)\s+\S/;
  const NOME = /«[^»]{3,}»|"[^"]{3,}"|“[^”]{3,}”/;
  const voci = (t) => t.split(/[,;\n]/).map((v) => v.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter((v) => v && !vaga(v));
  const elenco = (t) => {
    const dopo = t.indexOf(':') >= 0 ? t.slice(t.indexOf(':') + 1) : '';
    const righe = t.split('\n').filter((r) => /^\s*(?:[-*•]|\d+[.)])\s+\S/.test(r));
    return voci(dopo).length >= 2 || righe.length >= 2;
  };
  const controllabile = (t) => FILE_O_PERCORSO.test(t) || COMANDO.test(t) || NOME.test(t) || elenco(t);

  /**
   * I motivi per cui una consegna non è buona (vuoto = buona), ognuno con la riga che li ha. `interfaccia`: i percorsi
   * d'interfaccia toccati dal ramo (lavoroDiInterfaccia); con almeno uno l'elenco degli elementi nuovi è obbligatorio. PURA.
   */
  function validaConsegna(c, { interfaccia = [] } = {}) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) return ['la consegna non è un oggetto JSON'];
    const m = [];
    const righe = Array.isArray(c.criteri) ? c.criteri : null;
    if (!righe) m.push(`manca la tabella dei criteri («criteri»: una riga per ognuno dei ${CRITERI.length})`);
    else {
      for (const k of CRITERI) {
        const riga = righe.find((x) => x && Number(x.criterio) === k.n);
        const chi = `criterio ${k.n} («${k.nome}»)`;
        if (!riga) { m.push(`${chi}: manca la riga`); continue; }
        const esito = testo(riga.esito);
        if (!ESITI.includes(esito)) { m.push(`${chi}: l'esito è «${esito.slice(0, 30)}», vale ${ESITI.map((e) => `«${e}»`).join(' o ')}`); continue; }
        if (esito === 'non si applica') {
          if (testo(riga.motivo).length < MIN_PROVA) m.push(`${chi}: un criterio che non si applica si dichiara col motivo («motivo»)`);
          continue;
        }
        const prova = testo(riga.prova);
        if (!prova) m.push(`${chi}: manca la prova («prova»: il nome di un test, una schermata, un elenco)`);
        else if (prova.length < MIN_PROVA || vaga(prova) || !controllabile(prova)) m.push(`${chi}: «${prova.slice(0, 40)}» non è una prova: scrivi cosa un altro controlla senza rifare il lavoro (il nome di un test, una schermata, un elenco)`);
      }
      const doppie = righe.filter((x, i) => x && righe.findIndex((y) => y && Number(y.criterio) === Number(x.criterio)) !== i);
      if (doppie.length) m.push(`criterio ${Number(doppie[0].criterio)}: la riga c'è due volte`);
      const fuori = righe.filter((x) => !x || !CRITERI.some((k) => k.n === Number(x.criterio)));
      if (fuori.length) m.push(`la tabella ha una riga che non è uno dei ${CRITERI.length} criteri («criterio» va da 1 a ${CRITERI.length})`);
    }
    const ui = Array.isArray(interfaccia) ? interfaccia : [];
    if (c.elementi !== undefined && !Array.isArray(c.elementi)) m.push('«elementi» è un elenco');
    else if (Array.isArray(c.elementi)) {
      c.elementi.forEach((e, i) => {
        const nome = testo(e && e.elemento);
        const chi = `elemento ${i + 1}${nome ? ` («${nome.slice(0, 30)}»)` : ''}`;
        if (!nome) m.push(`${chi}: manca il nome («elemento»)`);
        if (!testo(e && e.perche)) m.push(`${chi}: manca perché non si può togliere («perche»)`);
        for (const a of AZIONI) if (!testo(e && e[a])) m.push(`${chi}: manca cosa fa ${a}, o perché non serve («${a}»)`);
      });
      if (!c.elementi.length && ui.length && testo(c.nessunElemento).length < MIN_PROVA) {
        m.push('elenco degli elementi nuovi vuoto: se il lavoro non ne aggiunge, dillo col motivo («nessunElemento»)');
      }
    } else if (ui.length) {
      m.push(`lavoro sull'interfaccia (tocca ${ui.slice(0, 3).join(', ')}${ui.length > 3 ? '…' : ''}): manca l'elenco degli elementi nuovi («elementi»)`);
    }
    // Le differenze dalla pagina di disegno (#3488): le legge chi verifica, quindi una senza motivo non copre niente.
    if (c.scostamenti !== undefined && !Array.isArray(c.scostamenti)) m.push('«scostamenti» è un elenco ([{ «cosa», «perche» }])');
    else (c.scostamenti || []).forEach((s, i) => {
      if (!testo(s && s.cosa)) m.push(`scostamento ${i + 1}: manca dove il lavoro si stacca dalla pagina («cosa»)`);
      if (testo(s && s.perche).length < MIN_PROVA) m.push(`scostamento ${i + 1}: manca il motivo («perche»)`);
    });
    const cl = c.classe;
    if (!cl || typeof cl !== 'object') m.push(`manca la classe di rischio («classe»: { «valore»: ${CLASSI.map((x) => `«${x}»`).join(', ')}, «motivo» })`);
    else {
      if (!CLASSI.includes(testo(cl.valore))) m.push(`classe di rischio: «${testo(cl.valore).slice(0, 30)}» non vale, sono ${CLASSI.map((x) => `«${x}»`).join(', ')}`);
      if (testo(cl.motivo).length < MIN_PROVA) m.push('classe di rischio: manca la riga di motivo («motivo»)');
    }
    const pt = c.provaTest;
    if (pt !== undefined && (!pt || typeof pt !== 'object' || !pt.app || !Array.isArray(pt.app.casi))) {
      m.push('«provaTest» la scrive lo strumento dei test nuovi: non è nella sua forma');
    }
    return m;
  }

  /** Un caso della prova dei test nuovi da segnalare: verde anche senza il lavoro, o non verde col lavoro. PURA. */
  function casoSegnalato(c) {
    if (!c || c.senza === 'verde') return c ? 'verde anche senza il lavoro' : '';
    return c.con !== 'verde' ? 'non verde col lavoro' : '';
  }

  // Il contratto fra strumenti e server (#2905): ogni campo che il canale attacca da sé, con la versione da cui lo manda.
  // Il server ne pretende solo quelli scritti qui, nella copia di main che incorpora al deploy. Un campo nuovo: CONTRATTO + 1.
  const CONTRATTO = 1;
  const CAMPI_DEGLI_STRUMENTI = Object.freeze({ sha: 1, consegna: 1, provaTest: 1 });

  /**
   * Un campo degli strumenti che manca dalla consegna: '' se il server non lo chiede ancora, 'strumenti_vecchi' se chi
   * consegna dichiara un contratto di prima (nessuno = 0), 'incompleta' se lo strumento sapeva mandarlo. PURA.
   */
  function campoMancante(campo, dichiarato) {
    const da = Object.prototype.hasOwnProperty.call(CAMPI_DEGLI_STRUMENTI, campo) ? CAMPI_DEGLI_STRUMENTI[campo] : 0;
    if (!da) return '';
    return (Number.isInteger(dichiarato) && dichiarato > 0 ? dichiarato : 0) < da ? 'strumenti_vecchi' : 'incompleta';
  }

  // Cosa parte dopo la consegna, per classe (#2506): una verifica sola col mandato corto (unaVerificaSola), o la catena
  // di verifiche piene di sempre. Lo sguardo è spento finché il suo esito non arriva da un biglietto che chi lavora
  // non ha: un «sì» registrabile da chi lavora è un'autoapprovazione. Lo sforzo per classe sta in routineModelli.js.
  const PARTI = Object.freeze(['verifica', 'catena']);
  const CAMPO_CLASSI = 'classiVerifica';
  const CAP_CLASSE = Object.freeze(['cap3', 'cap2', 'cap1']);
  const CAP_MIN = 0;
  const CAP_MAX = 10;
  // Un bilancio assente vale quello generale di Automazioni (cap3/cap2/cap1), cioè i giri di oggi.
  const PARTENZA_CLASSI = Object.freeze({
    visibile: Object.freeze({ parte: 'verifica', cap3: 2, cap2: 1, cap1: 0 }),
    nascosto: Object.freeze({ parte: 'verifica', cap3: 2, cap2: 1, cap1: 0 }),
    irreparabile: Object.freeze({ parte: 'catena' }),
  });

  const capValido = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isInteger(n) && n >= CAP_MIN && n <= CAP_MAX ? n : null;
  };

  /**
   * Le regole per classe dalla config (`config/routines.classiVerifica`): una parte che non vale prende quella di
   * partenza, un bilancio assente o tolto resta null (= quello generale). Sempre tutte e tre le classi. PURA.
   */
  function regoleClassi(raw) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const out = {};
    for (const classe of CLASSI) {
      const p = PARTENZA_CLASSI[classe];
      const v = src[classe] && typeof src[classe] === 'object' ? src[classe] : {};
      const r = { parte: PARTI.includes(v.parte) ? v.parte : p.parte };
      for (const k of CAP_CLASSE) r[k] = Object.prototype.hasOwnProperty.call(v, k) ? capValido(v[k]) : capValido(p[k]);
      out[classe] = Object.freeze(r);
    }
    return Object.freeze(out);
  }

  /** La classe della consegna, o «irreparabile» (il percorso di oggi) se manca. PURA. */
  const classeDelLavoro = (classe) => (CLASSI.includes(String(classe || '')) ? String(classe) : 'irreparabile');

  /**
   * La regola del giro di verifica: la parte e i bilanci, quelli della classe o, dove mancano, i generali
   * (`capsGenerali`, cap3/cap2/cap1 di config/routines). Senza classe: la catena di oggi. PURA.
   */
  function regolaDelGiro(regole, delGiro, capsGenerali) {
    const r = regoleClassi(regole)[classeDelLavoro(delGiro)];
    const g = capsGenerali && typeof capsGenerali === 'object' ? capsGenerali : {};
    const caps = {};
    for (const k of CAP_CLASSE) caps[k] = r[k] !== null ? r[k] : g[k];
    return { classe: classeDelLavoro(delGiro), parte: r.parte, caps };
  }

  /**
   * Il giro ha una verifica sola: la correzione dei rilievi va dritta al controllo di sicurezza (deciso il 27/12/2026,
   * #4245). Mai per un lavoro irreparabile, qualunque parte abbia, né per uno senza classe; se il lavoro è fidato lo
   * guarda il server (correzioneDiretta.js). `giro`: regolaDelGiro. PURA.
   */
  function unaVerificaSola(giro) {
    const g = giro && typeof giro === 'object' ? giro : {};
    return classeDelLavoro(g.classe) !== 'irreparabile' && g.parte === 'verifica';
  }

  /**
   * L'ambito del verificatore: con la parte «verifica» il primo giro ha il mandato corto, e una correzione che torna in
   * verifica lo stesso ha il controllo stretto sui rilievi (chiusura): un irreparabile a cui l'owner ha dato una verifica,
   * un lavoro non fidato, una classe non calcolabile, il giro locale. La catena verifica sempre da capo. `ultima`: il tipo dell'ultima consegna
   * `fixed` ('correzione', 'riallineamento', …). Il riallineamento lo decide prima chi chiama. PURA.
   */
  function ambitoDellaVerifica(parte, ultima) {
    if (parte !== 'verifica') return 'pieno';
    return ultima === 'correzione' ? 'chiusura' : 'corto';
  }

  const CAMPI_CLASSE = Object.freeze(['parte', ...CAP_CLASSE]);

  /**
   * Una scelta sola dell'owner in Automazioni: una classe, un campo, un valore. Un bilancio vuoto torna a quello
   * generale (valore null); un valore storto si rifiuta dicendo cosa vale, mai aggiustato in silenzio. PURA.
   * @returns {{ok:true, classe:string, campo:string, valore:(string|number|null)}|{ok:false, testo:string}}
   */
  function validaSceltaClasse(patch) {
    const p = patch && typeof patch === 'object' ? patch : {};
    if (!CLASSI.includes(p.classe)) return { ok: false, testo: `Classe sconosciuta: vale una fra ${CLASSI.join(', ')}. Non salvato.` };
    if (!CAMPI_CLASSE.includes(p.campo)) return { ok: false, testo: 'Si sceglie cosa parte o un bilancio. Non salvato.' };
    if (p.campo === 'parte') {
      return PARTI.includes(p.valore) ? { ok: true, classe: p.classe, campo: p.campo, valore: p.valore }
        : { ok: false, testo: `Cosa parte: vale uno fra ${PARTI.join(', ')}. Non salvato.` };
    }
    if (p.valore === null || p.valore === undefined || String(p.valore).trim() === '') return { ok: true, classe: p.classe, campo: p.campo, valore: null };
    const n = capValido(String(p.valore).trim());
    return n === null ? { ok: false, testo: `Un bilancio è un intero da ${CAP_MIN} a ${CAP_MAX}, o vuoto per quello generale. Non salvato.` }
      : { ok: true, classe: p.classe, campo: p.campo, valore: n };
  }

  /** Il percorso della sola foglia scelta in config/routines: salvarne una non riscrive le altre. PURA. */
  const percorsoClasse = (classe, campo) => [CAMPO_CLASSI, classe, campo].join('.');

  global.SN_CONSEGNA = Object.freeze({
    VERSIONE, CRITERI, ESITI, CLASSI, AZIONI, ZONE, MAX_BYTE,
    PARTI, CAMPO_CLASSI, CAP_CLASSE, CAP_MIN, CAP_MAX, PARTENZA_CLASSI,
    validaConsegna, lavoroDiInterfaccia, minimoDaiPercorsi, classeFinale, casoSegnalato,
    CONTRATTO, CAMPI_DEGLI_STRUMENTI, campoMancante,
    regoleClassi, classeDelLavoro, regolaDelGiro, unaVerificaSola, ambitoDellaVerifica,
    CAMPI_CLASSE, validaSceltaClasse, percorsoClasse,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
