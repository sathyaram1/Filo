// Il clone di filo-security da cui il manutentore legge i rami del server (#2340, #3168): dove si cerca, come si
// prepara se manca (sola lettura, niente file sul disco), come si aggiorna, e le righe che dicono cosa non va.
// Sentinella: tests/unit/manutentore.test.mjs (i casi #2340 e #3168).

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { dentroIlRepo } from './dentro-il-repo.mjs';
import { URL_SERVER, cartellaCloneServer, chiHaRespinto } from './git-server.mjs';
import { cartellaDelServer } from './ramo-server.mjs';
import { marcatoreWorker } from './dati-worker.mjs';
import { sessioneCloud } from './sessione-cloud.mjs';

/**
 * Dove sta il clone di filo-security da cui leggere i rami del server: `--clone-server`, se no quello dei lavori server
 * (cartellaCloneServer), se no accanto al checkout di Filo anche da una sua worktree (cartellaDelServer, la ricerca di
 * chiusura e verifica locali), se no accanto alla cartella della sessione che il marcatore di un clone del giro nomina
 * (#2340.2). Un clone ha `.git`. → { dir } | { dir: '', cercati }. PURA rispetto a `esiste` e `marcatore`.
 */
export function cloneDelServer({ root, env = {}, scelta = '', esiste = existsSync, marcatore = marcatoreWorker } = {}) {
  const dato = String(scelta || '').trim();
  const accanto = dato ? '' : cartellaDelServer(root, esiste);
  const m = dato ? null : marcatore(root);
  const daSessione = m ? join(dirname(resolve(m.principale)), 'filo-security') : '';
  const cercati = dato ? [resolve(dato)] : [cartellaCloneServer(env), accanto ? dirname(accanto) : join(dirname(resolve(root)), 'filo-security'), daSessione].filter(Boolean);
  const dir = cercati.find((d) => esiste(join(d, '.git')));
  return dir ? { dir } : { dir: '', cercati: [...new Set(cercati)] };
}

/** Quando il clone ha visto il server l'ultima volta: l'ultimo fetch, o il clone stesso. NaN se non si sa. */
function ultimoAggiornamentoDel(dir) {
  for (const f of ['FETCH_HEAD', 'packed-refs', 'HEAD']) {
    try { return statSync(join(dir, '.git', f)).mtimeMs; } catch (_) { /* il prossimo */ }
  }
  return NaN;
}

/** L'avviso dei rami del server letti da un clone che non si è aggiornato. PURA. */
export function rigaCloneComEra(dir, ms, { motivo = '', corto = false } = {}) {
  const quando = Number.isFinite(ms) ? `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC` : 'un momento che non so';
  const parziale = corto ? ' È un clone poco profondo, come quello con cui parte una sessione cloud: probabilmente ha solo main e il ramo della sessione, e i lavori del server mancano.' : '';
  return `Rami del server NON aggiornati${motivo ? ` (${motivo})` : ''}: sono quelli del clone ${dir} com'era alle ${quando}.${parziale}`;
}

const ambienteGit = () => ({ ...process.env, GIT_TERMINAL_PROMPT: '0' });
/** La riga di git che dice il perché: la prima con fatal/error, non l'ultima, che è spesso un consiglio generico. */
const ultimaRiga = (r) => {
  const righe = String(r.stderr || (r.error && r.error.message) || '').trim().split('\n').map((x) => x.trim()).filter(Boolean);
  return righe.find((x) => /^(fatal|error):/i.test(x)) || righe.pop() || `uscito con ${r.status}`;
};

/**
 * Aggiorna in sola lettura tutti i rami del clone del server col git della sessione: in locale quello dell'owner, nelle
 * routine il proxy della sessione (git-server al biglietto del manutentore dice no, #2340).
 * Il clone di partenza di una sessione cloud è poco profondo e ha solo main: si completa, o la base con main non si trova.
 * → l'avviso da mettere in coda se non riesce, o ''.
 */
export function aggiornaCloneServer(dir) {
  const corto = existsSync(join(dir, '.git', 'shallow'));
  const r = spawnSync('git', ['-C', dir, 'fetch', '--prune', '--quiet', ...(corto ? ['--unshallow'] : []), 'origin', '+refs/heads/*:refs/remotes/origin/*'],
    { encoding: 'utf8', timeout: 300_000, env: ambienteGit() });
  if (r.status === 0) return '';
  return rigaCloneComEra(dir, ultimoAggiornamentoDel(dir), { motivo: ultimaRiga(r), corto });
}

/** La riga che dice che i rami del server mancano, e perché: senza, un elenco senza di loro sembrerebbe completo. PURA. */
export function rigaServerAssente(cercati, { senzaFetch = false } = {}) {
  const rimedio = senzaFetch
    ? 'senza --senza-fetch lo preparo da me, o passa la cartella con --clone-server <dir> o FILO_SERVER_CLONE.'
    : 'passa la cartella con --clone-server <dir> o FILO_SERVER_CLONE.';
  return `Rami del server NON letti: nessun clone di filo-security in ${(cercati || []).join(' né in ')}. Gli incroci coi lavori del server non si vedono: ${rimedio}`;
}

