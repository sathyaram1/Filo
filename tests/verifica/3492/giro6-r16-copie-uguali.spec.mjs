// Verifica #3492 giro 6, rilievo 16: con due copie uguali nella cartella, rinominare tocca il file che si ascolta.
import { copyFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { musica, scriviAudio } from '../../helpers/audioDiProva.mjs';
import { apri } from './lettore.mjs';

test('r16 rinominare il brano aperto non rinomina la sua copia', async ({ app }) => {
  const dir = cartellaTemporanea('filo-copie-');
  const primo = scriviAudio(join(dir, 'A brano.wav'), musica(30));
  copyFileSync(primo, join(dir, 'B copia.wav'));
  const p = await apri(app, primo);
  await expect(p.locator('#dopo')).toContainText('B copia');
  await p.waitForTimeout(2500);
  await p.locator('#titolo').click();
  await p.keyboard.press('Control+a');
  await p.keyboard.type('Nuovo');
  await p.keyboard.press('Enter');
  await expect.poll(() => readdirSync(dir).sort()).toEqual(['B copia.wav', 'Nuovo.wav']);
});
