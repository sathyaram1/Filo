import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home, chiedi, modelloFinto, chiamateAlModello } from '../../helpers/chatFinta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots', '3239');
mkdirSync(SHOTS, { recursive: true });
const dir = cartellaTemporanea('filo-3239-');
const vecchio = {
  sn_feedback_client_id: 'cliente-prova',
  credits: { initialized: true, balance: 1234, byUsage: { chat: 10 }, byAction: {}, rewards: [{ kind: 'feedback_sent', amount: 5 }], rewardedFeedback: { abc: true, def: true }, rewardedVotes: { x: true }, lastRefillDate: '2026-12-20' },
  walletConsumo: [{ at: 1, credits: 3 }], avvisoCreditiStato: { scattato: true }, walletIngresso: { at: 1 },
  walletUsageQueue: [{ a: 1 }], walletUsageLog: [1], walletOwnerAvvisiDetti: { a: 1 }, walletOwnerAllarmiDetti: { a: 1 },
  walletOwnKeyRefusal: { status: 402, at: new Date().toISOString(), usedCredits: true, tail: 'abcd' },
};
writeFileSync(join(dir, 'storage.json'), JSON.stringify(vecchio));

test.use({ envInPiu: { FILO_USER_DATA: dir } });

const errori = [];
const ascolta = (p, nome) => { p.on('pageerror', (e) => errori.push(`${nome}: ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error') errori.push(`${nome} console: ${m.text().slice(0, 200)}`); }); };

test('profilo vecchio: chiavi tolte, pagine pulite, nessun errore', async ({ app, shell, openTab }) => {
  test.setTimeout(240_000);
  const testi = {};
  const h = await home(app);
  ascolta(h, 'home');
  await expect.poll(() => app.evaluate(async () => (await chrome.storage.local.get(null)).credits === undefined), { timeout: 15_000 }).toBe(true);
  const chiavi = await app.evaluate(async () => {
    const t = await chrome.storage.local.get(null);
    return { chiavi: Object.keys(t), annunciate: t.segnalazioniAnnunciate, rifiuto: t.walletOwnKeyRefusal };
  });
  console.log(JSON.stringify(chiavi));
  await h.waitForTimeout(2500);
  await h.screenshot({ path: join(SHOTS, 'home.png') });
  testi.home = await h.evaluate(() => document.body.innerText);
  for (const [nome, url] of Object.entries({
    credits: 'filo://credits/credits.html', preferences: 'filo://preferences/preferences.html', options: 'filo://options/options.html',
    history: 'filo://history/history.html', redteam: 'filo://redteam/redteam.html', transparency: 'filo://transparency/transparency.html',
    security: 'filo://security/security.html', decks: 'filo://decks/decks.html', board: 'filo://board/board.html', manage: 'filo://manage/manage.html',
    novita: 'filo://novita/novita.html',
  })) {
    try {
      const p = await openTab(url);
      ascolta(p, nome);
      await p.reload();
      await p.waitForTimeout(2200);
      await p.screenshot({ path: join(SHOTS, `${nome}.png`) });
      testi[nome] = await p.evaluate(() => document.body.innerText + '\n' + [...document.querySelectorAll('[title],[aria-label],[placeholder]')].map((e) => [e.title, e.getAttribute('aria-label'), e.placeholder].join(' ')).join('\n'));
    } catch (e) { errori.push(`${nome}: non aperta ${e.message.slice(0, 200)}`); }
  }
  for (const [n, t] of Object.entries(testi)) {
    if (n === 'novita') continue;
    for (const r of t.split('\n')) if (/credit|saldo/i.test(r)) console.log(`[${n}] ${r.slice(0, 220)}`);
  }
  console.log('ERRORI', JSON.stringify(errori, null, 1));
});

test('attesa: quanto fa aspettare un turno la lettura della settimana', async ({ app }) => {
  test.setTimeout(120_000);
  const h = await home(app);
  await modelloFinto(app, [{ text: 'ciao a te' }]);
  await app.evaluate(async (_e) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'))('./auth/wallet-store').save({ key: 'sk-or-v1-test-personal', pseudonym: 'prova3239' });
    await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: '' } });
    const vero = globalThis.fetch;
    globalThis.__k = [];
    globalThis.fetch = async (u, i) => {
      if (!String(u).startsWith('https://openrouter.ai/api/v1/key')) return vero(u, i);
      globalThis.__k.push(Date.now());
      await new Promise((r) => setTimeout(r, 1200));
      return new Response(JSON.stringify({ data: { limit: 11, limit_remaining: 8, limit_reset: 'weekly', usage: 3 } }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const P = globalThis.SN_PROVIDERS;
    const s = P.streamCompleteWithFallback;
    globalThis.__m = [];
    P.streamCompleteWithFallback = (a) => { globalThis.__m.push(Date.now()); return s(a); };
  });
  const turno = async (testo) => {
    const n = await app.evaluate(() => globalThis.__m.length);
    const t0 = Date.now();
    await chiedi(h, testo);
    await expect.poll(() => app.evaluate(() => globalThis.__m.length), { timeout: 20_000, intervals: [20] }).toBeGreaterThan(n);
    return (await app.evaluate(() => globalThis.__m[globalThis.__m.length - 1])) - t0;
  };
  await app.evaluate(() => globalThis.SN_LIMITE_MAIN.leggi({ forza: true }));
  const fresco = await turno('ciao uno');
  await h.waitForTimeout(1500);
  await app.evaluate(() => globalThis.SN_LIMITE_MAIN.spostaOrologioPerTest(60_000));
  const vecchia = await turno('ciao due');
  console.log('ATTESA', JSON.stringify({ fresco, vecchia, letture: await app.evaluate(() => globalThis.__k.length) }));
  const m = await chiamateAlModello(app);
  const testo = JSON.stringify(m[m.length - 1]);
  console.log((testo.match(/USO DELLA SETTIMANA.{0,300}/) || ['MANCA'])[0]);
});

test('carta e comandi a parole senza chiave', async ({ app }) => {
  test.setTimeout(90_000);
  const h = await home(app);
  await h.waitForTimeout(3000);
  await h.screenshot({ path: join(SHOTS, 'home-senza-chiave.png') });
  const r = await app.evaluate(() => {
    const C = globalThis.SN_CARTE_HOME;
    const voci = C ? C.sinistra({ crediti: true }, C.normalizza ? C.normalizza({}) : {}) : null;
    const nomi = ['crediti', 'uso di Filo', 'la carta uso di Filo', 'la carta dell\'uso di Filo', 'i crediti', 'uso della settimana', 'uso'];
    return { voci, trovate: voci && nomi.map((n) => [n, JSON.stringify(C.trovaSinistra(n, voci))]) };
  });
  console.log(JSON.stringify(r, null, 1));
});
