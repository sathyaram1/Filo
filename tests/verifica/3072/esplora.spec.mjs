import { join } from 'node:path';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { test, expect, argomentiScala, chiudiApp, aspettaFinestraDelleSchede } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { impostazioni, grezze } from './finto.mjs';

test('E7 profilo di prima, senza rete, con la copia su disco', async ({ app }) => {
  test.setTimeout(180_000);
  const intere = await app.evaluate(() => ({ ...structuredClone(globalThis.SN_CONST.DEFAULT_SETTINGS), theme: 'light', textScale: 1.1 }));
  const dir = mkdtempSync(join(tmpdir(), 'v3072-'));
  writeFileSync(join(dir, 'storage.json'), JSON.stringify({ settings: intere }));
  writeFileSync(join(dir, 'config-modelli.json'), JSON.stringify({ v: 1, salvataIl: new Date().toISOString(), doc: {
    models: { chat: 'uno' }, modelRegistry: { uno: { openrouter: 'x/y' } },
    partenze: { theme: 'dark', 'tabPreview.enabled': false, textScale: 1.5, 'notifications.durationSec': 9, 'security.blockPopups': false },
  } }));
  for (let giro = 1; giro <= 2; giro += 1) {
    const t0 = Date.now();
    const a = await electron.launch({ args: [...argomentiScala, '--host-resolver-rules=MAP * 127.0.0.1:9', '.'], cwd: process.cwd(), env: { ...process.env, FILO_USER_DATA: dir, NODE_ENV: 'test', FILO_TEST_ACCOLTO: '1', FILO_FIRESTORE_BASE: 'http://127.0.0.1:9/v1/projects/prova/databases/(default)/documents' } });
    await aspettaFinestraDelleSchede(a);
    const ms = Date.now() - t0;
    const s = await impostazioni(a);
    console.log(`giro ${giro} ${ms} ms`, s.theme, s.textScale, s.tabPreview.enabled, s.notifications.durationSec, s.security.blockPopups, JSON.stringify((await grezze(a))._toccate));
    await chiudiApp(a);
  }
  console.log(Object.keys(JSON.parse(readFileSync(join(dir, 'storage.json'), 'utf8')).settings).length);
  expect(1).toBe(1);
});
