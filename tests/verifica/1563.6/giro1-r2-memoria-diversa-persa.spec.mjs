import { test, expect } from '../../fixtures/electron.mjs';

test('r2 cancellata per sempre una riga, una memoria diversa e non citata dello stesso tratto entra o aspetta il sì', async ({ app }) => {
  const x = await app.evaluate(async () => {
    const C = globalThis.SN_COMPATTAZIONE;
    const M = globalThis.SN_FILO_MEMORY;
    const Ch = globalThis.SN_FILO_CHATS;
    const t0 = Date.now() - 5 * 3600000;
    const scambio = async (chat, dopo, u, f) => {
      await Ch.append(chat, { role: 'user', text: u, ts: new Date(t0 + dopo).toISOString() });
      await Ch.append(chat, { role: 'filo', text: f, ts: new Date(t0 + dopo + 1000).toISOString() });
    };
    await scambio('gatti', 0, 'ho due gatti, Miso e Pepe', 'Che bei nomi.');
    await scambio('lavoro', 60000, 'lavoro da casa', 'Comodo.');
    const w = await M.scriviLezione('L\'utente ha due gatti, Miso e Pepe.', { fonti: (await globalThis.SN_IL_FILO.chat('gatti', { ids: true })).eids });
    await M.forgetHiddenForever(await M.hideLine({ lezione: { ts: w.riga.ts, text: w.riga.text } }));
    const vero = C._dip.chiama;
    C._dip.chiama = async () => JSON.stringify({ ore: ['19:00 parlato di gatti e di lavoro'], memorie: ['Lavora da casa.'] });
    try { await C.compatta({ incognito: false, motivo: 'prova', forza: true }); } finally { C._dip.chiama = vero; }
    return [...(await M.quaderno()).moduli.flatMap((m) => m.righe), ...(await C.inAttesa())].map((r) => r.testo);
  });
  expect(x).toContain('Lavora da casa.');
});
