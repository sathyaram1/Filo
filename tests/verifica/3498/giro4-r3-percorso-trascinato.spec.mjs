// r3 — una foto del computer mostrata in chat, trascinata fuori, non porta con sé il percorso del file.
import { test as base, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const FOTO = cartellaTemporanea('filo-foto-');
const test = base.extend({ envInPiu: [{ FILO_IMMAGINI_DIR: FOTO }, { option: true }] });
test.afterAll(() => togliCartella(FOTO));

test('r3 il testo che parte col trascinamento di una foto del computer non ha il suo percorso', async ({ app }) => {
  test.setTimeout(60_000);
  await modelloFinto(app, [{ text: '', toolCalls: [{ id: 'c1', name: 'file', arguments: JSON.stringify({ azione: 'foto', cosa: 'gatto', parole: ['gatto'] }) }] }, { text: 'Gatto.' }]);
  await app.evaluate(async ({ nativeImage }, dir) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'automatico' }, models: { ...T.models }, modelRegistry: T.registry });
    const b = Buffer.alloc(1600 * 1000 * 4, 180);
    process.getBuiltinModule('fs').writeFileSync(process.getBuiltinModule('path').join(dir, 'gatto.jpg'), nativeImage.createFromBitmap(b, { width: 1600, height: 1000 }).toJPEG(80));
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({ model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: '{"trovate":[1]}' });
  }, FOTO);
  const page = await home(app);
  await chiedi(page, 'trovami la foto del mio gatto');
  const img = page.locator('.filo-galleria-img').first();
  await expect(img).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => {
    window.addEventListener('drop', (e) => { window.__portato = [...e.dataTransfer.types].map((t) => `${t}: ${e.dataTransfer.getData(t)}`).join('\n'); }, true);
  });
  await img.dragTo(page.locator('#input'));
  await expect.poll(() => page.evaluate(() => window.__portato || '')).toContain('filo://icone/');
  expect(await page.evaluate(() => window.__portato)).not.toContain(FOTO);
});
