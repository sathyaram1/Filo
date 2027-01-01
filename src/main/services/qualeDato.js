// Quale dei dati riservati di un testo intende il modello, che li vede tutti come «[dato riservato]»: quello solo, quello
// accanto alle parole che scrive nel segnaposto («[dato riservato: codice di verifica]»), o quello che sta in quel posto
// («[dato riservato: secondo]», «[dato riservato: tutti]»). Prove: tests/unit/riempiRiservati.test.mjs.

const LONTANO = 300;

// Un valore che sta dentro un altro (il gruppo di un codice spezzato) è un suo pezzo, non un secondo dato. Due codici di un
// elenco letti insieme invece non sono un valore: stanno su righe diverse, o sono lunghi più di un gruppo.
function interi(trovati) {
  const nudo = (v) => String(v).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const letti = new Set(trovati.map((x) => nudo((x && x.valore) || '')));
  const insieme = (v) => {
    const righe = v.includes('\n');
    const pezzi = v.split(righe ? '\n' : /\s+/).map(nudo).filter(Boolean);
    return pezzi.length > 1 && pezzi.every((p) => letti.has(p) && (righe || p.length >= 6));
  };
  const out = new Map();
  for (const x of trovati) if (x && x.valore && !out.has(nudo(x.valore)) && !insieme(String(x.valore))) out.set(nudo(x.valore), x);
  return [...out].filter(([k]) => ![...out.keys()].some((j) => j !== k && j.includes(k))).map(([, x]) => x);
}

// I dati di un testo coi posti dove stanno scritti, dal primo all'ultimo. Quello che sta solo in un link lo si usa
// aprendolo: conta se non ce n'è un altro.
function datiDi(testo) {
  const L = globalThis.SN_LINK_DEL_MITTENTE;
  const link = L.collegamentiDi(testo);
  const dati = interi(globalThis.SN_PAVIMENTO.trova(testo)).map((x) => {
    const posti = L.posizioni(x.valore, testo);
    const fuori = posti.filter((p) => !link.some((l) => p >= l.da && p < l.a));
    return { valore: String(x.valore), regola: x.regola, posti: fuori.length ? fuori : posti, soloNelLink: posti.length > 0 && !fuori.length };
  }).sort((a, b) => (a.posti[0] ?? Infinity) - (b.posti[0] ?? Infinity));
  const scritti = dati.filter((d) => !d.soloNelLink);
  return scritti.length ? scritti : dati;
}

// Il posto nel testo: un numero dall'inizio, o dalla fine se negativo; `tutti` li vuole insieme.
const TUTTI = 'tutti';
const POSTI = new Map([
  ...['prim', 'second', 'terz', 'quart', 'quint', 'sest', 'settim', 'ottav', 'non', 'decim'].flatMap((r, i) => [[`${r}o`, i], [`${r}a`, i]]),
  ...['ultim', 'penultim'].flatMap((r, i) => [[`${r}o`, -1 - i], [`${r}a`, -1 - i]]),
  ...['tutti', 'tutte', 'entrambi', 'entrambe'].map((p) => [p, TUTTI]),
]);

// I primi cinque segni bastano: «codice» e «codici», «verifica» e «verificare». Un posto vuole la parola intera: «secondo»
// non sono i «60 secondi» di una scadenza.
const radici = (s) => [...s.replace(/[^\x00-\x7f]/g, (c) => c.normalize('NFD')[0]).matchAll(/[\p{L}\p{N}]{3,}/gu)]
  .map((m) => ({ parola: m[0].toLowerCase(), da: m.index, a: m.index + m[0].length }))
  .map((m) => ({ ...m, r: POSTI.has(m.parola) ? m.parola : m.parola.slice(0, 5) }));

