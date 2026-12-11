// Verifica #533 giro 12: la frase che dice all'utente cosa una richiesta può fare dopo una lettura copre tutto quello
// che il motore lascia passare con quella dichiarazione (togliere e spostare sveglie compresi).
import { test, expect } from '../../fixtures/electron.mjs';

test('r3 dichiarare i promemoria lascia togliere e spostare le sveglie: la frase che legge l\'utente lo deve dire', async ({ app }) => {
  const r = await app.evaluate(() => {
    const P = globalThis.SN_PERIMETRO;
    return ['CANCELLA_SVEGLIA', 'MODIFICA_SVEGLIA'].map((t) => {
      const k = P.classeDi(t);
      return { t, famiglia: k.famiglia, etichetta: P.etichetta(k.famiglia) };
    });
  });
  for (const x of r) {
    expect(x.famiglia, `${x.t} sta fra i promemoria`).toBe('promemoria');
  }
  const etichetta = r[0].etichetta;
  expect(etichetta, `«${etichetta}»: il riquadro e la pagina Sicurezza dicono solo «mettere», ma passa anche togliere`).toMatch(/togli|cancell|elimin/i);
  expect(etichetta, `«${etichetta}»: passa anche spostare o cambiare una sveglia`).toMatch(/spost|cambi|modific/i);
});
