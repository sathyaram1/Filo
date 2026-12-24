import { execFileSync } from 'node:child_process';
import { test, expect } from '../../fixtures/electron.mjs';
import { computerFinto, togliComputer, wav, AUDIO } from './aiuti.mjs';

const log = (...a) => console.log('ESP', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
const comanda = (app, q) => app.evaluate((_, r) => globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'volume', ...r }), q);
const schede = async (app) => (await comanda(app, { elenca: true })).audio.programmi.filter((x) => x.id.startsWith('scheda'));
test.afterEach(async ({ app }) => { await togliComputer(app); });

const pa = (...a) => execFileSync('pactl', a, { encoding: 'utf8' });
const flussi = () => pa('list', 'sink-inputs').split('\n\n').map((b) => [/Sink: (\d+)/.exec(b)?.[1], /application.name = "(.*)"/.exec(b)?.[1], /Corked: (\w+)/.exec(b)?.[1]].join(':'));

test.describe('vero', () => {
  test.use({ argomentiInPiu: ['--autoplay-policy=no-user-gesture-required'] });
  test('J uscite vere di PulseAudio, staccata mentre suona', async ({ app, openTab, testServer }) => {
    await computerFinto(app, { audio: { ...AUDIO, sessioni: [], uscite: [{ id: 'casse', nome: 'Casse PC', breve: 'Casse PC', attuale: true }, { id: 'cuffie', nome: 'Cuffie Sony', breve: 'Cuffie Sony' }] } });
    const src = testServer.asset(wav(120), 'audio/wav');
    const page = await testServer.openReady(openTab, `<!doctype html><title>Lofi radio</title><audio id="a" src="${src}" autoplay loop></audio><script>
      window.visti = []; async function giro() { for (;;) { try { (await navigator.mediaDevices.enumerateDevices()).forEach(function (d) { if (d.label && visti.indexOf(d.kind + ':' + d.label) < 0) visti.push(d.kind + ':' + d.label); }); } catch (e) { await new Promise(function (r) { setTimeout(r, 5); }); } } }
      for (var i = 0; i < 8; i += 1) giro();
    </script>`);
    await expect.poll(async () => (await schede(app)).length, { timeout: 10000 }).toBe(1);
    await page.waitForTimeout(1000);
    log('J flussi prima', flussi(), pa('list', 'short', 'sinks'));
    log('J visti prima', await page.evaluate(() => visti));
    log('J porta', await comanda(app, { programma: 'lofi', uscita: 'Cuffie Sony' }));
    await page.waitForTimeout(1500);
    log('J flussi dopo', flussi(), await page.evaluate(() => [a.sinkId.slice(0, 8), a.paused, a.error && a.error.message]));
    log('J visti dopo', await page.evaluate(() => visti));
    const m = pa('list', 'short', 'modules').split('\n').find((r) => r.includes('sink_name=cuffie')).split('\t')[0];
    pa('unload-module', m);
    await page.waitForTimeout(4000);
    const t = await page.evaluate(() => a.currentTime);
    await page.waitForTimeout(1500);
    log('J staccata', flussi(), await page.evaluate((t0) => [a.sinkId.slice(0, 8), a.paused, a.error && a.error.message, a.currentTime - t0], t));
    await page.evaluate(() => { a.pause(); return a.play().catch((e) => String(e)); });
    await page.waitForTimeout(2000);
    log('J pausa e play', flussi(), await page.evaluate(() => [a.sinkId.slice(0, 8), a.paused, a.error && a.error.message, a.currentTime]));
  });
});
test.describe('finto', () => {
  test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  test('K nomi letti di continuo, riquadro di un altro sito, sposta in altra finestra', async ({ app, openTab, testServer }) => {
    await computerFinto(app, { audio: { ...AUDIO, sessioni: [], uscite: [{ id: 'casse', nome: 'Fake Default Audio Output', breve: 'Casse', attuale: true }, { id: 'cuffie', nome: 'Fake Audio Output 1', breve: 'Cuffie' }] } });
    const src = testServer.asset(wav(120), 'audio/wav');
    const page = await testServer.openReady(openTab, `<!doctype html><title>Lofi radio</title><audio id="a" src="${src}" autoplay loop></audio><script>
      window.visti = []; async function giro() { for (;;) { try { (await navigator.mediaDevices.enumerateDevices()).forEach(function (d) { if (d.label && visti.indexOf(d.kind + ':' + d.label) < 0) visti.push(d.kind + ':' + d.label); }); } catch (e) { await new Promise(function (r) { setTimeout(r, 5); }); } } }
      for (var i = 0; i < 8; i += 1) giro();
    </script>`);
    await expect.poll(async () => (await schede(app)).length, { timeout: 10000 }).toBe(1);
    log('K porta', await comanda(app, { programma: 'lofi', uscita: 'cuffie' }));
    await page.waitForTimeout(1500);
    log('K visti dopo', await page.evaluate(() => visti));
    await page.evaluate(async () => { for (let i = 0; i < 20; i += 1) { a.pause(); await a.play(); await new Promise((r) => setTimeout(r, 100)); } });
    log('K visti dopo 20 play', await page.evaluate(() => visti));
  });
});
