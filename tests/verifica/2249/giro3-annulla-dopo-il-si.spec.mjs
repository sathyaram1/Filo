// #2249, dopo il riallineamento: il pezzo «annulla» che nella prova del lavoro resta dopo la riga rossa.
import { test, expect } from '../../fixtures/electron.mjs';
import { GESTIONE } from '../../helpers/gestione.mjs';
import { serverDiGestione, entraOwner } from '../../helpers/gestioneServer.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

let s;
test.beforeAll(async () => { s = await serverDiGestione(); });
test.afterAll(async () => { await s.chiudi(); });
test.beforeEach(() => { s.azzera({ 'config/credits': { limiteSettimanaleUsd: 11, postiMassimi: 25 } }); });

for (const [frase, giri] of [['mettilo a 15', 2], ['anzi sì, mettilo a 15', 3]]) {
  test(`«${frase}»: il sì scrive, una risposta sola, annulla rimette`, async ({ app, shell, openTab }) => {
    test.setTimeout(90_000);
    const page = await home(app);
    await entraOwner(app, s.base);
    const gestione = await openTab(`${GESTIONE}#utenti`);
    await expect(gestione.locator('#knob-limiteSettimanaleUsd')).toHaveValue('11', { timeout: 15_000 });
    await shell.locator('.tab').first().click();
    const imposta = { toolCalls: [{ id: 'g2', name: 'impostazioni', arguments: JSON.stringify({ azione: 'gestione_imposta', chiave: 'limiteSettimanaleUsd', valore: 15 }) }] };
    const testi = giri === 3 ? [{ text: 'Aspetto il tuo OK.' }, { text: 'Fatto, 15 $.' }] : [{ text: 'Fatto, 15 $.' }];
    await modelloFinto(app, [imposta, ...testi]);
    await chiedi(page, frase);
    await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('15 $');
    await page.waitForTimeout(1500);
    console.log(`[misura] «${frase}»: chiamate prima del sì`, (await chiamateAlModello(app)).length);
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto, 15 $.' })).toBeVisible({ timeout: 10_000 });
    expect(s.patch[0]).toEqual({ doc: 'config/credits', valori: { limiteSettimanaleUsd: 15 } });
    console.log('[misura] chiamate in tutto', (await chiamateAlModello(app)).length, await page.locator('.dash-bubble-filo').allInnerTexts());
    await page.screenshot({ path: `tests/.shots/2249-${giri}.png` });

    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    await modelloFinto(app, [{ toolCalls: [{ id: 'u1', name: 'filo', arguments: '{"azione":"annulla"}' }] }, { text: 'Rimesso a 11 $.' }]);
    await chiedi(page, 'annulla');
    await page.locator('.dash-action-btn', { hasText: 'Rimettere com\'era' }).click({ timeout: 15_000 });
    await expect.poll(() => confirmText(page), { timeout: 5_000 }).toMatch(/Gestione, Limite settimanale:[\s\S]*11 \$[\s\S]*15 \$/);
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect(gestione.locator('#knob-limiteSettimanaleUsd')).toHaveValue('11', { timeout: 10_000 });
    expect(s.patch[1].valori).toEqual({ limiteSettimanaleUsd: 11 });
  });
}
