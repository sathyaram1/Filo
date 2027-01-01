// La mappa prova → file dell'ultima suite di main, e il ramo messo a confronto con lei (#2502): la parte che legge
// GitHub, git e i sorgenti. La logica pura sta in mappaProve.mjs, la scelta per finish:check e per lo strumento
// (scripts/mappa-prove.mjs) in spec-che-usano.mjs.

import { execFileSync } from './lanci-nascosti.cjs';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SOGLIA_TROPPE, blocchiDelDiff, mappaDaRegistro, righeDelBlocco, rigaSullaMappa } from './mappaProve.mjs';
import { repoDaRemoto } from '../rossi-della-suite.mjs';

const TETTO_BYTE = 512 * 1024 * 1024;
// La mappa nasce a ogni corsa: se nelle ultime cinque arrivate in fondo non c'è, il guasto è suo e cercarla più indietro
// costa e basta. Le corse annullate, scavalcate da una fusione dopo, sono molte di più e non hanno un verdetto.
const CORSE_GUARDATE = 5;
// Il lavoro di suite.yml che stampa la mappa nel registro: chi lo rinomina lì lo cambia anche qui.
const LAVORO_DELLA_MAPPA = 'verdetto';
export const CARTELLA_COPIE = join(tmpdir(), 'filo-mappa-prove');

export const git = (args, root, input = undefined) => {
  try { return { ok: true, out: execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: TETTO_BYTE, input, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] }) }; } catch (e) { return { ok: false, out: '', errore: String(e.stderr || e.message || e).trim().split('\n')[0] }; }
};
const ghVero = (args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: TETTO_BYTE, stdio: ['ignore', 'pipe', 'pipe'] });
const haCommit = (c, root) => Boolean(c) && git(['cat-file', '-e', `${c}^{commit}`], root).ok;

/**
 * La mappa: da un file, o dal registro della corsa della suite (l'ultima su main che ne ha una), con una copia locale.
 * `gh` e `copie` li sostituiscono le prove.
 */
export function leggiMappa({ file = '', corsa = '', root, gh = ghVero, copie = CARTELLA_COPIE }) {
  if (file) {
    let testo;
    try { testo = readFileSync(file, 'utf8'); } catch (e) { return { errore: `non leggo ${file}: ${e.message}` }; }
    if (testo.trimStart().startsWith('{')) {
      try { return { mappa: JSON.parse(testo), fonte: file }; } catch (e) { return { errore: `${file} non è JSON: ${e.message}` }; }
    }
    const m = mappaDaRegistro(testo);
    return m.errore ? m : { mappa: m.mappa, fonte: file };
  }
  // Dal remoto del clone e non da GITHUB_REPOSITORY: le prove di finish:check girano in cloni finti anche dentro GitHub.
  const repo = repoDaRemoto(git(['remote', 'get-url', 'origin'], root).out);
  if (!repo) return { errore: 'non so quale repo leggere: il remoto origin non è su GitHub' };
  let corse;
  try {
    corse = corsa
      ? [{ id: Number(corsa) }]
      : JSON.parse(gh(['api', `repos/${repo}/actions/workflows/suite.yml/runs?branch=main&status=completed&per_page=100`, '--jq', '[.workflow_runs[] | {id, conclusion}]']))
        .filter((r) => r.conclusion !== 'cancelled').slice(0, CORSE_GUARDATE);
  } catch (e) { return { errore: `le corse della suite non si leggono: ${String(e.stderr || e.message).trim().split('\n')[0]}` }; }
  const conserva = (nome, testo) => { try { mkdirSync(copie, { recursive: true }); writeFileSync(join(copie, nome), testo); } catch (_) {} };
  for (const { id } of corse) {
    const copia = join(copie, `${id}.json`);
    if (existsSync(copia)) {
      try { return { mappa: JSON.parse(readFileSync(copia, 'utf8')), fonte: `corsa ${id}` }; } catch (_) {}
    }
    // Una corsa finita non cambia: quella senza mappa non si riscarica a ogni domanda.
    if (existsSync(join(copie, `${id}.senza`))) continue;
    let registro;
    try {
      const lavori = JSON.parse(gh(['api', `repos/${repo}/actions/runs/${id}/jobs?per_page=100`, '--jq', '[.jobs[] | {id, name, status}]']));
      const verdetto = lavori.find((j) => j.name === LAVORO_DELLA_MAPPA && j.status === 'completed');
      if (!verdetto) continue;
      registro = gh(['api', `repos/${repo}/actions/jobs/${verdetto.id}/logs`]);
    } catch (_) { continue; }
    const m = mappaDaRegistro(registro);
    if (m.errore) { conserva(`${id}.senza`, m.errore); continue; }
    conserva(`${id}.json`, JSON.stringify(m.mappa));
    return { mappa: m.mappa, fonte: `corsa ${id}` };
  }
  return { errore: corsa ? `la corsa ${corsa} non ha una mappa nel registro del verdetto` : `nessuna delle ultime ${corse.length} corse della suite su main arrivate in fondo ha una mappa nel registro del verdetto` };
}

/**
 * Le righe cambiate, nella numerazione del commit della mappa. `diff` è un `git diff -U0` fatto da `primaDi`; i file
 * nominati valgono interi, `salta` quelli del diff da non guardare. Senza il commit della mappa qui, le righe restano
 * quelle del diff e si dice.
 */
