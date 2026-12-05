// #586.1 (decisione owner D102) — la domanda di permesso ha tre risposte: Consenti, Solo questa volta, Non consentire.
// «Solo questa volta» vale per la pagina aperta in quella scheda; il tasto destro sulla domanda apre il suo riquadro.
// Regole: src/main/services/permessiPagine.js. Dispositivi finti: nessuna periferica vera coinvolta.

import { test, expect } from './fixtures/electron.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

const chiama = (vincoli) => `<title>Chiamata</title><p>chiamata</p><script>
  window.__esiti = [];
  navigator.mediaDevices.getUserMedia(${JSON.stringify(vincoli)}).then(
    (s) => { window.__esiti.push('concesso'); s.getTracks().forEach((t) => t.stop()); },
    (e) => window.__esiti.push('negato:' + e.name));
</script>`;
const MICROFONO = chiama({ audio: true });
const FOTOCAMERA = chiama({ video: true });

const esitiDi = (page) => page.evaluate(() => window.__esiti || []);
const attiva = (shell) => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
const scelteDi = (shell, id) => shell.evaluate(async (i) => (await window.filoShell.tabs.permessi(i)).scelte, id);

// Il menu a comparsa è una finestra a sé: la si trova dal testo.
async function popupCon(app, testo) {
  let trovata = null;
  await expect.poll(async () => {
    for (const w of app.windows()) {
      try { if (await w.evaluate((t) => document.body.textContent.includes(t), testo)) { trovata = w; return true; } } catch (_) {}
    }
    return false;
  }, { timeout: 8000 }).toBe(true);
  return trovata;
}
const premi = (menu, nome) => menu.evaluate((n) => [...document.querySelectorAll('button.item')].find((b) => b.getAttribute('aria-label') === n || b.textContent.trim() === n).click(), nome);

// `shell` c'è perché la finestra esista già.
test.beforeEach(async ({ app, shell }) => {
  expect(shell).toBeTruthy();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
});

test('Solo questa volta dà il microfono alla pagina aperta, non si ricorda, e la pagina ricaricata o un\'altra scheda chiedono di nuovo', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const url = testServer.html(MICROFONO);
  const page = await openTab(url);
  await expect(barra).toBeVisible({ timeout: 10_000 });
  const unaVolta = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(barra.getByRole('button', { name: 'Consenti', exact: true })).toBeVisible();
  await expect(barra.getByRole('button', { name: 'Non consentire', exact: true })).toBeVisible();
  // Si arma come Consenti: un clic arrivato con la domanda appena comparsa non concede.
  await expect(unaVolta).toBeDisabled();
  await shell.screenshot({ path: 'tests/.shots/permesso-solo-questa-volta.png' });
  await expect(unaVolta).toBeEnabled();
  expect(await esitiDi(page), 'la pagina aspetta la risposta').toEqual([]);
  await unaVolta.click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['concesso']);
  await expect(barra).toBeHidden();
  const id = await attiva(shell);
  expect(await scelteDi(shell, id), 'niente fra le scelte del sito').toEqual([]);

  await page.reload();
  await expect(barra).toBeVisible({ timeout: 10_000 });
  expect(await esitiDi(page), 'la pagina ricaricata aspetta di nuovo').toEqual([]);
  await barra.getByRole('button', { name: 'Non consentire', exact: true }).click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['negato:NotAllowedError']);

  // Il no ricordato vale per il sito; un «solo questa volta» dato in un'altra scheda non passa qui.
  const seconda = await openTab(testServer.html(FOTOCAMERA));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await expect(barra).toContainText('vuole usare la fotocamera');
  await expect(unaVolta).toBeEnabled();
  await unaVolta.click();
  await expect.poll(() => esitiDi(seconda), { timeout: 10_000 }).toEqual(['concesso']);
  const terza = await openTab(testServer.html(FOTOCAMERA));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  expect(await esitiDi(terza), 'un\'altra scheda dello stesso sito chiede').toEqual([]);
});

test('il tasto destro sulla domanda apre il suo riquadro: Consenti solo questa volta, i permessi del sito, a cosa serve', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(MICROFONO));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await expect(barra.getByRole('button', { name: 'Solo questa volta', exact: true })).toBeEnabled();
  await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
  const menu = await popupCon(app, 'Il microfono serve per');
  const voci = await menu.evaluate(() => [...document.querySelectorAll('button.item')].map((b) => b.getAttribute('aria-label') || b.textContent.trim()));
  expect(voci).toEqual(expect.arrayContaining(['Consenti solo questa volta', 'Gestisci i permessi di questo sito']));
  await menu.screenshot({ path: 'tests/.shots/permesso-tasto-destro.png' });
  await premi(menu, 'Consenti solo questa volta');
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['concesso']);
  await expect(barra).toBeHidden();
  expect(await scelteDi(shell, await attiva(shell))).toEqual([]);
});

test('la voce del tasto destro non concede mentre i pulsanti della striscia sono spenti dall\'armamento', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(MICROFONO));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
  const menu = await popupCon(app, 'Il microfono serve per');
  // Un clic sulla striscia (una raffica) rispegne i sì per un secondo: la voce del menu in quel secondo non vale.
  const spento = await shell.evaluate(() => {
    const b = document.getElementById('permesso-bar');
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    return b.querySelector('.permesso-una-volta').disabled;
  });
  expect(spento).toBe(true);
  await premi(menu, 'Consenti solo questa volta');
  await page.waitForTimeout(2000);
  expect(await esitiDi(page)).toEqual([]);
  await expect(barra).toBeVisible();
  await barra.getByRole('button', { name: 'Solo questa volta', exact: true }).click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['concesso']);
});

test('«Gestisci i permessi di questo sito» apre Sicurezza sulle scelte di quel sito', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const prima = await openTab(testServer.html(MICROFONO));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await barra.getByRole('button', { name: 'Non consentire', exact: true }).click();
  await expect.poll(() => esitiDi(prima), { timeout: 10_000 }).toEqual(['negato:NotAllowedError']);

  await openTab(testServer.html(FOTOCAMERA));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
  const menu = await popupCon(app, 'La fotocamera serve per');
  await premi(menu, 'Gestisci i permessi di questo sito');
  let sicurezza = null;
  await expect.poll(() => {
    sicurezza = app.windows().find((w) => w.url().startsWith('filo://security/security.html'));
    return Boolean(sicurezza);
  }, { timeout: 10_000 }).toBe(true);
  const sue = sicurezza.locator('#sec-perm-list li.sec-perm-sito');
  await expect(sue).toHaveCount(1, { timeout: 10_000 });
  await expect(sue).toContainText('Microfono: negato');
  await expect(sue).toBeInViewport();
});
