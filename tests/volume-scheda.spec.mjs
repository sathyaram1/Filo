// #2406 — una scheda di Filo che suona si regola da sola: volume, muto e uscita, con la strada vera (chat o app →
// comandiSistema.js → preload della pagina). Il computer è finto; pagina, lettori e uscite del motore sono veri.

import { test, expect } from './fixtures/electron.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });

// Due minuti di tono: il lettore non finisce durante la prova.
function wav(secondi) {
  const sr = 8000;
  const n = sr * secondi;
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i += 1) data.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

async function computer(app) {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      audioElenco: async () => ({ ok: true, porta: false, ingressi: [], sessioni: [], uscite: [
        { id: 'casse', nome: 'Fake Default Audio Output', breve: 'Casse', icona: 'casse', attuale: true },
        { id: 'cuffie', nome: 'Fake Audio Output 1', breve: 'Cuffie', icona: 'cuffie' }] }),
    });
  });
}
const comanda = (app, q) => app.evaluate((_, r) => globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'volume', ...r }), q);
const schede = async (app) => (await comanda(app, { elenca: true })).audio.programmi;

const pagina = (src, corpo) => `<!doctype html><html><head><title>Lofi radio</title></head><body style="padding:24px">
  ${corpo}<input id="cur" type="range" min="0" max="1" step="0.01" value="1" style="width:300px"
    oninput="lettore.volume = Number(this.value)"><script>const SRC = ${JSON.stringify(src)};</script>`;

test('«abbassa Lofi radio» abbassa quella pagina, il volume resta sul brano dopo, e il cursore del sito comanda ancora', async ({ app, openTab, testServer }) => {
  await computer(app);
  const src = testServer.asset(wav(120), 'audio/wav');
  const page = await testServer.openReady(openTab, `${pagina(src, '')}<script>
    var lettore = document.body.appendChild(new Audio(SRC)); lettore.volume = 0.8; lettore.play();</script></body></html>`);
  await expect.poll(async () => (await schede(app)).map((p) => [p.nome, p.volume, p.attivo])).toEqual([['Lofi radio', 80, true]]);

  const r = await comanda(app, { programma: 'lofi', livello: 30 });
  expect([r.ok, r.programma, r.volume, r.prima]).toEqual([true, 'Lofi radio', 30, 80]);
  expect(await page.evaluate(() => lettore.volume)).toBeCloseTo(0.3, 2);

  await page.evaluate(() => { lettore.pause(); lettore = document.body.appendChild(new Audio(SRC)); return lettore.play(); });
  await expect.poll(() => page.evaluate(() => lettore.volume)).toBeCloseTo(0.3, 2);

  await expect.poll(async () => {
    const b = await page.locator('#cur').boundingBox();
    await page.mouse.click(b.x + b.width * 0.6, b.y + b.height / 2);
    return page.evaluate(() => lettore.volume);
  }, { timeout: 8000 }).toBeGreaterThan(0.5);
  await expect.poll(async () => (await schede(app))[0].volume).toBeGreaterThan(50);

  const zitta = await comanda(app, { programma: 'lofi', muto: true });
  expect(zitta.muto).toBe(true);
  await expect.poll(async () => (await schede(app)).map((p) => [p.muto, p.attivo])).toEqual([[true, true]]);
  await comanda(app, { ...zitta.annulla });
  expect((await schede(app))[0].muto).toBe(false);
});

test('un lettore fuori dal documento e uno dentro un componente si regolano come gli altri', async ({ app, openTab, testServer }) => {
  await computer(app);
  const src = testServer.asset(wav(120), 'audio/wav');
  const page = await testServer.openReady(openTab, `${pagina(src, '<div id="c"></div>')}<script>
    var lettore = new Audio(SRC); lettore.play();
    var dentro = document.querySelector('#c').attachShadow({ mode: 'closed' }).appendChild(new Audio(SRC)); dentro.play();</script></body></html>`);
  await expect.poll(async () => (await schede(app)).map((p) => p.volume)).toEqual([100]);
  expect((await comanda(app, { programma: 'lofi', livello: 20 })).ok).toBe(true);
  expect(await page.evaluate(() => [lettore.volume, dentro.volume].map((v) => Math.round(v * 100)))).toEqual([20, 20]);
});

test('«metti Lofi radio sulle cuffie» porta lì quella scheda sola, e il sito non impara i nomi delle uscite', async ({ app, openTab, testServer }) => {
  await computer(app);
  const src = testServer.asset(wav(120), 'audio/wav');
  const page = await testServer.openReady(openTab, `${pagina(src, '')}<script>
    var lettore = document.body.appendChild(new Audio(SRC)); lettore.play();</script></body></html>`);
  await expect.poll(async () => (await schede(app)).length).toBe(1);
  page.on('console', (m) => console.log('PAG', m.text()));
  const t0 = Date.now();
  const r = await comanda(app, { programma: 'lofi', uscita: 'cuffie' });
  expect([r.ok, r.uscita]).toEqual([true, 'Cuffie']);
  expect(Date.now() - t0).toBeLessThan(2000);
  expect(await page.evaluate(() => lettore.sinkId)).not.toBe('');
  expect((await schede(app))[0].uscita).toBe('cuffie');
  const nomi = await page.evaluate(async () => (await navigator.mediaDevices.enumerateDevices()).map((d) => d.label));
  expect(nomi.filter(Boolean)).toEqual([]);

  expect((await comanda(app, { ...r.annulla })).ok).toBe(true);
  expect(await page.evaluate(() => lettore.sinkId)).toBe('');
});
