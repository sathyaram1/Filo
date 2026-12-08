// #2373 — la riscrittura del WebM di MediaRecorder (src/main/services/registrazioneWebm.js): toglie la traccia che
// l'utente non tiene, scrive la durata, e salva un file troncato fino all'ultimo pezzo intero. Il file d'ingresso lo
// costruisce la prova, con la forma che scrive Chromium (segmento e cluster di misura ignota); l'uscita la legge un
// lettore della prova, non quello del modulo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const W = require('../../src/main/services/registrazioneWebm.js');

// ── Un piccolo scrittore EBML ──
const id = (n) => { const b = []; let x = n; while (x > 0) { b.unshift(x & 0xff); x = Math.floor(x / 256); } return Buffer.from(b); };
const misura = (n) => { const b = Buffer.alloc(8); b[0] = 0x01; b.writeUIntBE(n, 2, 6); return b; };
const IGNOTA = Buffer.from([0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
const el = (n, ...parti) => { const d = Buffer.concat(parti.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p)))); return Buffer.concat([id(n), misura(d.length), d]); };
const ignoto = (n, ...parti) => Buffer.concat([id(n), IGNOTA, ...parti]);
const u = (n, byte = 1) => { const b = Buffer.alloc(byte); b.writeUIntBE(n, 0, byte); return b; };
const blocco = (traccia, tempo, dati = 'xx') => { const b = Buffer.alloc(4); b[0] = 0x80 | traccia; b.writeInt16BE(tempo, 1); b[3] = 0x80; return el(0xa3, b, Buffer.from(dati)); };

function webm({ troncato = false } = {}) {
  const testa = el(0x1a45dfa3, el(0x4282, 'webm'));
  const info = el(0x1549a966, el(0x2ad7b1, u(1_000_000, 3)), el(0x4d80, 'prova'));
  const tracce = el(0x1654ae6b,
    el(0xae, el(0xd7, u(1)), el(0x83, u(1)), el(0x86, 'V_VP8')),
    el(0xae, el(0xd7, u(2)), el(0x83, u(2)), el(0x86, 'A_OPUS')));
  const c1 = ignoto(0x1f43b675, el(0xe7, u(0)), blocco(1, 0), blocco(2, 0), blocco(1, 33), blocco(2, 20));
  const c2 = el(0x1f43b675, el(0xe7, u(1000, 2)), blocco(1, 0), blocco(2, 0), blocco(1, 1500));
  // Il terzo cluster ha solo audio: senza audio sparisce intero.
  const c3 = ignoto(0x1f43b675, el(0xe7, u(3000, 2)), blocco(2, 10));
  const cues = el(0x1c53bb6b, el(0xbb, 'indice'));
  let tutto = Buffer.concat([testa, ignoto(0x18538067, info, tracce, c1, c2, c3, cues)]);
  if (troncato) tutto = Buffer.concat([testa, ignoto(0x18538067, info, tracce, c1, c2)]).subarray(0, -3);
  return tutto;
}

// ── Un piccolo lettore EBML, indipendente da quello del modulo ──
function vint(b, o, marca) {
  let len = 1;
  while (!(b[o] & (0x80 >> (len - 1)))) len++;
  let v = marca ? b[o] : b[o] & (0xff >> len);
  let ignota = v === (0xff >> len);
  for (let i = 1; i < len; i++) { v = v * 256 + b[o + i]; if (b[o + i] !== 0xff) ignota = false; }
  return { v, len, ignota: !marca && ignota };
}
const CONTENITORI = new Set([0x18538067, 0x1549a966, 0x1654ae6b, 0xae, 0x1f43b675]);
function leggi(b) {
  const out = { tracce: [], blocchi: [], durata: null, cues: false };
  let tc = 0;
  let ultimaTraccia = null;
  const giro = (o, fine) => {
    while (o < fine) {
      const i = vint(b, o, true);
      const m = vint(b, o + i.len, false);
      const d = o + i.len + m.len;
      const f = m.ignota ? fine : d + m.v;
      if (i.v === 0xae) ultimaTraccia = {};
      if (CONTENITORI.has(i.v)) giro(d, f);
      if (i.v === 0xae) out.tracce.push(ultimaTraccia);
      if (i.v === 0xd7) ultimaTraccia.numero = b[d];
      if (i.v === 0x83) ultimaTraccia.tipo = b[d];
      if (i.v === 0xe7) tc = b.readUIntBE(d, m.v);
      if (i.v === 0xa3) out.blocchi.push({ traccia: b[d] & 0x7f, t: tc + b.readInt16BE(d + 1) });
      if (i.v === 0x4489) out.durata = b.readDoubleBE(d);
      if (i.v === 0x1c53bb6b) out.cues = true;
      o = f;
    }
  };
  giro(0, b.length);
  return out;
}

function prova(fn) {
  const dir = cartellaTemporanea('filo-webm-');
  return Promise.resolve(fn(dir)).finally(() => togliCartella(dir));
}

