// #1705.1 — Un suggerimento cliccato mentre Filo risponde e mandato con Invio aspetta come seguito, e resta testo del
// modello su ogni strada: turno in corso, turno finito, scheda chiusa o ricaricata, rimesso nel campo.
import { test, expect } from './fixtures/electron.mjs';
import { homeConSuggerimenti, conversazioneCon, ripristinaModelli } from './helpers/suggerimentiHome.mjs';
import { copione, lascia, ricercaLenta,testoDellaChiamata } from './helpers/copione.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const APPUNTI = 'Riprendi i tuoi appunti';
const RICHIESTA = 'riassumi la raccolta zebra';
const AIUTO = 'Guarda cosa sai fare';
const COMANDO = '/help';
const VOCI = [
  { text: APPUNTI, action: { type: 'CHAT', prompt: RICHIESTA } },
  { text: AIUTO, action: { type: 'CHAT', prompt: COMANDO } },
];
const DOMANDA = 'prima domanda';
const FERMO = { pensa: ['Ci penso. '], ogni: 50, trattieni: ['pensa'], testo: 'Prima risposta.' };

// Le chiamate della chat: a turno finito anche la home può chiedere al modello.
const chiamate = async (app) => (await app.evaluate(() => globalThis.__messaggi)).map(testoDellaChiamata).filter((t) => t.includes(DOMANDA));

async function seguitoDaSuggerimento(app, passi, etichetta, richiesta, opzioni) {
  const h = await homeConSuggerimenti(app, VOCI, opzioni);
  await copione(app, passi);
  await h.campo.fill(DOMANDA);
  await h.campo.press('Enter');
  await expect(h.page.locator('#stopBtn')).toBeVisible({ timeout: 5_000 });
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(1);
  await h.suggerimento(etichetta).click();
  await expect(h.campo).toHaveValue(richiesta);
  await h.campo.press('Enter');
  const attesa = h.page.locator('.dash-bubble-user.dash-bubble-attesa', { hasText: richiesta });
  await expect(attesa).toBeVisible({ timeout: 2_000 });
  await expect(h.campo).toHaveValue('');
  return { ...h, attesa };
}
const chiudiLaScheda = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
  tm.closeTab(tm.activeId);
});

test.afterEach(async ({ app }) => {
  await app.evaluate(() => { globalThis.__cancello?.('pensa').apri(); globalThis.__cancello?.('strumenti').apri(); });
  await ripristinaModelli(app);
});

test('non entra nel turno in corso come parole dell\'utente: parte dopo, come testo del modello', async ({ app }) => {
  test.setTimeout(60_000);
  const { page } = await seguitoDaSuggerimento(app, [
    { trattieni: ['strumenti'], strumenti: [{ id: 'w1', name: 'CERCA_WEB', arguments: '{"query":"orari treni"}' }] },
    { testo: 'Ho trovato gli orari.' },
    { testo: 'Ecco la raccolta.' },
  ], APPUNTI, RICHIESTA);
  await ricercaLenta(app, 10);
  await lascia(app, 'strumenti');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco la raccolta.' })).toBeVisible({ timeout: 15_000 });
  const [, secondo, terzo] = await chiamate(app);
  expect(secondo, 'il turno in corso ha letto la richiesta del modello').not.toContain(RICHIESTA);
  expect(terzo).toContain(RICHIESTA);
  const { messaggi, fonti } = await conversazioneCon(app, DOMANDA);
  expect(messaggi.find((m) => m.text === RICHIESTA)).toEqual({ role: 'user', text: RICHIESTA, daModello: true });
  expect(fonti).toContain('chat:suggerimento');
});

test('a turno finito non si esegue come comando con la barra: va al modello', async ({ app }) => {
  test.setTimeout(60_000);
  const { page } = await seguitoDaSuggerimento(app, [FERMO, { testo: 'So fare molte cose.' }], AIUTO, COMANDO);
  await lascia(app, 'pensa');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'So fare molte cose.' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('/home — torna in fondo al filo')).toHaveCount(0);
  expect((await conversazioneCon(app, DOMANDA)).messaggi.find((m) => m.text === COMANDO)).toEqual({ role: 'user', text: COMANDO, daModello: true });
});

test('a scheda chiusa resta nella conversazione come testo del modello, non dell\'utente', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  await seguitoDaSuggerimento(app, [FERMO], APPUNTI, RICHIESTA, { apri: openTab });
  await chiudiLaScheda(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await lascia(app, 'pensa');
  await expect.poll(async () => (await conversazioneCon(app, DOMANDA)).messaggi.find((m) => m.text === RICHIESTA), { timeout: 15_000 })
    .toEqual({ role: 'user', text: RICHIESTA, daModello: true });
  await expect.poll(async () => (await conversazioneCon(app, DOMANDA)).fonti, { timeout: 5_000 }).toContain('chat:suggerimento');
});

test('rimesso nel campo dal tasto destro o dalla pagina ricaricata, anche con Annulla, resta del modello', async ({ app }) => {
  test.setTimeout(90_000);
  const { page, campo, attesa } = await seguitoDaSuggerimento(app, [FERMO, { testo: 'So fare molte cose.' }], AIUTO, COMANDO);
  await attesa.click({ button: 'right' });
  await menuDi(page).locator('.sn-menu').getByText('Rimetti nella casella').click();
  await expect(campo).toHaveValue(COMANDO);
  await campo.press('ControlOrMeta+a');
  await campo.press('Backspace');
  await expect(campo).toHaveValue('');
  await campo.press('ControlOrMeta+z');
  await expect(campo).toHaveValue(COMANDO);
  await campo.press('Enter');
  await expect(attesa).toBeVisible({ timeout: 2_000 });

  await page.reload();
  await expect(campo).toHaveValue(COMANDO, { timeout: 10_000 });
  await lascia(app, 'pensa');
  await expect.poll(async () => (await conversazioneCon(app, DOMANDA)).messaggi.some((m) => m.text === 'Prima risposta.'), { timeout: 15_000 }).toBe(true);
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'So fare molte cose.' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('/home — torna in fondo al filo')).toHaveCount(0);
  const mandati = await app.evaluate(async (_e, t) => {
    const out = [];
    for (const c of await globalThis.SN_FILO_CHATS.list()) out.push(...(await globalThis.SN_FILO_CHATS.get(c.id)).messages.filter((m) => m.text === t).map((m) => !!m.daModello));
    return out;
  }, COMANDO);
  expect(mandati).toEqual([true]);
});
