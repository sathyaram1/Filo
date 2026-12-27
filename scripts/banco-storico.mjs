// banco-storico.mjs: l'andamento del banco delle prestazioni (#3182) su main, per scenario, e quale fusione ha
// peggiorato cosa oltre il rumore. Legge le righe [registro-banco] dei registri di banco.yml con `gh api`.
// Uso: node scripts/banco-storico.mjs [--giorni N] [--json]. Logica: scripts/lib/banco.mjs.

import { execFileSync } from './lib/lanci-nascosti.cjs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leggiRegistro, storico, testoStorico } from './lib/banco.mjs';
import { repoDaRemoto, ordinaCorse } from './rossi-della-suite.mjs';

const GIORNI = 30;
const TETTO_BYTE = 64 * 1024 * 1024;

/** Le opzioni. PURA. */
export function leggiArgomenti(argv) {
  const out = { giorni: GIORNI, json: false };
  const a = Array.isArray(argv) ? argv.map(String) : [];
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] === '--json') out.json = true;
    else if (a[i] === '--giorni') {
      const n = Number(a[i + 1]);
      if (!(Number.isInteger(n) && n > 0)) return { errore: '--giorni vuole un numero intero sopra zero' };
      out.giorni = n;
      i += 1;
    } else return { errore: `Opzione non capita: ${a[i]}. Opzioni: --giorni N, --json` };
  }
  return out;
}

const sh = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: TETTO_BYTE });
const forse = (f) => { try { return f(); } catch { return ''; } };

export function repoDiQui() {
  return process.env.GITHUB_REPOSITORY || repoDaRemoto(forse(() => sh('git', ['remote', 'get-url', 'origin'])));
}

/** Le corse del banco su main negli ultimi `giorni`, in ordine di main, ognuna col suo esito letto dal registro. */
export function corseDelBanco(repo, giorni) {
  const dal = new Date(Date.now() - giorni * 864e5).toISOString().slice(0, 10);
  const elenco = JSON.parse(sh('gh', ['api', '--paginate', `repos/${repo}/actions/workflows/banco.yml/runs?branch=main&status=completed&per_page=100&created=>=${dal}`,
    '--jq', '[.workflow_runs[] | {id, head_sha, html_url, created_at, event}]']).replace(/\]\s*\[/g, ',') || '[]');
  const corse = [];
  for (const r of elenco) {
    const lavori = forse(() => JSON.parse(sh('gh', ['api', `repos/${repo}/actions/runs/${r.id}/jobs?per_page=100`, '--jq', '[.jobs[] | {id, name}]'])));
    // Una corsa è divisa su più macchine («banco (1/8)»…), quelle vecchie su una («banco»): i registri si leggono di fila.
    const parti = Array.isArray(lavori) ? lavori.filter((j) => /^banco( \(|$)/.test(j.name)) : [];
    const esito = leggiRegistro(parti.map((j) => forse(() => sh('gh', ['api', `repos/${repo}/actions/jobs/${j.id}/logs`]))).join('\n'));
    corse.push({ sha: esito?.commit || r.head_sha, commit: esito?.commit || r.head_sha, url: r.html_url, quando: r.created_at, esito });
  }
  forse(() => sh('git', ['fetch', '--quiet', 'origin', 'main']));
  const primoGenitore = forse(() => sh('git', ['rev-list', '--first-parent', '--max-count=3000', 'origin/main'])).split('\n').filter(Boolean);
  return ordinaCorse(corse, primoGenitore).map((c) => ({
    ...c, fusione: forse(() => sh('git', ['log', '-1', '--format=%s', c.commit])),
  }));
}

async function main() {
  const opt = leggiArgomenti(process.argv.slice(2));
  if (opt.errore) { console.error(opt.errore); process.exit(2); }
  const repo = repoDiQui();
  if (!repo) { console.error('Non so quale repo leggere: manca GITHUB_REPOSITORY e il remoto origin non è su GitHub.'); process.exit(2); }
  let corse;
  try { corse = corseDelBanco(repo, opt.giorni); } catch (e) {
    console.error(`Le corse del banco non si leggono: ${String(e.stderr || e.message || e).trim().split('\n')[0]}`);
    process.exit(3);
  }
  const s = storico(corse);
  if (opt.json) { console.log(JSON.stringify({ ...s, corse: corse.map(({ esito, ...c }) => ({ ...c, esito })) }, null, 2)); return; }
  console.log(testoStorico(s));
}

const eseguitoDirettamente = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (eseguitoDirettamente) await main();