test('senza audio resta solo il video: la traccia, i suoi blocchi, e la durata scritta', () => prova(async (dir) => {
  writeFileSync(join(dir, 'in.webm'), webm());
  const r = await W.riscrivi(join(dir, 'in.webm'), join(dir, 'out.webm'), { audio: false });
  const o = leggi(readFileSync(join(dir, 'out.webm')));
  assert.deepEqual(o.tracce.map((t) => t.tipo), [1]);
  assert.ok(o.blocchi.length === 4 && o.blocchi.every((x) => x.traccia === 1), JSON.stringify(o.blocchi));
  assert.equal(o.durata, 2500, 'la durata è l\'ultimo blocco tenuto, in unità della scala');
  assert.equal(r.durataMs, 2500);
  assert.deepEqual([r.video, r.audio], [true, false]);
  assert.equal(o.cues, false, 'l\'indice punta ai byte di prima: non resta');
}));

test('senza video resta solo l\'audio, e il cluster che aveva solo audio c\'è ancora', () => prova(async (dir) => {
  writeFileSync(join(dir, 'in.webm'), webm());
  const r = await W.riscrivi(join(dir, 'in.webm'), join(dir, 'out.webm'), { video: false });
  const o = leggi(readFileSync(join(dir, 'out.webm')));
  assert.deepEqual(o.tracce.map((t) => t.tipo), [2]);
  assert.deepEqual(o.blocchi.map((x) => x.t), [0, 20, 1000, 3010]);
  assert.equal(r.durataMs, 3010);
}));

test('tutto tenuto: tutti i blocchi, nell\'ordine, con la durata che MediaRecorder non scrive', () => prova(async (dir) => {
  writeFileSync(join(dir, 'in.webm'), webm());
  await W.riscrivi(join(dir, 'in.webm'), join(dir, 'out.webm'));
  const o = leggi(readFileSync(join(dir, 'out.webm')));
  assert.equal(o.tracce.length, 2);
  assert.equal(o.blocchi.length, 8);
  assert.equal(o.durata, 3010);
}));

test('un file troncato (Filo chiuso a metà) si salva fino all\'ultimo blocco intero', () => prova(async (dir) => {
  writeFileSync(join(dir, 'in.webm'), webm({ troncato: true }));
  const r = await W.riscrivi(join(dir, 'in.webm'), join(dir, 'out.webm'));
  const o = leggi(readFileSync(join(dir, 'out.webm')));
  assert.deepEqual(o.blocchi.map((x) => x.t), [0, 0, 33, 20, 1000, 1000]);
  assert.equal(r.durataMs, 1000);
}));

// #2972 — sotto carico Chromium consegna per primo un pezzo di un byte: un file così ha byte ma niente da salvare.
test('haBlocchi: un fotogramma intero del tipo chiesto c\'è, il primo byte o la sola testa no', () => prova(async (dir) => {
  const f = (nome, b) => { writeFileSync(join(dir, nome), b); return join(dir, nome); };
  const intero = webm();
  const testa = Buffer.concat([el(0x1a45dfa3, el(0x4282, 'webm')), ignoto(0x18538067,
    el(0x1549a966, el(0x2ad7b1, u(1_000_000, 3))),
    el(0x1654ae6b, el(0xae, el(0xd7, u(1)), el(0x83, u(1)), el(0x86, 'V_VP8'))))]);
  const soloAudio = Buffer.concat([testa.subarray(0, testa.length), ignoto(0x1f43b675, el(0xe7, u(0)), blocco(2, 0))]);
  assert.equal(await W.haBlocchi(f('intero.webm', intero), 'video'), true);
  assert.equal(await W.haBlocchi(f('intero.webm', intero), 'audio'), true);
  assert.equal(await W.haBlocchi(f('troncato.webm', webm({ troncato: true })), 'video'), true);
  assert.equal(await W.haBlocchi(f('byte.webm', Buffer.from([0x1a])), 'video'), false, 'il primo byte da solo');
  assert.equal(await W.haBlocchi(f('testa.webm', testa), 'video'), false, 'testa e tracce, nessun fotogramma');
  assert.equal(await W.haBlocchi(f('mezzo.webm', Buffer.concat([testa, ignoto(0x1f43b675, el(0xe7, u(0)), blocco(1, 0)).subarray(0, -2)])), 'video'), false,
    'il primo fotogramma tagliato a metà');
  assert.equal(await W.haBlocchi(f('audio.webm', soloAudio), 'video'), false, 'un blocco di una traccia che non è video');
  assert.equal(await W.haBlocchi(f('vuoto.webm', Buffer.alloc(0)), 'video'), false);
  assert.equal(await W.haBlocchi(join(dir, 'non-c-e.webm'), 'video'), false);
  // Quello che haBlocchi accetta, riscrivi() lo salva senza errori.
  await W.riscrivi(join(dir, 'troncato.webm'), join(dir, 'out.webm'));
}));

test('un file che non è un WebM è un errore, non un file vuoto nei Download', () => prova(async (dir) => {
  writeFileSync(join(dir, 'in.webm'), Buffer.from('non sono un video'));
  await assert.rejects(W.riscrivi(join(dir, 'in.webm'), join(dir, 'out.webm')), /WebM/);
}));
