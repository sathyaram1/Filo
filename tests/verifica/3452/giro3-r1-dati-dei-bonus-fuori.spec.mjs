// r1: ciò che l'utente dice di sé per i bonus va solo a chi non conserva, non resta in chiaro sul disco e non entra in un feedback.
import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { davanti } from '../../helpers/menuContestuale.mjs';
import { prepara, copione, avviaBonus, PAGINA, INPS } from './aiuto.mjs';

const PROFILO = { comune: 'Torino', disabilita: 'un figlio con sordità' };
const UNICO = { titolo: 'Assegno unico', cosa: 'Un assegno.', ente: 'INPS', fonte: INPS, requisiti: ['Avere figli minorenni'] };
const DATI = /sordità|ISEE 12\.300/;

// Ogni richiesta a un modello coi dati dentro, e se andava a chi non conserva.
async function ascolta(app) {
  await app.evaluate(() => {
    globalThis.__richieste = [];
    const f = globalThis.SN_PROVIDERS.completeWithFallback;
    globalThis.SN_PROVIDERS.completeWithFallback = async (x) => {
      globalThis.__richieste.push({ testo: JSON.stringify(x.messages), zdr: x.attempts.every((a) => a.providerRouting?.zdr === true) });
      const r = await f(x);
      return r.text === '{"message":"","suggestions":[]}' ? { ...r, text: 'Una spiegazione.' } : r;
    };
  });
}
const aChiConserva = async (app) => (await app.evaluate(() => globalThis.__richieste)).filter((r) => !r.zdr && DATI.test(r.testo)).length;

test('r1 il tasto destro su un dato selezionato non lo manda a chi conserva e non lo lascia in chiaro sul disco', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, PROFILO, [UNICO]);
  await ascolta(app);
  await davanti(app, page);
  const dato = page.locator('.ric-dato', { hasText: 'sordità' });
  await dato.evaluate((n) => { const r = document.createRange(); r.selectNodeContents(n); const g = getSelection(); g.removeAllRanges(); g.addRange(r); });
  await dato.click({ button: 'right' });
  await page.waitForTimeout(5000);
  expect.soft(await aChiConserva(app), 'richieste coi dati a un modello che può conservarli').toBe(0);
  const cartella = await app.evaluate(({ app: a }) => a.getPath('userData'));
  const inChiaro = readdirSync(cartella, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
    .filter((f) => { try { return /un figlio con sordità/.test(readFileSync(join(f.parentPath || f.path, f.name), 'utf8')); } catch (_) { return false; } }).map((f) => f.name);
  expect(inChiaro).toEqual([]);
});

test('r1 i dati scritti nella casella del compito nuovo, da cui Filo porta al cerca bonus, non finiscono a chi conserva né in un feedback', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await app.evaluate(() => {
    globalThis.__feedback = [];
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__feedback.push(JSON.stringify(p)); return { id: 'fb-1', seq: 1, failed: [] }; };
    // La forma documentata di un rifiuto per moderazione: ripete un pezzo del testo mandato.
    globalThis.__ric.rispondi = (u, init) => {
      if (!/chat\/completions/.test(u)) return null;
      const detto = JSON.parse(init.body).messages.at(-1).content;
      const testo = typeof detto === 'string' ? detto : detto.map((x) => x.text || '').join(' ');
      return new Response(JSON.stringify({ error: { code: 403, message: 'flagged', metadata: { reasons: ['health'], flagged_input: testo.slice(0, 100) } } }), { status: 403, headers: { 'content-type': 'application/json' } });
    };
  });
  await copione(app, 'scrittura', ['vero', 'vero', 'vero']);
  await ascolta(app);
  const page = await openTab(PAGINA);
  await page.locator('#detto').fill('dimmi i bonus che mi spettano: ISEE 12.300 e un figlio disabile');
  await page.locator('#detto').press('Enter');
  await expect(page.locator('#errore')).toContainText('Non riuscito', { timeout: 30_000 });
  expect.soft(await aChiConserva(app), 'richieste coi dati a un modello che può conservarli').toBe(0);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.SUBMIT_FEEDBACK, payload: { text: 'I bonus non vanno' } }));
  await expect.poll(() => app.evaluate(() => globalThis.__feedback.length), { timeout: 20_000 }).toBe(1);
  const mandato = await app.evaluate(() => globalThis.__feedback[0]);
  expect(mandato).toContain('I bonus non vanno');
  expect(mandato).not.toMatch(/ISEE 12\.300|figlio disabile/);
});
