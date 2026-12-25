// «Le fusioni scorrono» (#3843): il primo numero dello stato del manutentore, il segnale `fusioni_ferme` e la corsia di
// sblocco, dai numeri del server. Funzioni pure; un numero che il server non sa è un trattino, mai uno zero.

const TRATTINO = '–';
const pulito = (s, max = 300) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max)}… (altri ${t.length - max} caratteri non mostrati)` : t;
};
const eNumero = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const conta = (v) => (eNumero(v) ? Number(v) : TRATTINO);
const durata = (min) => (!eNumero(min) ? TRATTINO : Number(min) < 120 ? `${Number(min)} min` : `${Math.floor(Number(min) / 60)} h`);
const NOMI = Object.freeze({ app: 'app', server: 'server' });
const CHE = Object.freeze({ conflitto: 'tornato per conflitto con main', prove_rosse: 'tornato per prove rosse',
  fonti_indietro: 'tornato perché la copia dei file di Filo che sta nel server era indietro', fuso: 'fuso', uscito: 'uscito dalla fila' });

function lato(nome, l) {
  const x = l || {};
  const u = x.ultimaFusione;
  return `${nome} ${x.ferma ? `FERMA da ${durata(x.daMinuti)}` : 'scorre'}, ultima fusione ${u ? `${durata(u.minuti)} fa${u.num ? ` (${pulito(u.num, 20)})` : ''}` : TRATTINO}, pronti ${conta(x.pronti)}`;
}

/** La riga di testa. PURA. */
export function rigaFusioni(f) {
  if (!f || typeof f !== 'object') return `Le fusioni scorrono: ${TRATTINO} (il server non le misura ancora).`;
  if (f.nonLette) return `Le fusioni scorrono: ${TRATTINO} (misura non letta).`;
  const vecchia = f.misuraVecchia ? ` ATTENZIONE: misura di ${durata(f.misuratoMinuti)} fa, il giro che la rifà non gira.` : '';
  return `Le fusioni scorrono: ${f.ferme ? 'NO' : 'sì'}. ${Object.entries(NOMI).map(([k, nome]) => lato(nome, f[k])).join('; ')}.${vecchia}`;
}

/** I file in conflitto; `inComune`: il server non ha potuto dirlo e dà quelli cambiati da tutti e due i lati. */
const rigaFile = (e) => (Array.isArray(e.file) && e.file.length
  ? `; ${e.inComune ? 'cambiati anche su main' : 'in conflitto'}: ${e.file.map((x) => pulito(x, 200)).join(', ')}${eNumero(e.altri) && Number(e.altri) > 0 ? ` e altri ${Number(e.altri)}` : ''}` : '');
const rigaEsito = (e) => `  - ${pulito(e.num, 20) || TRATTINO}${e.server ? ' (server)' : ''}: ${CHE[e.che] || 'altro'}${e.verde ? ', era verde' : ''}, ${durata(e.minuti)} fa${rigaFile(e)}`
  + `${Array.isArray(e.prove) && e.prove.length ? `; prove: ${e.prove.map((x) => pulito(x, 200)).join(', ')}` : ''}`;

/** La testa dello stato: una riga se scorrono; da ferme anche causa, testa della fila ed esiti. PURA. */
export function righeFusioni(f) {
  const righe = [rigaFusioni(f)];
  if (!f || typeof f !== 'object' || f.nonLette) return righe;
  if (f.corsia) righe.push(`  corsia di sblocco: ${pulito(f.corsia.num, 20)}, da ${durata(f.corsia.minuti)}`);
  if (!f.ferme) return righe;
  for (const [k, nome] of Object.entries(NOMI)) {
    const l = f[k] || {};
    if (l.ferma) righe.push(`  causa probabile (${nome}): ${pulito(l.causa && l.causa.riga) || TRATTINO}${l.allarme ? `; allarme ${pulito(l.allarme, 20)}` : ''}`);
  }
  const t = f.testa;
  righe.push(`  in testa: ${t ? `${pulito(t.num, 20) || TRATTINO}${t.server ? ' (con parte server)' : ''}, pronto da ${durata(t.minuti)}, aspetta ${pulito(t.attesa, 30) || TRATTINO}` : 'nessuno'}; `
    + `verdi non ancora fusi ${conta(f.verdiInFila)}; aspettano main del server verde ${conta(f.aspettanoMainVerde)}`);
  const esiti = Array.isArray(f.esiti) ? f.esiti : [];
  righe.push(`  ultimi esiti, dal più nuovo: ${esiti.length ? '' : 'nessuno'}`.trimEnd(), ...esiti.map(rigaEsito));
  return righe;
}

/** La risposta del server a `corsia <N>` e a `corsia togli`. PURA. */
export function rigaCorsia(x, togli = false) {
  if (togli) return x.num ? `${pulito(x.num, 20)} fuori dalla corsia di sblocco.` : 'La corsia di sblocco era già libera.';
  return `${pulito(x.num, 20)} ${x.giaDentro ? 'è già' : 'è'} nella corsia di sblocco: passa davanti nella fila delle fusioni, coi controlli di tutti.`;
}
