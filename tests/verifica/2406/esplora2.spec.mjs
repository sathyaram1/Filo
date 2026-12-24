import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { computerFinto, togliComputer, chiamate, appVol, riga, apri, wav, AUDIO } from './aiuti.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
test.afterEach(async ({ app }) => { await togliComputer(app); await ripristina(app).catch(() => {}); });
const log = (...a) => console.log('ESP', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
const comanda = (app, q) => app.evaluate((_, r) => globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'volume', ...r }), q);
const schede = async (app) => (await comanda(app, { elenca: true })).audio.programmi.filter((x) => x.id.startsWith('scheda'));
const USCITE = { ...AUDIO, sessioni: [], uscite: [
  { id: 'casse', nome: 'Fake Default Audio Output', breve: 'Casse', icona: 'casse', attuale: true },
  { id: 'cuffie', nome: 'Fake Audio Output 1', breve: 'Cuffie', icona: 'cuffie' }] };

test('E lettore che sfuma alla pausa: dopo il volume scelto da Filo resta udibile', async ({ app, openTab, testServer }) => {
  await computerFinto(app, { audio: USCITE });
  const src = testServer.asset(wav(120), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><title>Lofi radio</title><body style="padding:30px"><button id="b" style="padding:20px">play/pausa</button>
  <audio id="a" src="${src}" loop></audio><script>
   var a = document.getElementById('a'), base = 0.8, t = null; a.volume = base;
   function sfuma(da, fino, poi) { clearInterval(t); var n = 0; t = setInterval(function () { n += 1; a.volume = Math.max(0, Math.min(1, da + (fino - da) * n / 10)); if (n >= 10) { clearInterval(t); poi && poi(); } }, 30); }
   document.getElementById('b').onclick = function () { if (a.paused) { a.volume = 0; a.play(); sfuma(0, base); } else { sfuma(a.volume, 0, function () { a.pause(); }); } };
  </script></body>`);
  const vol = () => page.evaluate(() => a.volume.toFixed(2));
  await page.locator('#b').click(); await page.waitForTimeout(1500);
  log('E suona', await vol(), await schede(app));
  log('E regola', await comanda(app, { programma: 'lofi', livello: 30 }), await vol());
  await page.waitForTimeout(1500);
  await page.locator('#b').click(); await page.waitForTimeout(1500);
  log('E pausa', await vol(), await schede(app));
  await page.locator('#b').click(); await page.waitForTimeout(2000);
  log('E riparte', await vol(), await schede(app));
});

test('F nomi delle uscite letti da un sito che chiede di continuo', async ({ app, openTab, testServer }) => {
  await computerFinto(app, { audio: USCITE });
  const src = testServer.asset(wav(120), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><title>Lofi radio</title><audio id="a" src="${src}" autoplay loop></audio><script>
   window.visti = []; setInterval(async function () { try { (await navigator.mediaDevices.enumerateDevices()).forEach(function (d) { if (d.label && visti.indexOf(d.kind + ':' + d.label) < 0) visti.push(d.kind + ':' + d.label); }); } catch (e) {} }, 20);
  </script>`);
  await expect.poll(async () => (await schede(app)).length).toBe(1);
  log('F prima', await page.evaluate(() => visti));
  log('F porta', await comanda(app, { programma: 'lofi', uscita: 'cuffie' }));
  await page.waitForTimeout(1000);
  log('F dopo', await page.evaluate(() => visti));
});

