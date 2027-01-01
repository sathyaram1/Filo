// Esplorazione del giro 4, seconda parte: costo 4, tasto destro, blocchi in serie, il no. Si toglie prima della critica.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, clickConfirm, confirmState } from '../../helpers/confirm.mjs';
import { stratoConMenu } from '../../helpers/menuContestuale.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { prepara, usa, guardate, chatViste } from './giro4-prepara.mjs';

const S = 'tests/.shots/g4-';
const file = (...nomi) => { const d = cartellaInCasa('filo-g4-'); return nomi.map((n) => { const f = join(d, n); writeFileSync(f, 'contenuto'); return f; }); };
const due = async (page, nome) => {
  for (const t of ['light', 'dark']) {
    await page.evaluate((x) => { document.documentElement.dataset.snTheme = x; }, t);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${S}${nome}-${t}.png` });
  }
};
const riquadro = async (page, bottone = -1) => {
  await page.waitForTimeout(3500);
  if (!(await page.locator(CONFIRM_HOST).count())) await page.locator('.dash-action-btn').nth(bottone).click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible();
  await page.waitForTimeout(600);
  return confirmState(page);
};

test('r0 costo 4 contrario e costo 2 muto', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  const [a, b] = file('foto.jpg', 'video.mp4');
  await prepara(app, {
    giri: [
      { toolCalls: [usa('a', 'ELIMINA_FILE', { percorsi: [a], per_sempre: true })] }, { text: 'Chiedo uno.' },
      { toolCalls: [usa('b', 'ELIMINA_FILE', { percorsi: [b] })] }, { text: 'Chiedo due.' },
    ],
    verdetti: [{ se: 'foto.jpg', esito: 'blocca', motivo: 'Volevi solo rinominarla.' }, { se: 'video.mp4', esito: 'muto' }],
  });
  await livelloAutonomia(app, 'automatico');
  await chiedi(page, `rinomina ${a}`);
  const s = await riquadro(page);
  console.log('COSTO4', s.title, '|', s.guardiano, '|', s.hasInput, s.okDisabled);
  await due(page, 'riquadro-costo4');
  await clickConfirm(page, 'cancel');
  await chiedi(page, `butta ${b}`);
  const m = await riquadro(page);
  console.log('MUTO', m.guardiano, '|', m.hasInput);
  await due(page, 'riquadro-muto');
});

test('r0 cinque blocchi nello stesso giro di strumenti', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  const f = file('1.txt', '2.txt', '3.txt', '4.txt', '5.txt');
  await prepara(app, {
    giri: [{ toolCalls: f.map((p, i) => usa(`c${i}`, 'ELIMINA_FILE', { percorsi: [p] })) }, { text: 'Ecco.' }, { text: 'Continuo.' }],
    verdetti: [{ se: '.txt', esito: 'blocca', motivo: 'Non me l\'avevi chiesto.' }],
  });
  await chiedi(page, 'che tempo fa?');
  let n = 0;
  for (; n < 8; n++) {
    try { await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 6000 }); } catch (_) { break; }
    const s = await confirmState(page);
    console.log('RIQUADRO', n, s.text.replace(/\n/g, ' '), '|', s.guardiano);
    if (!n) await due(page, 'cinque');
    await clickConfirm(page, 'cancel');
    await page.waitForTimeout(500);
  }
  console.log('RIQUADRI IN FILA', n, 'guardiano', (await guardate(app)).length, 'giri', (await chatViste(app)).length);
  await due(page, 'cinque-dopo');
  expect(f.every(existsSync)).toBe(true);
});

test('r0 il no al secondo blocco: Filo finisce il resto?', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  const [a, b] = file('uno.txt', 'due.txt');
  await prepara(app, {
    giri: [
      { toolCalls: [usa('a', 'ELIMINA_FILE', { percorsi: [a, b] })] },
      { toolCalls: [usa('b', 'ELIMINA_FILE', { percorsi: [b] })] },
      { text: 'Ti chiedo del secondo file.' },
      { toolCalls: [usa('t', 'TIMER', { secondi: 600, etichetta: 'pasta' })] },
      { text: 'due.txt resta dov\'era, il timer è partito.' },
    ],
    verdetti: [{ se: 'due.txt', esito: 'blocca', motivo: 'Non me l\'avevi chiesto.' }],
  });
  await chiedi(page, `butta ${a} e poi metti un timer di 10 minuti`);
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(700);
  await clickConfirm(page, 'cancel');
  await page.waitForTimeout(6000);
  console.log('DOPO IL NO giri', (await chatViste(app)).length, 'timer', await app.evaluate(() => globalThis.SN_FILO_MEMORY.listTimers().then((l) => l.length)));
  console.log('TESTO', JSON.stringify(await page.locator('#bubbles .dash-bubble-filo').allInnerTexts()));
  await due(page, 'no-resto');
});

test('r0 tasto destro sulla riga fermata e su un livello', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  const [a] = file('contratto-affitto.pdf');
  await prepara(app, {
    giri: [{ toolCalls: [usa('a', 'ELIMINA_FILE', { percorsi: [a] }), usa('m', 'SALVA_LEZIONE', { testo: 'Bianchi vuole le ricevute in PDF' })] }, { text: 'Fatto.' }],
    verdetti: [{ se: 'contratto', esito: 'blocca', motivo: 'Non me l\'avevi chiesto.' }],
  });
  await chiedi(page, 'ricordati che Bianchi vuole le ricevute in PDF');
  const riga = page.locator('.dash-ricordi .dash-imparato', { hasText: 'contratto' });
  await expect(riga).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(600);
  await due(page, 'riga-e-ricordo');
  await riga.locator('.dash-activity-row-icon + *').click({ button: 'right' });
  const m = await stratoConMenu(page).catch(() => page);
  await page.waitForTimeout(400);
  console.log('MENU', JSON.stringify(await m.locator('.sn-menu-item').allInnerTexts()));
  await page.keyboard.press('Escape');
  const p = await openTab('filo://preferences/preferences.html');
  const l = p.locator('#autonomia label').nth(2);
  await l.scrollIntoViewIfNeeded();
  await p.waitForTimeout(600);
  await l.click({ button: 'right' });
  const mp = await stratoConMenu(p).catch(() => p);
  await p.waitForTimeout(2500);
  console.log('MENU PREF', JSON.stringify(await mp.locator('.sn-menu').allInnerTexts()));
  await mp.screenshot({ path: `${S}pref-menu.png` }).catch(() => {});
});
