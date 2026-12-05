// Verifica #1829 giro 1: dei video Filo manda un fotogramma al modello dei nomi; la pagina Trasparenza lo deve dire.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

test('r4 la Trasparenza, alla voce «Il nome dei file», dice che di un video parte un fotogramma', () => {
  for (const f of ['src/shared/transparency.js', 'transparency/privacy-completa.md']) {
    const testo = readFileSync(join(process.cwd(), f), 'utf8');
    const voce = (testo.match(/Il nome dei file\.[^\n]*/) || [''])[0];
    expect(voce, `${f}: voce non trovata`).not.toBe('');
    expect(voce, `${f}: la voce non nomina i video`).toMatch(/video|fotogramm/i);
  }
});
