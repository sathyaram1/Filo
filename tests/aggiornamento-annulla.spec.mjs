// #1350 — la carta dell'aggiornamento: «Annulla» finché l'installazione chiesta con «Installa» non parte (#786.1), anche a
// parole; e una versione «pronta» il cui installatore è sparito non promette più niente (#1039.1). L'aggiornatore è
// finto, nel main; lo scaricamento si ferma solo col gettone, come quello vero.

import { test, expect } from './fixtures/electron.mjs';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { unGiornoDopo } from './helpers/unGiornoDopo.mjs';

const SHOTS = 'tests/.shots';

async function trovaHome(app, timeout = 10_000) {
  const fine = Date.now() + timeout;
  while (Date.now() < fine) {
    const p = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab') && !w.url().includes('incognito'); } catch (_) { return false; } });
    if (p) { await p.waitForLoadState('domcontentloaded'); return p; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('home non trovata');
}

// Un aggiornatore con «Installa gli aggiornamenti da solo» spento: trova 9.9.9, lo scaricamento resta al 37% e si ferma
// solo se il gettone viene annullato. `riavvio`: un avvio nuovo, con la richiesta salvata letta dal disco.
async function aggiornatoreFinto(app, { riavvio = false } = {}) {
  await app.evaluate(async (_e, { riavvio: nuovo }) => {
    const ascolta = {};
    const u = {
      autoDownload: true, autoInstallOnAppQuit: true, scaricamenti: 0, annullati: 0,
      on(e, f) { (ascolta[e] ||= []).push(f); return u; },
      emit(e, ...a) { for (const f of ascolta[e] || []) f(...a); },
      async checkForUpdates() { u.emit('update-available', { version: '9.9.9', tag: 'v9.9.9' }); return {}; },
      downloadUpdate(gettone) {
        u.scaricamenti += 1;
        setTimeout(() => u.emit('download-progress', { percent: 37.4 }), 50);
        return new Promise((ok, no) => {
          if (gettone) gettone.onCancel(() => { u.annullati += 1; const e = Object.assign(new Error('cancelled'), { name: 'CancellationError' }); u.emit('error', e); no(e); });
        });
      },
    };
    globalThis.__aggFinto = u;
    await globalThis.SN_STORAGE.updateSettings({ aggiornamenti: { automatici: false } });
    const U = globalThis.__filoUpdater;
    const chiesta = nuovo ? await U.richiestaValida('0.2.233') : null;
    await U.avviaAggiornatore(u, { automatici: false, chiesta, annuncia: () => globalThis.__filoHandlers.broadcastLiveUpdate() });
  }, { riavvio });
}
const finto = (app) => app.evaluate(() => ({ scaricamenti: globalThis.__aggFinto.scaricamenti, annullati: globalThis.__aggFinto.annullati, autoInstallOnAppQuit: globalThis.__aggFinto.autoInstallOnAppQuit }));
const richiestaSalvata = (app) => app.evaluate(async () => globalThis.SN_STORAGE.getRaw(globalThis.SN_CONST.STORAGE_KEYS.AGGIORNAMENTO_CHIESTO, null));

async function installaPoiAnnulla(app, home, annulla) {
  await app.evaluate(() => { globalThis.__filoUpdater.perProva({ piattaforma: 'win32', versione: '0.2.233' }); });
  await aggiornatoreFinto(app);
  const carta = home.locator('#accade .dash-carta[data-tipo="avviso"]', { hasText: /9\.9\.9/ });
  await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Installa', { timeout: 8_000 });
  await carta.locator('.dash-carta-az.principale').click();
  await expect(carta.locator('.dash-carta-stato')).toHaveText('Scarico la versione 9.9.9: 37%', { timeout: 5_000 });
  expect(await richiestaSalvata(app)).toEqual({ versione: '9.9.9' });
  await annulla(carta);
  // La carta torna a proporre «Installa», lo scaricamento è fermo e la richiesta salvata non c'è più.
  await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Installa', { timeout: 5_000 });
  await expect(carta.locator('.dash-carta-stato')).not.toContainText('Scarico');
  expect(await finto(app)).toEqual({ scaricamenti: 1, annullati: 1, autoInstallOnAppQuit: false });
  await expect.poll(() => richiestaSalvata(app)).toBe(null);
  // Un avvio dopo: niente riprende da solo, la carta chiede ancora «Installa».
  await aggiornatoreFinto(app, { riavvio: true });
  await home.waitForTimeout(300);
  expect(await finto(app)).toEqual({ scaricamenti: 0, annullati: 0, autoInstallOnAppQuit: false });
  await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Installa', { timeout: 5_000 });
  return carta;
}

test('«Installa» e poi «Annulla» sulla carta: lo scaricamento si ferma, la carta torna a «Installa», e dopo un riavvio non si installa niente', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await trovaHome(app);
  await installaPoiAnnulla(app, home, async (carta) => {
    await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Annulla');
    mkdirSync(SHOTS, { recursive: true });
    await carta.screenshot({ path: `${SHOTS}/1350-carta-annulla.png` });
    const inizio = Date.now();
    await carta.locator('.dash-carta-az.principale').click();
    await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Installa', { timeout: 5_000 });
    console.log(`[misura] «Annulla» → carta di nuovo con «Installa» in ${Date.now() - inizio} ms`);
  });
});

test('«non installare l\'aggiornamento» a parole fa lo stesso di «Annulla»', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await trovaHome(app);
  await installaPoiAnnulla(app, home, async () => {
    const r = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'INSTALLA_AGGIORNAMENTO', operazione: 'annulla' }, { sender: null }));
    expect(r.executed).toBe(true);
    expect(r.output.frase).toContain('9.9.9');
  });
  // Niente più da annullare: lo dice, senza far finta.
  const di = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'INSTALLA_AGGIORNAMENTO', operazione: 'annulla' }, { sender: null }));
  expect(di.executed).toBe(false);
  expect(di.output.frase).toBe('Non c\'è un aggiornamento chiesto da annullare.');
});

