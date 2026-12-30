// Gli aiuti in comune fra le prove del giro 5.
import { join } from 'node:path';
import { expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { parlato, scriviAudio } from '../../helpers/audioDiProva.mjs';

const APRE = join(process.cwd(), 'src', 'main', 'services', 'fileDelComputer.js');
const FRASI = ['Il muro della cucina è tre metri e quaranta.', 'Chiama il Ferrari per le piastrelle.', 'Entro venerdì il Ferrari manda il preventivo.'];

export const lettori = (app) => app.windows().filter((w) => w.url().startsWith('filo://audio/audio.html'));
export const vocale = (s = 70) => scriviAudio(join(cartellaTemporanea('filo-vocale-'), 'Vocale cantiere.wav'), parlato(s));

export async function apri(app, file) {
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)?._filoTabs;
    const t = tm?.tabs.find((x) => x.id === tm.activeId);
    return !!t && !t.view.webContents.isLoading();
  }), { timeout: 20_000 }).toBe(true);
  const prima = lettori(app).length;
  await app.evaluate(async ({ BrowserWindow }, [modulo, f]) => {
    await process.mainModule.require(modulo).apriDalSistema([f], BrowserWindow.getAllWindows().find((x) => x._filoTabs));
  }, [APRE, file]);
  await expect.poll(() => lettori(app).length, { timeout: 20_000 }).toBeGreaterThan(prima);
  const p = lettori(app).pop();
  await expect.poll(() => p.evaluate(() => window.SN_LETTORE_PAGINA?.tipo?.() || ''), { timeout: 20_000 }).not.toBe('');
  return p;
}

export async function trascrizioneFinta(app, { rotta = false } = {}) {
  await app.evaluate(async (_e, [frasi, guasta]) => {
    await globalThis.SN_STORAGE.setSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry }, models: { ...globalThis.SN_TEST_MODELS.models } });
    let n = 0;
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async () => {
      if (guasta) throw new TypeError('fetch failed');
      return { text: frasi[n++ % frasi.length], usage: { seconds: 30, costUsd: 0.0001 }, generationId: null };
    };
  }, [FRASI, rotta]);
}

export async function trascrivi(p) {
  await p.locator('[data-proposta="trascrivi"]').click({ timeout: 20_000 });
  await expect.poll(() => p.evaluate(() => !!window.SN_LETTORE_PAGINA.stato().testo?.completo), { timeout: 60_000 }).toBe(true);
}

export async function chiudi(app, shell) {
  await shell.evaluate(() => window.filoShell.tabs.snapshot().then((s) => window.filoShell.tabs.close(s.activeId)));
  await expect.poll(() => lettori(app).length).toBe(0);
}
