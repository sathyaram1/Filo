// #4308, giro 2 — ciò che torna e ciò che la carta dice: testi delle pagine di Filo, finestre private di Chrome, nomi lunghi.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { windowsFinto, pc, giro, carta, dopo, fermoDaDueOre } from './finto.mjs';

const TESTO = 'una domanda lasciata a metà';
async function pagina(app, url) {
  let p;
  await expect.poll(() => { p = app.windows().find((w) => w.url().startsWith(url)); return !!p; }, { timeout: 15000 }).toBe(true);
  await p.waitForLoadState('domcontentloaded');
  return p;
}
async function scrivi(app, url, sel) {
  await (await primaFinestra(app)).evaluate((u) => window.filoShell.tabs.open(u), url);
  const p = await pagina(app, url);
  await p.waitForTimeout(1000);
  await p.locator(sel).click();
  await p.keyboard.type(TESTO);
  await p.waitForTimeout(1500);
}

test('r5 una domanda a metà nella Chat pura, che Filo conserva, non ferma il riavvio da solo', async ({ app }) => {
  await homeIntera(app);
  await home(app);
  await windowsFinto(app);
  await scrivi(app, 'filo://chatpura/chatpura.html', '#domanda');
  expect(await fermoDaDueOre(app)).toEqual({ riavvii: 1, perche: '' });
});

test('r5 un testo appena scritto nei Ricorrenti, che l’elenco non dà per perso, torna dopo il riavvio', async () => {
  test.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-riavvio-');
  const lancia = () => electron.launch({ args: [...argomentiScala, '.'], env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
  const url = 'filo://ricorrenti/ricorrenti.html';
  let app = await lancia();
  try {
    await homeIntera(app);
    await home(app);
    await windowsFinto(app);
    await scrivi(app, url, '#detto');
    const persi = await app.evaluate(async () => { const R = globalThis.SN_RIAVVIO_PC_MAIN; await R.chiedi({ conferma: true }); const r = R.vista().righe.length; await R.conferma(); return r; });
    await expect.poll(() => pc(app, 'riavvii')).toBe(1);
    process.kill(app.process().pid, 'SIGKILL');
    await chiudiApp(app, { tetto: 1000 });
    app = await lancia();
    const p = await pagina(app, url);
    await p.waitForTimeout(1500);
    expect([persi, await p.locator('#detto').inputValue()]).toEqual([0, TESTO]);
  } finally { await chiudiApp(app); }
});

test('r7 una finestra in incognito di Chrome non torna: l’elenco lo dice, e la riga non dice «È tutto come prima»', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await app.evaluate(async () => {
    const g = globalThis.__pc;
    g.finestre = [g.f('chrome', 21, 'Banca - Google Chrome', { nome: 'Google Chrome' }), g.f('chrome', 21, 'Viaggio - Google Chrome (in incognito)', { h: 'h22', nome: 'Google Chrome' })];
    const R = globalThis.SN_RIAVVIO_PC_MAIN;
    await R.giro();
    await R.chiedi();
    await R.conferma();
  });
  await expect.poll(() => pc(app, 'riavvii')).toBe(1);
  await dopo(app);
  await expect(carta(casa)).toContainText('riavviato');
  await expect(carta(casa)).not.toContainText('È tutto come prima');
});

test('r8 il nome di un programma tagliato nell’elenco si legge intero al passaggio', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await app.evaluate(() => {
    const g = globalThis.__pc;
    g.finestre = ['Adobe Photoshop 2026', 'Microsoft Excel', 'Visual Studio Code', 'Microsoft Word', 'LibreOffice Calc'].map((n, i) => g.f(n, 20 + i, i === 1 ? 'Bilancio consuntivo 2026 definitivo.xlsx - Excel' : `Senza nome ${i}`));
    g.recenti = ['C:\\L\\Bilancio consuntivo 2026 definitivo.xlsx'];
  });
  await giro(app);
  await carta(casa).getByRole('button', { name: 'Riavvia adesso' }).click();
  await expect(carta(casa).locator('.dash-carta-voce')).toHaveCount(5);
  await casa.screenshot({ path: 'tests/.shots/v2-nomi.png' });
  const muti = await carta(casa).locator('.dash-carta-voce').evaluateAll((v) => v.filter((b) => { const t = b.querySelector('.dash-carta-voce-testo'); return t.scrollWidth > t.clientWidth && !(b.title || b.dataset.tip || '').includes(t.textContent); }).map((b) => b.textContent));
  expect(muti).toEqual([]);
});