/**
 * Il passo che manca quando il clone non si prepara: chi l'ha respinto decide di chi è il passo. In cloud un rifiuto
 * vuol dire che il proxy della sessione non serve filo-security alla routine del manutentore (#3168). PURA.
 */
export function rigaClonePreparazioneFallita(dir, { motivo = '', chi = '', cloud = false, cercati = [] } = {}) {
  const dove = ` in ${[dir, ...cercati.filter((c) => c !== dir)].join(' né in ')}`;
  const respinto = chi === 'proxy' ? ', respinto dal proxy della sessione' : chi === 'github' ? ', respinto da GitHub' : chi === 'ignoto' ? ', rifiuto senza firma' : '';
  let passo;
  if (chi && cloud) passo = 'Manca un passo dell\'owner: agganciare il repository filo-security alla routine del manutentore, così il proxy della sessione lo serve. Fino ad allora i lavori del server si mettono nell\'ordine senza vederne gli incroci.';
  else if (chi) passo = 'Manca l\'accesso a filo-security del git di questa macchina (le credenziali dell\'owner): con quello lo preparo alla prossima lettura, oppure passa un clone con --clone-server <dir> o FILO_SERVER_CLONE.';
  else passo = 'Non è un rifiuto: rilancia e lo riprovo da me, oppure passa un clone con --clone-server <dir> o FILO_SERVER_CLONE.';
  return `Rami del server NON letti: nessun clone di filo-security${dove}, e prepararlo in ${dir} non è riuscito (git: «${motivo}»${respinto}). ${passo}`;
}

/**
 * Prepara il clone in `dir`, in sola lettura: senza file sul disco (`--no-checkout`) e senza contenuti (`blob:none`),
 * che a rami e incroci bastano gli alberi. Nasce in una cartella accanto e si sposta solo intero: un clone interrotto
 * non lascia un `.git` a metà che la volta dopo sembrerebbe buono. `url` cambia solo nelle prove.
 * → { ok: true, dir } | { ok: false, motivo, chi }
 */
export function preparaCloneServer(dir, { root = '', url = URL_SERVER } = {}) {
  const meta = resolve(dir);
  if (root && cloneDentroIlRepo(meta, root)) return { ok: false, motivo: `la cartella sta dentro il checkout di Filo (${resolve(root)}), che si pubblica`, chi: '' };
  let piena = false;
  try { piena = readdirSync(meta).length > 0; } catch (_) { /* non c'è: si crea */ }
  if (piena) return { ok: false, motivo: 'la cartella c\'è ma non è un clone, e non la tocco', chi: '' };
  const prima = join(dirname(meta), `.${basename(meta)}.in-preparazione-${process.pid}`);
  rmSync(prima, { recursive: true, force: true });
  try { mkdirSync(dirname(meta), { recursive: true }); } catch (_) { /* lo dice git */ }
  const r = spawnSync('git', ['clone', '--quiet', '--no-checkout', '--filter=blob:none', url, prima],
    { encoding: 'utf8', timeout: 300_000, env: ambienteGit() });
  if (r.status !== 0) {
    rmSync(prima, { recursive: true, force: true });
    return { ok: false, motivo: ultimaRiga(r), chi: chiHaRespinto(r.stderr) };
  }
  try {
    rmSync(meta, { recursive: true, force: true });
    renameSync(prima, meta);
  } catch (e) {
    rmSync(prima, { recursive: true, force: true });
    return { ok: false, motivo: String(e.message).split('\n')[0], chi: '' };
  }
  return { ok: true, dir: meta };
}

/**
 * Il clone da leggere: quello trovato, o quello preparato adesso nel primo posto dove si cerca. Con `senzaFetch` niente
 * rete, quindi niente preparazione. → { dir, preparato? } | { dir: '', motivo, avviso }
 */
export function cloneDaLeggere({ root, env = {}, scelta = '', senzaFetch = false, url = URL_SERVER } = {}) {
  const c = cloneDelServer({ root, env, scelta });
  if (c.dir) return { dir: c.dir };
  const assente = `nessun clone di filo-security in ${c.cercati.join(' né in ')}`;
  if (senzaFetch) return { dir: '', motivo: assente, avviso: rigaServerAssente(c.cercati, { senzaFetch: true }) };
  const p = preparaCloneServer(c.cercati[0], { root, url });
  if (p.ok) return { dir: p.dir, preparato: true };
  return {
    dir: '',
    motivo: `${assente}, e prepararlo non è riuscito`,
    avviso: rigaClonePreparazioneFallita(c.cercati[0], { motivo: p.motivo, chi: p.chi, cloud: sessioneCloud(env), cercati: c.cercati }),
  };
}
