// Esplorazione del giro 1 di #2346.1: passi che attraversano pezzi che a schermo non si vedono, in molte forme.
import { test, expect } from '../../fixtures/electron.mjs';
import { seleziona } from '../../helpers/selezione.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const TESTO = [
  '## Orari della [biblioteca](https://b.test/orari-biblioteca)',
  '',
  'Ne parla la [guida ufficiale](https://guida.test/guida-ufficiale-e-poi) e poi anche il **forum** di `rete locale`, vedi https://nudo.test/pagina_uno per il resto. 😀 Fine.',
  '',
  '- primo punto con [un link](https://x.test/primo) dentro',
  '- secondo punto con {{DNS|La rubrica di internet, che traduce i nomi}} spiegato',
  '- terzo [punto](https://x.test/terzo)',
  '',
  '1. treno delle 9',
  '2. il [treno](https://y.test/treno) delle 9',
  '',
  '> citazione con [fonte](https://z.test/f) e coda',
  '',
  'Ultima riga con [Roma](https://r.test/Roma), [Milano](https://r.test/Milano) e [Torino](https://r.test/Torino).',
].join('\n');

async function prepara(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__chiamate = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      const chat = !!messages[0] && messages[0].role === 'system' && String(messages[0].content || '').startsWith(C.PROMPTS.filoChatStatic());
      if (!chat) return { ...base, text: '{}', toolCalls: [], finishReason: 'stop' };
      globalThis.__chiamate.push(JSON.parse(JSON.stringify(messages)));
      try { onDelta && onDelta('Capito.'); } catch (_) {}
      return { ...base, text: 'Capito.', toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  });
}
const piano = (s) => String(s).replace(/\s+/g, ' ').trim();
const compatto = (s) => String(s).replace(/[\s•]+/g, '').replace(/(^|\n)\d+\. /g, '');
const selezionato = (p) => p.evaluate(() => getSelection().toString());
const ultima = (app) => app.evaluate(() => {
  const m = globalThis.__chiamate.at(-1).at(-1);
  return typeof m.content === 'string' ? m.content : m.content.filter((p) => p.type === 'text').map((p) => p.text).join('\n');
});
async function apri(openTab) {
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeEditable({ timeout: 15_000 });
  return home;
}

const PASSI = [
  'la guida ufficiale e poi', 'guida ufficiale', 'uida uffic', 'ciale e poi anche il forum di rete', 'rete locale, vedi https://nudo.test/pagina_uno per il',
  'resto. 😀 Fine.', 'Orari della biblioteca', 'un link dentro', 'con DNS spiegato', 'punto', 'il treno delle 9',
  'citazione con fonte e', 'Roma, Milano e Torino.', 'Milano', 'ne e poi anche',
];

test('r0 molti passi, uno alla volta e tutti insieme', async ({ app, openTab }) => {
  test.setTimeout(240_000);
  await prepara(app);
  await app.evaluate(async (_e, text) => {
    const ts = (s) => new Date(Date.now() - s * 1000).toISOString();
    await globalThis.SN_FILO_CHATS.append('c-molti', [{ role: 'user', text: 'chi?', ts: ts(60) }, { role: 'filo', text, ts: ts(50) }]);
  }, TESTO);
  const home = await apri(openTab);
  const risposta = home.locator('#bubbles > .dash-bubble-filo', { hasText: 'guida ufficiale' });
  await expect(risposta).toBeVisible({ timeout: 15_000 });
  const pezzi = home.locator('#citazione .dash-citazione-pezzo');
  const guai = [];
  // Passi a cavallo di righe, presi dal testo a schermo.
  const dom = await risposta.evaluate((el) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let s = '';
    for (let n = w.nextNode(); n; n = w.nextNode()) s += n.data; return s;
  });
  const tra = (x, y) => dom.slice(dom.indexOf(x), dom.indexOf(y) + y.length);
  const passi = [...PASSI.filter((p) => { if (!dom.includes(p)) { guai.push(`non a schermo: ${p}`); return false; } return true; }),
    tra('un link dentro', 'DNS'), tra('terzo punto', 'treno delle'), tra('biblioteca', 'guida')];
  for (const p of passi) {
    await seleziona(risposta, p);
    const visto = await selezionato(home);
    await risposta.hover();
    await risposta.getByRole('button', { name: 'Rispondi' }).click();
    const t = await pezzi.last().locator('.dash-citazione-testo').textContent();
    if (compatto(t) !== compatto(visto)) guai.push({ campo: t, visto });
    await home.evaluate(() => getSelection().removeAllRanges());
    await pezzi.last().locator('.dash-citazione-vai').click();
    await home.waitForTimeout(60);
    const s = await selezionato(home);
    if (piano(s) !== piano(visto)) guai.push({ clic: s, visto });
    await home.locator('#input').fill(`c-${p.slice(0, 6).trim()}`);
  }
  console.log('GUAI campo', JSON.stringify(guai, null, 1));
  await home.locator('#input').press('Enter');
  await expect(home.locator('#bubbles > .dash-bubble-filo', { hasText: 'Capito.' })).toBeVisible({ timeout: 20_000 });
  console.log('MODELLO', await ultima(app));
  await home.reload();
  const mia = home.locator('#bubbles > .dash-bubble-user', { hasText: 'c-la gui' });
  await expect(mia.locator('.dash-citata')).toHaveCount(passi.length, { timeout: 15_000 });
  const guai2 = [];
  for (let k = 0; k < passi.length; k++) {
    await seleziona(risposta, passi[k]);
    const visto = await selezionato(home);
    await home.evaluate(() => getSelection().removeAllRanges());
    const q = mia.locator('.dash-citata').nth(k);
    const t = await q.getAttribute('data-testo');
    if (compatto(t) !== compatto(visto)) guai2.push({ bolla: t, visto });
    await q.click();
    await home.waitForTimeout(60);
    const s = await selezionato(home);
    if (piano(s) !== piano(visto)) guai2.push({ clic: s, visto });
  }
  console.log('GUAI riaperta', JSON.stringify(guai2, null, 1));
  await home.screenshot({ path: 'tests/.shots/v2346-molti.png' });
  await mia.hover();
  await mia.getByRole('button', { name: 'Modifica' }).click();
  await expect(pezzi).toHaveCount(passi.length);
  console.log('MODIFICA', JSON.stringify(await pezzi.evaluateAll((l) => l.map((e) => [e.querySelector('.dash-citazione-testo').textContent, e.querySelector('textarea')?.value]))), await home.locator('#input').inputValue());
  expect([...guai, ...guai2]).toEqual([]);
});

