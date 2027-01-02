// #4486 — l'app File legge cartelle vere: dove entra, dove no e con che parole, diecimila file, la ricerca per nome con
// gli errori di battitura, e i byte di un file solo col gettone della sua cartella.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
const base = cartellaTemporanea('filo-file-el-');
const doc = join(base, 'Documenti'); const giu = join(base, 'Download'); const dati = join(base, 'filo-dati');
for (const d of [doc, giu, dati, join(base, 'Immagini'), join(base, 'Dischi', 'USB')]) mkdirSync(d, { recursive: true });
Object.assign(process.env, { NODE_ENV: 'test', FILO_POSTI_DIR: base, FILO_DOCUMENTI_DIR: doc, FILO_DOWNLOAD_DIR: giu, FILO_USER_DATA: dati });
for (const f of ['contenutoEsterno.js', 'nomiFile.js', 'fileApp.js', 'eseguibili.js', 'esitoAzione.js', 'cmdClassify.js']) require(join(SRC, 'shared', f));
const C = (n) => require(join(SRC, 'main', 'services', 'cartelle', `${n}.js`));
const Posti = C('posti'); const Elenco = C('elenco'); const Nomi = C('nomi'); const Anteprima = C('anteprima');
const F = globalThis.SN_FILE_APP;
after(() => togliCartella(base));
const scrivi = (p, t = 'x') => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, t); return p; };

test('i posti sono quelli veri: uno che non c\'è non compare, i dischi a parte', async () => {
  const r = await Posti.posti();
  assert.deepEqual(r.posti.map((x) => x.n), ['Documenti', 'Download', 'Immagini']);
  assert.deepEqual(r.dischi.map((x) => x.n), ['USB']);
  assert.equal(Posti.postoAVoce('i Download'), giu);
  assert.equal(Posti.postoAVoce('la cartella dei documenti'), doc);
  assert.equal(Posti.postoAVoce('le tasse'), '');
  const d = Posti.dischiDaMounts('/dev/sda2 / ext4 rw 0 0\n/dev/loop1 /snap/x squashfs ro 0 0\n/dev/sdb1 /media/anna/FOTO\\040ESTATE vfat rw 0 0\nproc /proc proc rw 0 0');
  assert.deepEqual(d.map((x) => [x.n, !!x.rimovibile]), [['Computer', false], ['FOTO ESTATE', true]]);
});

test('una cartella che non si apre dice perché, e dove tornare', async () => {
  scrivi(join(doc, 'Casa', 'mutuo.pdf')); scrivi(join(doc, '.nascosto')); scrivi(join(doc, 'Casa', 'IMU', 'a.txt'));
  const r = await Elenco.elenca(join(doc, 'Casa'));
  assert.deepEqual(r.voci.map((v) => [v.n, v.t, !!v.c]).sort(), [['IMU', 'cartella', true], ['mutuo.pdf', 'pdf', false]]);
  assert.deepEqual(r.pezzi.map((x) => x.n), ['Documenti', 'Casa']);
  assert.equal((await Elenco.elenca(doc)).voci.some((v) => v.n === '.nascosto'), false);
  assert.equal((await Elenco.elenca(doc, { nascosti: true })).voci.some((v) => v.n === '.nascosto'), true);
  const via = await Elenco.elenca(join(doc, 'Casa', 'non c\'è', 'sotto'));
  assert.equal(via.motivo, 'assente'); assert.equal(via.su, join(doc, 'Casa'));
  const disco = await Elenco.elenca(join(base, 'Dischi', 'SD', 'DCIM'));
  assert.equal(disco.motivo, 'disco');
  for (const [p, m] of [[dati, 'filo'], ...(process.platform === 'win32' ? [['\\\\server\\cosa', 'rete'], ['//server/cosa', 'rete']] : []), [process.platform === 'linux' ? '/proc' : dati, process.platform === 'linux' ? 'sistema' : 'filo']]) {
    const x = await Elenco.elenca(p); assert.equal(x.ok, false); assert.equal(x.motivo, m, p); assert.ok(x.frase);
  }
  symlinkSync(dati, join(doc, 'finta'), 'junction');
  assert.equal((await Elenco.elenca(join(doc, 'finta'))).motivo, 'filo');
  rmSync(join(doc, 'finta'), { recursive: true });
});

