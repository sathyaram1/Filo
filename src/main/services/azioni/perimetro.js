// La dichiarazione delle uscite (#533): il passo con cui una richiesta dice, prima di leggere testo di altri, cosa
// cambierà. Regole in src/shared/perimetroUscite.js; il compito lo passa eseguiAzioneFilo, mai il modello.

async function azioneDichiaraUscite(action, { compito }) {
  const P = globalThis.SN_PERIMETRO;
  if (!compito) {
    return { executed: false, kept: false, output: { error: 'qui non c\'è una richiesta che dichiara: le azioni chiedono come sempre' } };
  }
  const r = P.dichiara(compito, action.uscite);
  require('../perimetroCompiti').salva(compito);
  if (!r.ok) {
    return {
      executed: false,
      kept: false,
      output: {
        error: 'troppo tardi: in questa richiesta è già entrato testo di altri. Quello che non era dichiarato prima chiede all\'utente.',
        perimetro: r.perimetro || [],
      },
    };
  }
  return { executed: true, kept: false, output: { perimetro: r.perimetro, ...(r.ignorate.length ? { ignorate: r.ignorate } : {}) } };
}

module.exports = {
  DICHIARA_USCITE: azioneDichiaraUscite,
};
