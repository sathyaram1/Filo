// Esplorazione del giro 6: si cancella prima della critica.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { _electron as electron } from '@playwright/test';
import { test, expect } from '../../fixtures/electron.mjs';
import { argomentiScala } from '../../helpers/scala.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from '../../helpers/chatFinta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots', '3239-g6');
mkdirSync(SHOTS, { recursive: true });

const PAGINE = [
  ['uso', 'filo://credits/credits.html'], ['opzioni', 'filo://options/options.html'], ['preferenze', 'filo://preferences/preferences.html'],
  ['redteam', 'filo://redteam/redteam.html'], ['cronologia', 'filo://history/history.html'], ['bacheca', 'filo://board/board.html'],
  ['gestione', 'filo://manage/manage.html'], ['gestioneutenti', 'filo://manage/manage.html#utenti'], ['mazzi', 'filo://decks/decks.html'],
  ['editor', 'filo://editor/editor.html'], ['trasparenza', 'filo://transparency/transparency.html'], ['sicurezza', 'filo://security/security.html'],
  ['novita', 'filo://novita/novita.html'], ['quaderno', 'filo://quaderno/quaderno.html'], ['home', 'filo://newtab'],
];

for (const tema of ['light', 'dark']) {
  test(`pagine: testi e aspetto, ${tema}`, async ({ app, openTab }) => {
    test.setTimeout(240_000);
    await app.evaluate(async (_e, t) => { await globalThis.SN_STORAGE.updateSettings({ theme: t }); }, tema);
    for (const [n, u] of PAGINE) {
      try {
        const p = await openTab(u);
        const errori = [];
        p.on('pageerror', (e) => errori.push(String(e)));
        await p.reload();
        await p.waitForLoadState('domcontentloaded');
        await p.waitForTimeout(1800);
        const r = await p.evaluate(() => {
          const RE = /\bcredit[oi]\b|\bsald[oi]\b|portafogli|borsellin|gettoni|\bcr\b/i;
          const out = [];
          const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          while (w.nextNode()) { const e = w.currentNode.parentElement; if (/^(SCRIPT|STYLE)$/.test(e?.tagName)) continue; const t = w.currentNode.data.trim(); if (RE.test(t)) out.push(t.slice(0, 200)); }
          for (const e of document.querySelectorAll('*')) for (const a of e.attributes) if (/^(title|aria-label|placeholder|alt|data-)/.test(a.name) && RE.test(a.value)) out.push(`${a.name}=${a.value.slice(0, 200)}`);
          return out;
        });
        console.log(tema, n, 'TESTI', JSON.stringify(r), 'ERRORI', JSON.stringify(errori));
        await p.screenshot({ path: join(SHOTS, `${n}-${tema}.png`) });
      } catch (e) { console.log(tema, n, 'NON APERTA', String(e).slice(0, 200)); }
    }
  });
}

test('chat: richieste vecchie sui crediti e strade', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'scheda', arguments: JSON.stringify({ op: 'apri', url: 'filo://credits/credits.html' }) }] },
    { text: 'Ecco.' },
  ]);
  await chiedi(page, 'fammi vedere quanti crediti ho');
  await expect(page.locator('.dash-bubble-filo').last()).toContainText('Ecco.', { timeout: 20_000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(SHOTS, 'chat.png') });
  const tutte = await chiamateAlModello(app);
  const s = JSON.stringify(tutte[0]);
  console.log('PROMPT', (s.match(/.{0,100}\b(?:crediti|saldo|portafogli\w*)\b.{0,100}/gi) || []).slice(0, 20));
  const r = await app.evaluate(async () => {
    const strumenti = globalThis.SN_ACTION_TOOLS;
    const lista = JSON.stringify(strumenti && (strumenti.TOOLS || strumenti.lista || Object.keys(strumenti)));
    const P = globalThis.SN_PREFERENCES || globalThis.SN_PREFS;
    const tent = {};
    for (const k of ['avviso_crediti', 'soglia_giorni_crediti', 'precalcola spiegazione', 'spiega_anticipata', 'uso', 'limite della settimana']) {
      try { tent[k] = P && (P.build || P.buildPartial)(k, 'true'); } catch (e) { tent[k] = String(e); }
    }
    return { cr: (lista || '').match(/.{0,80}\b(?:crediti|saldo)\b.{0,80}/gi), tent: JSON.stringify(tent).slice(0, 1500), prefs: Boolean(P) };
  });
  console.log(JSON.stringify(r, null, 1));
});

test('aggiornamento: tutte le chiavi vecchie, anche storte, e niente errori', async () => {
  test.setTimeout(120_000);
  for (const [nome, credits] of [['stringa', 'rotto'], ['lista', [1]], ['rewarded lista', { rewardedFeedback: ['a'], rewards: 'x' }], ['vuoto', {}]]) {
    const userData = cartellaTemporanea('filo-3239g6-');
    writeFileSync(join(userData, 'storage.json'), JSON.stringify({
      credits, walletConsumo: { a: 1 }, avvisoCreditiStato: 1, walletUsageLog: [1], walletIngresso: 1,
      walletOwnerAvvisiDetti: {}, walletOwnerAllarmiDetti: {}, walletUsageQueue: 'x',
      settings: { avvisoCrediti: { attivo: false, giorni: 3 }, spiegaAnticipata: false },
      filo_notifications: [null, { id: 'n1', ts: new Date().toISOString(), kind: 'alert', text: 'crediti regalati', action: { tipo: 'crediti-owner' } }],
    }));
    const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: process.cwd(), env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
    const righe = [];
    app.process().stderr.on('data', (d) => righe.push(String(d)));
    app.process().stdout.on('data', (d) => righe.push(String(d)));
    const page = await home(app);
    await page.waitForTimeout(4500);
    const r = await app.evaluate(async () => ({
      chiavi: Object.keys(await globalThis.chrome.storage.local.get(null)),
      notifiche: (await globalThis.SN_FILO_MEMORY.listNotifications()).map((n) => n && n.id),
      spiega: (await globalThis.SN_STORAGE.getSettings()).spiegaAnticipata,
      avviso: (await globalThis.SN_STORAGE.getSettings()).avvisoCrediti,
    }));
    console.log(nome, JSON.stringify(r), righe.join('').split('\n').filter((x) => /segnalazioni|TypeError|not defined|undefined/.test(x)).slice(0, 5));
    await page.screenshot({ path: join(SHOTS, `agg-${nome.replace(' ', '')}.png`) });
    await app.close();
  }
});
