import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmState } from '../../helpers/confirm.mjs';

const cmd = (id, comando) => ({ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando, spiegazione: `Sp ${id}` }) });

async function fumettoDi(page, presa) {
  await page.mouse.move(2, 2);
  await page.waitForTimeout(300);
  await presa.hover();
  const h = page.locator('.dash-filo-hint');
  await expect(h).toBeVisible({ timeout: 4000 });
  await page.waitForTimeout(250);
  return h.evaluate((el) => `${el.textContent} [dentro: ${[...el.querySelectorAll('.dash-altrui')].map((x) => x.textContent).join('|')}]`);
}

async function apriTutti(page) {
  const capi = page.locator('.dash-activity .dash-activity-head');
  for (let b = 0; b < await capi.count(); b++) {
    if (await capi.nth(b).getAttribute('aria-expanded') !== 'true') await capi.nth(b).click();
  }
  await page.waitForTimeout(900);
}

async function daiOk(page, bottone) {
  await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5000 });
  await page.waitForTimeout(700);
  const s = await confirmState(page);
  await page.evaluate(() => { window.SN_CONFIRM_UI._test.scrollToEnd(); });
  await page.waitForTimeout(200);
  await page.evaluate(() => window.SN_CONFIRM_UI._test.click('ok') || window.SN_CONFIRM_UI._test.click('danger'));
  return s && s.hasInput ? 'parola' : 'ok';
}

const CASI = ['mkdir -p prova3491', 'echo x > prova3491/a', 'curl -sS https://example.com -o /dev/null || true', 'git ls-remote https://github.com/git/git HEAD || true',
  'curl -s http://localhost:9/ || true', 'echo "curl https://example.com"', 'python3 -c "print(1)"'];
for (const [i, c] of CASI.entries()) {
  const tema = i % 2 ? 'dark' : 'light';
  test(`esplora ${tema} ${c}`, async ({ app }) => {
    test.setTimeout(90_000);
    const page = await home(app);
    try {
      await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t, terminal: { enabled: true } }), tema);
      await modelloFinto(app, [{ text: '', toolCalls: [cmd(`c${i}`, c)] }, { text: 'Prima fine.' }, { text: 'Seconda fine.' }]);
      await chiedi(page, `prova ${i}`);
      await expect(page.locator('.dash-action-btn-primary').or(page.locator('.dash-bubble-filo', { hasText: 'Prima fine.' })).first()).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(1200);
      const out = { c };
      const nodo = page.locator('.dash-activity-nodo-presa');
      await apriTutti(page);
      out.prima = [];
      for (let k = 0; k < await nodo.count(); k++) out.prima.push(await fumettoDi(page, nodo.nth(k)).catch((e) => String(e.message).slice(0, 80)));
      const b = page.locator('.dash-action-btn-primary');
      if (await b.count()) {
        out.ok = await daiOk(page, b.first());
        await page.waitForTimeout(6000);
        await apriTutti(page);
        out.dopo = [];
        for (let k = 0; k < await nodo.count(); k++) out.dopo.push(await fumettoDi(page, nodo.nth(k)).catch((e) => String(e.message).slice(0, 80)));
      }
      out.bottoni = await page.locator('.dash-action-btn').allTextContents();
      await page.screenshot({ path: `tests/.shots/v3491-caso-${i}.png` });
      console.log(JSON.stringify(out));
    } finally { await ripristina(app); }
  });
}

test('esplora misto: comando locale e altre azioni', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  try {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'yolo');
    await modelloFinto(app, [
      { text: 'Primo. ', toolCalls: [cmd('a', 'echo uno')] },
      { text: 'Timer. ', toolCalls: [{ id: 't', name: 'TIMER', arguments: JSON.stringify({ secondi: 300, etichetta: 'pasta' }) }, cmd('t2', 'echo due')] },
      { text: 'Tema. ', toolCalls: [{ id: 'p', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'tema', valore: 'scuro' }) }] },
      { text: 'Apro. ', toolCalls: [{ id: 'n', name: 'NAVIGA', arguments: JSON.stringify({ url: 'https://example.com/', background: true }) }] },
      { text: 'Lungo. ', toolCalls: [cmd('l', 'sleep 6')] },
      { text: 'Finito tutto.' },
    ]);
    await chiedi(page, 'fai un po di cose');
    for (let k = 0; k < 200 && !(await page.locator('.dash-bubble-filo', { hasText: 'Finito tutto.' }).count()); k++) {
      if (await page.locator(CONFIRM_HOST).count()) {
        console.log('riquadro:', JSON.stringify(await confirmState(page)).slice(0, 300));
        await page.evaluate(() => { window.SN_CONFIRM_UI._test.scrollToEnd(); window.SN_CONFIRM_UI._test.click('ok'); });
      }
      await page.waitForTimeout(300);
    }
    await page.waitForTimeout(3000);
    while (await page.locator(CONFIRM_HOST).count()) { console.log('riquadro dopo'); await page.evaluate(() => window.SN_CONFIRM_UI._test.click('ok')); await page.waitForTimeout(500); }
    await page.waitForTimeout(2000);
    await apriTutti(page);
    const out = [];
    const nodo = page.locator('.dash-activity-nodo-presa');
    for (let k = 0; k < await nodo.count(); k++) out.push(await fumettoDi(page, nodo.nth(k)).catch((e) => String(e.message).slice(0, 80)));
    await page.screenshot({ path: 'tests/.shots/v3491-misto.png' });
    console.log(JSON.stringify({ out, bottoni: await page.locator('.dash-action-btn').allTextContents() }, null, 1));
  } finally { await ripristina(app); }
});
