import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const FRASE = 'Vuoi che spenga l\'installazione automatica degli aggiornamenti?';
const proposta = (id, valore = false, extra = {}) => ({ id, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'aggiornamenti_automatici', valore, ...extra }) });
const leggi = (id, cerca) => ({ id, name: 'LEGGI_IMPOSTAZIONI', arguments: JSON.stringify(cerca == null ? {} : { cerca }) });

test.afterEach(async ({ app }) => { await ripristina(app); });

async function turno(app, giri, nome) {
  const page = await home(app);
  await livelloAutonomia(app, 'conservativo');
  await modelloFinto(app, giri);
  const inizio = Date.now();
  await chiedi(page, 'non aggiornarti da solo');
  await expect(page.locator('.dash-bubble-filo').last()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 90_000 });
  const ms = Date.now() - inizio;
  const calls = await chiamateAlModello(app);
  const bottoni = await page.locator('.dash-bubble-filo .dash-action-btn-primary', { hasText: 'Filo vuole impostare' }).count();
  const fermo = await page.locator('.dash-bubble-filo', { hasText: 'Mi sono fermato' }).count();
  const ultima = await page.locator('.dash-bubble-filo').last().innerText();
  const nodi = await page.locator('.dash-activity-seg-label').allInnerTexts();
  const tool = calls.length > 1 ? calls[1].filter((m) => m.role === 'tool').map((m) => String(m.content).slice(0, 300)) : [];
  const tool2 = calls.length > 2 ? calls[2].filter((m) => m.role === 'tool').slice(-2).map((m) => String(m.content).slice(0, 300)) : [];
  console.log(`[esplora ${nome}]`, JSON.stringify({ ms, chiamate: calls.length, bottoni, fermo, ultima: ultima.slice(0, 300), nodi, tool, tool2 }, null, 1));
  await page.screenshot({ path: `tests/.shots/esplora-${nome}.png` });
}

test('letture con parole diverse', async ({ app }) => {
  test.setTimeout(150_000);
  const parole = ['aggiornamenti', 'aggiornamento', 'aggiornamenti automatici', 'installa', 'update', 'versioni'];
  await turno(app, Array.from({ length: 60 }, (_, i) => ({ text: FRASE, toolCalls: [leggi(`l${i}`, parole[i % parole.length]), proposta(`c${i}`)] })), 'parole');
});

test('proposta senza testo', async ({ app }) => {
  test.setTimeout(150_000);
  await turno(app, Array.from({ length: 60 }, (_, i) => ({ toolCalls: [proposta(`c${i}`)] })), 'senzatesto');
});

test('lettura intera', async ({ app }) => {
  test.setTimeout(150_000);
  await turno(app, [{ text: FRASE, toolCalls: [leggi('l1'), proposta('c1')] }], 'intera');
});

test('stessa risposta con lettura e alias', async ({ app }) => {
  test.setTimeout(150_000);
  await turno(app, [
    { text: FRASE, toolCalls: [leggi('l1', 'aggiornamenti'), proposta('c1', 'spento'), { id: 'c2', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ key: 'aggiornamenti', value: 'off' }) }] },
    { text: 'Ti ho chiesto conferma: il pulsante è qui sopra.' },
  ], 'alias');
});

test('proposta con motivo diverso', async ({ app }) => {
  test.setTimeout(150_000);
  await turno(app, Array.from({ length: 60 }, (_, i) => ({ text: FRASE, toolCalls: [proposta(`c${i}`, false, { motivo: `giro ${i}` })] })), 'motivo');
});
