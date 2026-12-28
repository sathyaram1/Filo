// r1 — dopo uno sfondo cercato, il messaggio dopo («no, creala», «un'altra») cambia lo sfondo senza un riquadro. Le famiglie
// che il classificatore dà a queste frasi da sole sono quelle misurate con cinque modelli veri. Il resto è finto.
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmText } from '../../helpers/confirm.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });
const strumento = (name, argomenti) => ({ text: '', toolCalls: [{ id: `c${Math.random().toString(36).slice(2)}`, name, arguments: JSON.stringify(argomenti) }] });
const sfondo = (page) => page.evaluate(() => (/filo:\/\/icone\/[^")]+/.exec(getComputedStyle(document.documentElement, '::before').backgroundImage) || [''])[0]);

async function servizi(app, giri, famiglie) {
  await modelloFinto(app, giri);
  await app.evaluate(async ({ nativeImage }, dette) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ models: { ...T.models }, modelRegistry: T.registry });
    const quadro = (k) => {
      const b = Buffer.alloc(1600 * 1000 * 4, 255);
      for (let i = 0; i < b.length; i += 4) { b[i] = (40 * k) % 255; b[i + 1] = (i / 6400) % 255; b[i + 2] = 90; }
      return nativeImage.createFromBitmap(b, { width: 1600, height: 1000 });
    };
    const D = globalThis.__filoImmaginiDelleRisposte._dip;
    D.schermo = () => ({ larghezza: 1280, altezza: 800 });
    D.tavily = async () => [];
    let giro = 0;
    D.commonsSfondi = async () => { giro++; return Array.from({ length: 7 }, (_, k) => ({
      immagine: `https://upload.wikimedia.org/prato-${giro}-${k}.png`, titolo: `Prato ${k + 1}`, sito: 'commons.wikimedia.org', autore: 'A', licenza: 'CC BY 4.0',
      pagina: `https://commons.wikimedia.org/wiki/File:Prato_${k + 1}.png`, larghezza: 1600, altezza: 1000,
    })); };
    D.scarica = async (url) => { const m = /prato-(\d+)-(\d+)/.exec(url); return new Response(quadro(Number(m[1]) * 10 + Number(m[2])).toPNG(), { status: 200 }); };
    globalThis.__chieste = [];
    let disegni = 0;
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, modalities, messages }) => {
      const esito = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      if (Array.isArray(modalities) && modalities.includes('image')) return { ...esito, text: '', images: [quadro(100 + ++disegni).toDataURL()] };
      const m = /Messaggio da classificare:\\n(.+?)"/.exec(JSON.stringify(messages));
      if (!m) return { ...esito, text: '{}' };
      globalThis.__chieste.push(m[1]);
      return { ...esito, text: JSON.stringify({ chiede: dette[m[1]] || [] }) };
    };
  }, famiglie);
}

const cercata = strumento('web', { azione: 'immagini', query: 'nature landscape', sfondo: 'metti' });
const altra = strumento('web', { azione: 'immagini', query: 'sea', sfondo: 'metti' });
const creata = strumento('web', { azione: 'disegna', descrizione: 'Un bosco di fantasia', sfondo: 'metti' });

for (const livello of ['default', 'automatico']) {
  for (const [frase, azione] of [['no, creala', creata], ['un\'altra', altra], ['anzi, il mare', altra]]) {
    test(`r1 (${livello}) dopo uno sfondo cercato «${frase}» lo cambia senza chiedere`, async ({ app }) => {
      test.setTimeout(90_000);
      await servizi(app, [cercata, { text: 'Ho messo un prato.' }, azione, { text: 'Cambiato.' }], {});
      await app.evaluate((_e, l) => globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: l } }), livello);
      const page = await home(app);
      await chiedi(page, 'metti uno sfondo naturalistico');
      await expect(page.locator('.dash-bubble-filo', { hasText: 'Ho messo un prato.' })).toBeVisible({ timeout: 30_000 });
      const prima = await sfondo(page);
      expect(prima).not.toBe('');
      await chiedi(page, frase);
      await page.waitForTimeout(6000);
      const riquadro = await confirmText(page);
      await page.screenshot({ path: join(SHOTS, `3498-r1-${livello}-${frase.replace(/\W+/g, '-')}.png`) });
      console.log(`[r1] ${livello} «${frase}» riquadro: ${JSON.stringify(riquadro)} classificate: ${JSON.stringify(await app.evaluate(() => globalThis.__chieste))}`);
      expect.soft(riquadro, 'la domanda che non doveva esserci').toBe('');
      expect(await sfondo(page), 'lo sfondo cambia').not.toBe(prima);
    });
  }
}

test('r1 dopo una ricerca sul web, «come sfondo un elefante rosa…» lo disegna senza chiedere', async ({ app }) => {
  test.setTimeout(90_000);
  const frase = 'come sfondo un elefante rosa che palleggia con delle uova';
  await servizi(app, [strumento('web', { azione: 'immagini', query: 'elephants' }), { text: 'Ecco gli elefanti.' }, creata, { text: 'Cambiato.' }], { [frase]: ['impostazioni'] });
  const page = await home(app);
  await chiedi(page, 'fammi vedere un elefante');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco gli elefanti.' })).toBeVisible({ timeout: 30_000 });
  await chiedi(page, frase);
  await page.waitForTimeout(6000);
  const riquadro = await confirmText(page);
  console.log(`[r1] riquadro: ${JSON.stringify(riquadro)}`);
  expect.soft(riquadro).toBe('');
  expect(await sfondo(page)).not.toBe('');
});
