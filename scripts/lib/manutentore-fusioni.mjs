// Le fusioni (#3843, #4059), in testa allo stato del manutentore, e la corsia di sblocco, dai numeri del server. Funzioni
// pure; un numero che il server non sa è un trattino, mai uno zero.

const TRATTINO = '–';
const pulito = (s, max = 300) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max)}… (altri ${t.length - max} caratteri non mostrati)` : t;
};
const eNumero = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const conta = (v) => (eNumero(v) ? Number(v) : TRATTINO);
const durata = (min) => (!eNumero(min) ? TRATTINO : Number(min) < 120 ? `${Number(min)} min` : `${Math.floor(Number(min) / 60)} h`);
const CHE = Object.freeze({ conflitto: 'tornato per conflitto con main', prove_rosse: 'tornato per prove rosse',
  fonti_indietro: 'tornato perché la copia dei file di Filo che sta nel server era indietro', fuso: 'fuso', uscito: 'uscito dalla fila' });

const chi = (x) => `${pulito(x.num, 20) || TRATTINO}${x.server ? ' (con parte server)' : ''} da ${durata(x.minuti)}`;

/** I file in conflitto; `inComune`: il server non ha potuto dirlo e dà quelli cambiati da tutti e due i lati. */
const rigaFile = (e) => (Array.isArray(e.file) && e.file.length
  ? `; ${e.inComune ? 'cambiati anche su main' : 'in conflitto'}: ${e.file.map((x) => pulito(x, 200)).join(', ')}${eNumero(e.altri) && Number(e.altri) > 0 ? ` e altri ${Number(e.altri)}` : ''}` : '');
const rigaEsito = (e) => `  - ${pulito(e.num, 20) || TRATTINO}${e.server ? ' (server)' : ''}: ${CHE[e.che] || 'altro'}${e.verde ? ', era verde' : ''}, ${durata(e.minuti)} fa${rigaFile(e)}`
  + `${Array.isArray(e.prove) && e.prove.length ? `; prove: ${e.prove.map((x) => pulito(x, 200)).join(', ')}` : ''}`;

/** La testa dello stato: pronti, fusi nelle ultime ore, da quanto aspetta il primo; sotto, la fila e gli ultimi esiti. PURA. */
export function righeFusioni(f) {
  const x = f && typeof f === 'object' ? f : {};
  const fusi = x.fusi || {};
  const letta = eNumero(x.pronti);
  const righe = [`Fusioni: pronti ${conta(x.pronti)}; fusi nelle ultime 6 ore ${conta(fusi.ultime6Ore)}, nelle ultime 24 ${conta(fusi.ultime24Ore)}; `
    + `il primo aspetta: ${x.primo ? chi(x.primo) : letta ? 'nessuno' : TRATTINO}.${letta ? '' : ' La fila non è stata letta.'}`
    + `${x.misuraVecchia ? ` ATTENZIONE: misura di ${durata(x.misuratoMinuti)} fa, il giro che la rifà non gira.` : ''}`];
  if (x.corsia) righe.push(`  corsia di sblocco: ${chi(x.corsia)}`);
  if (!letta) return righe;
  righe.push(`  chi aspetta da più tempo: ${x.daPiuTempo ? chi(x.daPiuTempo) : 'nessuno'}; con parte server ${conta(x.prontiServer)}; `
    + `verdi non ancora fusi ${conta(x.verdiInFila)}; aspettano main del server verde ${conta(x.aspettanoMainVerde)}`);
  const esiti = Array.isArray(x.esiti) ? x.esiti : [];
  righe.push(`  ultimi esiti, dal più nuovo: ${esiti.length ? '' : 'nessuno'}`.trimEnd(), ...esiti.map(rigaEsito));
  return righe;
}

/** La risposta del server a `corsia <N>` e a `corsia togli`. PURA. */
export function rigaCorsia(x, togli = false) {
  if (togli) return x.num ? `${pulito(x.num, 20)} fuori dalla corsia di sblocco.` : 'La corsia di sblocco era già libera.';
  return `${pulito(x.num, 20)} ${x.giaDentro ? 'è già' : 'è'} nella corsia di sblocco: passa davanti nella fila delle fusioni, coi controlli di tutti.`;
}
