// `rapporti` del manutentore (#2083): costo dei lavori, cache e attese, Edit e Write rifiutati, insieme delle sessioni.
// Funzioni pure sui rapporti che il server manda. Prove: tests/unit/manutentoreRapporti.test.mjs e sessionReport.test.mjs.

import { ATTESA_BLOCCANTE_MAX_S, ATTESA_FORNITORE, ATTESA_MIN_S, CAUSE_MODIFICATO, CAUSE_NON_LETTO, confrontaVersioni, ELENCO_MAX_VOCI, famigliaPrezzo, leggiNotaContestoIniziale, leggiNotaModelli, leggiNotaRifiuti, NOMI_TARIFFA, NOTA_CONTESTO_INIZIALE, NOTA_MODELLI, NOTA_RIFIUTI, PREZZI,RIFIUTO_MODIFICATO, RIFIUTO_NON_LETTO, rifiutiVuoti, SCADENZA_CACHE_S, SEGNO_SPOSTATA, ultimaVersione } from '../session-report.mjs';
import { cosaDelBlocco } from './attese-messaggio.mjs';
import { numeroDi, opzione, senzaOpzioni, unaRiga } from './manutentore-argomenti.mjs';
import { NOTA_FERMO, NOTA_RIPARTENZA } from './veglia-worker.mjs';

const GIORNO_MS = 24 * 60 * 60 * 1000;
const DATA_RE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

/**
 * `rapporti [N] [--sottonumeri] [--da D [--a D] | --giorni G] [--somma | --cache | --rifiuti | --sessioni | --spesa] [--cursore C] [--limite L] [--tutte] [--json]`
 * → { ok, dati (il corpo per il server), tutte, cache, rifiuti, sessioni, spesa, json } | { ok:false, motivo }. PURA.
 */
export function richiestaRapporti(argv, nowMs = Date.now()) {
  const [n, altro] = senzaOpzioni((argv || []).slice(1));
  const ko = (motivo) => ({ ok: false, motivo: `rapporti: ${motivo}` });
  if (altro !== undefined) return ko(`un numero solo, «${String(altro).slice(0, 20)}» è di troppo`);
  if (n !== undefined && !numeroDi(n)) return ko(`«${String(n).slice(0, 20)}» non è un numero di feedback`);
  const [da, a, g, cursore, limite] = ['--da', '--a', '--giorni', '--cursore', '--limite'].map((o) => opzione(argv, o));
  for (const [nome, v] of [['--da', da], ['--a', a]]) {
    if (v !== undefined && (!DATA_RE.test(String(v)) || !Number.isFinite(Date.parse(v)))) return ko(`${nome} «${String(v).slice(0, 30)}» non è una data (2026-11-01 o 2026-11-01T08:00Z)`);
  }
  if (da !== undefined && g !== undefined) return ko('o --da o --giorni, non tutti e due');
  if (a !== undefined && da === undefined && g === undefined) return ko('--a vuole l\'inizio: --da o --giorni');
  if (g !== undefined && !(/^\d{1,4}$/.test(String(g)) && Number(g) >= 1)) return ko('--giorni è un intero da 1 in su');
  // Il tetto della pagina e la forma del cursore li controlla solo il server, che li dice col numero quando rifiuta.
  if (limite !== undefined && !(/^\d{1,6}$/.test(String(limite)) && Number(limite) >= 1)) return ko('--limite è un intero da 1 in su');
  if (cursore !== undefined && !String(cursore).trim()) return ko('--cursore è quello stampato dalla pagina prima');
  const somma = argv.includes('--somma');
  const cache = argv.includes('--cache');
  const rifiuti = argv.includes('--rifiuti');
  const sessioni = argv.includes('--sessioni');
  const spesa = argv.includes('--spesa');
  const conti = [['--cache', cache], ['--rifiuti', rifiuti], ['--sessioni', sessioni], ['--spesa', spesa]].filter(([, si]) => si).map(([nome]) => nome);
  const conto = conti[0] || '';
  const tutte = Boolean(conto) || argv.includes('--tutte');
  if (conti.length > 1) return ko(`${conti.join(' o ')}: un conto per volta`);
  if (somma && tutte) return ko(`--somma dà solo il conto, senza pagine: ${conto ? `${conto} le legge tutte, va da solo` : '--tutte non serve'}`);
  if (conto && cursore !== undefined) return ko(`${conto} legge la finestra intera: il cursore non serve`);
  if (argv.includes('--sottonumeri') && !n) return ko('--sottonumeri vuole il numero del feedback');
  const dati = {};
  if (n) dati.numero = numeroDi(n);
  if (argv.includes('--sottonumeri')) dati.sottonumeri = true;
  if (da !== undefined) dati.da = String(da);
  if (a !== undefined) dati.a = String(a);
  if (g !== undefined) dati.da = new Date((a !== undefined ? Date.parse(a) : nowMs) - Number(g) * GIORNO_MS).toISOString();
  if (somma) dati.somma = true;
  if (cursore !== undefined) dati.cursore = String(cursore);
  if (limite !== undefined) dati.limite = Number(limite);
  // La finestra intera a pagine piene (#3103): la grandezza la sceglie il server, che ne tiene il tetto.
  if (tutte) dati.tutte = true;
  return { ok: true, dati, tutte, cache, rifiuti, sessioni, spesa, json: argv.includes('--json') };
}