// L'installatore che electron-updater lascia nella sua cache, con la sua impronta.
// Senza `update-info.json` l'impronta manca: niente da installare all'avvio, la carta dice solo «pronta».
function cacheFinta({ impronta = true } = {}) {
  const dati = cartellaTemporanea('filo-agg-annulla-');
  const cache = join(dati, 'cache', 'pending');
  mkdirSync(cache, { recursive: true });
  const file = join(cache, 'Filo-Setup.exe');
  const contenuto = 'MZ installatore finto di Filo 0.2.234';
  writeFileSync(file, contenuto);
  const sha512 = createHash('sha512').update(contenuto).digest('base64');
  if (impronta) writeFileSync(join(cache, 'update-info.json'), JSON.stringify({ fileName: 'Filo-Setup.exe', sha512, isAdminRightsRequired: false }));
  return { dati, file };
}

// #1696.1 — chi ha già scaricato ritira la richiesta dalla carta disegnata, nei due stati a scaricamento finito.
test('«Installa», scaricamento finito, poi «Annulla» sulla carta «la versione è pronta»: la carta torna a «Installa»', async ({ app, shell }) => {
  await annullaAScaricamentoFinito(app, shell, { impronta: false, stato: /La versione 0\.2\.234 è pronta/, pulsante: 'principale' });
});

test('«Installa», scaricamento finito, poi «Annulla» sulla carta «Riavvia e aggiorna»: la carta torna a «Installa»', async ({ app, shell }) => {
  await annullaAScaricamentoFinito(app, shell, { impronta: true, stato: null, pulsante: 'secondaria' });
});

async function annullaAScaricamentoFinito(app, shell, caso) {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await trovaHome(app);
  const { dati, file } = cacheFinta({ impronta: caso.impronta });
  await app.evaluate(async (_e, c) => {
    const U = globalThis.__filoUpdater;
    await globalThis.SN_STORAGE.updateSettings({ aggiornamenti: { automatici: false } });
    globalThis.__prova = U.perProva({ piattaforma: 'win32', versione: '0.2.233', cartella: c, avvisoVero: false });
    U.seguiImpostazioni({ aggiornamenti: { automatici: false } });
    globalThis.__prova.finto.emit('update-available', { version: '0.2.234', tag: 'v0.2.234' });
  }, dati);
  const carte = home.locator('#accade .dash-carta[data-tipo="avviso"]', { hasText: '0.2.234' });
  await expect(carte.locator('.dash-carta-az.principale', { hasText: 'Installa' })).toHaveCount(1, { timeout: 8_000 });
  await carte.locator('.dash-carta-az.principale', { hasText: 'Installa' }).click();
  await expect.poll(() => richiestaSalvata(app)).toEqual({ versione: '0.2.234' });
  await app.evaluate((_e, f) => { globalThis.__prova.finto.emit('update-downloaded', { version: '0.2.234', downloadedFile: f }); }, file);
  const carta = caso.stato ? carte.filter({ hasText: caso.stato }) : carte.filter({ has: home.locator('.dash-carta-az', { hasText: 'Riavvia e aggiorna' }) });
  const annulla = carta.locator(`.dash-carta-az.${caso.pulsante}`);
  await expect(annulla).toHaveText('Annulla', { timeout: 8_000 });
  await carta.first().screenshot({ path: `${SHOTS}/1696-annulla-${caso.impronta ? 'riavvia' : 'pronta'}.png` }).catch(() => {});
  await annulla.click();
  await expect(carte.locator('.dash-carta-az', { hasText: 'Annulla' })).toHaveCount(0, { timeout: 5_000 });
  await expect(carte.locator('.dash-carta-az', { hasText: 'Riavvia e aggiorna' })).toHaveCount(0);
  await expect(carte.locator('.dash-carta-az.principale', { hasText: 'Installa' })).toHaveCount(1);
  await expect.poll(() => richiestaSalvata(app)).toBe(null);
}

