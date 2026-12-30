// Quanti token valgono i risultati degli strumenti nel rapporto di fine sessione: dai caratteri, al rapporto misurato
// nella sessione stessa, e dalle misure delle immagini. Solo funzioni pure. Regole: tests/unit/sessionReport.test.mjs.

// Senza una misura vale questo: 2,06 caratteri a token sui risultati di un worker vero (dicembre 2026, codice e italiano).
export const TOK_PER_CARATTERE = 0.485;
// Sotto questi caratteri misurati la taratura della sessione non regge, e vale TOK_PER_CARATTERE.
export const TARATURA_MIN_CARATTERI = 5000;
// Un'immagine di cui non si leggono le misure vale quanto la più grande che il modello riceve (1568 px di lato, ~1,15 MP).
const IMMAGINE_TOK_MAX = 1600;
const IMMAGINE_LATO_MAX = 1568;

/** I token di un blocco immagine: dalle misure scritte in testa a un PNG, o il massimo. PURA. */
export function tokImmagine(blocco) {
  const data = blocco && blocco.source && typeof blocco.source.data === 'string' ? blocco.source.data : '';
  let w = 0;
  let h = 0;
  const testa = Buffer.from(data.slice(0, 32), 'base64');
  if (testa.length >= 24 && testa.readUInt32BE(0) === 0x89504e47) { w = testa.readUInt32BE(16); h = testa.readUInt32BE(20); }
  if (!(w > 0 && h > 0)) return IMMAGINE_TOK_MAX;
  const scala = Math.min(1, IMMAGINE_LATO_MAX / Math.max(w, h));
  return Math.min(IMMAGINE_TOK_MAX, Math.ceil((w * scala * h * scala) / 750));
}

/** I caratteri di testo e i token delle immagini di un tool_result. PURA. */
export function misuraRisultato(content) {
  if (typeof content === 'string') return { car: content.length, img: 0 };
  let car = 0;
  let img = 0;
  for (const c of Array.isArray(content) ? content : []) {
    if (typeof c === 'string') car += c.length;
    else if (c && c.type === 'image') img += tokImmagine(c);
    else if (c && typeof c.text === 'string') car += c.text.length;
  }
  return { car, img };
}

/**
 * Token per carattere misurati nella sessione: fra due turni che hanno in mezzo solo risultati di testo, il contesto
 * cresce dell'output del primo più i risultati. `tratti`: [{ car, token }] già filtrati. PURA.
 */
export function taraturaContesto(tratti) {
  let car = 0;
  let tok = 0;
  // Su un tratto corto l'output del turno prima (il ragionamento) pesa più dei risultati: la misura sarebbe rumore.
  for (const t of Array.isArray(tratti) ? tratti : []) {
    if (Number(t.car) >= 1000 && Number(t.token) > 0) { car += Number(t.car); tok += Number(t.token); }
  }
  const r = car >= TARATURA_MIN_CARATTERI ? tok / car : NaN;
  return Number.isFinite(r) && r > 0.05 && r < 2 ? { tokPerCar: Math.round(r * 1000) / 1000, misurata: true } : { tokPerCar: TOK_PER_CARATTERE, misurata: false };
}
