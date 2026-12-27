// Un documento che Filo apre in una scheda, la chat lo sa anche leggere.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { test, expect, docx, odt } from './comune.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const richiedi = createRequire(import.meta.url);

for (const est of ['docx', 'dotx', 'docm', 'odt', 'ott']) {
  test(`r7 la chat legge un .${est}`, async () => {
    richiedi('../../../src/main/services/loader.js');
    const percorso = join(cartellaTemporanea('filo-documento-'), `lettera.${est}`);
    writeFileSync(percorso, /^od|^ot/.test(est) ? odt(['Lettera di prova']) : docx(['Lettera di prova']));
    const r = await richiedi('../../../src/main/services/documentRead.js').readDocument(percorso);
    expect(r.ok, r.detail || r.error).toBe(true);
    expect(r.text).toContain('Lettera di prova');
  });
}
