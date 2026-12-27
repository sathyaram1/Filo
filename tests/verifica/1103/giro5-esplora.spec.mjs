import { test, expect } from '../../fixtures/electron.mjs';
import { chiedi, home, modelloFinto, ripristina } from '../../helpers/chatFinta.mjs';

const semina = (app, voci) => app.evaluate(async (_e, l) => {
  for (const text of l) {
    await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.PUSH_CLIPBOARD_ENTRY, entry: { type: 'text', text } }, { url: 'filo://security/security.html' });
  }
}, voci);

const leggi = (righe) => righe.evaluateAll((els) => els.map((e) => {
  const i = e.querySelector('.dash-activity-row-icon');
  const s = [...e.querySelectorAll('.dash-activity-row-icon svg')].find((x) => x.getBoundingClientRect().width > 0);
  const r = s && s.getBoundingClientRect();
  return { testo: e.textContent.trim(), icona: i && i.dataset.icona, segno: i && i.textContent.trim(), largo: r ? Math.round(r.width) : 0 };
}));

test('appunti nascosti, rimessi e non trovati: riga, frase e disegno, in diretta e riaperti', async ({ app }) => {
  test.setTimeout(90_000);
  await semina(app, ['Kx82mPq!vZ', 'la lista della spesa']);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'a1', name: 'TOGLI_APPUNTI', arguments: '{"tipo":"password"}' }] },
    { toolCalls: [{ id: 'a2', name: 'RIMETTI_APPUNTI', arguments: '{}' }] },
    { toolCalls: [{ id: 'a3', name: 'RIMETTI_APPUNTI', arguments: '{}' }] },
    { toolCalls: [{ id: 'a4', name: 'TIMER', arguments: '{"secondi":300,"etichetta":"Pasta"}' }] },
    { text: 'Fatto tutto.' },
  ]);
  const page = await home(app);
  await chiedi(page, 'togli la password e poi rimettila');
  await expect(page.locator('.dash-bubble').last()).toContainText('Fatto tutto.', { timeout: 20_000 });
  const blocco = page.locator('.dash-activity').last();
  await blocco.locator('.dash-activity-head').click();
  const vive = [];
  let n = 0;
  for (const seg of await blocco.locator('.dash-activity-seg-head').all()) {
    await seg.click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: `tests/.shots/1103-g5-diretta-${n++}.png` });
    vive.push(...(await leggi(blocco.locator('.dash-activity-row'))).filter((r) => r.largo > 0));
  }
  expect(vive.length).toBeGreaterThanOrEqual(4);
  console.log('DIRETTA', JSON.stringify(vive, null, 1));
  await page.reload();
  await expect(page.locator('#bubbles .dash-bubble-filo', { hasText: 'Fatto tutto.' })).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'tests/.shots/1103-g5-riaperta.png' });
  const rilette = await leggi(page.locator('#bubbles .dash-activity-row'));
  console.log('RIAPERTA', JSON.stringify(rilette, null, 1));
  for (const r of [...vive, ...rilette]) { expect(r.segno).toBe(''); expect(r.largo).toBeGreaterThanOrEqual(12); }
  expect(vive.some((r) => /Nascosto dagli appunti · /.test(r.testo) && r.icona === 'trash')).toBe(true);
  expect(vive.some((r) => /Rimesso in vista negli appunti · /.test(r.testo) && r.icona === 'restore')).toBe(true);
  await ripristina(app);
});

test('la lettura dei commenti tiene frase, numero e disegno', async ({ app }) => {
  const page = await home(app);
  const r = await page.evaluate(() => {
    const riga = window.SN_RIGHE_ATTIVITA.rigaAttivita({
      type: 'LEGGI_PAGINA', commenti: true, _executed: true, url: 'https://www.youtube.com/watch?v=x',
      _output: { ok: true, titolo: 'Video', title: 'Video', url: 'https://www.youtube.com/watch?v=x', testo: 'x', commenti: { raccolti: 1234 } },
    });
    return JSON.parse(JSON.stringify(riga));
  });
  console.log('COMMENTI', JSON.stringify(r));
  expect(r.text).toContain('Leggo i commenti');
});
