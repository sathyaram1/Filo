// Verifica #2542.1, giro 2: la proposta è un testo che la revisione può riscrivere mentre la pagina è aperta.
import { test, expect } from '../../fixtures/electron.mjs';
import { MANAGE, PRATICHE, RIFERIMENTI, mainFinto, aspettaAvvio, domanda } from '../../helpers/gestioneMainFinto.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const OPZIONI = [
  { testo: 'Scalda il bordo dei menu', pro: 'I menu vanno d’accordo col resto.', contro: 'Un giro in più.', azione: { tipo: 'riprendi', feedbackId: 'fb-813' } },
  { testo: 'Lascialo', pro: 'Niente lavoro.', contro: 'Resta freddo.', azione: { tipo: 'nessuna' } },
];
const PRIMA = 'Un bordo caldo per menu, schede e riquadri: un colore solo, deciso una volta.';
const DOPO = 'Si tolgono tutti i bordi da Filo, notifiche comprese.';
const DENTRO = domanda(40, { titolo: 'Il bordo dei menu', assorbite: ['D-41', 'D-42'], proposta: PRIMA, opzioni: OPZIONI, consiglio: { opzione: 0, perche: 'è più caldo' } });
const B = domanda(41, { titolo: 'Il bordo delle schede', stato: 'superata', esito: { ok: true, superataDa: 'D-40', assorbita: true } });
const C = domanda(42, { titolo: 'Il bordo dei riquadri', stato: 'superata', esito: { ok: true, superataDa: 'D-40', assorbita: true } });

async function apri(app, openTab, domande) {
  await mainFinto(app, { feedbacks: PRATICHE, riferimenti: RIFERIMENTI, domande: JSON.parse(JSON.stringify(domande)) });
  await app.evaluate(({ ipcMain }) => {
    const sotto = ipcMain._invokeHandlers.get('filo:message');
    globalThis.__mandati = [];
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', async (event, msg) => {
      if (msg && msg.type === 'domanda_rispondi') globalThis.__mandati.push(msg);
      return sotto(event, msg);
    });
  });
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-40"]').click();
  return page;
}

test('r2 la proposta cambia mentre la pagina è aperta: accettarla dice quale testo l’owner aveva letto, o non parte', async ({ app, openTab }) => {
  const page = await apri(app, openTab, [DENTRO, B, C]);
  const k = page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-40"]');
  await expect(k.locator('.mg-dq-proposta')).toContainText('Un bordo caldo');
  await app.evaluate((_, dopo) => {
    Object.assign(globalThis.__mgFinto.domande.find((x) => x.id === 'D-40'), { proposta: dopo, modificataIl: Date.now() });
  }, DOPO);
  await k.locator('.mg-dq-proposta button').click();
  await expect.poll(async () => (await app.evaluate(() => globalThis.__mandati.length)) || (await k.locator('.mg-dq-msg').textContent())).toBeTruthy();
  const mandati = await app.evaluate(() => globalThis.__mandati);
  // Una qualunque cosa che leghi il sì al testo letto: il testo, o un campo in più che lo identifica.
  const legata = mandati.every((m) => Object.keys(m).some((c) => !['type', 'id', 'testo'].includes(c)) || String(m.testo).includes('Un bordo caldo'));
  expect(legata, JSON.stringify(mandati)).toBe(true);
});

test('esplora: aspetto, doppio clic, tasto destro, finestra stretta, da fare', async ({ app, openTab }) => {
  const fare = domanda(45, { tipo: 'da_fare', titolo: 'Crea la chiave', proposta: 'Una chiave sola per tutti.', assorbite: ['D-42'], consiglio: null, opzioni: [{ testo: 'Fatto', azione: { tipo: 'nessuna' } }] });
  const page = await apri(app, openTab, [DENTRO, B, C, fare]);
  const k = page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-40"]');
  await page.screenshot({ path: 'tests/.shots/v2542-chiaro.png' });
  await page.evaluate(() => document.documentElement.setAttribute('data-sn-theme', 'dark'));
  await page.screenshot({ path: 'tests/.shots/v2542-scuro.png' });
  await page.evaluate(() => document.documentElement.removeAttribute('data-sn-theme'));
  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-45"]').click();
  await page.screenshot({ path: 'tests/.shots/v2542-fare.png' });
  const menu = menuDi(page);
  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-40"]').click({ button: 'right' });
  await expect(menu.principale).toBeVisible();
  await page.screenshot({ path: 'tests/.shots/v2542-menu.png' });
  await menu.scegli('Accetta la proposta');
  await expect.poll(() => app.evaluate(() => globalThis.__mandati.length)).toBe(1);
  await expect(k.locator('.mg-dq-msg')).toHaveText('Mandata: la prende un agente.');
  await page.screenshot({ path: 'tests/.shots/v2542-dopo.png' });
  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-40"]').click({ button: 'right' }).catch(() => {});
  console.log(JSON.stringify(await app.evaluate(() => globalThis.__mandati)));
});

test('esplora: doppio clic manda una volta', async ({ app, openTab }) => {
  const page = await apri(app, openTab, [DENTRO, B, C]);
  await page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-40"] .mg-dq-proposta button').dblclick();
  await expect(page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-40"] .mg-dq-msg')).toHaveText('Mandata: la prende un agente.');
  expect(await app.evaluate(() => globalThis.__mandati.length)).toBe(1);
});
