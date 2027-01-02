// #4487, giro 2, rilievo 3: una foto .jfif Filo la mostra, quindi si offre anche lì in «Apri con» di Windows.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';

test('r3: una foto .jfif si vede in Filo, e Filo è fra i programmi che la aprono', async ({ app }) => {
  await home(app);
  const file = join(cartellaTemporanea('filo-v4487-'), 'scaricata.jfif');
  copyFileSync('tests/fixtures/marchi/foto-astronauta.jpg', file);
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
  await aspettaFinestra(app, (w) => w.url().includes('scaricata.jfif') || w.url().startsWith('filo://foto/'), 'la foto non si è aperta');
  const voci = await app.evaluate(() => {
    const rq = process.mainModule.require;
    return rq(rq('node:path').join(process.cwd(), 'src/main/aperturaDalSistema.js')).regWindows({ eseguibile: 'C:\\Filo\\Filo.exe', impacchettato: true });
  });
  expect(voci).toContain('\\.jpg\\OpenWithProgids]');
  expect(voci).toContain('\\.jfif\\OpenWithProgids]');
});
