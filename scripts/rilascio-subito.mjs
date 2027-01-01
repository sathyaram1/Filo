// rilascio-subito.mjs — una priorità 3 che ripara un guasto visibile esce subito: se fra l'ultima versione e il commit
// verde c'è una fusione col segno del server, lancia release.yml. Il segno lo decide il server (rilascioSubito.js, RIGA).
// Garanzie: tests/unit/rilascioSubito.test.mjs.

import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** La riga nel corpo della fusione di un feedback a priorità 3 che aggiunge una correzione alle novità: uguale sul server. */
export const RIGA = 'Rilascio: subito';

const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, windowsHide: true });

/**
 * Le fusioni da far uscire subito fra `da` (l'ultima versione, '' = nessuna) e `a`: `[{ sha, oggetto }]`. Solo il primo
 * genitore: lì scrive il server, mentre un commit di un ramo fuso può contenere qualunque testo.
 */
export function fusioniUrgenti({ da = '', a = 'HEAD', cwd = process.cwd() } = {}) {
  const testo = git(cwd, 'log', '--first-parent', '--format=%H%x1f%B%x1e', da ? `${da}..${a}` : a);
  return testo.split('\x1e').map((x) => x.trim()).filter(Boolean).map((x) => {
    const [sha, corpo = ''] = x.split('\x1f');
    return { sha, righe: corpo.split('\n').map((r) => r.trim()) };
  }).filter((c) => c.righe.slice(1).includes(RIGA)).map((c) => ({ sha: c.sha, oggetto: c.righe[0] }));
}

/** L'ultima versione uscita che sta nella storia di `a`, o ''. */
export function ultimaVersione(a = 'HEAD', cwd = process.cwd()) {
  try { return git(cwd, 'describe', '--tags', '--abbrev=0', '--match', 'v*', a).trim(); } catch { return ''; }
}

function main() {
  const sha = String(process.argv[2] || '');
  if (!/^[0-9a-f]{40}$/.test(sha)) {
    console.error('uso: node scripts/rilascio-subito.mjs <sha verde di main>');
    process.exit(2);
  }
  const da = ultimaVersione(sha);
  const urgenti = fusioniUrgenti({ da, a: sha });
  if (!urgenti.length) {
    console.log(`Nessun guasto urgente fra ${da || 'l\'inizio'} e ${sha.slice(0, 9)}: esce col rilascio della notte.`);
    return;
  }
  for (const u of urgenti) console.log(`Da far uscire subito: ${u.sha.slice(0, 9)} ${u.oggetto}`);
  execFileSync('gh', ['workflow', 'run', 'release.yml', '--ref', 'main', '-f', 'solo_urgenti=true'], { stdio: 'inherit', windowsHide: true });
}

const eseguitoDirettamente = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (eseguitoDirettamente) main();
