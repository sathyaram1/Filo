// Cosa una correzione lascia da giudicare a un altro. Dove la verifica è una sola (#4245) nessuno lo guarderebbe, e le
// prove del giro uscirebbero dal ramo: la consegna chiede allora un'altra verifica.

import { execFileSync } from './lanci-nascosti.cjs';
import { proveRiparateNelGiro, rilanciaProveTolte } from './prove-tolte.mjs';
import { dentroProveGiro } from './solo-tolte.mjs';

const git = (args, root) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });

/** I commit vuoti dopo `base`: è così che chi corregge spiega un rilievo che ritiene sbagliato (verifierRound.consegnaSenzaCommit). */
function commitVuoti(base, root) {
  if (!base) return [];
  return git(['log', '--no-merges', '--format=%H', `${base}..HEAD`], root).split('\n').filter(Boolean)
    .filter((c) => git(['rev-parse', `${c}^{tree}`], root) === git(['rev-parse', `${c}^^{tree}`], root));
}

/**
 * Perché serve un'altra verifica, '' se niente resta aperto. `cartella`: quella delle prove del giro; `base`: il commit
 * da cui è partita la correzione; `rilancia: false` non corre le prove rimaste (un'altra verifica le corre comunque).
 * Ciò che non si riesce a sapere conta come aperto.
 */
export function cosaRestaAperto({ cartella, base = '', root, rilancia = true, opzioni = {} }) {
  try {
    const vuoti = commitVuoti(base, root);
    if (vuoti.length) return `un rilievo è spiegato invece che corretto (${vuoti.map((c) => c.slice(0, 8)).join(', ')})`;
    if (!dentroProveGiro(`${cartella}/`)) return '';
    const riparate = proveRiparateNelGiro(cartella.split('/').pop(), root);
    if (riparate.length) return `una prova del giro è stata riparata (${riparate.map((x) => x.prova).join(', ')})`;
    const prove = rilancia ? git(['ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', `${cartella}/`], root).split('\0').filter((f) => /\.spec\.m?js$/.test(f)) : [];
    if (!prove.length) return '';
    const r = rilanciaProveTolte(prove, 'HEAD', root, { titolo: 'Dopo questa consegna può non esserci un\'altra verifica: rilancio le prove del giro rimaste.', ...opzioni });
    if (r.motivo) return `le prove del giro rimaste non si sono potute rilanciare (${r.motivo})`;
    return r.rosse.length ? `una prova del giro è ancora rossa (${r.rosse.join(', ')})` : '';
  } catch (e) {
    return `non si è potuto controllare cosa resta aperto (${e.message.split('\n')[0]})`;
  }
}
