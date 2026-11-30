// Verifica #2786 giro 1 (esplorazione): il lucchetto su una scheda non attiva, il trascinamento che parte dal
// lucchetto, e le X dei pannelli di destra della home in tema chiaro e scuro, col campo pieno e da tastiera.
import { test, expect } from '../../fixtures/electron.mjs';
import { join, resolve, dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { apriEAspetta } from '../../helpers/menuLinguetta.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOTS = join(ROOT, 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });

const stato = (shell) => shell.evaluate(async () => {
  const s = await window.filoShell.tabs.snapshot();
  return { activeId: s.activeId, tabs: s.tabs.map((t) => ({ id: t.id, url: t.url, bloccata: !!t.bloccata })) };
});

test('lucchetto su una scheda non attiva: il clic la sblocca senza chiuderla; un trascinamento che parte dal lucchetto non la sblocca', async ({ app, shell, testServer }) => {
  const a = await apriEAspetta(app, testServer.html('<title>Prima</title><p>prima'));
  const b = await apriEAspetta(app, testServer.html('<title>Seconda</title><p>seconda'));
  await shell.evaluate((id) => window.filoShell.tabs.blocca(id, true), a);
  await expect.poll(async () => (await stato(shell)).tabs.find((t) => t.id === a)?.bloccata).toBe(true);
  await shell.evaluate((id) => window.filoShell.tabs.activate(id), b);
  await expect.poll(async () => (await stato(shell)).activeId).toBe(b);

  const linguetta = shell.locator(`.tab[data-id="${a}"]`);
  const lucchetto = linguetta.locator('.close.bloccata');
  await expect(lucchetto).toBeVisible();
  await shell.screenshot({ path: join(SHOTS, '2786-lucchetto-non-attiva.png') });

  // Trascinata partendo dal lucchetto e lasciata lontano: è uno spostamento, non un clic sul lucchetto.
  const r = await lucchetto.boundingBox();
  await shell.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await shell.mouse.down();
  await shell.mouse.move(r.x + r.width / 2 + 40, r.y + r.height / 2, { steps: 6 });
  await shell.mouse.move(r.x + r.width / 2 + 120, r.y + r.height / 2, { steps: 6 });
  await shell.mouse.up();
  await new Promise((res) => setTimeout(res, 600));
  expect((await stato(shell)).tabs.find((t) => t.id === a)?.bloccata, 'trascinata, resta bloccata').toBe(true);

  await linguetta.locator('.close.bloccata').click();
  await expect.poll(async () => (await stato(shell)).tabs.find((t) => t.id === a)?.bloccata, { timeout: 8_000 }).toBe(false);
  const dopo = await stato(shell);
  expect(dopo.tabs.some((t) => t.id === a), 'sbloccata, non chiusa').toBe(true);
  await shell.screenshot({ path: join(SHOTS, '2786-lucchetto-sbloccata.png') });
});

test('le X dei pannelli di destra: in tema scuro, col campo pieno, e da tastiera', async ({ app }) => {
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });

  await page.evaluate(() => { document.documentElement.dataset.snTheme = 'dark'; });
  await page.locator('#altro .dash-altro-app[data-tasto="1"][data-id="cerca"]').click();
  await expect(page.locator('#cercaFilo')).toBeVisible();
  await page.keyboard.type('una ricerca molto lunga che non trova niente di niente nel filo 🧵 <b>x</b>');
  await expect(page.locator('#cercaFilo .dash-pannello-x')).toBeVisible();
  await page.screenshot({ path: join(SHOTS, '2786-ricerca-x-scura.png') });
  const rx = await page.locator('#cercaFilo .dash-pannello-x').boundingBox();
  const vp = page.viewportSize() || await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  expect(rx.x + rx.width, 'la X dentro la finestra').toBeLessThanOrEqual(vp.width);

  // Da tastiera: dal campo, Tab arriva alla X (o ai risultati e poi alla X) e Invio chiude.
  let arrivato = false;
  for (let i = 0; i < 6 && !arrivato; i++) {
    await page.keyboard.press('Tab');
    arrivato = await page.evaluate(() => !!document.activeElement && document.activeElement.classList.contains('dash-pannello-x'));
  }
  expect(arrivato, 'la X della ricerca si raggiunge con Tab').toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.locator('#cercaFilo')).toBeHidden();
  await expect(page.locator('#altro')).toBeVisible();

  // Riaperta: si riparte da un campo vuoto o dalla ricerca di prima, ma senza risultati vecchi aperti a metà.
  await page.locator('#altro .dash-altro-app[data-tasto="1"][data-id="cerca"]').click();
  await expect(page.locator('#cercaFilo')).toBeVisible();
  await page.screenshot({ path: join(SHOTS, '2786-ricerca-riaperta.png') });
  await page.locator('#cercaFilo .dash-pannello-x').click();
  await expect(page.locator('#cercaFilo')).toBeHidden();

  await page.locator('#altroPiu').click();
  await expect(page.locator('#altroFuori')).toBeVisible();
  await page.screenshot({ path: join(SHOTS, '2786-piu-x-scura.png') });
  await page.evaluate(() => { document.documentElement.dataset.snTheme = 'light'; });
  await page.screenshot({ path: join(SHOTS, '2786-piu-x-chiara.png') });
  await page.locator('#altroFuori .dash-pannello-x').click();
  await expect(page.locator('#altroFuori')).toBeHidden();
});
