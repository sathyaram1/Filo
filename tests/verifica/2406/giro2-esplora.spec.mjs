import { execSync } from 'node:child_process';
import { test } from '../../fixtures/electron.mjs';

test.use({ argomentiInPiu: ['--autoplay-policy=no-user-gesture-required'] });
const sh = (c) => { try { return execSync(c, { encoding: 'utf8' }); } catch (e) { return `ERR ${e.message}`; } };
const pactl = (a) => sh(`XDG_RUNTIME_DIR=/tmp/pulse-prova PULSE_SERVER=unix:/tmp/pulse-prova/s pactl ${a}`).trim();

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

test('cuffie staccate', async ({ app, openTab, testServer }) => {
  test.setTimeout(150000);
  await app.evaluate(() => { process.env.NODE_ENV = 'prova-vera'; });
  const m = pactl(`load-module module-null-sink sink_name=usb_cuffie sink_properties=device.description='CuffieUSB'`);
  const src = testServer.asset(wav(120), 'audio/wav');
  const radio = await testServer.openReady(openTab, `<!doctype html><title>Lofi radio</title><body><script>
    var lettore = document.body.appendChild(new Audio(${JSON.stringify(src)})); lettore.loop = true; lettore.play();</script></body>`);
  await radio.waitForTimeout(1500);
  const com = (q) => app.evaluate((_, r) => globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'volume', ...r }), q);
  const r = await com({ programma: 'lofi', uscita: 'CuffieUSB' });
  console.log(JSON.stringify(r));
  await radio.waitForTimeout(800);
  console.log(pactl('list short sinks'), '\n', pactl('list short sink-inputs | grep float'));
  pactl(`unload-module ${m}`);
  for (const t of [1000, 4000, 8000]) {
    await radio.waitForTimeout(t);
    console.log('staccate da', t, 'flussi di Filo:', pactl('list short sink-inputs | grep float'), '| lettore', await radio.evaluate(() => [lettore.paused, lettore.currentTime, lettore.sinkId]),
      '| audible', await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.tabs.map((x) => [x.title, x.audible])));
  }
  await com({ elenca: true });
  await radio.waitForTimeout(1500);
  console.log('dopo una lettura:', pactl('list short sink-inputs | grep float'), await radio.evaluate(() => lettore.sinkId));
});
