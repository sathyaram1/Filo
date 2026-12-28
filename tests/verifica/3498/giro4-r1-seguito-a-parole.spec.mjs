// r1 — dopo una ricerca di immagini, uno sfondo chiesto a parole cambia senza un riquadro. Il classificatore finto risponde
// come cinque modelli veri: niente alla frase breve letta da sola, le famiglie giuste se nel testo c'è lo sfondo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmText } from '../../helpers/confirm.mjs';

const strumento = (name, argomenti) => ({ text: '', toolCalls: [{ id: `c${Math.random().toString(36).slice(2)}`, name, arguments: JSON.stringify(argomenti) }] });
const sfondo = (page) => page.evaluate(() => (/filo:\/\/icone\/[^")]+/.exec(getComputedStyle(document.documentElement, '::before').backgroundImage) || [''])[0]);

async function servizi(app, giri, sole = {}) {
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
    D.commonsSfondi = D.commons = async () => { giro++; return Array.from({ length: 7 }, (_, k) => ({
      immagine: `https://upload.wikimedia.org/prato-${giro}-${k}.png`, titolo: `Prato ${k + 1}`, sito: 'commons.wikimedia.org', autore: 'A', licenza: 'CC BY 4.0',
      pagina: `https://commons.wikimedia.org/wiki/File:Prato_${k + 1}.png`, larghezza: 1600, altezza: 1000,
    })); };
    D.scarica = async (url) => { const m = /prato-(\d+)-(\d+)/.exec(url); return new Response(quadro(Number(m[1]) * 10 + Number(m[2])).toPNG(), { status: 200 }); };
    let disegni = 0;
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, modalities, messages }) => {
      const esito = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      if (Array.isArray(modalities) && modalities.includes('image')) return { ...esito, text: '', images: [quadro(100 + ++disegni).toDataURL()] };
      const testo = String(messages[messages.length - 1].content || '');
      if (!testo.includes('Messaggio da classificare')) return { ...esito, text: '{}' };
      const frase = testo.split('\n').slice(1).join('\n').trim();
      return { ...esito, text: JSON.stringify({ chiede: dette[frase] || (frase.includes('sfondo') ? ['impostazioni', 'web', 'file'] : []) }) };
    };
  }, sole);
}

const cercata = strumento('web', { azione: 'immagini', query: 'nature landscape', sfondo: 'metti' });
const altra = strumento('web', { azione: 'immagini', query: 'sea', sfondo: 'metti' });
const creata = strumento('web', { azione: 'disegna', descrizione: 'Un bosco di fantasia', sfondo: 'metti' });
const terza = strumento('impostazioni', { azione: 'aspetto', token: 'home.sfondo', valore: 'i3' });

async function cambiaDaSolo(page, frase) {
  const prima = await sfondo(page);
  await chiedi(page, frase);
  await expect.poll(async () => {
    if ((await confirmText(page)) || await page.locator('.dash-action-btn-primary').count()) return 'chiede conferma';
    return (await sfondo(page)) === prima ? 'uguale a prima' : 'cambiato';
  }, { timeout: 20_000, intervals: [500] }).toBe('cambiato');
}

for (const [frase, azione, livello] of [
  ['no, creala', creata, 'default'], ['un\'altra', altra, 'default'], ['metti la terza', terza, 'default'], ['anzi, il mare', altra, 'automatico'],
]) {
  test(`r1 dopo uno sfondo cercato «${frase}» lo cambia senza chiedere (${livello})`, async ({ app }) => {
    test.setTimeout(90_000);
    await servizi(app, [cercata, { text: 'Ho messo un prato.' }, azione, { text: 'Cambiato.' }]);
    await app.evaluate((_e, l) => globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: l } }), livello);
    const page = await home(app);
    await chiedi(page, 'metti uno sfondo naturalistico');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Ho messo un prato.' })).toBeVisible({ timeout: 30_000 });
    expect(await sfondo(page)).not.toBe('');
    await cambiaDaSolo(page, frase);
  });
}

test('r1 in una chat che ha già cercato immagini, uno sfondo da disegnare parte senza chiedere: è uno sfondo che l\'utente ha chiesto', async ({ app }) => {
  test.setTimeout(90_000);
  const frase = 'come sfondo un elefante rosa che palleggia con delle uova';
  await servizi(app, [strumento('web', { azione: 'immagini', query: 'elephants' }), { text: 'Ecco gli elefanti.' }, creata, { text: 'Cambiato.' }], { [frase]: ['impostazioni'] });
  const page = await home(app);
  await chiedi(page, 'fammi vedere un elefante');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco gli elefanti.' })).toBeVisible({ timeout: 30_000 });
  await cambiaDaSolo(page, frase);
});
