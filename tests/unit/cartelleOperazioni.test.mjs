// #4486 — l'app File tocca i file veri: niente si sovrascrive, niente resta a metà, ogni gesto si annulla. Cartelle vere
// in una cartella temporanea; i «dischi» sono le sottocartelle di Dischi/.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { basename, dirname, join } from 'node:path';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import zlib from 'node:zlib';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
const base = cartellaTemporanea('filo-file-op-');
const doc = join(base, 'Documenti'); const giu = join(base, 'Download'); const usb = join(base, 'Dischi', 'CHIAVETTA');
for (const d of [doc, giu, usb, join(base, 'dati', 'Trash', 'files'), join(base, 'dati', 'Trash', 'info')]) mkdirSync(d, { recursive: true });
Object.assign(process.env, { NODE_ENV: 'test', FILO_POSTI_DIR: base, FILO_DOCUMENTI_DIR: doc, FILO_DOWNLOAD_DIR: giu, XDG_DATA_HOME: join(base, 'dati') });
for (const f of ['contenutoEsterno.js', 'nomiFile.js', 'fileApp.js', 'eseguibili.js', 'esitoAzione.js', 'cmdClassify.js', 'cambi.js']) require(join(SRC, 'shared', f));
const Op = require(join(SRC, 'main', 'services', 'cartelle', 'operazioni.js'));
const { ruota, orientamento } = require(join(SRC, 'main', 'services', 'cartelle', 'ruota.js'));
// Il filo vero vuole lo storage: qui basta raccogliere ciò che si registrerebbe.
const registro = require(join(SRC, 'main', 'services', 'registroCambi.js'));
const cambi = [];
registro.registra = (e) => { cambi.push(e); return { id: `c${cambi.length}` }; };
after(() => togliCartella(base));

const cestino = join(base, 'dati', 'Trash');
const trashItem = async (p) => {
  let n = basename(p); for (let k = 2; existsSync(join(cestino, 'files', n)); k++) n = `${basename(p)}.${k}`;
  writeFileSync(join(cestino, 'info', `${n}.trashinfo`), `[Trash Info]\nPath=${p.split('/').map(encodeURIComponent).join('/')}\nDeletionDate=${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19)}\n`);
  renameSync(p, join(cestino, 'files', n));
};
const scrivi = (p, t = 'x') => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, t); return p; };
const leggi = (p) => readFileSync(p, 'utf8');
const soloLinux = { skip: process.platform === 'linux' ? false : 'il cestino freedesktop è di Linux' };

test('sullo stesso disco si sposta; un nome già preso prende un numero, e dice se il file è lo stesso', async () => {
  const dove = join(doc, 'Rossi'); mkdirSync(dove);
  scrivi(join(dove, 'a.pdf'), 'vecchio'); scrivi(join(dove, 'b.pdf'), 'uguale');
  const f = ['a.pdf', 'b.pdf', 'c.pdf'].map((n) => scrivi(join(giu, n), n === 'b.pdf' ? 'uguale' : `nuovo ${n}`));
  const r = await Op.metti(f, dove);
  assert.equal(r.ok, true);
  assert.equal(r.frase, 'Spostati 3 file');
  assert.equal(r.dove.n, 'Rossi');
  assert.equal(leggi(join(dove, 'a.pdf')), 'vecchio');
  assert.equal(leggi(join(dove, 'a (2).pdf')), 'nuovo a.pdf');
  assert.deepEqual(r.omonimi.map((o) => [basename(o.nuovo), o.identico]), [['a (2).pdf', false], ['b (2).pdf', true]]);
  assert.equal(f.some(existsSync), false);

  const u = await Op.annullaPassi(cambi.at(-1).cambi[0]);
  assert.equal(u.ok, true);
  assert.deepEqual(f.map(leggi), ['nuovo a.pdf', 'uguale', 'nuovo c.pdf']);
  assert.deepEqual(readdirSync(dove).sort(), ['a.pdf', 'b.pdf']);
  // Annullare l'annullo rifà.
  await Op.annullaPassi(cambi.at(-1).cambi[0]);
  assert.equal(existsSync(join(dove, 'c.pdf')), true);
  for (const n of ['a (2).pdf', 'b (2).pdf', 'c.pdf']) assert.equal(existsSync(join(dove, n)), true);
});

