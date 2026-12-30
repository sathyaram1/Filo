// #3917 giro 2, r1: dopo un'azione riuscita su una pratica («→ Fila», «Archivia»…), «Fidato e in coda» su un'altra non
// fa niente e non lo dice, finché la pagina non si ricarica.
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, chiede, utente, gesti } from './_gestione.mjs';

const MANAGE = 'filo://manage/manage.html';

for (const [nome, tasto] of [['Archivia', 'button[data-action-key="archive"]'], ['→ Fila', '#mgAcceptBtn']]) {
  test(`r1 dopo «${nome}» su una pratica, «Fidato e in coda» funziona sulla prossima`, async ({ openTab }) => {
    const page = await openTab(MANAGE);
    await apri(page, [utente('prima'), chiede('dopo')]);
    await page.evaluate(() => window.__mgTest.openDetail('prima'));
    await page.locator('#mgActionsRow').locator(tasto).click();
    await expect(page.locator('.mg-item[data-id="prima"]')).toHaveCount(0);
    await page.locator('.mg-item[data-id="dopo"]').click();
    await page.locator('#mgFidatoInCodaBtn').click();
    await expect(page.locator('#mgToast')).toContainText('è fidato, ed è nella Fila');
    expect(await gesti(page)).toContain('fiducia_segna:dopo');
  });
}
