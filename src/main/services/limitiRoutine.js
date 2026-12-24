// I numeri dell'owner in config/routines riportati nel loro intervallo, in lettura e in scrittura. Gli intervalli stanno
// in src/shared (SN_CONST.AUTOMATION, SN_FB_TRANSITIONS, SN_VERIFIER_ROUND). null = non è un numero: non si scrive.

const automazioni = () => (globalThis.SN_CONST && globalThis.SN_CONST.AUTOMATION) || {};

function nelIntervallo(n, { min, max }, perUno = 1) {
  if (n === '' || n === null || n === undefined || typeof n === 'boolean') return null;
  const v = Math.round(Number(n) * perUno) / perUno;
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null;
}

/** I bilanci dei giri; lo 0 vale. */
const cap = (n) => nelIntervallo(n, { min: automazioni().CAP_MIN ?? 0, max: automazioni().CAP_MAX ?? 10 });

/** Il tetto totale delle verifiche (#2338): l'intervallo è quello che il server incorpora. */
function tettoVerifiche(n) {
  if (!globalThis.SN_VERIFIER_ROUND) require('../../shared/verifierRound.js');
  const { TETTO_MIN: min, TETTO_MAX: max } = globalThis.SN_VERIFIER_ROUND;
  return nelIntervallo(n, { min, max });
}

/** Il tetto della spesa a consumo, in dollari interi al giorno (#3116). */
const costiTettoGiorno = (n) => nelIntervallo(n, { min: automazioni().COSTI_TETTO_MIN ?? 1, max: automazioni().COSTI_TETTO_MAX ?? 100000 });

/** La soglia del conto Google in euro al giorno, al centesimo (#2824). */
const googleSogliaGiorno = (n) => nelIntervallo(n, { min: automazioni().GOOGLE_SOGLIA_MIN ?? 0.01, max: automazioni().GOOGLE_SOGLIA_MAX ?? 10000 }, 100);

/** I minuti che una priorità 3 fuori dall'ordine aspetta il manutentore (#2970). */
const treAttesaMinuti = (n) => nelIntervallo(n, (globalThis.SN_FB_TRANSITIONS && globalThis.SN_FB_TRANSITIONS.TRE_ATTESA) || { min: 0, max: 1440 });

// Una soglia scritta storta nel documento vale assente, come per il server: riportata al minimo farebbe scattare gli allarmi.
const positivo = (nel) => (v) => (typeof v === 'number' && v > 0 ? nel(v) : null);

/** I facoltativi: `false` toglie il campo dal documento. `nel` in scrittura, `letto` in lettura, `unita` per l'errore. */
const FACOLTATIVI = Object.freeze({
  costiTettoGiorno: { nel: costiTettoGiorno, letto: positivo(costiTettoGiorno), unita: 'di dollari' },
  googleSogliaGiorno: { nel: googleSogliaGiorno, letto: positivo(googleSogliaGiorno), unita: 'di euro' },
  treAttesaMinuti: { nel: treAttesaMinuti, letto: treAttesaMinuti, unita: 'di minuti' },
});

module.exports = { cap, tettoVerifiche, FACOLTATIVI };
