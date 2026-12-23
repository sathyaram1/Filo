// Verifica #3577, giro 1, rilievo 4: chi mette la chiave a mano (senza GitHub CLI, o se GitHub la rifiuta) deve sapere anche
// come far uscire la prima versione: da sé non parte, e col comando completo invece sì.
import { test, expect } from '@playwright/test';
import { existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

// prova riparata: chiamava il comando col nome che aveva alla critica, e il rilievo 1 gliel'ha cambiato.
const COMANDO = ['scripts/release-android-chiave.mjs', 'scripts/android-chiave.mjs'].map((f) => resolve(process.cwd(), f)).find((f) => existsSync(f));
const { esegui } = await import(pathToFileURL(COMANDO).href);

const NIENTE = { manca: false, ok: true, uscita: '[]', errore: '' };
const CASI = {
  'senza GitHub CLI': () => ({ manca: true, ok: false, uscita: '', errore: '' }),
  'GitHub rifiuta il segreto': (args) => (args[1] === 'set' ? { ...NIENTE, ok: false, errore: 'HTTP 403' } : NIENTE),
};

for (const [caso, gh] of Object.entries(CASI)) {
  test(`r4 ${caso}: le istruzioni a mano dicono come far uscire la versione`, async () => {
    const dove = mkdtempSync(join(tmpdir(), 'filo-3577-'));
    const righe = [];
    try {
      await esegui([dove], { gh, pubblicata: async () => '', log: (r) => righe.push(r), bit: 2048 }).catch((e) => righe.push(e.message));
      const detto = righe.join('\n');
      expect(detto).toContain('Environment secrets');
      expect(detto).toMatch(/actions\/workflows\/android\.yml|Run workflow/);
    } finally { rmSync(dove, { recursive: true, force: true }); }
  });
}
