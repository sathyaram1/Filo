// Verifica #1849, giro 1: in Contatori il rifiuto di un intervallo lungo dice i giorni veri, i livelli d'autonomia si
// leggono coi nomi delle Preferenze, e ogni avviso fuori politica mostrato si conta fra gli errori visti.

import { test, expect } from '../../fixtures/electron.mjs';
import { GESTIONE } from '../../helpers/gestione.mjs';

// Firestore finto e owner finto: sei copie ieri con «Automatico» in Impostazioni cambiate, «Conservativo» e «Yolo»
// nell'intervista e due avvisi fuori politica visti.
async function mainFinto(app) {
  return app.evaluate(() => {
    const ga = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js')('./auth/google-auth');
    globalThis.__v1849 = { isAdmin: ga.isAdmin, getIdToken: ga.getIdToken, fetch: globalThis.fetch };
    ga.isAdmin = () => true;
    ga.getIdToken = async () => 'token-finto';
    globalThis.__v1849Richieste = [];
    const C = globalThis.SN_CONTATORI;
    const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - 1);
    const ieri = C.giornoDi(d.getTime());
    const docs = [];
    for (let i = 0; i < 6; i++) {
      const o = C.oraVuota();
      C.registraImpostazione(o, 'autonomia.livello', 'automatico', 'mano');
      C.registraIntervista(o, 'autonomia', i < 3 ? 'conservativo' : 'yolo');
      C.registraIntervista(o, 'autonomia', 'conservativo');
      C.registraErroreVisto(o, 'avviso:fornitore_escluso');
      C.registraErroreVisto(o, 'avviso:non_dal_produttore');
      docs.push(C.documento({ pseudonimo: `beef${String(i).padStart(16, '0')}`, chiave: `${ieri}T09`, app: '0.2.300', os: 'win', dati: o }));
    }
    const valoreFs = (v) => {
      if (typeof v === 'string') return { stringValue: v };
      if (typeof v === 'number') return { integerValue: String(v) };
      if (Array.isArray(v)) return { arrayValue: { values: v.map(valoreFs) } };
      return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, valoreFs(x)])) } };
    };
    globalThis.fetch = async (url, init) => {
      let q = null;
      try { q = JSON.parse((init && init.body) || 'null').structuredQuery; } catch (_) {}
      const filtri = q && q.where && q.where.compositeFilter && q.where.compositeFilter.filters;
      if (!String(url).includes(':runQuery') || !q || q.from[0].collectionId !== C.COLLEZIONE || !Array.isArray(filtri)) {
        return globalThis.__v1849.fetch(url, init);
      }
      const [dal, al] = filtri.map((f) => f.fieldFilter.value.stringValue);
      globalThis.__v1849Richieste.push([dal, al]);
      const righe = docs.filter((x) => x.giorno >= dal && x.giorno <= al).map((x) => ({
        document: { name: `progetti/x/contatori-giornalieri/${C.idDocumento(x)}`, fields: Object.fromEntries(Object.entries(x).map(([k, v]) => [k, valoreFs(v)])) },
      }));
      return new Response(JSON.stringify(righe.length ? righe : [{ readTime: 'adesso' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    return ieri;
  });
}

async function rimetti(app) {
  await app.evaluate(() => {
    const v = globalThis.__v1849;
    if (!v) return;
    const ga = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js')('./auth/google-auth');
    ga.isAdmin = v.isAdmin; ga.getIdToken = v.getIdToken; globalThis.fetch = v.fetch;
    delete globalThis.__v1849;
  });
}

const giorno = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const giorniVeri = (dal, al) => {
  const utc = (g) => { const [y, m, d] = g.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((utc(al) - utc(dal)) / 86400000) + 1;
};
const blocco = (page, id) => page.locator(`#mgCtBlocchi section[data-blocco="${id}"]`);
const riga = (page, id, testo) => blocco(page, id).locator('tr.mg-ct-riga', { has: page.locator('td:first-child', { hasText: testo }) });

test('«Scegli tu» dal 1° gennaio 2021 a oggi: il rifiuto dice i giorni veri; un intervallo di 1100 giorni si legge', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await mainFinto(app);
  try {
    const page = await openTab(`${GESTIONE}#contatori`);
    await expect(page.locator('#panel-contatori')).toHaveClass(/mg-panel--active/, { timeout: 15_000 });
    await page.locator('#mgCtFinestra .mg-chip[data-preset="mano"]').click();
    await expect(page.locator('#mgCtDate')).toBeVisible();
    const oggi = giorno(new Date());
    await page.locator('#mgCtDal').fill('2021-01-01');
    await page.locator('#mgCtAl').fill(oggi);
    await page.locator('#mgCtAl').dispatchEvent('change');
    const veri = giorniVeri('2021-01-01', oggi);
    expect(veri).toBeGreaterThan(1101);
    await expect(page.locator('#mgCtGuasto')).toHaveText(`Intervallo troppo lungo: ${veri} giorni, al massimo 1100.`, { timeout: 10_000 });
    await expect(page.locator('#mgCtDati')).toBeHidden();

    // 1101 giorni: rifiuto col suo numero; 1100: si legge.
    const a = new Date(); a.setHours(12, 0, 0, 0); a.setDate(a.getDate() - 1100);
    await page.locator('#mgCtDal').fill(giorno(a));
    await page.locator('#mgCtDal').dispatchEvent('change');
    await expect(page.locator('#mgCtGuasto')).toHaveText('Intervallo troppo lungo: 1101 giorni, al massimo 1100.', { timeout: 10_000 });
    a.setDate(a.getDate() + 1);
    await page.locator('#mgCtDal').fill(giorno(a));
    await page.locator('#mgCtDal').dispatchEvent('change');
    await expect(page.locator('#mgCtDati')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#mgCtGuasto')).toBeHidden();
  } finally {
    await rimetti(app);
  }
});

test('ogni livello d’autonomia si legge col nome delle Preferenze, e gli avvisi fuori politica hanno un nome in Errori visti', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await mainFinto(app);
  try {
    const page = await openTab(`${GESTIONE}#contatori`);
    await expect(page.locator('#panel-contatori')).toHaveClass(/mg-panel--active/, { timeout: 15_000 });
    await page.locator('#mgCtFinestra .mg-chip[data-preset="7"]').click();
    await expect(page.locator('#mgCtDati')).toBeVisible({ timeout: 15_000 });
    await expect(riga(page, 'impostazioni', 'Quanto Filo fa da solo').locator('.mg-ct-chip')).toHaveText(['Automatico 6']);
    const intervista = riga(page, 'intervista', 'Quanto vuole che Filo faccia da solo').locator('.mg-ct-chip');
    await expect(intervista).toContainText(['Conservativo']);
    await expect(blocco(page, 'intervista')).not.toContainText(/conservativo|automatico|yolo/);
    await expect(blocco(page, 'impostazioni')).not.toContainText(/automatico/);
    await expect(blocco(page, 'erroriVisti')).toContainText('fornitore escluso');
    await expect(blocco(page, 'erroriVisti')).toContainText('non dal produttore');
    await expect(blocco(page, 'erroriVisti')).not.toContainText(/fornitore_escluso|non_dal_produttore/);
  } finally {
    await rimetti(app);
  }
});

// Il gate vero con un fornitore finto: la risposta arriva servita dall'host scelto, e si ascolta cosa si conta.
async function servitoDa(app, { host, modello, openWeightsOnly = false }) {
  await app.evaluate(async (_e, { h, m, ow }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false, openWeightsOnly: ow, apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry, 'mio-1849': { provider: 'openrouter', model: m } },
      models: { [C.ACTIONS.EXPLAIN]: 'mio-1849' },
    });
    globalThis.SN_PROVIDERS.completeWithFallback = async () => ({
      text: 'r', model: m, provider: 'openrouter', servedBy: h, usage: { promptTokens: 1, completionTokens: 1 },
    });
    const S = globalThis.SN_CONTATORI_MAIN;
    if (!S.__vero1849) {
      S.__vero1849 = S.erroreVisto;
      globalThis.__contati1849 = [];
      S.erroreVisto = (tipo, ...r) => {
        const esito = S.__vero1849(tipo, ...r);
        if (String(tipo).startsWith('avviso:')) globalThis.__contati1849.push({ tipo, esito });
        return esito;
      };
    }
  }, { h: host, m: modello, ow: openWeightsOnly });
}

