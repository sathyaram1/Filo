// r1 — dopo il riallineamento: le novità di main (partenze cambiate per tutti, costi solo in dollari) insieme allo sfondo
// chiesto a parole. Cataloghi, modelli e listino sono finti.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test as base, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const FOTO = cartellaTemporanea('filo-foto-g3-');
const test = base.extend({ envInPiu: [{ FILO_IMMAGINI_DIR: FOTO }, { option: true }] });
test.afterAll(() => togliCartella(FOTO));
const strumento = (name, argomenti) => ({ text: '', toolCalls: [{ id: `c${Math.random().toString(36).slice(2)}`, name, arguments: JSON.stringify(argomenti) }] });
const fatto = (h, t) => expect(h.locator('.dash-bubble-filo', { hasText: t }).last()).toBeVisible({ timeout: 60_000 });
const giro = (app) => app.evaluate(async () => { const g = (await globalThis.SN_STORAGE.getSettings()).caroselloSfondo; return { quante: g.immagini.length, ogni: g.ogni }; });
const partenze = (app, p) => app.evaluate((_e, x) => { globalThis.SN_PARTENZE.fonte(() => x); }, p);

async function servizi(app, giri) {
  await modelloFinto(app, giri);
  await app.evaluate(async ({ nativeImage }) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ models: { ...T.models }, modelRegistry: T.registry });
    const quadro = (k) => {
      const b = Buffer.alloc(1600 * 1000 * 4, 255);
      for (let i = 0; i < b.length; i += 4) { b[i] = (40 * k) % 255; b[i + 1] = (i / 6400) % 255; b[i + 2] = 90; }
      return nativeImage.createFromBitmap(b, { width: 1600, height: 1000 });
    };
    globalThis.__quadro = quadro;
    const D = globalThis.__filoImmaginiDelleRisposte._dip;
    D.schermo = () => ({ larghezza: 1280, altezza: 800 });
    D.tavily = async () => [];
    D.commonsSfondi = async () => Array.from({ length: 7 }, (_, k) => ({
      immagine: `https://upload.wikimedia.org/prato-${k}.png`, titolo: `Prato ${k + 1}`, sito: 'commons.wikimedia.org', autore: 'A', licenza: 'CC BY 4.0',
      pagina: `https://commons.wikimedia.org/wiki/File:Prato_${k + 1}.png`, larghezza: 1600, altezza: 1000,
    }));
    D.scarica = async (url) => new Response(quadro(Number((/prato-(\d+)/.exec(url) || [0, 0])[1])).toPNG(), { status: 200 });
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => ({
      model: attempts[0].model, provider: attempts[0].provider, usage: {},
      text: JSON.stringify(messages).includes('Messaggio da classificare') ? '{"chiede":["file"]}' : '{"trovate":[1]}',
    });
    // Un listino caro: 300 foto passano il centesimo.
    const vero = globalThis.fetch;
    globalThis.fetch = async (u, o) => (String((u && u.url) || u).startsWith('https://openrouter.ai/api/v1/models')
      ? new Response(JSON.stringify({ data: [...new Set(Object.values(T.registry).map((r) => r.model))].map((id) => ({ id, pricing: { prompt: '0.00001', completion: '0.00002' } })) }), { status: 200, headers: { 'content-type': 'application/json' } })
      : vero(u, o));
  });
}

const CAROSELLO = strumento('web', { azione: 'immagini', query: 'landscape', sfondo: 'carosello' });

test('r1 un carosello di cui l\'utente non ha detto l\'intervallo segue la partenza cambiata per tutti', async ({ app }) => {
  test.setTimeout(90_000);
  const h = await home(app);
  await servizi(app, [CAROSELLO, { text: 'Girano.' }]);
  await chiedi(h, 'metti un carosello di paesaggi');
  await fatto(h, 'Girano.');
  expect((await giro(app)).quante).toBeGreaterThan(2);
  await partenze(app, { 'caroselloSfondo.ogni': 'settimana' });
  expect((await giro(app)).ogni).toBe('settimana');
});

test('r1 «cambialo ogni giorno» detto in chat resta, anche quando la partenza cambia per tutti', async ({ app }) => {
  test.setTimeout(90_000);
  const h = await home(app);
  await servizi(app, [CAROSELLO, { text: 'Girano.' }, strumento('impostazioni', { azione: 'carosello', ogni: 'giorno' }), { text: 'Ogni giorno.' }]);
  await chiedi(h, 'metti un carosello di paesaggi');
  await fatto(h, 'Girano.');
  await chiedi(h, 'cambialo ogni giorno');
  // Dopo una ricerca sul web Filo può chiedere conferma: si dice di sì.
  await expect.poll(async () => { if (await confirmText(h)) await clickConfirm(h, 'ok'); return h.locator('.dash-bubble-filo', { hasText: 'Ogni giorno.' }).count(); }, { timeout: 40_000 }).toBeGreaterThan(0);
  await partenze(app, { 'caroselloSfondo.ogni': '30m' });
  expect((await giro(app)).ogni, 'l\'intervallo che l\'utente ha detto a parole').toBe('giorno');
});

test('r1 l\'intervallo detto insieme alle immagini resta, anche quando la partenza cambia per tutti', async ({ app }) => {
  test.setTimeout(90_000);
  const h = await home(app);
  await servizi(app, [strumento('web', { azione: 'immagini', query: 'landscape', sfondo: 'carosello', ogni: 'giorno' }), { text: 'Girano.' }]);
  await chiedi(h, 'metti un carosello di paesaggi che cambia ogni giorno');
  await fatto(h, 'Girano.');
  await partenze(app, { 'caroselloSfondo.ogni': '30m' });
  expect((await giro(app)).ogni, 'l\'intervallo che l\'utente ha detto a parole').toBe('giorno');
});

test('r1 la domanda prima di guardare le foto porta il costo in dollari', async ({ app }) => {
  test.setTimeout(90_000);
  const h = await home(app);
  await servizi(app, [strumento('file', { azione: 'foto', cosa: 'il mio gatto', parole: ['gatto'], sfondo: 'metti' }), { text: 'Trovato.' }]);
  const dati = await app.evaluate(() => [0, 1, 2].map((k) => globalThis.__quadro(k).toJPEG(70).toString('base64')));
  dati.forEach((d, k) => writeFileSync(join(FOTO, `gatto ${k}.jpg`), Buffer.from(d, 'base64')));
  await chiedi(h, 'come sfondo la foto del mio gatto');
  await expect.poll(() => confirmText(h), { timeout: 20_000 }).toMatch(/\((?:circa|meno di) [\d,]+ \$\)/);
  console.log('DOMANDA', await confirmText(h));
  await clickConfirm(h, 'ok');
  await fatto(h, 'Trovato.');
});

test('r1 Preferenze: le stime delle immagini create sono in dollari e la pagina non ha errori', async ({ app, openTab }) => {
  await servizi(app, [{ text: 'x' }]);
  const p = await openTab('filo://preferences/preferences.html');
  const errori = [];
  p.on('pageerror', (e) => errori.push(String(e)));
  await p.reload();
  await expect(p.locator('#sfondoHomeParole')).toBeVisible();
  await expect(p.locator('#schedePagineGiudizio')).toHaveCount(1);
  await expect(p.locator('#sfondoQuattro')).toHaveCount(1);
  console.log('STIME', await p.locator('#sfondoQuattroStima').textContent(), await p.locator('#creaImmaginiStima').textContent());
  expect(await p.locator('body').textContent()).not.toMatch(/\bcrediti\b/i);
  expect(errori).toEqual([]);
});
