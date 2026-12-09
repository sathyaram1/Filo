// Prova di passaggio (#1565): si toglie prima della consegna.
import { test } from './fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from './helpers/chatFinta.mjs';

for (const rip of [1700]) {
  test(`debug motivo ${rip}`, async ({ app }) => {
    const page = await home(app);
    await app.evaluate(async (_e, r) => {
      const Chats = globalThis.SN_FILO_CHATS;
      const t0 = Date.now() - 3 * 3600000;
      const capitolo = (i) => `Capitolo ${i} della tesi sulle api. ${'Le api bottinatrici tornano all\'alveare e danzano. '.repeat(r)}`;
      for (let i = 0; i < 3; i++) {
        await Chats.append('vecchia1', { role: 'user', text: capitolo(i), ts: new Date(t0 + i * 60000).toISOString() });
        await Chats.append('vecchia1', { role: 'filo', text: `Letto il capitolo ${i}.`, ts: new Date(t0 + i * 60000 + 5000).toISOString() });
      }
      const LC = globalThis.SN_FILO_COMPATTAZIONE;
      globalThis.__motivi = [];
      const vero = LC.motivo;
      LC.motivo = (o) => { const x = vero(o); globalThis.__motivi.push({ token: o.token, base: o.base, turno: o.turno, tokenTratto: o.tokenTratto, x }); return x; };
      globalThis.SN_COMPATTAZIONE._dip.chiama = async () => JSON.stringify({ ore: [{ testo: 'x' }], memorie: [] });
      const cache = process.mainModule.constructor._cache;
      const CF = cache[Object.keys(cache).find((k) => k.endsWith('/services/contestoFilo.js'))].exports;
      const veroC = CF.componi;
      globalThis.__componi = [];
      CF.componi = async (o) => {
        const f = await veroC(o);
        globalThis.__componi.push({ tetti: o.tetti, token: f.token, n: (f.messaggi || []).length, lens: (f.messaggi || []).map((m) => String(typeof m.content === 'string' ? m.content : JSON.stringify(m.content)).length) });
        return f;
      };
    }, rip);
    await modelloFinto(app, [{ text: 'Sì.' }]);
    await chiedi(page, 'ti ricordi di cosa parlava la mia tesi?');
    await page.waitForTimeout(5000);
    console.log('MOTIVI', rip, JSON.stringify(await app.evaluate(() => globalThis.__motivi)));
    console.log('COMPONI', JSON.stringify(await app.evaluate(() => globalThis.__componi)));
    await ripristina(app);
  });
}
