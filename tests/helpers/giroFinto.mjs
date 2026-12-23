// Un ramo finto con le prove di un giro di verifica e un Playwright finto, per le prove degli strumenti del giro
// (prove-tolte, contestazioni). Una prova è un elenco di righe `// caso: ["<raggruppamento>", "<titolo>", "<file>"]`,
// più quelle di un elenco di supporto (`// elenco: voci.json`): il caso è rosso se il suo file contiene «rotto».

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { cartellaTemporanea } from './percorsi.mjs';

export const preparaFinto = (cmd, args) => ({ ok: true, cmd, args, env: undefined, nota: '' });

/** Il sorgente di una prova finta coi suoi casi `[gruppo, titolo, file]`, ed eventualmente un elenco di supporto. */
export const provaFinta = (casi, elenco = '') => [
  ...(elenco ? [`// elenco: ${elenco}`] : []),
  ...casi.map((c) => `// caso: ${JSON.stringify(c)}`),
  '',
].join('\n');

/** Il Playwright finto: scrive il rapporto JSON per caso, coi raggruppamenti, ed esce 1 se un caso è rosso. */
export function lanciaFinta(visti = []) {
  return (cmd, args, opz) => {
    const f = args.find((a) => /\.spec\.mjs$/.test(a));
    visti.push(f);
    const testo = readFileSync(resolve(opz.cwd, f), 'utf8');
    let casi = [...testo.matchAll(/^\/\/ caso: (.+)$/gm)].map((m) => JSON.parse(m[1]));
    const elenco = /^\/\/ elenco: (\S+)$/m.exec(testo);
    if (elenco) casi = casi.concat(JSON.parse(readFileSync(resolve(opz.cwd, dirname(f), elenco[1]), 'utf8')));
    const rotto = (s) => existsSync(resolve(opz.cwd, s)) && readFileSync(resolve(opz.cwd, s), 'utf8').includes('rotto');
    const gruppi = new Map();
    for (const [g, t, s] of casi) gruppi.set(g, [...(gruppi.get(g) || []), { title: t, ok: !rotto(s) }]);
    const suite = {
      title: f, specs: gruppi.get('') || [],
      suites: [...gruppi].filter(([g]) => g).map(([g, specs]) => ({ title: g, specs, suites: [] })),
    };
    if (opz.env?.PLAYWRIGHT_JSON_OUTPUT_FILE) writeFileSync(opz.env.PLAYWRIGHT_JSON_OUTPUT_FILE, JSON.stringify({ suites: [suite], errors: [] }));
    return { status: casi.some(([, , s]) => rotto(s)) ? 1 : 0 };
  };
}

/** Un ramo con un commit d'avvio e quello della critica (`files`); `visti` le prove che il Playwright finto ha corso. */
export function giroFinto(files, { avvio = {} } = {}) {
  const dir = cartellaTemporanea('giro-finto-');
  const g = (...a) => execFileSync('git', ['-c', 'core.autocrlf=false', ...a], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const scrivi = (f, t) => { mkdirSync(dirname(resolve(dir, f)), { recursive: true }); writeFileSync(resolve(dir, f), t); };
  g('init', '-q', '-b', 'worker/giro-finto');
  g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false');
  scrivi('.gitignore', '.claude/\n');
  for (const [f, t] of Object.entries(avvio)) scrivi(f, t);
  g('add', '-A'); g('commit', '-qm', 'avvio');
  const shaAvvio = g('rev-parse', 'HEAD');
  for (const [f, t] of Object.entries(files)) scrivi(f, t);
  g('add', '-A'); g('commit', '-q', '--allow-empty', '-m', 'critica');
  const critica = g('rev-parse', 'HEAD');
  const visti = [];
  const commit = (m) => { g('add', '-A'); g('commit', '-q', '--allow-empty', '-m', m); return g('rev-parse', 'HEAD'); };
  return { dir, g, scrivi, avvio: shaAvvio, critica, visti, lancia: lanciaFinta(visti), commit };
}
