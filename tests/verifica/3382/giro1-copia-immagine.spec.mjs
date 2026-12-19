// Verifica #3382 giro 1: «Copia immagine» dal tasto destro con le immagini che un sito serve davvero (JPEG, da un altro
// indirizzo), con gli appunti della pagina chiusi come quando il menu nello strato le toglie il fuoco.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { nelMondoDiFilo } from '../../helpers/riquadri.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAfElEQVR4nAXBkQIAIAxF0T4sjuM4jsePx+PxOI7vZ3VOwzrqeCc62anO7bzesIEGPohBDmpwB280bKKJT2KSk5rcyZsNW2jhi1jkohZ38VbDNtr4Jja5qc3dvN2wgw5+iEMe6nAP7zTMkOFGGGmUcY1nDRMSLkKkKHHF0wef/nCBGwtw9wAAAABJRU5ErkJggg==', 'base64');

const senzaAppuntiDellaPagina = (app, page) => nelMondoDiFilo(app, page, () => {
  const no = () => Promise.reject(new DOMException('Document is not focused.', 'NotAllowedError'));
  navigator.clipboard.write = no;
  navigator.clipboard.writeText = no;
  return true;
});

const misuraNegliAppunti = (app) => app.evaluate(async ({ clipboard, nativeImage }) => {
  for (const voce of await clipboard.read()) {
    if (!voce.types.includes('image/png')) continue;
    const img = nativeImage.createFromBuffer(Buffer.from(await (await voce.getType('image/png')).arrayBuffer()));
    return img.isEmpty() ? null : img.getSize();
  }
  return null;
});

async function copiaDalMenu(app, page) {
  await page.waitForFunction(() => document.getElementById('foto').complete && document.getElementById('foto').naturalWidth > 0);
  await app.evaluate(({ clipboard }) => clipboard.clear());
  await senzaAppuntiDellaPagina(app, page);
  await page.locator('#foto').click({ button: 'right' });
  const copia = menuDi(page).locator('.sn-menu-row:not(.sn-menu-altro) [data-sn-verbo="copy"]');
  await expect(copia).toHaveAttribute('aria-label', 'Copia immagine');
  await copia.click();
}

const sito = (src) => `<!doctype html><html><head><title>Foto</title></head>
  <body style="margin:0;padding:40px"><img id="foto" src="${src}" width="160" height="160" alt="foto"></body></html>`;

test('una foto JPEG copiata dal tasto destro arriva negli appunti, intera', async ({ app, openTab, testServer }) => {
  const jpeg = await app.evaluate(({ nativeImage }, b64) =>
    nativeImage.createFromBuffer(Buffer.from(b64, 'base64')).resize({ width: 40, height: 30 }).toJPEG(90).toString('base64'),
  PNG.toString('base64'));
  const page = await testServer.openReady(openTab, sito(testServer.asset(Buffer.from(jpeg, 'base64'), 'image/jpeg')));
  await copiaDalMenu(app, page);
  await expect.poll(() => misuraNegliAppunti(app), { timeout: 15_000 }).toEqual({ width: 40, height: 30 });
});

test('un\'immagine servita da un altro indirizzo, senza permessi di condivisione, arriva negli appunti', async ({ app, openTab, testServer }) => {
  const altrove = testServer.asset(PNG, 'image/png').replace(testServer.origin, testServer.originPubblico);
  const page = await testServer.openReady(openTab, sito(altrove));
  await copiaDalMenu(app, page);
  await expect.poll(() => misuraNegliAppunti(app), { timeout: 15_000 }).toEqual({ width: 8, height: 8 });
});
