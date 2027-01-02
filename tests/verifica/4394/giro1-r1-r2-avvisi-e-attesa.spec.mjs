// #4394, giro 1: un registro finto davanti al controllo delle librerie vero (npm compreso). Non apre Filo.

import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepara, semverDiNpm } from '../../../scripts/lib/librerie.mjs';

const giorniFa = (n) => new Date(Date.now() - n * 86400000).toISOString();
const impronta = (s) => `sha512-${createHash('sha512').update(s).digest('base64')}`;

/** librerie: { nome: { versione: { giorni, dependencies? } } } → { scheda(nome), voce(nome, versione) } */
function registro(librerie) {
  const dist = (n, v) => ({ tarball: `https://registry.npmjs.org/${n}/-/${n}-${v}.tgz`, integrity: impronta(n + v) });
  const scheda = (n) => {
    const vv = librerie[n];
    if (!vv) return null;
    const tutte = Object.keys(vv);
    return {
      name: n, 'dist-tags': { latest: tutte.at(-1) },
      time: { created: giorniFa(900), ...Object.fromEntries(tutte.map((v) => [v, giorniFa(vv[v].giorni)])) },
      versions: Object.fromEntries(tutte.map((v) => [v, { name: n, version: v, license: 'MIT', dependencies: vv[v].dependencies, dist: dist(n, v) }])),
    };
  };
  const voce = (n, v) => ({ version: v, resolved: dist(n, v).tarball, integrity: dist(n, v).integrity, license: 'MIT', dependencies: librerie[n][v].dependencies });
  return { scheda, voce };
}

function progetto(dependencies, voci) {
  const pkg = { name: 'finto', version: '0.0.1', dependencies, overrides: {} };
  return { pkg, lock: { name: 'finto', version: '0.0.1', lockfileVersion: 3, requires: true, packages: { '': { name: 'finto', version: '0.0.1', dependencies }, ...voci } } };
}

let server;
const veri = { fetch: globalThis.fetch, HOME: process.env.HOME };
async function mondo(reg, avvisi) {
  server = createServer((q, r) => {
    const s = reg.scheda(decodeURIComponent(q.url.slice(1)));
    r.writeHead(s ? 200 : 404, { 'content-type': 'application/json' });
    r.end(JSON.stringify(s || {}));
  });
  await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
  const casa = mkdtempSync(join(tmpdir(), 'filo-casa-'));
  writeFileSync(join(casa, '.npmrc'), `registry=http://127.0.0.1:${server.address().port}/\ncache=${join(casa, 'cache')}\nnoproxy=127.0.0.1\n`);
  process.env.HOME = casa;
  const json = (x) => new Response(JSON.stringify(x), { status: 200 });
  const semver = semverDiNpm();
  globalThis.fetch = async (url, o = {}) => {
    if (String(url).endsWith('/advisories/bulk')) {
      const chieste = JSON.parse(o.body);
      return json(Object.fromEntries(Object.entries(chieste).map(([n, vv]) => [n, avvisi.filter((a) => a.nome === n && vv.some((v) => semver.satisfies(v, a.vulnerable_versions)))]).filter(([, l]) => l.length)));
    }
    if (String(url).startsWith('https://registry.npmjs.org/')) return json(reg.scheda(decodeURIComponent(String(url).slice(27))));
    // L'avviso intero, se chi corregge lo chiede a GitHub: nessuna versione corretta.
    if (String(url).includes('/advisories/')) return json({ vulnerabilities: [{ package: { ecosystem: 'npm', name: avvisi[0].nome }, vulnerable_version_range: avvisi[0].vulnerable_versions, first_patched_version: null }] });
    throw new Error(`indirizzo inatteso: ${url}`);
  };
}
test.afterEach(() => { globalThis.fetch = veri.fetch; process.env.HOME = veri.HOME; server?.close(); });

const contesto = () => ({ ferme: { ferme: {}, avvisiAccettati: {} }, adesso: Date.now(), semver: semverDiNpm() });

test('r1: una versione uscita oggi, che l\'avviso non indica come correzione, aspetta i sette giorni', async () => {
  // Com'è davvero l'avviso di `ip` (GHSA-2p57-rm9w-gvfp): «<=2.0.1», senza una versione corretta.
  const reg = registro({ vecchia: { '2.0.1': { giorni: 900 }, '2.0.2': { giorni: 0 } } });
  await mondo(reg, [{ id: 1, nome: 'vecchia', url: 'https://github.com/advisories/GHSA-2p57-rm9w-gvfp', vulnerable_versions: '<=2.0.1' }]);
  const p = progetto({ vecchia: '^2.0.1' }, { 'node_modules/vecchia': reg.voce('vecchia', '2.0.1') });
  const r = await prepara({ nome: 'vecchia', tipo: 'avviso' }, { ...p, ...contesto() });
  expect(r.esito, `presa ${r.versione}, pubblicata oggi`).not.toBe('pronta');
});

test('r2: una correzione presa prima dei sette giorni non ferma le altre indirette', async () => {
  const reg = registro({
    padre: { '1.0.0': { giorni: 20, dependencies: { figlio: '^1.1.10' } } },
    figlio: { '1.0.0': { giorni: 300 }, '1.1.10': { giorni: 5 }, '1.1.11': { giorni: 2 } },
    radice: { '1.0.0': { giorni: 300, dependencies: { padre: '^1.0.0', altro: '^1.0.0' } } },
    altro: { '1.0.0': { giorni: 300 }, '1.1.0': { giorni: 30 } },
  });
  await mondo(reg, [{ id: 1, nome: 'figlio', url: 'https://github.com/advisories/GHSA-69rp-mmxg-f33g', vulnerable_versions: '>=1.0.1 <=1.1.10' }]);
  const p = progetto({ radice: '^1.0.0' }, {
    'node_modules/altro': reg.voce('altro', '1.0.0'), 'node_modules/figlio': reg.voce('figlio', '1.1.11'),
    'node_modules/padre': reg.voce('padre', '1.0.0'), 'node_modules/radice': reg.voce('radice', '1.0.0'),
  });
  const r = await prepara({ nome: 'indirette', tipo: 'indirette' }, { ...p, ...contesto() });
  expect(`${r.esito} ${r.versione} ${r.dettaglio}`.trim()).toBe('pronta altro 1.1.0');
});
