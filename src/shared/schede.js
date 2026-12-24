// Le schede dei feedback per il manutentore (SPEC-RIDISEGNO-LAVORO.md § 2) e la risposta del giro di lettura (SPEC-FILA § 3.4).
// Unica fonte per gli script dell'app e per il server (bake-shared → functions/src/routine/schedeCondivise.js).
// Prove: tests/unit/schede.test.mjs, tests/unit/giroLettura.test.mjs, functions/test/giro-lettura-3042.test.js.

(function (global) {
  'use strict';

  // La forma della scheda salvata nel feedback: cambia quando cambiano i campi, e chi legge una versione che non sa la dice.
  const VERSIONE = 1;
  const STATI_CHIUSI = Object.freeze(['done', 'archived', 'attack_confirmed', 'spam_confirmed']);
  const VALIDI = Object.freeze(['si', 'no', 'dubbio', 'non letto']);
  const TIPI = Object.freeze(['bug', 'feature', 'design', 'processo', 'sicurezza', 'documento']);
  const AREE = Object.freeze(['chat-filo', 'home', 'editor', 'browser-schede', 'impostazioni', 'gestione-owner', 'feedback-app',
    'server-filo-security', 'routine-script', 'test', 'sito', 'pacchetti-rilasci', 'deck-builder', 'altro']);
  // Una scheda sta sotto i 200 token di riassunto: 32 KB serializzata sono dieci volte il massimo dei suoi campi.
  const MAX_BYTE = 32 * 1024;
  // I 200 token della spec, in caratteri col fattore di SN_FILO_CONTESTO. Scritto qui perché il server incorpora questo
  // modulo da solo (#1680.1): l'uguaglianza col fattore la tiene tests/unit/schede.test.mjs.
  const RIASSUNTO_TOKEN = 200;
  const CARATTERI_PER_TOKEN = 2;
  const RIASSUNTO_MAX = RIASSUNTO_TOKEN * CARATTERI_PER_TOKEN;
  // Gli incroci confrontano i file probabili coi rami solo nella forma di git: un glob, una graffa, un numero di riga, un
  // percorso fuori dal repo non si confrontano, e una scheda che li porta non è buona.
  const FILE_NON_CONFRONTABILE = /[*?[\]{}]|:\d+(?::\d+)?$/;
  // SPEC-FILA § 3.5: una fusione vera tocca 6 file di mediana e 25 al novantesimo percentile; il server li usa per la fila.
  const FILE_MAX = 30;
  // I campi a scelta fissa della lettura (§ 3.5): arrivano al manutentore anche da un feedback non fidato.
  const TESTER = Object.freeze(['subito', 'a_volte', 'mai']);
  const GRANDEZZE = Object.freeze(['piccolo', 'medio', 'grande']);
  const CAMPI_DELLA_LETTURA = Object.freeze(['tester', 'grandezza', 'decisioni_owner', 'residuo']);

  const numeroPulito = (n) => String(n == null ? '' : n).replace(/^#/, '');

  /** Un file probabile come lo scrive l'agente, nella forma che si confronta: barre normali, senza «./» in testa. PURA. */
  function fileNormale(p) {
    return String(p == null ? '' : p).trim().replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/^(\.\/)+/, '');
  }

  /** Il file (già normale, relativo alla radice) non si può confrontare coi rami: vuoto, fuori dal repo, glob o riga. PURA. */
  function fileStorto(v) {
    return !v || /^([A-Za-z]:|\/|~)/.test(v) || v.split('/').indexOf('..') >= 0 || FILE_NON_CONFRONTABILE.test(v);
  }

  /**
   * I motivi per cui una scheda non è buona (vuoto = buona). `completa`: anche i campi della lettura (§ 3.5), che il giro
   * di lettura scrive sempre e le schede di prima non hanno. PURA.
   */
  function validaScheda(s, num, { completa = false } = {}) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) return ['non è un oggetto JSON'];
    const m = [];
    const testo = (k, max) => {
      if (typeof s[k] !== 'string' || !s[k].trim()) m.push(`manca «${k}»`);
      else if (max && s[k].length > max) m.push(`«${k}» è lungo ${s[k].length} caratteri, il massimo è ${max}`);
    };
    const elenco = (k, max) => {
      if (!Array.isArray(s[k]) || s[k].some((x) => typeof x !== 'string')) m.push(`«${k}» non è un elenco di testi`);
      else if (max && s[k].length > max) m.push(`«${k}» ha ${s[k].length} voci, il massimo è ${max}`);
    };
    if (numeroPulito(s.numero) !== numeroPulito(num)) m.push(`«numero» è ${JSON.stringify(s.numero)}, non ${num}`);
    testo('titolo_breve', 80);
    testo('riassunto', RIASSUNTO_MAX);
    testo('prova', 1000);
    if (VALIDI.indexOf(s.valido) < 0) m.push(`«valido» deve essere uno fra ${VALIDI.join(', ')}`);
    if (TIPI.indexOf(s.tipo) < 0 && s.valido !== 'non letto') m.push(`«tipo» deve essere uno fra ${TIPI.join(', ')}`);
    if (AREE.indexOf(s.area) < 0 && s.valido !== 'non letto') m.push(`«area» deve essere una fra ${AREE.join(', ')}`);
    if (typeof s.urgente !== 'boolean') m.push('«urgente» deve essere true o false');
    elenco('file_probabili', FILE_MAX);
    const storte = (Array.isArray(s.file_probabili) ? s.file_probabili : []).filter((f) => typeof f === 'string' && fileStorto(fileNormale(f)));
    if (storte.length) m.push(`«file_probabili» vuole un percorso per voce come lo stampa git, relativo alla radice (le cartelle finiscono con «/»), senza glob, graffe né numero di riga: non ${storte.slice(0, 3).map((f) => JSON.stringify(f)).join(', ')}`);
    elenco('doppione_di');
    elenco('parole_chiave', 10);
    if (s.risolto_su_main !== null && typeof s.risolto_su_main !== 'string') m.push('«risolto_su_main» è uno sha con la riga, o null');
    if (s.valido === 'no' && !String(s.prova || '').trim()) m.push('«valido: no» vuole la prova');
    if (s.valido !== 'non letto') {
      const c = (k) => completa || s[k] !== undefined;
      if (c('tester') && TESTER.indexOf(s.tester) < 0) m.push(`«tester» deve essere uno fra ${TESTER.join(', ')}`);
      if (c('grandezza') && GRANDEZZE.indexOf(s.grandezza) < 0) m.push(`«grandezza» deve essere una fra ${GRANDEZZE.join(', ')}`);
      for (const k of ['decisioni_owner', 'residuo']) if (c(k) && typeof s[k] !== 'boolean') m.push(`«${k}» deve essere true o false`);
    }
    return m;
  }

  // ── Il giro di lettura (SPEC-FILA § 3.4) ──────────────────────────────────
  // La risposta dell'agente che legge va al manutentore, che non riceve testo non fidato: solo numeri e valori da elenco.
  // Il tetto, il massimo per giro e le regole dell'archiviazione li applica decidiGiro, non la memoria dell'agente.
  const VERSIONE_GIRO = 1;
  const ESITI_GIRO = Object.freeze(['fila', 'rimandato', 'catalogo', 'fermo', 'archivia']);
  // La risposta del sotto-agente Haiku sui feedback vecchi, e la conclusione del controllo che l'agente rifà da sé.
  const CONTROLLI = Object.freeze(['ancora_valido', 'gia_risolto', 'superato']);
  const VERIFICHE = Object.freeze(['ancora_valido', 'gia_risolto', 'superato', 'doppione']);
  // `suite` e `corsa` (#3411): cosa dicono le corse della suite di una segnalazione «rosso su main». Li scrive il comando
  // del giro, non l'agente; `corsa` è l'id della corsa di GitHub in cui la prova è rossa.
  const CHIAVI_VOCE = Object.freeze(['numero', 'esito', 'ordine', 'controllo', 'verifica', 'doppione_di', 'suite', 'corsa']);
  const SUITE_GIRO = Object.freeze(['rossa', 'verde']);
  const NON_PIU_DA_FARE = Object.freeze(['gia_risolto', 'superato']);
  // Perché una voce resta a 1 «da giudicare» invece dell'esito chiesto: testi fissi, li legge il manutentore.
  const DECLASSATI = Object.freeze({
    oltre_il_massimo: 'oltre il massimo di promossi per giro',
    fila_piena: 'la fila non ha posto sotto il tetto',
    archivio_senza_controllo: 'archiviazione di un feedback vecchio senza il «già risolto» o «superato» del controllo',
    archivio_senza_verifica: 'archiviazione senza la conclusione dell\'agente',
    fermo_senza_domanda: 'fermo senza la domanda per l\'owner',
  });
  const NUMERO = /^\d{1,7}(\.\d{1,4})?$/;

  /** Il numero di una voce, se è un numero di feedback (stringa o intero); '' altrimenti. PURA. */
  function numeroDellaVoce(v) {
    if (typeof v === 'number' && Number.isInteger(v) && v > 0) return String(v);
    if (typeof v !== 'string') return '';
    const n = numeroPulito(v.trim());
    return NUMERO.test(n) ? n : '';
  }

  /**
   * Il formato della risposta dell'agente: solo chiavi note e valori da elenco, ogni numero fra i `candidati`
   * ([{ numero, controllo }], `controllo` true per i feedback a cui tocca Haiku). I motivi non ripetono mai il valore
   * rifiutato: è testo che arriva da chi ha letto il non fidato. → { ok, errori }. PURA.
   */
  function validaEsitoGiro(e, candidati) {
    const errori = [];
    const perNum = new Map((candidati || []).map((c) => [numeroPulito(c.numero), c]));
    if (!e || typeof e !== 'object' || Array.isArray(e)) return { ok: false, errori: ['la risposta non è un oggetto JSON'] };
    if (Object.keys(e).some((k) => k !== 'versione' && k !== 'voci')) errori.push('la risposta ha una chiave fuori dall\'elenco (versione, voci)');
    if (e.versione !== VERSIONE_GIRO) errori.push(`«versione» deve essere ${VERSIONE_GIRO}`);
    if (!Array.isArray(e.voci)) return { ok: false, errori: errori.concat('«voci» non è un elenco') };
    if (e.voci.length > perNum.size) errori.push(`${e.voci.length} voci per ${perNum.size} feedback del giro`);
    const visti = new Set();
    const ordini = new Set();
    e.voci.forEach((v, i) => {
      const dove = `voce ${i + 1}`;
      if (!v || typeof v !== 'object' || Array.isArray(v)) { errori.push(`${dove}: non è un oggetto`); return; }
      if (Object.keys(v).some((k) => CHIAVI_VOCE.indexOf(k) < 0)) errori.push(`${dove}: una chiave fuori dall'elenco (${CHIAVI_VOCE.join(', ')})`);
      const num = numeroDellaVoce(v.numero);
      if (!num) { errori.push(`${dove}: «numero» non è un numero di feedback`); return; }
      const c = perNum.get(num);
      const qui = `${dove} (#${num})`;
      if (!c) { errori.push(`${qui}: non è fra i feedback del giro`); return; }
      if (visti.has(num)) errori.push(`${qui}: giudicato due volte`);
      visti.add(num);
      const fuori = (k, elenco) => { if (elenco.indexOf(v[k]) < 0) errori.push(`${qui}: «${k}» fuori elenco (${elenco.join(', ')}; niente testo libero)`); };
      fuori('esito', ESITI_GIRO);
      if (v.esito === 'fila') {
        if (!Number.isInteger(v.ordine) || v.ordine < 1 || v.ordine > 1000) errori.push(`${qui}: «ordine» è un intero da 1 in su`);
        else if (ordini.has(v.ordine)) errori.push(`${qui}: «ordine» ${v.ordine} ripetuto`);
        else ordini.add(v.ordine);
      } else if (v.ordine !== undefined) errori.push(`${qui}: «ordine» vale solo per chi va in fila`);
      if (c.controllo) {
        if (v.controllo === undefined) errori.push(`${qui}: manca «controllo», la risposta del controllo sui feedback vecchi`);
        else fuori('controllo', CONTROLLI);
      } else if (v.controllo !== undefined) errori.push(`${qui}: «controllo» c'è, ma su un feedback giovane il controllo non parte`);
      if (v.suite !== undefined) {
        fuori('suite', SUITE_GIRO);
        if (!c.rossi || !c.rossi.length) errori.push(`${qui}: «suite» vale solo per una segnalazione che segue un rosso su main`);
      }
      if (v.suite === 'rossa' ? !(Number.isSafeInteger(v.corsa) && v.corsa > 0) : v.corsa !== undefined) {
        errori.push(`${qui}: «corsa» è l'id della corsa rossa, e c'è solo con «suite: rossa»`);
      }
      if (v.verifica !== undefined) fuori('verifica', VERIFICHE);
      else if (v.esito === 'archivia') errori.push(`${qui}: un'archiviazione vuole «verifica», la conclusione del controllo rifatto`);
      else if (NON_PIU_DA_FARE.indexOf(v.controllo) >= 0) errori.push(`${qui}: col controllo che dice «${v.controllo}» serve «verifica», il controllo rifatto da capo`);
      if (v.verifica === 'doppione') {
        const o = numeroDellaVoce(v.doppione_di);
        if (!o) errori.push(`${qui}: un doppione vuole «doppione_di», il numero dell'originale`);
        else if (o === num) errori.push(`${qui}: un feedback non è il doppione di se stesso`);
      } else if (v.doppione_di !== undefined) errori.push(`${qui}: «doppione_di» vale solo con «verifica: doppione»`);
    });
    return { ok: errori.length === 0, errori };
  }

  /**
   * L'esito di una voce dopo il confronto con la suite (#3411): un «rosso su main» verde nelle ultime corse va a catalogo,
   * uno ancora rosso entra in fila anche se l'agente lo rimandava. Un'archiviazione resta (la correzione può essere più
   * nuova dell'ultima corsa), e così un fermo ancora rosso, che aspetta l'owner. PURA.
   */
  function esitoConSuite(v) {
    if (v.suite === 'verde' && v.esito !== 'archivia') return 'catalogo';
    if (v.suite === 'rossa' && (v.esito === 'rimandato' || v.esito === 'catalogo')) return 'fila';
    return v.esito;
  }

  /**
   * Cosa si applica di una risposta già valida (validaEsitoGiro): in fila al massimo `maxFila` e `posti`, nell'ordine
   * dell'agente, poi chi ci entra per la suite (esitoConSuite); gli altri meritevoli restano rimandati. Un'archiviazione passa con un doppione, o con la conclusione
   * dell'agente che un feedback vecchio ha anche dal controllo. `conDomanda`: i numeri dei fermi con la domanda pronta.
   * → { fila, rimandati, catalogo, fermi, archivia: [{ numero, motivo, doppioneDi? }], declassati, nonGiudicati,
   * rosse: [{ numero, corsa }], verdi: [numero] } (le ultime due: chi in fila o a catalogo ci va dalla suite). PURA.
   */
  function decidiGiro(e, candidati, { maxFila = 20, posti = Infinity, conDomanda = null } = {}) {
    const perNum = new Map((candidati || []).map((c) => [numeroPulito(c.numero), c]));
    const out = { fila: [], rimandati: [], catalogo: [], fermi: [], archivia: [], declassati: [], nonGiudicati: [], rosse: [], verdi: [] };
    const corse = new Map();
    const declassa = (numero, da, motivo) => { out.declassati.push({ numero, da, motivo }); out.rimandati.push(numero); };
    const inFila = [];
    const giudicati = new Set();
    for (const v of (e && e.voci) || []) {
      const numero = numeroDellaVoce(v.numero);
      const c = perNum.get(numero);
      if (!c || giudicati.has(numero)) continue;
      giudicati.add(numero);
      const esito = esitoConSuite(v);
      if (esito === 'fila') {
        inFila.push({ numero, ordine: v.esito === 'fila' ? v.ordine : Infinity });
        if (v.suite === 'rossa') corse.set(numero, v.corsa);
      } else if (esito === 'catalogo') {
        out.catalogo.push(numero);
        if (v.suite === 'verde') out.verdi.push(numero);
      } else if (esito === 'rimandato') out.rimandati.push(numero);
      else if (esito === 'fermo') {
        if (conDomanda && !conDomanda.has(numero)) declassa(numero, 'fermo', 'fermo_senza_domanda');
        else out.fermi.push(numero);
      } else if (esito === 'archivia') {
        if (v.verifica === 'doppione') out.archivia.push({ numero, motivo: 'doppione', doppioneDi: numeroDellaVoce(v.doppione_di) });
        else if (NON_PIU_DA_FARE.indexOf(v.verifica) < 0) declassa(numero, 'archivia', 'archivio_senza_verifica');
        else if (c.controllo && NON_PIU_DA_FARE.indexOf(v.controllo) < 0) declassa(numero, 'archivia', 'archivio_senza_controllo');
        else out.archivia.push({ numero, motivo: v.verifica });
      }
    }
    // Chi entra per la suite non ha un ordine: dopo gli altri, come li ha letti l'agente (Infinity meno Infinity non ordina).
    inFila.sort((a, b) => (a.ordine === b.ordine ? 0 : a.ordine - b.ordine));
    const entrano = Math.max(0, Math.min(maxFila, posti));
    inFila.forEach((x, i) => {
      if (i < entrano) {
        out.fila.push(x.numero);
        if (corse.has(x.numero)) out.rosse.push({ numero: x.numero, corsa: corse.get(x.numero) });
      } else declassa(x.numero, 'fila', i < maxFila ? 'fila_piena' : 'oltre_il_massimo');
    });
    for (const n of perNum.keys()) if (!giudicati.has(n)) out.nonGiudicati.push(n);
    return out;
  }

  // Doppioni e unioni sulla fila (SPEC-FILA § 3.6, #3043): la risposta dell'agente che li cerca, anche lei a scelte fisse.
  const VERSIONE_DOPPIONI = 1;
  const UNIONE_MAX = 20;
  const UNIONI_MAX = 50;

  /**
   * `{ versione, unioni: [[N, M, …]], doppioni: [{ numero, doppione_di }] }`: chi si unisce o si archivia sta in `unibili`
   * (le 2 non partite e i promossi del giro), l'originale di un doppione in `originali` (tutta la fila); ogni numero al più
   * in un posto. → { ok, errori, unioni, doppioni: [{ numero, doppioneDi }] }. PURA.
   */
  function validaDoppioni(e, unibili, originali) {
    const pulisci = (l) => new Set((l || []).map((n) => numeroPulito(String(n))));
    const ammessi = pulisci(unibili);
    const originaliOk = pulisci(originali || unibili);
    const errori = [];
    if (!e || typeof e !== 'object' || Array.isArray(e)) return { ok: false, errori: ['la risposta non è un oggetto JSON'], unioni: [], doppioni: [] };
    if (Object.keys(e).some((k) => ['versione', 'unioni', 'doppioni'].indexOf(k) < 0)) errori.push('la risposta ha una chiave fuori dall\'elenco (versione, unioni, doppioni)');
    if (e.versione !== VERSIONE_DOPPIONI) errori.push(`«versione» deve essere ${VERSIONE_DOPPIONI}`);
    const unioni = Array.isArray(e.unioni) ? e.unioni : (e.unioni === undefined ? [] : null);
    const doppioni = Array.isArray(e.doppioni) ? e.doppioni : (e.doppioni === undefined ? [] : null);
    if (!unioni) errori.push('«unioni» non è un elenco');
    if (!doppioni) errori.push('«doppioni» non è un elenco');
    if (!unioni || !doppioni) return { ok: false, errori, unioni: [], doppioni: [] };
    if (unioni.length > UNIONI_MAX) errori.push(`${unioni.length} unioni: al più ${UNIONI_MAX}`);
    const visti = new Set();
    const usa = (num, dove) => {
      if (!num) { errori.push(`${dove}: non è un numero di feedback`); return false; }
      if (!ammessi.has(num)) { errori.push(`${dove} (#${num}): non è una 2 non partita della fila né un promosso del giro`); return false; }
      if (visti.has(num)) { errori.push(`${dove} (#${num}): sta già in un'altra unione o doppione`); return false; }
      visti.add(num);
      return true;
    };
    const outU = [];
    unioni.forEach((g, i) => {
      const dove = `unione ${i + 1}`;
      if (!Array.isArray(g) || g.length < 2 || g.length > UNIONE_MAX) { errori.push(`${dove}: un elenco da 2 a ${UNIONE_MAX} numeri`); return; }
      const nums = g.map((x, j) => (usa(numeroDellaVoce(x), `${dove}, voce ${j + 1}`) ? numeroDellaVoce(x) : '')).filter(Boolean);
      if (nums.length === g.length) outU.push(nums);
    });
    const outD = [];
    doppioni.forEach((d, i) => {
      const dove = `doppione ${i + 1}`;
      if (!d || typeof d !== 'object' || Array.isArray(d)) { errori.push(`${dove}: non è un oggetto`); return; }
      if (Object.keys(d).some((k) => k !== 'numero' && k !== 'doppione_di')) errori.push(`${dove}: una chiave fuori dall'elenco (numero, doppione_di)`);
      const num = numeroDellaVoce(d.numero);
      const o = numeroDellaVoce(d.doppione_di);
      if (!o || !originaliOk.has(o)) { errori.push(`${dove}: «doppione_di» è il numero dell'originale, fra la fila e i promossi`); return; }
      if (o === num) { errori.push(`${dove} (#${num}): un feedback non è il doppione di se stesso`); return; }
      if (usa(num, dove)) outD.push({ numero: num, doppioneDi: o });
    });
    // L'originale resta: non si archivia come doppione di un altro, e chi lo segue lo trova.
    const inUnione = new Set([].concat(...outU));
    for (const d of outD) {
      if (outD.some((x) => x.numero === d.doppioneDi)) errori.push(`doppione #${d.numero}: il suo originale #${d.doppioneDi} è a sua volta un doppione`);
      if (inUnione.has(d.doppioneDi)) errori.push(`doppione #${d.numero}: il suo originale #${d.doppioneDi} sta in un'unione; mettilo nell'unione`);
    }
    return { ok: errori.length === 0, errori, unioni: outU, doppioni: outD };
  }

  /**
   * I soli campi a scelta fissa di una scheda (§ 3.5), coi valori che stanno negli elenchi: arrivano al manutentore
   * anche quando la scheda l'ha scritta chi ha letto testo non fidato. Accetta la forma salvata (`campi`) o quella piana. PURA.
   */
  function sceltaFissa(s) {
    const c = s && typeof s === 'object' && s.campi && typeof s.campi === 'object' ? s.campi : (s || {});
    const out = {};
    const da = { valido: VALIDI, tipo: TIPI, area: AREE, tester: TESTER, grandezza: GRANDEZZE };
    for (const k of Object.keys(da)) if (da[k].indexOf(c[k]) >= 0) out[k] = c[k];
    for (const k of ['urgente', 'decisioni_owner', 'residuo']) if (typeof c[k] === 'boolean') out[k] = c[k];
    return out;
  }

  /** I campi dell'agente, senza quelli che timbra chi salva (`_fonte`, `_riletta`, …). PURA. */
  function campiDellAgente(s) {
    const out = {};
    for (const k of Object.keys(s || {})) if (k.charAt(0) !== '_') out[k] = s[k];
    return out;
  }

  /**
   * Quello che si cifra nel feedback: i campi, lo stato da cui la scheda è nata, la rilettura e chi l'ha scritta. `aggiornato`
   * non c'è: è l'ora della scrittura stessa, che il feedback tiene accanto in chiaro (`schedaAt`). PURA.
   */
  function perIlDocumento(s, { stato = '', at = '', modello = '', rilettura = false, fiducia = '', scrittaDa = '' } = {}) {
    return {
      v: VERSIONE,
      campi: campiDellAgente(s),
      fonte: { stato: String(stato || ''), at: String(at || ''), modello: String(modello || '') },
      ...(rilettura ? { riletta: { at: String(at || ''), modello: String(modello || '') } } : {}),
      fiducia: fiducia === 'fidato' ? 'fidato' : 'non_fidato',
      scrittaDa: String(scrittaDa || ''),
    };
  }

  /**
   * La scheda salvata nel feedback nella forma dei file della cartella delle schede: `aggiornato` è l'ora della scrittura,
   * uguale all'aggiornamento del feedback finché nessuno lo tocca. null se la versione non è questa. PURA.
   */
  function dalDocumento(d, { id = '', aggiornato = '' } = {}) {
    if (!d || typeof d !== 'object' || d.v !== VERSIONE || !d.campi || typeof d.campi !== 'object') return null;
    const f = d.fonte || {};
    const out = Object.assign({}, campiDellAgente(d.campi), {
      _fonte: { id: String(id), stato: String(f.stato || ''), aggiornato: String(aggiornato || ''), at: String(f.at || ''), modello: String(f.modello || '') },
      _fiducia: d.fiducia === 'fidato' ? 'fidato' : 'non_fidato',
    });
    if (d.riletta && typeof d.riletta === 'object') out._riletta = { at: String(d.riletta.at || ''), modello: String(d.riletta.modello || '') };
    return out;
  }

  global.SN_SCHEDE = {
    VERSIONE, STATI_CHIUSI, VALIDI, TIPI, AREE, MAX_BYTE, RIASSUNTO_TOKEN, RIASSUNTO_MAX,
    FILE_MAX, TESTER, GRANDEZZE, CAMPI_DELLA_LETTURA,
    validaScheda, sceltaFissa, campiDellAgente, perIlDocumento, dalDocumento, numeroPulito, fileNormale, fileStorto,
    VERSIONE_GIRO, ESITI_GIRO, CONTROLLI, VERIFICHE, DECLASSATI, validaEsitoGiro, decidiGiro, esitoConSuite, numeroDellaVoce,
    VERSIONE_DOPPIONI, UNIONE_MAX, validaDoppioni,
  };

})(typeof globalThis !== 'undefined' ? globalThis : self);
