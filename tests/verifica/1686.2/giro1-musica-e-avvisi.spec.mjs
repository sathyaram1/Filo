// #1686.2, giro 1 — la musica messa in pausa a mano nella pagina torna con «rimettimi la musica», qualunque avviso sia
// suonato dopo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { ascoltaEFerma, evento, pagina, rimettila, stato, STACCATA, tornaLaMusica } from './aiuti.mjs';

test('musica fuori dal documento fermata a mano, poi tre avvisi di fila da un riquadro di un altro sito', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const chat = await home(app);
  const musica = await testServer.openReady(openTab, STACCATA);
  await ascoltaEFerma(app, musica);
  const dentro = testServer.html(pagina('Riquadro', 'window.b = new Audio(wav(0.5));')).replace('127.0.0.1', 'localhost');
  const posta = await testServer.openReady(openTab, pagina('Posta', '', `<iframe src="${dentro}" allow="autoplay"></iframe>`));
  let f = null;
  await expect.poll(() => { f = posta.frames().find((x) => x !== posta.mainFrame()); return !!f && f.url() === dentro; }).toBe(true);
  await f.waitForFunction(() => !!window.b);
  for (let i = 0; i < 3; i += 1) {
    await evento(app, 'Posta', true);
    await f.evaluate(() => b.play());
    await expect.poll(() => f.evaluate(() => b.ended)).toBe(true);
    await expect.poll(async () => (await stato(app, 'Posta')).lettori).toBe(0);
    await evento(app, 'Posta', false);
  }
  await expect.poll(async () => (await stato(app, 'Posta')).inForse).toBe(0);
  expect((await stato(app, 'Posta')).ultimo).toBe(0);
  await tornaLaMusica(app, shell, chat, musica);
  await rimettila(app, shell, chat);
  expect(JSON.stringify((await chiamateAlModello(app))[0])).not.toContain('[AUDIO FERMO] Posta');
  await ripristina(app);
});

test('l\'avviso suona nella stessa scheda della musica in pausa: torna la musica, non l\'avviso', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const chat = await home(app);
  const musica = await testServer.openReady(openTab, pagina('Musica', 'window.a = new Audio(wav(60)); window.b = document.body.appendChild(document.createElement("audio")); b.src = wav(0.5);'));
  await ascoltaEFerma(app, musica);
  await evento(app, 'Musica', true);
  await musica.evaluate(() => b.play());
  await expect.poll(() => musica.evaluate(() => b.ended)).toBe(true);
  await evento(app, 'Musica', false);
  await tornaLaMusica(app, shell, chat, musica);
  expect(await musica.evaluate(() => b.ended)).toBe(true);
});

test('il brano finito e passato al successivo sullo stesso lettore fuori dal documento: riparte quello in pausa', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const chat = await home(app);
  const musica = await testServer.openReady(openTab, STACCATA);
  await musica.evaluate(() => a.play());
  await expect.poll(async () => (await stato(app, 'Musica')).lettori).toBe(1);
  await musica.evaluate(() => { window.due = wav(45); a.src = due; return a.play(); });
  await ascoltaEFerma(app, musica);
  await tornaLaMusica(app, shell, chat, musica);
  expect(await musica.evaluate(() => a.src === due)).toBe(true);
});
