// Verifica #892.3, giro 2, rilievo 1: con la shell di serie di Linux (dash, che legge lo stdin a blocchi) un testo che
// arriva mentre la shell non ha ancora letto la riga del comando finisce nel suo buffer e parte come comando suo.
// Un comando in coda dietro a un altro parte proprio così: la riga del comando e il testo dalla casella quasi insieme.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..', '..');

test.skip(process.platform === 'win32', 'su Windows la casella non manda niente alla shell');

test('r1 un testo mandato nell\'istante in cui il comando parte non lo esegue la shell', async () => {
  const S = require(path.join(ROOT, 'src', 'main', 'services', 'shell.js'));
  const dir = cartellaTemporanea('filo-892-3-g2-');
  const sessione = S.createSession({ shell: 'sh', cwd: dir });
  try {
    expect(sessione.testoAlComando).toBe(true);
    const creati = [];
    for (let i = 0; i < 4; i++) {
      const segno = path.join(dir, `creato-dalla-shell-${i}`);
      const uscita = new Promise((ok) => sessione.exec('sleep 0.3', { onExit: ok, onError: (e) => ok({ errore: e }) }));
      // Il comando è partito per la sessione: la casella accetta il testo.
      sessione.write(`touch "${segno}"\n`);
      const esito = await uscita;
      expect(esito.errore, JSON.stringify(esito)).toBeUndefined();
      await new Promise((r) => setTimeout(r, 300));
      if (existsSync(segno)) creati.push(segno);
    }
    expect(creati, 'la riga mandata al comando è partita come comando della shell').toEqual([]);
  } finally {
    try { sessione.kill(); } catch (_) {}
  }
});
