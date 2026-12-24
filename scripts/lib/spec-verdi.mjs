// La memoria degli spec già verdi su un contenuto, che fa riprendere un controllo fermato dal tetto di un comando
// (#2113) o dalla fine della sessione (#3108: fra due sessioni viaggia nel rilascio). Mai committata.
// Regole: tests/unit/finishRipresaSpec.test.mjs e tests/unit/limiteSessione.test.mjs.

import { execFileSync } from 'node:child_process';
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

function memoriaQui(root) {
  const testa = git(['rev-parse', 'HEAD'], root);
  return testa.ok ? memoriaSpecVerdi(root, testa.out) : null;
}

const SPEC = /^tests\/[\w./-]+\.spec\.mjs$/;

/** { chiave, verdi } con soli percorsi di spec, o null: passa dal server, e una forma chiusa non porta testo libero. PURA. */
export function verdiValidi(dati) {
  if (!dati || typeof dati !== 'object' || !/^[0-9a-f]{40}$/.test(String(dati.chiave || '')) || !Array.isArray(dati.verdi)) return null;
  const verdi = [...new Set(dati.verdi.filter((s) => typeof s === 'string' && SPEC.test(s)))].sort();
  return verdi.length ? { chiave: dati.chiave, verdi } : null;
}

/** I verdi da mandare col rilascio per ripresa: la sessione dopo gira su un'altra macchina, e la memoria muore con questa. */
export function verdiDaPassare(root) {
  const memoria = memoriaQui(root);
  return memoria ? verdiValidi({ chiave: memoria.chiave, verdi: [...memoria.verdi] }) : null;
}

/**
 * Chi riprende su una macchina nuova si ritrova i verdi arrivati dal server, se il contenuto del ramo è lo stesso: un
 * commit in più cambia la chiave e non valgono niente. Quanti ne ha segnati.
 */
export function seminaVerdi(root, dati) {
  const arrivati = verdiValidi(dati);
  const memoria = arrivati ? memoriaQui(root) : null;
  if (!memoria || memoria.chiave !== arrivati.chiave) return 0;
  memoria.segna(arrivati.verdi);
  return arrivati.verdi.length;
}
