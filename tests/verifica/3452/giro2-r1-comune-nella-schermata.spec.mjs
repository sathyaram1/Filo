// r1: la schermata allegata a un feedback copre il profilo, comune compreso, anche dove il comune torna nelle schede dei bonus.
import { test, expect } from '../../fixtures/electron.mjs';
import { fileURLToPath } from 'node:url';
import { davanti } from '../../helpers/menuContestuale.mjs';
import { prepara, avviaBonus, PAGINA } from './aiuto.mjs';

const FOTO = fileURLToPath(new URL('../../../src/main/services/fotoDellaPagina.js', import.meta.url));

test('r1 la schermata di un feedback dalla pagina dei bonus non dice in che comune vive l’utente', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, { comune: 'Torino' }, [{ titolo: 'Mensa scolastica', cosa: 'Sconto mensa.', ente: 'Comune di Torino', fonte: 'https://www.comune.torino.it/mensa', requisiti: ['Essere residente a Torino'] }]);
  const foto = async () => {
    const f = await app.evaluate(async ({ BrowserWindow }, file) => {
      const t = BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs ? w._filoTabs.tabs : [])).find((x) => x.view.webContents.getURL().includes('ricorrenti'));
      const r = await process.mainModule.require(file).fotoPerSegnalazione(t.view.webContents);
      return { ok: r.ok, coperta: r.ok && r.img.toDataURL(), piena: r.piena && r.piena.toDataURL() };
    }, FOTO);
    return f;
  };
  await davanti(app, page);
  await page.mouse.move(2, 2);
  let prima = null;
  await expect.poll(async () => { const f = await foto(); const ferma = f.ok && !!prima && prima.piena === f.piena; prima = f; return ferma; }).toBe(true);
  // Un altro comune, scritto dove la pagina scrive il primo: la foto coperta deve restare uguale.
  await page.evaluate(() => {
    const w = document.createTreeWalker(document.querySelector('.ric-risultati'), NodeFilter.SHOW_TEXT);
    while (w.nextNode()) w.currentNode.data = w.currentNode.data.replace(/Torino/g, 'Milano').replace(/torino/g, 'milano');
  });
  let dopo = null;
  await expect.poll(async () => { dopo = await foto(); return dopo.piena === prima.piena; }).toBe(false);
  expect(dopo.coperta === prima.coperta, 'nella schermata che parte il comune si legge').toBe(true);
});