const dollari = (n) => `${(Number(n) || 0).toFixed(2)} $`;
const rigaConto = (x) => `${dollari(x.usd)} su ${Number(x.biglietti) || 0} biglietti (${Number(x.conRapporto) || 0} col rapporto)`;
// Le righe per numero che la somma stampa: le altre si contano nella riga dopo, e --json le dà tutte.
export const COSTO_RIGHE_MAX = 40;

/** Il conto di `rapporti --somma` da leggere: totale, per area (dalle schede locali), per ruolo, per numero. PURA. */
export function righeCosto(r, schede = []) {
  const c = r.costo || {};
  const quando = r.finestra ? ` dal ${r.finestra.da} al ${r.finestra.a}` : '';
  const out = [`${r.numero ? `${r.numero}${r.sottonumeri ? ' coi suoi #N.M' : ''}` : 'Finestra'}${quando}: ${rigaConto(c)}`];
  const per = Array.isArray(r.perNumero) ? r.perNumero : [];
  if (r.numero) return out.concat(per.length > 1 ? per.map((x) => `  ${x.num}: ${rigaConto(x)}`) : []);
  const locali = new Map((schede || []).map((s) => [`#${String(s.numero || '').replace(/^#/, '')}`, s]));
  const areaDi = (num) => (String(num).startsWith('#') ? (unaRiga(locali.get(num) && locali.get(num).area) || '?') : '(senza feedback: compiti, domande, manutentore)');
  const aree = new Map();
  for (const x of per) {
    const k = areaDi(x.num);
    const g = aree.get(k) || { usd: 0, biglietti: 0, conRapporto: 0 };
    aree.set(k, { usd: g.usd + (Number(x.usd) || 0), biglietti: g.biglietti + (Number(x.biglietti) || 0), conRapporto: g.conRapporto + (Number(x.conRapporto) || 0) });
  }
  out.push(`Per area${locali.size ? '' : ' (nessuna scheda locale: tutto in «?»)'}:`);
  out.push(...[...aree].sort((x, y) => y[1].usd - x[1].usd).map(([k, g]) => `  ${k}: ${rigaConto(g)}`));
  if (Array.isArray(r.perRuolo) && r.perRuolo.length) out.push('Per ruolo:', ...r.perRuolo.map((x) => `  ${unaRiga(x.ruolo) || '?'}: ${rigaConto(x)}`));
  if (per.length) {
    out.push('Per numero:', ...per.slice(0, COSTO_RIGHE_MAX).map((x) => `  ${unaRiga(x.num) || '(senza numero)'} [${areaDi(x.num)}]: ${rigaConto(x)}`));
    const resto = per.slice(COSTO_RIGHE_MAX);
    if (resto.length) out.push(`  e altri ${resto.length} numeri per ${dollari(resto.reduce((t, x) => t + (Number(x.usd) || 0), 0))}: --json per l'elenco intero`);
  }
  return out;
}

// Le famiglie dei comandi di prova che i ruoli fanno lanciare (#2793), in ordine: vince la prima che il comando nomina.
export const FAMIGLIE_COMANDO = Object.freeze([
  ['finish:check', /finish:check|finish-local\.mjs\S*\s+--check/],
  ['prove importanti', /test:importanti|test-importanti\.mjs/],
  ['unit', /test:unit|run-unit-tests\.mjs|unit-con-riprova\.mjs|node\s+--test\b/],
  ['prove del giro', /playwright\s+test\s+\S*tests\/verifica/],
  ['spec-su-main', /spec-su-main\.mjs/],
  ['prova-test-nuovi', /prova-test-nuovi\.mjs/],
  ['consegna', /routine-channel\.mjs\S*\s+deliver\b/],
  ['test:prova', /test:prova|tests\/agent\/prova\.mjs/],
  ['spec mirati', /playwright\s+test\b/],
]);

/** La famiglia di una voce di rewarm: il comando di prova, il sotto-agente, o la causa com'è. PURA. */
export function famigliaAttesa(voce) {
  const strumento = String((voce && voce.strumento) || '_');
  if (strumento === 'Agent' || strumento === 'Task') return 'sotto-agente';
  if (strumento !== 'Bash' && strumento !== 'PowerShell' && strumento !== 'Monitor') return strumento;
  const cosa = String((voce && voce.cosa) || '');
  const f = FAMIGLIE_COMANDO.find(([, re]) => re.test(cosa));
  return f ? f[0] : 'altro comando';
}

// I dollari della cache di un rapporto: quelli scritti dal rapporto, o la stima dei rapporti nati prima del campo.
function dollariCache(rep, cw, rw) {
  const c = rep.cache && typeof rep.cache === 'object' ? rep.cache : null;
  if (c && Number.isFinite(c.scrittaUsd)) {
    const n = (k) => Number(c[k]) || 0;
    return {
      cacheUsd: n('scrittaUsd'), rewarmUsd: n('rewarmUsd'), sovrapprezzo: n('sovrapprezzoOraUsd'),
      risparmioMax: n('risparmioOraUsd'), risparmioSeTutto: n('risparmioSeTuttoUsd'),
    };
  }
  const p = PREZZI[famigliaPrezzo((Array.isArray(rep.models) ? rep.models : [])[0]).key];
  return {
    stimati: 1, cacheUsd: cw * p.cacheWrite / 1e6, rewarmUsd: rw * p.cacheWrite / 1e6,
    sovrapprezzo: cw * (p.cacheWrite1h - p.cacheWrite) / 1e6,
    risparmioMax: rw * (p.cacheWrite - p.cacheRead) / 1e6,
    risparmioSeTutto: cw * (p.cacheWrite - p.cacheRead) / 1e6,
  };
}

