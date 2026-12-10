// Verifica #3069, giro 2: nei menu a icone della finestra (linguetta, barra laterale) il puntatore vero che lascia le
// icone richiude la riga «solo al passaggio», e con «sempre» la riga torna a dire la cosa cliccata, come nelle pagine.
import { test, expect } from '../../fixtures/electron.mjs';
import { tastoDestro } from '../../helpers/menuLinguetta.mjs';
import { menuAperto } from '../../helpers/barra.mjs';

const stato = (m) => m.evaluate(() => {
  const n = document.querySelector('.nome');
  const c = document.querySelector('.cella');
  const r = c.getBoundingClientRect();
  const menu = document.querySelector('.menu').getBoundingClientRect();
  return { nome: n.textContent, riposo: n.dataset.riposo, alta: n.getBoundingClientRect().height, cx: r.x + r.width / 2, cy: r.y + r.height / 2,
    fuoriX: Math.max(1, menu.left - 4), fuoriY: Math.max(1, menu.top - 4) };
});

async function apriLinguetta(app, shell) {
  const id = await shell.evaluate(() => [...document.querySelectorAll('.tab')].find((t) => /Notizie/.test(t.textContent))?.getAttribute('data-id'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  const m = await menuAperto(app);
  expect(m, 'il menu della linguetta non si è aperto').toBeTruthy();
  await m.waitForFunction(() => document.querySelector('.cella'));
  await m.waitForTimeout(300);
  return m;
}

test('r1 «solo al passaggio»: uscito il puntatore dalle icone, la riga del menu della linguetta si richiude', async ({ app, shell, testServer, openTab }) => {
  await testServer.openReady(openTab, '<!doctype html><title>Notizie del giorno</title><body style="height:900px"><p>x</p></body>');
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { nome: 'passaggio' } }));
  const m = await apriLinguetta(app, shell);
  const prima = await stato(m);
  expect(prima.alta).toBe(0);
  await m.mouse.move(prima.cx, prima.cy);
  await expect.poll(async () => (await stato(m)).alta).toBeGreaterThan(0);
  // Il puntatore lascia le icone: prima sul bordo vuoto della finestra, poi fuori.
  await m.mouse.move(prima.fuoriX, prima.fuoriY);
  await m.mouse.move(-40, -40);
  await m.screenshot({ path: 'tests/.shots/v3069g2-linguetta-uscita.png' });
  await expect.poll(async () => (await stato(m)).alta, { timeout: 3000, message: 'la riga resta aperta dopo l\'uscita dalle icone' }).toBe(0);
});

test('r1 «sempre»: uscito il puntatore dalle icone, la riga del menu della linguetta torna a dire la scheda', async ({ app, shell, testServer, openTab }) => {
  await testServer.openReady(openTab, '<!doctype html><title>Notizie del giorno</title><body style="height:900px"><p>x</p></body>');
  const m = await apriLinguetta(app, shell);
  const prima = await stato(m);
  expect(prima.nome).toBe('Notizie del giorno');
  await m.mouse.move(prima.cx, prima.cy);
  await expect.poll(async () => (await stato(m)).nome).not.toBe('Notizie del giorno');
  await m.mouse.move(prima.fuoriX, prima.fuoriY);
  await m.mouse.move(-40, -40);
  await expect.poll(async () => (await stato(m)).nome, { timeout: 3000, message: 'la riga resta sul nome dell\'ultima icona' }).toBe('Notizie del giorno');
});
