// La scheda Contatori di Gestione sopra un server finto, per le prove del giro 2 di #4508. Otto copie, ieri: un'azione passata
// tre volte dal guardiano, fermata una e lasciata senza risposta quattro; sedici domande in otto giorni d'uso.
import { expect } from '@playwright/test';
import { GESTIONE } from '../../helpers/gestione.mjs';

export async function apriContatori(app, openTab) {
  await app.evaluate(() => {
    const ga = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js')('./auth/google-auth');
    ga.isAdmin = () => true;
    ga.getIdToken = async () => 'token-finto';
    const [C, G] = [globalThis.SN_CONTATORI, globalThis.SN_CONTATORI_GUARDIANO];
    const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - 1);
    const per = { [C.COLLEZIONE]: [], [G.COLLEZIONE]: [] };
    for (let i = 0; i < 8; i += 1) {
      const ora = C.oraVuota();
      const info = { livello: 'default', costo: '2', origine: 'chat', risposta: 'chiede' };
      const volte = (n, fai) => { for (let k = 0; k < n; k += 1) fai(); };
      volte(5, () => C.registraConferma(ora, 'ELIMINA_FILE', { ...info, esito: 'automatica' }));
      volte(2, () => C.registraConferma(ora, 'ELIMINA_FILE', { ...info, esito: 'approvata' }));
      volte(3, () => G.registra(ora, 'giudizi', 'ELIMINA_FILE', info, 'passa'));
      G.registra(ora, 'giudizi', 'ELIMINA_FILE', info, 'blocca');
      volte(4, () => G.registra(ora, 'giudizi', 'ELIMINA_FILE', info, 'muto'));
      G.registra(ora, 'dopo_blocco', 'ELIMINA_FILE', info, 'si');
      const base = { pseudonimo: `c0ffee${String(i).padStart(14, '0')}`, chiave: `${C.giornoDi(d.getTime())}T09`, app: '0.2.300', os: 'win', dati: ora };
      per[C.COLLEZIONE].push(C.documento(base));
      per[G.COLLEZIONE].push(G.documento(base));
    }
    const fs = (v) => (typeof v === 'string' ? { stringValue: v } : typeof v === 'number' ? { integerValue: String(v) }
      : Array.isArray(v) ? { arrayValue: { values: v.map(fs) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fs(x)])) } });
    const vera = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      let q = null;
      try { q = JSON.parse((init && init.body) || 'null').structuredQuery; } catch (_) {}
      const coll = q && q.from[0].collectionId;
      const f = q && q.where && q.where.compositeFilter && q.where.compositeFilter.filters;
      if (!per[coll] || !f || f[0].fieldFilter.op !== 'GREATER_THAN_OR_EQUAL') return vera(url, init);
      const [dal, al] = f.map((x) => x.fieldFilter.value.stringValue);
      const righe = per[coll].filter((x) => x.giorno >= dal && x.giorno <= al).map((x, i) => ({ document: { name: `p/${coll}/${i}`, fields: fs(x).mapValue.fields } }));
      return new Response(JSON.stringify(righe.length ? righe : [{ readTime: 'adesso' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
  });
  const page = await openTab(`${GESTIONE}#contatori`);
  await page.locator('#mgCtFinestra .mg-chip[data-preset="7"]').click({ timeout: 15_000 });
  await expect(page.locator('#mgCtAzioni tr.mg-ct-riga').first()).toBeVisible({ timeout: 15_000 });
  return page;
}
