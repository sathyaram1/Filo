// Ciò che si carica nel Play Store (android/play): un testo oltre il limite, un'immagine della misura sbagliata, un permesso
// senza ragione o una promessa che il codice non mantiene più fanno rifiutare l'app, o dicono il falso a chi la scarica.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ATTESE } from '../../scripts/lib/android-vetrina.mjs';

const RADICE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leggi = (...dove) => readFileSync(join(RADICE, ...dove), 'utf8');
const play = (...dove) => leggi('android', 'play', ...dove);

test('ogni testo sta nei limiti di Google, in italiano e in inglese', () => {
  for (const lingua of ['it', 'en']) {
    for (const [nome, massimo] of [['nome', 30], ['breve', 80], ['lunga', 4000], ['novita', 500]]) {
      const testo = play(lingua, `${nome}.txt`).trim();
      assert.ok(testo.length > 0 && testo.length <= massimo, `${lingua}/${nome}.txt ha ${testo.length} caratteri, e Google ne accetta ${massimo}`);
    }
  }
});

test('le immagini hanno le misure e il formato che Google accetta', () => {
  // Nell'intestazione di un PNG: larghezza, altezza, e il tipo di colore (2 senza trasparenza, 6 con).
  const testa = (nome) => { const b = readFileSync(join(RADICE, 'android', 'play', 'immagini', nome)); return [b.readUInt32BE(16), b.readUInt32BE(20), b[25]]; };
  for (const [nome, w, h] of Object.values(ATTESE)) assert.deepEqual(testa(nome), [w, h, 2], nome);
  assert.deepEqual(testa('icona-512.png'), [512, 512, 6]);
});

test('ogni permesso dell\'edizione play ha la sua ragione, e nessuno di quelli tolti ce l\'ha', () => {
  const prova = leggi('android', 'app', 'src', 'test', 'kotlin', 'red', 'filo', 'app', 'comune', 'ManifestoTest.kt');
  const elenco = (nome) => [...prova.split(`val ${nome} = listOf(`)[1].split('\n        )')[0].matchAll(/Manifest\.permission\.(\w+)/g)].map((m) => m[1]);
  const scritti = play('permessi.md');
  const mancano = elenco('ovunque').filter((p) => !scritti.includes(`\`${p}\``));
  assert.ok(elenco('ovunque').length > 5);
  assert.deepEqual(mancano, []);
  assert.deepEqual(elenco('soloDaFile').filter((p) => scritti.includes(`### ${p}`)), []);
});

test('ogni garanzia porta a un punto del codice che c\'è', () => {
  const righe = play('garanzie.md').split('\n').filter((r) => /^\| .*\| `[^|]+` \| `[^|]+` \|$/.test(r));
  assert.ok(righe.length > 30, `${righe.length} righe`);
  const rotte = righe.flatMap((riga) => {
    const [frase, , file, nomi] = riga.split('|').slice(1, -1).map((c) => c.trim());
    const nome = file.slice(1, -1);
    const dove = join(RADICE, /^(android|scripts)\//.test(nome) ? nome : join('android/app/src/main/kotlin/red/filo/app', nome));
    if (!existsSync(dove)) return [`${frase}: manca ${nome}`];
    const codice = readFileSync(dove, 'utf8');
    return [...nomi.matchAll(/`([^`]+)`/g)].filter(([, n]) => !codice.includes(n)).map(([, n]) => `${frase}: ${n} non è più in ${nome}`);
  });
  assert.deepEqual(rotte, []);
});
