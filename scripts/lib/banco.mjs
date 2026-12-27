// La logica pura del banco delle prestazioni (#3182): i numeri e le loro famiglie, il rumore, il confronto fra due
// corse con la regola del passo «senza compromessi», le righe del registro di GitHub. Niente I/O.
// Prove: tests/unit/banco.test.mjs. Corsa: tests/banco/, comandi: scripts/banco*.mjs.

// `esatto`: deve uscire identico fra due corse dello stesso commit (non dipende dalla macchina). Gli altri hanno una
// fascia di rumore misurata; `minimo` (assoluto) e `minimoRel` (relativo) sono le differenze sotto le quali non si
// guarda nemmeno la fascia: lo stesso albero contro sé stesso dava «meglio» a ricalcoli -1,1% e heap del main -2,4%.
export const NUMERI = Object.freeze([
  { chiave: 'richieste', famiglia: 'conteggi', esatto: true, unita: '', nome: 'richieste filo://' },
  { chiave: 'byteScript', famiglia: 'conteggi', esatto: true, unita: 'B', nome: 'byte di script' },
  { chiave: 'byteCss', famiglia: 'conteggi', esatto: true, unita: 'B', nome: 'byte di CSS' },
  { chiave: 'messaggi', famiglia: 'conteggi', esatto: true, unita: '', nome: 'messaggi pagina→main' },
  // Un avviso o un fumetto arrivati tardi aggiungono qualche elemento: nella stessa corsa si sono visti ±20 su 2000.
  { chiave: 'nodi', famiglia: 'conteggi', esatto: false, minimo: 20, unita: '', nome: 'elementi del DOM a riposo' },
  // I messaggi che partono da un orologio, dal fuoco della finestra o da un frame (elenco in scenari.json): quanti ne
  // cadono nella misura dipende dall'attimo, come quante volte il motore ricalcola. Si confrontano con la fascia.
  { chiave: 'messaggiDelTempo', famiglia: 'conteggi', esatto: false, minimo: 2, unita: '', nome: 'messaggi a tempo' },
  { chiave: 'layout', famiglia: 'conteggi', esatto: false, minimo: 2, minimoRel: 0.03, unita: '', nome: 'layout' },
  { chiave: 'stili', famiglia: 'conteggi', esatto: false, minimo: 2, minimoRel: 0.03, unita: '', nome: 'ricalcoli di stile' },
  // Senza minimo: un'attività lunga in più dove non ce n'erano (il clic che blocca la pagina per 100 ms) deve vedersi.
  { chiave: 'lunghe', famiglia: 'conteggi', esatto: false, unita: '', nome: 'attività sopra i 50 ms' },
  { chiave: 'tempoMs', famiglia: 'tempi', esatto: false, minimo: 5, unita: 'ms', nome: 'dal gesto al frame' },
  // Preso dentro Filo (tests/banco/risposta.mjs): il tempo qui sopra comprende Playwright che clicca e interroga l'app.
  { chiave: 'rispostaMs', famiglia: 'tempi', esatto: false, minimo: 4, unita: 'ms', nome: 'risposta, dall\'evento al frame' },
  // Presi dentro la pagina dai passi «Misurato»: il tempo intero di quei gesti è il ritmo di chi scrive o scorre.
  { chiave: 'tastoMs', famiglia: 'tempi', esatto: false, minimo: 2, unita: 'ms', nome: 'dal tasto al frame' },
  { chiave: 'tastoLentoMs', famiglia: 'tempi', esatto: false, minimo: 4, unita: 'ms', nome: 'dal tasto al frame, i più lenti' },
  { chiave: 'frameLentoMs', famiglia: 'tempi', esatto: false, minimo: 4, unita: 'ms', nome: 'fra due frame, i più lenti' },
  { chiave: 'scriptMs', famiglia: 'tempi', esatto: false, minimo: 5, unita: 'ms', nome: 'CPU degli script nelle pagine' },
  { chiave: 'mainCpuMs', famiglia: 'tempi', esatto: false, minimo: 10, unita: 'ms', nome: 'CPU del main' },
  { chiave: 'heapPagineKB', famiglia: 'memoria', esatto: false, minimo: 256, minimoRel: 0.01, unita: 'KB', nome: 'heap JS delle pagine' },
  { chiave: 'heapMainKB', famiglia: 'memoria', esatto: false, minimo: 256, minimoRel: 0.03, unita: 'KB', nome: 'heap JS del main' },
  { chiave: 'memoriaKB', famiglia: 'memoria', esatto: false, minimo: 4096, minimoRel: 0.003, unita: 'KB', nome: 'memoria dei processi' },
  { chiave: 'memoriaPrivataKB', famiglia: 'memoria', esatto: false, minimo: 4096, minimoRel: 0.003, unita: 'KB', nome: 'memoria che è solo di Filo' },
  { chiave: 'processi', famiglia: 'memoria', esatto: true, unita: '', nome: 'processi' },
]);
const PER_CHIAVE = new Map(NUMERI.map((n) => [n.chiave, n]));
export const numero = (chiave) => PER_CHIAVE.get(chiave) || null;

