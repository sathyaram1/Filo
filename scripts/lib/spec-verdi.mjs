// La memoria degli spec già verdi su un contenuto, che fa riprendere un controllo fermato dal tetto di un comando
// (#2113) o dalla fine della sessione (#3108: fra due sessioni viaggia nel piano). Mai committata.
// Regole: tests/unit/finishRipresaSpec.test.mjs e tests/unit/limiteSessione.test.mjs.

import { execFileSync } from './lanci-nascosti.cjs';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { dentroProveGiro } from './solo-tolte.mjs';

/** I verdi di `chiave`; la memoria di un altro contenuto non vale niente. */
export function leggiSpecVerdi(file, chiave) {
  try {
    const j = JSON.parse(readFileSync(file, 'utf8'));
    return new Set(j && j.sha === chiave && Array.isArray(j.verdi) ? j.verdi.map(String) : []);
  } catch (_) { return new Set(); }
}

/** La memoria di un altro contenuto si butta. Una scrittura fallita costa solo la ripresa, non il controllo. */
export function segnaSpecVerdi(file, chiave, specs) {
  const verdi = leggiSpecVerdi(file, chiave);
  for (const s of specs || []) verdi.add(String(s));
  return scrivi(file, chiave, verdi);
}

/** Toglie spec già segnati che il lancio ha poi dato rossi fuori da un test. */
export function togliSpecVerdi(file, chiave, specs) {
  const verdi = leggiSpecVerdi(file, chiave);
  for (const s of specs || []) verdi.delete(String(s));
  return scrivi(file, chiave, verdi);
}

function scrivi(file, chiave, verdi) {
  try { writeFileSync(file, JSON.stringify({ sha: chiave, verdi: [...verdi].sort() })); } catch (_) { /* si riparte da capo */ }
  return verdi;
}

function git(args, cwd) {
  try {
    return { ok: true, out: execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 }).trim() };
  } catch (_) { return { ok: false, out: '' }; }
}

/**
 * Il contenuto di `sha` al netto delle prove del giro: chi verifica le committa mentre il controllo gira, e un
 * rilancio dopo il tetto deve ripartire dai verdi lo stesso (#2113). Senza git vale il commit.
 */
export function chiaveDelContenuto(root, sha) {
  const r = git(['ls-tree', '-r', '--full-tree', sha], root);
  if (!r.ok) return sha;
  const righe = r.out.split('\n').filter((l) => !dentroProveGiro(l.split('\t')[1]));
  return createHash('sha1').update(righe.join('\n')).digest('hex');
}

/** PURA. */
export function specDaRiprendere(specs, verdi) {
  const gia = verdi instanceof Set ? verdi : new Set(verdi || []);
  const restano = [];
  const saltati = [];
  for (const s of specs || []) (gia.has(s) ? saltati : restano).push(s);
  return { restano, saltati };
}

/** La memoria dei verdi sul contenuto di `sha`, nella cartella git di `root`: fuori dall'albero, mai committata. */
export function memoriaSpecVerdi(root, sha) {
  const r = git(['rev-parse', '--git-path', 'filo-spec-verdi.json'], root);
  if (!r.ok || !r.out) return null;
  const file = resolve(root, r.out);
  const chiave = chiaveDelContenuto(root, sha);
  return { file, chiave, verdi: leggiSpecVerdi(file, chiave), segna(specs) { this.verdi = segnaSpecVerdi(file, chiave, specs); } };
}

// La riga che porta i verdi nel piano: la sessione dopo gira su un'altra macchina, e la memoria qui sopra muore con questa.
const PREFISSO = 'Controlli già verdi su ';
const RIGA = /^\s*Controlli già verdi su ([0-9a-f]{40}): (\[.*\])\s*$/;

/** La riga da copiare nel piano, '' senza verdi. PURA. */
export function rigaVerdi(chiave, verdi) {
  const elenco = [...(verdi || [])].map(String).sort();
  return chiave && elenco.length ? `${PREFISSO}${chiave}: ${JSON.stringify(elenco)}` : '';
}

/** L'ultima riga dei verdi di un piano: { chiave, verdi } o null. PURA. */
export function verdiDalPiano(piano) {
  let trovata = null;
  for (const riga of String(piano || '').split('\n')) {
    const m = RIGA.exec(riga);
    if (!m) continue;
    let elenco = null;
    try { elenco = JSON.parse(m[2]); } catch (_) { continue; }
    if (Array.isArray(elenco) && elenco.every((s) => typeof s === 'string')) trovata = { chiave: m[1], verdi: elenco };
  }
  return trovata;
}

/**
 * Chi riprende un lavoro su una macchina nuova si ritrova i verdi che il piano porta, se il contenuto del ramo è lo
 * stesso: un commit in più cambia la chiave e non vale niente. Quanti ne ha segnati.
 */
export function seminaVerdiDalPiano(root, piano) {
  const dalPiano = verdiDalPiano(piano);
  if (!dalPiano) return 0;
  const testa = git(['rev-parse', 'HEAD'], root);
  const memoria = testa.ok ? memoriaSpecVerdi(root, testa.out) : null;
  if (!memoria || memoria.chiave !== dalPiano.chiave) return 0;
  memoria.segna(dalPiano.verdi);
  return dalPiano.verdi.length;
}
