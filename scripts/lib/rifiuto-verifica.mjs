// Cosa fare quando `npm run finish` si ferma per la verifica: il passo dipende da dove sta il giro.
// Lo stato del giro è quello di verify-local (withRequest, withCritique, withFixed). Test: tests/unit/rifiutiDellaFusione.test.mjs.

const AVVIO = [
  'Non pubblico. Per farla partire:',
  '  node scripts/verify-local.mjs start "<cosa aveva chiesto l\'owner>"',
  'poi consegna il testo stampato a un\'ISTANZA NUOVA (non a te stesso: chi ha scritto il codice non può verificarlo), e',
  'lascia che registri la critica. Un esito vale per il commit su cui è stato dato: se il ramo cambia, serve un\'altra',
  'verifica (rilancia `start`, senza argomenti).',
];

/** Il rifiuto di finish: il perché e il passo che manca. `entry` è la voce del ramo in verify-local, `head` la punta. PURA. */
export function testoRifiutoVerifica({ entry = null, head = '', reason = '' } = {}) {
  const avviata = !!(entry && entry.request && !entry.verdict);
  // Ridettare lo stesso `start` a chi l'ha appena lanciato gli dice che non è servito.
  if (avviata && head && entry.requestedSha === head) {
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
  const perche = avviata && head ? 'il codice è cambiato dopo l\'avvio della verifica, che aspettava la critica su un altro commit' : reason;
  return [`✗ Verifica mancante o non superata: ${perche}`, ...AVVIO.map((r) => `  ${r}`)].join('\n');
}
