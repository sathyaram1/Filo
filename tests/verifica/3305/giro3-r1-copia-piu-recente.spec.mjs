// Verifica di #3305, giro 3, r1: con la rete giù, fra la copia su disco e quella dell'installer vale la più recente.
// Chi ha letto l'elenco l'ultima volta mesi fa e poi aggiorna Filo deve avere l'elenco della versione nuova, non il vecchio.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(process.cwd());

test('r1 la copia dell\'installer più recente vince su quella vecchia su disco', async () => {
  require(join(ROOT, 'src', 'main', 'services', 'loader.js'));
  const Defaults = require(join(ROOT, 'src', 'main', 'services', 'defaultsStore.js'));
  const Arrivo = require(join(ROOT, 'src', 'main', 'services', 'configModelliArrivo.js'));
  const CHAT = globalThis.SN_CONST.ACTIONS.FILO_CHAT;
  const vecchio = { models: { [CHAT]: 'ritirato' }, modelRegistry: { ritirato: { model: 'vecchio/modello-ritirato' } } };
  const nuovo = { models: { [CHAT]: 'attuale' }, modelRegistry: { attuale: { model: 'qwen/qwen3-32b' } } };
  const dir = cartellaTemporanea('filo-3305-giro3-');
  try {
    const p = { disco: join(dir, 'config-modelli.json'), installer: join(dir, 'installer.json') };
    // Letta bene a gennaio; poi la rete di quel PC smette di passare, e a marzo arriva una versione nuova di Filo.
    writeFileSync(p.disco, JSON.stringify({ v: 1, salvataIl: '2026-01-10T09:00:00.000Z', doc: vecchio }));
    writeFileSync(p.installer, JSON.stringify({ v: 1, fotografataIl: '2026-03-02T09:00:00.000Z', doc: nuovo }));
    Arrivo._setPercorsi(p);
    Defaults._azzeraCopie();
    expect(Defaults.get().models[CHAT]).toBe('attuale');
  } finally {
    Arrivo._setPercorsi(null);
    Defaults._azzeraCopie();
    togliCartella(dir);
  }
});
