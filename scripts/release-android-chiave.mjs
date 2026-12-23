// La firma dell'app Android, creata dall'owner sul suo PC: una copia dove vuole lui, e il segreto di GitHub.
// Non ne crea mai una seconda: con un'altra firma i telefoni rifiutano ogni aggiornamento.
// Regole: patterns/android-esce-in-una-release-sua.md; prove: tests/unit/androidFirma.test.mjs.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as pausa } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { AMBIENTE, SEGRETO, creaFirma, leggiFirma } from './lib/android-firma.mjs';
import { TAG, clienteGitHub, statoPubblicato } from './lib/android-rilascio.mjs';
import { dentroIlRepo } from './lib/dentro-il-repo.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NOME_COPIA = 'filo-android-chiave.pem';
const USO = `Uso: npm run android:chiave -- <cartella dove tenere la copia>
     npm run android:chiave -- --da <la copia>   (rimette su GitHub la chiave che hai già)`;

class Fermo extends Error {}

export function repoPubblico(radice = ROOT) {
  const p = JSON.parse(readFileSync(join(radice, 'package.json'), 'utf8')).build.publish;
  const { owner, repo } = Array.isArray(p) ? p[0] : p;
  return `${owner}/${repo}`;
}

/**
 * La firma dell'app già pubblicata: '' se non ne è mai uscita una. Lancia se non si riesce a sapere. La lettura è quella
 * di chi pubblica: due risposte diverse a «cosa è uscito» lascerebbero passare la chiave sbagliata.
 */
export async function firmaPubblicata(repo, fetchImpl = fetch, attendi = () => pausa(500)) {
  const breve = (dove, opzioni) => fetchImpl(dove, { ...opzioni, signal: AbortSignal.timeout(20_000) });
  const { scheda } = await statoPubblicato(clienteGitHub({ repo, fetchImpl: breve, attendi }));
  return scheda?.firma || '';
}

const ghVero = (args, ingresso = '') => {
  const r = spawnSync('gh', args, { input: ingresso, encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  return { manca: r.error?.code === 'ENOENT', ok: r.status === 0, uscita: r.stdout || '', errore: (r.stderr || r.error?.message || '').trim() };
};

const paginaCorse = (repo) => `https://github.com/${repo}/actions/workflows/android.yml`;
const paginaVersione = (repo) => `https://github.com/${repo}/releases/tag/${TAG}`;

const aMano = (repo, file) => `Mettila tu su GitHub:
  1. apri https://github.com/${repo}/settings/environments e scegli «${AMBIENTE}»
  2. in «Environment secrets» premi «Add environment secret»
  3. nome: ${SEGRETO}
  4. valore: tutto il testo di ${file}, dalla prima all'ultima riga
Poi fai uscire la versione per il telefono:
  5. apri ${paginaCorse(repo)} e premi «Run workflow»
  6. fra una mezz'ora la trovi qui: ${paginaVersione(repo)}`;

export async function esegui(argv, { gh = ghVero, pubblicata = firmaPubblicata, radice = ROOT, log = console.log, bit } = {}) {
  const repo = repoPubblico(radice);
  const rimette = argv[0] === '--da';
  const dato = rimette ? argv[1] : argv[0];
  if (!dato || dato.startsWith('--') || argv.length !== (rimette ? 2 : 1)) throw new Fermo(USO);
  // La tilde la apre la shell, ma non fra virgolette e non su Windows.
  const percorso = resolve(dato.replace(/^~(?=[\\/]|$)/, homedir()));
  if (dentroIlRepo(percorso, radice)) throw new Fermo('La chiave non sta mai nella cartella di Filo: finirebbe online col resto. Scegli un altro posto.');

  let uscita;
  try { uscita = await pubblicata(repo); } catch (e) {
    throw new Fermo(`Non riesco a sapere con quale chiave è uscita l'app per Android: ${e.message}.\nUna chiave sbagliata bloccherebbe gli aggiornamenti, quindi non tocco niente. Se è la rete, riprova.`);
  }
  const elenco = gh(['secret', 'list', '--env', AMBIENTE, '--repo', repo, '--json', 'name']);
  if (!elenco.ok && !elenco.manca) throw new Fermo(`GitHub non mi fa leggere i segreti: ${elenco.errore}\nSe chiede l'accesso: gh auth login`);
  const giaLi = elenco.ok && JSON.parse(elenco.uscita || '[]').some((s) => s.name === SEGRETO);

  let file; let testo;
  if (rimette) {
    file = percorso;
    if (!existsSync(file)) throw new Fermo(`Non trovo ${file}.`);
    testo = readFileSync(file, 'utf8');
    let letta;
    try { letta = leggiFirma(testo); } catch (e) { throw new Fermo(`${file}: ${e.message}`); }
    if (uscita && letta.impronta !== uscita) throw new Fermo('Questa non è la chiave con cui è uscita l\'app: i telefoni rifiuterebbero ogni aggiornamento. Serve l\'altra copia.');
  } else {
    if (giaLi) throw new Fermo(`La chiave c'è già su GitHub. Una seconda bloccherebbe gli aggiornamenti: non la creo.`);
    if (uscita) throw new Fermo(`L'app per Android è già uscita con una chiave: serve quella, non una nuova.\nRimettila dalla tua copia: npm run android:chiave -- --da <la copia>`);
    if (!existsSync(percorso) || !statSync(percorso).isDirectory()) throw new Fermo(`La cartella ${percorso} non c'è: creala, o scegline un'altra.`);
    file = join(percorso, NOME_COPIA);
    if (existsSync(file)) throw new Fermo(`In ${percorso} c'è già una chiave. Se è quella buona: npm run android:chiave -- --da "${file}"`);
    testo = creaFirma(bit ? { bit } : {});
    // La copia prima del segreto: da GitHub un segreto non si rilegge più.
    writeFileSync(file, testo, { mode: 0o600, flag: 'wx' });
    log(`✓ Chiave creata: ${file}
  Tienine una seconda copia fuori da questo PC. Se la perdi, l'app non si aggiorna più; chi la ha può firmare un'app come se fosse Filo.`);
  }

  if (elenco.manca) { log(`Su questo PC non c'è GitHub CLI (gh). ${aMano(repo, file)}`); return { file, suGitHub: false }; }
  const messo = gh(['secret', 'set', SEGRETO, '--env', AMBIENTE, '--repo', repo], testo);
  if (!messo.ok) throw new Fermo(`GitHub non ha preso la chiave: ${messo.errore}\n${aMano(repo, file)}`);
  log(`✓ Chiave su GitHub, nell'ambiente «${AMBIENTE}».`);
  const partita = gh(['workflow', 'run', 'android.yml', '--ref', 'main', '--repo', repo]);
  log(partita.ok
    ? `✓ La versione per il telefono si sta costruendo. Fra una mezz'ora la trovi qui: https://github.com/${repo}/releases/tag/android`
    : `La versione per il telefono esce alla prossima modifica dell'app, o da qui, con «Run workflow»: https://github.com/${repo}/actions/workflows/android.yml`);
  return { file, suGitHub: true };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  esegui(process.argv.slice(2)).catch((e) => {
    console.error(`\n✗ ${e instanceof Fermo ? e.message : e.stack}`);
    process.exitCode = 1;
  });
}
