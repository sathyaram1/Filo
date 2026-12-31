// Giro 1: dopo un cambio d'uscita, il comando dopo chiede conferma?
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

async function computer(app) {
  await app.evaluate(async () => {
    globalThis.__a = {
      ok: true, porta: true,
      uscite: [
        { id: 'casse', nome: 'Altoparlanti (Realtek Audio)', breve: 'Casse', icona: 'casse', attuale: true },
        { id: 'tv', nome: 'Televisore LG (NVIDIA)', breve: 'Televisore LG', icona: 'schermo' },
      ],
      ingressi: [{ id: 'interno', nome: 'Microfono interno', attuale: true }],
      sessioni: [{ pid: 70, id: 'spotify', nome: 'Spotify', volume: 40, muto: false, attivo: true, uscita: 'casse', flussi: [1] }],
    };
    const A = () => globalThis.__a;
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async audioElenco() { return JSON.parse(JSON.stringify(A())); },
      async volume(p) { return { ok: true, volume: p.livello ?? 45, muto: p.muto ?? false, prima: 45, primaMuto: false }; },
      async audioProgramma(p) { const s = A().sessioni[0]; const prima = s.volume; s.volume = p.livello ?? Math.max(0, Math.min(100, prima + (p.passo || 0))); return { ok: true, volume: s.volume, muto: false, prima }; },
      async audioUscita(p) { if (p.programma) A().sessioni[0].uscita = p.uscita; else for (const x of A().uscite) x.attuale = x.id === p.uscita; return { ok: true }; },
    });
  });
}
test.afterEach(async ({ app }) => {
  await app.evaluate(() => globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null)).catch(() => {});
  await ripristina(app).catch(() => {});
});

for (const [nome, primo, secondo] of [
  ['nome a metà', { uscita: 'televisore' }, { programma: 'Spotify', livello: 90 }],
  ['nome intero', { uscita: 'Televisore LG' }, { programma: 'Spotify', livello: 90 }],
  ['nome intero, poi il computer', { uscita: 'Televisore LG' }, { livello: 20 }],
  ['un programma su un\'uscita', { programma: 'Spotify', uscita: 'Televisore LG' }, { programma: 'Spotify', livello: 90 }],
  ['microfono', { programma: 'Spotify', livello: 10 }, { programma: 'Spotify', livello: 90 }],
]) {
  test(`conferma: ${nome}`, async ({ app }) => {
    await computer(app);
    const page = await home(app);
    for (const [i, q] of [primo, secondo].entries()) {
      await modelloFinto(app, [{ toolCalls: [{ id: `c${i}`, name: 'VOLUME', arguments: JSON.stringify(q) }] }, { text: 'Fatto.' }]);
      await chiedi(page, `richiesta ${i}`);
      const b = page.locator('#bubbles .dash-activity').last();
      await expect(b).toHaveAttribute('data-phase', 'done', { timeout: 15_000 });
      await page.waitForTimeout(400);
      console.log(nome, i, '→', (await b.textContent()).replace(/\s+/g, ' '));
      await ripristina(app);
    }
  });
}
