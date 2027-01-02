// #4307 — i dati di ripresa si scrivono quando cambiano: una riga può aspettare per giorni, e il disco non deve lavorare.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const creaDeposito = createRequire(import.meta.url)('../../src/main/services/ripresaDeposito.js');
const fra = (ms) => new Promise((r) => setTimeout(r, ms));
async function finche(vero) { for (let i = 0; i < 100 && !vero(); i++) await fra(20); assert.ok(vero()); }

test('gli stessi dati non si riscrivono, quelli nuovi sì, e una scrittura fallita si ritenta', async () => {
  const dir = cartellaTemporanea('filo-deposito-');
  const cartella = join(dir, 'scaricamenti');
  const file = join(cartella, 'riprese.json');
  try {
    const d = creaDeposito(() => cartella);
    d.scrivi({ voci: [1] });
    await finche(() => existsSync(file));
    await fra(50);
    rmSync(file);
    d.scrivi({ voci: [1] });
    await fra(150);
    assert.equal(existsSync(file), false);
    d.scrivi({ voci: [2] });
    await finche(() => existsSync(file));
    await fra(50);
    assert.deepEqual(d.leggi().voci, [2]);
    // La cartella non c'è più e al suo posto c'è un file: non si scrive, e il giro dopo ci riprova.
    rmSync(cartella, { recursive: true });
    writeFileSync(cartella, '');
    d.scrivi({ voci: [3] });
    await fra(100);
    rmSync(cartella);
    mkdirSync(cartella);
    d.scrivi({ voci: [3] });
    await finche(() => existsSync(file));
    await fra(50);
    assert.deepEqual(d.leggi().voci, [3]);
  } finally { togliCartella(dir); }
});
