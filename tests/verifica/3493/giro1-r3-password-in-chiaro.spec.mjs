// #3493 giro 1 — le password scritte nei modi comuni sono coperte, non arrivano al modello, e la loro riga si cambia.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { apri, casella } from './aiuti.mjs';

const RIGHE = {
  'con gli spazi': ['MAIL_PASSWORD=zqxa efgh ijkl mnop', 'ijkl'],
  'col nome che continua': ['DB_PASSWORD_PROD=zqxb12', 'zqxb12'],
  'in una stringa di connessione': ['CONN="Server=a;User Id=b;Password=zqxc12;"', 'zqxc12'],
  'in un indirizzo': ['URL=https://h.example/d?user=a&password=zqxd12', 'zqxd12'],
  'con una nota accanto': ['password: zqxe12 (nuova)', 'zqxe12'],
  'col nome italiano': ['chiave_api = zqxf12', 'zqxf12'],
};
const TESTO = `APP=x\n${Object.values(RIGHE).map(([r]) => r).join('\n')}\nPORT=3000\n`;

async function modello(app, risposta) {
  await app.evaluate(async (_e, r) => {
    const models = {};
    for (const k of Object.values(globalThis.SN_CONST.ACTIONS)) models[k] = 'deepseek-flash';
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models, modelRegistry: globalThis.SN_TEST_MODELS.registry });
    globalThis.__visti = [];
    const finto = async ({ attempts, messages, onDelta }) => {
      globalThis.__visti.push(JSON.stringify(messages));
      const text = JSON.stringify(r);
      try { if (onDelta) onDelta(text); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, risposta);
}

test('r3 una password scritta in un modo comune è coperta sullo schermo', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-3493-'), 'config.txt');
  writeFileSync(file, TESTO);
  const page = await apri(app, file);
  const inChiaro = await page.evaluate((r) => {
    const presi = window.SN_SEGRETI_FILE.trova(r.testo);
    return Object.entries(r.righe).filter(([, [, v]]) => { const i = r.testo.indexOf(v); return !presi.some((p) => p.da <= i && p.a >= i + v.length); }).map(([n]) => n);
  }, { testo: TESTO, righe: RIGHE });
  await page.screenshot({ path: 'tests/.shots/giro1-r3.png' }).catch(() => {});
  expect(inChiaro).toEqual([]);
});

test('r3 di una password non parte neanche un pezzo verso il modello', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-3493-'), 'config.txt');
  writeFileSync(file, TESTO);
  await modello(app, { text: 'ok', status: 'done' });
  const page = await apri(app, file);
  await casella(page).fill('cosa dice?');
  await casella(page).press('Enter');
  await expect.poll(() => app.evaluate(() => globalThis.__visti.some((x) => x.includes('PORT=3000')))).toBe(true);
  const visti = (await app.evaluate(() => globalThis.__visti)).join('\n');
  expect(Object.entries(RIGHE).filter(([, [, v]]) => visti.includes(v)).map(([n]) => n)).toEqual([]);
});

test('r3 un cambio chiesto a Filo sulla riga di una password si applica', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-3493-'), 'config.txt');
  writeFileSync(file, 'APP=x\nDB_PASSWORD_PROD=zqxb12\nPORT=3000\n');
  const page = await apri(app, file);
  await modello(app, { text: 'Fatto.', status: 'done', formatta: [{ op: 'sostituisci', cerca: 'DB_PASSWORD_PROD=[dato riservato]', con: '# database\nDB_PASSWORD_PROD=[dato riservato]' }] });
  await casella(page).fill('metti il commento database sopra la password');
  await casella(page).press('Enter');
  await expect.poll(() => readFileSync(file, 'utf8')).toBe('APP=x\n# database\nDB_PASSWORD_PROD=zqxb12\nPORT=3000\n');
});
