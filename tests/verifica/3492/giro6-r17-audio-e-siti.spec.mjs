// Verifica #3492 giro 6, rilievo 17: un sito non legge i byte di un audio aperto nel lettore, nemmeno sapendone l'indirizzo.
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, vocale } from './lettore.mjs';

test('r17 una pagina web non scarica l\'audio aperto nel lettore', async ({ app, openTab, testServer }) => {
  const p = await apri(app, vocale(10));
  const id = new URL(p.url()).hash.slice(1);
  const sito = await testServer.openReady(openTab, '<h1>sito</h1>');
  const letti = await sito.evaluate((i) => fetch(`filo://audio-file/${i}`).then((r) => r.arrayBuffer()).then((b) => b.byteLength, () => 0), id);
  expect(letti, 'il sito ha letto i byte del file').toBe(0);
});