/**
 * Il conto di `rapporti --cache` per ruolo e in totale: costo della sessione, cache scritta, riscritture, attese oltre
 * la scadenza e il saldo della cache a un'ora (risparmio MASSIMO sulle riscritture meno il sovrapprezzo su ogni
 * scrittura). Il risparmio è un tetto: rewarmTurns conta ogni causa, non solo la pausa. I dollari sono quelli del
 * rapporto (`report.cache`, ogni richiesta col suo listino); un rapporto che non li ha si stima al primo modello. PURA.
 */
export function contoCache(rapporti) {
  const vuoto = () => ({
    biglietti: 0, conRapporto: 0, usd: 0, turni: 0, cacheTok: 0, cacheUsd: 0, rewarmTurni: 0, rewarmTok: 0, rewarmUsd: 0,
    attese: 0, bigliettiConAttese: 0, sovrapprezzo: 0, risparmioMax: 0, risparmioSeTutto: 0, stimati: 0,
    // #2869: i token dei risultati per strumento e i rewarm per causa, dai rapporti che li portano.
    conContesto: 0, contesto: {}, conCause: 0, cause: {},
    // #2793: i rewarm dopo un'attesa oltre il tetto di una chiamata bloccante, per famiglia di comando.
    conVoci: 0, oltre: {},
  });
  const somma = (dest, src) => {
    for (const [k, g] of Object.entries(src && typeof src === 'object' ? src : {})) {
      const d = dest[k] || (dest[k] = {});
      for (const [campo, n] of Object.entries(g && typeof g === 'object' ? g : {})) if (Number.isFinite(Number(n))) d[campo] = (d[campo] || 0) + Number(n);
    }
  };
  const ruoli = new Map();
  const totale = vuoto();
  for (const b of Array.isArray(rapporti) ? rapporti : []) {
    const rep = b && b.report && typeof b.report === 'object' ? b.report : null;
    const ruolo = unaRiga((b && (b.ruolo || b.role)) || (rep && rep.role)) || '?';
    if (!ruoli.has(ruolo)) ruoli.set(ruolo, vuoto());
    // Le attese dal biglietto: il rapporto le tiene a budget.
    const lunghe = (Array.isArray(b && b.attese) ? b.attese : []).filter((a) => Number(a && a.secondi) >= SCADENZA_CACHE_S).length;
    const dati = { biglietti: 1, attese: lunghe, bigliettiConAttese: lunghe ? 1 : 0 };
    if (rep) {
      const cw = Number(rep.tokens && rep.tokens.cacheWrite) || 0;
      const rw = Number(rep.rewarmTokens) || 0;
      Object.assign(dati, {
        conRapporto: 1, usd: Number(rep.costUsd) || 0, turni: Number(rep.turns) || 0,
        cacheTok: cw, rewarmTurni: Number(rep.rewarmTurns) || 0, rewarmTok: rw,
      }, dollariCache(rep, cw, rw));
    }
    for (const g of [ruoli.get(ruolo), totale]) for (const [k, v] of Object.entries(dati)) g[k] += v;
    const contesto = rep && rep.contesto && typeof rep.contesto === 'object' ? rep.contesto.perStrumento : null;
    const cause = rep && rep.rewarm && typeof rep.rewarm === 'object' ? rep.rewarm.perCausa : null;
    const voci = rep && rep.rewarm && Array.isArray(rep.rewarm.voci) ? rep.rewarm.voci : null;
    const oltre = {};
    for (const v of voci || []) {
      if (!(Number(v && v.s) >= ATTESA_BLOCCANTE_MAX_S)) continue;
      const spostata = String(v.cosa || '').endsWith(SEGNO_SPOSTATA) ? 1 : 0;
      somma(oltre, { [famigliaAttesa(v)]: { turni: 1, s: Number(v.s) || 0, usd: Number(v.usd) || 0, spostate: spostata } });
    }
    for (const g of [ruoli.get(ruolo), totale]) {
      if (contesto) { g.conContesto += 1; somma(g.contesto, contesto); }
      if (cause) { g.conCause += 1; somma(g.cause, cause); }
      if (voci) { g.conVoci += 1; somma(g.oltre, oltre); }
    }
  }
  const chiudi = (g) => Object.assign(g, {
    saldo: g.risparmioMax - g.sovrapprezzo,
    // La quota della cache scritta che dovrebbe essere riscrittura da scadenza perché l'ora convenga.
    soglia: g.risparmioSeTutto ? g.sovrapprezzo / g.risparmioSeTutto : 0,
  });
  return {
    perRuolo: [...ruoli].map(([ruolo, g]) => ({ ruolo, ...chiudi(g) })).sort((x, y) => y.usd - x.usd),
    totale: chiudi(totale),
  };
}

// Le voci per riga del dettaglio di `rapporti --cache`: le altre si contano, e --json le dà tutte.
export const CACHE_DETTAGLIO_MAX = 8;

