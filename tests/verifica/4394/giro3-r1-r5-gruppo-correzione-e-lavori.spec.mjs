// #4394, giro 3: un registro finto davanti al controllo delle librerie vero (npm compreso). Non apre Filo.

import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepara, semverDiNpm } from '../../../scripts/lib/librerie.mjs';
import { giudizioCorsa } from '../../../scripts/lib/librerieAllarmi.mjs';

const semver = semverDiNpm();
const giorniFa = (n) => new Date(Date.now() - n * 86400000).toISOString();
const impronta = (s) => `sha512-${createHash('sha512').update(s).digest('base64')}`;
const dist = (n, v) => ({ tarball: `https://registry.npmjs.org/${n}/-/${n}-${v}.tgz`, integrity: impronta(n + v) });

let server;
const veri = { fetch: globalThis.fetch, HOME: process.env.HOME };

/** librerie: { nome: { versione: { giorni, dependencies?, script? } } }; avvisi: [{ id, nome, tocca, corretta }]. */
async function mondo(librerie, avvisi, dependencies, installate) {
  // Il registro vero, nella scheda intera, degli script di installazione scrive solo `scripts`.
  const scheda = (n) => {
    const vv = librerie[n];
    if (!vv) return null;
    const tutte = Object.keys(vv);
    return {
      name: n, 'dist-tags': { latest: tutte.at(-1) },
      time: { created: giorniFa(900), ...Object.fromEntries(tutte.map((v) => [v, giorniFa(vv[v].giorni)])) },
      versions: Object.fromEntries(tutte.map((v) => [v, {
        name: n, version: v, license: 'MIT', dependencies: vv[v].dependencies, dist: dist(n, v),
        ...(vv[v].script ? { scripts: { postinstall: 'x' } } : {}),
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

const A = 'GHSA-69rp-mmxg-f33g';
const B = 'GHSA-h4px-73qx-fmc4';

/** radice → padre, figlio, altro. `padre` 1.1.0 vuole `figlio` a `chiede`. */
const famiglia = (figli, chiede, avvisi = []) => mondo({
  radice: { '1.0.0': { giorni: 300, dependencies: { padre: '^1.0.0', figlio: '*', altro: '^1.0.0' } } },
  padre: { '1.0.0': { giorni: 300 }, '1.1.0': { giorni: 30, dependencies: { figlio: chiede } } },
  figlio: figli,
  altro: { '1.0.0': { giorni: 300 }, '1.1.0': { giorni: 30 } },
}, avvisi, { radice: '^1.0.0' }, { radice: '1.0.0', padre: '1.0.0', figlio: Object.keys(figli)[figli.installata ?? 0], altro: '1.0.0' });

test('r1: chi porta una libreria che si ferma per lo script resta indietro con lei, le altre si aggiornano', async () => {
  const c = await famiglia({ '1.0.0': { giorni: 300 }, '2.0.0': { giorni: 30, script: true } }, '^2.0.0');
  const r = await prepara({ nome: 'indirette', tipo: 'indirette' }, c);
  expect(`${r.esito} ${r.versione} ${r.dettaglio}`).toMatch(/^pronta .*altro 1\.1\.0/);
});

test('r1: lo stesso se ciò che porta ha un difetto noto', async () => {
  const c = await famiglia({ '1.0.0': { giorni: 300 }, '2.0.0': { giorni: 30 } }, '^2.0.0', [{ id: A, nome: 'figlio', tocca: '>=2.0.0', corretta: null }]);
  const r = await prepara({ nome: 'indirette', tipo: 'indirette' }, c);
  expect(`${r.esito} ${r.versione} ${r.dettaglio}`).toMatch(/^pronta .*altro 1\.1\.0/);
});

test('r1: lo stesso se porta una copia più vecchia di una libreria che c\'è già', async () => {
  const c = await mondo({
    radice: { '1.0.0': { giorni: 300, dependencies: { padre: '^1.0.0', figlio: '^2.0.0', altro: '^1.0.0' } } },
    padre: { '1.0.0': { giorni: 300 }, '1.1.0': { giorni: 30, dependencies: { figlio: '^1.0.0' } } },
    figlio: { '1.0.0': { giorni: 400 }, '2.0.0': { giorni: 300 } },
    altro: { '1.0.0': { giorni: 300 }, '1.1.0': { giorni: 30 } },
  }, [], { radice: '^1.0.0' }, { radice: '1.0.0', padre: '1.0.0', figlio: '2.0.0', altro: '1.0.0' });
  const r = await prepara({ nome: 'indirette', tipo: 'indirette' }, c);
  expect(`${r.esito} ${r.versione} ${r.dettaglio}`).toMatch(/^pronta .*altro 1\.1\.0/);
});

test('r1: lo stesso se chi porta una libreria nuova è chiesto da un\'altra che si aggiorna', async () => {
  const c = await mondo({
    radice: { '1.0.0': { giorni: 300, dependencies: { nonno: '^1.0.0', padre: '*', altro: '^1.0.0' } } },
    nonno: { '1.0.0': { giorni: 300 }, '1.1.0': { giorni: 30, dependencies: { padre: '^1.1.0' } } },
    padre: { '1.0.0': { giorni: 300 }, '1.1.0': { giorni: 30, dependencies: { nuova: '^1.0.0' } } },
    nuova: { '1.0.0': { giorni: 300 } },
    altro: { '1.0.0': { giorni: 300 }, '1.1.0': { giorni: 30 } },
  }, [], { radice: '^1.0.0' }, { radice: '1.0.0', nonno: '1.0.0', padre: '1.0.0', altro: '1.0.0' });
  const r = await prepara({ nome: 'indirette', tipo: 'indirette' }, c);
  expect(`${r.esito} ${r.versione} ${r.dettaglio}`).toMatch(/^pronta .*altro 1\.1\.0/);
});

test('r2: due difetti, uno solo con la correzione: quella entra', async () => {
  const c = await mondo({ uno: { '1.0.0': { giorni: 90 }, '1.0.1': { giorni: 1 } } },
    [{ id: A, nome: 'uno', tocca: '=1.0.0', corretta: '1.0.1' }, { id: B, nome: 'uno', tocca: '*', corretta: null }], { uno: '^1.0.0' }, { uno: '1.0.0' });
  const r = await prepara({ nome: 'uno', tipo: 'avviso' }, c);
  expect(`${r.esito} ${r.versione}`).toBe('pronta 1.0.1');
});

test('r3: un\'indiretta che porta tre librerie nuove le nomina tutte', async () => {
  const c = await mondo({
    radice: { '1.0.0': { giorni: 300, dependencies: { padre: '^1.0.0' } } },
    padre: { '1.0.0': { giorni: 300 }, '1.1.0': { giorni: 30, dependencies: { nuova1: '^1.0.0', nuova2: '^1.0.0', nuova3: '^1.0.0' } } },
    nuova1: { '1.0.0': { giorni: 300 } }, nuova2: { '1.0.0': { giorni: 300 } }, nuova3: { '1.0.0': { giorni: 300 } },
  }, [], { radice: '^1.0.0' }, { radice: '1.0.0', padre: '1.0.0' });
  const r = await prepara({ nome: 'indirette', tipo: 'indirette' }, c);
  const detto = r.fuori.filter((x) => x.nome === 'padre').map((x) => x.dettaglio).join(', ');
  for (const n of ['nuova1', 'nuova2', 'nuova3']) expect(detto).toContain(n);
});

test('r4: una correzione che comincia ad avere uno script di installazione si ferma', async () => {
  const c = await mondo({ uno: { '1.0.0': { giorni: 90 }, '1.0.1': { giorni: 1, script: true } } },
    [{ id: A, nome: 'uno', tocca: '=1.0.0', corretta: '1.0.1' }], { uno: '^1.0.0' }, { uno: '1.0.0' });
  const r = await prepara({ nome: 'uno', tipo: 'avviso' }, c);
  expect(`${r.esito}: ${r.dettaglio}`).toMatch(/non_riuscita: .*script di installazione/);
});

test('r5: gli unit su Windows oltre il tetto di tempo contano come un rosso', () => {
  // GitHub chiude «cancelled» il lavoro che supera il suo tetto. Basta una delle due: il tetto sul passo, che dà un rosso
  // vero come negli altri due gruppi, o il giudizio che conta anche questo.
  const corsa = readFileSync(new URL('../../../.github/workflows/importanti.yml', import.meta.url), 'utf8');
  const passo = /id: unit\n[\s\S]*?\n\n/.exec(corsa)[0];
  const giudizio = giudizioCorsa('cancelled', [{ name: 'importanti', conclusion: 'success' }, { name: 'aggiornamenti', conclusion: 'success' }, { name: 'unit-windows', conclusion: 'cancelled' }], ['success']);
  expect(/timeout-minutes/.test(passo) || giudizio.esito === 'rossa').toBe(true);
});