test('G web audio, riquadro, cambio pagina, due schede uguali', async ({ app, openTab, testServer }) => {
  await computerFinto(app, { audio: USCITE });
  const src = testServer.asset(wav(120), 'audio/wav');
  const wa = await testServer.openReady(openTab, `<!doctype html><title>Gioco sintetico</title><script>var c = new AudioContext(), o = c.createOscillator(), g = c.createGain(); g.gain.value = 0.3; o.connect(g).connect(c.destination); o.start(); c.resume();</script>`);
  await wa.waitForTimeout(2500);
  log('G webaudio', await schede(app));
  log('G webaudio regola', await comanda(app, { programma: 'gioco', livello: 30 }));
  log('G webaudio muto', await comanda(app, { programma: 'gioco', muto: true }));
  log('G webaudio dopo muto', await schede(app));
  await wa.waitForTimeout(2500);
  log('G webaudio dopo muto 2.5s', await schede(app));
  const p1 = await testServer.openReady(openTab, `<!doctype html><title>Radio</title><audio id="a" src="${src}" autoplay loop></audio>`);
  const p2 = await testServer.openReady(openTab, `<!doctype html><title>Radio</title><audio id="a" src="${src}" autoplay loop></audio>`);
  await expect.poll(async () => (await schede(app)).length).toBe(3);
  log('G due uguali', (await schede(app)).map((x) => x.nome));
  log('G ambiguo', await comanda(app, { programma: 'radio', livello: 10 }));
  log('G secondo', await comanda(app, { programma: 'Radio (2)', livello: 10 }), await p1.evaluate(() => a.volume), await p2.evaluate(() => a.volume));
  await p2.reload(); await p2.waitForTimeout(2000);
  log('G dopo ricarica', await p2.evaluate(() => a.volume), (await schede(app)).map((x) => [x.nome, x.volume]));
  await p1.evaluate(() => a.pause()); await p1.waitForTimeout(1500);
  log('G in pausa', (await schede(app)).map((x) => [x.nome, x.volume, x.attivo]));
  log('G regola in pausa', await comanda(app, { idProgramma: (await schede(app)).find((x) => !x.attivo && x.volume != null)?.id, livello: 40 }), await p1.evaluate(() => a.volume));
});

test('H chat: elenco, muto di tutto con nome sconosciuto, microfono', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  for (const q of [{ programma: 'pippo', livello: 10 }, { programma: 'spotfy', livello: 10 }, { programma: 'Spotify', verso: 'giu' }, { uscita: 'cuffie' }, { uscita: 'le cuffie sony' }, { uscita: 'wh1000xm4' }, { uscita: 'monitor', livello: 30 },
    { microfono: 'webcam' }, { microfono: 'cuffie' }, { programma: 'spotify', uscita: 'predefinita' }, { programma: 'spotify', uscita: 'casse', livello: 20 }, { programma: '   ', livello: 10 }, { programma: 'x'.repeat(3000), livello: 10 }, { programma: 'suoni di sistema', muto: true }, { elenca: true }]) log('H', q.programma?.length > 50 ? 'lungo' : q, await comanda(app, q));
});

test('I scheda dalla home: riga in chat con titolo ostile', async ({ app, openTab, testServer }) => {
  await computerFinto(app, { audio: USCITE });
  const page = await home(app);
  const src = testServer.asset(wav(120), 'audio/wav');
  const p = await testServer.openReady(openTab, `<!doctype html><title>&lt;img src=x onerror=alert(1)&gt; Radio ${'lunghissimo '.repeat(30)}</title><audio id="a" src="${src}" autoplay loop></audio>`);
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { const t = w._filoTabs?.tabs.find((y) => y.view.webContents.getURL().startsWith('filo://newtab')); if (t) w._filoTabs.activate(t.id); } });
  await apri(page);
  const r = appVol(page).locator('.dash-vol-prog');
  await expect(r).toBeVisible({ timeout: 8000 });
  await page.screenshot({ path: 'tests/.shots/v2406-i1.png' });
  await r.locator('.dash-vol-nome').hover(); await page.waitForTimeout(900);
  await r.click({ button: 'right', position: { x: 60, y: 8 } }); await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/v2406-i2.png' });
  await page.keyboard.press('Escape');
  await modelloFinto(app, [{ toolCalls: [{ id: 'v1', name: 'VOLUME', arguments: JSON.stringify({ programma: 'radio', livello: 20 }) }] }, { text: 'Fatto.' }]);
  await chiedi(page, 'abbassa la radio');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'tests/.shots/v2406-i3.png' });
  log('I', await p.evaluate(() => a.volume));
});
