// Esplorazione del giro 2 (si cancella).
import { test, expect } from '../../fixtures/electron.mjs';
import { accendi, spegni, azzera, metti, daOwner, rileggi, impostazioni, stato } from './finto.mjs';

test.beforeAll(accendi);
test.beforeEach(() => azzera());
test.afterAll(spegni);

test('parole', async ({ app }) => {
  test.setTimeout(180_000);
  await daOwner(app);
  const nuove = await app.evaluate(() => {
    const E = globalThis.SN_ELENCO_IMPOSTAZIONI;
    return Object.fromEntries(E.APERTE.map((p) => {
      const v = E.voce(p); const c = E.partenzaDelCodice(p);
      const x = v.tipo === 'si_no' ? !c : v.tipo === 'scelta' ? v.valori.findLast((y) => y !== c) : v.tipo === 'siti' ? ['uno.it'] : v.tipo === 'numero' ? (c === v.max ? v.min : v.max) : c;
      return [p, x];
    }));
  });
  metti(nuove);
  await rileggi(app);
  const r = await app.evaluate(async () => {
    const E = globalThis.SN_ELENCO_IMPOSTAZIONI; const Pref = globalThis.SN_PREF; const P = globalThis.SN_PARTENZE;
    const out = { nullo: {}, codice: {}, aggiunte: [] };
    const attuali = await globalThis.SN_STORAGE.getSettings();
    for (const s of Pref.PREF_SETTERS) {
      const perc = Array.isArray(s.scrive) ? s.scrive : [];
      if (!perc.length || !perc.some((p) => E.aperta(p))) continue;
      if (!perc.every((p) => E.aperta(p))) out.aggiunte.push([s.keys[0], perc.filter((p) => !E.aperta(p))]);
      for (const w of ['predefinito', 'predefinita', 'di serie', 'default', 'normale', 'standard', 'ripristina', 'quella di serie', 'torna alla partenza', 'partenza', 'originale', 'valore predefinito', 'come prima', 'come di serie', 'il valore di serie', 'rimettilo di serie', 'valori predefiniti', 'impostazione predefinita', 'automatico', 'reset', 'null', 'di fabbrica', 'seguire la partenza']) {
        const b = Pref.buildPreferencePartial(s.keys[0], w, { attuali });
        if (!b || b.rifiuto) { (out.nullo[w] ||= []).push(s.keys[0]); continue; }
        if (b.partenza && b.partenza.length) continue;
        const nom = P.nominate(b.partial || {});
        (out.codice[w] ||= []).push(`${s.keys[0]} → ${b.label} ${nom.filter((p) => JSON.stringify(P.leggi(b.partial, p)) === JSON.stringify(E.partenzaDelCodice(p))).length ? '[CODICE]' : ''}`);
      }
    }
    out.nullo = Object.fromEntries(Object.entries(out.nullo).map(([k, v]) => [k, v.length > 12 ? v.length : v]));
    return out;
  });
  console.log('>>', JSON.stringify(r, null, 1));
  // per tutti
  const t = await app.evaluate(async () => {
    const req = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js');
    const A = req('./services/azioni/partenze');
    const o = [];
    for (const [chiave, valore] of [['colore delle tab', 'predefinito'], ['colore delle tab', 'più vivaci'], ['tema', 'chiaro'], ['colore delle tab', 'nessuno'], ['suono avvisi', 'standard'], ['suoneria', 'carillon'], ['blocklist', 'aggiungi <b>x</b>'], ['autonomia', 'automatico'], ['tetto di spesa', '100'], ['tema', ''], ['modello_funzione', 'Chat con Filo: haiku'], ['anteprima schede', 'no'], ['scorciatoie', 'di serie']]) {
      const a = { type: 'PARTENZA_PER_TUTTI', chiave, valore };
      const no = await A.primaDellUscita.PARTENZA_PER_TUTTI(a);
      o.push([chiave, valore, no && no.output, (a._partenze || []).map((x) => `${x.nome}: ${x.daDetto} → ${x.aDetto}`)]);
    }
    return o;
  });
  console.log('>> per tutti', JSON.stringify(t, null, 1));
  expect(stato.scritture).toBe(0);
});
