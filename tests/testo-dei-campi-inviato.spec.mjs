// #3727 — la richiesta riuscita ha portato il testo al sito: il messaggio non ricompare, qualunque sia il pulsante premuto,
// il gesto venuto dopo o il tempo che ci ha messo. In un editor, in una casella semplice e in un campo di una riga.
import { test, expect } from './fixtures/electron.mjs';
import { quanti, ricarica } from './helpers/editorDelSito.mjs';
import { apreEScrive, dopoRicarica, PARTITO, riquadro, T, valore } from './helpers/riquadroCommenti.mjs';

test.describe.configure({ mode: 'parallel' });

for (const campo of ['editor', 'textarea']) {
  test.describe(campo, () => {
    for (const [nome, gesti] of [
      ['Invia e chiudi', 'const t = leggi(); await dorme(200); await spedisci(t); pubblica(t); chiudi();'],
      // Il sito chiude prima di sapere com'è andata.
      ['Annulla e invia dopo', 'const t = leggi(); chiudi(); await dorme(1000); await spedisci(t); pubblica(t);'],
    ]) {
      test(`mandato con «${nome}»`, async ({ app, openTab, testServer }) => {
        const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, `<button id="p">${nome}</button>`, `su('p', async () => { ${gesti} });`));
        await page.locator('#p').click();
        await expect(page.locator('#mandati li')).toHaveText(T);
        expect(await dopoRicarica(page, app)).toEqual(PARTITO);
      });
    }

    test('mandato, e il riquadro chiuso con la ✕ mentre sta partendo', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button><button id="x">✕</button>',
        `su('x', chiudi); su('p', async () => { const t = leggi(); await dorme(1200); await spedisci(t); pubblica(t); });`));
      await page.locator('#p').click();
      await page.waitForTimeout(300);
      await page.locator('#x').click();
      await expect(page.locator('#mandati li')).toHaveText(T);
      expect(await dopoRicarica(page, app)).toEqual(PARTITO);
    });

    test('il sito risponde dopo più di quindici secondi', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button>',
        `su('p', async () => { const t = leggi(); await dorme(17000); await spedisci(t); pubblica(t); chiudi(); });`));
      await page.locator('#p').click();
      await expect(page.locator('#mandati li')).toHaveText(T, { timeout: 25000 });
      expect(await dopoRicarica(page, app)).toEqual(PARTITO);
    });

    test('la bozza che il sito aveva rimesso, mandata senza ritoccarla dal pulsante con la sola icona', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">➤</button>',
        `metti(localStorage.getItem('b') || ''); box().addEventListener('input', () => localStorage.setItem('b', leggi()));
         su('p', async () => { const t = leggi(); localStorage.removeItem('b'); await dorme(200); await spedisci(t); pubblica(t); chiudi(); });`));
      await ricarica(page);
      await page.locator('#apri').click();
      await page.waitForTimeout(2500);
      expect(await valore(page)).toBe(T);
      await page.locator('#p').click();
      await expect(page.locator('#mandati li')).toHaveText(T);
      expect(await dopoRicarica(page, app)).toEqual(PARTITO);
    });
  });
}

test('un messaggio scritto nel campo di una riga di una chat e mandato con Invio non ricompare', async ({ app, openTab, testServer }) => {
  // La chat manda senza una richiesta che si possa leggere, e mette un campo nuovo: decide il gesto.
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Chat</title></head><body style="padding:24px"><h2>Assistenza</h2><ul id="mandati"></ul><div id="v"></div>
    <script>const v = document.getElementById('v'); const monta = () => { v.innerHTML = '<input id="box" name="msg" aria-label="Scrivi un messaggio" style="width:300px">';
      document.getElementById('box').onkeydown = (e) => { if (e.key !== 'Enter') return; const t = e.target.value; setTimeout(() => { const li = document.createElement('li'); li.textContent = t; document.getElementById('mandati').append(li); monta(); }, 300); }; }; monta();</script></body></html>`);
  await page.locator('#box').click();
  await page.keyboard.type('il pacco non è arrivato');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.keyboard.press('Enter');
  await expect(page.locator('#mandati li')).toHaveText('il pacco non è arrivato');
  await expect.poll(() => quanti(app), { timeout: 5000 }).toBe(0);
  await ricarica(page);
  await page.waitForTimeout(3000);
  expect(await valore(page)).toBe('');
});
