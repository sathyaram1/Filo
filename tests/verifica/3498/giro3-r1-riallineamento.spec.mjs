// r1 — l'intervallo del carosello detto a parole resta dell'utente anche quando la partenza cambia per tutti (#3072).
// Catalogo e modello sono finti.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';

const strumento = (name, argomenti) => ({ text: '', toolCalls: [{ id: `c${Math.random().toString(36).slice(2)}`, name, arguments: JSON.stringify(argomenti) }] });
const giro = (app) => app.evaluate(async () => { const g = (await globalThis.SN_STORAGE.getSettings()).caroselloSfondo; return { quante: g.immagini.length, ogni: g.ogni }; });
const partenze = (app, p) => app.evaluate((_e, x) => { globalThis.SN_PARTENZE.fonte(() => x); }, p);
// Dopo una ricerca sul web Filo può chiedere conferma: si dice di sì.
const fatto = (h, app, t) => expect.poll(async () => {
  if (await confirmText(h)) await clickConfirm(h, 'ok');
  return h.locator('.dash-bubble-filo', { hasText: t }).count();
}, { timeout: 40_000 }).toBeGreaterThan(0);

async function servizi(app, giri) {
  await modelloFinto(app, giri);
  await app.evaluate(async ({ nativeImage }) => {
    const quadro = (k) => {
      const b = Buffer.alloc(1600 * 1000 * 4, 255);
      for (let i = 0; i < b.length; i += 4) { b[i] = (40 * k) % 255; b[i + 1] = (i / 6400) % 255; b[i + 2] = 90; }
      return nativeImage.createFromBitmap(b, { width: 1600, height: 1000 });
    };
    const D = globalThis.__filoImmaginiDelleRisposte._dip;
    D.schermo = () => ({ larghezza: 1280, altezza: 800 });
    D.tavily = async () => [];
    D.commonsSfondi = async () => Array.from({ length: 7 }, (_, k) => ({
      immagine: `https://upload.wikimedia.org/prato-${k}.png`, titolo: `Prato ${k + 1}`, sito: 'commons.wikimedia.org', autore: 'A', licenza: 'CC BY 4.0',
      pagina: `https://commons.wikimedia.org/wiki/File:Prato_${k + 1}.png`, larghezza: 1600, altezza: 1000,
    }));
    D.scarica = async (url) => new Response(quadro(Number((/prato-(\d+)/.exec(url) || [0, 0])[1])).toPNG(), { status: 200 });
  });
}

const cerca = (altro = {}) => strumento('web', { azione: 'immagini', query: 'landscape', sfondo: 'carosello', ...altro });

test('r1 «cambialo ogni giorno» detto in chat resta, anche quando la partenza cambia per tutti', async ({ app }) => {
  test.setTimeout(100_000);
  const h = await home(app);
  await servizi(app, [cerca(), { text: 'Girano.' }, strumento('impostazioni', { azione: 'carosello', ogni: 'giorno' }), { text: 'Ogni giorno.' }]);
  await chiedi(h, 'metti un carosello di paesaggi');
  await fatto(h, app, 'Girano.');
  await chiedi(h, 'cambialo ogni giorno');
  await fatto(h, app, 'Ogni giorno.');
  await partenze(app, { 'caroselloSfondo.ogni': '30m' });
  expect((await giro(app)).ogni, 'l\'intervallo che l\'utente ha detto a parole').toBe('giorno');
});

test('r1 l\'intervallo detto insieme alle immagini resta, anche quando la partenza cambia per tutti', async ({ app }) => {
  test.setTimeout(90_000);
  const h = await home(app);
  await servizi(app, [cerca({ ogni: 'giorno' }), { text: 'Girano.' }]);
  await chiedi(h, 'metti un carosello di paesaggi che cambia ogni giorno');
  await fatto(h, app, 'Girano.');
  expect((await giro(app)).quante).toBeGreaterThan(2);
  await partenze(app, { 'caroselloSfondo.ogni': '30m' });
  expect((await giro(app)).ogni, 'l\'intervallo che l\'utente ha detto a parole').toBe('giorno');
});
