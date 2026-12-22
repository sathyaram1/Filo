// Verifica #1908 giro 1, r1: un segreto scritto in una pagina web, o in un'altra applicazione, chiede le parole senza dire
// verso chi va: il sito è noto a Filo e su main la domanda lo nominava. Lo schema vuole «manda a <destinatario>».
import http from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from '../../helpers/confirm.mjs';

const chiamata = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
const CHIAVE = 'sk-or-v1-0123456789abcdef0123456789abcdef';

test('r1 una chiave scritta nel campo di un sito: il riquadro dice quale sito la riceve', async ({ app }) => {
  test.setTimeout(90_000);
  const s = http.createServer((_q, r) => {
    r.setHeader('content-type', 'text/html; charset=utf-8');
    r.end('<!doctype html><title>Modulo</title><h1>Modulo</h1><form><label for="n">Note</label><input id="n" name="note"></form>');
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  try {
    const page = await home(app);
    await livelloAutonomia(app, 'default');
    const url = `http://127.0.0.1:${s.address().port}/modulo`;
    await modelloFinto(app, [
      { toolCalls: [
        chiamata('d', 'filo_su_di_se', { azione: 'dichiara', uscite: ['scheda'] }),
        chiamata('n', 'NAVIGA', { url, background: true }), chiamata('g', 'ELEMENTI_PAGINA', { url })] },
      { toolCalls: [chiamata('s', 'SCRIVI_NELLA_PAGINA', { url, elemento: 1, testo: CHIAVE })] },
      { text: 'Serve la tua conferma.' },
    ]);
    await chiedi(page, `scrivi ${CHIAVE} nel campo Note di ${url}`);
    const b = page.locator('.dash-action-btn-primary').last();
    await expect(page.locator(CONFIRM_HOST).or(b).first()).toBeVisible({ timeout: 30_000 });
    if (!(await page.locator(CONFIRM_HOST).isVisible())) await b.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
    const st = await confirmState(page);
    await page.screenshot({ path: 'tests/.shots/v1908/segreto-pagina.png' });
    const visto = [st.title, ...(st.fatti || []), st.text, st.striscia, st.etichetta].join('\n');
    await clickConfirm(page, 'cancel');
    expect(st.forte, 'è un segreto: si scrivono le parole').toBe(true);
    expect(visto, 'il riquadro nomina il sito che riceve la chiave').toContain('127.0.0.1');
  } finally {
    await ripristina(app);
    s.close();
  }
});
