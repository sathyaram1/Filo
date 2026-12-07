// Verifica #1813.1 giro 1, rilievo 1: «Blocca questo sito» dal menu della scheda promette un sito chiuso che resta aperto.

import { test, expect, idAttiva, schedaSu, apri } from '../../helpers/reteFinta.mjs';
import { tastoDestro, aspettaMenu, scegli } from '../../helpers/menuLinguetta.mjs';

const impostazioni = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security);
const PAGINA_BLOCCATA = /^filo:\/\/error\/error\.html\?.*code=blocked/;

test('r1 su un indirizzo numerico la voce o non compare o chiude davvero il sito, e non mette la stessa voce due volte', async ({ app, shell, rete }) => {
  rete.pagina('127.0.0.1', '/ip', '<h1>LOCALE</h1>');
  const url = `http://127.0.0.1:${rete.port}/ip`;
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { enabled: true, blacklist: [] } } } }));
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await expect.poll(async () => !!(await schedaSu(app, '127.0.0.1')), { timeout: 8000 }).toBe(true);
  const id = await idAttiva(app);
  for (let i = 0; i < 2; i++) {
    await tastoDestro(shell, `.tab[data-id="${id}"]`);
    let voci = [];
    await aspettaMenu(app, (v) => { voci = v; return v.some((x) => /pubblicit/.test(x.testo || '')); });
    if (!voci.some((x) => x.testo === 'Blocca questo sito')) return;
    await scegli(app, 'Blocca questo sito');
    await shell.waitForTimeout(1500);
    const lista = (await impostazioni(app)).siteBlock.blacklist;
    expect(new Set(lista).size).toBe(lista.length);
    const caricata = ((await schedaSu(app, '127.0.0.1')) || {}).caricata || '';
    if (PAGINA_BLOCCATA.test(caricata)) return;
    await shell.keyboard.press('Escape');
  }
  throw new Error('«Blocca questo sito» offerto e scelto, ma la scheda resta sul sito');
});

test('r1 col sito già in lista e il blocco dei siti spento, il menu della scheda offre di bloccarlo e «Riaccendi» lo chiude', async ({ app, shell, rete, avvisi }) => {
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { enabled: false, blacklist: ['sito.test'] } } } }));
  const pagina = rete.pagina('sito.test', '/e', '<h1>SITO</h1>');
  await apri(app, shell, pagina);
  const id = await idAttiva(app);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Blocca questo sito'), 'col blocco spento e il sito in lista il menu non offre di bloccarlo');
  await scegli(app, 'Blocca questo sito');
  const carta = (await avvisi()).locator('.shell-notif', { hasText: 'il blocco dei siti è spento' }).first();
  await expect(carta).toBeVisible({ timeout: 5000 });
  await carta.locator('.shell-notif-action', { hasText: 'Riaccendi' }).click();
  await expect.poll(async () => ((await schedaSu(app, 'sito.test')) || {}).caricata || '', { timeout: 6000 }).toMatch(PAGINA_BLOCCATA);
  expect((await impostazioni(app)).siteBlock.blacklist).toEqual(['sito.test']);
});
