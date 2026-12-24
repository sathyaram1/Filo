// #2406 giro 2 — una scheda portata sulle cuffie torna sull'uscita del computer quando le cuffie si spengono, anche se
// l'utente sta sulla scheda e la home non la guarda nessuno.
import { test, expect } from '../../fixtures/electron.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });

function wav(secondi) {
  const sr = 8000; const n = sr * secondi; const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i += 1) data.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

test('r2 spente le cuffie, la scheda che ci suonava torna sulle casse da sé, o almeno quando si preme di nuovo play', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => {
    globalThis.__cuffie = true;
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      audioElenco: async () => ({ ok: true, porta: false, ingressi: [], sessioni: [], uscite: [
        { id: 'casse', nome: 'Fake Default Audio Output', breve: 'Casse', icona: 'casse', attuale: true },
        ...(globalThis.__cuffie ? [{ id: 'cuffie', nome: 'Fake Audio Output 1', breve: 'Cuffie', icona: 'cuffie' }] : [])] }),
    });
  });
  const comanda = (q) => app.evaluate((_, r) => globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'volume', ...r }), q);
  const src = testServer.asset(wav(120), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><title>Lofi radio</title><body><script>
    var lettore = document.body.appendChild(new Audio(${JSON.stringify(src)})); lettore.loop = true; lettore.play();</script></body>`);
  await expect.poll(async () => (await comanda({ elenca: true })).audio.programmi.length).toBe(1);
  expect((await comanda({ programma: 'lofi', uscita: 'cuffie' })).ok).toBe(true);
  expect(await page.evaluate(() => lettore.sinkId)).not.toBe('');

  // Le cuffie si spengono: il motore dell'app lo dice alle pagine con `devicechange`.
  await app.evaluate(() => { globalThis.__cuffie = false; });
  await page.evaluate(() => {
    const vero = MediaDevices.prototype.enumerateDevices;
    void vero;
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
  });
  await page.waitForTimeout(6000);
  await page.evaluate(async () => { lettore.pause(); await lettore.play(); });
  await expect.poll(() => page.evaluate(() => lettore.sinkId), { message: 'la scheda suona su cuffie che non ci sono più', timeout: 8000 }).toBe('');
});
