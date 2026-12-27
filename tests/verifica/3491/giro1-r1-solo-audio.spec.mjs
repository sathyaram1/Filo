// Giro 1, rilievo 1: un .mp4 o .webm con dentro solo l'audio (un memo vocale, una registrazione) deve suonare.
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { ffmpegDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { apriIndirizzo, aspetta, ff, scritte, sito, video } from './aiuti.mjs';

const ffmpeg = await ffmpegDiProva();
const base = cartellaInCasa('filo-test-r1-');
test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });

for (const [nome, codec] of [['memo.mp4', 'aac'], ['memo.webm', 'libopus']]) {
  test(`r1: ${nome} con solo audio suona`, async ({ app }) => {
    test.setTimeout(90_000);
    ff(ffmpeg, '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '30', '-c:a', codec, '-ar', '48000', join(base, nome));
    const s = await sito({ file: (n) => (n === nome ? join(base, nome) : null) });
    try {
      const p = await apriIndirizzo(app, `${s.base}/${nome}`);
      const suona = await aspetta(async () => (await video(p)).t > 1, 15000);
      expect((await scritte(p)).join(' · ')).not.toContain('non si legge');
      expect(suona, 'l’audio non parte').toBe(true);
    } finally { s.chiudi(); }
  });
}
