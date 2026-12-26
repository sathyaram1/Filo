import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { homeIntera, campoRicerca } from '../../helpers/tastiHome.mjs';

const impara = (valore, perche = 'La pagina che hai aperto dopo parla di quello.') => ({ name: 'impostazioni', id: valore, args: { azione: 'imposta', chiave: 'parole_barra', valore, fonte: 'una ricerca a vuoto', perche } });

async function prepara(app, copione, { settings = {} } = {}) {
  await homeIntera(app);
  await app.evaluate(async (_e, { copione, settings }) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry, ...settings });
    globalThis.__rifl = { copione, chiamate: [] };
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, tools }) => {
      const base = { provider: attempts[0].provider, model: attempts[0].model, servedBy: 'DeepInfra', usage: { promptTokens: 2000, completionTokens: 50, costUsd: 0.01 } };
      if (!String(messages[0].content).includes('rileggi la sua giornata')) return { ...base, text: JSON.stringify({ message: '', suggestions: [] }) };
      const r = globalThis.__rifl;
      r.chiamate.push(JSON.parse(JSON.stringify({ messages, tools })));
      const giro = r.copione.shift();
      return { ...base, text: giro ? '' : 'fatto', toolCalls: (giro || []).map((c) => ({ id: c.id, name: c.name, arguments: JSON.stringify(c.args) })) };
    };
    const R = globalThis.SN_RIFLESSIONE;
    const adesso = Date.now();
    const sera = R.apre(R.giornoDi(adesso), '22:00') + 60000;
    globalThis.SN_RIFLESSIONE_MAIN.imposta({ adesso: () => Math.max(Date.now() + 1000, sera), fermo: () => 1200, batteria: async () => null });
  }, { copione, settings });
}
const visita = (app, titolo, url = 'https://enel.example/fornitura') => app.evaluate((_e, v) => globalThis.SN_IL_FILO.registraVisita(v, { incognito: false }), { url, titolo });
const rifletti = (app) => app.evaluate(() => globalThis.SN_RIFLESSIONE_MAIN.controlla());
const aVuoto = (app, testo, dove = 'filo') => app.evaluate((_e, m) => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FILO_BARRA, ...m, risultati: 0 }, { url: 'filo://newtab/', tab: { id: 1, url: 'filo://newtab/' } }), { testo, dove });
const testoAlModello = (app) => app.evaluate(() => globalThis.__rifl.chiamate.map((c) => String(c.messages[1].content)).join('\n=====\n'));

test('F1 una conversazione nascosta: il suo comando arriva ancora al modello', async ({ app }) => {
  test.setTimeout(90000);
  await prepara(app, []);
  const casa = await home(app);
  await modelloFinto(app, [{ text: 'Non conosco questo comando.' }]);
  await casa.locator('#input').fill('/referto-hiv');
  await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Non conosco questo comando.' }).first()).toBeVisible();
  await casa.waitForTimeout(500);
  await app.evaluate(async () => { for (const c of await globalThis.SN_FILO_CHATS.list()) await globalThis.SN_FILO_CHATS.nascondi(c.id); });
  console.log(JSON.stringify(await rifletti(app)));
  const t = await testoAlModello(app);
  console.log(t.split('\n').filter((r) => /referto|Non conosco/.test(r)).join('\n'));
});

test('F2 giornata lunga: la pagina della sera arriva al modello?', async ({ app }) => {
  test.setTimeout(90000);
  await prepara(app, []);
  await app.evaluate(async () => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    const da = globalThis.SN_RIFLESSIONE.inizioDi(globalThis.SN_RIFLESSIONE.giornoDi(Date.now()));
    const passo = (Date.now() - da - 60000) / 130;
    const ev = [];
    for (let i = 0; i < 60; i++) {
      const chat = `chat-lunga-${Math.floor(i / 10)}`;
      const t = (k) => new Date(da + (i * 2 + k) * passo).toISOString();
      ev.push(E.crea(E.TIPI.MESSAGGIO, { chat, msg: { role: 'user', text: `Domanda ${i} sul lavoro di oggi, con due righe di dettagli su cosa mi serve.`, ts: t(0) } }, { ts: t(0), dispositivo: qui, autore: 'utente' }));
      ev.push(E.crea(E.TIPI.MESSAGGIO, { chat, msg: { role: 'filo', text: `Risposta ${i}. ` + 'Una spiegazione lunga come quelle vere, con esempi e passaggi. '.repeat(35), ts: t(1) } }, { ts: t(1), dispositivo: qui, autore: 'filo' }));
    }
    const r = await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
    console.log('importati', JSON.stringify(r));
  });
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  console.log(JSON.stringify(await rifletti(app)));
  const t = await testoAlModello(app);
  console.log('lungo', t.length, 'Enel?', t.includes('Enel Energia'), 'taglio:', (t.match(/\[La giornata è più lunga[^\]]*\]/) || [''])[0]);
  console.log('chat', await app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list()).map((c) => c.messages.length).join(',')));
});

test('F3 incognito aperta: non parte, e la riga nella sua home', async ({ app }) => {
  test.setTimeout(90000);
  await prepara(app, [[impara('bollette = enel energia')]]);
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  await rifletti(app);
  const casa = await home(app);
  await casa.locator('#input').fill('/incognito');
  await casa.locator('#input').press('Enter');
  await casa.waitForTimeout(4000);
  for (const w of app.windows()) if (w.url().startsWith('filo://newtab')) console.log(w.url(), 'righe', await w.locator('.dash-riflessione').count().catch(() => -1), 'inc', await w.evaluate(() => document.documentElement.className + document.body.className).catch(() => ''));
  console.log('stato', JSON.stringify(await app.evaluate(async () => globalThis.SN_RIFLESSIONE_MAIN._dip.incognito())));
});

test('F4 cercare subito dopo Annulla dal menu, doppio clic su Fallo, due home', async ({ app }) => {
  test.setTimeout(90000);
  await prepara(app, [[impara('bollette = enel energia')]], { settings: { autonomia: { livello: 'conservativo' } } });
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  const casa = await home(app);
  await rifletti(app);
  const riga = casa.locator('.dash-riflessione');
  await riga.locator('.dash-pagine-testa').click();
  await riga.getByRole('button', { name: 'Fallo' }).dblclick();
  await casa.waitForTimeout(700);
  console.log('dopo doppio clic su Fallo:', await riga.locator('.dash-riflessione-voce').innerText(), JSON.stringify(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).paroleBarra)));
  await (await campoRicerca(casa)).fill('BOLLETTE?');
  await casa.waitForTimeout(900);
  console.log('BOLLETTE?:', await casa.locator('#cercaRisultati').innerText());
  await (await campoRicerca(casa)).fill('bolletta');
  await casa.waitForTimeout(900);
  console.log('bolletta:', await casa.locator('#cercaRisultati').innerText());
});
