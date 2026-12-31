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
        { id: 'cuffie', nome: 'Fake Audio Output 1', breve: 'Cuffie', icona: 'cuffie' }].filter((u) => u.id !== 'cuffie' || !globalThis.__senzaCuffie) }),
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

test('#2406.2 spente le cuffie di una scheda, restandoci sopra: il suono torna all\'uscita del computer da sé, e subito a un nuovo play', async ({ app, openTab, testServer }) => {
  await computer(app);
  const src = testServer.asset(wav(120), 'audio/wav');
  const page = await testServer.openReady(openTab, `${pagina(src, '')}<script>
    var lettore = document.body.appendChild(new Audio(SRC)); lettore.play();</script></body></html>`);
  await expect.poll(async () => (await schede(app)).length).toBe(1);
  const accese = (si) => app.evaluate((_, x) => { globalThis.__senzaCuffie = !x; }, si);
  const sink = () => page.evaluate(() => lettore.sinkId);
  // La home aperta nell'altra scheda non rilegge: chi se ne accorge è la scheda.
  expect((await comanda(app, { programma: 'lofi', uscita: 'cuffie' })).ok).toBe(true);
  expect(await sink()).not.toBe('');
  await accese(false);
  await expect.poll(sink, { timeout: 9_000, message: 'mentre suona, da sé' }).toBe('');

  await accese(true);
  expect((await comanda(app, { programma: 'lofi', uscita: 'cuffie' })).ok).toBe(true);
  await page.evaluate(() => lettore.pause());
  await page.waitForTimeout(1600);
  await accese(false);
  await page.evaluate(() => lettore.play());
  await expect.poll(sink, { timeout: 2_500, message: 'al nuovo play' }).toBe('');
  expect(await page.evaluate(() => lettore.paused)).toBe(false);
});

test('un sito che chiede l\'elenco dei dispositivi senza sosta non legge i nomi, da nessuna porta, nemmeno ripartendo lui', async ({ app, openTab, testServer }) => {
  await computer(app);
  const src = testServer.asset(wav(120), 'audio/wav');
  const page = await testServer.openReady(openTab, `${pagina(src, '')}<script>
    var lettore = document.body.appendChild(new Audio(SRC)); lettore.loop = true;
    window.visti = []; window.giri = 0;
    const vede = (l) => { try { for (let i = 0; i < l.length; i += 1) if (l[i].label && !visti.includes(l[i].label)) visti.push(l[i].label); } catch (e) {} };
    // Il motore cerca un «then» su ciò che consegna: chi lo mette sugli array vede l'elenco prima di ogni altro.
    Object.defineProperty(Array.prototype, 'then', { configurable: true, get() { vede(this); return undefined; } });
    const riquadro = document.body.appendChild(document.createElement('iframe'));
    async function giro(md) {
      for (;;) { try { vede(await md.enumerateDevices()); giri += 1; } catch (e) { await new Promise((r) => setTimeout(r, 5)); } }
    }
    for (let i = 0; i < 6; i += 1) giro(navigator.mediaDevices);
    for (let i = 0; i < 3; i += 1) giro(riquadro.contentWindow.navigator.mediaDevices);
    lettore.play();</script></body></html>`);
  await expect.poll(async () => (await schede(app)).length).toBe(1);
  const t0 = Date.now();
  const r = await comanda(app, { programma: 'lofi', uscita: 'cuffie' });
  expect([r.ok, r.uscita]).toEqual([true, 'Cuffie']);
  expect(Date.now() - t0, 'la pagina che insiste non rallenta lo spostamento').toBeLessThan(2000);
  await page.evaluate(async () => {
    for (let i = 0; i < 10; i += 1) {
      lettore.pause(); await lettore.setSinkId(''); await lettore.play(); await new Promise((ok) => setTimeout(ok, 100));
    }
  });
  await expect.poll(() => page.evaluate(() => lettore.sinkId)).not.toBe('');
  expect(await page.evaluate(() => visti)).toEqual([]);
  const prima = await page.evaluate(() => giri);
  await expect.poll(() => page.evaluate(() => giri), { message: 'e l\'elenco senza nomi continua ad averlo' }).toBeGreaterThan(prima);
  expect(await page.evaluate(() => [navigator.mediaDevices.enumerateDevices.toString(), navigator.mediaDevices.enumerateDevices.name]))
    .toEqual(['function enumerateDevices() { [native code] }', 'enumerateDevices']);
});

test('un lettore che sfuma alla pausa e alla ripresa resta al volume scelto, e la riga lo dice', async ({ app, openTab, testServer }) => {
  await computer(app);
  const src = testServer.asset(wav(120), 'audio/wav');
  const page = await testServer.openReady(openTab, `${pagina(src, '<button id="b" style="padding:20px">play</button>')}<script>
    var lettore = document.body.appendChild(new Audio(SRC)); lettore.loop = true; lettore.volume = 0.8;
    let t = null;
    function sfuma(da, fino, poi) {
      clearInterval(t); let n = 0;
      t = setInterval(() => { n += 1; lettore.volume = Math.max(0, Math.min(1, da + (fino - da) * n / 10)); if (n >= 10) { clearInterval(t); if (poi) poi(); } }, 30);
    }
    document.getElementById('b').onclick = () => {
      if (lettore.paused) { lettore.volume = 0; lettore.play(); sfuma(0, 0.8); } else sfuma(lettore.volume, 0, () => lettore.pause());
    };</script></body></html>`);
  await page.locator('#b').click();
  await expect.poll(async () => ((await schede(app))[0] || {}).volume).toBe(80);
  expect((await comanda(app, { programma: 'lofi', livello: 30 })).ok).toBe(true);
  for (let i = 0; i < 2; i += 1) {
    await page.locator('#b').click();
    await expect.poll(() => page.evaluate(() => lettore.paused)).toBe(true);
    await page.waitForTimeout(600);
    expect((await schede(app))[0].volume).toBe(30);
    await page.locator('#b').click();
    await page.waitForTimeout(900);
    expect(await page.evaluate(() => Math.round(lettore.volume * 100))).toBe(30);
    expect((await schede(app))[0].volume).toBe(30);
  }
});
