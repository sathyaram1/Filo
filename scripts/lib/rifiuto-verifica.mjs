// Cosa fare quando `npm run finish` si ferma per la verifica: il passo dipende da dove sta il giro.
// Lo stato del giro è quello di verify-local (withRequest, withCritique, withFixed). Test: tests/unit/rifiutiDellaFusione.test.mjs.

import { codiceCambiatoDallAvvio } from './codice-fermo.mjs';
import { testoServerMossoDallAvvio } from './ramo-server.mjs';

const AVVIO = [
  'Non pubblico. Per farla partire:',
  '  node scripts/verify-local.mjs start "<cosa aveva chiesto l\'owner>"',
  'poi consegna il testo stampato a un\'ISTANZA NUOVA (non a te stesso: chi ha scritto il codice non può verificarlo), e',
  'lascia che registri la critica. Un esito vale per il commit su cui è stato dato: se il ramo cambia, serve un\'altra',
  'verifica (rilancia `start`, senza argomenti).',
];

/**
 * Perché una verifica avviata non vale più, '' se vale: la stessa regola con cui verify-local accetta la critica, così
 * le prove che chi verifica committa non passano per codice cambiato. Senza `root` conta solo la punta.
 */
function avvioDecaduto(entry, head, root, server) {
  if (server && 'requestedServer' in entry && testoServerMossoDallAvvio(entry.requestedServer, server)) {
    return 'il ramo del server si è mosso dopo l\'avvio della verifica, che aspettava la critica su un altro commit';
  }
  if (entry.requestedSha === head) return '';
  const fermo = root ? codiceCambiatoDallAvvio(entry.requestedSha, root) : null;
  if (fermo && !fermo.motivo && !fermo.cambiati.length) return '';
  return 'il codice è cambiato dopo l\'avvio della verifica, che aspettava la critica su un altro commit';
}

/**
 * Il rifiuto di finish: il perché e il passo che manca. `entry` è la voce del ramo in verify-local, `head` la punta,
 * `root` il repo in cui guardare cosa è cambiato, `server` statoRamoServer (null se non c'è).
 */
export function testoRifiutoVerifica({ entry = null, head = '', reason = '', root = '', server = null } = {}) {
  const avviata = !!(entry && entry.request && !entry.verdict && head);
  const decaduta = avviata ? avvioDecaduto(entry, head, root, server) : '';
  // Ridettare lo stesso `start` a chi l'ha appena lanciato gli dice che non è servito.
  if (avviata && !decaduta) {
    return [
      `✗ La verifica di questo contenuto (${head.slice(0, 8)}) è già registrata come avviata, e manca la critica.`,
      '  Non pubblico. Adesso si aspetta l\'istanza che verifica, col testo che l\'avvio ha stampato: quando ha registrato la',
      '  critica e il lavoro passa, rilancia npm run finish. Gli esiti di prima non valgono più.',
    ].join('\n');
  }
  if (entry && entry.verdict === 'fix-pending') {
    return [
      `✗ Verifica non superata: ${reason}`,
      '  Non pubblico. I rilievi di questo giro si correggono e si consegnano:',
      '    node scripts/verify-local.mjs corretto "<cosa hai corretto>"',
      '  poi parte un\'altra verifica.',
    ].join('\n');
  }
  return [`✗ Verifica mancante o non superata: ${decaduta || reason}`, ...AVVIO.map((r) => `  ${r}`)].join('\n');
}
