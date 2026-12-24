// #2406 giro 3 — l'incontro dei due lavori sulla stessa sonda: volume e uscita della scheda contro pausa e «rimettimi la musica».
import path from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });

const comanda = (app, q) => app.evaluate((_, r) => globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'volume', ...r }), q);
const lettori = (app, cosa) => app.evaluate(({ BrowserWindow }, [f, c]) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return process.mainModule.require(f)[c](tm.tabs.find((x) => x.title === 'Lofi radio').view.webContents);
}, [path.join(process.cwd(), 'src', 'main', 'tabs', 'lettoriDellaPagina.js'), cosa]);

for (const [dove, crea] of [
  ['fuori dal documento', 'new Audio()'],
  ['in un componente chiuso', "document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'closed' }).appendChild(new Audio())"],
]) {
  test(`il lettore ${dove} portato al 20% sulle cuffie, messo in pausa e ripreso da Filo resta lì`, async ({ app, openTab, testServer }) => {
    await app.evaluate(() => globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      audioElenco: async () => ({ ok: true, porta: false, ingressi: [], sessioni: [], uscite: [
        { id: 'casse', nome: 'Fake Default Audio Output', breve: 'Casse', icona: 'casse', attuale: true },
        { id: 'cuffie', nome: 'Fake Audio Output 1', breve: 'Cuffie', icona: 'cuffie' }] }),
    }));
    const page = await testServer.openReady(openTab, `<!doctype html><title>Lofi radio</title><body><script>
      const sr = 8000, n = sr * 60, b = new ArrayBuffer(44 + n * 2), d = new DataView(b);
      const s = (o, t) => { for (let i = 0; i < t.length; i++) d.setUint8(o + i, t.charCodeAt(i)); };
      s(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true);
      d.setUint16(22, 1, true); d.setUint32(24, sr, true); d.setUint32(28, sr * 2, true); d.setUint16(32, 2, true);
      d.setUint16(34, 16, true); s(36, 'data'); d.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) d.setInt16(44 + i * 2, 8000 * Math.sin(i / 3), true);
      var a = ${crea}; a.src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); a.loop = true; a.play();
    </script></body>`);
    await expect.poll(async () => (await comanda(app, { elenca: true })).audio.programmi.length).toBe(1);
    expect((await comanda(app, { programma: 'lofi', livello: 20 })).ok).toBe(true);
    expect((await comanda(app, { programma: 'lofi', uscita: 'cuffie' })).ok).toBe(true);
    const com = () => page.evaluate(() => [a.paused, Math.round(a.volume * 100), a.sinkId !== '']);
    expect(await com()).toEqual([false, 20, true]);

    expect(await lettori(app, 'premiPausa')).toBe(1);
    expect(await com()).toEqual([true, 20, true]);
    expect(await lettori(app, 'premiPlay')).toBe('suona');
    await page.waitForTimeout(600);
    expect(await com()).toEqual([false, 20, true]);
    // E dopo la ripresa Filo lo comanda ancora.
    expect((await comanda(app, { programma: 'lofi', livello: 50 })).ok).toBe(true);
    expect((await com())[1]).toBe(50);
  });
}
