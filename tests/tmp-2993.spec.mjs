// Prova temporanea di esplorazione per #2993: si toglie prima della consegna.
import { test, expect } from './fixtures/electron.mjs';
import { nelMondoDelMenu } from './helpers/menuContestuale.mjs';
import { segniDi } from './helpers/segniDelCorrettore.mjs';
import { batti } from './helpers/tastiera.mjs';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('./correttore.spec.mjs', import.meta.url), 'utf8');
void src;

const PAGINA = `<!doctype html><meta charset="utf-8">
<body style="margin:0;padding:20px;font:16px sans-serif">
  <div id="ce" contenteditable="true" lang="it" style="width:760px;min-height:90px;font:22px monospace;border:1px solid #999;margin-top:12px"></div>
  <textarea id="ta" lang="it" style="display:block;width:760px;height:120px;font:22px monospace"></textarea>
</body>`;

async function apri(app, openTab, testServer, errori) {
  await app.evaluate(async (_e, errori) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: true, ripetizioni: true, automatica: false },
    });
    Object.assign(globalThis, { __rapide: [], __errori: errori, __trattieni: false, __inAttesa: [] });
    globalThis.__rilasciaUna = () => { const r = globalThis.__inAttesa.shift(); if (r) r(); };
    globalThis.__rilascia = () => { globalThis.__trattieni = false; for (const r of globalThis.__inAttesa.splice(0)) r(); };
    const M = globalThis.SN_ESTERNO.marcature('TESTO_IN_PAGINA');
    const tag = (t, nome) => {
      const a = t.indexOf(`<${nome}>\n`);
      const b = t.indexOf(`</${nome}>`, a);
      if (a < 0 || b < 0) return '';
      const dentro = t.slice(a, b);
      const i = dentro.indexOf(M.inizio);
      return i < 0 ? '' : dentro.slice(i + M.inizio.length + 1, dentro.indexOf(M.fine) - 1);
    };
    const finto = async ({ messages }) => {
      const sistema = String(messages[0].content);
      const t = String(messages[messages.length - 1].content);
      const fine = (text) => ({ text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      if (sistema.includes('Sei il controllo rapido')) {
        const nuovo = tag(t, 'testo_nuovo');
        globalThis.__rapide.push({ nuovo, candidati: tag(t, 'candidati') });
        if (globalThis.__trattieni) await new Promise((r) => globalThis.__inAttesa.push(r));
        const righe = Object.entries(globalThis.__errori).filter(([p]) => nuovo.includes(p)).map(([p, v]) => `[${p}][${v[0]}][${v[1]}][errore]`);
        return fine(righe.join('\n') || 'NIENTE');
      }
      return fine('');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, errori);
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  return page;
}
const errore = (page, testo) => segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: testo });

for (const campo of ['#ce', '#ta']) {
  for (const ordine of ['tutte', 'primaPrima', 'secondaPrima']) {
    test(`${campo} ${ordine}`, async ({ app, openTab, testServer }) => {
      const page = await apri(app, openTab, testServer, { quseta: ['questa', 'Refuso.'] });
      await app.evaluate(() => { globalThis.__trattieni = true; });
      await page.locator(campo).click();
      await batti(page, 'Prima riga');
      await page.keyboard.press('Enter');
      await batti(page, 'seconda riga con quseta ');
      await expect.poll(async () => (await app.evaluate(() => globalThis.__rapide)).some((r) => r.candidati.includes('quseta'))).toBe(true);
      await batti(page, 'dentro ');
      await expect.poll(async () => (await app.evaluate(() => globalThis.__rapide)).length, { timeout: 5000 }).toBeGreaterThan(1).catch(() => {});
      if (ordine === 'tutte') await app.evaluate(() => globalThis.__rilascia());
      else if (ordine === 'primaPrima') { await app.evaluate(() => globalThis.__rilasciaUna()); await page.waitForTimeout(300); await app.evaluate(() => globalThis.__rilascia()); }
      else { await app.evaluate(() => { const p = globalThis.__inAttesa.shift(); globalThis.__rilascia(); setTimeout(() => p && p(), 300); }); }
      const ok = await expect(errore(page, 'quseta')).not.toHaveClass(/sn-dubbio/, { timeout: 6000 }).then(() => true, () => false);
      console.log(campo, ordine, ok, JSON.stringify(await app.evaluate(() => globalThis.__rapide)));
      expect(ok).toBe(true);
    });
  }
}