test('r0 scambi dell’Editor e dell’Aiuto: passo con link, seconda risposta, tasto destro, messaggio dell’utente, mouse vero', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await prepara(app);
  await app.evaluate(async () => {
    const A = globalThis.SN_CONVERSAZIONI_APP;
    await A.annota({ app: 'editor', rif: 'doc1:aiuto', soggetto: 'Tesi', messaggi: [
      { role: 'user', text: 'come va il capitolo?' }, { role: 'filo', text: 'Il capitolo [sui licheni](https://l.test/licheni) va accorciato.' },
      { role: 'user', text: 'e poi il resto?' }, { role: 'filo', text: 'Il resto [regge bene](https://l.test/regge) e poi il capitolo **sui licheni** va accorciato.' }] });
    await A.annota({ app: 'aiuto', rif: 'p1', soggetto: 'Sito', dove: 'https://sito.test/', messaggi: [
      { role: 'user', text: 'dove clicco?' }, { role: 'filo', text: 'Premi su [Accedi](https://sito.test/accedi) in alto.\n\n- poi scegli **Profilo**\n- infine Esci' }] });
  });
  const home = await apri(openTab);
  const ed = home.locator('.dash-riga-app[data-app="editor"]');
  const ai = home.locator('.dash-riga-app[data-app="aiuto"]');
  await expect(ed).toBeVisible({ timeout: 15_000 });
  await ed.locator('.dash-riga-app-testa').click();
  await ai.locator('.dash-riga-app-testa').click();
  const pezzi = home.locator('#citazione .dash-citazione-pezzo');
  const casi = [
    [ed.locator('.dash-riga-app-msg-filo').nth(1), 'capitolo sui licheni va', 'uno'],
    [ed.locator('.dash-riga-app-msg-filo').nth(0), 'capitolo sui licheni va', 'due'],
    [ed.locator('.dash-riga-app-msg-user').nth(1), 'il resto', 'tre'],
    [ai.locator('.dash-riga-app-msg-filo'), 'su Accedi in alto', 'quattro'],
  ];
  for (const [m, p, c] of casi) {
    await seleziona(m, p);
    if (c === 'due') {
      const punto = await home.evaluate(() => { const r = getSelection().getRangeAt(0).getClientRects()[0]; return [r.x + r.width / 2, r.y + r.height / 2]; });
      await home.mouse.click(...punto, { button: 'right' });
      await menuDi(home).voce('Rispondi a questo passo').first().click();
    } else {
      await m.hover();
      await m.getByRole('button', { name: /Rispondi|Cita/ }).first().click();
    }
    await expect(pezzi.last().locator('.dash-citazione-testo')).toHaveText(p);
    await home.locator('#input').fill(c);
  }
  await home.locator('#input').press('Enter');
  await expect(home.locator('#bubbles > .dash-bubble-filo', { hasText: 'Capito.' })).toBeVisible({ timeout: 20_000 });
  console.log('MODELLO2', await ultima(app));
  const mia = home.locator('#bubbles > .dash-bubble-user', { hasText: 'quattro' });
  const prova = async () => {
    for (let k = 0; k < casi.length; k++) {
      await home.evaluate(() => getSelection().removeAllRanges());
      const q = mia.locator('.dash-citata').nth(k);
      await expect(q).toHaveAttribute('data-testo', casi[k][1], { timeout: 15_000 });
      await q.click();
      await expect.poll(async () => (await selezionato(home)).trim()).toBe(casi[k][1]);
      expect(await casi[k][0].evaluate((el) => el.contains(getSelection().anchorNode))).toBe(true);
    }
  };
  await prova();
  await home.screenshot({ path: 'tests/.shots/v2346-scambi.png' });
  await home.reload();
  await prova();
});

