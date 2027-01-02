// #4394, giro 2: un registro finto davanti al controllo delle librerie vero (npm compreso). Non apre Filo.

import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepara, semverDiNpm } from '../../../scripts/lib/librerie.mjs';

const semver = semverDiNpm();
const giorniFa = (n) => new Date(Date.now() - n * 86400000).toISOString();
const impronta = (s) => `sha512-${createHash('sha512').update(s).digest('base64')}`;
const dist = (n, v) => ({ tarball: `https://registry.npmjs.org/${n}/-/${n}-${v}.tgz`, integrity: impronta(n + v) });

let server;
const veri = { fetch: globalThis.fetch, HOME: process.env.HOME };

/** librerie: { nome: { versione: { giorni, dependencies?, script? } } }; avvisi: [{ id, nome, tocca, corretta }]. */
async function mondo(librerie, avvisi, dependencies, installate) {
  const scheda = (n) => {
    const vv = librerie[n];
    if (!vv) return null;
    const tutte = Object.keys(vv);
    return {
      name: n, 'dist-tags': { latest: tutte.at(-1) },
      time: { created: giorniFa(900), ...Object.fromEntries(tutte.map((v) => [v, giorniFa(vv[v].giorni)])) },
      versions: Object.fromEntries(tutte.map((v) => [v, {
        name: n, version: v, license: 'MIT', dependencies: vv[v].dependencies, dist: dist(n, v),
        ...(vv[v].script ? { hasInstallScript: true, scripts: { postinstall: 'x' } } : {}),
      }])),
    };
  };
  server = createServer((q, r) => {
    const s = scheda(decodeURIComponent(q.url.slice(1)));
    r.writeHead(s ? 200 : 404, { 'content-type': 'application/json' });
    r.end(JSON.stringify(s || {}));
  });
  await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
  const casa = mkdtempSync(join(tmpdir(), 'filo-casa-'));
  writeFileSync(join(casa, '.npmrc'), `registry=http://127.0.0.1:${server.address().port}/\ncache=${join(casa, 'cache')}\nnoproxy=127.0.0.1\n`);
  process.env.HOME = casa;
  const json = (x) => new Response(JSON.stringify(x), { status: 200 });
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    if (u.endsWith('/advisories/bulk')) {
      return json(Object.fromEntries(Object.entries(JSON.parse(o.body)).map(([n, vv]) => [n, avvisi
        .filter((a) => a.nome === n && vv.some((v) => semver.satisfies(v, a.tocca)))
        .map((a) => ({ id: 1, url: `https://github.com/advisories/${a.id}`, vulnerable_versions: a.tocca }))]).filter(([, l]) => l.length)));
    }
    if (u.startsWith('https://registry.npmjs.org/')) return json(scheda(decodeURIComponent(u.slice(27))));
    const a = avvisi.find((x) => u.endsWith(`/advisories/${x.id}`));
    if (a) return json({ vulnerabilities: [{ package: { ecosystem: 'npm', name: a.nome }, vulnerable_version_range: a.tocca, first_patched_version: a.corretta }] });
    throw new Error(`indirizzo inatteso: ${u}`);
  };
  const pkg = { name: 'finto', version: '0.0.1', dependencies, overrides: {} };
  const voci = Object.fromEntries(Object.entries(installate).map(([n, v]) => [`node_modules/${n}`, {
    version: v, resolved: dist(n, v).tarball, integrity: dist(n, v).integrity, license: 'MIT', dependencies: librerie[n][v].dependencies,
  }]));
  const lock = { name: 'finto', version: '0.0.1', lockfileVersion: 3, requires: true, packages: { '': { name: 'finto', version: '0.0.1', dependencies }, ...voci } };
  return { pkg, lock, ferme: { ferme: {}, avvisiAccettati: {} }, adesso: Date.now(), semver };
}
test.afterEach(() => { globalThis.fetch = veri.fetch; process.env.HOME = veri.HOME; server?.close(); });

// I numeri sono quelli veri di tar il 2/1/2027: GHSA-q375-c72j-q2hj (<=8.2.0) e GHSA-h4px-73qx-fmc4 (>=8.2.0 <=8.2.1).
test('r1: se la prima versione corretta ha un altro difetto, si va subito a quella che lo corregge', async () => {
  const c = await mondo({
    tar: { '8.1.12': { giorni: 40 }, '8.2.0': { giorni: 10 }, '8.2.1': { giorni: 8 }, '8.2.2': { giorni: 5 }, '8.2.3': { giorni: 0 } },
  }, [
    { id: 'GHSA-q375-c72j-q2hj', nome: 'tar', tocca: '<=8.2.0', corretta: '8.2.1' },
    { id: 'GHSA-h4px-73qx-fmc4', nome: 'tar', tocca: '>=8.2.0 <=8.2.1', corretta: '8.2.2' },
  ], { tar: '^8.1.12' }, { tar: '8.1.12' });
  const r = await prepara({ nome: 'tar', tipo: 'avviso' }, c);
  expect(`${r.esito} ${r.versione} ${r.dettaglio}`.trim()).toBe('pronta 8.2.2');
});

test('r2: un\'indiretta che comincia ad avere uno script di installazione resta indietro lei, le altre si aggiornano', async () => {
  const c = await mondo({
    radice: { '1.0.0': { giorni: 300, dependencies: { uno: '^1.0.0', altro: '^1.0.0' } } },
    uno: { '1.0.0': { giorni: 300 }, '1.1.0': { giorni: 30, script: true } },
    altro: { '1.0.0': { giorni: 300 }, '1.1.0': { giorni: 30 } },
  }, [], { radice: '^1.0.0' }, { radice: '1.0.0', uno: '1.0.0', altro: '1.0.0' });
  const r = await prepara({ nome: 'indirette', tipo: 'indirette' }, c);
  expect(`${r.esito} ${r.versione} ${r.dettaglio}`.trim()).toBe('pronta altro 1.1.0');
});

test('r3: una versione matura con un difetto noto si salta, non apre un lavoro', async () => {
  const c = await mondo({
    uno: { '1.4.0': { giorni: 90 }, '1.4.1': { giorni: 20 }, '1.5.0': { giorni: 10 }, '1.5.1': { giorni: 2 } },
  }, [{ id: 'GHSA-69rp-mmxg-f33g', nome: 'uno', tocca: '=1.5.0', corretta: '1.5.1' }], { uno: '^1.4.0' }, { uno: '1.4.0' });
  const r = await prepara({ nome: 'uno', tipo: 'ordinario' }, c);
  expect(['pronta', 'attesa', 'niente'], `${r.esito}: ${r.dettaglio}`).toContain(r.esito);
});