/** `rapporti --cache` da leggere: una riga per ruolo, il totale, e il limite della stima. PURA. */
export function righeCache(conto, finestra = null) {
  const pct = (a, b) => (b ? `${(100 * a / b).toFixed(1)} %` : '0 %');
  const mtok = (n) => `${((Number(n) || 0) / 1e6).toFixed(2)} M tok`;
  const conSegno = (n) => `${n < 0 ? '−' : '+'}${dollari(Math.abs(n))}`;
  const riga = (nome, g) => `  ${nome}: ${g.biglietti} biglietti (${g.conRapporto} col rapporto) · ${dollari(g.usd)}`
    + ` · cache scritta ${mtok(g.cacheTok)} = ${dollari(g.cacheUsd)} (${pct(g.cacheUsd, g.usd)} del costo)`
    + ` · rewarm ${g.rewarmTurni} su ${g.turni} turni, ${mtok(g.rewarmTok)} = ${dollari(g.rewarmUsd)} (${pct(g.rewarmTok, g.cacheTok)} della cache scritta)`
    + ` · attese ≥${SCADENZA_CACHE_S} s: ${g.attese} su ${g.bigliettiConAttese} biglietti`
    + ` · ora: sovrapprezzo ${dollari(g.sovrapprezzo)}, risparmio max ${dollari(g.risparmioMax)}, saldo ${conSegno(g.saldo)}`
    + ` (conviene sopra il ${pct(g.soglia, 1)} di rewarm)`;
  // #2869: sotto ogni ruolo, cosa riempie il contesto e cosa ha preceduto i rewarm, dai più grossi.
  const primi = (o, peso) => Object.entries(o || {}).sort((a, b) => peso(b[1]) - peso(a[1]));
  const dettaglio = (g) => {
    const out = [];
    if (g.conContesto) {
      const tot = Object.values(g.contesto).reduce((t, x) => t + (Number(x.tok) || 0), 0);
      const voci = primi(g.contesto, (x) => Number(x.tok) || 0);
      out.push(`    contesto, token dei risultati (${g.conContesto} rapporti): ${mtok(tot)} · `
        + `${voci.slice(0, CACHE_DETTAGLIO_MAX).map(([k, x]) => `${k} ${mtok(x.tok)} (${pct(x.tok, tot)}, ${x.n || 0} risultati)`).join(', ')}`
        + `${voci.length > CACHE_DETTAGLIO_MAX ? `, e altri ${voci.length - CACHE_DETTAGLIO_MAX} strumenti` : ''}`);
    }
    if (g.conCause) {
      const voci = primi(g.cause, (x) => Number(x.usd) || 0);
      out.push(`    rewarm per causa (${g.conCause} rapporti): ${voci.length ? voci.slice(0, CACHE_DETTAGLIO_MAX).map(([k, x]) => `${k} ${x.turni || 0} = ${dollari(x.usd)}`
        + ` (attesa media ${x.turni ? Math.round((x.s || 0) / x.turni) : 0} s, ${x.scaduti || 0} oltre ${SCADENZA_CACHE_S} s = ${dollari(x.scadutiUsd)})`).join(', ') : 'nessuno'}`
        + `${voci.length > CACHE_DETTAGLIO_MAX ? `, e altre ${voci.length - CACHE_DETTAGLIO_MAX} cause` : ''}`);
    }
    if (g.conVoci) {
      const voci = primi(g.oltre, (x) => Number(x.usd) || 0);
      out.push(`    rewarm dopo un'attesa oltre ${ATTESA_BLOCCANTE_MAX_S} s, per comando (${g.conVoci} rapporti, voci elencate): `
        + `${voci.length ? voci.map(([k, x]) => `${k} ${x.turni || 0} = ${dollari(x.usd)} (attesa media ${x.turni ? Math.round((x.s || 0) / x.turni) : 0} s`
          + `${x.spostate ? `, ${x.spostate} spostate in sottofondo al timeout` : ''})`).join(', ') : 'nessuno'}`);
    }
    return out;
  };
  const quando = finestra ? ` dal ${finestra.da} al ${finestra.a}` : '';
  return [
    `Cache dei sotto-agenti${quando}, per ruolo (costo della sessione, senza l'orchestratore):`,
    ...conto.perRuolo.flatMap((g) => [riga(g.ruolo, g), ...dettaglio(g)]),
    riga('TOTALE', conto.totale),
    ...dettaglio(conto.totale),
    `Il risparmio è un tetto: il rewarm conta ogni causa, non solo le attese oltre ${SCADENZA_CACHE_S} s.`,
    ...(conto.totale.stimati ? [`${conto.totale.stimati} rapporti senza i dollari della cache (nati prima del campo, o il server non lo tiene): stimati tutti al listino del primo modello, sotto-agenti compresi.`] : []),
  ];
}

const STRUMENTO_SCRITTURA_RE = /^(Edit|MultiEdit|Write|NotebookEdit)(:|$)/;

/**
 * Il conto di `rapporti --rifiuti` (#2188) per ruolo e in totale: gli Edit e i Write rifiutati per file non letto o
 * modificato dopo la lettura, con la causa dalla nota del rapporto. Un rapporto nato prima della nota si conta dagli
 * strumenti falliti del biglietto, senza causa (`senzaCausa`) e solo fin dove l'elenco arriva. PURA.
 */
