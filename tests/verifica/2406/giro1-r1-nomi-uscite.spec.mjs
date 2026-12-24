// #2406, giro 1, rilievo 1 — portare una scheda su un'uscita non deve far leggere al sito i nomi di microfoni e uscite,
// nemmeno a uno che li chiede di continuo.
import { test, expect } from '../../fixtures/electron.mjs';
import { computerFinto, togliComputer, wav, AUDIO } from './aiuti.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
test.afterEach(async ({ app }) => { await togliComputer(app); });
const comanda = (app, q) => app.evaluate((_, r) => globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'volume', ...r }), q);

test('r1 «metti la radio sulle cuffie»: un sito che chiede l\'elenco dei dispositivi di continuo non ne legge i nomi', async ({ app, openTab, testServer }) => {
  await computerFinto(app, { audio: { ...AUDIO, sessioni: [], uscite: [
    { id: 'casse', nome: 'Fake Default Audio Output', breve: 'Casse', icona: 'casse', attuale: true },
    { id: 'cuffie', nome: 'Fake Audio Output 1', breve: 'Cuffie', icona: 'cuffie' }] } });
  const src = testServer.asset(wav(120), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><title>Lofi radio</title><audio id="a" src="${src}" autoplay loop></audio><script>
    window.visti = [];
    async function giro() {
      for (;;) {
        try { for (const d of await navigator.mediaDevices.enumerateDevices()) if (d.label && !visti.includes(d.label)) visti.push(d.label); }
        catch (e) { await new Promise((r) => setTimeout(r, 5)); }
      }
    }
    for (let i = 0; i < 8; i += 1) giro();
  </script>`);
  await expect.poll(async () => (await comanda(app, { elenca: true })).audio.programmi.length, { timeout: 10_000 }).toBe(1);
  const r = await comanda(app, { programma: 'lofi', uscita: 'cuffie' });
  expect(r.ok).toBe(true);
  expect(await page.evaluate(() => a.sinkId)).not.toBe('');
  // Ogni ripartenza ricerca l'uscita: è un'altra occasione per il sito.
  await page.evaluate(async () => { for (let i = 0; i < 10; i += 1) { a.pause(); await a.play(); await new Promise((ok) => setTimeout(ok, 100)); } });
  expect(await page.evaluate(() => visti)).toEqual([]);
});
