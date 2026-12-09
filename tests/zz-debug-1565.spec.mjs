// Prova di passaggio (#1565): si toglie prima della consegna.
import { test } from './fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from './helpers/chatFinta.mjs';

test('debug motivo', async ({ app }) => {
  const page = await home(app);
  await app.evaluate(async () => {
    const Chats = globalThis.SN_FILO_CHATS;
    const t0 = Date.now() - 3 * 3600000;
    const capitolo = (i) => `Capitolo ${i} della tesi sulle api. ${'Le api bottinatrici tornano all\'alveare e danzano. '.repeat(1700)}`;
    for (let i = 0; i < 3; i++) {
      await Chats.append('vecchia1', { role: 'user', text: capitolo(i), ts: new Date(t0 + i * 60000).toISOString() });
      await Chats.append('vecchia1', { role: 'filo', text: `Letto il capitolo ${i}.`, ts: new Date(t0 + i * 60000 + 5000).toISOString() });
    }
    const LC = globalThis.SN_FILO_COMPATTAZIONE;
    globalThis.__motivi = [];
    const vero = LC.motivo;
    LC.motivo = (o) => { const r = vero(o); globalThis.__motivi.push({ ...o, r, lim: LC.limiti({ soglia: o.soglia, base: o.base, turno: o.turno }) }); return r; };
    const C = globalThis.SN_COMPATTAZIONE;
    C._dip.chiama = async () => JSON.stringify({ ore: [{ testo: 'x' }], memorie: [] });
  });
  await modelloFinto(app, [{ text: 'Sì.' }]);
  await chiedi(page, 'ti ricordi di cosa parlava la mia tesi?');
  await page.waitForTimeout(6000);
  console.log('MOTIVI', JSON.stringify(await app.evaluate(() => globalThis.__motivi)));
  console.log('FISSA', JSON.stringify(await app.evaluate(() => ({ statica: globalThis.SN_CONST.PROMPTS.filoChatStatic().length, strumenti: JSON.stringify(globalThis.SN_ACTION_TOOLS.definitions()).length }))));
  await ripristina(app);
});
