import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const foto = (page, n) => page.screenshot({ path: join('tests', '.shots', `g3-${n}.png`) });

const wav = (() => { const sr = 8000, n = sr * 120, w = Buffer.alloc(44 + n * 2); w.write('RIFF', 0); w.writeUInt32LE(36 + n * 2, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(1, 22); w.writeUInt32LE(sr, 24); w.writeUInt32LE(sr * 2, 28); w.writeUInt16LE(2, 32); w.writeUInt16LE(16, 34); w.write('data', 36); w.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i += 1) w.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), 44 + i * 2); return w; })();

async function computer(app, sessioni) {
  await app.evaluate(async (_, s) => {
    globalThis.__pc = { batteria: { livello: 70 }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 40, muto: false }, wifi: { acceso: true } };
    globalThis.__audio = { ok: true, porta: true,
      uscite: [{ id: 'casse', nome: 'Fake Default Audio Output', breve: 'Casse', icona: 'casse', attuale: true }, { id: 'cuffie', nome: 'Fake Audio Output 1', breve: 'Cuffie', icona: 'cuffie' }],
      ingressi: [{ id: 'interno', nome: 'Microfono interno', attuale: true }], sessioni: s };
    globalThis.__chiamate = [];
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; }, async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
      async audioElenco() { return JSON.parse(JSON.stringify(globalThis.__audio)); },
      async volume(p) { const v = globalThis.__pc.volume; const prima = v.livello; if (p.livello != null) v.livello = p.livello; if (p.passo != null) v.livello += p.passo; if (p.muto != null) v.muto = p.muto; return { ok: true, volume: v.livello, muto: v.muto, prima }; },
      async audioProgramma(p) { globalThis.__chiamate.push(p); const x = globalThis.__audio.sessioni.find((y) => y.id === p.programma); if (!x) return { ok: false, errore: 'programma-muto' }; const prima = x.volume; if (p.livello != null) x.volume = p.livello; if (p.passo != null) x.volume += p.passo; if (p.muto != null) x.muto = p.muto; return { ok: true, volume: x.volume, muto: x.muto, prima }; },
      async audioUscita(p) { globalThis.__chiamate.push(p); if (p.programma) globalThis.__audio.sessioni.find((x) => x.id === p.programma).uscita = p.uscita || 'casse'; else for (const x of p.flusso === 'ingresso' ? globalThis.__audio.ingressi : globalThis.__audio.uscite) x.attuale = x.id === p.uscita; return { ok: true }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  }, sessioni);
}
const comanda = (app, q) => app.evaluate((_, r) => globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'volume', ...r }), q);
const S = (id, nome, extra = {}) => ({ pid: 100, id, nome, volume: 60, muto: false, attivo: true, uscita: 'casse', flussi: [1], ...extra });

test('scheda delicata, in chat e nel registro', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await computer(app, [S('spotify', 'Spotify')]);
  const src = testServer.asset(wav, 'audio/wav');
  const corpo = `<audio id=a autoplay src="${src}"></audio>`;
  const p1 = await testServer.openReady(openTab, `<!doctype html><title>Conto di Mario Rossi: saldo 1234</title>${corpo}`);
  const p2 = await testServer.openReady(openTab, `<!doctype html><title>Una canzone dal titolo davvero lunghissimo che non finisce mai e poi mai, dal vivo a San Siro 2024 - YouTube</title>${corpo}`);
  await expect.poll(async () => (await comanda(app, { elenca: true })).audio.programmi.length).toBe(3);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ security: { pagineDelicate: { siti: ['127.0.0.1'] } } }));
  const e = (await comanda(app, { elenca: true })).audio.programmi.map((x) => [x.nome, x.alModello, x.volume, x.attivo]);
  console.log('ELENCO', JSON.stringify(e));
  console.log('per titolo', JSON.stringify(await comanda(app, { programma: 'conto', livello: 30 })));
  console.log('per canzone', JSON.stringify(await comanda(app, { programma: 'youtube', livello: 35 })));
  console.log('volumi', await p1.evaluate(() => a.volume), await p2.evaluate(() => a.volume));
  console.log('per sito', JSON.stringify(await comanda(app, { programma: '127.0.0.1', livello: 40 })));
  await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.activate(tm.tabs.find((t) => t.view.webContents.getURL().startsWith('filo://newtab')).id); });
  const page = await home(app);
  await modelloFinto(app, [{ toolCalls: [{ id: 'v', name: 'VOLUME', arguments: '{"elenca":true}' }] }, { toolCalls: [{ id: 'v2', name: 'VOLUME', arguments: '{"programma":"youtube","verso":"giu"}' }] }, { text: 'Fatto.' }]);
  await chiedi(page, 'abbassa youtube');
  await page.waitForTimeout(3000);
  const c = await chiamateAlModello(app);
  console.log('AL MODELLO', JSON.stringify(c.at(-1).filter((m) => m.role === 'tool').map((m) => m.content)));
  console.log('titolo vero nel contesto:', /Mario Rossi|San Siro/.test(JSON.stringify(c)));
  await foto(page, 'chat');
  await page.locator('#altro .dash-sis-voce[data-voce="volume"]').click();
  await page.waitForTimeout(1500);
  await foto(page, 'app');
  await page.locator('#volumeApp .dash-vol-prog', { hasText: 'Mario' }).locator('.dash-vol-muto').click();
  await page.waitForTimeout(500);
  await modelloFinto(app, [{ text: 'ok' }]);
  await chiedi(page, 'ciao');
  await page.waitForTimeout(2500);
  const c2 = await chiamateAlModello(app);
  const t = JSON.stringify(c2);
  console.log('dopo il clic, titolo nel contesto:', /Mario Rossi|San Siro/.test(t), (t.match(/.{200}pagina delicata.{200}/g) || []).slice(0, 3));
  await foto(page, 'chat2');
});