test('da una chiavetta si copia e gli originali restano, cartelle comprese, con la loro data', async () => {
  const c = join(usb, 'Vacanza'); scrivi(join(c, 'sotto', 'IMG_1.jpg'), 'foto'); const s = scrivi(join(c, 'IMG_2.jpg'), 'altra');
  utimesSync(s, new Date('2024-05-01T10:00:00Z'), new Date('2024-05-01T10:00:00Z'));
  const r = await Op.metti([c], doc);
  assert.match(r.frase, /^Copiata «Vacanza»/);
  assert.equal(leggi(join(doc, 'Vacanza', 'sotto', 'IMG_1.jpg')), 'foto');
  assert.equal(statSync(join(doc, 'Vacanza', 'IMG_2.jpg')).mtimeMs, Date.parse('2024-05-01T10:00:00Z'));
  assert.equal(existsSync(s), true);
  // Spostare a forza verso un altro disco toglie l'originale solo a copia finita.
  const m = await Op.metti([join(doc, 'Vacanza', 'IMG_2.jpg')], usb, { modo: 'sposta' });
  assert.match(m.frase, /^Spostato/);
  assert.equal(leggi(join(usb, 'IMG_2.jpg')), 'altra');
  assert.equal(existsSync(join(doc, 'Vacanza', 'IMG_2.jpg')), false);
});

test('una copia fermata non lascia file troncati', async () => {
  const g = scrivi(join(usb, 'grande.bin'), ''); writeFileSync(g, Buffer.alloc(40 * 1024 * 1024, 7));
  let id = '';
  const r = await Op.metti([g], giu, { avanza: (x) => { id = x.id; Op.ferma(id); } });
  // La prima notizia arriva dopo un istante: la copia può essere già finita, e allora il file è intero.
  if (r.fermato) assert.deepEqual(readdirSync(giu).filter((n) => /grande|filo-copia/.test(n)), []);
  else assert.equal(statSync(join(giu, 'grande.bin')).size, 40 * 1024 * 1024);
  const T = require(join(SRC, 'main', 'services', 'cartelle', 'trasferisci.js'));
  const c = new AbortController(); let n = 0;
  await assert.rejects(T.porta(g, doc, 'grande.bin', { copia: true, segnale: c.signal, avanza: () => { n += 1; if (n === 2) c.abort(); } }), { code: 'FERMATA' });
  assert.deepEqual(readdirSync(doc).filter((x) => /grande|filo-copia/.test(x)), []);
});

test('le cartelle del sistema, quelle principali e una cartella dentro sé stessa non si muovono', async () => {
  const d = join(doc, 'Madre'); mkdirSync(join(d, 'Figlia'), { recursive: true });
  const r = await Op.metti([d], join(d, 'Figlia'));
  assert.equal(r.ok, false); assert.match(r.frase, /sé stessa/);
  const p = await Op.metti([doc], usb, { modo: 'sposta' });
  assert.equal(p.ok, false); assert.equal(existsSync(doc), true);
  assert.equal((await Op.metti([d], process.platform === 'win32' ? process.env.SystemRoot : '/etc')).ok, false);
  assert.equal((await Op.cestina([giu])).ok, false);
});

