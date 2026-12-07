// #2939: la carta dei suggerimenti della home aperta resta ferma quando Filo dice «è cambiato se posso rispondere»
// (il primo cambio d'impostazioni dopo l'avvio lo dice sempre): niente passaggio da «…», niente carta rifatta.
import { test, expect } from './fixtures/electron.mjs';

const CARTA = '#tieni .dash-carta[data-tipo="suggerimenti"]';

async function homeConSuggerimento(app, openTab) {
  await app.evaluate(async () => {
    await globalThis.SN_FILO_MEMORY.setDashboardCache({
      message: '',
      suggestions: [{ icon: 'web', text: 'Riprendi la tesi', action: { type: 'NAVIGA', url: 'https://tesi.test/' }, importance: 3 }],
    });
  });
  const home = await openTab('filo://newtab/');
  await expect(home.locator(`${CARTA} .dash-carta-voce`, { hasText: 'Riprendi la tesi' })).toBeVisible({ timeout: 15_000 });
  // Da qui si annota ogni carta dei suggerimenti tolta e ogni stato che la carta mostra.
  await home.evaluate((sel) => {
    window.__carta = document.querySelector(sel);
    window.__tolte = 0;
    window.__stati = [];
    window.__pronti = 0;
    new MutationObserver((giri) => {
      for (const g of giri) for (const n of g.removedNodes) if (n.matches && n.matches('.dash-carta[data-tipo="suggerimenti"]')) window.__tolte += 1;
      const st = document.querySelector(`${sel} .dash-carta-stato`);
      if (st) window.__stati.push(st.textContent);
    }).observe(document.getElementById('tieni'), { childList: true, subtree: true, characterData: true });
    chrome.runtime.onMessage.addListener((m) => { if (m && m.type === window.SN_MSG.MSG.FILO_READY_CHANGED) window.__pronti += 1; });
  }, CARTA);
  return home;
}

// La home ha già chiesto i suoi suggerimenti al main quando ne arriva una risposta chiesta dopo dalla stessa pagina.
async function rispostaDellaHomeArrivata(home) {
  for (let i = 0; i < 2; i += 1) {
    await home.evaluate(() => new Promise((ok) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.FILO_GENERATE_DASHBOARD }, ok)));
  }
  await home.waitForTimeout(400);
}

async function cartaFerma(home) {
  const visto = await home.evaluate((sel) => ({
    stessa: document.querySelector(sel) === window.__carta && window.__carta.isConnected,
    tolte: window.__tolte,
    stati: window.__stati,
  }), CARTA);
  expect(visto.tolte, 'la carta dei suggerimenti non si rifà').toBe(0);
  expect(visto.stessa, 'è la stessa carta di prima, ancora a schermo').toBe(true);
  expect(visto.stati, 'la carta non passa da «…»').not.toContain('…');
  await expect(home.locator(`${CARTA} .dash-carta-voce`, { hasText: 'Riprendi la tesi' })).toBeVisible();
}

test('cambiato il tema dalla home aperta, la carta dei suggerimenti resta quella e si può fotografare subito', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const home = await homeConSuggerimento(app, openTab);
  await home.evaluate(() => new Promise((ok) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }, ok)));
  await expect(home.locator('html')).toHaveAttribute('data-sn-theme', 'dark');
  await expect.poll(() => home.evaluate(() => window.__pronti), { message: 'il primo cambio dopo l\'avvio annuncia la prontezza' }).toBeGreaterThan(0);
  await rispostaDellaHomeArrivata(home);
  await cartaFerma(home);
  await home.locator(CARTA).screenshot({ path: 'tests/.shots/2939-suggerimenti-dopo-il-tema.png' });
});

test('Filo che diventa pronto con la home aperta: i suggerimenti uguali restano, quelli nuovi arrivano senza «…»', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const home = await homeConSuggerimento(app, openTab);
  const annuncia = () => app.evaluate(() => {
    const rq = process.mainModule.require;
    rq(rq('node:path').join(process.cwd(), 'src/main/services/handlers.js'))
      .broadcastToTabs({ type: globalThis.SN_MSG.MSG.FILO_READY_CHANGED, ready: true });
  });
  await annuncia();
  await expect.poll(() => home.evaluate(() => window.__pronti)).toBe(1);
  await rispostaDellaHomeArrivata(home);
  await cartaFerma(home);

  // Con suggerimenti diversi la carta mostra i nuovi, sempre senza passare dal vuoto.
  await app.evaluate(async () => {
    await globalThis.SN_FILO_MEMORY.setDashboardCache({
      message: '',
      suggestions: [{ icon: 'web', text: 'Rileggi il capitolo due', action: { type: 'NAVIGA', url: 'https://tesi.test/due' }, importance: 3 }],
    });
  });
  await annuncia();
  await expect(home.locator(`${CARTA} .dash-carta-voce`, { hasText: 'Rileggi il capitolo due' })).toBeVisible({ timeout: 10_000 });
  await expect(home.locator(`${CARTA} .dash-carta-voce`, { hasText: 'Riprendi la tesi' })).toHaveCount(0);
  expect(await home.evaluate(() => window.__stati)).not.toContain('…');
});