test('installatore della versione pronta sparito: la carta smette di dire «pronto», subito e all\'apertura dopo', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await trovaHome(app);
  const { dati, file } = cacheFinta();
  await app.evaluate((_e, c) => { globalThis.__prova = globalThis.__filoUpdater.perProva({ piattaforma: 'win32', versione: '0.2.233', cartella: c, avvisoVero: false }); }, dati);
  await app.evaluate((_e, f) => { globalThis.__prova.finto.emit('update-downloaded', { version: '0.2.234', downloadedFile: f }); }, file);
  await expect.poll(() => existsSync(join(dati, 'aggiornamento-pronto.json'))).toBe(true);
  await unGiornoDopo(app);
  const pronta = home.locator('#accade .dash-carta[data-tipo="avviso"]', { hasText: '0.2.234' });
  await expect(pronta.locator('.dash-carta-az.principale')).toHaveText('Riavvia e aggiorna', { timeout: 10_000 });

  // Il controllo trova la 0.2.235 e la scarica: electron-updater toglie l'installatore della 0.2.234.
  await app.evaluate(() => {
    const p = globalThis.__prova;
    p.registro.risposta = { evento: 'update-available', dati: { version: '0.2.235', tag: 'v0.2.235' } };
    return p.finto.checkForUpdates();
  });
  rmSync(file);
  await expect(pronta).toHaveCount(0, { timeout: 5_000 });
  await expect(home.locator('#accade .dash-carta', { hasText: 'Riavvia e aggiorna' })).toHaveCount(0);
  expect(existsSync(join(dati, 'aggiornamento-pronto.json'))).toBe(false);
  const st = await app.evaluate(() => globalThis.__filoUpdater.statoAggiornamento());
  expect(st.riavvio).toBe(false);

  // All'apertura con l'installatore assente: la carta «pronto» di prima se ne va, niente si lancia.
  const altro = cacheFinta();
  await app.evaluate((_e, c) => { globalThis.__prova = globalThis.__filoUpdater.perProva({ piattaforma: 'win32', versione: '0.2.233', cartella: c, avvisoVero: false }); }, altro.dati);
  await app.evaluate((_e, f) => { globalThis.__prova.finto.emit('update-downloaded', { version: '0.2.236', downloadedFile: f }); }, altro.file);
  await expect.poll(() => existsSync(join(altro.dati, 'aggiornamento-pronto.json'))).toBe(true);
  await unGiornoDopo(app);
  const seconda = home.locator('#accade .dash-carta[data-tipo="avviso"]', { hasText: '0.2.236' });
  await expect(seconda.locator('.dash-carta-az.principale')).toHaveText('Riavvia e aggiorna', { timeout: 10_000 });
  rmSync(altro.file);
  await app.evaluate((_e, c) => { globalThis.__prova = globalThis.__filoUpdater.perProva({ piattaforma: 'win32', versione: '0.2.233', cartella: c, avvisoVero: false }); }, altro.dati);
  const partito = await app.evaluate(() => globalThis.__filoUpdater.installaAllAvvioSeServe({ aggiornamenti: { installa: 'chiusura' } }, { forza: true }));
  expect(partito).toBe(false);
  await home.reload();
  await expect(home.locator('#accade .dash-carta', { hasText: '0.2.236' })).toHaveCount(0, { timeout: 5_000 });
  expect(existsSync(join(altro.dati, 'aggiornamento-pronto.json'))).toBe(false);
  expect((await app.evaluate(() => globalThis.__prova.registro.lanciati.length))).toBe(0);
});
