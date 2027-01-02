// #2557 — un'immagine copiata da una pagina porta negli appunti anche il suo indirizzo come testo, le celle di un foglio
// di calcolo anche una foto di sé. Con Ctrl+V, in ogni casella che tiene immagini, la prima si allega e basta, le
// seconde restano testo e basta (#2557.1).

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';
import { MANAGE, PRATICHE, RIFERIMENTI, domanda, mainFinto, aspettaAvvio } from './helpers/gestioneMainFinto.mjs';

const incolla = async (app, page, forme) => {
  await app.evaluate(async ({ nativeImage, clipboard, ClipboardItem, webContents }, d) => {
    const b = Buffer.alloc(120 * 80 * 4);
    for (let i = 0; i < b.length; i++) b[i] = i % 4 === 3 ? 255 : (i * 3) & 255;
    const png = nativeImage.createFromBitmap(b, { width: 120, height: 80 }).toPNG();
    await clipboard.write([new ClipboardItem({
      'text/plain': new Blob([d.testo], { type: 'text/plain' }),
      'text/html': new Blob([d.html], { type: 'text/html' }),
      'image/png': new Blob([png], { type: 'image/png' }),
    })]);
    // Un incolla nello stesso istante della copia arriva a volte vuoto dal sistema: chi usa Filo non ci riesce.
    await new Promise((r) => setTimeout(r, 300));
    webContents.getAllWebContents().find((w) => w.getURL() === d.url).paste();
  }, { ...forme, url: page.url() });
};

const conFilo = (page) => page.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1');
const CASELLE = {
  segnalazione: async ({ openTab }) => {
    const page = await openTab('filo://security/');
    await conFilo(page);
    await page.evaluate(() => window.SN_FEEDBACK_UI.open());
    return { page, casella: page.locator('.sn-fb-text'), allegati: page.locator('.sn-fb-thumb') };
  },
  home: async ({ openTab }) => {
    const page = await openTab('filo://newtab/');
    await conFilo(page);
    return { page, casella: page.locator('#input'), allegati: page.locator('#imgPreviews .dash-img-preview img') };
  },
  Aiuto: async ({ openTab }) => {
    const page = await openTab('filo://security/');
    await conFilo(page);
    await page.evaluate(() => window.SN_SIDEBAR.open());
    return { page, casella: page.locator('.sn-sidebar-input textarea'), quanti: () => page.evaluate(() => window.__filoSidebarTest.allegati().length) };
  },
  Gestione: async ({ app, openTab }) => {
    await mainFinto(app, { feedbacks: PRATICHE, riferimenti: RIFERIMENTI, domande: [domanda(52, { titolo: 'Colore del bordo' })] });
    const page = await openTab(MANAGE);
    await aspettaAvvio(page);
    await page.evaluate(() => {
      window.SN_FEEDBACK.uploadAttachment = async (file, name) => ({ kind: 'img', url: 'https://firebasestorage.googleapis.com/v0/b/x/o/1', name, type: file.type });
    });
    await apriScheda(page, 'domande');
    const d = page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-52"]');
    return { page, casella: d.locator('.mg-dq-testo'), allegati: d.locator('.mg-dq-allegato') };
  },
};

for (const [nome, apri] of Object.entries(CASELLE)) {
  test(`${nome}: le celle incollate restano testo, l'immagine copiata si allega senza il suo indirizzo`, async ({ app, openTab }) => {
    // Nell'Aiuto le anteprime stanno in un'ombra chiusa: le conta lui.
    const { page, casella, allegati, quanti = () => allegati.count() } = await apri({ app, openTab });
    await casella.click();
    await casella.pressSequentially('guarda qui: ');
    await incolla(app, page, { testo: 'mele\t3', html: '<table><tr><td>mele</td><td>3</td></tr></table>' });
    await expect(casella).toHaveValue('guarda qui: mele\t3');
    expect(await quanti()).toBe(0);

    const foto = 'https://esempio.test/gatto.png';
    await casella.click();
    await incolla(app, page, { testo: foto, html: `<img src="${foto}" alt="un gatto">` });
    await expect.poll(quanti).toBe(1);
    await expect(casella).toHaveValue('guarda qui: mele\t3');
  });
}
