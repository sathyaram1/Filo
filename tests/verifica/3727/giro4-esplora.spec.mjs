// #3727, giro 4 — esplorazione: esce prima della critica.
import { test, expect } from '../../fixtures/electron.mjs';
import { elenco, quanti, ricarica, scrive } from '../../helpers/editorDelSito.mjs';
import { apreEScrive, CAMPI, dopoRicarica, PARTITO, pronta, riquadro, T, TENUTO, valore } from '../../helpers/riquadroCommenti.mjs';

test.describe.configure({ mode: 'parallel', retries: 0 });
const PUBBLICA = '<button id="p">Pubblica</button>';
const acceso = (app, si) => app.evaluate(async (_e, attivo) => {
  const rq = process.mainModule.require;
  const S = rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js'));
  await globalThis.SN_STORAGE.updateSettings({ testoDeiCampi: { attivo } });
  S.impostazioni({ testoDeiCampi: { attivo } });
}, si);

for (const campo of ['editor', 'textarea']) {
  test.describe(campo, () => {
    for (const poi of ['spenta', 'spenta e riaccesa']) {
      test(`d respinto dopo aver ${poi} la funzione: non torna niente sul disco`, async ({ app, openTab, testServer }) => {
        const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `su('p', async () => { const t = leggi(); metti(''); await dorme(4000); await spedisci(t, NO); stato('Non pubblicato'); });`));
        await page.locator('#p').click();
        await expect.poll(() => quanti(app)).toBe(0);
        await acceso(app, false);
        await page.waitForTimeout(500);
        if (poi !== 'spenta') await acceso(app, true);
        await expect(page.locator('#stato')).toHaveText('Non pubblicato', { timeout: 9000 });
        await page.waitForTimeout(1500);
        expect(await elenco(app)).toEqual([]);
      });
    }

    test('o senza rete: svuotato subito, la richiesta non parte: il commento torna dopo la ricarica', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `su('p', async () => { const t = leggi(); metti(''); await dorme(500); await fetch('http://127.0.0.1:45999/x', { method: 'POST', mode: 'no-cors', body: t }).catch(() => {}); stato('Sei fuori rete'); });`));
      await page.locator('#p').click();
      await expect(page.locator('#stato')).toHaveText('Sei fuori rete');
      expect(await dopoRicarica(page, app)).toEqual(TENUTO);
    });

    test('q mandato con Ctrl+Invio, il sito chiude: non ricompare', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `box().addEventListener('keydown', async (e) => { if (e.key !== 'Enter' || !e.ctrlKey) return; e.preventDefault(); const t = leggi(); await spedisci(t); pubblica(t); chiudi(); });`));
      await page.keyboard.press('Control+Enter');
      await expect(page.locator('#mandati li')).toHaveText(T);
      expect(await dopoRicarica(page, app)).toEqual(PARTITO);
    });

    test('r il sito svuota già quando si preme il mouse: mandato, non ricompare', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `document.getElementById('p').addEventListener('mousedown', () => { const t = leggi(); pubblica(t); chiudi(); });`));
      await page.locator('#p').click({ force: true, noWaitAfter: true }).catch(() => {});
      await expect(page.locator('#mandati li')).toHaveText(T);
      expect(await dopoRicarica(page, app)).toEqual(PARTITO);
    });
  });
}

const MODULO = (dopo) => `<!doctype html><html><head><meta charset="utf-8"><title>Contatti</title></head><body style="padding:24px;font-family:sans-serif"><h2>Scrivici</h2>
  <form id="f"><p><input name="nome" aria-label="Nome"></p><p><input name="email" type="email" aria-label="Email"></p><p><textarea name="messaggio" aria-label="Messaggio" style="width:300px;height:80px"></textarea></p><button>Invia</button></form><p id="s"></p>
  <script>const f = document.getElementById('f'); f.onsubmit = async (e) => { e.preventDefault(); await fetch(location.pathname + '?api=1', { method: 'POST', body: new URLSearchParams(new FormData(f)) }); ${dopo}; document.getElementById('s').textContent = 'Grazie, ti risponderemo presto'; };</script></body></html>`;
for (const [come, dopo] of [['nasconde', "f.style.display = 'none'"], ['toglie', 'f.remove()']]) {
  test(`t un modulo di contatto mandato, e il sito ${come} il modulo: tornando i campi sono vuoti`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, MODULO(dopo));
    for (const [n, t] of [['nome', 'Anna Bianchi'], ['email', 'anna@esempio.it'], ['messaggio', 'vorrei un preventivo per la cucina']]) {
      await page.locator(`[name=${n}]`).click();
      await page.keyboard.type(t);
    }
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(3);
    await page.locator('#f button').click();
    await expect(page.locator('#s')).toHaveText('Grazie, ti risponderemo presto');
    await page.waitForTimeout(2500);
    const tenuti = await quanti(app);
    await ricarica(page);
    await page.waitForTimeout(3000);
    expect({ tenuti, campi: await page.evaluate(() => [...document.querySelectorAll('#f input, #f textarea')].map((x) => x.value)) }).toEqual({ tenuti: 0, campi: ['', '', ''] });
  });
}

test('u porta all\'accesso su un altro sito: tornando il commento c\'è', async ({ app, openTab, testServer }) => {
  const accesso = testServer.html('<!doctype html><html><body><h1>Accedi</h1><input name="utente"><input type="password"></body></html>', { pubblico: true });
  const page = await apreEScrive({ app, openTab, testServer }, riquadro('editor', PUBBLICA, `su('p', () => { setTimeout(() => { location.href = ${JSON.stringify(accesso)}; }, 200); });`));
  const partenza = page.url();
  await page.locator('#p').click();
  await expect.poll(() => page.url(), { timeout: 8000 }).toBe(accesso);
  await page.waitForTimeout(1500);
  expect(await quanti(app)).toBe(1);
  await page.goto(partenza);
  await pronta(page);
  await page.locator('#apri').click();
  await expect.poll(() => valore(page), { timeout: 9000 }).toBe(T);
});

// Respinto e rimesso sul disco, l'utente riscrive da capo nel campo vuoto.
test('v respinto col campo vuoto, si comincia a riscrivere: il primo testo', async ({ app, openTab, testServer }) => {
  const page = await apreEScrive({ app, openTab, testServer }, riquadro('textarea', PUBBLICA, `su('p', async () => { const t = leggi(); metti(''); await dorme(800); await spedisci(t, NO); stato('Non pubblicato'); });`));
  await page.locator('#p').click();
  await expect(page.locator('#stato')).toHaveText('Non pubblicato');
  await page.waitForTimeout(1500);
  const prima = await elenco(app);
  await page.locator('#box').click();
  await page.keyboard.type('riprovo');
  await page.waitForTimeout(1500);
  console.log('V', JSON.stringify([prima, await elenco(app)]));
  void scrive; void CAMPI;
});