export function contoRifiuti(rapporti, finestra = null) {
  const vuoto = () => {
    const r = rifiutiVuoti();
    r.nonLetto.senzaCausa = 0;
    r.modificato.senzaCausa = 0;
    return { biglietti: 0, conRapporto: 0, conRifiuti: 0, dalSoloElenco: 0, ...r };
  };
  const ruoli = new Map();
  const totale = vuoto();
  for (const b of Array.isArray(rapporti) ? rapporti : []) {
    const rep = b && b.report && typeof b.report === 'object' ? b.report : null;
    const ruolo = unaRiga((b && (b.ruolo || b.role)) || (rep && rep.role)) || '?';
    if (!ruoli.has(ruolo)) ruoli.set(ruolo, vuoto());
    const nota = rep && Array.isArray(rep.notes) ? rep.notes.find((n) => String(n).startsWith(`${NOTA_RIFIUTI}:`)) : null;
    let r = nota ? leggiNotaRifiuti(nota) : null;
    let dalSoloElenco = 0;
    if (!r) {
      r = vuoto();
      for (const f of Array.isArray(b && b.strumentiFalliti) ? b.strumentiFalliti : []) {
        if (!f || !STRUMENTO_SCRITTURA_RE.test(String(f.nome || ''))) continue;
        if (RIFIUTO_NON_LETTO.test(String(f.errore || ''))) r.nonLetto.senzaCausa += 1;
        else if (RIFIUTO_MODIFICATO.test(String(f.errore || ''))) r.modificato.senzaCausa += 1;
      }
      dalSoloElenco = r.nonLetto.senzaCausa + r.modificato.senzaCausa ? 1 : 0;
    }
    const quanti = [r.nonLetto, r.modificato].reduce((t, o) => t + Object.values(o).reduce((s, n) => s + n, 0), 0);
    for (const g of [ruoli.get(ruolo), totale]) {
      g.biglietti += 1;
      g.conRapporto += rep ? 1 : 0;
      g.conRifiuti += quanti ? 1 : 0;
      g.dalSoloElenco += dalSoloElenco;
      for (const parte of ['nonLetto', 'modificato']) for (const [k, n] of Object.entries(r[parte])) g[parte][k] = (g[parte][k] || 0) + n;
    }
  }
  const da = finestra ? Date.parse(finestra.da) : NaN;
  const a = finestra ? Date.parse(finestra.a) : NaN;
  const giorni = Number.isFinite(da) && Number.isFinite(a) && a > da ? (a - da) / GIORNO_MS : 0;
  const chiudi = (g) => {
    const nonLettoTot = Object.values(g.nonLetto).reduce((s, n) => s + n, 0);
    const modificatoTot = Object.values(g.modificato).reduce((s, n) => s + n, 0);
    return Object.assign(g, { nonLettoTot, modificatoTot, nonLettoAlGiorno: giorni ? nonLettoTot / giorni : null });
  };
  return {
    giorni,
    perRuolo: [...ruoli].map(([ruolo, g]) => ({ ruolo, ...chiudi(g) })).sort((x, y) => y.nonLettoTot + y.modificatoTot - x.nonLettoTot - x.modificatoTot),
    totale: chiudi(totale),
  };
}

/** `rapporti --rifiuti` da leggere: una riga per ruolo col dettaglio delle cause, il totale e la media al giorno. PURA. */
export function righeRifiuti(conto, finestra = null) {
  const cause = (elenco, conti) => [...elenco, ['senzaCausa', 'senza causa']]
    .filter(([k]) => Number(conti[k]) > 0).map(([k, etichetta]) => `${etichetta} ${conti[k]}`).join(', ');
  const riga = (nome, g) => `  ${nome}: ${g.biglietti} biglietti (${g.conRifiuti} con rifiuti)`
    + ` · non letto ${g.nonLettoTot}${g.nonLettoTot ? ` (${cause(CAUSE_NON_LETTO, g.nonLetto)})` : ''}`
    + ` · modificato dopo la lettura ${g.modificatoTot}${g.modificatoTot ? ` (${cause(CAUSE_MODIFICATO, g.modificato)})` : ''}`;
  const quando = finestra ? ` dal ${finestra.da} al ${finestra.a}` : '';
  const t = conto.totale;
  return [
    `Edit e Write rifiutati${quando}, per ruolo:`,
    ...conto.perRuolo.map((g) => riga(g.ruolo, g)),
    riga('TOTALE', t),
    ...(t.nonLettoAlGiorno !== null ? [`Non letto: ${t.nonLettoAlGiorno.toFixed(1)} al giorno su ${conto.giorni.toFixed(1)} giorni.`] : []),
    ...(t.dalSoloElenco ? [`${t.dalSoloElenco} rapporti senza la nota dei rifiuti (nati prima): contati dagli strumenti falliti del biglietto, senza causa e fin dove l'elenco arriva.`] : []),
  ];
}

// ── L'insieme delle sessioni (#2123): modelli, falliti per causa, chiamate più lente, contesto iniziale per ruolo ──

// Le righe di ogni elenco di `rapporti --sessioni`: le altre si contano, e --json le dà tutte (le lente restano dieci).
export const SESSIONI_RIGHE_MAX = 10;

