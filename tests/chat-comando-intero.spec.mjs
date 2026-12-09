// #2935 — in chat la spiegazione di un comando e il comando stesso si leggono interi: nel diario del lavoro (riga
// «Conferma chiesta», titolo del nodo all'hover), sul bottone che aspetta l'OK e nella chat riaperta. Modello finto.

import { test, expect } from './fixtures/electron.mjs';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';

const SPIEGA_LS = 'Elenco i file della cartella dei progetti per vedere quali sono stati modificati di recente e quali invece sono fermi da mesi, così decidiamo insieme cosa archiviare';
const SPIEGA_MKDIR = 'Creo una cartella nuova dentro quella dei progetti, con un nome lungo che descrive per bene il contenuto, così la ritrovi subito anche fra un anno';
const spazi = (s) => String(s || '').replace(/\s+/g, ' ').trim();

test('#2935 spiegazione e comando si leggono interi nel diario, sul bottone e nella chat riaperta', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('comando-intero-');
  const sotto = join(dir, 'una-cartella-dal-nome-molto-lungo-per-vedere-se-il-comando-resta-intero-in-chat');
  mkdirSync(sotto, { recursive: true });
  const nuova = join(dir, 'archivio-dei-progetti-fermi-da-piu-di-sei-mesi-con-un-nome-che-non-finisce-mai');
  const cmdLs = `ls -la "${sotto}"`;
  const cmdMk = `mkdir "${nuova}"`;
  const ls = { id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: cmdLs, spiegazione: SPIEGA_LS }) };
  const mk = { id: 'c2', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: cmdMk, spiegazione: SPIEGA_MKDIR }) };
  try {
    const page = await home(app);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [{ text: '', toolCalls: [ls] }, { text: 'Ora creo l\'archivio.', toolCalls: [mk] }, { text: 'Aspetto il tuo OK.' }]);
    const t0 = Date.now();
    await chiedi(page, 'sistema i progetti');
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 15_000 });
    const attesa = Date.now() - t0;

    // Prima del sì: sul bottone la spiegazione e il comando interi.
    const bottone = page.locator('.dash-bubble-filo .dash-cmd-btn');
    await expect(bottone).toHaveCount(1, { timeout: 8_000 });
    expect(spazi(await bottone.locator('.dash-cmd-btn-cosa').textContent())).toContain(SPIEGA_MKDIR);
    await expect(bottone.locator('.dash-cmd-btn-codice')).toHaveText(cmdMk);

    // Il diario srotolato: i titoli tagliati coi puntini si leggono interi all'hover.
    const diario = page.locator('.dash-activity').last();
    const testa = diario.locator('.dash-activity-head');
    if (await testa.isVisible()) await testa.click();
    const nodoLs = diario.locator('.dash-activity-seg-head', { hasText: 'Eseguito un comando' });
    await nodoLs.evaluate((t) => { window.__enter = 0; t.addEventListener('mouseenter', () => { window.__enter += 1; }); t.addEventListener('mouseover', () => { window.__over = (window.__over || 0) + 1; }); });
    await nodoLs.hover();
    console.log('ENTER', await page.evaluate(() => [window.__enter, window.__over]));
    console.log('DEBUG', await nodoLs.evaluate((t) => { const e = t.querySelector('.dash-activity-seg-label'); return [e, ...e.querySelectorAll('*')].map((x) => `${x.className}:${x.scrollWidth}/${x.clientWidth}`).join(' ') + ' title=' + t.title + ' html=' + t.outerHTML.slice(0, 100) + ' punto=' + (() => { const r = t.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return h ? h.outerHTML.slice(0, 120) : 'nessuno'; })(); }));
    await expect.poll(async () => spazi(await nodoLs.getAttribute('title')), { message: 'il titolo tagliato si legge all\'hover' })
      .toContain(SPIEGA_LS);
    await page.screenshot({ path: 'tests/.shots/comando-intero-diario.png' });

    // Un clic sul nodo «Conferma chiesta»: la riga dice la domanda intera, a capo, senza puntini.
    const nodoMk = diario.locator('.dash-activity-seg-head', { hasText: 'Conferma chiesta' });
    await nodoMk.click();
    const riga = diario.locator('.dash-activity-row', { hasText: 'Conferma chiesta' });
    await expect(riga).toBeVisible();
    expect(spazi(await riga.textContent())).toContain(SPIEGA_MKDIR);
    const tagliata = await riga.evaluate((el) => [el, ...el.querySelectorAll('*')].some((x) => x.scrollWidth > x.clientWidth + 1));
    expect(tagliata, 'la riga va a capo invece di tagliarsi').toBe(false);
    await page.screenshot({ path: 'tests/.shots/comando-intero-conferma.png' });

    // Il nodo sul filo: il suo titolo, all'hover, sta intero nel fumetto.
    await nodoLs.click();
    await expect(diario.locator('.dash-cmd-cosa')).toHaveText(SPIEGA_LS);
    await expect(diario.locator('.dash-cmd-line')).toHaveText(`$ ${cmdLs}`);
    const presa = diario.locator('.dash-activity-nodo-presa').first();
    await presa.dispatchEvent('mouseenter');
    const hint = page.locator('.dash-filo-hint.dash-filo-hint-vis');
    await expect(hint).toBeVisible();
    expect(spazi(await hint.textContent())).toContain(SPIEGA_LS);
    expect(await hint.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), 'il fumetto va a capo invece di tagliarsi').toBe(true);
    await page.screenshot({ path: 'tests/.shots/comando-intero-fumetto.png' });
    await presa.dispatchEvent('mouseleave');

    // Riaperta: la riga del comando eseguito e il bottone in attesa li dicono interi.
    const id = await app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.find((c) => c.messages.some((m) => m.text === 'sistema i progetti')).id));
    await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
    await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
    const bolla = page.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK.' });
    await expect(bolla).toBeVisible({ timeout: 8_000 });
    const eseguito = bolla.locator('.dash-activity-row', { hasText: 'Comando eseguito' });
    await expect(eseguito).toBeVisible();
    expect(spazi(await eseguito.textContent())).toContain(cmdLs);
    await expect(bolla.locator('.dash-cmd-btn-codice')).toHaveText(cmdMk);
    await page.screenshot({ path: 'tests/.shots/comando-intero-riaperta.png' });
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
    await page.reload();
    await expect(bolla).toBeVisible({ timeout: 8_000 });
    await page.screenshot({ path: 'tests/.shots/comando-intero-riaperta-scuro.png' });
    console.log(`[misura] risposta del turno col modello finto: ${attesa} ms`);
  } finally {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'light' })).catch(() => {});
    await ripristina(app);
    togliCartella(dir);
  }
});