const spiega = (app, testo) => app.evaluate(async (_e, t) => {
  const r = await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.AI_REQUEST, action: globalThis.SN_CONST.ACTIONS.EXPLAIN, payload: { selection: t, sentence: `${t} in una frase` } }, {});
  return { ok: Boolean(r && !r.error), error: r && r.error };
}, testo);
const contati = (app) => app.evaluate(() => (globalThis.__contati1849 || []).slice());

test('un avviso fuori politica mostrato si conta fra gli errori visti, senza «solo pesi aperti»; lo stesso host subito dopo no', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, '<!doctype html><html><body><p>Una pagina qualunque.</p></body></html>');
  await page.mouse.click(5, 5);

  await servitoDa(app, { host: 'Google Vertex', modello: 'deepseek/deepseek-v4-flash' });
  expect((await spiega(app, 'vento1849')).ok).toBe(true);
  await expect(page.locator('.sn-toast', { hasText: '«Google Vertex»' })).toHaveCount(1, { timeout: 5_000 });
  await expect.poll(() => contati(app), { timeout: 5_000 }).toEqual([{ tipo: 'avviso:fornitore_escluso', esito: true }]);

  expect((await spiega(app, 'onda1849')).ok).toBe(true);
  await page.waitForTimeout(1000);
  expect(await contati(app)).toHaveLength(1);

  await servitoDa(app, { host: 'Amazon Bedrock', modello: 'anthropic/claude-haiku-4.5' });
  expect((await spiega(app, 'sasso1849')).ok).toBe(true);
  await expect(page.locator('.sn-toast', { hasText: '«Amazon Bedrock»' })).toHaveCount(1, { timeout: 5_000 });
  await expect.poll(() => contati(app), { timeout: 5_000 }).toEqual([
    { tipo: 'avviso:fornitore_escluso', esito: true },
    { tipo: 'avviso:non_dal_produttore', esito: true },
  ]);

  await servitoDa(app, { host: 'Together', modello: 'deepseek/deepseek-v4-flash', openWeightsOnly: true });
  await servitoDa(app, { host: 'DeepSeek', modello: 'deepseek/deepseek-v4-flash', openWeightsOnly: true });
  expect((await spiega(app, 'fiume1849')).ok).toBe(true);
  await expect(page.locator('.sn-toast', { hasText: '«DeepSeek»' })).toHaveCount(1, { timeout: 5_000 });
  await expect.poll(() => (contati(app)).then((c) => c.map((x) => x.tipo)), { timeout: 5_000 })
    .toEqual(['avviso:fornitore_escluso', 'avviso:non_dal_produttore', 'avviso:pesi_aperti_violati']);
});
