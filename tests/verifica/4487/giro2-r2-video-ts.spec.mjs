// #4487, giro 2, rilievo 2: un video .ts o .mts dato a Filo da «Apri con» va nel lettore dei video, non a «Non riconosco».
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Un flusso MPEG-TS: pacchetti da 188 byte che cominciano con 0x47.
const flussoTs = (pacchetti) => Buffer.concat(Array.from({ length: pacchetti }, (_, i) => {
  const p = Buffer.alloc(188, 0xff);
  p.set([0x47, 0x1f, 0xff, 0x10 | (i % 16)]);
  return p;
}));

for (const nome of ['registrazione.ts', 'telecamera.mts']) {
  test(`r2: «${nome}» con dentro un video si apre come video`, async ({ app }) => {
    await home(app);
    const file = join(cartellaTemporanea('filo-v4487-'), nome);
    writeFileSync(file, flussoTs(400));
    await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
    const page = await aspettaFinestra(app, (w) => decodeURIComponent(w.url()).includes(nome) || /^filo:\/\/(contenuto|video|editor\/codice)/.test(w.url()), 'il file non si è aperto');
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(1500);
    await expect(page.getByText('Non riconosco')).toHaveCount(0);
  });
}
