// Verifica #1819, giro 4 (r1): la pausa riparte solo se la proposta salta di più di 4 px dalla misura prima. Se si
// allarga restando ancorata, o scivola a passi piccoli, arriva sotto il cursore già pronta da scegliere.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';

const EMAIL = 'chi-usa-filo@example.com';
async function accountFinto(app) {
  await app.evaluate((_e, email) => {
    const M = process.getBuiltinModule('module');
    const ga = M._cache[Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x))].exports;
    ga.isSignedIn = () => true;
    ga.getProfile = () => ({ email, name: 'Chi Usa Filo', picture: '' });
  }, EMAIL);
}
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const p = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.propostaEmail;
  return { mostrata: !!p.mostrata, b: p.vista ? p.vista.getBounds() : { x: 0, width: 0 } };
});
const vistaProposta = (app) => aspettaFinestra(app, (w) => w.url() === 'filo://shell/proposta-email.html', 'la vista della proposta non è nata');

const PAGINA = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff">
  <input type="email" id="e" placeholder="La tua email" style="position:absolute;left:40px;top:36px;width:200px;height:30px;box-sizing:border-box">
  <button id="b" style="position:absolute;left:560px;top:66px;width:200px;height:44px">Continua</button></body>`;

async function apri(app, openTab, testServer) {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, PAGINA);
  await page.click('#e');
  await expect.poll(async () => (await stato(app)).mostrata, { timeout: 8000 }).toBe(true);
  const vista = await vistaProposta(app);
  await page.waitForTimeout(700);
  return { page, vista };
}

test('r1 il campo si allarga quando il cursore arriva sul pulsante: la proposta appena arrivata lì non si sceglie', async ({ app, openTab, testServer }) => {
  const { page, vista } = await apri(app, openTab, testServer);
  await page.evaluate(() => document.getElementById('b').addEventListener('mousemove', () => {
    document.getElementById('e').style.width = '760px';
    window.dispatchEvent(new Event('resize'));
  }, { once: true }));
  await page.mouse.move(600, 85);
  await page.mouse.move(640, 88);
  await expect.poll(async () => (await stato(app)).b.width, { timeout: 3000, intervals: [10] }).toBeGreaterThan(700);
  await vista.click('#voce', { position: { x: 600, y: 10 }, timeout: 2000 });
  await page.waitForTimeout(300);
  expect(await page.inputValue('#e'), 'scelta dal clic arrivato appena la proposta ha coperto il pulsante').toBe('');
});

test('r1 il campo scivola a passi piccoli: la proposta in movimento non si sceglie', async ({ app, openTab, testServer }) => {
  const { page, vista } = await apri(app, openTab, testServer);
  // Avanti e indietro senza mai fermarsi: a ogni disegno 1,5 px.
  await page.evaluate(() => {
    const e = document.getElementById('e');
    let x = 40; let v = 1.5;
    const passo = () => {
      x += v;
      if (x > 900 || x < 40) v = -v;
      e.style.left = `${x}px`;
      window.dispatchEvent(new Event('resize'));
      requestAnimationFrame(passo);
    };
    passo();
  });
  await expect.poll(async () => (await stato(app)).b.x, { timeout: 15_000, intervals: [50] }).toBeGreaterThan(300);
  await vista.click('#voce', { timeout: 2000 });
  await page.waitForTimeout(300);
  expect(await page.inputValue('#e'), 'scelta mentre la proposta si muoveva').toBe('');
});
