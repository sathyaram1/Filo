// Verifica #3182 giro 1, rilievo 1: l'avvio del banco legge la scheda attiva nell'istante in cui il gestore delle
// schede c'è ma la scheda attiva non ancora (activeId null alla nascita della finestra), e lo scenario si rompe.
import { test, expect } from '@playwright/test';
import { writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { PASSI } from '../../banco/passi.mjs';

const RADICE_APP = fileURLToPath(new URL('../../..', import.meta.url));

test('r1 l\'avvio del banco arriva alla home anche se la prima lettura trova la finestra senza scheda attiva', async () => {
  test.setTimeout(180_000);
  const modello = cartellaTemporanea('filo-verifica-3182-');
  writeFileSync(join(modello, 'storage.json'), JSON.stringify({ filo_onboarding: { done: true } }));
  const primo = { modello, radiceApp: RADICE_APP };
  await PASSI.avvio(primo);
  const proto = Object.getPrototypeOf(primo.app);
  await chiudiApp(primo.app);
  try { rmSync(primo.userData, { recursive: true, force: true }); } catch (_) {}

  // Lo stato vero del main appena nata la finestra: il gestore delle schede esiste, nessuna scheda è ancora attiva.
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
    // Senza la cura l'avvio resta 60 s a cercare la pagina della scheda «null», poi lo scenario esce rotto.
    expect(Date.now() - t0).toBeLessThan(30_000);
  } finally {
    proto.evaluate = vero;
    if (ctx.app) await chiudiApp(ctx.app);
    for (const c of [ctx.userData, modello]) if (c) try { rmSync(c, { recursive: true, force: true }); } catch (_) {}
  }
});
