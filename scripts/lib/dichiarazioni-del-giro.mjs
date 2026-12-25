// Cosa dichiara chi corregge sulle prove del giro, e come lo legge chi verifica dopo: le prove riparate (una riga nel
// file) e quelle contestate (righe in un commit vuoto, perché il report non arriva al verificatore). Non rilancia
// niente: il rilancio sta in prove-tolte.mjs. Regola: patterns/le-prove-di-un-giro-stanno-nel-ramo-e-la-cartella-si-svuota.md.

import { execFileSync } from './lanci-nascosti.cjs';
import { rossiPersi } from './casi-delle-prove.mjs';

const PROVE_GIRO = 'tests/verifica/';
const PROVA = /\.spec\.m?js$/;

function gitOut(args, root) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
}

// Il numero del feedback come nome di cartella: niente barre né `..`.
const cartellaDelNumero = (num) => {
  const n = String(num || '').trim().replace(/^#/, '');
  return /^[\w.-]+$/.test(n) && !/^\.+$/.test(n) ? `${PROVE_GIRO}${n}` : '';
};

// ─── Prove riparate (#2838) ───

// La riga con cui chi corregge dichiara una prova del giro riparata invece che tolta: la legge chi verifica dopo.
export const SEGNO_RIPARATA = '// prova riparata:';
const RIGA_RIPARATA = /^[ \t]*\/\/[ \t]*prova riparata:[ \t]*(\S[^\r\n]*?)[ \t]*$/m;

/** Il perché scritto nella riga della prova riparata, '' senza. PURA. */
export function motivoRiparata(testo) {
  const m = RIGA_RIPARATA.exec(String(testo || ''));
  return m ? m[1] : '';
}

/**
 * '' se la prova cambiata è riparata, altrimenti il perché: porta la riga, com'è adesso è verde sul codice nuovo e, sul
 * codice della critica, è rossa su ogni caso che lì era rosso com'era (riproduce ancora il rilievo). Gli esiti sono
 * quelli del rilancio: `nuovaDopo` com'è sul codice nuovo, `vecchiaPrima` e `nuovaPrima` com'era e com'è su quello della critica. PURA.
 */
export function esitoRiparazione({ motivo = '', nuovaDopo, vecchiaPrima, nuovaPrima } = {}) {
  if (!motivo) return `non porta la riga «${SEGNO_RIPARATA} <cosa aveva di sbagliato>»`;
  if (nuovaDopo && nuovaDopo.rossa) return 'com\'è adesso è rossa anche sul codice nuovo';
  if (!nuovaDopo?.casi || !vecchiaPrima?.casi || !nuovaPrima?.casi) return 'Playwright non ha scritto l\'esito di ogni caso, e senza non so confrontarli';
  const rossi = Object.keys(vecchiaPrima.casi).filter((t) => vecchiaPrima.casi[t] === false);
  if (!rossi.length) return 'com\'era non era rossa nemmeno sul codice della critica: non riproduceva un rilievo';
  const persi = rossiPersi(vecchiaPrima.casi, nuovaPrima.casi);
  if (persi.length) return `sul codice della critica non è più rossa su ${persi.map((t) => `«${t}»`).join(', ')}: non riproduce più il rilievo (i titoli dei casi restano com'erano)`;
  return '';
}

/** L'avviso a chi consegna per le prove riparate accettate (`{ prova: motivo }`), '' senza. PURA. */
export function testoRiparate(riparate) {
  const l = Object.entries(riparate && typeof riparate === 'object' ? riparate : {});
  if (!l.length) return '';
  return [
    `${l.length === 1 ? 'Questa prova del giro, com\'era, è rossa' : 'Queste prove del giro, com\'erano, sono rosse'} sul codice nuovo, ma ${l.length === 1 ? 'è riparata' : 'sono riparate'}: come ${l.length === 1 ? 'è' : 'sono'} adesso`,
    'passa sul codice nuovo e, su quello della critica, è rossa sugli stessi casi. La giudica chi verifica dopo, dalla sua',
    'riga; scrivilo anche nel report.',
    ...l.map(([f, m]) => `  · ${f}: ${m}`),
  ].join('\n');
}

/** Le prove riparate nella cartella del giro del feedback `num`, a HEAD: `[{ prova, motivo }]`, [] se git non risponde. */
export function proveRiparateNelGiro(num, root) {
  const cartella = cartellaDelNumero(num);
  if (!cartella) return [];
  try {
    const files = gitOut(['ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', `${cartella}/`], root).split('\0').filter(Boolean);
    return files.filter((f) => PROVA.test(f)).map((prova) => ({ prova, motivo: motivoRiparata(gitOut(['show', `HEAD:${prova}`], root)) })).filter((x) => x.motivo);
  } catch (_) { return []; }
}

/** Per chi verifica: le prove del giro che chi ha corretto ha riparato, da giudicare. '' senza. PURA. */
export function testoRiparatePerChiVerifica(lista) {
  const l = (Array.isArray(lista) ? lista : []).filter((x) => x && x.prova && x.motivo);
  if (!l.length) return '';
  return [
    '## Prove del giro riparate da chi ha corretto',
    '',
    'Chi ha corretto ha cambiato queste prove del giro invece di toglierle, dichiarando un difetto della prova. La consegna',
    'ha controllato che, come sono adesso, passino sul codice nuovo e siano rosse sugli stessi casi su quello della critica:',
    ...l.map((x) => `  · ${x.prova}: ${x.motivo}`),
    '',
    'Quando le rilanci in partenza guarda anche il loro cambio (`git log -p -- <file>`): su questi file è l\'occhiata al',
    'diff che ti spetta. Se la prova nuova non riproduce più il rilievo per cui era nata, quella porta è aperta: rilievo di',
    `livello 2, interno. Giudicata, togli la riga «${SEGNO_RIPARATA}» nel commit della critica, o chi viene dopo la rigiudica.`,
  ].join('\n');
}

// ─── Prove contestate (#1553) ───

export const OPZIONE_CONTESTA = '--contesta';
export const USO_CONTESTA = '`--contesta <prova> "<perché>"`';
// Il perché lo legge chi decide se la prova era sbagliata: tre parole non gli dicono cosa guardare.
export const MIN_PERCHE_CONTESTA = 20;
export const RIGA_CONTESTA = 'Filo-contesta: ';

const pulito = (p) => String(p || '').trim().replace(/\\/g, '/').replace(/^\.\//, '');

/**
 * Cosa non va nelle contestazioni `[{ prova, perche }]`, una frase per voce ([] se vanno bene): si contesta solo una
 * prova (.spec) della `cartella` del giro di questo feedback, una volta, con un perché. PURA.
 */
export function contestazioniStorte(lista, cartella) {
  const l = Array.isArray(lista) ? lista : [];
  const c = pulito(cartella).replace(/\/+$/, '');
  if (!l.length) return [];
  if (!c) return [`non so qual è la cartella delle prove del giro di questo feedback: ${OPZIONE_CONTESTA} vale solo per le sue prove.`];
  const viste = new Set();
  const errori = [];
  for (const x of l) {
    const prova = pulito(x && x.prova);
    const perche = String((x && x.perche) || '').trim();
    if (!prova.startsWith(`${c}/`) || prova.split('/').includes('..')) errori.push(`${prova || '(vuota)'}: si contestano solo le prove di ${c}/, quelle dei giri di questo feedback`);
    else if (!PROVA.test(prova)) errori.push(`${prova}: non è una prova (.spec.mjs); un file di supporto non si contesta, si rimette com'era`);
    else if (viste.has(prova)) errori.push(`${prova}: contestata due volte`);
    else if (perche.length < MIN_PERCHE_CONTESTA) errori.push(`${prova}: il perché è di ${perche.length} caratteri, ne servono almeno ${MIN_PERCHE_CONTESTA}: scrivi cosa controlla la prova invece della porta del rilievo`);
    viste.add(prova);
  }
  return errori;
}

/**
 * Dalla riga di `verify-local.mjs corretto`, le coppie `--contesta <prova> "<perché>"` (anche `--contesta=<prova>`):
 * `{ resto, contestate, errore }`. PURA.
 */
export function estraiContestazioni(args) {
  const lista = (Array.isArray(args) ? args : []).map((a) => String(a ?? ''));
  const resto = [];
  const contestate = [];
  for (let i = 0; i < lista.length; i += 1) {
    const a = lista[i];
    if (a !== OPZIONE_CONTESTA && !a.startsWith(`${OPZIONE_CONTESTA}=`)) { resto.push(a); continue; }
    const prova = (a === OPZIONE_CONTESTA ? lista[++i] : a.slice(OPZIONE_CONTESTA.length + 1)) ?? '';
    const perche = lista[++i];
    if (!String(prova).trim() || String(prova).startsWith('-') || perche === undefined || String(perche).startsWith('--')) {
      return { resto: lista, contestate: [], errore: `${OPZIONE_CONTESTA} vuole la prova del giro e, fra virgolette, perché controlla la cosa sbagliata: ${USO_CONTESTA}` };
    }
    contestate.push({ prova: String(prova).trim(), perche });
  }
  return { resto, contestate, errore: '' };
}

/** Le contestazioni lette dalla riga di comando, coi percorsi in forma normale. PURA. */
export function contestazioniPulite(lista) {
  return (Array.isArray(lista) ? lista : []).map((x) => ({ prova: pulito(x && x.prova), perche: String((x && x.perche) || '').trim() }));
}

/** Il rifiuto delle contestazioni storte. PURA. */
export function testoContestazioniStorte(errori) {
  return [
    `Consegna respinta: ${OPZIONE_CONTESTA} non vale così.`,
    ...errori.map((e) => `  · ${e}`),
    `Si scrive ${USO_CONTESTA}, una volta per prova; la prova resta com'era alla critica.`,
  ].join('\n');
}

/** L'ultimo esito di una contestata, in parole. PURA. */
export function esitoContestata(x) {
  if (!x || x.rossa == null) return 'non rilanciata alla consegna';
  if (!x.rossa) return 'verde sul codice nuovo';
  const casi = Array.isArray(x.casi) && x.casi.length ? `, casi rossi ${x.casi.map((t) => `«${t}»`).join(', ')}` : '';
  return `rossa sul codice nuovo${casi}`;
}

const righe = (lista) => lista.map((x) => `  · ${x.prova}: ${x.perche} (ultimo esito: ${esitoContestata(x)})`);

/** Le contestazioni accettate, per chi consegna e per il report che legge l'owner. '' senza. PURA. */
export function testoContestate(lista) {
  const l = (Array.isArray(lista) ? lista : []).filter((x) => x && x.prova);
  if (!l.length) return '';
  return [
    `Prove del giro contestate da chi ha corretto: ${l.length === 1 ? 'resta com\'era e non ferma' : 'restano com\'erano e non fermano'} la consegna; le giudica chi verifica dopo.`,
    ...righe(l),
  ].join('\n');
}

/** Il messaggio del commit vuoto che porta le contestazioni a chi verifica dopo. PURA. */
export function messaggioContestazioni(lista) {
  const l = (Array.isArray(lista) ? lista : []).filter((x) => x && x.prova);
  return [
    'prove del giro contestate da chi ha corretto',
    '',
    ...l.map((x) => `${RIGA_CONTESTA}${JSON.stringify({ prova: x.prova, perche: x.perche, esito: esitoContestata(x) })}`),
  ].join('\n');
}

/** Le contestazioni scritte in un messaggio di commit, `[{ prova, perche, esito }]`. PURA. */
export function contestazioniDalMessaggio(messaggio) {
  const out = [];
  for (const riga of String(messaggio || '').split('\n')) {
    if (!riga.startsWith(RIGA_CONTESTA)) continue;
    try {
      const o = JSON.parse(riga.slice(RIGA_CONTESTA.length));
      if (o && typeof o.prova === 'string' && o.prova) out.push({ prova: o.prova, perche: String(o.perche || ''), esito: String(o.esito || '') });
    } catch (_) { /* una riga storta non è una contestazione */ }
  }
  return out;
}

/**
 * Il commit vuoto con le contestazioni, in cima al ramo: lo sha, o `motivo` se git dice di no. Una consegna rifiutata e
 * rilanciata non ne aggiunge un secondo uguale.
 */
export function registraContestazioni(lista, root) {
  const messaggio = messaggioContestazioni(lista);
  try {
    if (gitOut(['log', '-1', '--format=%B'], root).trim() === messaggio.trim()) return { sha: gitOut(['rev-parse', 'HEAD'], root).trim(), motivo: '' };
    gitOut(['commit', '-q', '--allow-empty', '--no-verify', '-m', messaggio], root);
    return { sha: gitOut(['rev-parse', 'HEAD'], root).trim(), motivo: '' };
  } catch (e) {
    return { sha: '', motivo: String((e && e.message) || e).split('\n')[0] };
  }
}

/**
 * Per chi verifica: le contestazioni dell'ultima consegna, se da lei la cartella del giro di `num` non è cambiata (chi
 * ha verificato dopo l'ha già toccata) e la prova c'è ancora. [] se git non risponde.
 */
export function contestazioniNelGiro(num, root, principale = '') {
  const cartella = cartellaDelNumero(num);
  if (!cartella) return [];
  try {
    const base = principale ? gitOut(['merge-base', 'HEAD', principale], root).trim() : '';
    const log = gitOut(['log', '--format=%H%x00%B%x1e', '-n', '400', ...(base ? [`${base}..HEAD`] : ['HEAD'])], root);
    for (const voce of log.split('\x1e')) {
      const [sha, corpo] = voce.replace(/^\s+/, '').split('\0');
      const lista = contestazioniDalMessaggio(corpo).filter((x) => x.prova.startsWith(`${cartella}/`));
      if (!sha || !lista.length) continue;
      if (gitOut(['diff', '--name-only', sha, 'HEAD', '--', `${cartella}/`], root).trim()) return [];
      const ci = new Set(gitOut(['ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', `${cartella}/`], root).split('\0').filter(Boolean));
      return lista.filter((x) => ci.has(x.prova));
    }
    return [];
  } catch (_) { return []; }
}

/** Per chi verifica: le prove contestate da chi ha corretto, da decidere nella critica. '' senza. PURA. */
export function testoContestatePerChiVerifica(lista) {
  const l = (Array.isArray(lista) ? lista : []).filter((x) => x && x.prova);
  if (!l.length) return '';
  return [
    '## Prove del giro contestate da chi ha corretto',
    '',
    'Chi ha corretto ha consegnato con queste prove del giro rosse, dichiarando che controllano la cosa sbagliata e non la',
    'porta del rilievo. Sono rimaste com\'erano, e la consegna non si è fermata per loro:',
    ...l.map((x) => `  · ${x.prova}: ${x.perche}${x.esito ? ` (alla consegna: ${x.esito})` : ''}`),
    '',
    'Decidi su ognuna, e scrivi la decisione nel riassunto della critica. Se la prova era sbagliata, correggila tenendo la',
    'porta del rilievo per cui era nata (stessi titoli dei casi, e su quella porta resta rossa finché il codice non la',
    'chiude). Se la porta è ancora aperta, la prova aveva ragione: è un rilievo, come ogni prova rossa di un giro passato.',
  ].join('\n');
}
