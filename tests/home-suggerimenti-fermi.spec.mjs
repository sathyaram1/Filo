// #2939: la carta dei suggerimenti della home aperta resta ferma quando Filo dice «è cambiato se posso rispondere»:
// niente passaggio da «…», niente carta rifatta. #2949: un cambio che non tocca la prontezza non lo dice affatto.
import { test, expect } from './fixtures/electron.mjs';

const CARTA = '#tieni .dash-carta[data-tipo="suggerimenti"]';

// Senza un modello i suggerimenti della home sono le pagine salvate per dopo.
const salva = (app, url, title) => app.evaluate((_e, p) => globalThis.SN_SAVED_PAGES.save(p), { url, title });

async function homeConSuggerimento(app, openTab) {
  await salva(app, 'https://tesi.test/', 'Riprendi la tesi');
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
  await rispostaDellaHomeArrivata(home);
  // Il primo cambio dopo l'avvio, e la prontezza è quella di prima: nessun annuncio, la home non rilegge niente.
  expect(await home.evaluate(() => window.__pronti), 'il tema non annuncia una prontezza cambiata').toBe(0);
  await cartaFerma(home);
  await home.locator(CARTA).screenshot({ path: 'tests/.shots/2939-suggerimenti-dopo-il-tema.png' });
});

const annunciaPronto = (app, ready = true) => app.evaluate((_e, pronto) => {
  const rq = process.mainModule.require;
  rq(rq('node:path').join(process.cwd(), 'src/main/services/handlers.js'))
    .broadcastToTabs({ type: globalThis.SN_MSG.MSG.FILO_READY_CHANGED, ready: pronto });
}, ready);

test('Filo che diventa pronto con la home aperta: i suggerimenti uguali restano, quelli nuovi arrivano senza «…»', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const home = await homeConSuggerimento(app, openTab);
  const annuncia = () => annunciaPronto(app);
  await annuncia();
  await expect.poll(() => home.evaluate(() => window.__pronti)).toBe(1);
  await rispostaDellaHomeArrivata(home);
  await cartaFerma(home);

  // Con suggerimenti diversi la carta mostra i nuovi, sempre senza passare da «…».
  await salva(app, 'https://tesi.test/due', 'Rileggi il capitolo due');
  await annuncia();
  await expect(home.locator(`${CARTA} .dash-carta-voce`, { hasText: 'Rileggi il capitolo due' })).toBeVisible({ timeout: 10_000 });
  await expect(home.locator(`${CARTA} .dash-carta-voce`, { hasText: 'Riprendi la tesi' })).toBeVisible();
  expect(await home.evaluate(() => window.__stati)).not.toContain('…');
});

// #2939.1: l'annuncio di prontezza passa dalla stessa strada della home che torna davanti, che a una richiesta
// fallita lascia la carta com'era invece di svuotarla.
test('una prontezza cambiata con la richiesta dei suggerimenti in errore lascia la carta com\'era', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const home = await homeConSuggerimento(app, openTab);
  await app.evaluate(() => {
    const mem = globalThis.SN_FILO_MEMORY;
    globalThis.__gcVero = mem.gcTimers;
    globalThis.__richiesteFallite = 0;
    mem.gcTimers = async () => { globalThis.__richiesteFallite += 1; throw new Error('guasto interno di prova'); };
  });
  try {
    for (const pronto of [true, false]) {
      const prima = await app.evaluate(() => globalThis.__richiesteFallite);
      await annunciaPronto(app, pronto);
      await expect.poll(() => app.evaluate(() => globalThis.__richiesteFallite)).toBeGreaterThan(prima);
      await rispostaDellaHomeArrivata(home);
      await cartaFerma(home);
    }
    expect(await home.evaluate(() => window.__pronti)).toBe(2);
  } finally {
    await app.evaluate(() => { globalThis.SN_FILO_MEMORY.gcTimers = globalThis.__gcVero; });
  }
});