export function cambiDelDiff({ diff, primaDi = '', file = [], salta = () => false, commitMappa = '', root }) {
  const cambi = new Map();
  for (const f of file) if (f.startsWith('src/')) cambi.set(f, null);
  const { file: blocchi, tolti } = blocchiDelDiff(diff || '');
  let nota = '';
  const traducibile = Boolean(primaDi) && haCommit(commitMappa, root);
  if (primaDi && commitMappa && !traducibile) nota = `il commit della mappa ${commitMappa.slice(0, 10)} qui non c'è (git fetch origin main): le righe del diff le prendo come sono, e possono essere spostate.`;
  for (const [rel, bs] of blocchi) {
    if (!rel.startsWith('src/') || cambi.has(rel) || salta(rel)) continue;
    let righe = bs.flatMap(righeDelBlocco);
    if (tolti.includes(rel)) { cambi.set(rel, null); continue; }
    if (traducibile) {
      const d = git(['diff', '-U0', '--no-color', '--no-ext-diff', commitMappa, primaDi, '--', rel], root);
      if (d.ok) {
        const verso = blocchiDelDiff(d.out).file.get(rel) || [];
        righe = righe.map((r) => rigaSullaMappa(r, verso));
      }
    }
    cambi.set(rel, [...new Set(righe)].sort((x, y) => x - y));
  }
  return { cambi, nuovi: nuovi.filter((f) => f.startsWith('src/')), nota };
}

/**
 * Il testo dei file della mappa al suo commit, per seguire i nomi delle righe cambiate; senza quel commit, o per un file
 * che lì non c'è, quello di adesso. Si leggono insieme alla prima domanda: seguire un nome li guarda tutti.
 */
export function sorgenteDellaMappa(mappa, root) {
  let letti = null;
  const leggi = () => {
    letti = new Map();
    if (!haCommit(mappa.commit, root)) return;
    const elenco = Object.keys(mappa.file);
    let out;
    try {
      out = execFileSync('git', ['cat-file', '--batch'], { cwd: root, maxBuffer: TETTO_BYTE, input: `${elenco.map((rel) => `${mappa.commit}:${rel}`).join('\n')}\n`, stdio: ['pipe', 'pipe', 'ignore'] });
    } catch (_) { return; }
    let i = 0;
    for (const rel of elenco) {
      const fine = out.indexOf(10, i);
      if (fine < 0) return;
      const m = out.toString('utf8', i, fine).match(/ blob (\d+)$/);
      i = fine + 1;
      if (!m) continue;
      letti.set(rel, out.toString('utf8', i, i + Number(m[1])));
      i += Number(m[1]) + 1;
    }
  };
  return (rel) => {
    if (!letti) leggi();
    if (!letti.has(rel)) { let t = null; try { t = readFileSync(join(root, rel), 'utf8'); } catch (_) {} letti.set(rel, t); }
    return letti.get(rel);
  };
}

/**
 * Gli spec della mappa (tests/<nome>, senza estensione) per le righe che il ramo cambia in `file`: `specs` passano dalle
 * funzioni cambiate o nominano il file (`omonime`) o la voce cambiata, `soloCaricano` sono gli altri che lo toccano.
 */
export function sceltaDallaMappa({ mappa, file, base, root, omonime = null }) {
  if (!file.length) return { specs: [], soloCaricano: [], nota: '' };
  const mb = git(['merge-base', base, 'HEAD'], root);
  const primaDi = mb.ok ? mb.out.trim() : base;
  const diff = git(['diff', '-U0', '--no-color', '--no-ext-diff', primaDi, '--', ...file], root).out;
  const { cambi, nota } = cambiDelDiff({ diff, primaDi, commitMappa: mappa.commit, root });
  const { prove } = proveDelCambio(mappa, cambi, { sorgente: sorgenteDellaMappa(mappa, root), omonime });
  const nomi = (xs) => xs.map((p) => p.spec.replace(/\.spec\.mjs$/, ''));
  return { specs: nomi(prove.filter((p) => SI_LANCIA.has(p.livello))), soloCaricano: nomi(prove.filter((p) => !SI_LANCIA.has(p.livello))), nota };
}

/** Cosa ha scelto la mappa, o perché non c'era: finish:check lo stampa prima di partire. PURA. */
export function testoDellaMappa({ letta, daMappa }) {
  if (!letta) return '';
  if (letta.errore) return `▸ Mappa prova → file non disponibile (${letta.errore}): scelgo gli spec per area e nome.`;
  if (!daMappa) return '';
  const righe = [`▸ Mappa prova → file (${letta.fonte}, commit ${String(letta.mappa.commit || '?').slice(0, 10)}): ${daMappa.specs.length ? `${daMappa.specs.length} spec passano dalle funzioni cambiate, o nominano il file o la voce cambiata, e li lancio` : 'nessuno spec passa dalle funzioni cambiate'}.`];
  if (daMappa.soloCaricano.length) righe.push(`  Altri ${daMappa.soloCaricano.length} caricano soltanto i file cambiati, o passano da funzioni che quasi tutte le prove eseguono o che leggono intera una tabella cambiata: non li lancio, li corre la suite su main. L'elenco col tempo previsto: node scripts/mappa-prove.mjs`);
  if (daMappa.ignoti) righe.push(`  ${daMappa.ignoti} spec la mappa non li conosce (nuovi, o in una parte della suite che non è arrivata in fondo): quelli li scelgo per area e nome.`);
  if (daMappa.nota) righe.push(`  ${daMappa.nota}`);
  return righe.join('\n');
}
