// Le fusioni (#3843, #4059), in testa allo stato del manutentore, dai numeri del server. Funzioni pure; un numero che il
// server non sa è un trattino, mai uno zero.

const TRATTINO = '–';
const pulito = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 20);
const eNumero = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const conta = (v) => (eNumero(v) ? Number(v) : TRATTINO);
const durata = (min) => (!eNumero(min) ? TRATTINO : Number(min) < 120 ? `${Number(min)} min` : `${Math.floor(Number(min) / 60)} h`);

const chi = (x) => `${pulito(x.num) || TRATTINO}${x.server ? ' (con parte server)' : ''} da ${durata(x.minuti)}`;

/** La testa dello stato: pronti, fusi nelle ultime ore, da quanto aspetta il primo. PURA. */
export function righeFusioni(f) {
  const x = f && typeof f === 'object' ? f : {};
  const fusi = x.fusi || {};
  const letti = eNumero(x.pronti);
  return [`Fusioni: pronti ${conta(x.pronti)}; fusi nelle ultime 6 ore ${conta(fusi.ultime6Ore)}, nelle ultime 24 ${conta(fusi.ultime24Ore)}; `
    + `il primo aspetta: ${x.primo ? chi(x.primo) : letti ? 'nessuno' : TRATTINO}.${letti ? '' : ' I lavori pronti non sono stati letti.'}`];
}