test('r0 selezione col mouse, citazione salvata monca prima, e riga lontana', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await prepara(app);
  await app.evaluate(async () => {
    const ts = (s) => new Date(Date.now() - s * 1000).toISOString();
    const text = 'Ne parla la [guida ufficiale](https://guida.test/x) e poi anche il forum.';
    await globalThis.SN_CONVERSAZIONI_APP.annota({ app: 'editor', rif: 'doc1:aiuto', soggetto: 'Tesi', messaggi: [{ role: 'user', text: 'come va?' }, { role: 'filo', text: 'Il capitolo [sui licheni](https://l.test/licheni) va accorciato.' }] });
    const ed = (await globalThis.SN_IL_FILO.chats()).find((c) => c.app === 'editor');
    const msgs = [{ role: 'user', text: 'chi?', ts: ts(-1) }, { role: 'filo', text, ts: ts(-2) },
      { role: 'user', text: 'vecchia', ts: ts(-3), rispostaA: { chat: 'c-v', i: 1, da: 9, a: 28 } }];
    for (let k = 0; k < 120; k++) msgs.push({ role: k % 2 ? 'user' : 'filo', text: `messaggio ${k} `.repeat(12), ts: ts(-4 - k) });
    msgs.push({ role: 'filo', text: 'penultima', ts: ts(-200) });
    msgs.push({ role: 'user', text: 'lontana', ts: ts(-201), rispostaA: { chat: ed.id, i: 1, da: 3, a: 54 } });
    msgs.push({ role: 'filo', text: 'Ne parla la [guida nuova](https://guida.test/x) e poi anche il forum.', ts: ts(-202) });
    await globalThis.SN_FILO_CHATS.append('c-v', msgs);
  });
  const home = await apri(openTab);
  const mia = home.locator('#bubbles > .dash-bubble-user', { hasText: 'lontana' });
  await expect(mia).toBeVisible({ timeout: 15_000 });
  console.log('LONTANA', await mia.locator('.dash-citata').getAttribute('data-testo'));
  // Col mouse vero, da prima a dopo il link.
  const ris = home.locator('#bubbles > .dash-bubble-filo', { hasText: 'guida nuova' });
  await ris.scrollIntoViewIfNeeded();
  await seleziona(ris, 'la guida nuova e poi');
  const [x1, x2, y] = await home.evaluate(() => { const r = [...getSelection().getRangeAt(0).getClientRects()]; getSelection().removeAllRanges(); return [r[0].left + 1, r.at(-1).right - 1, r[0].top + r[0].height / 2]; });
  await home.mouse.move(x1, y); await home.mouse.down(); await home.mouse.move((x1 + x2) / 2, y); await home.mouse.move(x2, y); await home.mouse.up();
  expect((await selezionato(home)).trim()).toBe('la guida nuova e poi');
  await ris.getByRole('button', { name: 'Rispondi' }).click();
  await expect(home.locator('#citazione .dash-citazione-testo')).toHaveText('la guida nuova e poi');
  await home.screenshot({ path: 'tests/.shots/v2346-mouse.png' });
  const t0 = Date.now();
  await mia.locator('.dash-citata').click();
  await expect.poll(async () => (await selezionato(home)).trim(), { timeout: 15_000 }).toContain('sui licheni va');
  console.log('LONTANA selezione', await selezionato(home), Date.now() - t0, 'ms');
  await home.screenshot({ path: 'tests/.shots/v2346-lontana.png' });
  const v = home.locator('#bubbles > .dash-bubble-user', { hasText: 'vecchia' });
  if (await v.count()) {
    console.log('VECCHIA', await v.locator('.dash-citata').getAttribute('data-testo'));
    await v.locator('.dash-citata').click();
    await home.waitForTimeout(300);
    console.log('VECCHIA selezione', await selezionato(home));
  } else console.log('VECCHIA non caricata');
});
