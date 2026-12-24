// Verifica #3115.3 giro 1: il vecchio grafico «Quando sono arrivati» non c'è più, e un giorno del grafico degli
// arrivi giorno per giorno apre le segnalazioni arrivate quel giorno, su finestre diverse (30 giorni, Tutto, Oggi).

import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const URL = 'filo://manage/manage.html';

async function prepara(page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo && window.__mgAndamento);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => {
    const vero = window.filo.message.bind(window.filo);
    window.filo.message = async (m) => (m && m.type === 'statistiche_giorni_get' ? { ok: true, giorni: [], letti: 0 } : vero(m));
  });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate(() => window.__mgTest.setData([]));
  await apriScheda(page, 'fbstats');
}

function feedbacks() {
  const ora = (n, h, m = 0) => { const d = new Date(Date.now() - n * 864e5); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const fb = (seq, createdAt, extra) => Object.assign({ _id: `v${seq}`, seq, subSeq: 0, createdAt, status: 'todo', name: `prova ${seq}`, text: 'x' }, extra);
  return [
    fb(101, ora(0, 0, 30), { mittenteClasse: 'utente' }),
    fb(102, ora(3, 9), { mittenteClasse: 'utente' }),
    fb(103, ora(3, 23, 50), { mittenteClasse: 'owner' }),
    fb(104, ora(3, 12), { mittenteClasse: 'routine', mittenteRuolo: 'manutentore' }),
    fb(105, ora(4, 0, 10), { mittenteClasse: 'utente' }),
    fb(106, ora(200, 12), { mittenteClasse: 'utente' }),
  ];
}

const giornoFa = (page, n) => page.evaluate((n) => window.SN_FEEDBACK_ANDAMENTO.giornoDi(Date.now() - n * 864e5), n);
const colonna = (page, g) => page.locator(`[data-and="arrivi"] .mg-and-col[data-giorno="${g}"]`);

async function numeriAperti(page) {
  await expect(page.locator('#mgFsDrill')).toBeVisible();
  const testo = await page.locator('#mgFsDrillList').innerText();
  return [...testo.matchAll(/#(\d+)/g)].map((m) => Number(m[1])).sort((a, b) => a - b);
}

test('il vecchio grafico non c\'è più e ogni giorno degli arrivi apre le sue segnalazioni', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  await page.evaluate((d) => window.__mgTest.setFsData({ feedbacks: d }), feedbacks());

  await page.locator('[data-fs-range="30g"]').click();
  await expect(page.locator('[data-and="arrivi"]')).toBeVisible();
  await expect(page.locator('#mgFsBody')).not.toContainText('Quando sono arrivati');
  await expect(page.locator('.mg-fs-trend, #mgFsTrend, #mgFsTrendAxis')).toHaveCount(0);

  // Tre giorni fa: tre segnalazioni (anche quella delle 23:50, che resta nel suo giorno locale).
  const g3 = await giornoFa(page, 3);
  await expect(colonna(page, g3)).toHaveAttribute('data-totale', '3');
  // Il pezzo degli utenti apre solo la sua origine; il giorno intero arriva da tastiera e dal tasto destro.
  await colonna(page, g3).locator('.mg-and-seg[data-voce="utenti"]').click();
  expect(await numeriAperti(page)).toEqual([102]);
  await expect(page.locator('#mgFsDrillTitle')).toContainText('Utenti');
  await page.keyboard.press('Escape');
  await expect(page.locator('#mgFsDrill')).toBeHidden();
  await colonna(page, g3).focus();
  await page.keyboard.press('Enter');
  expect(await numeriAperti(page)).toEqual([102, 103, 104]);
  await page.keyboard.press('Escape');
  await colonna(page, g3).locator('.mg-and-seg[data-voce="owner"]').click({ button: 'right' });
  await menuDi(page).scegli('Mostra tutte le arrivate quel giorno');
  expect(await numeriAperti(page)).toEqual([102, 103, 104]);
  await page.keyboard.press('Escape');
  await expect(page.locator('#mgFsDrill')).toBeHidden();

  // Il giorno dopo mezzanotte e pochi minuti: una sola, la sua.
  const g4 = await giornoFa(page, 4);
  await colonna(page, g4).locator('.mg-and-seg').first().click();
  expect(await numeriAperti(page)).toEqual([105]);
  await page.keyboard.press('Escape');

  // Con «Tutto» anche il giorno di duecento giorni fa si apre.
  await page.locator('[data-fs-range="tutto"]').click();
  const g200 = await giornoFa(page, 200);
  await expect(colonna(page, g200)).toHaveAttribute('data-totale', '1');
  await colonna(page, g200).locator('.mg-and-seg').first().click();
  expect(await numeriAperti(page)).toEqual([106]);
  await page.keyboard.press('Escape');

  // Con «Oggi» la colonna di oggi apre quella di mezzanotte e mezza.
  await page.locator('[data-fs-range="oggi"]').click();
  const g0 = await giornoFa(page, 0);
  await colonna(page, g0).locator('.mg-and-seg').first().click();
  expect(await numeriAperti(page)).toEqual([101]);
});
