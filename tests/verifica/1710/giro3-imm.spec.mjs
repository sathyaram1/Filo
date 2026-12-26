// Verifica #1710, giro 3: copiare un'immagine a cronologia spenta e accesa.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const tipi = (app) => app.evaluate(async ({ clipboard }) => (await clipboard.read()).flatMap((v) => v.types));
const disco = (app) => app.evaluate(async () => (
  await process.mainModule.require(`${process.cwd()}/src/main/services/cronologiaAppunti.js`).leggi()).map((v) => v.type));

for (const tieni of [true, false]) {
  test(`copia immagine, cronologia ${tieni ? 'accesa' : 'spenta'}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ security: { cronologiaAppunti: t } }), tieni);
    const page = await testServer.openReady(openTab, '<body style="padding:60px"><img id="i" width="120" height="120"><br><textarea id="ta" rows="4" cols="40"></textarea><script>const c=document.createElement("canvas");c.width=c.height=64;const x=c.getContext("2d");x.fillStyle="#28a";x.fillRect(0,0,64,64);document.getElementById("i").src=c.toDataURL("image/png")</script>');
    await app.evaluate(({ clipboard }) => clipboard.writeText('prima'));
    await page.locator('#i').click({ button: 'right' });
    await menuDi(page).icona('copy').first().click();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `tests/.shots/v1710g3-imm-${tieni}.png` });
    console.log(tieni, await tipi(app), await disco(app));
    await expect.poll(() => tipi(app)).toContain('image/png');
    expect(await disco(app)).toEqual(tieni ? ['image'] : []);
  });
}
