// #3727, giro 4 — esplorazione: esce prima della critica.
import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, elenco, quanti, ricarica, scrive } from '../../helpers/editorDelSito.mjs';
import { apreEScrive, CAMPI, dopoRicarica, PARTITO, pronta, riquadro, T, TENUTO, valore } from '../../helpers/riquadroCommenti.mjs';

test.describe.configure({ mode: 'parallel' });
const PUBBLICA = '<button id="p">Pubblica</button>';
const servizio = (app, fn, ...a) => app.evaluate(async (_e, [f, args]) => {
  const rq = process.mainModule.require;
  const S = rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js'));
  if (f === 'spegni') { await globalThis.SN_STORAGE.setSettings({ testoDeiCampi: { attivo: args[0] } }); return null; }
  return S[f](...args);
}, [fn, a]);

for (const campo of ['editor', 'textarea']) {
  test.describe(campo, () => {
    test('a chiuso subito, respinto dopo, riaperto senza ricaricare: il commento c\'è', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `su('p', async () => { const t = leggi(); chiudi(); await dorme(1500); await spedisci(t, NO); stato('Non pubblicato'); });`));
      await page.locator('#p').click();
      await expect(page.locator('#stato')).toHaveText('Non pubblicato');
      await page.waitForTimeout(1500);
      expect(await quanti(app)).toBe(1);
      await page.locator('#apri').click();
      await page.waitForTimeout(6000);
      expect(await valore(page)).toBe(T);
    });

    test('b svuotato subito, respinto dopo, il campo resta lì: il commento c\'è', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `su('p', async () => { const t = leggi(); metti(''); await dorme(1500); await spedisci(t, NO); stato('Non pubblicato'); });`));
      await page.locator('#p').click();
      await expect(page.locator('#stato')).toHaveText('Non pubblicato');
      await page.waitForTimeout(6000);
      expect({ campo: await valore(page), tenuti: await quanti(app) }).toEqual(TENUTO);
    });

    test('c pubblicato, il riquadro si nasconde soltanto (campo pieno): dopo la ricarica non ricompare', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `su('p', async () => { const t = leggi(); await spedisci(t); pubblica(t); v.style.display = 'none'; });`));
      await page.locator('#p').click();
      await expect(page.locator('#mandati li')).toHaveText(T);
      expect(await dopoRicarica(page, app)).toEqual(PARTITO);
    });

    for (const [come, gesto] of [['cancellati i testi', 'cancella'], ['spenta e riaccesa la funzione', 'spegni']]) {
      test(`d respinto dopo aver ${come}: non torna niente sul disco`, async ({ app, openTab, testServer }) => {
        const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `su('p', async () => { const t = leggi(); metti(''); await dorme(4000); await spedisci(t, NO); stato('Non pubblicato'); });`));
        await page.locator('#p').click();
        await expect.poll(() => quanti(app)).toBe(0);
        if (gesto === 'cancella') await servizio(app, 'cancellaTutto');
        else { await servizio(app, 'spegni', false); await page.waitForTimeout(500); await servizio(app, 'spegni', true); }
        await expect(page.locator('#stato')).toHaveText('Non pubblicato', { timeout: 9000 });
        await page.waitForTimeout(1500);
        expect(await elenco(app)).toEqual([]);
      });
    }

    test('e il primo invio respinto, il secondo tentativo riesce da sé: non ricompare', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `su('p', async () => { const t = leggi(); metti(''); await dorme(600); await spedisci(t, NO); await dorme(1500); await spedisci(t); pubblica(t); });`));
      await page.locator('#p').click();
      await expect(page.locator('#mandati li')).toHaveText(T, { timeout: 9000 });
      expect(await dopoRicarica(page, app)).toEqual(PARTITO);
    });

    test('f respinto, poi l\'utente preme di nuovo e riesce: non ricompare', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `let n = 0; su('p', async () => { const t = leggi(); if (!n++) { await spedisci(t, NO); stato('Riprova'); return; } await spedisci(t); pubblica(t); chiudi(); });`));
      await page.locator('#p').click();
      await expect(page.locator('#stato')).toHaveText('Riprova');
      await page.waitForTimeout(1500);
      expect(await quanti(app)).toBe(1);
      await page.locator('#p').click();
      await expect(page.locator('#mandati li')).toHaveText(T);
      expect(await dopoRicarica(page, app)).toEqual(PARTITO);
    });

    test('g mandato al servizio di un altro sito, risposta tardi a riquadro chiuso con la ✕: non ricompare', async ({ app, openTab, testServer }) => {
      const altrove = testServer.html('ok', { pubblico: true, headers: { 'Access-Control-Allow-Origin': '*' } });
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, `${PUBBLICA}<button id="x">✕</button>`, `su('x', chiudi); su('p', async () => { const t = leggi(); await dorme(1500); await fetch(${JSON.stringify(altrove)}, { method: 'POST', mode: 'no-cors', body: t }); pubblica(t); });`));
      await page.locator('#p').click();
      await page.waitForTimeout(300);
      await page.locator('#x').click();
      await expect(page.locator('#mandati li')).toHaveText(T);
      expect(await dopoRicarica(page, app)).toEqual(PARTITO);
    });

    test('h una sola parola corta mai inviata non si perde per una richiesta che la contiene per caso', async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, riquadro(campo, PUBBLICA, `su('p', () => { fetch(location.pathname + '?t=1', { method: 'POST', body: JSON.stringify({ token: 'abc', evento: 'clic' }) }); stato('Prima accetta il regolamento'); });`));
      await page.locator('#apri').click();
      await scrive(page, app, 'ok');
      await page.locator('#p').click();
      await expect(page.locator('#stato')).toHaveText('Prima accetta il regolamento');
      await page.waitForTimeout(1000);
      await page.locator('#fuori').click();
      await page.waitForTimeout(2500);
      expect(await quanti(app)).toBe(1);
    });

    test('i emoji, HTML e testo lungo su più righe: pubblicati non ricompaiono', async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, riquadro(campo, PUBBLICA, `su('p', async () => { const t = leggi(); await dorme(500); await spedisci(t); pubblica('fatto'); chiudi(); });`));
      await page.locator('#apri').click();
      await page.locator('#box').click();
      await page.keyboard.insertText(`😀 <b>ciao</b> & "virgolette" ${'parola lunga '.repeat(3000)}`);
      await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
      await page.locator('#p').click();
      await expect(page.locator('#mandati li')).toHaveText('fatto');
      expect(await dopoRicarica(page, app)).toEqual(PARTITO);
    });

    test('l due messaggi di fila, il primo respinto tardi: il secondo in scrittura resta suo', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `su('p', async () => { const t = leggi(); metti(''); await dorme(3000); await spedisci(t, NO); stato('Non pubblicato'); });`));
      await page.locator('#p').click();
      await page.locator('#box').click();
      await page.keyboard.type('un secondo messaggio');
      await expect(page.locator('#stato')).toHaveText('Non pubblicato', { timeout: 9000 });
      await page.waitForTimeout(1500);
      console.log('L', campo, JSON.stringify(await elenco(app)));
      expect(await valore(page)).toBe('un secondo messaggio');
      expect(await elenco(app)).toContain('un secondo messaggio');
    });
  });
}

