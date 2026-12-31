// release-pagina.mjs — una versione ha UNA pagina sola nelle release: `--bozza` la apre prima della costruzione per Windows,
// `--pubblicata` toglie le bozze doppie prima che Mac e Linux ci attacchino i loro file. Non pubblica niente e non crea tag.
// Perché: electron-builder può aprire due bozze, e Mac e Linux finire in quella nascosta. Prove: tests/unit/releasePagina.test.mjs.

// Il workflow lo copia accanto all'avviso e alle impronte, che importano da qui: non importa niente dal repo.

import { execFileSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSIONE = /^v\d+\.\d+\.\d+$/;
export const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** Di un gh fallito conta quello che ha detto lui, non la riga «Command failed» che Node gli mette davanti. */
export const primaRiga = (e) => String(e?.stderr || '').trim().split('\n')[0] || String(e?.message ?? e).split('\n')[0];

/**
 * Quali fra le release (`{ tag, bozza }`) sono pagine di una versione: electron-builder ne riconosce una anche dal
 * numero senza la «v», e ci attacca i file. La pagina che si scarica è la pubblicata. PURA.
 */
export function pagineDellaVersione(release, versione) {
  const numero = String(versione || '').trim().replace(/^v/, '');
  const sue = numero ? release.filter((p) => p && (p.tag === numero || p.tag === `v${numero}`)) : [];
  return { pubbliche: sue.filter((p) => !p.bozza), bozze: sue.filter((p) => p.bozza) };
}

/** L'aggiornamento di Windows la usa per scaricare solo le parti cambiate, e le costruzioni di Mac e Linux non la rifanno. */
const MAPPA_WINDOWS = 'Filo-Setup.exe.blockmap';

/** GitHub può mostrare in ritardo una pagina appena creata o tolta: si rilegge fino a un minuto e mezzo. */
export const GIRI = 10;
export const ATTESA_MS = 10_000;

/** PURA. */
export function leggiArgomenti(argv) {
  const [modo, ...resto] = argv;
  if (modo !== '--bozza' && modo !== '--pubblicata') throw new Error('serve --bozza o --pubblicata come primo argomento');
  const a = { modo: modo.slice(2) };
  for (let i = 0; i < resto.length; i += 2) {
    if (resto[i] !== '--versione' && resto[i] !== '--repo') throw new Error(`argomento sconosciuto: ${resto[i]}`);
    a[resto[i].slice(2)] = String(resto[i + 1] ?? '').trim();
  }
  if (!VERSIONE.test(a.versione || '')) throw new Error(`versione «${a.versione || ''}» fuori forma: serve vX.Y.Z`);
  if (!REPO.test(a.repo || '')) throw new Error(`repo «${a.repo || ''}» fuori forma: serve proprietario/nome`);
  return a;
}

/** Le pagine di una versione, bozze comprese: `releases/tags/<tag>` le bozze non le vede, l'elenco sì. */
function pagineDi({ gh, repo, versione }) {
  // Un file salito a metà c'è nell'elenco, ma non si scarica: non conta.
  const righe = gh(['api', '--paginate', `repos/${repo}/releases?per_page=100`,
    '--jq', '.[] | {id, tag: .tag_name, bozza: .draft, file: [.assets[] | select(.state == "uploaded") | .name]} | tojson']);
  return pagineDellaVersione(righe.split('\n').filter((r) => r.trim()).map((r) => JSON.parse(r)), versione);
}

/** Copia un file da una pagina a un'altra. Per id: col solo tag `gh release` può pescare la bozza. */
function porta({ gh, repo, nome, da, a }) {
  const id = gh(['api', `repos/${repo}/releases/${da}`, '--jq', `.assets[] | select(.name == "${nome}") | .id`]).trim();
  const dir = mkdtempSync(join(tmpdir(), 'filo-pagina-'));
  try {
    const file = join(dir, nome);
    gh(['api', '-H', 'Accept: application/octet-stream', `repos/${repo}/releases/assets/${id}`], { su: file });
    gh(['api', '--method', 'POST', '-H', 'Content-Type: application/octet-stream',
      `https://uploads.github.com/repos/${repo}/releases/${a}/assets?name=${nome}`, '--input', file, '--jq', '.id']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Il lavoro intero, con gh e attese passati da fuori. Rende l'id della pagina che resta. */
export async function esegui({ argv, gh, attendi, log = () => {} }) {
  const { modo, versione, repo } = leggiArgomenti(argv);
  let creata = false;
  let ultimo = '';
  for (let giro = 1; giro <= GIRI; giro++) {
    if (giro > 1) await attendi(ATTESA_MS);
    let bozze;
    let pubbliche;
    try {
      ({ bozze, pubbliche } = pagineDi({ gh, repo, versione }));
    } catch (e) {
      ultimo = `le release non si leggono (${primaRiga(e)})`;
      log(`${ultimo}: riprovo`);
      continue;
    }

    if (modo === 'bozza') {
      if (pubbliche.length) throw new Error(`${versione} è già pubblicata: non apro una bozza accanto`);
      if (bozze.length > 1) throw new Error(`${versione} ha ${bozze.length} bozze: i file si dividerebbero fra loro`);
      if (bozze.length === 1) {
        log(`${versione}: la bozza è una sola (${bozze[0].id}), i file vanno tutti lì.`);
        return bozze[0].id;
      }
      ultimo = `la bozza di ${versione} non compare fra le release`;
      // Una volta sola, anche se la risposta si perde: una seconda creazione rifarebbe il doppione.
      if (creata) continue;
      creata = true;
      try {
        gh(['api', '--method', 'POST', `repos/${repo}/releases`, '-f', `tag_name=${versione}`, '-f', `name=${versione.slice(1)}`,
          '-F', 'draft=true', '-F', 'prerelease=false', '--jq', '.id']);
      } catch (e) {
        ultimo = `la bozza di ${versione} non si apre (${primaRiga(e)})`;
        log(ultimo);
      }
      continue;
    }

    if (pubbliche.length !== 1) {
      // Pubblicata da pochi secondi, l'elenco può ancora darla per bozza: si rilegge, e intanto non si toglie niente.
      ultimo = `${versione} ha ${pubbliche.length} pagine pubblicate, ne serve una: non so dove attaccare i file`;
      continue;
    }
    if (!bozze.length) {
      log(`${versione}: la pagina è una sola (${pubbliche[0].id}), i file vanno lì.`);
      return pubbliche[0].id;
    }
    ultimo = `accanto a ${versione} restano ${bozze.length} bozze doppie, e i file finirebbero lì`;
    const conMappa = pubbliche[0].file.includes(MAPPA_WINDOWS) ? null : bozze.find((b) => b.file.includes(MAPPA_WINDOWS));
    if (conMappa) {
      ultimo = `${MAPPA_WINDOWS} sta solo nella bozza doppia ${conMappa.id} di ${versione}, e senza portarlo sulla pagina pubblicata la bozza non si toglie`;
      try {
        porta({ gh, repo, nome: MAPPA_WINDOWS, da: conMappa.id, a: pubbliche[0].id });
        log(`${versione}: ${MAPPA_WINDOWS} portato dalla bozza ${conMappa.id} alla pagina pubblicata.`);
      } catch (e) {
        // Mac e Linux insieme: può averlo già portato l'altro. Come sotto, lo dice la rilettura.
        ultimo += ` (${primaRiga(e)})`;
        log(`${ultimo}: rileggo`);
      }
      continue;
    }
    for (const b of bozze) {
      log(`::warning::${versione} è già pubblicata e ha anche una bozza doppia (${b.id}) che nessuno vede: la tolgo. Conteneva: ${b.file.join(', ') || 'niente'}.`);
      try {
        gh(['api', '--method', 'DELETE', `repos/${repo}/releases/${b.id}`]);
      } catch (e) {
        // Mac e Linux girano insieme: può averla già tolta l'altro. Lo dice la rilettura.
        log(`bozza ${b.id} non tolta (${primaRiga(e)}): rileggo`);
      }
    }
  }
  throw new Error(ultimo);
}

/** `su` = il file in cui va l'uscita: un allegato è binario, e letto come testo si rovinerebbe. */
export const ghVero = (args, { su } = {}) => {
  const uscita = su ? openSync(su, 'w') : 'pipe';
  try {
    return execFileSync('gh', args, {
      encoding: 'utf8', stdio: ['ignore', uscita, 'pipe'], timeout: 60_000, maxBuffer: 64 * 1024 * 1024,
      windowsHide: true,
    });
  } finally {
    if (su) closeSync(uscita);
  }
};

// Il workflow lancia una COPIA fuori dalla copia di lavoro: dietro un collegamento argv[1] e import.meta.url non
// combaciano, e senza realpath lo script uscirebbe 0 senza fare niente.
const stessoFile = (a, b) => {
  try {
    return realpathSync(a) === realpathSync(b);
  } catch {
    return resolve(a) === b;
  }
};
if (process.argv[1] && stessoFile(process.argv[1], fileURLToPath(import.meta.url))) {
  try {
    await esegui({
      argv: process.argv.slice(2),
      gh: ghVero,
      attendi: (ms) => new Promise((ok) => setTimeout(ok, ms)),
      log: (t) => console.log(t),
    });
  } catch (e) {
    console.error(`::error::pagina della versione: ${primaRiga(e)}`);
    process.exit(1);
  }
}
