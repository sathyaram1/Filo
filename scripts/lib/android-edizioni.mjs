// L'edizione per il Play Store si costruisce senza le aree che Google non ammette (android/app/src/mani e src/soloFile): una
// traccia rimasta, anche solo un permesso, basta a far rifiutare l'app.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileSotto } from './android.mjs';

/** Ciò che dice che il modulo c'è: le sue classi, il permesso, i testi, le regole. Le prime quattro stanno nel manifesto. */
export const TRACCE = [
  'BIND_ACCESSIBILITY_SERVICE', 'android.accessibilityservice.AccessibilityService', 'QUERY_ADVANCED_PROTECTION_MODE', 'red.filo.app.aree.mani',
  'red/filo/app/aree/mani/', 'mani_servizio', 'mani_descrizione', 'usare le altre app',
];

/** Le tracce trovate nell'APK aperto in `dir`, coi file in cui stanno. Un manifesto compilato scrive con due byte per lettera. */
export function tracceDelleMani(dir) {
  const file = fileSotto(dir);
  const trovate = file.filter((f) => /(^|[\\/])mani[\\/_]/.test(f)).map((f) => `${f} (il file)`);
  for (const f of file) {
    const dentro = readFileSync(join(dir, f));
    for (const t of TRACCE) if (dentro.includes(t) || dentro.includes(Buffer.from(t, 'utf16le'))) trovate.push(`${t} in ${f}`);
  }
  return trovate;
}
