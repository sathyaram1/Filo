// I contatori del banco delle prestazioni (#3182) dentro un Filo acceso: richieste, byte e messaggi da tutte le porte
// non escono a zero (zero contro zero sarebbe «uguale» per sempre), e l'avvio del banco regge l'attimo in cui la
// finestra non ha ancora una scheda attiva. Regole del banco: patterns/il-banco-misura-un-passo-senza-compromessi.md.
import { test, expect } from '@playwright/test';
import { writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { chiudiApp } from './fixtures/electron.mjs';
import { PASSI } from './banco/passi.mjs';

const RADICE_APP = fileURLToPath(new URL('..', import.meta.url));

function modelloVuoto() {
  const c = cartellaTemporanea('filo-banco-contatori-');
  writeFileSync(join(c, 'storage.json'), JSON.stringify({ filo_onboarding: { done: true } }));
  return c;
}

async function chiudi(ctx) {
  if (ctx.app) await chiudiApp(ctx.app);
  for (const c of [ctx.userData, ctx.modello]) if (c) try { rmSync(c, { recursive: true, force: true }); } catch (_) {}
}

test('aprire Download con i contatori accesi conta richieste, byte, messaggi delle due porte e le metriche delle pagine', async () => {
  test.setTimeout(120_000);
  const ctx = { modello: modelloVuoto(), radiceApp: RADICE_APP };
  try {
    await PASSI.avvio(ctx);
    const leggi = () => ctx.app.evaluate(() => globalThis.__filoMisure.leggi());
    const prima = await leggi();
    await PASSI.apri(ctx, { indirizzo: 'filo://downloads/downloads.html', pronta: 'body' });
    let dopo;
    const nuovi = () => Object.fromEntries(Object.entries(dopo.canali).filter(([k, v]) => v !== (prima.canali[k] || 0)));
    // La durata dello zoom la ascolta solo la `ipc` della pagina, non ipcMain: è la porta che si perdeva.
    const PORTA = 'filo:zoom-chiedi-durata';
    await expect.poll(async () => {
      dopo = await leggi();
      return (dopo.canali[PORTA] || 0) > (prima.canali[PORTA] || 0);
    }, { timeout: 15_000 }).toBe(true).catch(() => {
      throw new Error(`un messaggio della pagina nuova ascoltato solo dalla sua porta non è contato: ${JSON.stringify(nuovi())}`);
    });
    expect(dopo.richieste - prima.richieste).toBeGreaterThan(5);
    expect(dopo.byteScript - prima.byteScript).toBeGreaterThan(10_000);
    expect(dopo.byteCss - prima.byteCss).toBeGreaterThan(1_000);
    expect(dopo.messaggi - prima.messaggi).toBeGreaterThan(3);
    expect(Object.keys(dopo.canali).some((k) => k.startsWith('filo:message/'))).toBe(true);
    const pagina = dopo.pagine.find((p) => p.url.startsWith('filo://downloads/'));
    expect(pagina, 'la pagina nuova ha le sue metriche dal debugger').toBeTruthy();
    expect(pagina.layout).toBeGreaterThan(0);
    expect(pagina.stili).toBeGreaterThan(0);
    expect(pagina.heap).toBeGreaterThan(0);
    expect(pagina.nodi).toBeGreaterThan(10);
    expect(dopo.mainHeap).toBeGreaterThan(0);
    expect(dopo.errori).toEqual([]);
  } finally {
    await chiudi(ctx);
  }
});

test('l\'avvio del banco arriva alla home anche se la prima lettura trova la finestra senza scheda attiva', async () => {
  test.setTimeout(180_000);
  const modello = modelloVuoto();
  const primo = { modello, radiceApp: RADICE_APP };
  await PASSI.avvio(primo);
  const proto = Object.getPrototypeOf(primo.app);
  await chiudiApp(primo.app);
  try { rmSync(primo.userData, { recursive: true, force: true }); } catch (_) {}

  // Lo stato vero del main appena nata la finestra (activeId null): si consegna alla prima lettura delle schede.
  const vero = proto.evaluate;
  let finto = false;
  proto.evaluate = function (fn, arg) {
    // Le prove passano dal turno del main: il corpo vero viaggia come testo nel primo argomento.
    const src = `${String(fn)} ${Array.isArray(arg) ? String(arg[0]) : ''}`;
    if (!finto && src.includes('_filoTabs') && src.includes('activeId')) {
      finto = true;
      return Promise.resolve({ ids: [], attiva: null });
    }
    return vero.call(this, fn, arg);
  };
  const ctx = { modello, radiceApp: RADICE_APP };
  const t0 = Date.now();
  try {
    await PASSI.avvio(ctx);
    expect(finto).toBe(true);
    await expect(ctx.home.locator('#input')).toBeVisible();
    // Senza attesa della scheda attiva l'avvio cerca per 60 s la pagina della scheda «null» e lo scenario si rompe.
    expect(Date.now() - t0).toBeLessThan(30_000);
  } finally {
    proto.evaluate = vero;
    await chiudi(ctx);
  }
});
