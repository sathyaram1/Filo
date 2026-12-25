import { join } from 'node:path';
import { test } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';

async function computer(app) {
  await app.evaluate(async () => {
    globalThis.__pc = { batteria: { livello: 70 }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 40, muto: false }, wifi: { acceso: true } };
    const S = (id, nome, extra = {}) => ({ pid: 100, id, nome, volume: 60, muto: false, attivo: true, uscita: 'casse', flussi: [1], ...extra });
    globalThis.__audio = { ok: true, porta: true,
      uscite: [{ id: 'casse', nome: 'Fake Default Audio Output', breve: 'Casse', icona: 'casse', attuale: true }, { id: 'cuffie', nome: 'Fake Audio Output 1', breve: 'WH-1000XM4', icona: 'cuffie' }],
      ingressi: [{ id: 'interno', nome: 'Microfono interno', attuale: true }], sessioni: [S('spotify', 'Spotify'), S('zoom', 'Zoom'), S('zoom2', 'Zoom Rooms')] };
    globalThis.__chiamate = [];
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [{ nome: 'WH-1000XM4', indirizzo: 'AA:BB:CC:DD:EE:FF', collegato: false }] }; }, async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
      async btCollega(p) { globalThis.__chiamate.push(['bt', p]); return { ok: true }; },
      async audioElenco() { return JSON.parse(JSON.stringify(globalThis.__audio)); },
      async volume(p) { globalThis.__chiamate.push(['pc', p]); const v = globalThis.__pc.volume; const prima = v.livello; if (p.livello != null) v.livello = p.livello; if (p.passo != null) v.livello += p.passo; if (p.muto != null) v.muto = p.muto; return { ok: true, volume: v.livello, muto: v.muto, prima }; },
      async audioProgramma(p) { globalThis.__chiamate.push(['prog', p]); const x = globalThis.__audio.sessioni.find((y) => y.id === p.programma); const prima = x.volume; if (p.livello != null) x.volume = p.livello; if (p.passo != null) x.volume += p.passo; if (p.muto != null) x.muto = p.muto; return { ok: true, volume: x.volume, muto: x.muto, prima }; },
      async audioUscita(p) { globalThis.__chiamate.push(['usc', p]); if (!p.programma) for (const x of globalThis.__audio.uscite) x.attuale = x.id === p.uscita; return { ok: true }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  });
}
const V = (a, name = 'VOLUME') => ({ toolCalls: [{ id: `v${Math.random()}`, name, arguments: JSON.stringify(a) }] });
const casi = {
  'elenca poi programma': [[V({ elenca: true }), V({ programma: 'Spotify', verso: 'giu' }), { text: 'Fatto.' }]],
  'elenca poi computer': [[V({ elenca: true }), V({ livello: 20 }), { text: 'Fatto.' }]],
  'ambiguo poi esatto': [[V({ programma: 'zoo', verso: 'giu' }), V({ programma: 'Zoom Rooms', verso: 'giu' }), { text: 'Fatto.' }]],
  'minuscolo poi uscita': [[V({ programma: 'spotify', livello: 20 }), V({ uscita: 'cuffie' }), { text: 'Fatto.' }]],
  'messaggio dopo': [[V({ programma: 'spotify', livello: 20 }), { text: 'Fatto.' }], [V({ livello: 20 }), { text: 'Fatto.' }]],
  'bluetooth elenca poi collega': [[V({ elenca: true }, 'BLUETOOTH'), V({ collega: true, nome: 'WH-1000XM4' }, 'BLUETOOTH'), { text: 'Fatto.' }]],
  'solo': [[V({ programma: 'Spotify', verso: 'giu' }), { text: 'Fatto.' }]],
};
for (const [n, turni] of Object.entries(casi)) {
  test(n, async ({ app }) => {
    await computer(app);
    const page = await home(app);
    for (const giri of turni) {
      await modelloFinto(app, giri);
      await chiedi(page, 'abbassa un po\' la musica');
      await page.waitForTimeout(2500);
    }
    const c = await chiamateAlModello(app);
    console.log(`== ${n}\n`, await app.evaluate(() => JSON.stringify(globalThis.__chiamate)), '\n', c.at(-1).filter((m) => m.role === 'tool').map((m) => String(m.content).replace(/\n/g, ' ').slice(-230)).join('\n '));
    await page.screenshot({ path: join('tests', '.shots', `g3b-${n.replace(/ /g, '-')}.png`) });
  });
}