test('rinominare tiene l\'estensione se non la si scrive, e non copre un altro file', async () => {
  const a = scrivi(join(doc, 'scan_0031.pdf')); scrivi(join(doc, 'Bolletta.pdf'), 'altra');
  const r = await Op.rinomina(a, 'Bolletta');
  assert.equal(r.nome, 'Bolletta (2).pdf'); assert.match(r.frase, /C'era già/);
  assert.equal((await Op.rinomina(r.a, 'note.txt')).nome, 'note.txt');
  assert.equal((await Op.rinomina(join(doc, 'note.txt'), '  ')).ok, false);
  assert.equal(Op.nomeScritto('a/b:c?.txt'), 'a-b-c-.txt');
  assert.equal(Op.nomeScritto('..'), '');
  await Op.annullaPassi(cambi.at(-1).cambi[0]);
  assert.equal(existsSync(join(doc, 'Bolletta (2).pdf')), true);
});

test('un file cambiato dopo non si tocca con l\'annullo, e una cartella piena resta', async () => {
  const a = scrivi(join(giu, 'tesi.txt'), 'uno');
  await Op.metti([a], doc);
  writeFileSync(join(doc, 'tesi.txt'), 'uno, e altre righe');
  const r = await Op.annullaPassi(cambi.at(-1).cambi[0]);
  assert.equal(r.ok, false); assert.match(r.motivo, /tesi\.txt/);
  assert.equal(leggi(join(doc, 'tesi.txt')), 'uno, e altre righe');
  const c = await Op.crea(doc); assert.equal(c.nome, 'Nuova cartella');
  const passo = cambi.at(-1).cambi[0];
  scrivi(join(c.a, 'dentro.txt'));
  assert.equal((await Op.annullaPassi(passo)).ok, false);
  assert.equal(existsSync(c.a), true);
});

test('il cestino si annulla; dove non c\'è, per sempre solo dopo averlo chiesto', soloLinux, async () => {
  const a = scrivi(join(doc, 'butta.txt'), 'ciao');
  const r = await Op.cestina([a], { trashItem });
  assert.equal(r.frase, 'Nel cestino «butta.txt»'); assert.equal(existsSync(a), false);
  assert.equal((await Op.annullaPassi(cambi.at(-1).cambi[0], { trashItem })).ok, true);
  assert.equal(leggi(a), 'ciao');

  const b = scrivi(join(usb, 'vecchio.txt'));
  const rotto = async () => { throw new Error('Failed to move item to trash'); };
  assert.equal((await Op.perSempre([b])).ok, false);
  const s = await Op.cestina([b], { trashItem: rotto });
  assert.deepEqual(s.senzaCestino, [b]); assert.match(s.conferma, /si cancella per sempre/);
  assert.equal(existsSync(b), true);
  assert.equal((await Op.perSempre([b])).ok, true); assert.equal(existsSync(b), false);
});

test('«Sostituisci» manda nel cestino quello di prima, e si annulla', soloLinux, async () => {
  scrivi(join(doc, 'preventivo.pdf'), 'vecchio'); const n = scrivi(join(giu, 'preventivo.pdf'), 'nuovo');
  const r = await Op.metti([n], doc);
  const s = await Op.sostituisci(r.omonimi, { trashItem });
  assert.equal(s.ok, true); assert.equal(leggi(join(doc, 'preventivo.pdf')), 'nuovo');
  assert.equal((await Op.annullaPassi(cambi.at(-1).cambi[0], { trashItem })).ok, true);
  assert.equal(leggi(join(doc, 'preventivo.pdf')), 'vecchio'); assert.equal(leggi(join(doc, 'preventivo (2).pdf')), 'nuovo');
});

test('ruotare non cambia i punti della foto: nel JPEG l\'orientamento, nel PNG i punti girati, quattro giri la ridanno', () => {
  const jpg = Buffer.concat([Buffer.from('ffd8', 'hex'), Buffer.from('ffe000104a46494600010100000100010000', 'hex'), Buffer.from('ffda0004aabb', 'hex'), Buffer.from('dati della foto'), Buffer.from('ffd9', 'hex')]);
  let j = ruota(jpg, 1); assert.equal(orientamento(j), 6);
  assert.equal(j.includes('dati della foto'), true);
  j = ruota(j, 1); assert.equal(orientamento(j), 3);
  assert.equal(orientamento(ruota(j, -2)), 1);
  // Un EXIF con altri dati e senza orientamento: il dato di prima si legge ancora allo stesso posto.
  const tiff = Buffer.from('49492a00080000000100' + '0f010200060000001a000000' + '00000000' + '43616e6f6e00', 'hex');
  const app1 = Buffer.concat([Buffer.from('Exif\0\0'), tiff]); const len = Buffer.alloc(2); len.writeUInt16BE(app1.length + 2);
  const e = ruota(Buffer.concat([Buffer.from('ffd8ffe1', 'hex'), len, app1, Buffer.from('ffda0002ffd9', 'hex')]), 1);
  assert.equal(orientamento(e), 6); assert.equal(e.indexOf('Canon'), 12 + 26);

  const png = pngDi(3, 2, [[1, 2, 3], [4, 5, 6]]);
  const g = ruota(png, 1);
  assert.deepEqual([g.readUInt32BE(16), g.readUInt32BE(20)], [2, 3]);
  const quattro = ruota(ruota(ruota(g, 1), 1), 1);
  assert.deepEqual(puntiDi(ruota(g, 1)), [[6, 5, 4], [3, 2, 1]]);
  assert.deepEqual(puntiDi(quattro), [[1, 2, 3], [4, 5, 6]]);
});
const crc = (b) => zlib.crc32(b);
function pezzo(t, d) { const x = Buffer.concat([Buffer.from(t), d]); const n = Buffer.alloc(4); n.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(x)); return Buffer.concat([n, x, c]); }
function pngDi(w, h, righe) {
  const i = Buffer.alloc(13); i.writeUInt32BE(w, 0); i.writeUInt32BE(h, 4); i[8] = 8;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), pezzo('IHDR', i), pezzo('IDAT', zlib.deflateSync(Buffer.concat(righe.map((r) => Buffer.from([0, ...r]))))), pezzo('IEND', Buffer.alloc(0))]);
}
function puntiDi(b) {
  const w = b.readUInt32BE(16); const h = b.readUInt32BE(20); const n = b.readUInt32BE(33); const r = zlib.inflateSync(b.subarray(41, 41 + n)); const out = [];
  for (let y = 0; y < h; y++) { const riga = [...r.subarray(y * (w + 1) + 1, (y + 1) * (w + 1))]; out.push(r[y * (w + 1)] === 2 ? riga.map((v, x) => (v + out[y - 1][x]) & 255) : riga); }
  return out;
}
