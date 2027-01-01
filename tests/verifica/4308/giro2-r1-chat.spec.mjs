// #4308, giro 2 — ciò che la chat promette sul riavvio: «non riavviare», «stanotte», e cosa dice l'elenco chiesto da lì.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { windowsFinto, pc, giro, carta, fermoDaDueOre } from './finto.mjs';

const MINUTO = 60e3;
const inChat = (app, azione) => app.evaluate(async (_e, a) => {
  const rq = process.mainModule.require;
  const A = rq(rq('node:path').join(process.cwd(), 'src/main/services/azioni/riavvio.js'));
  return A.perModello((await A.RIAVVIO_PC(a)).output);
}, azione);
const righe = (app) => app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.vista().righe.map((r) => r.testo).join(' | '));
async function pronto(app) { await homeIntera(app); const casa = await home(app); await windowsFinto(app); return casa; }

test('r1 dopo «stanotte non riavviare» quella notte il PC non si riavvia', async ({ app }) => {
  await pronto(app);
  await giro(app);
  await inChat(app, { operazione: 'annulla' });
  expect((await fermoDaDueOre(app)).riavvii).toBe(0);
});

test('r2 «riavvia stanotte»: il PC libero non si addormenta prima dell’ora chiesta', async ({ app }) => {
  await pronto(app);
  await inChat(app, { operazione: 'quando', minuti: 240 });
  const svegli = await app.evaluate(async (_e, M) => {
    const g = globalThis.__pc;
    Object.assign(g, { password: false, fermoS: 1200 });
    for (let i = 0; i < 6; i++) { await globalThis.SN_RIAVVIO_PC_MAIN.giro(); g.scarto += 15 * M; g.fermoS += 900; }
    return g.svegli;
  }, MINUTO);
  expect(svegli).toBe(1);
});

test('r3 l’elenco chiesto in chat dice il comando che Filo sta facendo in un’altra chat, o non riavvia', async ({ app }) => {
  await pronto(app);
  await app.evaluate(() => {
    const g = globalThis.__pc;
    g.finestre = [g.f('Excel', 11, 'Conti.xlsx - Excel')];
    const rq = process.mainModule.require;
    rq(rq('node:path').join(process.cwd(), 'src/main/services/lavoriInCorso.js')).inizia({ tipo: 'comando', chat: 'altra', testo: 'ffmpeg -i film.mov film.mp4' });
  });
  await inChat(app, { operazione: 'riavvia' });
  const detto = await righe(app);
  await app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.conferma());
  await new Promise((r) => setTimeout(r, 1500));
  expect(/si interrompe/.test(detto) || (await pc(app, 'riavvii')) === 0, `elenco: ${detto}`).toBe(true);
});

test('r4 senza una lettura di prima, una sincronizzazione in corso non viene interrotta in silenzio', async ({ app }) => {
  await pronto(app);
  await app.evaluate(() => {
    const g = globalThis.__pc;
    g.aspetta = false;
    g.processi = [{ p: 40, e: 'C:\\Nuvola\\Nuvola.exe', cpu: 1 }];
    globalThis.SN_RIAVVIO_PC_MAIN.imposta({ vicino: (_v, pr) => pr.filter((x) => x.p === 40).map(() => ({ exe: 'C:\\Nuvola\\Nuvola.exe', nome: 'Nuvola' })) });
  });
  for (let i = 0; i < 2; i++) await giro(app);
  await app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.chiedi({ da: 'salute' }));
  await new Promise((r) => setTimeout(r, 1500));
  expect([await pc(app, 'riavvii'), await righe(app)]).toEqual([0, expect.stringContaining('Nuvola sta lavorando')]);
});

test('r9 a riavvio da solo spento, «Ricordamelo stasera» riporta la carta la sera', async ({ app }) => {
  const casa = await pronto(app);
  await app.evaluate(async () => {
    globalThis.__pc.scade = Date.now() + 40 * 3600e3;
    await globalThis.SN_STORAGE.updateSettings({ riavvioPc: { acceso: false } });
  });
  await giro(app);
  await expect(carta(casa)).toHaveCount(1);
  const r = await app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.ricorda());
  expect(r.ok).toBe(true);
  await app.evaluate((_e, q) => { globalThis.__pc.scarto = q - Date.now() + 60e3; }, r.quando);
  await giro(app);
  await expect(carta(casa)).toHaveCount(1);
});

test('r6 «riavvia stanotte» dice subito che la sveglia di domattina lo fermerebbe', async ({ app }) => {
  await pronto(app);
  await app.evaluate(async () => {
    await chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.FILO_TIMERS]: [{ id: 'a', kind: 'alarm', label: 'Sveglia', endsAt: new Date(Date.now() + 16 * 3600e3).toISOString() }] });
  });
  expect(await inChat(app, { operazione: 'quando', minuti: 12 * 60 })).toMatch(/sveglia/);
});
