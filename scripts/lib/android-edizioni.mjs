// L'edizione per il Play Store si costruisce senza le aree che Google non ammette (android/app/src/mani e src/soloFile): una
// traccia rimasta, anche solo un permesso, basta a far rifiutare l'app.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileSotto } from './android.mjs';

/** Nel manifesto: i nomi dei permessi stanno anche nel codice comune, che senza la dichiarazione non li può usare. */
export const NEL_MANIFESTO = [
  'BIND_ACCESSIBILITY_SERVICE', 'QUERY_ADVANCED_PROTECTION_MODE', 'red.filo.app.aree.mani', 'red.filo.app.aree.aggiornamenti',
  'REQUEST_INSTALL_PACKAGES', 'MANAGE_EXTERNAL_STORAGE', 'READ_EXTERNAL_STORAGE', 'READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO',
  'READ_MEDIA_VISUAL_USER_SELECTED', 'READ_CALENDAR', 'REQUEST_IGNORE_BATTERY_OPTIMIZATIONS', 'USE_EXACT_ALARM',
];
/** In qualunque file: le classi, i testi, le regole. */
export const OVUNQUE = [
  'android.accessibilityservice.AccessibilityService', 'red/filo/app/aree/mani/', 'red/filo/app/aree/usaleapp/', 'mani_servizio', 'mani_descrizione', 'usare le altre app',
  'red/filo/app/aree/aggiornamenti/', 'red/filo/app/aree/file/', 'releases/download/android',
];
export const TRACCE = [...NEL_MANIFESTO, ...OVUNQUE];

/** Le tracce trovate nell'APK o nell'AAB aperto in `dir`, coi file in cui stanno. Un manifesto compilato scrive con due byte per lettera. */
export function tracceVietate(dir) {
  const file = fileSotto(dir);
  const trovate = file.filter((f) => /(^|[\\/])mani[\\/_]/.test(f)).map((f) => `${f} (il file)`);
  for (const f of file) {
    const dentro = readFileSync(join(dir, f));
    const qui = f.endsWith('AndroidManifest.xml') ? TRACCE : OVUNQUE;
    for (const t of qui) if (dentro.includes(t) || dentro.includes(Buffer.from(t, 'utf16le'))) trovate.push(`${t} in ${f}`);
  }
  return trovate;
}
