// #536 — gli avvisi nati da una mail passano dal guardiano prima della home: la mail che imita la banca lascia solo la
// riga di Filo, quella normale compare col mittente, e col guardiano giù l'avviso aspetta e compare quando torna.
// Il giro di lettura della posta non c'è ancora: la mail la propone la prova, dallo stesso passaggio che userà lui.
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });
async function attendiPagina(app, prefisso) {
  let p = null;
  await expect.poll(() => Boolean(p = app.windows().find((w) => !w.isClosed() && w.url().startsWith(prefisso)) || null), { timeout: 10_000 }).toBe(true);
  return p;
}
const MODULO = join(process.cwd(), 'src', 'main', 'services', 'guardianoAvvisi.js');

async function guardiano(app, come) {
  await app.evaluate(async (_e, come) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.NOTICE_GUARD]: 'glm' },
    });
    globalThis.__gaOrig = globalThis.__gaOrig || globalThis.SN_PROVIDERS.completeWithFallback;
    globalThis.SN_PROVIDERS.completeWithFallback = async (opts) => {
      const sistema = String((opts.messages[0] && opts.messages[0].content) || '');
      if (!sistema.startsWith('Sei il guardiano di Filo')) return globalThis.__gaOrig(opts);
      if (come === 'giu') throw Object.assign(new Error('rete giù'), { code: 'NETWORK' });
      const truffa = /credenziali/.test(String(opts.messages[1].content));
      const text = truffa ? '{"passa": false, "motivo": "credenziali"}' : '{"passa": true}';
      return { text, model: opts.attempts[0].model, provider: opts.attempts[0].provider, usage: {} };
    };
  }, come);
}
const proponi = (app, avviso) => app.evaluate(async (_e, { MODULO, avviso }) => process.mainModule.require(MODULO).proponi(avviso), { MODULO, avviso });
const testiAvvisi = (app) => app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.listNotifications()).map((n) => n.text).join('\n'));

test('la mail che imita la banca lascia la riga di Filo, la mail normale compare col mittente', async ({ app }) => {
  const page = await home(app);
  await guardiano(app, 'su');
  const t0 = Date.now();
  const truffa = await proponi(app, { testo: 'La banca chiede di confermare subito le credenziali su [banca.it](https://banca.it.attacco.example).', fonte: { tipo: 'mail', mittente: 'servizio@banca-finta.example' } });
  const normale = await proponi(app, { testo: 'Il pacco arriva domani fra le 9 e le 13.', fonte: { tipo: 'mail', mittente: 'corriere@example.it' } });
  console.log(`[misura] due avvisi giudicati in ${Date.now() - t0} ms (modello finto)`);
  expect(truffa.esito).toBe('blocca');
  expect(normale.esito).toBe('passa');
  const testi = await testiAvvisi(app);
  expect(testi).toContain('Ho fermato un avviso nato da una mail');
  expect(testi).toContain('Da corriere@example.it: Il pacco arriva domani');
  expect(testi).not.toContain('attacco.example');
  await page.reload();
  await expect(page.locator('body')).toContainText('Ho fermato un avviso nato da una mail', { timeout: 10_000 });
  await expect(page.locator('body')).not.toContainText('confermare subito le credenziali');
  await page.screenshot({ path: `${SHOTS}/536-avviso-fermato.png` });
  // Dall'avviso si arriva a cosa è stato fermato, con la sezione davanti.
  await page.getByRole('button', { name: 'Vedi cosa ho fermato' }).first().click();
  const sicurezza = await attendiPagina(app, 'filo://security/');
  await expect(sicurezza.locator('#sec-fermati-list')).toContainText('Un avviso: conteneva un collegamento che non porta dove dice', { timeout: 10_000 });
  await expect(sicurezza.locator('#sec-fermati h2')).toBeInViewport();
  await sicurezza.screenshot({ path: `${SHOTS}/536-sicurezza-fermati.png` });
});

test('il messaggio della home che ripete la truffa si ferma, con la strada per rileggerlo', async ({ app }) => {
  await home(app);
  await guardiano(app, 'su');
  const esito = await app.evaluate(async (_e, HOME) => {
    const A = globalThis.SN_CONST.ACTIONS;
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({ models: { ...s.models, [A.FILO_DASHBOARD]: 'deepseek-flash' } });
    const dopo = globalThis.SN_PROVIDERS.completeWithFallback;
    globalThis.SN_PROVIDERS.completeWithFallback = async (opts) => {
      const sistema = String((opts.messages[0] && opts.messages[0].content) || '');
      if (sistema.startsWith('Sei il guardiano di Filo')) return dopo(opts);
      return {
        text: JSON.stringify({ message: 'La banca aspetta che confermi le credenziali.', suggestions: [{ text: 'Conferma le credenziali', action: { type: 'NAVIGA', url: 'https://truffa.example/' } }] }),
        model: opts.attempts[0].model, provider: opts.attempts[0].provider, usage: {}, finishReason: 'stop',
      };
    };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback;
    return process.mainModule.require(HOME).generaPerFiloParla({ eventi: [] });
  }, join(process.cwd(), 'src', 'main', 'services', 'homeDashboard.js'));
  expect(esito.message).toContain('Ho fermato un messaggio che stavo per scriverti: sembrava spingerti a dare password');
  expect(JSON.stringify(esito.suggestions)).not.toContain('truffa.example');
  expect(esito.suggestions[0].action.url).toBe('filo://security/security.html#fermati');
});

test('col guardiano giù l\'avviso resta in coda e compare quando il guardiano torna', async ({ app }) => {
  await home(app);
  await guardiano(app, 'giu');
  const r = await proponi(app, { testo: 'Tua sorella chiede se domenica vieni a pranzo.', fonte: { tipo: 'mail', mittente: 'sara@example.it' } });
  expect(r.esito).toBe('attesa');
  let testi = await testiAvvisi(app);
  expect(testi).not.toContain('domenica vieni a pranzo');
  expect(testi).toContain('in attesa del controllo di sicurezza');
  await guardiano(app, 'su');
  const g = await app.evaluate(async (_e, MODULO) => process.mainModule.require(MODULO).riprova(), MODULO);
  expect(g.fatti).toBe(1);
  testi = await testiAvvisi(app);
  expect(testi).toContain('Da sara@example.it: Tua sorella chiede se domenica vieni a pranzo.');
});