export const RIPETIZIONI = Object.freeze({ min: 3, max: 8, rumore: 0.05 });
// Prima e dopo il gesto Filo deve essere fermo: nessuna richiesta né messaggio per `ms`, entro `tettoMs`. Con una
// finestra fissa i messaggi dei timer dell'avvio cadevano dentro o fuori a caso (da 35 a 57 nello stesso scenario).
export const QUIETE = Object.freeze({ ms: 1500, tettoMs: 15_000 });
export const MARCA_REGISTRO = '[registro-banco]';

// ── Scenari ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const NOME_SCENARIO = /^[a-z0-9][a-z0-9-]{0,60}$/;

/** Gli errori del file degli scenari (vuoto: valido). `passi`: i nomi dei passi che la corsa sa fare. PURA. */
export function erroriScenari(dati, passi) {
  const errori = [];
  const noti = new Set(passi || []);
  if (!dati || typeof dati !== 'object' || !Array.isArray(dati.scenari)) return ['manca l\'elenco «scenari»'];
  if (dati.scenari.length === 0) errori.push('l\'elenco «scenari» è vuoto');
  if (dati.messaggiDelTempo !== undefined && !(Array.isArray(dati.messaggiDelTempo) && dati.messaggiDelTempo.every((x) => typeof x === 'string' && x))) {
    errori.push('«messaggiDelTempo» vuole un elenco di canali (o canale/tipo)');
  }
  const visti = new Set();
  dati.scenari.forEach((s, i) => {
    const dove = `scenario ${i + 1}${s && s.nome ? ` (${s.nome})` : ''}`;
    if (!s || typeof s !== 'object') { errori.push(`${dove}: non è un oggetto`); return; }
    if (!NOME_SCENARIO.test(String(s.nome || ''))) errori.push(`${dove}: «nome» vuole minuscole, cifre e trattini`);
    else if (visti.has(s.nome)) errori.push(`${dove}: nome ripetuto`);
    visti.add(s.nome);
    if (!Array.isArray(s.gesto) || s.gesto.length === 0) errori.push(`${dove}: «gesto» vuole almeno un passo`);
    if (s.ambiente !== undefined && !(s.ambiente && typeof s.ambiente === 'object' && Object.entries(s.ambiente).every(([k, v]) => /^FILO_[A-Z_]+$/.test(k) && typeof v === 'string'))) {
      errori.push(`${dove}: «ambiente» vuole variabili FILO_* con un testo`);
    }
    for (const campo of ['prima', 'gesto']) {
      if (s[campo] === undefined) continue;
      if (!Array.isArray(s[campo])) { errori.push(`${dove}: «${campo}» vuole un elenco di passi`); continue; }
      s[campo].forEach((p, j) => {
        if (!p || typeof p.passo !== 'string') errori.push(`${dove}, ${campo} ${j + 1}: manca «passo»`);
        else if (noti.size && !noti.has(p.passo)) errori.push(`${dove}, ${campo} ${j + 1}: passo sconosciuto «${p.passo}» (noti: ${[...noti].join(', ')})`);
      });
    }
    // L'avvio è il gesto dello scenario di avvio, o il primo passo di «prima»: ogni ripetizione parte da un Filo nuovo.
    const primo = (s.prima && s.prima[0]) || (s.gesto && s.gesto[0]);
    if (primo && primo.passo !== 'avvio') errori.push(`${dove}: il primo passo deve essere «avvio»`);
  });
  return errori;
}

