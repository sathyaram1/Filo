// Verifica #3182 giro 1, rilievo 2: due passate dello stesso commit devono dare conteggi identici. Il banco stesso
// segna «non deterministico» i messaggi pagina→main di scheda nuova e chat, e il numero dei processi.
import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const RADICE = fileURLToPath(new URL('../../..', import.meta.url));

test('r2 lo stesso commit corso due volte dà conteggi identici in scheda nuova, chat e cronologia', async () => {
  test.setTimeout(40 * 60_000);
  const cartella = cartellaTemporanea('filo-verifica-3182-esito-');
  const uscita = join(cartella, 'esito.json');
  try {
    const codice = await new Promise((ok) => {
      const p = spawn(process.execPath, [join(RADICE, 'scripts', 'banco.mjs'), 'scheda-nuova', 'chat', 'cronologia',
        '--ripetizioni', '6,6', '--uscita', uscita], { cwd: RADICE, stdio: 'inherit' });
      p.on('exit', (c) => ok(c ?? 1));
    });
    expect(existsSync(uscita), `il banco non ha scritto l'esito (uscita ${codice})`).toBe(true);
    const esito = JSON.parse(readFileSync(uscita, 'utf8'));
    expect(esito.guasti || {}).toEqual({});
    const instabili = Object.fromEntries(Object.entries(esito.scenari).map(([n, s]) => [n, s.instabili || []]));
    expect(instabili).toEqual({ 'scheda-nuova': [], chat: [], cronologia: [] });
  } finally {
    try { rmSync(cartella, { recursive: true, force: true }); } catch (_) {}
  }
});