/** La causa di un errore, senza quello che cambia da una volta all'altra: percorsi, testi fra virgolette, numeri. PURA. */
export function causaErrore(errore) {
  return unaRiga(errore)
    .replace(/(?:[A-Za-z]:)?(?:[~.]{0,2}[\\/][^\s'"«»`:,;()[\]]+)+/g, '…')
    .replace(/(^|[\s(=:])(["'`«])[^"'`»\n]{0,200}?(["'`»])(?=$|[\s),.;:])/g, '$1$2…$3')
    .replace(/\d+(?:[.,]\d+)*/g, 'N')
    .slice(0, 100);
}

/**
 * Il conto di `rapporti --sessioni` sui biglietti della finestra: spesa per modello (sessione e orchestratore, come
 * i rapporti la portano), chiamate fallite per causa e per strumento, le chiamate più lente, il contesto iniziale per ruolo.
 * Un biglietto non fidato porta solo numeri: si conta, e resta fuori dalle voci. PURA.
 */
export function contoSessioni(rapporti) {
  const out = {
    biglietti: 0, conRapporto: 0, nonFidati: 0, usd: 0,
    perModello: [], senzaDettaglio: { usd: 0, parti: 0 },
    // #3502: i worker girati su un Opus più vecchio dell'ultimo a listino (l'alias «opus» segue il Claude Code installato).
    opusVecchi: { ultima: ultimaVersione('opus'), biglietti: 0, perVersione: {} },
    falliti: { elencati: 0, dichiarati: 0, biglietti: 0, perCausa: [], perStrumento: [] },
    lente: [], attese: 0, contestoIniziale: [],
    // #3262: i messaggi dove più chiamate in fila hanno sommato le attese, e i biglietti le cui attese sommate superano
    // la loro durata (lo stesso tempo contato più volte). Solo numeri: il nome lo rifà cosaDelBlocco.
    fermi: [], fermiTotali: 0, oltreDurata: 0,
    ripartenze: { inCoda: 0, guasti: 0 },
  };
  const fermi = [];
  const modelli = new Map();
  const cause = new Map();
  const strumenti = new Map();
  const contesti = new Map();
  const lente = [];
  // Le parti di un biglietto (la sessione, l'orchestratore) divise per modello; senza `perModello` vale l'unico modello.
  const dividi = (parte, usd, ticket) => {
    const per = parte.perModello && typeof parte.perModello === 'object' ? Object.entries(parte.perModello) : [];
    const modelliParte = Array.isArray(parte.models) ? parte.models : [];
    const voci = per.length ? per.map(([m, g]) => [m, Number(g && g.usd) || 0]) : (modelliParte.length === 1 ? [[modelliParte[0], usd]] : []);
    out.usd += usd;
    if (!voci.length) {
      if (usd > 0) { out.senzaDettaglio.usd += usd; out.senzaDettaglio.parti += 1; }
      return;
    }
    for (const [m, v] of voci) {
      const k = unaRiga(m) || '_';
      const g = modelli.get(k) || { usd: 0, biglietti: new Set() };
      g.usd += v;
      g.biglietti.add(ticket);
      modelli.set(k, g);
    }
  };
  const conta = (mappa, k, dati, ticket, ruolo) => {
    const g = mappa.get(k) || Object.assign({ n: 0, biglietti: new Set(), ruoli: new Set() }, dati);
    g.n += 1;
    g.biglietti.add(ticket);
    g.ruoli.add(ruolo);
    mappa.set(k, g);
  };
  (Array.isArray(rapporti) ? rapporti : []).forEach((b, i) => {
    if (!b || typeof b !== 'object') return;
    out.biglietti += 1;
    const ticket = unaRiga(b.ticket) || `#${i}`;
    if (b.nonFidato === true) out.nonFidati += 1;
    const rep = b.report && typeof b.report === 'object' ? b.report : null;
    const ruolo = unaRiga(b.ruolo || b.role || (rep && rep.role)) || '?';
    const num = unaRiga(b.num);
    if (rep) {
      out.conRapporto += 1;
      // Spesa per modello e contesto iniziale viaggiano nelle note (il server rifiuta i campi che non conosce).
      const note = Array.isArray(rep.notes) ? rep.notes.map(String) : [];
      const daNota = (leggi, prefisso) => { for (const n of note) if (n.startsWith(prefisso)) { const v = leggi(n); if (v) return v; } return null; };
      const perModello = rep.perModello || daNota(leggiNotaModelli, `${NOTA_MODELLI}:`);
      dividi({ ...rep, perModello }, Number(rep.costUsd) || 0, ticket);
      const vecchi = new Set([...(Array.isArray(rep.models) ? rep.models : []), ...Object.keys(perModello || {})].map(famigliaPrezzo)
        .filter((f) => f.famiglia === 'opus' && f.versione && confrontaVersioni(f.versione, out.opusVecchi.ultima) < 0).map((f) => f.versione));
      if (vecchi.size) out.opusVecchi.biglietti += 1;
      for (const v of vecchi) out.opusVecchi.perVersione[v] = (out.opusVecchi.perVersione[v] || 0) + 1;
      if (rep.orchestrator && typeof rep.orchestrator === 'object') {
        dividi({ ...rep.orchestrator, perModello: rep.orchestrator.perModello || daNota(leggiNotaModelli, `orchestratore: ${NOTA_MODELLI}:`) }, Number(rep.orchestrator.costUsd) || 0, ticket);
      }
      out.falliti.dichiarati += Number(rep.tools && rep.tools.errors) || 0;
      const ci = rep.contestoIniziale && typeof rep.contestoIniziale === 'object' ? rep.contestoIniziale : daNota(leggiNotaContestoIniziale, `${NOTA_CONTESTO_INIZIALE}:`);
      if (ci) {
        const quando = Number(b.createdAtMs) || Date.parse(String(rep.startedAt || '')) || 0;
        const c = contesti.get(ruolo) || { primo: [], ruolo: [] };
        for (const k of ['primo', 'ruolo']) if (Number(ci[k]) > 0) c[k].push({ quando, tok: Number(ci[k]) });
        contesti.set(ruolo, c);
      }
    }
    // Il contenitore ripartito sotto il worker (#4028): lo dice il server, o la nota della veglia quando la memoria lo spiega
    // e il guasto è partito da solo.
    const inCoda = !!b.riavvio && b.riavvio.inCoda === true;
    if (b.riavvio || (rep && Array.isArray(rep.notes) && rep.notes.some((n) => String(n).startsWith(`${NOTA_FERMO} ${NOTA_RIPARTENZA}`)))) {
      out.ripartenze[inCoda ? 'inCoda' : 'guasti'] += 1;
    }
    const falliti = Array.isArray(b.strumentiFalliti) ? b.strumentiFalliti : [];
    if (falliti.length) out.falliti.biglietti += 1;
    for (const f of falliti) {
      if (!f || typeof f !== 'object') continue;
      out.falliti.elencati += 1;
      const strumento = unaRiga(String(f.nome || '').split(':')[0]) || '?';
      const causa = causaErrore(f.errore) || '(senza testo)';
      conta(cause, `${strumento}\u0000${causa}`, { strumento, causa, esempio: unaRiga(f.errore).slice(0, 160) }, ticket, ruolo);
      conta(strumenti, strumento, { strumento }, ticket, ruolo);
    }
    for (const a of Array.isArray(b.attese) ? b.attese : []) {
      if (!a || !(Number(a.secondi) > 0)) continue;
      out.attese += 1;
      // L'attesa dichiarata dal fornitore prima di ritentare non è una chiamata: la conta già il rewarm per causa.
      if (String(a.cosa || '').startsWith(`${ATTESA_FORNITORE}:`)) continue;
      lente.push({ secondi: Math.round(Number(a.secondi)), ruolo, num, cosa: unaRiga(a.cosa), quando: Number(b.createdAtMs) || 0 });
    }
    if (!rep || b.nonFidato === true) return;
    const sommaAttese = (Array.isArray(b.attese) ? b.attese : [])
      .filter((a) => a && !String(a.cosa || '').startsWith(`${ATTESA_FORNITORE}:`)).reduce((t, a) => t + (Number(a.secondi) || 0), 0);
    if (Number(rep.durationS) > 0 && sommaAttese > Number(rep.durationS)) out.oltreDurata += 1;
    for (const x of Array.isArray(rep.blocchiMessaggio) ? rep.blocchiMessaggio : []) {
      const secondi = Math.round(Number(x && x.s));
      const chiamate = Math.round(Number(x && x.chiamate));
      if (!(secondi > 0) || !(chiamate > 1)) continue;
      const aspetta = Math.min(chiamate, Math.max(0, Math.round(Number(x.aspetta)) || 0));
      fermi.push({ secondi, ruolo, num, chiamate, aspetta, quando: Number(b.createdAtMs) || 0 });
    }
  });
  out.fermiTotali = fermi.length;
  out.fermi = fermi.sort((x, y) => y.secondi - x.secondi || y.quando - x.quando).slice(0, SESSIONI_RIGHE_MAX);
  const chiudi = (g) => Object.assign({}, g, { biglietti: g.biglietti.size, ruoli: [...g.ruoli].sort() });
  out.usd = arrotondaUsd(out.usd);
  out.senzaDettaglio.usd = arrotondaUsd(out.senzaDettaglio.usd);
  out.perModello = [...modelli].map(([modello, g]) => ({ modello, usd: arrotondaUsd(g.usd), biglietti: g.biglietti.size }))
    .sort((x, y) => y.usd - x.usd || x.modello.localeCompare(y.modello));
  out.falliti.perCausa = [...cause.values()].map(chiudi).sort((x, y) => y.n - x.n || y.biglietti - x.biglietti || x.causa.localeCompare(y.causa));
  out.falliti.perStrumento = [...strumenti.values()].map(chiudi).sort((x, y) => y.n - x.n || x.strumento.localeCompare(y.strumento));
  out.lente = lente.sort((x, y) => y.secondi - x.secondi || y.quando - x.quando).slice(0, SESSIONI_RIGHE_MAX);
  // La media, e quella della metà più vecchia contro la più nuova: una crescita si vede come un salto fra le due.
  const misura = (voci) => {
    if (!voci.length) return null;
    const media = (xs) => Math.round(xs.reduce((t, x) => t + x.tok, 0) / xs.length);
    const ord = voci.slice().sort((x, y) => x.quando - y.quando);
    const meta = Math.floor(ord.length / 2);
    return { n: voci.length, media: media(voci), ...(ord.length >= 4 ? { primaMeta: media(ord.slice(0, meta)), secondaMeta: media(ord.slice(meta)) } : {}) };
  };
  out.contestoIniziale = [...contesti].map(([ruolo, c]) => ({ ruolo, primo: misura(c.primo), conIlRuolo: misura(c.ruolo) }))
    .filter((x) => x.primo || x.conIlRuolo)
    .sort((x, y) => x.ruolo.localeCompare(y.ruolo));
  return out;
}

const arrotondaUsd = (n) => Math.round((Number(n) || 0) * 10000) / 10000;

/** `rapporti --sessioni` da leggere: le quattro voci, ognuna con le sue prime righe. PURA. */
export function righeSessioni(conto, finestra = null) {
  const pct = (a, b) => (b ? `${(100 * a / b).toFixed(1)} %` : '0 %');
  const durata = (s) => (s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`);
  const ktok = (n) => `${(n / 1000).toFixed(1)}k`;
  const ruoli = (xs) => (xs.length > 4 ? `${xs.slice(0, 4).join(', ')} e altri ${xs.length - 4}` : xs.join(', '));
  const nomeModello = (m) => (m === '_' ? '(senza modello)' : `${m} (${NOMI_TARIFFA[famigliaPrezzo(m).key]})`);
  const altre = (n, cosa) => (n > 0 ? [`  e altre ${n} ${cosa}: --json per l'elenco intero`] : []);
  const quando = finestra ? ` dal ${finestra.da} al ${finestra.a}` : '';
  const c = conto;
  const out = [`Sessioni${quando}: ${c.biglietti} biglietti (${c.conRapporto} col rapporto${c.nonFidati ? `, ${c.nonFidati} non fidati: solo numeri, fuori da queste voci` : ''})`];
  out.push(`Spesa per modello, ${dollari(c.usd)} in tutto:`);
  out.push(...c.perModello.map((x) => `  ${nomeModello(x.modello)}: ${dollari(x.usd)} (${pct(x.usd, c.usd)}) in ${x.biglietti} biglietti`));
  if (c.senzaDettaglio.usd > 0) out.push(`  senza la divisione per modello (rapporti nati prima, con più modelli): ${dollari(c.senzaDettaglio.usd)} (${pct(c.senzaDettaglio.usd, c.usd)}) in ${c.senzaDettaglio.parti} parti`);
  if (!c.perModello.length && !(c.senzaDettaglio.usd > 0)) out.push('  nessuna spesa nei rapporti');
  if (c.opusVecchi.biglietti) {
    const punto = (v) => v.replace('-', '.');
    const versioni = Object.entries(c.opusVecchi.perVersione).sort((x, y) => confrontaVersioni(y[0], x[0])).map(([v, n]) => `Opus ${punto(v)} in ${n}`);
    out.push(`  worker su un Opus più vecchio di ${punto(c.opusVecchi.ultima)}: ${c.opusVecchi.biglietti} biglietti (${versioni.join(', ')})`);
  }
  const f = c.falliti;
  const dichiarati = f.dichiarati > f.elencati ? `; i rapporti ne dichiarano ${f.dichiarati}, gli elenchi si fermano a ${ELENCO_MAX_VOCI} per biglietto` : '';
  out.push(`Chiamate fallite per causa, ${f.elencati} in ${f.biglietti} biglietti${dichiarati}:`);
  out.push(...f.perCausa.slice(0, SESSIONI_RIGHE_MAX).map((x) => `  ${x.strumento} · ${x.causa}: ${x.n} (${pct(x.n, f.elencati)}) in ${x.biglietti} biglietti (${ruoli(x.ruoli)})`));
  out.push(...altre(f.perCausa.length - SESSIONI_RIGHE_MAX, 'cause'));
  if (!f.perCausa.length) out.push('  nessuna');
  out.push('Chiamate fallite per strumento:');
  out.push(...f.perStrumento.slice(0, SESSIONI_RIGHE_MAX).map((x) => `  ${x.strumento}: ${x.n} (${pct(x.n, f.elencati)}) in ${x.biglietti} biglietti (${ruoli(x.ruoli)})`));
  out.push(...altre(f.perStrumento.length - SESSIONI_RIGHE_MAX, 'voci'));
  if (!f.perStrumento.length) out.push('  nessuna');
  out.push(`Le ${SESSIONI_RIGHE_MAX} chiamate più lente (su ${c.attese} attese oltre ${ATTESA_MIN_S} s):`);
  out.push(...c.lente.map((x) => `  ${durata(x.secondi)} · ${x.ruolo}${x.num ? ` ${x.num}` : ''} · ${x.cosa.slice(0, 80)}`));
  if (!c.lente.length) out.push('  nessuna');
  const fermi = Array.isArray(c.fermi) ? c.fermi : [];
  out.push(`Messaggi fermi per più chiamate in fila, i più lunghi (su ${Number(c.fermiTotali) || 0}; biglietti con attese sommate oltre la loro durata: ${Number(c.oltreDurata) || 0}):`);
  out.push(...fermi.map((x) => `  ${durata(x.secondi)} · ${x.ruolo}${x.num ? ` ${x.num}` : ''} · ${cosaDelBlocco(x)}`));
  if (!fermi.length) out.push('  nessuno');
  const r = c.ripartenze;
  out.push(`Contenitori ripartiti da soli sotto un worker: ${r.inCoda + r.guasti} (${r.inCoda} col lavoro subito in coda, ${r.guasti} finiti in guasto)`);
  const misura = (m) => (m ? `${ktok(m.media)} su ${m.n}${m.primaMeta !== undefined ? ` (${ktok(m.primaMeta)} → ${ktok(m.secondaMeta)})` : ''}` : '-');
  out.push('Contesto iniziale per ruolo, media in token (metà più vecchia → più nuova della finestra):');
  out.push(...c.contestoIniziale.map((x) => `  ${x.ruolo}: prima richiesta ${misura(x.primo)} · dopo le istruzioni del ruolo ${misura(x.conIlRuolo)}`));
  if (!c.contestoIniziale.length) out.push('  nessun rapporto lo porta ancora');
  return out;
}
