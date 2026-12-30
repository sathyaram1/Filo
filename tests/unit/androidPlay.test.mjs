// I testi della pagina del Play Store (android/play): uno oltre il limite Google non lo accetta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLAY = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'android', 'play');

test('ogni testo sta nei limiti di Google, in italiano e in inglese', () => {
  for (const lingua of ['it', 'en']) {
    for (const [nome, massimo] of [['nome', 30], ['breve', 80], ['lunga', 4000], ['novita', 500]]) {
      const testo = readFileSync(join(PLAY, lingua, `${nome}.txt`), 'utf8').trim();
      assert.ok(testo.length > 0 && testo.length <= massimo, `${lingua}/${nome}.txt ha ${testo.length} caratteri, e Google ne accetta ${massimo}`);
    }
  }
});
