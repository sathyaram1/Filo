// Verifica #3492 giro 5, rilievo 3: un flusso senza fine suona senza essere scaricato una seconda volta.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { musica } from '../../helpers/audioDiProva.mjs';
import { lettori } from './lettore.mjs';

test('r3 una radio in diretta ha una connessione sola e non resta su «Ascolto il file…»', async ({ app, openTab }) => {
  const wav = musica(20);
  // Un'intestazione che dichiara una durata enorme: così si presenta una diretta in wav.
  wav.writeUInt32LE(0xffffffff, 4); wav.writeUInt32LE(0xffffffff, 40);
  let aperte = 0;
  const srv = createServer((q, r) => {
    if (q.url !== '/radio.wav') { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end('<a id="r" href="/radio.wav">radio</a>'); return; }
    r.writeHead(200, { 'Content-Type': 'audio/wav' });
    r.write(wav); aperte += 1;
    const t = setInterval(() => r.write(wav.subarray(44)), 1000);
    q.on('close', () => { clearInterval(t); aperte -= 1; });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const s = await openTab(`http://127.0.0.1:${srv.address().port}/`);
    await s.locator('#r').click();
    await expect.poll(() => lettori(app).length, { timeout: 15_000 }).toBe(1);
    const p = lettori(app).pop();
    await p.waitForTimeout(8000);
    expect(aperte, 'la diretta è scaricata più di una volta').toBeLessThanOrEqual(1);
    await expect(p.locator('#proposte')).not.toContainText('Ascolto il file');
  } finally { srv.closeAllConnections(); srv.close(); }
});
