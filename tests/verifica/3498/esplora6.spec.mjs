import { join } from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { test as base, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { SHOTS, cerca, strumento, servizi, token, spia, esiti, miniature } from './servizi.mjs';

const FOTO = cartellaTemporanea('filo-foto-c-');
const test = base.extend({ envInPiu: [{ FILO_IMMAGINI_DIR: FOTO }, { option: true }] });
const VERA = join(process.cwd(), 'giochi', 'scacchissimi', 'tutorial', 'insetti.jpg');
mkdirSync(FOTO, { recursive: true });
for (let i = 0; i < 20; i++) copyFileSync(VERA, join(FOTO, `IMG_${i}.jpg`));
copyFileSync(VERA, join(FOTO, 'gatto.jpg'));
test.afterAll(() => togliCartella(FOTO));
const foto = () => strumento('file', { azione: 'foto', cosa: 'il gatto', parole: ['gatto'], sfondo: 'metti' });

for (const liv of ['conservativo', 'default', 'automatico']) {
  test(`B ${liv} seconda richiesta`, async ({ app }) => {
    test.setTimeout(120_000);
    const h = await home(app);
    await livelloAutonomia(app, 'automatico');
    await servizi(app, [foto(), { text: 'Auto.' }]);
    await chiedi(h, 'metti come sfondo il gatto');
    await expect(h.locator('.dash-bubble-filo', { hasText: 'Auto.' }).last()).toBeVisible({ timeout: 60_000 });
    await livelloAutonomia(app, liv);
    await servizi(app, [foto(), { text: 'Seconda.' }]);
    await chiedi(h, 'metti come sfondo il gatto bis');
    await h.waitForTimeout(6000);
    await h.screenshot({ path: join(SHOTS, `v3498-seconda-${liv}.png`) });
    console.log('SECONDA', liv, 'CONFERMA', await confirmText(h), 'guardate', (await spia(app, '__guardate')).length, 'BOLLE', JSON.stringify((await h.locator('#bubbles').innerText()).slice(-300)), 'HTML', (await h.locator('#bubbles').evaluate((e) => e.lastElementChild.outerHTML)).slice(0, 1800));
  });
}
for (const liv of ['conservativo', 'default']) {
  test(`${liv}: chiede prima`, async ({ app }) => {
    const h = await home(app);
    await livelloAutonomia(app, liv);
    await servizi(app, [foto(), { text: 'Cons.' }]);
    await chiedi(h, 'metti come sfondo il gatto');
    await h.waitForTimeout(8000);
    console.log(liv, 'CONFERMA', await confirmText(h), 'guardate', (await spia(app, '__guardate')).length, 'ESITI', JSON.stringify(await esiti(app)), 'BOLLE', (await h.locator('#bubbles').innerText()).slice(-500));
  });
}
test('dopo automatico passo a conservativo', async ({ app }) => {
  test.setTimeout(120_000);
  const h = await home(app);
  await livelloAutonomia(app, 'automatico');
  await servizi(app, [foto(), { text: 'Auto.' }]);
  await chiedi(h, 'metti come sfondo il gatto');
  await expect(h.locator('.dash-bubble-filo', { hasText: 'Auto.' }).last()).toBeVisible({ timeout: 60_000 });
  await livelloAutonomia(app, 'conservativo');
  await servizi(app, [foto(), { text: 'Cons.' }]);
  await chiedi(h, 'metti come sfondo il gatto bis');
  await h.waitForTimeout(8000);
  console.log('AUTO>CONS CONFERMA', await confirmText(h), 'guardate', (await spia(app, '__guardate')).length, 'ESITI', JSON.stringify(await esiti(app)), 'BOLLE', (await h.locator('#bubbles').innerText()).slice(-500));
});
test('dopo OK su «metti la terza»', async ({ app }) => {
  const h = await home(app);
  await servizi(app, [cerca('prato'), { text: 'Messa.' }, strumento('impostazioni', { azione: 'cambia', chiave: 'home.sfondo', valore: 'i3' }), { text: 'Terza.' }]);
  await chiedi(h, 'metti uno sfondo con un prato');
  await expect(miniature(h)).toHaveCount(5, { timeout: 30_000 });
  const prima = await token(app);
  await chiedi(h, 'metti la terza');
  await h.waitForTimeout(5000);
  console.log('CONFERMA', await confirmText(h));
  await h.screenshot({ path: join(SHOTS, 'v3498-terza-conferma.png') });
  if (await confirmText(h)) await clickConfirm(h, 'ok');
  await h.waitForTimeout(3000);
  await h.screenshot({ path: join(SHOTS, 'v3498-terza-dopo.png') });
  console.log('uguale', prima === await token(app), 'BOLLE', (await h.locator('#bubbles').innerText()).slice(-700));
});
