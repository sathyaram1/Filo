// Aiutanti delle prove di #3929: pagina già tradotta con riquadri incorporati e sezioni da aprire.
import { expect } from '../../fixtures/electron.mjs';
import { clickTranslateIcon, soloQuandoApro, stubTranslationProvider, toasts, watchToasts } from '../../helpers/traduzione.mjs';

export const attr = (html) => html.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

export const doc = (corpo) => `<!doctype html><html lang="en"><body style="font:16px sans-serif;margin:0;padding:10px">${corpo}</body></html>`;

export const sezione = (token, id = 'sez') => `<button id="apri-${id}" onclick="document.getElementById('${id}').hidden = false">Read more</button>
  <div id="${id}" hidden><p id="p-${id}">${token} the folded half of the text, long enough to be translated.</p></div>`;

export const altroSito = (testServer, html, id = 'emb', host = 'blocked.test') =>
  `<iframe id="${id}" src="${testServer.html(html).replace('127.0.0.1', host)}" style="width:700px;height:420px"></iframe>`;

export async function tradotta({ app, openTab, testServer }, html, { solo = false, delay = 0, attendi = true, pronta = null } = {}) {
  await stubTranslationProvider(app, delay);
  if (solo) await soloQuandoApro(app);
  const page = await testServer.openReady(openTab, html);
  if (pronta) await pronta(page);
  await watchToasts(page);
  await clickTranslateIcon(app);
  if (attendi) await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 40000 }).toMatch(/Pagina tradotta/);
  return page;
}

export const richieste = (app) => app.evaluate(() => globalThis.__filoTranslateCalls);
