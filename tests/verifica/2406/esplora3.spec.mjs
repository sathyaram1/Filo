import { join } from 'node:path';
import { test } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const wav = (() => { const sr = 8000, n = sr * 120, w = Buffer.alloc(44 + n * 2); w.write('RIFF', 0); w.writeUInt32LE(36 + n * 2, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(1, 22); w.writeUInt32LE(sr, 24); w.writeUInt32LE(sr * 2, 28); w.writeUInt16LE(2, 32); w.writeUInt16LE(16, 34); w.write('data', 36); w.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i += 1) w.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), 44 + i * 2); return w; })();

async function computer(app) {
  await app.evaluate(async () => {
    globalThis.__pc = { batteria: { livello: 70 }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 40, muto: false }, wifi: { acceso: true } };
    const S = (id, nome) => ({ pid: 100, id, nome, volume: 60, muto: false, attivo: true, uscita: 'casse', flussi: [1] });
    globalThis.__audio = { ok: true, porta: true,
      uscite: [{ id: 'casse', nome: 'Fake Default Audio Output', breve: 'Casse', icona: 'casse', attuale: true }, { id: 'cuffie', nome: 'Fake Audio Output 1', breve: 'WH-1000XM4', icona: 'cuffie' }],
      ingressi: [], sessioni: [S('spotify', 'Spotify')] };
    globalThis.__chiamate = [];
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [{ nome: 'WH-1000XM4', indirizzo: 'AA:BB:CC:DD:EE:FF', collegato: false }] }; }, async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
      async btCollega(p) { globalThis.__chiamate.push(['bt', p]); return { ok: true, nome: 'WH-1000XM4' }; },
      async audioElenco() { return JSON.parse(JSON.stringify(globalThis.__audio)); },
      async volume(p) { globalThis.__chiamate.push(['pc', p.livello, p.passo]); const v = globalThis.__pc.volume; const prima = v.livello; if (p.livello != null) v.livello = p.livello; if (p.passo != null) v.livello += p.passo; return { ok: true, volume: v.livello, muto: v.muto, prima }; },
      async audioProgramma(p) { globalThis.__chiamate.push(['prog', p.programma, p.livello]); const x = globalThis.__audio.sessioni.find((y) => y.id === p.programma); const prima = x.volume; if (p.livello != null) x.volume = p.livello; return { ok: true, volume: x.volume, muto: x.muto, prima }; },
      async audioUscita(p) { globalThis.__chiamate.push(['usc', p.programma, p.uscita]); if (!p.programma) for (const x of globalThis.__audio.uscite) x.attuale = x.id === p.uscita; return { ok: true }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  });
}
let k = 0;
const V = (a, name = 'VOLUME') => ({ id: `v${k += 1}`, name, arguments: JSON.stringify(a) });
const uno = (...c) => [{ toolCalls: c }, { text: 'Fatto.' }];
const casi = {
  'volume del computer due volte': [uno(V({ verso: 'giu' })), uno(V({ verso: 'giu' }))],
  'Spotify scritto giusto due volte': [uno(V({ programma: 'Spotify', verso: 'giu' })), uno(V({ programma: 'Spotify', verso: 'giu' }))],
  'youtube due volte': [uno(V({ programma: 'youtube', verso: 'giu' })), uno(V({ programma: 'youtube', verso: 'giu' }))],
  'youtube sulle cuffie poi timer': [uno(V({ programma: 'youtube', uscita: 'cuffie' })), uno(V({ minuti: 5, nome: 'pasta' }, 'IMPOSTA_TIMER'))],
  'due nello stesso giro': [uno(V({ programma: 'youtube', verso: 'giu' }), V({ uscita: 'cuffie' }))],
  'collega le cuffie poi volume': [uno(V({ collega: true, nome: 'cuffie wh' }, 'BLUETOOTH')), uno(V({ verso: 'giu' }))],
};
for (const [n, turni] of Object.entries(casi)) {
  test(n, async ({ app, openTab, testServer }) => {
    await computer(app);
    const src = testServer.asset(wav, 'audio/wav');
    await testServer.openReady(openTab, `<!doctype html><title>lofi hip hop radio - YouTube</title><audio id=a autoplay src="${src}"></audio>`);
    await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.activate(tm.tabs.find((t) => t.view.webContents.getURL().startsWith('filo://newtab')).id); });
    const page = await home(app);
    for (const giri of turni) {
      await modelloFinto(app, giri);
      await chiedi(page, 'abbassa un po\'');
      await page.waitForTimeout(2200);
    }
    const el = await app.evaluate(() => globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'volume', elenca: true }));
    console.log(`== ${n}\n`, await app.evaluate(() => JSON.stringify(globalThis.__chiamate)), JSON.stringify(el.audio.programmi.map((x) => [x.nome, x.volume, x.uscita])), '\n CONFERME:', JSON.stringify(await page.locator('#bubbles button').evaluateAll((l) => l.filter((b) => b.offsetParent).map((b) => b.innerText).filter((t) => /volume|audio|timer|colleg/i.test(t)))));
    await page.screenshot({ path: join('tests', '.shots', `g3c-${n.replace(/ /g, '-')}.png`) });
  });
}
