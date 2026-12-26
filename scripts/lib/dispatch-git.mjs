// Dispatch, git e ritentativi: diff del ramo, comandi git best-effort e withRetry.
// Non decide niente sul lavoro: dà i fatti del repo agli altri pezzi di dispatch.
// Il contratto di dispatch sta nell'intestazione di scripts/dispatch.mjs, che riesporta ogni nome di qui.

import { execFileSync } from './lanci-nascosti.cjs';
import { assicuraStoria, refspecMain, TETTO_STORIA_MS } from './unit-sulla-fusione.mjs';
import { MAIN_BRANCH, ROOT } from './dispatch-config.mjs';

// ─── git (best-effort, come negli altri script di routine) ────────────────────

export function tryGit(args) {
  try { return { ok: true, out: execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim() }; }
  catch (e) { return { ok: false, out: `${e.stdout || ''}${e.stderr || ''}`.trim() || e.message }; }
}

/**
 * Il diff del ramo contro il main di GitHub, con la base e la punta su cui è calcolato: chi lo ricalcola usa
 * quelle. Un diff che git non sa calcolare esce con `ok: false` e il motivo, mai come diff vuoto (#740); uno vuoto
 * esce solo se il contenuto del ramo è davvero quello della base comune, e lo dichiara in `vuoto`.
 * È testo anche dove un attributo lo renderebbe opaco (#1502): fuori restano solo i media binari davvero (`media`),
 * e ogni altro file con un NUL dentro è elencato in `binari`.
 * @returns {{ok:true, diff:string, base:{ref:string, sha:string}, head:string, comando:string,
 *   media:Array<{file:string, stato:string, byte:number}>, binari:Array<{file:string, stato:string, byte:number}>,
 *   vuoto?:{commitPropri:number|null, soloMedia?:number}}
 *   | {ok:false, motivo:string, diff:'', base:object|null, head:string}}
 */
