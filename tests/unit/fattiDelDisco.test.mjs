// I fatti del riquadro letti dal disco (#1908): date, dimensioni, contenuto e copie veri, e i bersagli di un comando che
// cancella trovati come li legge la shell.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'cmdClassify.js'));
const F = require(join(ROOT, 'src', 'main', 'services', 'fattiDelDisco.js'));
const C = globalThis.SN_CMD_CLASSIFY;

function casa(t) {
  const dir = cartellaTemporanea('fatti-disco-');
  t.after(() => togliCartella(dir));
  return dir;
}
const LINUX = { maiuscole: false, home: '/home/u', cwd: '/home/u' };
const nomi = (cmd, ctx = LINUX) => C.bersagliCancellati(cmd, ctx).bersagli.map((b) => b.percorso || b.nome);

test('una cartella dice quanti file ha dentro, a ogni profondità, e quanto pesano', async (t) => {
  const d = casa(t);
  mkdirSync(join(d, 'c', 'sotto'), { recursive: true });
  writeFileSync(join(d, 'c', 'a.txt'), 'x'.repeat(100));
  writeFileSync(join(d, 'c', 'sotto', 'b.txt'), 'x'.repeat(50));
  const [v] = await F.completa([F.vocedi(join(d, 'c'), await F.stato(join(d, 'c')))]);
  assert.equal(v.tipo, 'cartella');
  assert.deepEqual([v.dentro, v.byte, v.oltre], [2, 150, false]);
});

test('un file dice dove, quanto pesa e dove ne resta una copia uguale; una dello stesso peso ma diversa no', async (t) => {
  const d = casa(t);
  writeFileSync(join(d, 'a.txt'), 'uguale');
  writeFileSync(join(d, 'copia.txt'), 'uguale');
  writeFileSync(join(d, 'altro.txt'), 'divers');
  const [v] = await F.completa([F.vocedi(join(d, 'a.txt'), await F.stato(join(d, 'a.txt')))]);
  assert.equal(v.cartella, d);
  assert.equal(v.byte, 6);
  assert.ok(v.modificato > 0);
  assert.deepEqual(v.copie, [join(d, 'copia.txt')]);
});

test('le copie si cercano anche nelle cartelle dell\'utente, che di serie sono Scrivania, Documenti e Download', async (t) => {
  const d = casa(t);
  const cartelle = ['Scrivania', 'Documenti', 'Download'].map((n) => join(d, n));
  for (const c of [join(d, 'lavoro'), ...cartelle]) mkdirSync(c);
  writeFileSync(join(d, 'lavoro', 'a.txt'), 'uguale');
  for (const c of cartelle) writeFileSync(join(c, 'altro nome.txt'), 'uguale');
  const f = join(d, 'lavoro', 'a.txt');
  const [v] = await F.completa([F.vocedi(f, await F.stato(f))], { dellUtente: cartelle });
  assert.deepEqual(v.copie, cartelle.map((c) => join(c, 'altro nome.txt')));
  const fonte = readFileSync(join(ROOT, 'src', 'main', 'services', 'fattiDelDisco.js'), 'utf8');
  for (const c of ['desktop', 'documents', 'downloads']) assert.match(fonte, new RegExp(`'${c}'`), c);
});

test('un comando che cancella porta i fatti dei suoi file; quello che non c\'è resta col solo nome', async (t) => {
  const d = casa(t);
  writeFileSync(join(d, 'a b.txt'), 'ciao');
  const action = { comando: 'rm "a b.txt" sparito.txt', _perimetro: { maiuscole: false, home: d, cwd: d } };
  await F.fattiDelComando(action);
  assert.equal(action._cancella.completo, true);
  const [uno, due] = action._cancella.voci;
  assert.deepEqual([uno.nome, uno.cartella, uno.byte], ['a b.txt', d, 4]);
  assert.deepEqual(due, { nome: 'sparito.txt' });
});

test('un comando che scrive un accesso dice se il file c\'è e quante righe ha; i fatti vecchi non restano', async (t) => {
  const d = casa(t);
  mkdirSync(join(d, '.ssh'));
  writeFileSync(join(d, '.ssh', 'authorized_keys'), 'una\n\ndue\n');
  const _perimetro = { maiuscole: false, home: d, cwd: d };
  const action = { comando: 'echo x >> ~/.ssh/authorized_keys', _perimetro, _cancella: { finti: true } };
  await F.fattiDelComando(action);
  assert.equal(action._cancella, undefined);
  const [f] = action._ingressi;
  assert.deepEqual([f.modo, f.esiste, f.righe], ['aggiunge', true, 2]);
  const nuovo = { comando: 'echo x > ~/.bashrc', _perimetro };
  await F.fattiDelComando(nuovo);
  assert.deepEqual([nuovo._ingressi[0].modo, nuovo._ingressi[0].esiste], ['sostituisce', false]);
});

test('i bersagli di un comando: virgolette, opzioni, sudo, la cartella spostata, più comandi', () => {
  assert.deepEqual(nomi('rm -rf "./vecchia cartella/" b.txt'), ['/home/u/vecchia cartella', '/home/u/b.txt']);
  assert.deepEqual(nomi('sudo -u root rm -- -strano.txt'), ['/home/u/-strano.txt']);
  assert.deepEqual(nomi('cd /tmp/x && rm a.txt'), ['/tmp/x/a.txt']);
  assert.deepEqual(nomi('rm a.txt; rm b.txt a.txt'), ['/home/u/a.txt', '/home/u/b.txt']);
  assert.deepEqual(nomi('rm a.txt 2>/dev/null'), ['/home/u/a.txt']);
  assert.deepEqual(nomi('rm *.log'), ['*.log'], 'un jolly si nomina, ma non ha un percorso solo');
});

test('quello che il comando non nomina si dichiara', () => {
  for (const c of ['rm -rf "$CARTELLA"', 'rm a.txt $ALTRO', 'find . -delete', 'rm a.txt; find . -delete']) {
    assert.equal(C.bersagliCancellati(c, LINUX).completo, false, c);
  }
  // Un jolly dice la sua cartella, e i file che prende adesso li legge il main dal disco.
  assert.deepEqual([C.bersagliCancellati('rm *', LINUX).completo, C.bersagliCancellati('rm *', LINUX).bersagli[0].jolly.cartella], [true, '/home/u']);
  assert.equal(C.bersagliCancellati('rm a.txt', LINUX).completo, true);
});

test('i bersagli su Windows, in cmd e in PowerShell', () => {
  const cmd = { win: true, maiuscole: true, home: 'C:\\Users\\u', cwd: 'C:\\Users\\u', shell: 'cmd' };
  assert.deepEqual(C.bersagliCancellati('del /q /f "C:\\Users\\u\\a b.txt"', cmd).bersagli.map((b) => b.nome), ['a b.txt']);
  const ps = { ...cmd, shell: 'powershell' };
  assert.deepEqual(C.bersagliCancellati('Remove-Item -Force -Path a.txt,b.txt', ps).bersagli.map((b) => b.nome), ['a.txt', 'b.txt']);
});
