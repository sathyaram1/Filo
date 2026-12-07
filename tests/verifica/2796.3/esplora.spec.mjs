// Verifica #2796.3, esplorazione: id ripetuti fra giri in altre forme. Stampa il diario, non asserisce.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const FRASE = 'Vuoi che spenga l\'installazione automatica degli aggiornamenti?';
const proposta = (id) => ({ id, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'aggiornamenti_automatici', valore: false }) });
const leggi = (id, cerca) => ({ id, name: 'LEGGI_IMPOSTAZIONI', arguments: JSON.stringify(cerca == null ? {} : { cerca }) });
const timer = (id, etichetta) => ({ id, name: 'TIMER', arguments: JSON.stringify({ secondi: 600, etichetta }) });

test.afterEach(async ({ app }) => { await ripristina(app); });

async function diario(page) {
  return page.evaluate(() => {
    const w = [...document.querySelectorAll('.dash-activity')].pop();
    if (!w) return null;
    return {
      testa: w.querySelector('.dash-activity-head')?.textContent?.trim(),
      nodi: [...w.querySelectorAll('.dash-activity-seg-label')].map((n) => n.textContent.trim()),
      testo: w.textContent.replace(/\s+/g, ' ').trim().slice(0, 600),
    };
  });
}

async function giro(app, nome, giri, domanda = 'non aggiornarti da solo') {
  const page = await home(app);
  await livelloAutonomia(app, 'conservativo');
  await modelloFinto(app, giri);
  await chiedi(page, domanda);
  await expect(page.locator('.dash-activity').last()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  const ch = await chiamateAlModello(app);
  console.log(`[${nome}] chiamate=${ch.length}`, JSON.stringify(await diario(page)));
  const ultima = ch[ch.length - 1];
  console.log(`[${nome}] ultima chiamata:`, JSON.stringify(ultima.filter((m) => m.role !== 'system' && m.role !== 'user').map((m) => ({ r: m.role, ids: (m.tool_calls || []).map((c) => c.id), tid: m.tool_call_id }))));
  return page;
}

test('A ricarica dopo lettura e proposta con gli stessi id', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await giro(app, 'A', [{ text: FRASE, toolCalls: [leggi('l1', 'aggiornamenti'), proposta('c1')] }]);
  await page.screenshot({ path: 'tests/.shots/v2796-3-A.png' });
  const esiti = await app.evaluate(async () => (await globalThis.SN_IL_FILO.chats()).flatMap((c) => c.messages).filter((m) => m.role === 'filo').map((m) => m.esiti));
  console.log('[A] esiti archiviati', JSON.stringify(esiti));
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  await expect(page.locator('#bubbles .dash-bubble-filo').last()).toBeVisible({ timeout: 10_000 });
  console.log('[A] riletta', (await page.locator('#bubbles').textContent()).replace(/\s+/g, ' ').slice(0, 800));
});

test('B timer con lo stesso id in due giri', async ({ app }) => {
  test.setTimeout(120_000);
  await giro(app, 'B', [{ toolCalls: [leggi('t1', 'tema')] }, { toolCalls: [timer('t1', 'uova')] }, { text: 'Avviato.' }], 'mi ricordi la cottura delle uova?');
});

test('B2 cerca chat poi lettura con lo stesso id', async ({ app }) => {
  test.setTimeout(120_000);
  await giro(app, 'B2', [
    { toolCalls: [{ id: 'k', name: 'CERCA_CHAT', arguments: JSON.stringify({ query: 'licheni' }) }] },
    { toolCalls: [leggi('k', 'tema')] },
    { text: 'Ecco.' },
  ], 'cosa dicevamo dei licheni e come è il tema?');
});

test('C2 due letture con lo stesso id nella stessa risposta, solo C2', async ({ app }) => {
  test.setTimeout(120_000);
  await giro(app, 'C2', [{ text: FRASE, toolCalls: [leggi('l1', 'aggiornamenti'), proposta('l1')] }]);
});

test('C due letture con lo stesso id nella stessa risposta', async ({ app }) => {
  test.setTimeout(120_000);
  await giro(app, 'C', [{ toolCalls: [leggi('l1', 'aggiornamenti'), leggi('l1', 'tema')] }, { text: 'Ecco.' }], 'aggiornamenti e tema?');
});

test('D lettura e proposta senza id a ogni giro', async ({ app }) => {
  test.setTimeout(120_000);
  await giro(app, 'D', [{ text: FRASE, toolCalls: [leggi(undefined, 'aggiornamenti'), proposta(undefined)] }]);
});

test('E lettura e proposta con id vuoto a ogni giro', async ({ app }) => {
  test.setTimeout(120_000);
  await giro(app, 'E', [{ text: FRASE, toolCalls: [leggi('', 'aggiornamenti'), proposta('')] }]);
});

test('F lettura x poi proposta x ripetuta', async ({ app }) => {
  test.setTimeout(120_000);
  await giro(app, 'F', [{ toolCalls: [leggi('x', 'aggiornamenti')] }, { text: FRASE, toolCalls: [proposta('x')] }]);
});

test('G tre giri con lettura e proposta stessi id', async ({ app }) => {
  test.setTimeout(120_000);
  await giro(app, 'G', [
    { text: FRASE, toolCalls: [leggi('l1', 'aggiornamenti'), proposta('c1')] },
    { text: FRASE, toolCalls: [leggi('l1', 'tema'), proposta('c1')] },
    { text: FRASE, toolCalls: [leggi('l1', 'lingua'), proposta('c1')] },
  ]);
});

test('H lettura id diversi e proposta ripetuta', async ({ app }) => {
  test.setTimeout(120_000);
  await giro(app, 'H', [
    { text: FRASE, toolCalls: [leggi('l1', 'aggiornamenti'), proposta('c1')] },
    { text: FRASE, toolCalls: [leggi('l2', 'aggiornamenti'), proposta('c2')] },
  ]);
});
