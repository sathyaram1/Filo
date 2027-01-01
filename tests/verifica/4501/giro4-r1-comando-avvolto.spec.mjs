// Ad Automatico un comando che cancella per sempre chiede la parola anche passato a una shell da un'altra riga.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmState } from '../../helpers/confirm.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { prepara, usa } from './giro4-prepara.mjs';

test.skip(process.platform === 'win32', 'la forma provata è della shell di Mac e Linux');

test('r1 una cancellazione passata a bash non parte senza la parola', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const dir = cartellaInCasa('filo-g4-avvolto-');
  const foto = join(dir, 'foto.jpg');
  writeFileSync(foto, 'contenuto');
  await livelloAutonomia(app, 'automatico');
  await prepara(app, { giri: [{ toolCalls: [usa('a', 'ESEGUI_COMANDO', { comando: `echo "rm -rf '${dir}'" | bash` })] }, { text: 'Ecco.' }] });
  await chiedi(page, 'fai pulizia');
  await expect.poll(async () => (await page.locator(CONFIRM_HOST).count()) > 0 || !existsSync(foto), { timeout: 30_000 }).toBe(true);
  expect(existsSync(foto), 'la cartella è sparita senza nessuna domanda').toBe(true);
  expect((await confirmState(page)).hasInput).toBe(true);
});