export function diffForBranch(branch, root = ROOT, { main = MAIN_BRANCH, passi } = {}) {
  // Il diff non si ripulisce: gli spazi in fondo all'ultima riga fanno parte del ramo.
  const git = (args, { grezzo = false } = {}) => {
    try {
      const out = execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 30, timeout: TETTO_STORIA_MS });
      return { ok: true, out: grezzo ? out : out.trim() };
    } catch (e) {
      return { ok: false, out: `${e.stdout || ''}${e.stderr || ''}`.trim() || String(e.message || e) };
    }
  };
  const primaRiga = (s) => String(s || '').split(/\r?\n/).find((r) => r.trim()) || '';
  const guasto = (motivo, base = null, head = '') => ({ ok: false, motivo, diff: '', base, head });
  if (!branch) return guasto('nessun ramo di cui calcolare il diff');
  // La base è il main REMOTO: quello locale, nel clone delle routine, è indietro di decine di versioni e gonfia il
  // diff di modifiche già fuse. Niente ripiego sul main locale, che è proprio la base sbagliata.
  const f = git(['fetch', '--quiet', 'origin', refspecMain(main)]);
  const baseSha = git(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${main}^{commit}`]);
  if (!baseSha.ok) {
    return guasto(`non ho origin/${main} da usare come base${f.ok ? '' : `, e scaricarlo non riesce (${primaRiga(f.out)})`}`);
  }
  // Senza download riuscito si usa l'ultimo origin/main scaricato: più vecchio, il diff può solo crescere.
  if (!f.ok) process.stderr.write(`[dispatch] origin/${main} non si aggiorna (${primaRiga(f.out)}): diff calcolato sull'ultima copia scaricata\n`);
  const base = { ref: `origin/${main}`, sha: baseSha.out };
  // Il ramo può esistere solo su origin (worker/* pushato ma non in locale).
  const ref = [`refs/heads/${branch}`, `refs/remotes/origin/${branch}`]
    .find((r) => git(['rev-parse', '--verify', '--quiet', r]).ok);
  const headSha = ref ? git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]) : { ok: false };
  if (!headSha.ok) return guasto(`il ramo ${branch} non c'è, né qui né fra quelli scaricati da origin`, base);
  const head = headSha.out;
  // Un clone poco profondo non ha la base comune: si scarica la storia che manca, come per la fusione di prova.
  const storia = assicuraStoria({ git, mainSha: base.sha, punta: head, main, ...(passi ? { passi } : {}) });
  if (storia.errore) return guasto(storia.errore, base, head);
  const comune = git(['merge-base', base.sha, head]);
  if (!comune.ok) return guasto(`ramo e origin/${main} non hanno una base comune`, base, head);
  // Quali file cambiano e cosa c'è dentro si chiede ai blob, non agli attributi: quelli li scrive il ramo stesso.
  const elenco = git(['diff', '--raw', '-z', '--no-renames', '--no-abbrev', `${base.sha}...${head}`], { grezzo: true });
  if (!elenco.ok) return guasto(`l'elenco dei file cambiati non si calcola (${primaRiga(elenco.out)})`, base, head);
  const voci = vociRaw(elenco.out);
  const blob = blobConNul(root, voci.map((v) => v.sha));
  if (!blob.ok) return guasto(`i file cambiati non si leggono (${blob.motivo})`, base, head);
  const scheda = (v) => ({ file: v.file, stato: v.stato, byte: blob.byte.get(v.sha) || 0 });
  const media = voci.filter((v) => MEDIA_RE.test(v.file) && blob.nul.has(v.sha));
  const binari = voci.filter((v) => !MEDIA_RE.test(v.file) && blob.nul.has(v.sha)).map(scheda);
  const fuori = media.map((v) => `:(exclude,literal)${v.file}`);
  const args = ['diff', '--text', '--no-textconv', `${base.sha}...${head}`, ...(fuori.length ? ['--', '.', ...fuori] : [])];
  const fatto = { base, head, comando: comandoGit(args), media: media.map(scheda), binari };
  // Fra gli sha, non fra i nomi: il diff è esattamente quello del comando che il payload dichiara.
  const r = git(args, { grezzo: true });
  if (!r.ok) return guasto(`git diff non riesce (${primaRiga(r.out)})`, base, head);
  if (r.out) return { ok: true, diff: r.out, ...fatto };
  const propri = () => { const n = git(['rev-list', '--count', `${base.sha}..${head}`]); return n.ok ? Number(n.out) : null; };
  const vuotoMa = 'il diff è uscito vuoto ma il ramo cambia dei file rispetto alla base comune con main';
  if (voci.length > media.length) return guasto(vuotoMa, base, head);
  if (media.length) return { ok: true, diff: '', ...fatto, vuoto: { commitPropri: propri(), soloMedia: media.length } };
  // Vuoto vale solo se l'albero del ramo è quello della base comune: è la prova che non passa dal testo del diff.
  const albero = (sha) => git(['rev-parse', '--verify', '--quiet', `${sha}^{tree}`]);
  const [a, b] = [albero(comune.out.split('\n')[0]), albero(head)];
  if (!a.ok || !b.ok || a.out !== b.out) return guasto(vuotoMa, base, head);
  return { ok: true, diff: '', ...fatto, vuoto: { commitPropri: propri() } };
}

// I media che restano fuori dal diff di testo, se hanno un NUL dentro: lì `--text` darebbe solo byte illeggibili.
// Un «media» senza NUL è testo, e nel diff ci resta.
const MEDIA_RE = /\.(png|jpe?g|webp|gif|ico|icns|pdf|avif|heic|bdic|woff2?|ttf|otf|mp3|wav|ogg|mp4|webm)$/i;

/** Le voci di `git diff --raw -z --no-renames --no-abbrev`: il file, lo stato e il blob da guardare (il vecchio se tolto). PURA. */
export function vociRaw(out) {
  const parti = String(out || '').split('\0');
  const voci = [];
  for (let i = 0; i + 1 < parti.length; i += 2) {
    const m = /^:(\d+) (\d+) ([0-9a-f]+) ([0-9a-f]+) ([A-Z])/.exec(parti[i]);
    if (!m || !parti[i + 1]) continue;
    // Un sottomodulo punta a un commit, non a un blob: nel diff di testo è già la riga «Subproject commit».
    const gitlink = m[1] === '160000' || m[2] === '160000';
    voci.push({ file: parti[i + 1], stato: m[5], sha: gitlink ? '' : m[5] === 'D' ? m[3] : m[4] });
  }
  return voci;
}

