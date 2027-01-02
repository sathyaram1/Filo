// #4508, rilievo 4: il codice di una copia cambia ogni mese, e su un periodo di più mesi la stessa persona si conta più volte.
import { test, expect } from '../../fixtures/electron.mjs';
import { GESTIONE } from '../../helpers/gestione.mjs';

test('r4 dodici persone attive in due mesi non si leggono «24 persone»', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await app.evaluate(() => {
    const ga = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js')('./auth/google-auth');
    globalThis.__veri = { isAdmin: ga.isAdmin, getIdToken: ga.getIdToken, fetch: globalThis.fetch };
    ga.isAdmin = () => true; ga.getIdToken = async () => 'token-finto';
    const C = globalThis.SN_CONTATORI; const G = globalThis.SN_CONTATORI_GUARDIANO;
    const docs = [];
    // Le stesse dodici copie, cinque e quarantacinque giorni fa: due mesi diversi, quindi due codici ciascuna.
    for (const fa of [5, 45]) for (let i = 0; i < 12; i++) {
      const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - fa);
      const ora = C.oraVuota();
      C.registraConferma(ora, 'CLICCA', { livello: 'default', costo: '3', origine: 'chat', risposta: 'chiede', esito: 'approvata' });
      docs.push(C.documento({ pseudonimo: `${fa === 5 ? 'aaaaaa' : 'bbbbbb'}${String(i).padStart(14, '0')}`, chiave: `${C.giornoDi(d.getTime())}T11`, app: '0.2.300', os: 'linux', dati: ora }));
    }
    const fs = (v) => (typeof v === 'string' ? { stringValue: v } : typeof v === 'number' ? { integerValue: String(v) } : Array.isArray(v) ? { arrayValue: { values: v.map(fs) } }
      : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fs(x)])) } });
    globalThis.fetch = async (url, init) => {
      let q = null; try { q = JSON.parse(init.body).structuredQuery; } catch (_) {}
      const filtri = q?.where?.compositeFilter?.filters; const coll = q?.from?.[0]?.collectionId;
      if (!String(url).includes(':runQuery') || ![C.COLLEZIONE, G.COLLEZIONE].includes(coll) || filtri?.[0]?.fieldFilter?.op !== 'GREATER_THAN_OR_EQUAL') return globalThis.__veri.fetch(url, init);
      const [dal, al] = filtri.map((f) => f.fieldFilter.value.stringValue);
      const righe = (coll === G.COLLEZIONE ? [] : docs).filter((d) => d.giorno >= dal && d.giorno <= al)
        .map((d) => ({ document: { name: `x/${coll}/${C.idDocumento(d)}`, fields: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, fs(v)])) } }));
      return new Response(JSON.stringify(righe.length ? righe : [{ readTime: 'x' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
  });
  try {
    const page = await openTab(`${GESTIONE}#contatori`);
    await page.locator('#mgCtFinestra .mg-chip[data-preset="90"]').click({ timeout: 15_000 });
    const domande = page.locator('.mg-ct-num[data-numero="domande"]');
    await expect(domande).toHaveAttribute('title', /giorni d’uso/, { timeout: 15_000 });
    await expect(domande).not.toHaveAttribute('title', /24 persone/);
  } finally {
    await app.evaluate(() => {
      const v = globalThis.__veri;
      const ga = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js')('./auth/google-auth');
      ga.isAdmin = v.isAdmin; ga.getIdToken = v.getIdToken; globalThis.fetch = v.fetch;
    });
  }
});
