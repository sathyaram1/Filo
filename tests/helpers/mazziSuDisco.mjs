// Il deckStore e le chat dei mazzi veri, su un disco finto in memoria: per gli unit test di chi scrive i mazzi dal main.
// Torna { db: Map id → mazzo salvato, scritture: () => quante volte i mazzi si sono salvati, azzera() }.

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');

export function mazziSuDisco() {
  for (const f of ['constants', 'decks', 'deckModifiche', 'deckChat']) require(join(SRC, 'shared', `${f}.js`));
  const { DECKS } = globalThis.SN_CONST.STORAGE_KEYS;
  const db = new Map();
  const altro = new Map();
  let scritture = 0;
  globalThis.chrome = {
    storage: {
      local: {
        get: async (k) => ({ [k]: k === DECKS ? structuredClone([...db.values()]) : structuredClone(altro.get(k)) }),
        set: async (obj) => {
          for (const [k, v] of Object.entries(obj)) {
            if (k !== DECKS) { altro.set(k, structuredClone(v)); continue; }
            scritture += 1;
            db.clear();
            for (const d of v) db.set(d.id, structuredClone(d));
          }
        },
      },
    },
  };
  require(join(SRC, 'main', 'services', 'deckStore.js'));
  require(join(SRC, 'main', 'services', 'deckChats.js'));
  return { db, scritture: () => scritture, azzera() { db.clear(); altro.clear(); scritture = 0; } };
}
