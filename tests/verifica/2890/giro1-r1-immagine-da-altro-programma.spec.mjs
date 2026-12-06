// #2890 giro 1, rilievo 1 — un'immagine presa da un altro programma (su Windows: indirizzo, HTML e il file) e lasciata
// su un sito che il rilascio non lo vuole deve arrivare all'Aiuto: non è partita da quella pagina, e non è sua.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { neiRiquadri } from '../../helpers/riquadri.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('r1 un’immagine trascinata da un altro programma su un sito va all’Aiuto anche se porta il suo HTML', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><meta charset="utf-8"></head>'
    + '<body style="margin:0;height:100vh"><p>Una pagina che i file non li vuole.</p></body></html>');
  const foto = join(cartellaInCasa('filo-verifica-2890-'), 'foto.png');
  writeFileSync(foto, PNG);
  const url = 'https://altro-sito.example/foto.png';
  const data = {
    items: [{ mimeType: 'text/uri-list', data: url }, { mimeType: 'text/html', data: `<img src="${url}" alt="">` }],
    files: [foto],
    dragOperationsMask: 1,
  };
  const s = await page.context().newCDPSession(page);
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: 200, y: 200, data });
  await s.detach().catch(() => {});
  await expect.poll(() => neiRiquadri(app, page, () => ({
    aperto: !!globalThis.SN_SIDEBAR?.isOpen?.(),
    allegati: (globalThis.__filoSidebarTest?.allegati?.() || []).map((a) => a.nome),
  })), { timeout: 8_000 }).toEqual({ aperto: true, allegati: ['foto.png'] });
});
