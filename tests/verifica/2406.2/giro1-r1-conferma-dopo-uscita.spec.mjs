// Giro 1, rilievo 1: spostato l'audio in chat su un'uscita detta col suo nome, il comando dopo parte senza chiedere
// conferma, come prima di questo lavoro.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

test.afterEach(async ({ app }) => {
  await app.evaluate(() => globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null)).catch(() => {});
  await ripristina(app).catch(() => {});
});

test('r1 dopo «audio su Televisore LG», «Spotify al 90» parte subito', async ({ app }) => {
  await app.evaluate(() => {
    const a = {
      ok: true, porta: true, ingressi: [],
      uscite: [{ id: 'casse', nome: 'Altoparlanti (Realtek Audio)', breve: 'Casse', icona: 'casse', attuale: true },
        { id: 'tv', nome: 'Televisore LG (NVIDIA)', breve: 'Televisore LG', icona: 'schermo' }],
      sessioni: [{ pid: 70, id: 'spotify', nome: 'Spotify', volume: 40, muto: false, attivo: true, uscita: 'casse', flussi: [1] }],
    };
    globalThis.__a = a;
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async audioElenco() { return JSON.parse(JSON.stringify(a)); },
      async audioProgramma(p) { const prima = a.sessioni[0].volume; a.sessioni[0].volume = p.livello; return { ok: true, volume: p.livello, muto: false, prima }; },
      async audioUscita(p) { for (const x of a.uscite) x.attuale = x.id === p.uscita; return { ok: true }; },
    });
  });
  const page = await home(app);
  const di = async (detto, args) => {
    await modelloFinto(app, [{ toolCalls: [{ id: detto, name: 'VOLUME', arguments: JSON.stringify(args) }] }, { text: 'Fatto.' }]);
    await chiedi(page, detto);
    await expect(page.locator('#bubbles .dash-activity').last()).toHaveAttribute('data-phase', 'done', { timeout: 15_000 });
    await ripristina(app);
  };
  await di('audio su Televisore LG', { uscita: 'Televisore LG' });
  await expect.poll(() => app.evaluate(() => globalThis.__a.uscite.find((x) => x.attuale).id)).toBe('tv');
  await di('Spotify al 90', { programma: 'Spotify', livello: 90 });
  await expect.poll(() => app.evaluate(() => globalThis.__a.sessioni[0].volume), { timeout: 3_000 }).toBe(90);
});