/** Gli scenari scelti per nome (vuoto: tutti), o l'errore col nome sconosciuto. PURA. */
export function scegliScenari(dati, nomi) {
  const tutti = dati.scenari;
  const chiesti = (nomi || []).filter(Boolean);
  if (!chiesti.length) return { scenari: tutti };
  const ignoti = chiesti.filter((n) => !tutti.some((s) => s.nome === n));
  if (ignoti.length) return { errore: `Scenario sconosciuto: ${ignoti.join(', ')}. Noti: ${tutti.map((s) => s.nome).join(', ')}` };
  return { scenari: tutti.filter((s) => chiesti.includes(s.nome)) };
}

/**
 * La parte «i/n» degli scenari, per dividerli su più macchine: uno ogni n, così i vicini nell'elenco (i più lunghi, la
 * Gestione) finiscono su macchine diverse. PURA.
 */
export function parteDegliScenari(scenari, parte) {
  const m = /^(\d+)\/(\d+)$/.exec(String(parte || ''));
  if (!m) return scenari;
  return scenari.filter((_, i) => i % Number(m[2]) === Number(m[1]) - 1);
}

/** Gli esiti di più macchine, parti della stessa corsa, in uno solo nell'ordine dell'elenco. PURA. */
export function unisciEsiti(esiti, ordine = []) {
  const validi = (esiti || []).filter((e) => e && e.scenari);
  if (!validi.length) return null;
  const tutti = Object.assign({}, ...validi.map((e) => e.scenari));
  const nomi = [...ordine.filter((n) => n in tutti), ...Object.keys(tutti).filter((n) => !ordine.includes(n))];
  return {
    ...validi[0],
    durataMs: Math.max(...validi.map((e) => e.durataMs || 0)),
    scenari: Object.fromEntries(nomi.map((n) => [n, tutti[n]])),
    guasti: Object.assign({}, ...validi.map((e) => e.guasti || {})),
  };
}

/** I messaggi divisi fra quelli del gesto e quelli a tempo (`delTempo`: canali o canale/tipo). PURA. */
export function dividiMessaggi(canali, delTempo) {
  const elenco = new Set(delTempo || []);
  let gesto = 0;
  let tempo = 0;
  for (const [k, n] of Object.entries(canali || {})) {
    if (elenco.has(k) || elenco.has(k.split('/')[0])) tempo += n; else gesto += n;
  }
  return { messaggi: gesto, messaggiDelTempo: tempo };
}

// ── Statistica ──────────────────────────────────────────────────────────────────────────────────────────────────────

