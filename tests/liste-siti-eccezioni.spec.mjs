// Lista dei siti bloccati su tutte le strade ed eccezioni per sito (#1813: #1277, #1276, #576.2).
// Rete finta: tests/helpers/reteFinta.mjs.

import { test, expect, lista, apri, schede, contaAvvisi, idAttiva, schedaSu } from './helpers/reteFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { tastoDestro, aspettaMenu, scegli } from './helpers/menuLinguetta.mjs';

const impostazioni = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security);
const PAGINA_BLOCCATA = /^filo:\/\/error\/error\.html\?.*code=blocked/;

// Le finestre che il blocco dei popup ha fermato, contate dove il main le annuncia alla shell.
async function contaPopupFermati(app) {
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    globalThis.__popup1813 = 0;
    const orig = w.webContents.send.bind(w.webContents);
    w.webContents.send = (ch, ...a) => {
      if (ch === 'tabs:popup-blocked') globalThis.__popup1813 += 1;
      return orig(ch, ...a);
    };
  });
  return () => app.evaluate(() => globalThis.__popup1813);
}

async function sicurezza(openTab) {
  const p = await openTab('filo://security/');
  await p.waitForSelector('#sec-adblock', { state: 'attached' });
  return p;
}

const finestrelle = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .filter((w) => !w._filoTabs && w.isVisible() && !/^filo:/.test(w.webContents.getURL()))
  .map((w) => w.webContents.getURL()));

const paginaSu = (app, url) => app.windows().find((w) => w.url() === url);

test('#1277.2: una finestrella d\'accesso che il server rimbalza sul sito della lista si chiude da sola, anche dopo aver mostrato una pagina', async ({ app, shell, rete }) => {
  await lista(shell, ['blocked.test']);
  const bersaglio = rete.pagina('blocked.test', '/', '<h1>SITO DELLA LISTA</h1>');
  const passo = rete.rimbalzo('sito.test', '/continua', bersaglio);
  const accesso = rete.pagina('sito.test', '/oauth/authorize', `<h1>ACCEDI</h1><a id="c" href="${passo}">continua</a>`) + '?client_id=a&response_type=code';
  const pagina = rete.pagina('articolo.test', '/', `<button id="b" onclick="window.open('${accesso}', 'accesso', 'width=500,height=400')">accedi</button>`);
  await apri(app, shell, pagina);
  await paginaSu(app, pagina).click('#b');
  // La finestrella legittima si apre e carica.
  await expect.poll(() => finestrelle(app), { timeout: 6000 }).toEqual([accesso]);
  await expect(paginaSu(app, accesso).locator('h1')).toHaveText('ACCEDI');
  const avvisi = await contaAvvisi(app);
  await paginaSu(app, accesso).click('#c');
  await expect.poll(() => finestrelle(app), { timeout: 6000 }).toEqual([]);
  expect((await avvisi()).length).toBeGreaterThan(0);
});

test('#1277.3: «Apri comunque» su un contatore delle liste vale per il link: la pagina d\'arrivo, un altro sito della scheda e una finestrella figlia bloccano ancora quel dominio', async ({ app, shell, rete, avvisi }) => {
  await app.evaluate(() => { globalThis.__filoAdblock.setDomainsForTest(['tracker.test']); });
  await lista(shell, [], { useAdblockLists: true });
  const img = (n) => `<img src="http://tracker.test/p${n}.png">`;
  for (const n of [1, 2, 3]) rete.pagina('tracker.test', `/p${n}.png`, 'x');
  const accesso = rete.pagina('sito.test', '/oauth/authorize', `<h1>ACCEDI</h1>${img(3)}`) + '?client_id=a&response_type=code';
  const secondo = rete.pagina('libero.test', '/', `<h1>SECONDO</h1>${img(2)}`);
  const articolo = rete.pagina('articolo.test', '/', `<h1>ARTICOLO</h1>${img(1)}
    <a id="dopo" href="${secondo}">dopo</a>
    <button id="b" onclick="window.open('${accesso}', 'accesso', 'width=500,height=400')">accedi</button>`);
  const contatore = rete.rimbalzo('tracker.test', '/c', articolo);
  const pagina = rete.pagina('sito.test', '/', `<a id="go" href="${contatore}">leggi</a>`);
  await apri(app, shell, pagina);
  await paginaSu(app, pagina).evaluate(() => document.getElementById('go').click());
  const card = (await avvisi()).locator('.shell-notif', { hasText: 'Sito bloccato' }).first();
  await expect(card).toBeVisible({ timeout: 6000 });
  await card.locator('.shell-notif-action', { hasText: 'Apri comunque' }).click();
  await expect.poll(async () => (await schede(app)).includes(articolo), { timeout: 8000 }).toBe(true);
  // Il contatore è stato attraversato, l'immagine dello stesso dominio nella pagina d'arrivo no.
  expect(rete.colpi('tracker.test', '/c')).toBe(1);
  await expect(paginaSu(app, articolo).locator('h1')).toHaveText('ARTICOLO');
  await paginaSu(app, articolo).click('#b');
  await expect.poll(() => finestrelle(app), { timeout: 6000 }).toEqual([accesso]);
  await expect(paginaSu(app, accesso).locator('h1')).toHaveText('ACCEDI');
  await paginaSu(app, articolo).click('#dopo');
  await expect.poll(async () => (await schede(app)).includes(secondo), { timeout: 8000 }).toBe(true);
  await shell.waitForTimeout(800);
  expect([1, 2, 3].map((n) => rete.colpi('tracker.test', `/p${n}.png`))).toEqual([0, 0, 0]);
});
