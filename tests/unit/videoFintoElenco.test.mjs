// #3491 — un «video» che dentro è un elenco (DASH, concat) non fa aprire a ffmpeg i file che nomina: potrebbero stare sul
// computer di chi l'ha scritto. Vale per ogni strada che dà a ffmpeg un file che Filo non ha scritto.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { ffmpegDiProva, videoDiProva } from '../helpers/ffmpegDiProva.mjs';

const require = createRequire(import.meta.url);
const C = require('../../src/main/services/clipVideo.js');
const M = require('../../src/main/services/videoModifiche.js');
const ffmpeg = await ffmpegDiProva();
const base = cartellaTemporanea('filo-finto-');
process.on('exit', () => { try { togliCartella(base); } catch (_) {} });
mkdirSync(join(base, 'altra'));
const altro = videoDiProva(ffmpeg, join(base, 'altra', 'altro.mp4'), { secondi: 2, w: 320, h: 180 });

const uscita = join(base, 'uscita.mp4');
const strade = (ingresso, rapporto) => ({
  'copia di lavoro': M.argomentiLavoro({ ingresso, uscita, rapporto }),
  clip: M.argomentiTaglio({ ingresso, uscita, da: 0, a: 1, formato: 'originale' }),
  giro: M.argomentiSenzaRifare({ ingresso, uscita, modifiche: { ruota: 90 }, rapporto }),
});

const ELENCHI = {
  dash: `<?xml version="1.0"?><MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT2S" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011"><Period><AdaptationSet mimeType="video/mp4"><Representation id="1" bandwidth="1"><BaseURL>file:${altro}</BaseURL></Representation></AdaptationSet></Period></MPD>`,
  concat: 'ffconcat version 1.0\nfile altra/altro.mp4\n',
};

test('un elenco chiamato come un video non apre i file che nomina, il video vero sì', async () => {
  const esce = async (argomenti) => {
    rmSync(uscita, { force: true });
    await C.eseguiFfmpeg(ffmpeg, argomenti);
    return existsSync(uscita) && statSync(uscita).size > 0;
  };
  for (const [strada, argomenti] of Object.entries(strade(altro, await C.rapportoDi(ffmpeg, altro)))) assert.equal(await esce(argomenti), true, strada);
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
