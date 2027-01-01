// La memoria della prova dei test nuovi, un giro (un file senza il lavoro, o con) alla volta: una prova fermata a metà
// riprende da dove era, e un commit di codice fa rifare solo i giri che dipendono da quel codice (#4550).
// Regole: tests/unit/provaTestNuovi.test.mjs.

import { execFileSync } from './lanci-nascosti.cjs';
import { createHash } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { dentroProveGiro } from './solo-tolte.mjs';

const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });

/** La cartella di git del clone: il salvataggio automatico non la vede. */
export const cartellaGit = (root) => git(root, ['rev-parse', '--absolute-git-dir']).trim();

const eMd = (p) => /\.md$/i.test(p);

/** La riga delle novità e i testi in .md: da soli non cambiano l'esito dei test. PURA. */
export const soloTesto = (p) => p === 'src/shared/patchNotes.js' || (eMd(p) && !/^tests\//.test(p));

/** Un testo che una prova nomina (la sentinella che lo legge, #2505.1) conta come codice per quella prova. PURA. */
export const testoNominato = (p, prova) => eMd(p) && String(prova).includes(basename(p));

/**
 * Da cosa dipende ogni giro di un file, in una stringa: cambia quella, si rifà. «con» dipende da tutta la punta; «senza» e
 * «stretto» dalla base, dal file e (solo «senza») dai moduli di prova del ramo. Gli altri file di prova del ramo no: uno
 * corretto farebbe rifare tutti. `contesto`: ciò che le prove leggono fuori dal repo. → (file, giro) => chiave
 */
export function chiaviDeiGiri(root, base, head, { moduli = [], contesto = '' } = {}) {
  const voci = new Map(git(root, ['ls-tree', '-r', '--full-tree', '-z', head]).split('\0').filter(Boolean)
    .map((r) => [r.slice(r.indexOf('\t') + 1), r]).filter(([p]) => !dentroProveGiro(p)));
  const testi = [...voci.keys()].filter(soloTesto);
  const codice = [...voci].filter(([p]) => !soloTesto(p)).map(([, r]) => r);
  const impronta = (...pezzi) => createHash('sha1').update(pezzi.flat().join('\0')).digest('hex');
  const comune = impronta(codice);
  return (file, giro) => {
    if (giro !== 'con') return impronta(giro, contesto, base, voci.get(file) || '', giro === 'senza' ? moduli.map((m) => voci.get(m) || '') : []);
    const prova = git(root, ['show', `${head}:${file}`]);
    return impronta(giro, contesto, comune, testi.filter((p) => testoNominato(p, prova)).map((p) => voci.get(p)));
  };
}

/** I giri già fatti in `root`. Scrive a ogni giro; una scrittura fallita costa solo la ripresa. */
export function memoriaDeiGiri(root) {
  const file = join(cartellaGit(root), 'filo-prova-test-nuovi-giri.json');
  let giri = {};
  try { giri = JSON.parse(readFileSync(file, 'utf8')) || {}; } catch (_) { /* nessun giro fatto */ }
  const scrivi = () => {
    // Prima accanto e poi al suo posto: uccisa a metà, la scrittura non si porta via i giri di prima.
    try { writeFileSync(`${file}.nuovo`, JSON.stringify(giri)); renameSync(`${file}.nuovo`, file); } catch (_) { /* si rifanno */ }
  };
  return {
    leggi(nome, giro, chiave) {
      const g = giri[`${giro} ${nome}`];
      return g && g.chiave === chiave ? { esiti: new Map(g.esiti), partito: g.partito, ...(g.errore ? { errore: g.errore } : {}) } : null;
    },
    segna(nome, giro, chiave, esito, buono) {
      giri[`${giro} ${nome}`] = { chiave, buono, esiti: [...esito.esiti], partito: esito.partito, ...(esito.errore ? { errore: esito.errore } : {}) };
      scrivi();
    },
    /** I giri andati male: chi rilancia una prova già finita li vuole rivedere, non riletti. */
    dimenticaCattivi() {
      giri = Object.fromEntries(Object.entries(giri).filter(([, g]) => g && g.buono));
      scrivi();
    },
  };
}