export function mediana(valori) {
  const v = valori.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Errore relativo della mediana, dalla deviazione mediana assoluta (regge un valore storto in mezzo). PURA. */
export function erroreRelativo(valori) {
  const v = valori.filter(Number.isFinite);
  const med = mediana(v);
  if (v.length < 2 || !med) return 0;
  const mad = mediana(v.map((x) => Math.abs(x - med)));
  return (1.2533 * 1.4826 * mad) / Math.sqrt(v.length) / Math.abs(med);
}

/** Bastano le ripetizioni? Sì al massimo, no sotto il minimo; in mezzo quando la fascia del tempo sta sotto la soglia. */
export function bastano(tempi, { min, max, rumore } = RIPETIZIONI) {
  const n = tempi.filter(Number.isFinite).length;
  if (n >= max) return true;
  if (n < min) return false;
  return 2 * erroreRelativo(tempi) <= rumore;
}

const tutti = (valori) => valori.every((x) => x === valori[0]);

/**
 * Un numero di uno scenario da due passate dello stesso commit (A e B, una lista di valori per ripetizione).
 * `fascia` è relativa: due volte l'errore della mediana, o la distanza fra le mediane delle passate se è più larga.
 */
export function riassumiNumero(chiave, a, b, { subito = false } = {}) {
  // Un gesto fatto apposta mentre Filo lavora ha conteggi che dipendono dall'attimo: si confrontano con la fascia.
  const def = subito ? { ...numero(chiave), esatto: false } : numero(chiave);
  const va = (a || []).filter(Number.isFinite);
  const vb = (b || []).filter(Number.isFinite);
  const insieme = [...va, ...vb];
  if (!insieme.length) return null;
  const valore = mediana(insieme);
  if (def && def.esatto && tutti(insieme)) return { valore, fascia: 0, esatto: true };
  const distanza = va.length && vb.length && valore ? Math.abs(mediana(va) - mediana(vb)) / Math.abs(valore) : 0;
  const esito = { valore, fascia: arrotonda(Math.max(2 * erroreRelativo(insieme), distanza), 4) };
  // Un conteggio che doveva uscire identico e non lo è: lo scenario non è deterministico, e lo si dice.
  if (def && def.esatto) {
    esito.esatto = false;
    esito.instabile = [Math.min(...insieme), Math.max(...insieme)];
    esito.fascia = arrotonda(Math.max(esito.fascia, (esito.instabile[1] - esito.instabile[0]) / Math.max(1, Math.abs(valore))), 4);
  }
  return esito;
}

const arrotonda = (x, cifre = 0) => { const k = 10 ** cifre; return Math.round(x * k) / k; };

/** Lo scenario intero da due passate: `ripetizioniA`/`B` sono liste di { chiave: valore }. PURA. */
export function riassumiScenario(ripetizioniA, ripetizioniB, opzioni) {
  const numeri = {};
  const instabili = [];
  for (const { chiave } of NUMERI) {
    const r = riassumiNumero(chiave, (ripetizioniA || []).map((x) => x[chiave]), (ripetizioniB || []).map((x) => x[chiave]), opzioni);
    if (!r) continue;
    numeri[chiave] = r;
    if (r.instabile) instabili.push(chiave);
  }
  return { numeri, ripetizioni: [(ripetizioniA || []).length, (ripetizioniB || []).length], instabili };
}

// ── Confronto e regola del passo ────────────────────────────────────────────────────────────────────────────────────

/**
 * meglio, uguale o peggio per un numero (meno è meglio per tutti). `deriva`: quanto cambia di suo fra due corse
 * lontane nel tempo (lo storico la misura), relativa; si aggiunge alle fasce. PURA.
 */
export function verdettoNumero(chiave, a, b, deriva = 0) {
  if (!a || !b || !Number.isFinite(a.valore) || !Number.isFinite(b.valore)) return 'non confrontabile';
  const delta = b.valore - a.valore;
  if (delta === 0) return 'uguale';
  const def = numero(chiave) || {};
  if (a.esatto && b.esatto) return delta < 0 ? 'meglio' : 'peggio';
  // Le due fasce si sommano: con la sola più larga la CPU di Download usciva «meglio» del 10% fra due corse dello
  // stesso commit.
  const base = Math.max(Math.abs(a.valore), Math.abs(b.valore));
  const soglia = Math.max(def.minimo || 0, (def.minimoRel || 0) * base, ((a.fascia || 0) + (b.fascia || 0) + (deriva || 0)) * base);
  if (Math.abs(delta) <= soglia) return 'uguale';
  return delta < 0 ? 'meglio' : 'peggio';
}

/** Gli scenari corsi da una parte sola: non si confrontano, e il testo lo dice. PURA. */
export function scenariSpaiati(esitoA, esitoB) {
  const sa = Object.keys(esitoA?.scenari || {});
  const sb = Object.keys(esitoB?.scenari || {});
  return [...sa.filter((n) => !sb.includes(n)), ...sb.filter((n) => !sa.includes(n))];
}

/** Le righe del confronto fra due esiti ({ scenari: { nome: { numeri } } }), sugli scenari dei due lati. PURA. */
export function confronta(esitoA, esitoB, { derive = {} } = {}) {
  const righe = [];
  const sa = esitoA?.scenari || {};
  const sb = esitoB?.scenari || {};
  const nomi = Object.keys(sa).filter((n) => n in sb);
  for (const scenario of nomi) {
    for (const { chiave } of NUMERI) {
      const a = sa[scenario]?.numeri?.[chiave];
      const b = sb[scenario]?.numeri?.[chiave];
      if (!a && !b) continue;
      righe.push({ scenario, chiave, a: a || null, b: b || null, verdetto: verdettoNumero(chiave, a, b, derive[scenario]?.[chiave]) });
    }
  }
  return righe;
}

export const USCITE = Object.freeze({ 'senza-compromessi': 0, peggiora: 1, compromesso: 3, invariato: 4 });

/**
 * La regola del passo: senza compromessi se nessun numero peggiora oltre il rumore e almeno uno migliora. Un passo che
 * migliora e peggiora (più veloce ma più RAM) è un compromesso, che decide chi lavora (CLAUDE.md § Iniziativa).
 */
export function regolaDelPasso(righe) {
  const meglio = righe.filter((r) => r.verdetto === 'meglio').length;
  const peggio = righe.filter((r) => r.verdetto === 'peggio').length;
  const esito = peggio && meglio ? 'compromesso' : peggio ? 'peggiora' : meglio ? 'senza-compromessi' : 'invariato';
  return { esito, meglio, peggio, uscita: USCITE[esito] };
}

const FRASI_DEL_PASSO = Object.freeze({
  'senza-compromessi': 'Passo senza compromessi: nessun numero peggiora oltre il rumore e almeno uno migliora.',
  peggiora: 'Il passo peggiora: dei numeri escono dalla fascia di rumore in peggio, e nessuno migliora.',
  compromesso: 'Non è un passo senza compromessi: qualcosa migliora e qualcosa peggiora. Decidi tu, con questi numeri, e scrivi la scelta nel report: non è una domanda per l\'owner.',
  invariato: 'Niente cambia oltre il rumore: il passo non migliora nessun numero.',
});

export function formatta(valore, unita) {
  if (!Number.isFinite(valore)) return '-';
  if (unita === 'B') return valore >= 1024 * 1024 ? `${arrotonda(valore / 1048576, 2)} MB` : valore >= 1024 ? `${arrotonda(valore / 1024, 1)} KB` : `${valore} B`;
  if (unita === 'KB') return valore >= 1024 ? `${arrotonda(valore / 1024, 1)} MB` : `${arrotonda(valore)} KB`;
  if (unita === 'ms') return `${arrotonda(valore, valore < 100 ? 1 : 0)} ms`;
  return String(arrotonda(valore, 1));
}

const percento = (x) => `${arrotonda(x * 100, 1)}%`;

/** Il testo del confronto: per scenario i numeri con meglio, uguale o peggio, poi la regola del passo. PURA. */
export function testoConfronto(righe, { etichettaA = 'A', etichettaB = 'B', tutte = false, spaiati = [] } = {}) {
  const out = [];
  let scenario = null;
  for (const r of righe) {
    if (!tutte && r.verdetto === 'uguale') continue;
    if (r.scenario !== scenario) { scenario = r.scenario; out.push('', `${scenario}`); }
    const def = numero(r.chiave) || { nome: r.chiave, unita: '' };
    const segno = (x) => (x >= 0 ? '+' : '');
    const diff = r.a && r.b ? r.b.valore - r.a.valore : 0;
    // Uno script in più di cento byte su 670 KB arrotonda a 0%: lì si dice la differenza nella sua unità.
    const piccola = def.unita && r.a?.valore && Math.abs(diff / r.a.valore) < 0.0005;
    const delta = r.a && r.b && r.a.valore ? ` (${piccola ? `${segno(diff)}${diff} ${def.unita}` : `${segno(diff)}${percento(diff / r.a.valore)}`})` : '';
    const fascia = Math.max(r.a?.fascia || 0, r.b?.fascia || 0);
    out.push(`  ${r.verdetto.padEnd(17)} ${def.nome}: ${formatta(r.a?.valore, def.unita)} → ${formatta(r.b?.valore, def.unita)}${delta}${r.a?.esatto && r.b?.esatto ? ', esatto' : `, rumore ${percento(fascia)}`}`);
  }
  const passo = regolaDelPasso(righe);
  const uguali = righe.filter((r) => r.verdetto === 'uguale').length;
  out.unshift(`Confronto ${etichettaA} → ${etichettaB}: ${passo.meglio} meglio, ${passo.peggio} peggio, ${uguali} uguali dentro il rumore.`
    + (spaiati.length ? `\nCorsi da una parte sola, non confrontati: ${spaiati.join(', ')}.` : ''));
  out.push('', FRASI_DEL_PASSO[passo.esito]);
  return out.join('\n');
}

/** Il riassunto di una corsa, uno scenario per blocco, con la fascia accanto a ogni numero. PURA. */
export function testoEsito(esito) {
  const out = [`Banco su ${esito.commit || 'commit ignoto'} (${esito.piattaforma || '-'}), ${Math.round((esito.durataMs || 0) / 1000)} s.`];
  for (const [nome, s] of Object.entries(esito.scenari || {})) {
    out.push('', `${nome} (${s.ripetizioni.join(' + ')} ripetizioni)`);
    for (const { chiave, nome: titolo, unita } of NUMERI) {
      const n = s.numeri[chiave];
      if (!n) continue;
      const rumore = n.instabile ? `NON DETERMINISTICO (${formatta(n.instabile[0], unita)}…${formatta(n.instabile[1], unita)})` : n.esatto ? 'esatto' : `rumore ${percento(n.fascia)}`;
      out.push(`  ${titolo}: ${formatta(n.valore, unita)}, ${rumore}`);
    }
  }
  const instabili = Object.entries(esito.scenari || {}).filter(([, s]) => s.instabili?.length);
  if (instabili.length) out.push('', `Scenari non deterministici, da correggere: ${instabili.map(([n, s]) => `${n} (${s.instabili.join(', ')})`).join('; ')}.`);
  const agitati = Object.entries(esito.scenari || {}).filter(([, s]) => s.senzaQuiete > 0);
  if (agitati.length) out.push('', `Filo non si è mai fermato per ${String(QUIETE.ms / 1000).replace('.', ',')} s prima o dopo il gesto, e i conteggi dipendono dall'attimo: ${agitati.map(([n, s]) => `${n} (${s.senzaQuiete} ripetizioni)`).join('; ')}.`);
  return out.join('\n');
}

// ── Registro di GitHub ──────────────────────────────────────────────────────────────────────────────────────────────

/** Una riga del registro per scenario, compatta: { chiave: [valore, fascia] }. PURA. */
export function righeRegistro(esito) {
  return Object.entries(esito.scenari || {}).map(([scenario, s]) => {
    const numeri = Object.fromEntries(Object.entries(s.numeri).map(([k, n]) => [k, n.instabile ? [n.valore, n.fascia, 0] : [n.valore, n.fascia]]));
    return `${MARCA_REGISTRO} ${JSON.stringify({ v: 1, commit: esito.commit, piattaforma: esito.piattaforma, durataMs: esito.durataMs, scenario, ripetizioni: s.ripetizioni, numeri })}`;
  });
}

/** L'esito ricostruito dal registro di un lavoro (le righe hanno davanti l'ora di GitHub). PURA. */
export function leggiRegistro(testo) {
  const esito = { commit: null, piattaforma: null, durataMs: null, scenari: {} };
  for (const riga of String(testo || '').split(/\r?\n/)) {
    const i = riga.indexOf(MARCA_REGISTRO);
    if (i < 0) continue;
    let d;
    try { d = JSON.parse(riga.slice(i + MARCA_REGISTRO.length).trim()); } catch (_) { continue; }
    if (!d || d.v !== 1 || !d.scenario || !d.numeri) continue;
    esito.commit = esito.commit || d.commit || null;
    esito.piattaforma = esito.piattaforma || d.piattaforma || null;
    esito.durataMs = esito.durataMs ?? d.durataMs ?? null;
    const numeri = {};
    for (const [k, v] of Object.entries(d.numeri)) {
      if (!Array.isArray(v) || !Number.isFinite(v[0])) continue;
      const def = numero(k);
      const instabile = v[2] === 0;
      numeri[k] = { valore: v[0], fascia: Number(v[1]) || 0, ...(def?.esatto ? { esatto: !instabile && !v[1] } : {}) };
    }
    esito.scenari[d.scenario] = { numeri, ripetizioni: d.ripetizioni || [], instabili: [] };
  }
  return Object.keys(esito.scenari).length ? esito : null;
}

/**
 * Lo storico: corse in ordine di main, la più vecchia prima ({ commit, quando, esito, fusione }). Per scenario
 * l'andamento dei numeri scelti, poi quale fusione ha peggiorato cosa (ogni corsa contro quella prima). PURA.
 */
export function storico(corse, { chiavi = ['tempoMs', 'memoriaKB', 'richieste', 'byteScript'] } = {}) {
  const valide = (corse || []).filter((c) => c && c.esito);
  const scenari = [...new Set(valide.flatMap((c) => Object.keys(c.esito.scenari)))];
  const andamento = Object.fromEntries(scenari.map((s) => [s, valide.map((c) => ({
    commit: c.commit, quando: c.quando,
    numeri: Object.fromEntries(chiavi.map((k) => [k, c.esito.scenari[s]?.numeri?.[k]?.valore ?? null])),
  }))]));
  // Le corse di main girano su macchine di GitHub diverse, ore lontane: la deriva di ogni numero è la mediana dei suoi
  // salti fra corse vicine, e un salto conta solo oltre le fasce più due volte la deriva. Con meno di quattro corse
  // la mediana non regge e la deriva resta zero.
  const derive = {};
  if (valide.length >= 4) {
    for (const s of scenari) {
      derive[s] = {};
      for (const { chiave, esatto } of NUMERI) {
        if (esatto) continue;
        const salti = [];
        for (let i = 1; i < valide.length; i += 1) {
          const a = valide[i - 1].esito.scenari[s]?.numeri?.[chiave]?.valore;
          const b = valide[i].esito.scenari[s]?.numeri?.[chiave]?.valore;
          if (Number.isFinite(a) && Number.isFinite(b) && a) salti.push(Math.abs(b - a) / Math.abs(a));
        }
        if (salti.length >= 3) derive[s][chiave] = arrotonda(2 * mediana(salti), 4);
      }
    }
  }
  const peggioramenti = [];
  for (let i = 1; i < valide.length; i += 1) {
    const righe = confronta(valide[i - 1].esito, valide[i].esito, { derive }).filter((r) => r.verdetto === 'peggio');
    if (righe.length) peggioramenti.push({ da: valide[i - 1].commit, a: valide[i].commit, fusione: valide[i].fusione || '', righe });
  }
  return { andamento, peggioramenti, derive, corse: valide.length };
}

export function testoStorico(s, { chiavi = ['tempoMs', 'memoriaKB', 'richieste', 'byteScript'] } = {}) {
  if (!s.corse) return 'Nessuna corsa del banco nello storico.';
  const out = [`Storico del banco: ${s.corse} corse su main, la più vecchia prima.`];
  for (const [scenario, punti] of Object.entries(s.andamento)) {
    out.push('', scenario);
    for (const k of chiavi) {
      const def = numero(k);
      out.push(`  ${def.nome}: ${punti.map((p) => formatta(p.numeri[k], def.unita)).join(' → ')}`);
    }
  }
  out.push('', s.peggioramenti.length ? 'Fusioni che hanno peggiorato qualcosa oltre il rumore:' : 'Nessuna fusione ha peggiorato un numero oltre il rumore.');
  for (const p of s.peggioramenti) {
    out.push(`  ${String(p.a).slice(0, 10)}${p.fusione ? ` ${p.fusione}` : ''} (dopo ${String(p.da).slice(0, 10)})`);
    for (const r of p.righe) {
      const def = numero(r.chiave);
      out.push(`    ${r.scenario}, ${def.nome}: ${formatta(r.a.valore, def.unita)} → ${formatta(r.b.valore, def.unita)}`);
    }
  }
  return out.join('\n');
}
