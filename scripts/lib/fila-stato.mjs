// La fila nello stato del manutentore (SPEC-FILA § 2.5, #3033): per ogni lavoro in fila non partito, perché. Le
// regole stanno nel server (routine/fila.js); qui solo le righe. Prove: tests/unit/manutentoreFila.test.mjs.

const una = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

/** Le righe della fila: niente se il server non la manda (spenta e non chiesta). PURA. */
export function righeFila(f) {
  if (f === undefined) return [];
  if (!f || typeof f !== 'object') return ['Fila: il server non la dice.'];
  if (f.errore) return [`Fila: non si legge adesso (${una(f.errore).slice(0, 200)}).`];
  const lavori = Array.isArray(f.lavori) ? f.lavori : [];
  const posti = f.posti === null || f.posti === undefined ? '-' : f.posti;
  const testa = `Fila ${f.accesa ? 'accesa' : 'spenta (anteprima)'}: ${f.inFila ?? '-'} lavori a 2 su un tetto di ${f.tetto ?? '-'}, `
    + `${f.emergenze ?? '-'} a 3, posti liberi ${posti}.`;
  const ferme = lavori.filter((l) => l && !l.partito && !l.parte);
  const partono = lavori.filter((l) => l && l.parte).map((l) => `#${una(l.numero)}`);
  return [
    testa,
    ...(partono.length ? [`- partono: ${partono.join(', ')}`] : []),
    ...ferme.map((l) => `- #${una(l.numero)} (${l.priorita === 3 ? '3' : '2'}${l.filaDal ? `, in fila dal ${una(l.filaDal).slice(0, 16)}` : ''}): ${una(l.perche) || '?'}${l.prenota ? '; prenota i suoi file' : ''}`),
  ];
}
