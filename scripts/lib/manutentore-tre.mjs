// Le priorità 3 aperte nello stato del manutentore (#2514), dai numeri del server: quali sono ferme e da quanto.
// Funzioni pure; un'età che il server non sa è un trattino, mai uno zero.

const eta = (h) => (!Number.isFinite(h) ? '–' : h < 48 ? `${Math.floor(h)} h` : `${Math.floor(h / 24)} giorni`);
const pulito = (s, max = 20) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function voce(v) {
  const senza = v.inLavorazione ? 'in lavorazione' : `senza una sessione da ${eta(v.senzaSessioneDaOre)}`;
  return `- #${pulito(v.numero)}, a 3 da ${eta(v.daOre)}: ${senza}${v.aspettaOwner ? ', aspetta già l\'owner' : ''}${v.ferma ? ', FERMA' : ''}`;
}

/** Una riga di testa e una per 3, le ferme prima. Un server di prima non le dice: nessuna riga. PURA. */
export function righeTre(p) {
  if (!p || typeof p !== 'object') return [];
  if (p.errore || !Array.isArray(p.voci)) return [`Priorità 3 aperte: – (non lette: ${pulito(p.errore, 200)}).`];
  const ferme = p.voci.filter((v) => v.ferma).length;
  const buchi = p.illeggibili ? ` ${p.illeggibili} feedback non si leggono: fra loro può esserci una 3.` : '';
  if (!p.voci.length) return [`Priorità 3 aperte: nessuna.${buchi}`];
  return [`Priorità 3 aperte: ${p.voci.length}, ferme da più di ${p.sogliaOre} ore ${ferme}.${buchi}`, ...p.voci.map(voce)];
}
