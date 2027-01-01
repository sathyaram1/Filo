// Perché non partono le voci dell'ordine (#2768) e i compiti pronti (#3272), nel quadro `stato` del manutentore, come
// li scrive il pacemaker. Solo testo, niente chiamate. Prove in tests/unit/manutentore.test.mjs e statoAttese.test.mjs.

import { istanteIso } from './stato-pause.mjs';

const unaRiga = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();

/**
 * Perché ogni voce dell'ordine che l'ultimo giro non ha acceso non parte, come lo scrive il pacemaker con le sue regole
 * (#2768): senza, un pronto che non parte per ore è muto. Chi è al lavoro o acceso non ha una riga. PURA.
 */
export function righeAttese(a) {
  if (a === undefined) return ['Perché non partono: il server non lo dice ancora.'];
  if (!a || typeof a !== 'object') return ['Perché non partono: il pacemaker non l\'ha ancora scritto.'];
  const dal = `dal giro delle ${istanteIso(a.atMs)}`;
  if (a.generale) return [`Perché non partono (${dal}): ${unaRiga(a.generale)}.`];
  const voci = Array.isArray(a.voci) ? a.voci : [];
  if (!voci.length) return [`Perché non partono (${dal}): niente, ogni voce aperta dell'ordine è al lavoro o accesa.`];
  return [
    `Perché non partono (${dal}):`,
    ...voci.map((v) => `- #${unaRiga(v && v.numero)} ${unaRiga(v && v.motivo)}`),
    ...(Number(a.oltre) > 0 ? [`- e altre ${Number(a.oltre)} voci, oltre le prime ${voci.length}`] : []),
  ];
}

/**
 * I compiti fermi per guasto (#2705), finché lo sono: il segnale lo dice una volta sola. Nessun fermo, nessuna riga. PURA.
 */
export function righeCompitiFermi(a) {
  if (a === undefined) return ['Compiti fermi per guasto: il server non li dice ancora.'];
  if (!Array.isArray(a)) return [`Compiti fermi per guasto: non letti (${unaRiga(a && a.errore) || 'il server non ha detto perché'}).`];
  if (!a.length) return [];
  return [
    `Compiti fermi per guasto (${a.length}), non ripartono da soli:`,
    ...a.map((v) => {
      const id = unaRiga(v && v.id) || '?';
      const spesa = Number(v && v.spesaUsd) > 0 ? `${Number(v.spesaUsd).toFixed(2).replace('.', ',')} $` : '—';
      const perche = unaRiga(v && (v.motivo || v.gruppo)) || 'motivo non mostrato: non è scritto da un fidato';
      return `- ${id} ${unaRiga(v && v.nome) || (v && v.tipo === 'manuale' ? 'scritto a mano' : 'senza nome')}, dal ${istanteIso(v && v.atMs)}, spesi ${spesa}: ${perche}. Quando la causa è passata: sblocca ${id}`;
    }),
  ];
}

/**
 * I compiti pronti che l'ultimo giro non ha acceso (#3272), col perché della voce che li prende (il codice del
 * pacemaker, come in «Ultimo giro per voce»): senza, un compito che aspetta un posto non si vedeva da nessuna parte. PURA.
 */
export function righeCompitiAttese(a) {
  if (a === undefined) return ['Compiti che non partono: il server non lo dice ancora.'];
  if (!a || typeof a !== 'object') return ['Compiti che non partono: il pacemaker non l\'ha ancora scritto.'];
  const voci = Array.isArray(a.voci) ? a.voci.filter((v) => v && typeof v === 'object') : [];
  const dal = `dal giro delle ${istanteIso(a.atMs)}`;
  if (!voci.length) return [`Compiti che non partono (${dal}): nessuno, ogni compito pronto è al lavoro.`];
  const riga = (v) => {
    const chi = `${unaRiga(v.id) || '?'}${Number.isFinite(Number(v.urgenza)) && v.urgenza !== null ? ` urgenza ${Number(v.urgenza)}` : ''}${v.ambito ? ` (${unaRiga(v.ambito)})` : ''}`;
    if (v.arriva === true) return `- ${chi}: una sessione della voce ${unaRiga(v.voce) || '?'} è in arrivo`;
    return `- ${chi}: voce ${unaRiga(v.voce) || '?'}, ${unaRiga(v.perche) || 'perché non scritto'}`;
  };
  return [
    `Compiti che non partono (${dal}):`,
    ...voci.map(riga),
    ...(Number(a.oltre) > 0 ? [`- e altri ${Number(a.oltre)} compiti, oltre i primi ${voci.length}`] : []),
  ];
}
