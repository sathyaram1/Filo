// Il blocco di attività della chat disegna le azioni con le icone di Filo, non con le emoji del sistema (#1103): nella
// home e nella chat dei Mazzi, che usa lo stesso blocco. Le schermate si salvano prima di ogni controllo, così
// spec-su-main ha anche quelle di main.

import { test, expect } from './fixtures/electron.mjs';
import { chiedi, home, modelloFinto, ripristina } from './helpers/chatFinta.mjs';
import { giriMazzi } from './helpers/mazziFinti.mjs';

async function fotografa(page, dove, nome) {
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => window.SN_PAGE_BOOTSTRAP.applyTheme(t), tema);
    await dove.screenshot({ path: `tests/.shots/chat-icone-${nome}-${tema}.png` });
  }
}

// Ogni riga ha il suo disegno, visibile, e nessun carattere al suo posto.
async function soloDisegni(righe) {
  const segni = await righe.locator('.dash-activity-row-icon').evaluateAll((els) => els.map((e) => {
    const svg = e.querySelector('svg');
    const r = svg && svg.getBoundingClientRect();
    return { testo: e.textContent.trim(), icona: e.dataset.icona || '', largo: r ? Math.round(r.width) : 0, alto: r ? Math.round(r.height) : 0 };
  }));
  for (const s of segni) {
    expect(s.testo, `la riga «${s.icona}» ha un carattere invece del disegno`).toBe('');
    expect(s.largo, `il disegno di «${s.icona}» non si vede`).toBeGreaterThanOrEqual(12);
    expect(s.alto).toBeGreaterThanOrEqual(12);
  }
  return segni.map((s) => s.icona);
}

test('home: timer, sveglia, appunto e una lettura fallita hanno le icone di Filo nei due temi', async ({ app }) => {
  test.setTimeout(60_000);
  await modelloFinto(app, [
    { toolCalls: [
      { id: 'i1', name: 'TIMER', arguments: '{"secondi":300,"etichetta":"Pasta"}' },
      { id: 'i2', name: 'SVEGLIA', arguments: '{"orario":"07:30","etichetta":"Scuola"}' },
      { id: 'i3', name: 'SALVA_APPUNTO', arguments: '{"testo":"comprare il latte","contesto":"spesa"}' },
      { id: 'i4', name: 'LEGGI_DOCUMENTO', arguments: '{"id":"non-esiste"}' },
    ] },
    { text: 'Fatto.' },
  ]);
  const page = await home(app);
  await chiedi(page, 'timer per la pasta, sveglia alle 7 e mezza e segna il latte');
  const blocco = page.locator('.dash-activity').last();
  await expect(page.locator('.dash-bubble').last()).toContainText('Fatto.', { timeout: 15_000 });
  await blocco.locator('.dash-activity-head').click();
  await blocco.locator('.dash-activity-seg-head', { hasText: '4 azioni' }).click();
  const righe = blocco.locator('.dash-activity-row');
  await expect(righe).toHaveCount(4);
  await expect(righe.first()).toBeVisible();
  await page.waitForTimeout(1200);
  await fotografa(page, blocco, 'home');
  const icone = await soloDisegni(righe);
  expect(icone[0]).toBe('timer');
  expect(new Set(icone).size, 'azioni diverse, segni diversi').toBe(4);
  await ripristina(app);
});

test('Mazzi: gli strumenti della chat hanno le icone di Filo', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await giriMazzi(app, [
    { toolCalls: [
      { name: 'imposta_budget', arguments: { euro: 50 } },
      { name: 'calcola_probabilita', arguments: { turno: 3, servono: { terre: 3 } }},
    ] },
    { text: 'Budget messo.' },
  ]);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await page.click('#newDeck');
  await expect(page.locator('#screenBuilder')).toBeVisible();
  await page.fill('#chatInput', 'budget 50 euro, e che probabilità ho?');
  await page.press('#chatInput', 'Enter');
  const blocco = page.locator('#colChat .dash-activity').last();
  await expect(page.locator('#colChat')).toContainText('Budget messo.', { timeout: 15_000 });
  await blocco.locator('.dash-activity-head').click();
  await blocco.locator('.dash-activity-seg-head', { hasText: '2 azioni' }).click();
  const righe = blocco.locator('.dash-activity-row');
  await expect(righe).toHaveCount(2);
  await expect(righe.first()).toBeVisible();
  await page.waitForTimeout(1200);
  await fotografa(page, page.locator('#colChat'), 'mazzi');
  expect(await soloDisegni(righe)).toEqual(['credits', 'repeat']);
});
