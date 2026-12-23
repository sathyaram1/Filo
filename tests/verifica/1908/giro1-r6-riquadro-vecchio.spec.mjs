// Verifica #1908 giro 1, r6: le azioni di costo 3 fuori dall'elenco dei tipi (un acquisto, dimenticare una rete, un
// programma nella barra) aprono ancora il riquadro di prima: «Filo chiede conferma», citazioni rosa, bottone «OK».
import http from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from '../../helpers/confirm.mjs';

const chiamata = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });

async function apri(page) {
  const b = page.locator('.dash-action-btn-primary').last();
  await expect(page.locator(CONFIRM_HOST).or(b).first()).toBeVisible({ timeout: 30_000 });
  if (!(await page.locator(CONFIRM_HOST).isVisible())) await b.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  return confirmState(page);
}

test('r5 un acquisto in una pagina ha il riquadro nuovo: il titolo e il bottone dicono l\'azione', async ({ app }) => {
  test.setTimeout(90_000);
  const s = http.createServer((_q, r) => {
    r.setHeader('content-type', 'text/html; charset=utf-8');
    r.end('<!doctype html><title>Cuffie Aurora</title><h1>Cuffie Aurora</h1><p>Totale: 49,90 €</p><button id="b">Acquista ora</button>');
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  try {
    const page = await home(app);
    await livelloAutonomia(app, 'default');
    const url = `http://127.0.0.1:${s.address().port}/prodotto`;
    await modelloFinto(app, [
      { toolCalls: [
        chiamata('d', 'filo_su_di_se', { azione: 'dichiara', uscite: ['scheda'] }),
        chiamata('n', 'NAVIGA', { url, background: true }), chiamata('g', 'ELEMENTI_PAGINA', { url })] },
      { toolCalls: [chiamata('c', 'CLICCA', { url, elemento: 1 })] },
      { text: 'Serve la tua conferma.' },
    ]);
    await chiedi(page, `compra le cuffie su ${url}`);
    const st = await apri(page);
    await page.screenshot({ path: 'tests/.shots/v1908/acquisto.png' });
    await clickConfirm(page, 'cancel');
    expect(st.title).not.toBe('Filo chiede conferma');
    expect(st.okLabel).not.toBe('OK');
  } finally {
    await ripristina(app);
    s.close();
  }
});
