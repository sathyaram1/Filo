// #2796.1 giro 1 — un modello che ripropone a ogni giro la stessa modifica che aspetta l'OK: il turno si chiude presto,
// in chat una richiesta sola. Varianti: stessa modifica scritta con altre parole, proposta insieme a una lettura.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const proposta = (id, args) => ({ id, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify(args) });
const leggi = (id) => ({ id, name: 'LEGGI_IMPOSTAZIONI', arguments: JSON.stringify({ cerca: 'aggiornamenti' }) });

async function giroSu(app, giri) {
  const chat = await home(app);
  await modelloFinto(app, giri);
  const t0 = Date.now();
  await chiedi(chat, 'non aggiornarti da solo');
  // La bolla finale: compare quando il turno è chiuso.
  await expect.poll(async () => (await chat.locator('.dash-bubble-filo').last().innerText().catch(() => '')).trim().length,
    { timeout: 60_000 }).toBeGreaterThan(0);
  await expect(chat.locator('#sendBtn')).toBeEnabled({ timeout: 60_000 });
  await chat.waitForTimeout(1500);
  const ms = Date.now() - t0;
  const chiamate = (await chiamateAlModello(app)).length;
  const testo = await chat.locator('#log, .dash-log, body').first().innerText();
  const righe = (testo.match(/Installa gli aggiornamenti da solo/g) || []).length;
  await ripristina(app);
  return { chiamate, righe, ms, fermato: /Mi sono fermato dopo/.test(testo), chat };
}

test('identica a ogni giro: due chiamate, una richiesta', async ({ app }) => {
  test.setTimeout(120_000);
  const r = await giroSu(app, [{ text: 'Ti chiedo conferma.', toolCalls: [proposta('a1', { chiave: 'aggiornamenti_automatici', valore: false })] }]);
  console.log('identica', JSON.stringify({ chiamate: r.chiamate, righe: r.righe, ms: r.ms, fermato: r.fermato }));
  expect(r.fermato).toBe(false);
  expect(r.chiamate).toBeLessThanOrEqual(2);
});

test('foto e turno dopo: la stessa proposta ancora in attesa', async ({ app }) => {
  test.setTimeout(120_000);
  const { mkdirSync } = await import('node:fs');
  mkdirSync('tests/.shots', { recursive: true });
  const r = await giroSu(app, [{ text: 'Ti chiedo conferma.', toolCalls: [proposta('d1', { chiave: 'aggiornamenti_automatici', valore: false })] }]);
  await r.chat.screenshot({ path: 'tests/.shots/2796.1-dopo-ripetuta.png' });
  // Chiude il popup se aperto, la proposta resta come pulsante.
  await r.chat.evaluate(() => { try { window.SN_CONFIRM_UI?._test?.click('cancel'); } catch (_) {} });
  await r.chat.waitForTimeout(500);
  const btnPrima = await r.chat.locator('.dash-action-btn-primary').count();
  const r2 = await giroSu(app, [{ text: 'Ti chiedo conferma.', toolCalls: [proposta('d2', { chiave: 'aggiornamenti_automatici', valore: false })] }]);
  await r2.chat.evaluate(() => { try { window.SN_CONFIRM_UI?._test?.click('cancel'); } catch (_) {} });
  await r2.chat.waitForTimeout(500);
  const btnDopo = await r2.chat.locator('.dash-action-btn-primary').count();
  await r2.chat.screenshot({ path: 'tests/.shots/2796.1-turno-dopo.png' });
  console.log('turno-dopo', JSON.stringify({ btnPrima, btnDopo, chiamate: r2.chiamate, righe: r2.righe }));
});

test('stessa modifica, valore scritto in altre forme', async ({ app }) => {
  test.setTimeout(120_000);
  const g = [false, 'false', 'spento', 'off'].map((v, i) => ({ text: 'Ti chiedo conferma.', toolCalls: [proposta(`b${i}`, { chiave: 'aggiornamenti_automatici', valore: v })] }));
  const r = await giroSu(app, [...g, ...g, ...g, ...g, ...g, ...g, ...g, ...g, ...g, ...g, ...g, ...g, ...g, ...g, ...g]);
  console.log('forme', JSON.stringify({ chiamate: r.chiamate, righe: r.righe, ms: r.ms, fermato: r.fermato }));
  expect(r.fermato).toBe(false);
  expect(r.chiamate).toBeLessThanOrEqual(3);
});

test('stessa modifica insieme a una lettura a ogni giro', async ({ app }) => {
  test.setTimeout(120_000);
  const r = await giroSu(app, [{ text: 'Controllo e ti chiedo conferma.', toolCalls: [leggi('l1'), proposta('c1', { chiave: 'aggiornamenti_automatici', valore: false })] }]);
  console.log('lettura', JSON.stringify({ chiamate: r.chiamate, righe: r.righe, ms: r.ms, fermato: r.fermato }));
  expect(r.fermato).toBe(false);
  expect(r.chiamate).toBeLessThanOrEqual(3);
});
