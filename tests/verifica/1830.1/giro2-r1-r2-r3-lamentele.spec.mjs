// #1830.1, giro 2 — quando la proposta di segnalazione si apre da sola dopo che l'utente dice che qualcosa non va.
// Modello finto: si guarda se il riquadro compare e con quale titolo.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, aspettaConfermaPronta } from '../../helpers/confirm.mjs';

const RIMEDI = 'Prova a ricaricare la pagina e controlla la connessione. Se non basta vai in Impostazioni di Windows, premi '
  + 'Risoluzione dei problemi e poi riprova.';
const ZOOM = 'Per ingrandire la pagina premi Ctrl e + sulla tastiera, oppure tieni premuto Ctrl e usa la rotella del mouse: '
  + 'la pagina si ingrandisce di un passo alla volta.';
const FUNZIONA = 'No, funziona anche lì: per ingrandire premi Ctrl e +, oppure tieni premuto Ctrl e usa la rotella del mouse.';

// Il titolo della proposta che si apre da sola, o null se la chat risponde e basta.
async function proposta(app, domanda, risposta) {
  const page = await home(app);
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  // Una funzione per nome si propone una volta per versione: qui ogni frase riparte da zero.
  await app.evaluate(() => globalThis.SN_STORAGE.setRaw('filo_auto_feedback_inviati', null));
  await modelloFinto(app, [{ text: risposta }]);
  await chiedi(page, domanda);
  await expect(page.getByText(risposta.slice(0, 30)).last()).toBeVisible({ timeout: 15_000 });
  let aperta = true;
  try { await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 4000 }); } catch (_) { aperta = false; }
  let titolo = null;
  if (aperta) {
    titolo = (await confirmState(page)).citazioni[0];
    await page.screenshot({ path: `tests/.shots/1830.1-${domanda.slice(0, 20).replace(/\W+/g, '-')}.png` });
    await aspettaConfermaPronta(page);
    await clickConfirm(page, 'cancel');
    await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  }
  await ripristina(app);
  return titolo;
}

const esiti = async (app, domande, risposta) => {
  const out = {};
  for (const d of domande) out[d] = await proposta(app, d, risposta);
  return out;
};
const tutte = (domande, v) => Object.fromEntries(domande.map((d) => [d, v]));

test('r1 una cosa che non è di Filo e non funziona non apre una segnalazione a Filo', async ({ app }) => {
  test.setTimeout(180_000);
  const domande = ['la ricerca su amazon non funziona', 'la carta di credito non funziona', 'il calendario di google non funziona',
    'la chat di whatsapp non funziona', 'lo schermo è rotto', 'la finestra è rotta', 'la memoria del telefono non funziona'];
  expect(await esiti(app, domande, RIMEDI)).toEqual(tutte(domande, null));
});

test('r2 «lo zoom non funziona sui pdf?» con Filo che risponde che funziona non è una lamentela', async ({ app }) => {
  test.setTimeout(120_000);
  const domande = ['lo zoom non funziona sui pdf?', 'è possibile che lo zoom non funzioni sui pdf?'];
  expect(await esiti(app, domande, FUNZIONA)).toEqual(tutte(domande, null));
});

test('r3 la lamentela detta in un altro ordine, o con una richiesta accanto, ha la sua proposta', async ({ app }) => {
  test.setTimeout(180_000);
  const domande = ['non va lo zoom', 'lo zoom di questa pagina non funziona', 'lo zoom ha smesso di funzionare',
    'ho provato lo zoom, non funziona', 'lo zoom non funziona, puoi sistemarlo?',
    'dopo l\'aggiornamento lo zoom non funziona'];
  // Due riprove che la prova sa vedere una proposta, e più d'una sulla stessa funzione.
  expect(await proposta(app, 'lo zoom non funziona mai', ZOOM)).toMatch(/^Non va: /);
  expect(await proposta(app, 'è possibile che lo zoom non funzioni mai?', ZOOM)).toMatch(/^Non va: /);
  const e = await esiti(app, domande, ZOOM);
  expect(domande.filter((d) => !e[d])).toEqual([]);
});
