// Verifica #1696, giro 1: le strade della richiesta che il lavoro non prova da sé (sveglia, aggiornamento, batteria).
import { test, expect } from '../../fixtures/electron.mjs';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const NEWTAB = 'filo://newtab/';

async function trovaHome(app, timeout = 10_000) {
  const fine = Date.now() + timeout;
  while (Date.now() < fine) {
    const p = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab') && !w.url().includes('incognito'); } catch (_) { return false; } });
    if (p) { await p.waitForLoadState('domcontentloaded'); return p; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('home non trovata');
}

test('sveglia: una bozza su più righe con emoji, «Sposta» premuto due volte, e Ctrl+Z la riporta intera', async ({ app, openTab }) => {
  const page = await openTab(NEWTAB);
  await page.waitForLoadState('domcontentloaded');
  await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'SVEGLIA', time: '06:30', label: 'palestra' });
  const card = page.locator('#accade .dash-carta', { hasText: 'palestra' });
  await expect(card).toBeVisible({ timeout: 10_000 });
  const campo = page.locator('#input');
  await campo.click();
  await page.keyboard.type('Caro condominio 🏠');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('il riscaldamento <b>non</b> va');
  const bozza = await campo.inputValue();
  expect(bozza).toContain('\n');
  await card.hover();
  await card.getByRole('button', { name: 'Sposta', exact: true }).click();
  await card.hover();
  await card.getByRole('button', { name: 'Sposta', exact: true }).click();
  await expect(campo).toHaveValue('Sposta la sveglia «palestra» alle ');
  await page.keyboard.press('ControlOrMeta+z');
  if ((await campo.inputValue()) !== bozza) await page.keyboard.press('ControlOrMeta+z');
  await expect(campo).toHaveValue(bozza);
});

function cacheFinta(versione) {
  const dati = cartellaTemporanea('filo-ver-1696-');
  const cache = join(dati, 'cache', 'pending');
  mkdirSync(cache, { recursive: true });
  const file = join(cache, 'Filo-Setup.exe');
  const contenuto = `MZ installatore finto ${versione}`;
  writeFileSync(file, contenuto);
  const sha512 = createHash('sha512').update(contenuto).digest('base64');
  writeFileSync(join(cache, 'update-info.json'), JSON.stringify({ fileName: 'Filo-Setup.exe', sha512, isAdminRightsRequired: false }));
  return { dati, file };
}

for (const piattaforma of ['win32', 'linux']) {
  test(`aggiornamento già scaricato dopo «Installa»: «Annulla» lo toglie, e né la chiusura né l'apertura dopo lo installano (${piattaforma})`, async ({ app, shell }) => {
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    const home = await trovaHome(app);
    const { dati, file } = cacheFinta('0.2.240');
    await app.evaluate(async (_e, { c, p }) => {
      const U = globalThis.__filoUpdater;
      globalThis.__prova = U.perProva({ piattaforma: p, versione: '0.2.233', cartella: c, avvisoVero: false });
      await globalThis.SN_STORAGE.updateSettings({ aggiornamenti: { automatici: false } });
      await U.avviaAggiornatore(globalThis.__prova.finto, { automatici: false, chiesta: null, annuncia: () => globalThis.__filoHandlers.broadcastLiveUpdate() });
      globalThis.__prova.finto.emit('update-available', { version: '0.2.240', tag: 'v0.2.240' });
    }, { c: dati, p: piattaforma });
    const carta = home.locator('#accade .dash-carta[data-tipo="avviso"]', { hasText: /0\.2\.240/ }).first();
    await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Installa', { timeout: 8_000 });
    await carta.locator('.dash-carta-az.principale').click();
    await expect.poll(() => app.evaluate(() => globalThis.__prova.registro.scaricamenti), { timeout: 5_000 }).toBe(1);
    await app.evaluate((_e, f) => { globalThis.__prova.finto.emit('update-downloaded', { version: '0.2.240', downloadedFile: f }); }, file);
    const annulla = home.locator('#accade .dash-carta[data-tipo="avviso"] .dash-carta-az', { hasText: 'Annulla' }).first();
    await expect(annulla).toBeVisible({ timeout: 8_000 });
    await annulla.click();
    await expect(home.locator('#accade .dash-carta[data-tipo="avviso"] .dash-carta-az.principale', { hasText: 'Installa' })).toHaveCount(1, { timeout: 5_000 });
    await expect(home.locator('#accade .dash-carta', { hasText: 'Riavvia e aggiorna' })).toHaveCount(0);
    expect(await app.evaluate(() => globalThis.__prova.finto.autoInstallOnAppQuit === true)).toBe(false);
    expect(await app.evaluate(async () => globalThis.SN_STORAGE.getRaw(globalThis.SN_CONST.STORAGE_KEYS.AGGIORNAMENTO_CHIESTO, null))).toBe(null);
    const partito = await app.evaluate(() => globalThis.__filoUpdater.installaAllAvvioSeServe({ aggiornamenti: { automatici: false } }, { forza: true }));
    expect(partito).toBe(false);
    expect(await app.evaluate(() => globalThis.__prova.registro.lanciati.length)).toBe(0);
  });
}

test('in carica, utente fermo davanti alla home (Windows e Mac): il livello che sale si aggiorna senza toccare niente', async ({ app, openTab }) => {
  const lettura = (livello) => ({
    batteria: { livello, inCarica: true, collegata: true },
    rete: { online: true, tipo: 'wifi', nome: 'Casa' },
    bluetooth: { acceso: true, dispositivi: [] },
  });
  await app.evaluate(async (_, l) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
  }, lettura(40));
  const page = await openTab(NEWTAB);
  const voce = page.locator('#altro .dash-sis-voce[data-voce="batteria"]');
  await expect(voce).toHaveText('40%', { timeout: 10_000 });
  const giro = await app.evaluate(() => {
    const P = globalThis.SN_SISTEMA_MAIN._perProve;
    P.rada(2_000);
    P.inattivita('idle');
    return P.GIRO_MS;
  });
  await expect.poll(() => app.evaluate(() => globalThis.SN_SISTEMA_MAIN._perProve.attivo()), { timeout: giro * 3 }).toBe(false);
  await app.evaluate((_, l) => { globalThis.__sistemaFinto = l; }, lettura(75));
  try {
    await expect(voce).toHaveText('75%', { timeout: giro * 5 });
  } finally {
    await app.evaluate(() => { const P = globalThis.SN_SISTEMA_MAIN._perProve; P.inattivita(); P.rada(); }).catch(() => {});
  }
});