test('m un commento mandato da un riquadro incorporato che poi la pagina toglie non ricompare', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html(`<!doctype html><body style="margin:0">${CAMPI.textarea}<button id="p">Pubblica</button><script>document.getElementById('p').onclick = async () => {
    await fetch(location.pathname + '?api=1', { method: 'POST', body: document.getElementById('box').value }); parent.postMessage('fatto', '*'); };</script></body>`, { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><body><h2>Blog</h2><button id="apri">Commenta</button><div id="q"></div><p id="s"></p>
    <script>const apri = () => { document.getElementById('q').innerHTML = '<iframe src="${dentro}" style="width:500px;height:200px"></iframe>'; }; document.getElementById('apri').onclick = apri;
    onmessage = () => { document.getElementById('q').replaceChildren(); document.getElementById('s').textContent = 'pubblicato'; };</script></body>`);
  await page.locator('#apri').click();
  const f = () => page.frames().find((x) => x.url() === dentro);
  await expect.poll(() => Boolean(f())).toBe(true);
  await f().locator('#box').click();
  await page.keyboard.type(T);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await f().locator('#p').click();
  await expect(page.locator('#s')).toHaveText('pubblicato');
  await page.waitForTimeout(2500);
  expect(await quanti(app)).toBe(0);
});

test('n in una pagina con mille messaggi scrivere resta svelto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Chat</title></head><body style="padding:24px"><h2>Anna</h2><div>${Array.from({ length: 4000 }, (_, i) => `<div><b>Anna</b><p>messaggio numero ${i} con qualche parola in più</p></div>`).join('')}</div>${EDITOR('id="box" role="textbox" aria-label="Scrivi"')}</body></html>`);
  await page.locator('#box').click();
  const t = await page.evaluate(() => new Promise((ok) => {
    window.__l = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__l.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: false }); ok(1);
  }));
  await page.keyboard.type('scrivo un messaggio abbastanza lungo per vedere se la pagina si ferma', { delay: 40 });
  await page.waitForTimeout(3000);
  console.log('N lunghi', JSON.stringify(await page.evaluate(() => window.__l)), t);
  expect(await quanti(app)).toBe(1);
});
