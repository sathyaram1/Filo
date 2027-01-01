// #3781 — ffmpeg legge i video dei siti fuori dal recinto del browser: apre ogni tipo che Filo promette e nessun altro.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { ffmpegDiProva } from '../helpers/ffmpegDiProva.mjs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';

const require = createRequire(import.meta.url);
const C = require('../../src/main/services/clipVideo.js');
const M = require('../../src/main/services/videoModifiche.js');
const { ESTENSIONI, tagliabile } = globalThis.SN_LETTORE_VIDEO;
const ffmpeg = await ffmpegDiProva();
const base = cartellaTemporanea('filo-codec-');
process.on('exit', () => { try { togliCartella(base); } catch (_) {} });

const scrivi = (nome, argomenti, { w = 352, h = 288 } = {}) => {
  const file = join(base, nome);
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=${w}x${h}:rate=25`,
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100', '-t', '2', '-pix_fmt', 'yuv420p', ...argomenti, file], { stdio: 'ignore', timeout: TETTO_ATTESA_MS});
  return file;
};
const uscita = join(base, 'uscita.mp4');
const taglia = async (ingresso, rapporto) => {
  const fatto = {};
  for (const [strada, a] of Object.entries({
    clip: M.argomentiTaglio({ ingresso, uscita, da: 0, a: 1, formato: 'originale' }),
    'copia di lavoro': M.argomentiLavoro({ ingresso, uscita, rapporto }),
  })) {
    rmSync(uscita, { force: true });
    const e = await C.eseguiFfmpeg(ffmpeg, a);
    fatto[strada] = e.codice === 0 && existsSync(uscita) && statSync(uscita).size > 0;
  }
  return fatto;
};

const X264 = ['-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac'];
const MPEG2 = ['-c:v', 'mpeg2video', '-c:a', 'mp2'];
// Un campione per tipo, coi codec con cui quel tipo si trova di solito.
const CAMPIONI = {
  mp4: X264, m4v: X264, mov: X264, mkv: X264, ts: X264, mts: ['-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'ac3', '-f', 'mpegts'],
  m2ts: ['-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'ac3'],
  webm: ['-c:v', 'libvpx', '-deadline', 'realtime', '-c:a', 'libvorbis'], ogv: ['-c:v', 'libtheora', '-c:a', 'libvorbis'],
  avi: ['-c:v', 'mpeg4', '-c:a', 'libmp3lame'], wmv: ['-c:v', 'wmv2', '-c:a', 'wmav2'], flv: ['-c:v', 'flv', '-c:a', 'libmp3lame'],
  mpg: MPEG2, mpeg: ['-c:v', 'mpeg1video', '-c:a', 'mp2'], '3gp': ['-c:v', 'h263', '-c:a', 'aac'],
};

test('ogni tipo di video promesso si apre: durata, clip e copia di lavoro', async () => {
  assert.deepEqual(ESTENSIONI.filter((e) => !CAMPIONI[e]), [], 'un campione per ogni tipo');
  assert.ok(Object.keys(CAMPIONI).every((e) => tagliabile(`x.${e}`)));
  for (const [est, argomenti] of Object.entries(CAMPIONI)) {
    const file = scrivi(`campione.${est}`, argomenti);
    const rapporto = await C.rapportoDi(ffmpeg, file);
    assert.ok(C.durataDa(rapporto) >= 1.5, `${est}: durata ${C.durataDa(rapporto)}`);
    assert.deepEqual(await taglia(file, rapporto), { clip: true, 'copia di lavoro': true }, est);
  }
});

test('un codec fuori elenco in un contenitore promesso, e un contenitore fuori elenco, non si decodificano', async () => {
  const codec = scrivi('strano.avi', ['-c:v', 'snow', '-strict', '-2', '-an']);
  const contenitore = scrivi('strano.nut', ['-c:v', 'mpeg4', '-c:a', 'mp2']);
  for (const file of [codec, contenitore]) {
    assert.deepEqual(await taglia(file, await C.rapportoDi(ffmpeg, file)), { clip: false, 'copia di lavoro': false }, file);
  }
});
