// Verifica #3182 giro 3, rilievo 1: col banco acceso la lettura delle pagine di Filo (la vista nascosta che aspetta i
// dati in arrivo dal protocollo di DevTools, e la copia isolata di Navigazione sicura) deve trovare il debugger libero,
// se no salta l'attesa dei dati e il banco misura un Filo diverso da quello degli utenti.
import { test, expect } from '@playwright/test';
import { writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { PASSI } from '../../banco/passi.mjs';

const RADICE_APP = fileURLToPath(new URL('../../..', import.meta.url));

test('r1 col banco acceso una vista nata dopo l\'avvio lascia il debugger a Filo, che lo usa per aspettare i dati della pagina letta', async () => {
  test.setTimeout(120_000);
  const modello = cartellaTemporanea('filo-banco-debugger-');
  writeFileSync(join(modello, 'storage.json'), JSON.stringify({ filo_onboarding: { done: true } }));
  const ctx = { modello, radiceApp: RADICE_APP };
  try {
    await PASSI.avvio(ctx);
    const giaPreso = await ctx.app.evaluate(async ({ BrowserWindow }) => {
      const w = new BrowserWindow({ show: false });
      await new Promise((r) => setTimeout(r, 200));
      const wc = w.webContents;
      const preso = wc.debugger.isAttached();
      // Una finestra che muore col debugger agganciato fa cadere Electron.
      try { if (preso) wc.debugger.detach(); } catch (_) {}
      w.destroy();
      return preso;
    });
    // La lettura delle pagine si aggancia solo se il debugger è libero: occupato, rinuncia ad aspettare la rete.
    expect(giaPreso, 'il debugger della vista nuova è già preso dai contatori del banco').toBe(false);
  } finally {
    if (ctx.app) await chiudiApp(ctx.app);
    for (const c of [ctx.userData, modello]) if (c) try { rmSync(c, { recursive: true, force: true }); } catch (_) {}
  }
});