// Ogni parola del testo è del dato più vicino, di preferenza quello che la segue nella stessa frase; vince il dato che ha
// più parole fra quelle chieste. Torna i vincitori, più d'uno se non si distinguono e nessuno se le parole non ci sono, e
// le parole di ognuno (`sue`).
function accanto(dati, testo, parole) {
  const posti = dati.flatMap((d) => d.posti.map((da) => ({ d, da, a: da + d.valore.length }))).sort((x, y) => x.da - y.da);
  const chieste = new Set(radici(parole).map((x) => x.r));
  const sue = new Map(dati.map((d) => [d, new Set()]));
  const costo = (da, a, indietro) => {
    if (a - da > LONTANO) return Infinity;
    const mezzo = testo.slice(da, a);
    return mezzo.length + (mezzo.match(/[.;!?\n]/g) || []).length * 40 + (mezzo.match(/,/g) || []).length * 20 + (indietro ? 15 : 0);
  };
  let i = 0;
  for (const p of radici(testo)) {
    if (!chieste.has(p.r)) continue;
    while (i < posti.length && posti[i].da < p.a) i++;
    const dopo = posti[i];
    const prima = posti[i - 1];
    const cd = dopo ? costo(p.a, dopo.da, false) : Infinity;
    const cp = prima && prima.a <= p.da ? costo(prima.a, p.da, true) : Infinity;
    if (cd < Infinity || cp < Infinity) sue.get(cd <= cp ? dopo.d : prima.d).add(p.r);
  }
  const max = Math.max(...[...sue.values()].map((s) => s.size));
  return { vincono: max ? dati.filter((d) => sue.get(d).size === max) : [], sue };
}

// Quelli nel posto chiesto. Le altre parole dicono di che tipo sono («il secondo codice», con una password in mezzo): in un
// elenco stanno solo accanto al primo. null se in questo testo quelle parole non ci sono.
function nelPosto(dati, testo, parole) {
  const posto = radici(parole).find((x) => POSTI.has(x.parola));
  const dove = POSTI.get(posto.parola);
  const intere = accanto(dati, testo, parole);
  // La parola c'è davvero accanto a uno solo: «il secondo fattore è 482913».
  if (dove !== TUTTI && intere.vincono.length === 1 && intere.sue.get(intere.vincono[0]).has(posto.r)) return intere.vincono;
  const altre = radici(parole).filter((x) => !POSTI.has(x.parola)).map((x) => x.r).join(' ');
  const suoi = altre ? accanto(dati, testo, altre).vincono : dati;
  if (!suoi.length) return null;
  const regole = new Set(suoi.map((d) => d.regola));
  const fra = dati.filter((d) => regole.has(d.regola));
  return dove === TUTTI ? fra : [fra.at(dove)].filter(Boolean);
}

// `testi` dal più recente, `parole` quelle nel segnaposto. Torna `{ dati: [{ valore, regola, fonte }] }`, più d'uno solo se
// li vuole tutti, o `{ errore: 'niente' | 'troppi' | 'quale' }`.
function qualeDato(testi, parole) {
  const visti = new Map();
  const colPosto = radici(parole || '').some((x) => POSTI.has(x.parola));
  for (const x of testi) {
    const dati = datiDi(x.testo);
    if (!dati.length) continue;
    const esce = (lista) => ({ dati: lista.map((d) => ({ valore: d.valore, regola: d.regola, fonte: x.fonte })) });
    if (!parole) return dati.length === 1 ? esce(dati) : { errore: 'troppi' };
    if (colPosto) {
      const suoi = nelPosto(dati, x.testo, parole);
      if (suoi) return suoi.length ? esce(suoi) : { errore: 'quale' };
    } else {
      const { vincono } = accanto(dati, x.testo, parole);
      if (vincono.length) return vincono.length === 1 ? esce(vincono) : { errore: 'quale' };
    }
    for (const d of dati) if (!visti.has(d.valore)) visti.set(d.valore, esce([d]));
  }
  if (!visti.size) return { errore: 'niente' };
  return visti.size === 1 && !colPosto ? [...visti.values()][0] : { errore: 'quale' };
}

module.exports = { qualeDato };