test('la stessa richiesta con strade insolite', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await computer(app, [S('spotify', 'Spotify'), S('chrome', 'Google Chrome'), S('zoom', 'Zoom', { attivo: false })]);
  const src = testServer.asset(wav, 'audio/wav');
  const pag = (t) => `<!doctype html><title>${t}</title><audio id=a autoplay src="${src}"></audio>`;
  await testServer.openReady(openTab, pag('Lofi radio'));
  await testServer.openReady(openTab, pag('Lofi radio'));
  await testServer.openReady(openTab, pag('Spotify'));
  await expect.poll(async () => (await comanda(app, { elenca: true })).audio.programmi.length).toBe(6);
  const d = async (q) => { const r = await comanda(app, q); console.log(JSON.stringify(q), '=>', JSON.stringify({ ok: r.ok, programma: r.programma, uscita: r.uscita, volume: r.volume, muto: r.muto, prima: r.prima, frase: r.frase, candidati: r.candidati, annulla: r.annulla, trovati: r.trovati })); return r; };
  await d({ programma: 'lofi', verso: 'giu' });
  await d({ programma: 'lofi radio (2)', verso: 'giu' });
  await d({ programma: 'Spotify', verso: 'giu' });
  await d({ programma: 'spotify (2)', livello: 0 });
  await d({ programma: 'spotify (2)', verso: 'su' });
  await d({ programma: 'spotfy', livello: 300 });
  await d({ programma: 'crome', muto: 'si' });
  await d({ programma: '   ', livello: 10 });
  await d({ programma: 'x'.repeat(400), livello: 10 });
  await d({ programma: 'pippo', livello: 10 });
  await d({ programma: 'spotify', uscita: 'cuffie', livello: 20 });
  await d({ programma: 'spotify', uscita: 'predefinita' });
  await d({ programma: 'lofi radio', uscita: 'cuffie' });
  await d({ programma: 'tutte le schede', muto: true });
  await d({ uscita: 'cuffie', microfono: 'interno' });
  await d({ uscita: 'cuffie' });
  await d({ uscita: 'televisore' });
});

test('aspetto', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await computer(app, [S('spotify', 'Spotify'), S('zoom', 'Zoom', { uscita: 'cuffie' }), S('vlc', 'VLC', { attivo: false })]);
  const src = testServer.asset(wav, 'audio/wav');
  await testServer.openReady(openTab, `<!doctype html><title>lofi hip hop radio, beats to relax/study to - YouTube</title><audio id=a autoplay src="${src}"></audio>`);
  await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.activate(tm.tabs.find((t) => t.view.webContents.getURL().startsWith('filo://newtab')).id); });
  const page = await home(app);
  await page.locator('#altro .dash-sis-voce[data-voce="volume"]').click();
  await page.waitForTimeout(1500);
  for (const th of ['light', 'dark']) {
    await app.evaluate((_, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), th);
    await page.waitForTimeout(700);
    await foto(page, `aspetto-${th}`);
  }
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs).setSize(760, 480));
  await page.waitForTimeout(1000);
  await foto(page, 'stretta');
  console.log(await page.evaluate(() => { const r = document.querySelector('#right'); const v = document.querySelector('#volumeApp'); const b = v.getBoundingClientRect(); return JSON.stringify([innerWidth, innerHeight, b, r.scrollHeight, r.clientHeight, v.scrollHeight, v.clientHeight]); }));
});
