// Chi esce per primo mentre il battito vive (#3248): Claude Code, il turno dell'orchestratore, il worker, finish:check o
// il battito stesso col suo segnale. Esce verso il server solo in forma chiusa (nomi da elenco e ore, #2337); legge, non
// ferma niente. Regole: tests/unit/uscitaSessione.test.mjs.

import { closeSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { corsaPerBattito, fileCorsa } from './corsa-controlli.mjs';
import { gitIn } from './branch-integrity.mjs';
import { dirImpostazioniUtente } from './orchestratore-cieco.mjs';
import { bigliettoFinito, leggiMarcatoreBiglietto } from './routine-ticket.mjs';
import { pidAlive } from './routine-beat.mjs';
import { cartellaSottoAgenti, chiusuraDi } from './veglia-worker.mjs';
import { leggiMeta } from '../session-report.mjs';

// Gli stessi nomi che il server accetta (sessioneMorta.js di filo-security, CHI_USCITA).
export const CHI = Object.freeze(['battito', 'claude', 'orchestratore', 'worker', 'finish-check']);
// I segnali che un processo staccato può ricevere e gestire; SIGKILL non si intercetta.
export const SEGNALI = Object.freeze(['SIGTERM', 'SIGHUP', 'SIGINT', 'SIGQUIT']);
export const OGNI_MS = 5000;
// Un transcript si rilegge di rado: chiude un turno una volta, e la coda costa qualche decina di KB.
export const TRASCRITTI_OGNI_MS = 30 * 1000;
const CODA_BYTE = 64 * 1024;

export const statoIniziale = () => ({ visti: [], corsaPid: 0, eventi: [] });

/**
 * Lo stato dopo una lettura, e se gli usciti sono cambiati. Esce solo chi era stato visto vivo; chi torna (una corsa
 * nuova, un transcript che riprende) esce dall'elenco, così una corsa fermata a mano e rilanciata non diventa la causa
 * di una morte di ore dopo. PURA.
 * `l`: { claude: bool|null, corsa: { pid, viva }|null, orchestratoreChiusoMs, workerChiusoMs } (NaN = aperto, null = non letto)
 */
export function aggiornaUscite(stato, l, adesso) {
  const visti = new Set(stato.visti);
  const eventi = new Map(stato.eventi.map((e) => [e.chi, e]));
  let corsaPid = stato.corsaPid;
  const esce = (chi, ms) => { if (visti.has(chi) && !eventi.has(chi)) eventi.set(chi, { chi, ms: Math.round(ms) }); };
  const vive = (chi) => { visti.add(chi); eventi.delete(chi); };

  if (l.claude === true) visti.add('claude');
  else if (l.claude === false) esce('claude', adesso);

  const c = l.corsa;
  if (c && c.viva) { vive('finish-check'); corsaPid = c.pid; } else if (c && c.pid === corsaPid) esce('finish-check', adesso);

  for (const [chi, ms] of [['orchestratore', l.orchestratoreChiusoMs], ['worker', l.workerChiusoMs]]) {
    if (ms === null || ms === undefined) continue;
    if (Number.isFinite(ms)) esce(chi, Math.min(ms, adesso)); else vive(chi);
  }

  const nuovi = [...eventi.values()].sort((a, b) => a.ms - b.ms);
  const prima = JSON.stringify(stato.eventi);
  return { stato: { visti: [...visti], corsaPid, eventi: nuovi }, cambiato: JSON.stringify(nuovi) !== prima };
}

function coda(file) {
  let fd = null;
  try {
    const size = statSync(file).size;
    const da = Math.max(0, size - CODA_BYTE);
    const buf = Buffer.alloc(size - da);
    fd = openSync(file, 'r');
    readSync(fd, buf, 0, buf.length, da);
    return buf.toString('utf8').split('\n').filter((r) => r.trim());
  } catch (_) {
    return [];
  } finally {
    if (fd !== null) { try { closeSync(fd); } catch (_) { /* già chiuso */ } }
  }
}

const mtime = (p) => { try { return statSync(p).mtimeMs; } catch (_) { return NaN; } };

/** Il transcript principale della sessione, o ''. */
export function transcriptPrincipale({ sessione = '', configDir = '' } = {}) {
  const s = String(sessione || '').trim();
  if (!/^[A-Za-z0-9_-]+$/.test(s)) return '';
  const progetti = join(configDir || dirImpostazioniUtente(), 'projects');
  let nomi = [];
  try { nomi = readdirSync(progetti); } catch (_) { return ''; }
  for (const n of nomi) {
    const f = join(progetti, n, `${s}.jsonl`);
    if (Number.isFinite(mtime(f))) return f;
  }
  return '';
}

/** Il transcript del worker: il sotto-agente lanciato dall'orchestratore (senza lanciatore nel meta) più recente. */
export function transcriptDelWorker(dir, dopoMs = -Infinity) {
  let nomi = [];
  try { nomi = dir ? readdirSync(dir).filter((n) => n.endsWith('.jsonl')) : []; } catch (_) { return ''; }
  let scelto = '';
  let piuRecente = -Infinity;
  for (const n of nomi) {
    const p = join(dir, n);
    const m = mtime(p);
    const meta = leggiMeta(p);
    if (!(m >= dopoMs) || (meta && typeof meta.parentAgentId === 'string' && meta.parentAgentId.trim())) continue;
    if (m >= piuRecente) { piuRecente = m; scelto = p; }
  }
  return scelto;
}

/**
 * Le letture del sistema per `aggiornaUscite`, con file e ramo della corsa fissati alla partenza (git una volta sola) e
 * i transcript riletti ogni TRASCRITTI_OGNI_MS. Senza un worker sotto-agente il transcript principale è del worker.
 */
export function creaLettore({ root, ticket, env = process.env, configDir = '', adesso = Date.now } = {}) {
  const file = fileCorsa(root);
  const r = gitIn(root)(['rev-parse', '--abbrev-ref', 'HEAD']);
  const ramo = r.ok ? r.out : '';
  const pid = Number(env.CLAUDE_PID);
  const sessione = String(env.CLAUDE_CODE_SESSION_ID || '');
  const m = leggiMarcatoreBiglietto(root);
  const mio = !!(m && String(m.ticket || '') === String(ticket || ''));
  const dopoMs = mio && Number.isFinite(Date.parse(String(m.since || ''))) ? Date.parse(String(m.since)) : -Infinity;
  let trascritti = { orchestratoreChiusoMs: null, workerChiusoMs: null };
  let lettiMs = -Infinity;
  const leggiTrascritti = () => {
    const principale = transcriptPrincipale({ sessione, configDir });
    const worker = transcriptDelWorker(cartellaSottoAgenti({ sessione, configDir }), dopoMs);
    const chiuso = (f) => (f ? chiusuraDi(coda(f)) : null);
    return worker
      ? { orchestratoreChiusoMs: chiuso(principale), workerChiusoMs: chiuso(worker) }
      : { orchestratoreChiusoMs: null, workerChiusoMs: chiuso(principale) };
  };
  return {
    finito: () => bigliettoFinito(leggiMarcatoreBiglietto(root)),
    leggi() {
      const ora = adesso();
      if (ora - lettiMs >= TRASCRITTI_OGNI_MS) { trascritti = leggiTrascritti(); lettiMs = ora; }
      const c = corsaPerBattito(root, { file, ramo: () => ramo });
      return {
        claude: Number.isInteger(pid) && pid > 0 ? pidAlive(pid) : null,
        corsa: c ? { pid: c.pid, viva: c.viva } : null,
        ...trascritti,
      };
    },
  };
}

/** L'osservatore del battito: `passo()` legge e dice se gli usciti sono cambiati, `eventi()` li dà. */
export function creaOsservatore({ lettore, adesso = Date.now } = {}) {
  let stato = statoIniziale();
  return {
    finito: () => { try { return lettore.finito(); } catch (_) { return false; } },
    passo() {
      try {
        if (lettore.finito()) return false;
        const r = aggiornaUscite(stato, lettore.leggi(), adesso());
        stato = r.stato;
        return r.cambiato;
      } catch (_) {
        return false;
      }
    },
    eventi: () => stato.eventi.map((e) => ({ ...e })),
  };
}
