// Aiutanti delle prove del giro di #1290.6: la pagina con una sezione che il sito scrive all'apertura, già tradotta.
import { expect } from '../../fixtures/electron.mjs';
import { clickTranslateIcon, soloQuandoApro, stubTranslationProvider, toasts, watchToasts } from '../../helpers/traduzione.mjs';

export const TRADOTTO = /^IT ZZNEW /;

export const pagina = (corpo, script = '') => `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1>An article with parts the site writes when they are opened</h1>
  <p id="p1">First paragraph of the body text, long enough to be picked up by the translation.</p>
  ${corpo}<div id="sez"></div>
  <script>const metti = (html) => { document.getElementById('sez').innerHTML = html; };
  const T = '<p id="t">ZZNEW a paragraph that the site writes only when the section is opened.</p>';
  ${script}</script></body></html>`;

export async function tradotta({ app, openTab, testServer }, html, { solo = false, delay = 0, attendi = true } = {}) {
  await stubTranslationProvider(app, delay);
  if (solo) await soloQuandoApro(app);
  const page = await testServer.openReady(openTab, html);
  await watchToasts(page);
  await clickTranslateIcon(app);
  if (attendi) await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  return page;
}
