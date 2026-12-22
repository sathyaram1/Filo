// Verifica #3069.2 giro 1: su Mac (riquadro del sistema finto) ogni voce fa quello che dice il suo nome, letto prima di
// sceglierla: «Copia…» scrive gli appunti e non apre niente, «Condividi…» apre il riquadro e non li tocca.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { condividiComeSuMac } from '../../helpers/condividiComeSuMac.mjs';
import { campoRicerca } from '../../helpers/tastiHome.mjs';
import { oggiFa } from '../../helpers/istanti.mjs';

const DELFINI = 'https://esempio.it/delfini?a=1&b=due%20tre#capo';
const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());

async function semina(app) {
  await app.evaluate(async (_e, [url, ts]) => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    await globalThis.SN_IL_FILO.importa(E.riga(E.crea(E.TIPI.NAVIGAZIONE, { url, titolo: 'delfini' }, { ts, dispositivo: qui })));
  }, [DELFINI, oggiFa(0.25, 1000)]);
}

// Le voci dell'aeroplanino su un elemento: il nome dell'icona, letto nella riga del menu, e quelli delle varianti.
async function vociDi(page, bersaglio) {
  await bersaglio.click({ button: 'right' });
  const m = menuDi(page);
  const icona = m.icona('share').first();
  await expect(icona).toBeVisible();
  await icona.hover();
  const nome = (await m.nome.first().textContent()).trim();
  let varianti = [];
  if ((await icona.getAttribute('data-sn-varianti')) === '1') {
    await icona.click({ button: 'right' });
    await expect(m.sottomenu.first()).toBeVisible();
    varianti = (await m.locator('.sn-menu-sub .sn-menu-item').allTextContents()).map((t) => t.trim());
    await m.tastiera.press('Escape');
  }
  if (await m.principale.count()) await m.tastiera.press('Escape');
  await expect(m.pannelli).toHaveCount(0);
  return { nome, varianti };
}

async function provaTutte(app, page, riquadri, bersaglio, url) {
  const voci = await vociDi(page, bersaglio);
  // null = il clic sull'icona; poi ogni variante del suo menu.
  for (const variante of [null, ...voci.varianti]) {
    const nome = variante || voci.nome;
    await app.evaluate(({ clipboard }) => clipboard.writeText('prima'));
    const aperti = (await riquadri()).length;
    await bersaglio.click({ button: 'right' });
    const m = menuDi(page);
    const icona = m.icona('share').first();
    if (variante) await m.variante(icona, variante);
    else await icona.click();
    if (/^Copia/.test(nome)) {
      await expect.poll(() => appunti(app), { message: nome }).toBe(url);
      await expect(page.locator('.sn-toast', { hasText: 'Copiato negli appunti' }).last()).toBeVisible();
      expect((await riquadri()).length, nome).toBe(aperti);
    } else {
      expect(nome).toMatch(/^Condividi/);
      await expect.poll(async () => (await riquadri()).slice(aperti), { message: nome }).toEqual([url]);
      expect(await appunti(app), nome).toBe('prima');
    }
  }
  return [voci.nome, ...voci.varianti];
}

test('r1 coda del filo: ogni voce dell’aeroplanino fa quello che dice', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const riquadri = await condividiComeSuMac(app);
  await semina(app);
  const page = await openTab('filo://newtab/');
  const riga = page.locator('.dash-pagine').last();
  await riga.locator('.dash-pagine-testa').click();
  const voci = await provaTutte(app, page, riquadri, riga.locator('.dash-pagina', { hasText: 'delfini' }), DELFINI);
  expect(voci.some((n) => /^Copia l[’']indirizzo/.test(n)), voci.join(' | ')).toBe(true);
});

test('ricerca nel filo: ogni voce dell’aeroplanino fa quello che dice', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const riquadri = await condividiComeSuMac(app);
  await semina(app);
  const page = await openTab('filo://newtab/');
  await (await campoRicerca(page)).fill('delfini');
  const trovata = page.locator('#cercaRisultati .dash-cerca-pagina', { hasText: 'delfini' });
  await expect(trovata).toHaveCount(1);
  const voci = await provaTutte(app, page, riquadri, trovata, DELFINI);
  expect(voci.some((n) => /^Copia l[’']indirizzo/.test(n)), voci.join(' | ')).toBe(true);
});

test('collegamento e filmato di un sito: ogni voce dell’aeroplanino fa quello che dice', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const riquadri = await condividiComeSuMac(app);
  const page = await testServer.openReady(openTab, `<!doctype html><title>x</title><body>
    <p><a id="l" href="https://esempio.it/meta">la meta</a></p>
    <video id="v" src="https://esempio.it/film.mp4" width="300" height="200" controls></video></body>`);
  console.log('collegamento:', await provaTutte(app, page, riquadri, page.locator('#l'), 'https://esempio.it/meta'));
  console.log('filmato:', await provaTutte(app, page, riquadri, page.locator('#v'), 'https://esempio.it/film.mp4'));
});
