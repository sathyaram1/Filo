// #4308, giro 1 — un testo scritto nell'Editor Filo lo conserva e torna: non deve fermare il riavvio da solo, né comparire
// fra ciò che si perde.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { windowsFinto, pc, fermoDaDueOre } from './finto.mjs';

const TESTO = 'Capitolo primo. Nacqui a Cuneo.';
async function editor(app, apri) {
  if (apri) await (await primaFinestra(app)).evaluate((u) => window.filoShell.tabs.open(u), 'filo://editor/editor.html');
  let ed;
  await expect.poll(() => { ed = app.windows().find((w) => w.url().startsWith('filo://editor')); return !!ed; }, { timeout: 15000 }).toBe(true);
  await ed.waitForSelector('#doc');
  await ed.waitForTimeout(1500);
  return ed;
}
async function scritto(app) {
  await homeIntera(app);
  await home(app);
  await windowsFinto(app);
  const ed = await editor(app, true);
  await ed.click('#doc');
  await ed.keyboard.type(TESTO);
  await ed.waitForTimeout(3000); // oltre il salvataggio da solo dell'Editor
}

test('r1 col capitolo nell’Editor e il PC fermo da due ore il riavvio parte', async ({ app }) => {
  test.setTimeout(90_000);
  await scritto(app);
  expect(await fermoDaDueOre(app)).toEqual({ riavvii: 1, perche: '' });
});

test('r1 una frase a metà nella casella della home torna dopo il riavvio', async () => {
  test.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-riavvio-');
  const lancia = () => electron.launch({ args: [...argomentiScala, '.'], env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
  let app = await lancia();
  try {
    await homeIntera(app);
    const casa = await home(app);
    await windowsFinto(app);
    await casa.locator('#input').click();
    await casa.keyboard.type('domani ricordami di');
    await casa.waitForTimeout(1500);
    await app.evaluate(async () => { const R = globalThis.SN_RIAVVIO_PC_MAIN; await R.chiedi(); await R.conferma(); });
    await expect.poll(() => pc(app, 'riavvii')).toBe(1);
    process.kill(app.process().pid, 'SIGKILL');
    await chiudiApp(app, { tetto: 1000 });
    app = await lancia();
    await expect((await home(app)).locator('#input')).toHaveValue('domani ricordami di');
  } finally { await chiudiApp(app); }
});

test('r1 l’elenco non dice che il testo dell’Editor si perde, e infatti torna', async () => {
  test.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-riavvio-');
  const lancia = () => electron.launch({ args: [...argomentiScala, '.'], env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
  let app = await lancia();
  try {
    await scritto(app);
    const righe = await app.evaluate(async () => {
      const R = globalThis.SN_RIAVVIO_PC_MAIN;
      await R.chiedi();
      const r = R.vista().righe.map((x) => x.testo);
      await R.conferma();
      return r;
    });
    await expect.poll(() => pc(app, 'riavvii')).toBe(1);
    process.kill(app.process().pid, 'SIGKILL');
    await chiudiApp(app, { tetto: 1000 });
    app = await lancia();
    await expect((await editor(app)).locator('#doc')).toHaveText(TESTO);
    expect(righe).toEqual([]);
  } finally { await chiudiApp(app); }
});
