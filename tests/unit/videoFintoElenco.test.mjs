// #3491 — un «video» che dentro è un elenco (DASH, concat) non fa aprire a ffmpeg i file che nomina: potrebbero stare sul
// computer di chi l'ha scritto. I video veri, in ogni formato che il lettore offre, si leggono.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { ffmpegDiProva, videoDiProva } from '../helpers/ffmpegDiProva.mjs';

const require = createRequire(import.meta.url);
const C = require('../../src/main/services/clipVideo.js');
const M = require('../../src/main/services/videoModifiche.js');
const L = globalThis.SN_LETTORE_VIDEO;
const ffmpeg = await ffmpegDiProva();
const base = cartellaTemporanea('filo-finto-');
process.on('exit', () => { try { togliCartella(base); } catch (_) {} });
mkdirSync(join(base, 'altra'));
const segreto = videoDiProva(ffmpeg, join(base, 'altra', 'segreto.mp4'), { secondi: 2 });

const uscita = join(base, 'uscita.mp4');
const esce = async (argomenti) => {
  rmSync(uscita, { force: true });
  await C.eseguiFfmpeg(ffmpeg, argomenti);
  return existsSync(uscita) && statSync(uscita).size > 0;
};
const strade = (ingresso, rapporto) => ({
  'copia di lavoro': M.argomentiLavoro({ ingresso, uscita, rapporto }),
  clip: M.argomentiTaglio({ ingresso, uscita, da: 0, a: 1, formato: 'originale' }),
  giro: M.argomentiSenzaRifare({ ingresso, uscita, modifiche: { ruota: 90 }, rapporto }),
});

const ELENCHI = {
  dash: `<?xml version="1.0"?><MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT2S" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011"><Period><AdaptationSet mimeType="video/mp4"><Representation id="1" bandwidth="1"><BaseURL>file:${segreto}</BaseURL></Representation></AdaptationSet></Period></MPD>`,
  concat: 'ffconcat version 1.0\nfile altra/segreto.mp4\n',
};

test('un elenco chiamato come un video non apre i file che nomina, da nessuna strada', async () => {
  for (const [tipo, testo] of Object.entries(ELENCHI)) {
    for (const est of ['avi', 'mp4']) {
      const finto = join(base, `${tipo}.${est}`);
      writeFileSync(finto, testo);
      const rapporto = await C.rapportoDi(ffmpeg, finto);
      assert.doesNotMatch(rapporto, /Stream #/, `${tipo}.${est}: letto`);
      for (const [strada, argomenti] of Object.entries(strade(finto, rapporto))) {
        if (argomenti) assert.equal(await esce(argomenti), false, `${tipo}.${est}: ${strada}`);
      }
    }
  }
});

test('un video vero si legge in ogni formato che il lettore apre o taglia', async () => {
  const COME = { webm: 'webm', ogv: 'ogg', mov: 'mov', mkv: 'matroska', avi: 'avi', wmv: 'asf', mpg: 'mpeg', mpeg: 'mpeg2video', m2ts: 'mpegts', ts: 'mpegts', mts: 'mpegts', '3gp': '3gp', flv: 'flv' };
  const CODIFICA = { webm: ['libvpx', 'libvorbis'], ogv: ['libtheora', 'libvorbis'], mpg: ['mpeg2video', 'mp2'], wmv: ['wmv2', 'wmav2'], mpeg: ['mpeg2video', ''] };
  for (const est of [...L.ESTENSIONI, 'ts', 'mts']) {
    assert.ok(L.tagliabile(`x.${est}`), est);
    const f = join(base, `vero.${est}`);
    if (!COME[est]) copyFileSync(segreto, f);
    else {
      const [v, a] = CODIFICA[est] || ['libx264', 'aac'];
      execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', segreto, '-t', '1', '-pix_fmt', 'yuv420p', '-c:v', v, ...(a ? ['-c:a', a] : ['-an']), '-f', COME[est], f], { stdio: 'ignore' });
    }
    const rapporto = await C.rapportoDi(ffmpeg, f);
    assert.match(rapporto, /Stream #\S+.*Video:/, est);
    assert.equal(await esce(M.argomentiLavoro({ ingresso: f, uscita, rapporto })), true, est);
  }
});
