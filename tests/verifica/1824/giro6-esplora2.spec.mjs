// Verifica #1824 giro 6: la domanda rimasta aperta mentre la pagina cambia documento.

import { test, expect } from '../../fixtures/electron.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

const esitiDi = (page) => page.evaluate(() => window.__esiti || []).catch(() => []);
const MIC = (dopo) => `<title>Chiamata</title><button id="b" style="position:fixed;left:0;top:0;width:200px;height:60px">mic</button><script>
  window.__esiti = [];
  document.getElementById('b').onclick = () => {
    navigator.mediaDevices.getUserMedia({ audio: true }).then(
      (s) => { window.__esiti.push('concesso'); s.getTracks().forEach((t) => t.stop()); },
      (e) => window.__esiti.push('negato:' + e.name));
    ${dopo ? `setTimeout(() => { location.href = '${dopo}'; }, 300);` : ''}
  };
</script>`;

test.beforeEach(async ({ app, shell }) => {
  expect(shell).toBeTruthy();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
});

test('la pagina cambia documento con la domanda aperta: la risposta «Solo questa volta» non vale per il documento nuovo', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const seconda = testServer.html(MIC(''));
  const page = await openTab(testServer.html(MIC(seconda)));
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await page.waitForURL(seconda, { timeout: 8000 });
  await page.waitForTimeout(1200);
  const ancora = await barra.isVisible();
  console.log('BARRA dopo navigazione', ancora);
  if (ancora) {
    await barra.getByRole('button', { name: 'Solo questa volta', exact: true }).click();
    await page.waitForTimeout(800);
  }
  await page.mouse.click(40, 30);
  await page.waitForTimeout(2000);
  const esiti = await esitiDi(page);
  console.log('ESITI documento nuovo', JSON.stringify(esiti), 'barra', await barra.isVisible());
  expect(esiti, 'il documento nuovo non riceve il microfono senza domanda').toEqual([]);
});
