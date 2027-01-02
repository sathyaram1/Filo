// #4487, giro 2, rilievo 2: un video .ts o .mts dato a Filo da «Apri con» si apre come video, non come file sconosciuto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Un flusso MPEG-TS: pacchetti da 188 byte che cominciano con 0x47.
const flussoTs = (pacchetti) => Buffer.concat(Array.from({ length: pacchetti }, (_, i) => {
  const p = Buffer.alloc(188);
  for (let k = 4; k < 188; k += 1) p[k] = (k * 37 + i * 11) % 256;
  p.set([0x47, 0x01, 0x00, 0x10 | (i % 16)]);
  return p;
}));

for (const nome of ['registrazione.ts', 'telecamera.mts']) {
  test(`r2: «${nome}» con dentro un video si apre nel lettore dei video`, async ({ app }) => {
    await home(app);
    const file = join(cartellaTemporanea('filo-v4487-'), nome);
    writeFileSync(file, flussoTs(400));
    await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
    const dove = () => app.evaluate(({ BrowserWindow }) => {
      const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.at(-1);
      return decodeURIComponent(t.view.webContents.getURL());
    });
    await expect.poll(dove, { timeout: 10_000, message: 'la scheda del video' }).toMatch(new RegExp(`^(file:.*${nome.replace('.', '\\.')}|filo://video/)`));
  });
}
