// Come si legge il registro degli unit: le posizioni di node e le righe rosse del lanciatore. Solo moduli di Node: lo
// carica anche l'avviso su main, che non installa niente. Lo usano build-alarm, rossi-unit e misura-k; sentinella:
// tests/unit/rossiUnit.test.mjs, sulle righe scritte dal lanciatore vero.

/**
 * Una `location:` di node: `{ file, riga }`, il file relativo a `radice` (o tagliato all'ultima cartella `tests/`) con le
 * barre normali, e `:riga:colonna` com'era. Il registro di Windows ha barre rovesciate, a volte raddoppiate. PURA.
 */
export function posizioneNelRepo(posizione, radice = '') {
  const base = String(radice || '').replace(/\\+/g, '/').replace(/\/+$/, '').toLowerCase();
  const p = String(posizione || '').trim().replace(/^['"]|['"]$/g, '').replace(/\\+/g, '/');
  const riga = p.match(/(:\d+){1,2}$/)?.[0] || '';
  let file = p.slice(0, p.length - riga.length);
  if (base && file.toLowerCase().startsWith(`${base}/`)) file = file.slice(base.length + 1);
  else if (file.includes('/tests/')) file = file.slice(file.lastIndexOf('/tests/') + 1);
  return { file, riga };
}

/**
 * Una riga rossa scritta da run-unit-tests (testoFermo, testoFileChiusi, testoFileFiniti, testoRunnerAppeso): `{ file }`,
 * i file che nomina ([] per la corsa ferma senza un file), o null se non è una di loro. PURA.
 */
export function rigaRossaDelLanciatore(riga) {
  const r = String(riga || '').trim();
  const elenco = (s) => s.split(', ').map((f) => f.replace(/\s+\(fermo da [^)]*\)$/, '').trim()).filter(Boolean);
  const chiusi = r.match(/^\[test:unit\] chiusi insieme, senza esito: (.+?)\.?$/);
  if (chiusi) return { file: elenco(chiusi[1]) };
  if (/^\[test:unit\] ROSSO: per .+? non è andato avanti niente/.test(r)) return { file: [] };
  const uno = r.match(/^\[test:unit\] ROSSO: (.+?) (?:non è andato avanti per |ha dato l'esito di tutte le sue prove)/);
  if (uno) return { file: [uno[1]] };
  if (!/^\[test:unit\] ROSSO: node --test non raccoglieva .*era appeso lui/.test(r)) return null;
  const inCorso = r.match(/ In corso, senza esito: (.+?)\.$/);
  return { file: inCorso ? elenco(inCorso[1]) : [] };
}
