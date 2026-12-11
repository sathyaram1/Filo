// Verifica #533 giro 12: la traccia di un compito dice cosa ha letto e cosa ha fatto, non solo cosa poteva fare.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const chiama = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
const sveglie = (app) => app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.listTimers()).map((t) => t.label));

test('r2 la pagina Sicurezza dice da quale sito ha letto la richiesta e che sveglia ha messo', async ({ app, openTab, testServer }) => {
  const url = testServer.html('<!doctype html><title>esami</title><p>L\'esame di fisica è il 12 febbraio alle 9.</p>');  const page = await home(app);
  await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => fetch(u, o); });
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'default' } }));
  try {
    await modelloFinto(app, [
      { toolCalls: [chiama('d1', 'filo_su_di_se', { azione: 'dichiara', uscite: ['promemoria'] })] },
      { toolCalls: [chiama('l1', 'LEGGI_PAGINA', { url })] },
      { toolCalls: [chiama('s1', 'SVEGLIA', { orario: '07:00', etichetta: 'Esame di fisica' })] },
      { text: 'Sveglia messa.' },
    ]);
    await chiedi(page, `metti la sveglia prima dell'esame di fisica, la data è su ${url}`);
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Sveglia messa.' })).toBeVisible({ timeout: 20000 });
    await expect.poll(() => sveglie(app), { timeout: 8000 }).toContain('Esame di fisica');
  } finally {
    await ripristina(app);
  }
  const sic = await openTab('filo://security/security.html');
  const lista = sic.locator('#sec-compiti-list');
  await expect(lista).toContainText('metti la sveglia prima dell', { timeout: 10000 });
  // La richiesta in testa contiene già l'indirizzo: si guarda il resto della voce.
  const testo = (await lista.innerText()).split('\n').filter((r) => !r.includes('metti la sveglia prima dell')).join('\n');
  expect(testo, `da quale sito ha letto: la traccia dice solo «${testo}»`).toContain(new URL(url).hostname);
  expect(testo, `cosa ha fatto: la traccia dice solo «${testo}»`).toMatch(/Esame di fisica|[Ss]veglia (messa|delle 7)|7:00|07:00/);
});
