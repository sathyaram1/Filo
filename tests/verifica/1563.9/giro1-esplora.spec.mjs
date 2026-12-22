// #1563.9 giro 1: esplorazione, altre strade per una pagina mai letta legata a una riga del diario.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';

const diario = (app) => app.evaluate(async () => {
  const C = globalThis.SN_COMPATTAZIONE;
  C._dip.chiama = async ({ messages }) => JSON.stringify({
    ore: [...messages[1].content.matchAll(/^\[(\d+)\] \[[^\]]*\] Utente: (.*)$/gm)].map((m) => ({ testo: `10:00 ${m[2]}`, righe: [Number(m[1])] })),
    memorie: [],
  });
  console.log('PRIMA', JSON.stringify(C.compattato(false)), JSON.stringify((await globalThis.SN_IL_FILO.chats({ incognito: false })).map((c) => [c.id, c.app, c.messages.map((m) => [m.role, m.ts, m.text])])));
  let r = null;
  for (let i = 0; i < 5 && !(r && r.fatto); i++) r = await C.compatta({ incognito: false, ora: Date.now() + 5 * 3600000, forza: true });
  console.log('ESITO', JSON.stringify({ ...r, errore: String(r.errore) }).slice(-1500), JSON.stringify((await C.righe(false)).ore));
  return (await C.righe(false)).ore.map((r) => ({ testo: r.testo, fonti: r.fonti }));
});
const visita = (app, nome, fa) => app.evaluate(async (_e, [nome, fa]) => (await globalThis.SN_IL_FILO.registraVisita({ url: `https://${nome}.example/`, titolo: `Pagina ${nome}`, ts: new Date(Date.now() - fa).toISOString() })).id, [nome, fa]);

test('pagine visitate non mandate al modello: la riga non porta la pagina', async ({ app }) => {
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Una carbonara.' }]);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ pagineAlModello: { enabled: false } }));
  const id = await visita(app, 'spenta', 60000);
  try {
    await chiedi(page, 'che si mangia stasera?');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Una carbonara.' })).toBeVisible({ timeout: 20000 });
    expect(JSON.stringify((await chiamateAlModello(app))[0])).not.toContain('Pagina spenta');
    const ore = await diario(app);
    expect(ore.find((r) => r.testo.includes('che si mangia')).fonti).not.toContain(id);
  } finally {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ pagineAlModello: { enabled: true } }));
    await ripristina(app);
  }
});

test('conversazione cancellata fra la pagina e il messaggio: la riga del messaggio non porta la pagina', async ({ app }) => {
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Buonanotte.' }]);
  const id = await visita(app, 'delaltra', 21 * 3600000);
  await app.evaluate(async () => {
    const t = Date.now() - 20 * 3600000;
    await globalThis.SN_FILO_CHATS.append('altra1', { role: 'user', text: 'domanda di mezzo', ts: new Date(t).toISOString() });
    await globalThis.SN_FILO_CHATS.append('altra1', { role: 'filo', text: 'ok', ts: new Date(t + 500).toISOString() });
  });
  try {
    await chiedi(page, 'che ore sono a Tokyo?');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Buonanotte.' })).toBeVisible({ timeout: 20000 });
    expect(JSON.stringify((await chiamateAlModello(app))[0].at(-1))).not.toContain('Pagina delaltra');
    const k = Object.keys(await app.evaluate(() => Object.fromEntries(Object.entries(globalThis.SN_FILO_CHATS).map(([k]) => [k, 1]))));
    console.log(k.join(' '));
    await app.evaluate(() => (globalThis.SN_FILO_CHATS.remove || globalThis.SN_FILO_CHATS.cancella || globalThis.SN_FILO_CHATS.elimina)('altra1'));
    const ore = await diario(app);
    expect(ore.find((r) => r.testo.includes('Tokyo')).fonti).not.toContain(id);
  } finally {
    await ripristina(app);
  }
});
