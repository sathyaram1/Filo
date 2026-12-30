// I moduli veri delle impostazioni di Gestione dalla chat (#2249) caricati senza Electron, sul disco finto di chi chiama.
import { createRequire } from 'node:module';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { cartellaTemporanea } from './percorsi.mjs';

const require = createRequire(import.meta.url);
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const service = (nome) => require(join(ROOT, 'src', 'main', 'services', nome));

export function caricaModuli() {
  const userData = cartellaTemporanea('filo-gestione-chat-');
  process.env.FILO_USER_DATA = userData;
  writeFileSync(join(userData, 'storage.json'), '{}');
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'electron') return { app: { getPath: () => userData }, safeStorage: { isEncryptionAvailable: () => false } };
    return origLoad.call(this, request, parent, isMain);
  };
  const Disco = require(join(ROOT, 'src', 'main', 'shim', 'storage.js'));
  globalThis.self = globalThis;
  globalThis.chrome = { storage: { local: { get: Disco.get, set: Disco.set, remove: Disco.remove } } };
  for (const m of ['politicaModelli', 'constants', 'i18n', 'messages', 'modelCaps', 'modelUsage', 'profiloLeggero', 'modelChainEditor', 'pagineDelicate',
    'filoContesto', 'lunghezzaRisposte', 'corsiaVeloce', 'routineChiusura', 'vociImpostazioni', 'numeri', 'campoNumero', 'contenutoEsterno', 'timeFormat', 'storage', 'themeTokens',
    'tabColor', 'ttsVoices', 'filoMemory', 'preferences', 'autonomia', 'actionLevels', 'manopoleLimite', 'feedbackTransitions', 'routineSessioni',
    'consegna', 'routineModelli', 'spesaGiudici', 'routineCrediti', 'feedbackAttese', 'manutentoreOrdine', 'cambi', 'filoEventi', 'impostazioniGestioneModelli', 'versioniRitirate', 'impostazioniGestione', 'capabilities']) {
    require(join(ROOT, 'src', 'shared', `${m}.js`));
  }
}
