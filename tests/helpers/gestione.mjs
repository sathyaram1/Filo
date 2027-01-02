// Aprire un'app di Gestione da spec, e leggere il suo numero. Il clic vero sulla griglia lo prova manage-griglia.spec.mjs:
// qui si va dritti, perché quasi nessuna prova parla di come ci si arriva. Un'app già aperta non si riapre: rifarebbe il suo
// caricamento pigro, e chi conta le chiamate lo vedrebbe.

export const schedaAperta = (page) => page.evaluate(() => window.__mgTest.scheda());

export async function apriScheda(page, tab) {
  await page.waitForFunction(() => window.__mgTest);
  if (await schedaAperta(page) !== tab) await page.evaluate((t) => window.__mgTest.setTab(t), tab);
}

/** Il numero di un'app com'è nella griglia: il testo, o '' se non si sa. */
export const contoScheda = (page, tab) => page.evaluate((t) => (window.__mgTest.conto(t) || {}).testo || '', tab);

// Le pagine dell'owner entrate in Gestione (#1414): Modelli predefiniti è la scheda `predefiniti`, Inviti e utenti
// `utenti`. Uno spec che finge le risposte del main mette il suo init script, ricarica e riapre la scheda.
export const GESTIONE = 'filo://manage/manage.html';

export async function ricaricaSu(page, tab) {
  await page.reload();
  await apriScheda(page, tab);
}
