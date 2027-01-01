// #4303 giro 2, rilievo 3: Esc per sbaglio non butta via l'immagine messa nella barra.
import { test, expect } from '../../fixtures/electron.mjs';
import { batti, tastieraAllaPagina } from '../../helpers/barraIndirizzo.mjs';

test('r3 la domanda ripresa dopo Esc ha ancora la sua immagine', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<!doctype html><title>Articolo</title><body><p>Testo</p></body>');
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto._vista(); });
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto.pronta)).toBe(true);
  await tastieraAllaPagina(app);
  await batti(app, [...'guarda', 'Space', ...'questa', 'Space', ...'foto']);
  const chat = app.windows().find((p) => p.url().includes('accanto=1'));
  await expect(chat.locator('#input')).toHaveValue('guarda questa foto');
  await chat.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 300; c.height = 200; c.getContext('2d').fillRect(5, 5, 90, 90);
    const dt = new DataTransfer();
    dt.items.add(new File([await new Promise((r) => { c.toBlob(r); })], 'foto.png', { type: 'image/png' }));
    for (const n of ['dragenter', 'dragover', 'drop']) document.querySelector('#input').dispatchEvent(new DragEvent(n, { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await expect(chat.locator('#imgPreviews .dash-img-preview')).toHaveCount(1);
  await batti(app, ['Escape']);
  await chat.waitForTimeout(500);
  await tastieraAllaPagina(app);
  await batti(app, ['z']);
  await chat.locator('.dash-barra-riga button').first().click();
  await expect(chat.locator('#input')).toHaveValue(/guarda questa foto/);
  await expect(chat.locator('#imgPreviews .dash-img-preview')).toHaveCount(1);
});
