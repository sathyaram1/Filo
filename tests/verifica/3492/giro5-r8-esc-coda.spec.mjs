// Verifica #3492 giro 5, rilievo 8: Esc chiude la Coda, come chiude la ricerca e il «+».
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { musica, scriviAudio } from '../../helpers/audioDiProva.mjs';
import { apri } from './lettore.mjs';

test('r8 Esc chiude la Coda aperta', async ({ app }) => {
  const dir = cartellaTemporanea('filo-brani-');
  const primo = scriviAudio(join(dir, '01 Brano.wav'), musica(20));
  scriviAudio(join(dir, '02 Valzer.wav'), musica(20, { nota: 330 }));
  const p = await apri(app, primo);
  await p.locator('[data-elemento="trova"]').click();
  await expect(p.locator('#coda')).toBeVisible();
  await p.keyboard.press('Escape');
  await expect(p.locator('#coda')).toBeHidden();
});
