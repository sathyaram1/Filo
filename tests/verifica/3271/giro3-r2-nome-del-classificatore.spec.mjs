// #3271, verifica dopo il riallineamento: le pagine di trasparenza dicono in un modo solo chi legge il messaggio.
import { test, expect } from '../../fixtures/electron.mjs';

const URL = 'filo://transparency/transparency.html';
const conModelli = (app, modelli) => app.evaluate(async (_e, modelli) => {
  const C = globalThis.SN_CONST;
  await globalThis.SN_STORAGE.updateSettings({
    useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
    models: { [C.ACTIONS.FILO_CHAT_CORSIA]: Object.keys(modelli).join(', ') },
    modelRegistry: Object.fromEntries(Object.entries(modelli).map(([k, model]) => [k, { label: k, provider: 'openrouter', model }])),
  });
}, modelli);

test('r2 di serie la pagina sulla privacy chiama il classificatore con lo stesso nome nei due punti', async ({ app, openTab }) => {
  await conModelli(app, { decisore: 'perplexity/pplx-decider-v1.2' });
  const page = await openTab(`${URL}?doc=privacy-completa`);
  const inviato = await page.locator('#doc-body li', { hasText: 'il testo di ogni tuo messaggio breve va anche' }).innerText();
  const inScrittura = await page.locator('#doc-body li', { hasText: 'Il messaggio che stai scrivendo nella home.' }).innerText();
  const nome = /al classificatore della corsia veloce \(oggi ([^;)]+)/.exec(inScrittura)[1].trim();
  expect(inviato).toContain(nome);
});

test('r2 con un altro classificatore la politica sui modelli non dice che a mancare è quello di serie', async ({ app, openTab }) => {
  await conModelli(app, { decisore: 'typesafe/jev-1.14' });
  const page = await openTab(`${URL}?doc=models`);
  const voce = page.locator('#doc-body p', { hasText: 'La corsia veloce (oggi' });
  await expect(voce).toContainText('jev-1.14');
  await expect(voce).not.toContainText('decide quando pplx-decider manca');
});

test('r2 con due classificatori in fila la pagina li dice tutti e due anche per il messaggio in scrittura', async ({ app, openTab }) => {
  await conModelli(app, { uno: 'perplexity/pplx-decider-v1.2', due: 'typesafe/jev-1.14' });
  const page = await openTab(`${URL}?doc=privacy-completa`);
  await expect(page.locator('[data-corsia-nome]')).toContainText('jev-1.14');
  await expect(page.locator('#doc-body li', { hasText: 'Il messaggio che stai scrivendo nella home.' })).toContainText('jev-1.14');
});
