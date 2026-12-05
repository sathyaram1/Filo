// Verifica #1829 giro 1: una foto HEIC dell'iPhone, un video .MOV dell'iPhone (HEVC) e le scansioni TIFF in bianco e
// nero (fax) o compresse JPEG prendono un nome in chat, anche dove il sistema non ha i suoi decodificatori (Linux).
import { test, expect } from '../../fixtures/electron.mjs';
import { copyFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { confirmText } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const FILE = join(process.cwd(), 'tests', 'verifica', '1829', 'file');
const HEIC = join(process.cwd(), 'tests', 'fixtures', 'provenienza', 'xmp-ai.heic');

test('r1 in chat «rinomina i file della cartella»: foto HEIC, video .MOV dell\'iPhone e TIFF fax o JPEG hanno un nome proposto', async ({ app }) => {
  test.setTimeout(150_000);
  await livelloAutonomia(app, 'conservativo');
  const dir = cartellaInCasa('filo-1829-r1-');
  copyFileSync(HEIC, join(dir, 'IMG_1234.HEIC'));
  // scan0003.tif (LZW) si legge già: fa comparire l'elenco anche quando gli altri restano fuori.
  for (const f of ['scan0001.tif', 'IMG_0002.tiff', 'IMG_4521.MOV', 'scan0003.tif']) copyFileSync(join(FILE, f), join(dir, f));
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ cartella: dir }) }] },
      { text: 'Fatto.' },
    ]);
    await app.evaluate(async () => {
      const C = globalThis.SN_CONST;
      await globalThis.SN_STORAGE.updateSettings({
        useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
        models: { [C.ACTIONS.FILE_NAME]: 'gemma', [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
        modelRegistry: globalThis.SN_TEST_MODELS.registry,
      });
      let k = 0;
      globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
        const u = messages.find((m) => m.role === 'user');
        const img = Array.isArray(u.content) && u.content.some((p) => p.type === 'image_url');
        k += 1;
        return { text: img ? `«Foto vista ${k}»` : 'NESSUN NOME', model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      };
    });
    const page = await home(app);
    await chiedi(page, 'rinomina i file in quella cartella');
    await expect.poll(() => confirmText(page), { timeout: 90_000 }).toContain('Rinominare');
    const testo = await confirmText(page);
    for (const f of ['IMG_1234.HEIC', 'scan0001.tif', 'IMG_0002.tiff', 'IMG_4521.MOV']) {
      expect(testo, `${f} senza nome proposto`).toMatch(new RegExp(`«${f.replace('.', '\\.')}» → «Foto vista`));
    }
  } finally { await ripristina(app); rmSync(dir, { recursive: true, force: true }); }
});
