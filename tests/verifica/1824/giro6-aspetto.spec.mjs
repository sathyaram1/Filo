// Verifica #1824 giro 6: la striscia della domanda, chiaro e scuro, per il confronto con main.

import { test, expect } from '../../fixtures/electron.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

const MIC = `<title>Chiamata</title><button id="b" style="position:fixed;left:0;top:0;width:200px;height:60px">mic</button><script>
  document.getElementById('b').onclick = () => navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => {});
</script>`;

test('la striscia della domanda del microfono, chiara e scura', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(MIC));
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1500);
  await shell.screenshot({ path: 'tests/.shots/g6-striscia-chiara.png' });
  await shell.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(500);
  await shell.screenshot({ path: 'tests/.shots/g6-striscia-scura.png' });
});