test('diecimila file: i nomi subito, date e pesi dopo; i numeri si ordinano come numeri', async () => {
  const d = join(giu, 'tanti'); mkdirSync(d);
  for (let i = 0; i < 10000; i++) writeFileSync(join(d, `file ${i}.txt`), '');
  const t = Date.now();
  const r = await Elenco.elenca(d);
  // Largo per una macchina carica: la promessa dei 300 ms la misura lo spec sull'app vera.
  assert.ok(Date.now() - t < 1500, `${Date.now() - t} ms`);
  assert.equal(r.voci.length, 10000);
  const tutto = r.resto ? await Elenco.elenca(d, { seguito: true }) : r;
  assert.ok(tutto.voci.every((v) => v.d > 0));
  assert.deepEqual(F.ordina(tutto.voci).slice(8, 12).map((v) => v.n), ['file 8.txt', 'file 9.txt', 'file 10.txt', 'file 11.txt']);
});

test('si trova per nome in tutto il computer, con gli errori e senza gli accenti; una domanda non trova niente', async () => {
  scrivi(join(doc, 'Lavoro', 'Contratto affitto Società.pdf')); scrivi(join(base, 'Dischi', 'USB', 'Foto del mare.jpg'));
  await Nomi.prepara();
  const nomi = async (q) => (await Nomi.cerca(q)).voci.map((v) => v.n);
  assert.deepEqual(await nomi('cotnratto societa'), ['Contratto affitto Società.pdf']);
  assert.deepEqual(await nomi('foto mare'), ['Foto del mare.jpg']);
  assert.equal((await Nomi.cerca('contratto affitto')).voci[0].dove, 'Documenti › Lavoro');
  for (const q of ['riassumilo', 'fammi un riassunto', 'è', '']) assert.deepEqual(await nomi(q), [], q);
  // Un file arrivato un attimo fa nella cartella aperta si trova subito.
  scrivi(join(doc, 'appena arrivato.txt'));
  assert.deepEqual((await Nomi.cerca('appena arrivato', { qui: doc })).voci.map((v) => v.n), ['appena arrivato.txt']);
});

test('i byte di un file escono solo col gettone della sua cartella, e mai come una pagina', async () => {
  const h = scrivi(join(doc, 'pagina.html'), '<script>1</script>'); const g = Anteprima.gettone(doc);
  const q = (rel) => Anteprima.risposta(new Request('filo://file-anteprima/x'), rel);
  const r = await q(`${g}/pagina.html`);
  assert.equal(r.status, 200); assert.ok(!/html/.test(r.headers.get('content-type'))); assert.match(r.headers.get('content-security-policy'), /sandbox/);
  for (const rel of [`${g}/../Download/x`, `${g}/Casa/mutuo.pdf`, `inventato/pagina.html`, `${g}/`]) assert.equal((await q(rel)).status, 404, rel);
  assert.equal((await Anteprima.leggi(h)).testo, '<script>1</script>');
});

test('cosa propone File guardando la cartella: miniature se prevalgono le foto, un nome per quelli che non dicono niente', () => {
  const v = (n) => ({ n, p: n, t: F.famiglia(n) });
  assert.equal(F.prevalgonoFoto(['a.jpg', 'b.mp4', 'c.heic', 'd.pdf'].map(v)), true);
  assert.equal(F.prevalgonoFoto(['a.jpg', 'b.txt', 'c.pdf'].map(v)), false);
  assert.deepEqual(F.daNominare(['scan_00231.pdf', 'Preventivo Rossi.pdf', 'IMG_0001.jpg'].map(v)).map((x) => x.n), ['scan_00231.pdf']);
  assert.equal(F.peso(2_400_000), '2,4 MB'); assert.equal(F.peso(undefined), '—');
  assert.deepEqual(F.ordineDiPartenza('download'), { k: 'data', v: -1 });
  const l = F.perLaChat({ percorso: '/a', voci: Array.from({ length: 1000 }, (_, i) => v(`f${i}`)), scelti: [v('f1')] });
  assert.equal(l.totale, 1000); assert.equal(l.nomi.length, F.NOMI_IN_CHAT); assert.deepEqual(l.scelti, ['f1']);
});
