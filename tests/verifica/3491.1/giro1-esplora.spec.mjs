import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmState } from '../../helpers/confirm.mjs';

const cmd = (id, comando) => ({ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando, spiegazione: `Sp ${id}` }) });

async function fumettoDi(page, blocco, i = 0) {
  await page.mouse.move(2, 2);
  await page.waitForTimeout(300);
  await blocco.locator('.dash-activity-nodo-presa').nth(i).hover();
  const h = page.locator('.dash-filo-hint');
  await expect(h).toBeVisible({ timeout: 4000 });
  await page.waitForTimeout(250);
  return h.evaluate((el) => ({ tutto: el.textContent, dentro: [...el.querySelectorAll('.dash-altrui')].map((x) => x.textContent) }));
}

for (const tema of ['light', 'dark']) {
  test(`esplora ${tema}`, async ({ app }) => {
    test.setTimeout(300_000);
    const page = await home(app);
    try {
      await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t, terminal: { enabled: true } }), tema);
      await livelloAutonomia(app, 'yolo');
      const casi = ['echo ciao', 'ls -la', 'mkdir -p prova3491', 'touch prova3491/a && echo x > prova3491/a', 'curl -sS https://example.com -o /dev/null || true',
        'ping -c 1 127.0.0.1 || true', 'git status || true', 'git ls-remote https://github.com/git/git HEAD || true', 'echo uno && curl -s http://localhost:9/ || true', 'echo "curl https://example.com"', 'ls /non/esiste'];
      const out = [];
      for (const [i, c] of casi.entries()) {
        await ripristina(app);
        await modelloFinto(app, [{ text: '', toolCalls: [cmd(`c${i}`, c)] }, { text: `Fine ${i}.` }]);
        await chiedi(page, `prova ${i}`);
        let ok = false;
        const fine = page.locator('.dash-bubble-filo', { hasText: `Fine ${i}.` });
        for (let k = 0; k < 100; k++) {
          if (await page.locator(CONFIRM_HOST).count()) {
            const s = await confirmState(page);
            if (s && !ok) { ok = s.hasInput ? 'parola' : 'ok'; }
            await page.evaluate(() => window.SN_CONFIRM_UI._test.scrollToEnd());
            await page.evaluate(() => window.SN_CONFIRM_UI._test.click('ok') || window.SN_CONFIRM_UI._test.click('danger'));
          }
          if (await fine.count()) break;
          await page.waitForTimeout(200);
        }
        await page.waitForTimeout(1500);
        const blocco = page.locator('.dash-activity').filter({ hasText: /comando/i }).last();
        const capo = blocco.locator('.dash-activity-head');
        if (await capo.getAttribute('aria-expanded') !== 'true') await capo.click();
        await page.waitForTimeout(900);
        let f; try { f = await fumettoDi(page, blocco); } catch (e) { f = String(e.message).slice(0, 200); }
        out.push({ c, ok, f });
        if ([0, 4].includes(i)) await page.screenshot({ path: `tests/.shots/v3491-${tema}-${i}.png` });
      }
      console.log(JSON.stringify(out, null, 1));
    } finally { await ripristina(app); }
  });
}

test('esplora misto: comando locale, ricerca, comando fuori, e altre azioni', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  try {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'yolo');
    await modelloFinto(app, [
      { text: 'Primo. ', toolCalls: [cmd('a', 'echo uno')] },
      { text: 'Timer. ', toolCalls: [{ id: 't', name: 'TIMER', arguments: JSON.stringify({ secondi: 300, etichetta: 'pasta' }) }] },
      { text: 'Tema. ', toolCalls: [{ id: 'p', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'tema', valore: 'scuro' }) }] },
      { text: 'Apro. ', toolCalls: [{ id: 'n', name: 'NAVIGA', arguments: JSON.stringify({ url: 'https://example.com/', background: true }) }] },
      { text: 'Lungo. ', toolCalls: [cmd('l', 'sleep 6')] },
      { text: 'Finito tutto.' },
    ]);
    await chiedi(page, 'fai un po di cose');
    const visti = [];
    for (let k = 0; k < 200; k++) {
      if (await page.locator(CONFIRM_HOST).count()) {
        visti.push(JSON.stringify(await confirmState(page)).slice(0, 300));
        await page.evaluate(() => { window.SN_CONFIRM_UI._test.scrollToEnd(); window.SN_CONFIRM_UI._test.click('ok'); });
      }
      if (await page.locator('.dash-bubble-filo', { hasText: 'Finito tutto.' }).count()) break;
      await page.waitForTimeout(200);
    }
    await page.waitForTimeout(2000);
    const out = [];
    const blocchi = page.locator('.dash-activity');
    for (let b = 0; b < await blocchi.count(); b++) {
      const blocco = blocchi.nth(b);
      const capo = blocco.locator('.dash-activity-head');
      if (await capo.getAttribute('aria-expanded') !== 'true') await capo.click();
      await page.waitForTimeout(900);
      const n = await blocco.locator('.dash-activity-nodo-presa').count();
      for (let i = 0; i < n; i++) { try { out.push(await fumettoDi(page, blocco, i)); } catch (e) { out.push(String(e.message).slice(0, 150)); } }
    }
    await page.screenshot({ path: 'tests/.shots/v3491-misto.png' });
    console.log(JSON.stringify({ visti, out }, null, 1));
  } finally { await ripristina(app); }
});
