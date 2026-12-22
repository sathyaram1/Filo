// #3239 giro 1: chi aveva premuto un rimedio del vecchio avviso dei crediti («Usa i più economici», «Spegnile») e poi
// aggiorna: il «com'era» non si perde, o le scelte di prima tornano o resta un modo di rimetterle.

import { writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('r1 aggiornando, un rimedio dei crediti già applicato si può ancora annullare o è stato annullato', async () => {
  test.setTimeout(60_000);
  const userData = cartellaTemporanea('filo-3239-rimedi-');
  writeFileSync(join(userData, 'storage.json'), JSON.stringify({
    settings: { useDefaultModels: false, models: { explain: 'haiku' }, spiegaAnticipata: { enabled: false }, riassuntoSchede: { enabled: false } },
    avvisoCreditiRimedi: {
      modello: {
        at: '2026-12-01T10:00:00.000Z', testo: 'Usa modelli più economici per Spiega', fatto: 'Stai usando modelli più economici per Spiega',
        dettagli: ['Spiega: haiku invece di opus'], cambi: [{ azione: 'explain', dove: 'models', prima: 'opus', dopo: 'haiku' }],
      },
      automatiche: {
        at: '2026-12-01T10:00:00.000Z', testo: 'Spegni', fatto: 'Hai spento',
        cambi: [{ percorso: 'spiegaAnticipata.enabled', prima: true, dopo: false }, { percorso: 'riassuntoSchede.enabled', prima: true, dopo: false }],
      },
    },
  }));
  const app = await electron.launch({
    args: [...argomentiScala, '.'], cwd: RADICE,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_DOWNLOAD_DIR: join(userData, 'downloads'), NODE_ENV: 'test' },
  });
  try {
    const leggi = () => app.evaluate(async () => {
      const s = await globalThis.SN_STORAGE.getSettings();
      return {
        spiega: s.models && s.models.explain,
        anticipata: s.spiegaAnticipata && s.spiegaAnticipata.enabled,
        riassunto: s.riassuntoSchede && s.riassuntoSchede.enabled,
        ricordo: (await globalThis.SN_STORAGE.getRaw('avvisoCreditiRimedi', null)) != null,
        cambi: ((await globalThis.chrome.storage.local.get(null)).filo_cambi || []).length,
      };
    });
    await expect.poll(() => app.evaluate(() => Boolean(globalThis.SN_STORAGE)), { timeout: 15_000 }).toBe(true);
    // La pulizia parte due secondi dopo l'avvio.
    await new Promise((r) => setTimeout(r, 5000));
    const dopo = await leggi();
    console.log('dopo l’aggiornamento:', JSON.stringify(dopo));
    const tornate = dopo.spiega === 'opus' && dopo.anticipata === true && dopo.riassunto === true;
    expect(tornate || dopo.ricordo, `le scelte di prima non sono tornate e il ricordo di com'era non c'è più: ${JSON.stringify(dopo)}`).toBe(true);
  } finally {
    await chiudiApp(app);
    togliCartella(userData);
  }
});
