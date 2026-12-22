// Gli script di una pagina uniti in un file: stesso codice, stesso ordine, e uno che cade non ferma quelli dopo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, readdirSync, writeFileSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const I = require('../../src/main/scriptInsieme.js');
const D = require('../../src/main/fileDiretti.js');

const SCRIPT = /<script src="([^"]+)"><\/script>/g;

function banco(file) {
  const dir = cartellaTemporanea('filo-insieme-');
  mkdirSync(join(dir, 'fuori'));
  for (const [n, c] of Object.entries(file)) writeFileSync(join(dir, n), c);
  const fileDi = (u) => (u.hostname === 'prova' ? join(dir, u.pathname.slice(1)) : null);
  const nuovo = () => I.crea({ cartella: join(dir, 'fuori'), fissa: false, fileDi });
  const html = `<head>${Object.keys(file).map((n) => `<script src="filo://prova/${n}"></script>`).join('\n')}</head>`;
  return { dir, html, nuovo, unita: (u = nuovo()) => u(html, 'filo://prova/p.html', join(dir, 'p.html'), 'filo') };
}
const nomi = (html) => [...html.matchAll(SCRIPT)].map((m) => m[1]);

test('gli script chiusi vicini diventano uno, quelli con dichiarazioni in cima restano soli e al loro posto', () => {
  const b = banco({
    'a.js': '(function (g) { g.via = ["a"]; })(globalThis);\n',
    'b.js': '// intestazione\n(function (g) { g.via.push("b"); })(globalThis);',
    'c.js': 'const C = 1; via.push("c");',
    'd.js': '(() => { via.push("d" + C); })();',
    'e.js': "'use strict';\n(() => { via.push('e'); })();",
  });
  const n = nomi(b.unita());
  assert.equal(n.length, 4);
  assert.match(n[0], /^filo:\/\/insieme\/.+\.js$/);
  assert.deepEqual(n.slice(1), ['filo://prova/c.js', 'filo://prova/d.js', 'filo://prova/e.js']);
});

test('nel file unito uno script che cade avvisa e gli altri girano', () => {
  const b = banco({ 'a.js': '(() => { via.push("a"); })();', 'b.js': '(() => { throw new Error("giù"); })();', 'c.js': '(() => { via.push("c"); })()\n' });
  const [n] = nomi(b.unita());
  const caduti = [];
  const mondo = { via: [], reportError: (e) => caduti.push(e.message) };
  vm.runInNewContext(readFileSync(join(b.dir, 'fuori', n.split('/').pop()), 'utf8'), mondo);
  assert.deepEqual([...mondo.via], ['a', 'c']);
  assert.deepEqual(caduti, ['giù']);
});

test('un sorgente cambiato si vede alla ricarica, e il file di prima non resta', () => {
  const b = banco({ 'a.js': '(() => 1)();', 'b.js': '(() => 2)();' });
  const u = b.nuovo();
  const [prima] = nomi(b.unita(u));
  assert.equal(nomi(b.unita(u))[0], prima);
  writeFileSync(join(b.dir, 'b.js'), '(() => 3)();');
  utimesSync(join(b.dir, 'b.js'), 1, 1);
  const [dopo] = nomi(b.unita(u));
  assert.notEqual(dopo, prima);
  assert.deepEqual(readdirSync(join(b.dir, 'fuori')).filter((f) => f.endsWith('.js')), [dopo.split('/').pop()]);
  assert.equal(nomi(b.unita())[0], dopo, 'un Filo nuovo ritrova quello scritto');
});

test('una pagina con una regola sua non si tocca', () => {
  const b = banco({ 'a.js': '(() => 1)();', 'b.js': '(() => 2)();' });
  const html = `<meta http-equiv="Content-Security-Policy" content="script-src 'self'" />${b.html}`;
  assert.equal(b.nuovo()(html, 'filo://prova/p.html', join(b.dir, 'p.html'), 'filo'), html);
});

test('il pacchetto: due giri danno gli stessi file, e la home scende sotto i venti script', () => {
  const giri = [0, 1].map(() => {
    const cartella = join(cartellaTemporanea('filo-insieme-pacco-'), 'insieme');
    const indice = I.perIlPacchetto(D.pagine(), D.fileDi, { cartella });
    return { cartella, indice, tutto: readdirSync(cartella).sort().map((f) => [f, readFileSync(join(cartella, f), 'utf8')]) };
  });
  assert.deepEqual(giri[0].tutto, giri[1].tutto);
  const home = D.pagine().find((p) => p.pagina.endsWith('/dashboard.html'));
  const unisci = I.crea({ cartella: giri[0].cartella, fissa: true, fileDi: D.fileDi });
  const html = readFileSync(home.file, 'utf8');
  const n = nomi(unisci(html, home.pagina, home.file, 'filo'));
  assert.ok(n.length < 20, `${n.length} script`);
  assert.ok(nomi(html).length > 80);
});
