// Esplorazione del giro 5: si cancella prima della critica.
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { _electron as electron } from '@playwright/test';
import { test, expect } from '../../fixtures/electron.mjs';
import { argomentiScala } from '../../helpers/scala.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from '../../helpers/chatFinta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots', '3239-g5');
mkdirSync(SHOTS, { recursive: true });
const CREDITI = /\bcrediti\b/i;

test('chat: «quanti crediti ho?», «apri i crediti» e il manifesto', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await page.screenshot({ path: join(SHOTS, 'home.png') });
  await modelloFinto(app, [{ text: 'Ecco.' }]);
  await chiedi(page, 'quanti crediti ho?');
  await expect(page.locator('.dash-bubble-filo').last()).toContainText('Ecco.', { timeout: 20_000 });
  const inviati = (await chiamateAlModello(app)).at(-1);
  const tutto = inviati.filter((m) => m.role !== 'user').map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
  const righe = tutto.split('\n').filter((r) => CREDITI.test(r));
  console.log('RIGHE CREDITI NEL PROMPT:', JSON.stringify(righe.map((r) => { const i = r.search(CREDITI); return r.slice(Math.max(0, i - 120), i + 120); }), null, 1));
  const i = tutto.indexOf('USO DELLA SETTIMANA\n');
  console.log('SEZIONE:', JSON.stringify(inviati).match(/USO DELLA SETTIMANA.{0,500}/g));
  console.log('i', i);
  const cap = await app.evaluate(() => {
    const C = globalThis.SN_CAPABILITIES;
    return C.all({ owner: true, redteam: true }).filter((c) => /crediti/i.test(JSON.stringify(c))).map((c) => c.id);
  });
  console.log('CAPACITA CHE NOMINANO CREDITI', cap);
  await page.screenshot({ path: join(SHOTS, 'chat.png') });
});

test('pagine: opzioni coi costi, uso, preferenze', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  for (const [n, u] of [['uso', 'filo://credits/credits.html'], ['opzioni', 'filo://options/options.html'], ['preferenze', 'filo://preferences/preferences.html'], ['redteam', 'filo://redteam/redteam.html']]) {
    const p = await openTab(u);
    await p.waitForLoadState('domcontentloaded');
    await p.waitForTimeout(2000);
    const t = await p.evaluate(() => document.body.textContent.split('\n').map((r) => r.trim()).filter((r) => /\bcrediti\b/i.test(r) && r.length < 400));
    const title = await p.evaluate(() => [...document.querySelectorAll('[title],[aria-label],[placeholder],[data-hint]')].flatMap((e) => ['title', 'aria-label', 'placeholder', 'data-hint'].map((a) => e.getAttribute(a) || '')).filter((r) => /\bcrediti\b/i.test(r)));
    console.log(n, JSON.stringify(t), JSON.stringify(title));
    await p.screenshot({ path: join(SHOTS, `${n}.png`) });
  }
});

test('aggiornamento da una versione coi crediti, con i rimedi accettati e gli avvisi owner', async () => {
  test.setTimeout(90_000);
  const userData = cartellaTemporanea('filo-3239g5-');
  writeFileSync(join(userData, 'storage.json'), JSON.stringify({
    credits: { balance: 940, rewardedFeedback: { x: true }, rewards: [{ kind: 'feedback_sent' }] },
    walletConsumo: { a: 1 }, avvisoCreditiStato: { x: 1 }, avvisoCreditiRimedi: { modelli: { explain: 'x' } },
    walletUsageQueue: [{ pseudonym: 'abcd', costUsd: 0.001 }],
    costs: { months: {} },
  }));
  const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: process.cwd(), env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
  const errori = [];
  app.process().stderr.on('data', (d) => { const s = String(d); if (/Error|TypeError|undefined/.test(s)) errori.push(s.slice(0, 300)); });
  const page = await home(app);
  await page.waitForTimeout(4000);
  console.log('CHIAVI', await app.evaluate(async () => Object.keys(await globalThis.chrome.storage.local.get(null))));
  console.log('ERRORI', errori);
  await page.screenshot({ path: join(SHOTS, 'aggiornata.png') });
  await app.close();
});