// I blob con un NUL dentro e la loro taglia, letti in un solo `cat-file --batch`.
function blobConNul(root, shas) {
  const unici = [...new Set(shas.filter((s) => s && !/^0+$/.test(s)))];
  const nul = new Set();
  const byte = new Map();
  if (!unici.length) return { ok: true, nul, byte };
  let out;
  try {
    out = execFileSync('git', ['cat-file', '--batch'], { cwd: root, input: `${unici.join('\n')}\n`, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 1 << 30, timeout: TETTO_STORIA_MS });
  } catch (e) {
    return { ok: false, motivo: String((e.stderr && String(e.stderr).trim()) || e.message || e).split('\n')[0] };
  }
  let i = 0;
  while (i < out.length) {
    const a = out.indexOf(0x0a, i);
    if (a < 0) break;
    const [sha, tipo, taglia] = out.toString('utf8', i, a).split(' ');
    if (tipo !== 'blob') return { ok: false, motivo: `${sha} non è un blob leggibile (${tipo || 'niente'})` };
    const n = Number(taglia);
    byte.set(sha, n);
    if (out.subarray(a + 1, a + 1 + n).includes(0)) nul.add(sha);
    i = a + 1 + n + 1;
  }
  return { ok: true, nul, byte };
}

// Il comando come lo si riscrive in una shell: gli argomenti con caratteri speciali fra apici.
function comandoGit(args) {
  return ['git', ...args].map((a) => (/^[\w@%+=:,./^-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`)).join(' ');
}

// ─── Retry (esportato, testato in tests/unit/dispatch.test.mjs) ───────────────

/**
 * Ritenta `fn` fino a `attempts` volte con backoff lineare. Un guasto
 * transitorio (rete verso Firestore, sottoprocesso morto) non deve far
 * "sembrare vuota" una coda piena: prima dei #310+ un singolo errore
 * inghiottito bastava a saltare decine di todo e mandare il giro in audit.
 * Dopo l'ultimo tentativo rilancia l'errore: decide il CHIAMANTE il fallback.
 */
/**
 * Guasto dichiarato: "non posso lavorare in sicurezza". `kind`:
 *   - 'transient'  rete, quota, deposito irraggiungibile, coda illeggibile →
 *                  la sessione si chiude senza altri tentativi (ci riprova
 *                  l'orchestratore successivo fra 6h: nessuna logica di retry
 *                  da scrivere = nessuna logica di retry da sbagliare);
 *   - 'permanent'  il branch nello stato non esiste più → riprovare ogni 6h è
 *                  inutile: il feedback esce dal giro automatico (`design`).
 * Un guasto non si traveste da "giornata tranquilla": è già costato
 * un'ondata di lavoro fantasma.
 */
export function routineFault(kind, message) {
  const e = new Error(message);
  e.faultKind = kind === 'permanent' ? 'permanent' : 'transient';
  return e;
}

export async function withRetry(fn, label = 'operazione', { attempts = 3, baseDelayMs = 2000 } = {}) {
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      process.stderr.write(`[dispatch] ${label} fallita (tentativo ${i}/${attempts}): ${e?.message || e}\n`);
      if (i < attempts) await new Promise((r) => setTimeout(r, baseDelayMs * i));
    }
  }
  throw lastErr;
}

// (Qui viveva buildSnapshot: la lettura della coda da questa macchina, con la
// chiave che apriva tutti i feedback. È sparita con la chiave e col ridisegno:
// lo snapshot lo costruisce il server — functions/src/routine/queue.js — e la
// distinzione "coda vuota ≠ coda illeggibile" vive là, dove la coda si legge.)
