// Verifica #3069.2 giro 1: su Mac (riquadro del sistema finto) l'icona fa quello che dice la riga del suo nome, col
// clic e col tasto: «Copia…» scrive gli appunti e non apre niente, «Condividi» apre il riquadro e non li tocca.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { condividiComeSuMac } from '../../helpers/condividiComeSuMac.mjs';
import { campoRicerca } from '../../helpers/tastiHome.mjs';
import { oggiFa } from '../../helpers/istanti.mjs';

const DELFINI = 'https://esempio.it/delfini?a=1&b=due%20tre#capo';
const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const pulisci = (app) => app.evaluate(({ clipboard }) => clipboard.writeText('prima'));

async function semina(app) {
  await app.evaluate(async (_e, [url, ts]) => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    await globalThis.SN_IL_FILO.importa(E.riga(E.crea(E.TIPI.NAVIGAZIONE, { url, titolo: 'delfini' }, { ts, dispositivo: qui })));
  }, [DELFINI, oggiFa(0.25, 1000)]);
}

// Il gesto intero: tasto destro, passaggio sull'icona dell'aeroplanino, il nome che si legge, poi clic o tasto.
async function gesto(page, bersaglio, { tasto = false } = {}) {
  await bersaglio.click({ button: 'right' });
  const m = menuDi(page);
  const icona = m.icona('share').first();
  await expect(icona).toBeVisible();
  await icona.hover();
  const nome = (await m.nome.first().textContent()).trim();
  if (tasto) await m.tastiera.press('p');
  else await icona.click();
  return nome;
}

test('coda del filo e ricerca: il nome letto sull\'aeroplanino è quello che succede, con clic e con tasto', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const riquadri = await condividiComeSuMac(app);
  await semina(app);
  const page = await openTab('filo://newtab/');
  const riga = page.locator('.dash-pagine').last();
  await riga.locator('.dash-pagine-testa').click();
  const inCoda = riga.locator('.dash-pagina', { hasText: 'delfini' });

  for (const tasto of [false, true]) {
    await pulisci(app);
    expect(await gesto(page, inCoda, { tasto })).toMatch(/^Copia l[’']indirizzo/);
    await expect.poll(() => appunti(app)).toBe(DELFINI);
    await expect(page.locator('.sn-toast', { hasText: 'Copiato negli appunti' }).last()).toBeVisible();
  }

  await (await campoRicerca(page)).fill('delfini');
  const trovata = page.locator('#cercaRisultati .dash-cerca-pagina', { hasText: 'delfini' });
  await expect(trovata).toHaveCount(1);
  for (const tasto of [false, true]) {
    await pulisci(app);
    expect(await gesto(page, trovata, { tasto })).toMatch(/^Copia l[’']indirizzo/);
    await expect.poll(() => appunti(app)).toBe(DELFINI);
  }
  expect(await riquadri()).toEqual([]);
});

test('collegamento e filmato di un sito: la voce si chiama Condividi e apre il riquadro, gli appunti restano', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const riquadri = await condividiComeSuMac(app);
  const page = await testServer.openReady(openTab, `<!doctype html><title>x</title><body>
    <p><a id="l" href="https://esempio.it/meta">la meta</a></p>
    <video id="v" src="https://esempio.it/film.mp4" width="300" height="200" controls></video></body>`);
  for (const [sel, atteso] of [['#l', 'https://esempio.it/meta'], ['#v', 'https://esempio.it/film.mp4']]) {
    await pulisci(app);
    expect(await gesto(page, page.locator(sel))).toMatch(/^Condividi/);
    await expect.poll(async () => (await riquadri()).at(-1)).toBe(atteso);
    expect(await appunti(app)).toBe('prima');
  }
});
