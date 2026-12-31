// Quale dei dati riservati di un testo intende il modello, che li vede tutti come «[dato riservato]»: quello solo, o
// quello accanto alle parole che scrive nel segnaposto, «[dato riservato: codice di verifica]».
// Prove: tests/unit/riempiRiservati.test.mjs.

const LONTANO = 300;

// Un valore che sta dentro un altro (il gruppo di un codice spezzato) è un suo pezzo, non un secondo dato.
function interi(trovati) {
  const nudo = (v) => String(v).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const out = new Map();
  for (const x of trovati) if (x && x.valore && !out.has(nudo(x.valore))) out.set(nudo(x.valore), x);
  return [...out].filter(([k]) => ![...out.keys()].some((j) => j !== k && j.includes(k))).map(([, x]) => x);
}

// I dati di un testo coi posti dove stanno scritti. Quello che sta solo in un link lo si usa aprendolo: conta se non ce
// n'è un altro.
function datiDi(testo) {
  const L = globalThis.SN_LINK_DEL_MITTENTE;
  const link = L.collegamentiDi(testo);
  const dati = interi(globalThis.SN_PAVIMENTO.trova(testo)).map((x) => {
    const posti = L.posizioni(x.valore, testo);
    const fuori = posti.filter((p) => !link.some((l) => p >= l.da && p < l.a));
    return { valore: String(x.valore), regola: x.regola, posti: fuori.length ? fuori : posti, soloNelLink: posti.length > 0 && !fuori.length };
  });
  const scritti = dati.filter((d) => !d.soloNelLink);
  return scritti.length ? scritti : dati;
}

// I primi cinque segni bastano: «codice» e «codici», «verifica» e «verificare».
const radici = (s) => [...s.normalize('NFD').replace(/\p{M}/gu, (m) => ' '.repeat(m.length)).toLowerCase().matchAll(/[\p{L}\p{N}]{3,}/gu)]
  .map((m) => ({ r: m[0].slice(0, 5), da: m.index, a: m.index + m[0].length }));

// Ogni parola del testo è del dato più vicino, di preferenza quello che la segue nella stessa frase; vince il dato che ha
// più parole fra quelle chieste. Torna i vincitori: più d'uno se non si distinguono, nessuno se le parole non ci sono.
function accanto(dati, testo, parole) {
  const t = testo.normalize('NFC');
  const posti = dati.flatMap((d) => globalThis.SN_LINK_DEL_MITTENTE.posizioni(d.valore, t).filter((p) => d.posti.length < 2 || t !== testo || d.posti.includes(p))
    .map((da) => ({ d, da, a: da + d.valore.length }))).sort((x, y) => x.da - y.da);
  const chieste = new Set(radici(parole).map((x) => x.r));
  const sue = new Map(dati.map((d) => [d, new Set()]));
  const costo = (da, a, indietro) => {
    if (a - da > LONTANO) return Infinity;
    const mezzo = t.slice(da, a);
    return mezzo.length + (mezzo.match(/[.;!?\n]/g) || []).length * 40 + (mezzo.match(/,/g) || []).length * 20 + (indietro ? 15 : 0);
  };
  let i = 0;
  for (const p of radici(t)) {
    if (!chieste.has(p.r)) continue;
    while (i < posti.length && posti[i].da < p.a) i++;
    const dopo = posti[i];
    const prima = posti[i - 1];
    const cd = dopo ? costo(p.a, dopo.da, false) : Infinity;
    const cp = prima && prima.a <= p.da ? costo(prima.a, p.da, true) : Infinity;
    if (cd < Infinity || cp < Infinity) sue.get(cd <= cp ? dopo.d : prima.d).add(p.r);
  }
  const max = Math.max(...[...sue.values()].map((s) => s.size));
  return max ? dati.filter((d) => sue.get(d).size === max) : [];
}

// `testi` dal più recente, `parole` quelle nel segnaposto. Torna `{ valore, regola, fonte }` o `{ errore: 'niente' |
// 'troppi' | 'quale' }`.
function qualeDato(testi, parole) {
  const visti = new Map();
  for (const x of testi) {
    const dati = datiDi(x.testo);
    if (!dati.length) continue;
    const uno = (d) => ({ valore: d.valore, regola: d.regola, fonte: x.fonte });
    if (!parole) return dati.length === 1 ? uno(dati[0]) : { errore: 'troppi' };
    const suoi = accanto(dati, x.testo, parole);
    if (suoi.length) return suoi.length === 1 ? uno(suoi[0]) : { errore: 'quale' };
    for (const d of dati) if (!visti.has(d.valore)) visti.set(d.valore, uno(d));
  }
  if (!visti.size) return { errore: 'niente' };
  return visti.size === 1 ? [...visti.values()][0] : { errore: 'quale' };
}

module.exports = { qualeDato };
