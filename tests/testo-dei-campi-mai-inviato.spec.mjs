// #3727 — un testo mai arrivato al sito non si perde: la pagina cambia, il riquadro si chiude, il sito dice di no, si
// pubblica quello accanto. La stessa cosa in un editor e in una casella semplice.
import { test, expect } from './fixtures/electron.mjs';
import { elenco, quanti, ricarica } from './helpers/editorDelSito.mjs';
import { apreEScrive, CAMPI, dopoRicarica, pronta, riquadro, T, TENUTO, valore } from './helpers/riquadroCommenti.mjs';

test.describe.configure({ mode: 'parallel' });
const PUBBLICA = '<button id="p">Pubblica</button>';

for (const campo of ['editor', 'textarea']) {
  test.describe(campo, () => {
    // Il sito porta all'accesso in tre modi: subito, dopo un no del server, senza ricaricare.
    for (const [come, vai] of [
      ['subito', 'setTimeout(() => { location.href = location.pathname + "?accedi=1"; }, 300)'],
      ['dopo un no del server', 'spedisci(leggi(), NO).then(() => { location.href = location.pathname + "?accedi=1"; })'],
      ['senza ricaricare', 'setTimeout(() => { history.pushState({}, "", location.pathname + "?accedi=1"); chiudi(); stato("Accedi"); }, 300)'],
    ]) {
      test(`«Pubblica» senza essere connessi porta all'accesso (${come}): tornando il commento c'è`, async ({ app, openTab, testServer }) => {
        const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `su('p', () => { ${vai}; });`));
        const partenza = page.url();
        await page.locator('#p').click();
        await expect.poll(() => page.url(), { timeout: 5000 }).toContain('accedi=1');
        await pronta(page);
        expect(await dopoRicarica(page, app, async () => { await page.goto(partenza); await pronta(page); })).toEqual(TENUTO);
      });
    }

    test('la pagina ferma «Pubblica» con un avviso, poi un clic fuori chiude il riquadro: il commento resta', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `su('p', () => stato('Prima accetta il regolamento'));`));
      await page.locator('#p').click();
      await expect(page.locator('#stato')).toHaveText('Prima accetta il regolamento');
      await page.locator('#fuori').click();
      expect(await dopoRicarica(page, app)).toEqual(TENUTO);
    });

    test('il sito respinge il commento e chiude il riquadro: il commento resta', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `su('p', async () => { const t = leggi(); const r = await spedisci(t, NO); chiudi(); stato('Errore ' + r.status); });`));
      await page.locator('#p').click();
      await expect(page.locator('#stato')).toHaveText('Errore 404');
      expect(await dopoRicarica(page, app)).toEqual(TENUTO);
    });

    // Il gesto basta a togliere il testo, e il no arriva quando il riquadro non c'è già più.
    test('il riquadro si chiude subito e il sito respinge il commento dopo: il commento torna', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `su('p', async () => { const t = leggi(); chiudi(); await dorme(1500); await spedisci(t, NO); stato('Non pubblicato'); });`));
      await page.locator('#p').click();
      await expect(page.locator('#stato')).toHaveText('Non pubblicato');
      expect(await dopoRicarica(page, app)).toEqual(TENUTO);
    });

    // Il campo si svuota subito e il no arriva dopo: torna quello che Filo teneva, non quello che aveva scelto di non tenere.
    for (const [cosa, testo, nome, tenuti] of [
      ['un numero di carta non finisce', '4111 1111 1111 1111', '', []],
      ['quello di un campo dal nome segreto non finisce', 'girasole 48213 mele', 'PIN', []],
      ['un commento torna', T, '', [T]],
    ]) {
      test(`svuotato il campo e respinto l'invio, ${cosa} fra i testi conservati`, async ({ app, openTab, testServer }) => {
        const page = await testServer.openReady(openTab, riquadro(campo, '<button id="p">Invia</button>',
          `su('p', async () => { const t = leggi(); metti(''); await dorme(800); const r = await spedisci(t, NO); stato('Errore ' + r.status); });`));
        await page.locator('#apri').click();
        if (nome) await page.evaluate((n) => document.getElementById('box').setAttribute('aria-label', n), nome);
        await page.locator('#box').click();
        await page.keyboard.type(testo);
        await page.waitForTimeout(1200);
        expect(await elenco(app)).toEqual(tenuti);
        await page.locator('#p').click();
        await expect(page.locator('#stato')).toHaveText('Errore 404');
        await page.waitForTimeout(2500);
        expect(await elenco(app)).toEqual(tenuti);
      });
    }

    test('un pulsante che non dice cosa fa chiede solo un\'anteprima: chiuso il riquadro il commento resta', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">◉</button>',
        `su('p', async () => { await fetch(location.pathname + '?anteprima=' + encodeURIComponent(leggi())); stato('Anteprima pronta'); });`));
      await page.locator('#p').click();
      await expect(page.locator('#stato')).toHaveText('Anteprima pronta');
      await page.locator('#fuori').click();
      expect(await dopoRicarica(page, app)).toEqual(TENUTO);
    });

    test('chiuso il riquadro e riaperto senza ricaricare, il commento a metà c\'è', async ({ app, openTab, testServer }) => {
      const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, ''));
      await page.locator('#fuori').click();
      await page.waitForTimeout(2500);
      expect(await quanti(app)).toBe(1);
      await page.locator('#apri').click();
      await expect.poll(() => valore(page), { timeout: 9000 }).toBe(T);
    });

    // Il pulsante premuto sta più vicino all'altra casella: è suo, anche se fra le due c'è poco testo.
    test('due risposte aperte insieme: pubblicata la seconda, e chiuse tutte e due, la prima torna', async ({ app, openTab, testServer }) => {
      const uno = (i) => CAMPI[campo].replace('id="box"', `id="box-${i}"`).replace(/aria-label="[^"]*"/, `aria-label="Rispondi al commento ${i}"`).replace('name="commento"', `name="risposta-${i}"`);
      const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Blog</title></head><body style="padding:24px;font-family:sans-serif"><h2>Le torte di mele</h2><ul id="mandati"></ul>
        ${['Marta: io ci metto la cannella', 'Luca: burro'].map((t, i) => `<div><p>${t}</p><div class="q" id="q-${i}">${uno(i)}<button id="p-${i}">Pubblica</button></div></div>`).join('')}
        <script>const li = (t) => { const x = document.createElement('li'); x.textContent = t; document.getElementById('mandati').append(x); };
        document.getElementById('p-1').onclick = () => { const b = document.getElementById('box-1'); const t = (b.value ?? b.innerText).trim();
          setTimeout(() => { li(t); document.querySelectorAll('.q').forEach((q) => q.replaceChildren()); }, 300); };</script></body></html>`);
      for (const [i, t] of [[0, 'la metto anche io, ma poca'], [1, 'meglio il burro salato']]) {
        await page.locator(`#box-${i}`).click();
        await page.keyboard.type(t);
        await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(i + 1);
      }
      await page.locator('#p-1').click();
      await expect(page.locator('#mandati li')).toHaveText('meglio il burro salato');
      await expect.poll(() => quanti(app), { timeout: 5000 }).toBe(1);
      await ricarica(page);
      await page.waitForTimeout(4500);
      expect(await page.evaluate(() => [0, 1].map((i) => { const b = document.getElementById(`box-${i}`); return (b.value ?? b.innerText).trim(); }))).toEqual(['la metto anche io, ma poca', '']);
    });
  });
}

// Invio nel primo campo di un modulo può portare solo al passo dopo.
test('in un modulo a passi, Invio nel primo campo non butta quello che c\'era scritto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Richiesta</title></head><body style="padding:24px"><h2>Chiedi un preventivo</h2><form id="f"></form>
    <script>const f = document.getElementById('f'); f.innerHTML = '<input id="lavoro" name="lavoro" aria-label="Che lavoro ti serve"><input id="citta" name="citta" aria-label="In che città">';
    f.onsubmit = (e) => { e.preventDefault(); setTimeout(() => { f.innerHTML = '<p>Passo 2</p>'; }, 200); };
    document.getElementById('lavoro').addEventListener('keydown', (e) => { if (e.key === 'Enter') f.requestSubmit(); });</script></body></html>`);
  await page.locator('#lavoro').click();
  await page.keyboard.type('ridipingere la cucina');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.keyboard.press('Enter');
  await expect(page.locator('#f p')).toHaveText('Passo 2');
  await page.waitForTimeout(2500);
  expect(await quanti(app)).toBe(1);
  await ricarica(page);
  await expect.poll(() => page.locator('#lavoro').inputValue(), { timeout: 9000 }).toBe('ridipingere la cucina');
});
