import { test, expect } from '../../fixtures/electron.mjs';
import { mainFinto, rilasciaDomande, domanda, fb, MANAGE, aspettaAvvio } from '../../helpers/gestioneMainFinto.mjs';

const ora = Date.now();
const lungo = 'Un titolo molto lungo che parla di abbonamenti e di come si paga Filo quando una persona ha due computer e un telefono, '.repeat(1).trim();
const DOM = [
  domanda(90, { titolo: 'Che colore per i pulsanti?', creataIl: ora, modificataIl: ora }),
  domanda(91, { titolo: 'Serve una scelta sul login', creataIl: ora - 1e6, modificataIl: ora - 1e6, fiducia: 'non_fidato' }),
  domanda(83, { titolo: lungo, stato: 'chiusa', esito: { ok: true, scelta: 0 } }),
];
const FBS = [fb({ _id: 'fb-813', seq: 813, name: 'La pratica delle domande' })];
const righe = (page) => page.locator('#mgDomandeLista .mg-domanda').evaluateAll((l) => l.map((r) => r.innerText.replace(/\n/g, ' | ')));

test('bordi', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await mainFinto(app, { feedbacks: FBS, riferimenti: { 'fb-813': { num: '#813', priorita: 1 } }, domande: DOM, trattieni: true });
  const page = await openTab(MANAGE);
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await expect(page.locator('.gp-app[data-id="domande"]')).toBeVisible();
  const ap =(id) => page.locator(`.gp-app[data-id="${id}"]`).click({ position: { x: 20, y: 12 } });
  const inp = page.locator('#mgSearchInput');
  // Domande non ancora arrivate.
  await ap('domande');
  await ap('cerca');
  await inp.fill('D-83');
  await page.waitForTimeout(400);
  console.log('in attesa', await page.locator('#mgDomandeStato').innerText());
  await rilasciaDomande(app);
  await expect(page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-83"]')).toBeVisible();
  console.log('arrivate', await righe(page));
  await page.screenshot({ path: 'tests/.shots/v4324-b-lungo.png' });
  // Invio e frecce.
  await inp.press('Enter');
  console.log('fuoco', await page.evaluate(() => document.activeElement.dataset.id || document.activeElement.id));
  // La conferma in sospeso quando si apre la lente.
  await page.locator('#mgSearchClose').click();
  console.log('chiusa con x', await righe(page), await page.locator('#mgDomandeTitolo').innerText());
  await page.locator('#mgDomandeTutte').click().catch((e) => console.log(e.message));
  await page.locator('#mgDomandeConsiglioSel').click({ timeout: 5000 }).catch((e) => console.log(e.message));
  await page.waitForTimeout(300);
  console.log('conferma', await page.locator('#mgDomandeConferma').isVisible());
  await ap('cerca');
  await inp.fill('login');
  await page.waitForTimeout(300);
  console.log('conferma in ricerca', await page.locator('#mgDomandeConferma').isVisible());
  await page.screenshot({ path: 'tests/.shots/v4324-b-conferma.png' });
  const st = async (n) => console.log(n, await page.evaluate(() => [window.__mgTest.scheda(), document.querySelector('.mg-panel--active').id, document.getElementById('mgSearchInput').placeholder, document.getElementById('mgSearchInput').value, document.getElementById('mgSearchBar').hidden]));
  await st('prima di esc');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await st('dopo esc');
  // Rispondere dalla ricerca.
  await ap('domande');
  await st('domande');
  await ap('cerca');
  await st('cerca');
  await inp.fill('pulsanti');
  await st('pulsanti');
  await page.screenshot({ path: 'tests/.shots/v4324-b-pulsanti.png' });
  await page.locator('#mgDomandaDettaglio textarea.mg-dq-testo').first().fill('Blu, grazie', { timeout: 3000 });
  await page.locator('#mgDomandaDettaglio button', { hasText: /^Rispondi$/ }).click();
  await page.waitForTimeout(600);
  console.log('risposta', await righe(page), (await page.locator('#mgDomandaDettaglio').innerText()).slice(0, 400));
  await page.screenshot({ path: 'tests/.shots/v4324-b-risposta.png' });
  await inp.press('Escape');
  await page.waitForTimeout(300);
  console.log('dopo esc', await righe(page), (await page.locator('#mgDomandaDettaglio').innerText()).slice(0, 200));
  // Con «solo non fidate» una fidata chiusa si trova lo stesso.
  await page.locator('#mgDomandeFiduciaFiltro').click().catch((e) => console.log(e.message.slice(0, 200)));
  await ap('cerca');
  await inp.fill('83');
  await page.waitForTimeout(400);
  console.log('solo non fidate', await righe(page));
  // Dal risultato a un'altra app e ritorno.
  await ap('resolved');
  await ap('cerca');
  console.log('casella', await inp.getAttribute('placeholder'), await inp.inputValue());
});

test('foto senza conto', async ({ app, openTab }) => {
  await mainFinto(app, { feedbacks: FBS, riferimenti: {}, domande: [] });
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  console.log('doc null', await page.evaluate(() => {
    const A = window.SN_FEEDBACK_ANDAMENTO;
    const f = A.fotografiaDa({ giorno: '2027-01-01', presoIl: 1, aperti: { perPriorita: { p3: 5 }, illeggibili: 0 }, fila: { accesa: true, inFila: null } });
    return [f.fila, A.apertiDi(f)];
  }));
  // Un giorno con una sola fascia e i giorni intorno a una chiusura.
  console.log('chiusura', await page.evaluate(() => {
    const A = window.SN_FEEDBACK_ANDAMENTO;
    const gg = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
    const t = (d, h = '12') => `${d}T${h}:00:00Z`;
    const l = [
      { _id: 'a', createdAt: t('2026-12-01'), status: 'todo', priority: 3, resolvedAt: t('2026-12-02') },
      { _id: 'b', createdAt: t('2026-12-02'), status: 'done', statusPublic: 'closed', priority: '2', resolvedAt: t('2026-12-04') },
      { _id: 'c', createdAt: t('2026-12-03'), status: 'archived', statusPublic: 'closed', updatedAt: t('2026-12-03') },
    ];
    return JSON.stringify([A.prioritaIds(l, gg, 'aperti'), A.prioritaIds(l, gg, 'arrivati')]);
  }));
});
