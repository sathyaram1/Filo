import { test } from '../../fixtures/electron.mjs';
import { scegli, aspettaMenu, aspettaGriglia } from '../../helpers/menuLinguetta.mjs';

for (let k = 0; k < 10; k++) {
  test(`aspettando ${k}`, async ({ app, shell, openTab, testServer }) => {
    await openTab(testServer.html('<title>SITO</title><h1>x</h1>'));
    await shell.locator('#tab-new').click();
    for (const nome of ['Nuova scheda', 'Barra laterale']) {
      const t = Date.now();
      await shell.locator('.tab-drag-spacer').click({ button: 'right' });
      await aspettaGriglia(app, [nome]).catch(() => aspettaMenu(app, (v) => v.some((x) => x.testo.includes(nome))));
      console.log('MENU', nome, Date.now() - t);
      await scegli(app, nome);
      await shell.waitForTimeout(500);
    }
  });
}
