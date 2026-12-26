// Esplorazione del giro 4 di #1103: tutte le righe del diario, viste e misurate. Si cancella.
import { test, expect } from '../../fixtures/electron.mjs';
import { chiedi, home, modelloFinto, ripristina } from '../../helpers/chatFinta.mjs';

const SHOT = 'tests/.shots/g4';

const VARI = [
  { type: 'NAVIGA', _executed: false, _output: { blocked: 'segreto', frase: 'fermato: porterebbe fuori un segreto' } },
  { type: 'TIMER', secondi: 300, etichetta: '🎉 Pasta <b>x</b>', _executed: true },
  { type: 'TIMER', _executed: false, _output: { error: 'x' } },
  { type: 'IMPOSTA_GESTIONE', _executed: true, _cambi: [{ frase: 'Limite settimanale: 11 $ → 15 $' }], _output: {} },
  { type: 'LEGGI_GESTIONE', _executed: true, _output: {} },
  { type: 'INVIA_FEEDBACK', testo: 'x', _executed: false, _confirm: { text: 'Inviare?' } },
  { type: 'RIMETTI_FILE', _executed: true, _output: { rimessi: [{ nome: 'a.txt' }] } },
  { type: 'LEZIONE_IMPARATA', _executed: true, _output: { imparato: { text: 'gli piace la pasta' } } },
  { type: 'SALVA_APPUNTO', testo: 'parola '.repeat(60), contesto: 'c'.repeat(200), _executed: true, _output: {} },
];

test('tutte le righe', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  const rotte = await page.evaluate((vari) => {
    const A = window.SN_DASH_ATTIVITA; const R = window.SN_RIGHE_ATTIVITA;
    const box = document.createElement('div');
    box.id = 'g4'; box.style.cssText = 'position:fixed;inset:0;z-index:9999;overflow:auto;background:var(--dash-paper,#fff);columns:3;padding:12px';
    document.body.appendChild(box);
    const out = [];
    const metti = (a, nome) => {
      const r = R.rigaArchivio(a) || R.riga(a);
      if (!r) { out.push(`${nome}: niente riga`); return; }
      const el = A.perLeConferme.riga(r.icona, r.parti || r.text, null, r.title || '');
      box.appendChild(el);
      const ic = el.children[0].getBoundingClientRect(); const tx = el.children[1].getBoundingClientRect();
      const prima = document.createRange(); prima.selectNodeContents(el.children[1]);
      const riga1 = prima.getClientRects()[0] || tx;
      const scarto = Math.round(((ic.top + ic.height / 2) - (riga1.top + riga1.height / 2)) * 10) / 10;
      if (Math.abs(scarto) > 2) out.push(`${nome}: scarto ${scarto}`);
      if (!el.querySelector('svg')) out.push(`${nome}: senza disegno`);
      if (el.children[0].dataset.icona === 'filoLogo') out.push(`${nome}: ripiego`);
      if (/\p{Extended_Pictographic}/u.test(r.text) && !/🎉/u.test(r.text)) out.push(`${nome}: emoji in ${r.text}`);
      if (el.querySelector('b')) out.push(`${nome}: markup`);
    };
    for (const a of vari) metti(a, `vari-${a.type}`);
    for (const t of Object.keys(window.SN_ACTION_LEVELS.REGISTRY)) {
      metti({ type: t, _executed: true, _output: {} }, t);
    }
    for (const t of ['WIFI', 'BLUETOOTH', 'IMPOSTA_WIFI', 'IMPOSTA_BLUETOOTH', 'SISTEMA']) {
      for (const o of [{ elenco: [] }, { nuovi: [1, 2] }, { acceso: true }, { dispositivo: 'Cuffie', collegato: true }]) {
        const r = R.rigaArchivio({ type: t, _executed: true, _output: o });
        if (r) metti({ type: t, _executed: true, _output: o }, `${t}-${Object.keys(o)[0]}`);
      }
    }
    return out;
  }, VARI);
  console.log(JSON.stringify(rotte, null, 1));
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => window.SN_PAGE_BOOTSTRAP.applyTheme(t), tema);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOT}-righe-${tema}.png` });
  }
});

test('giro vero, riaperto', async ({ app }) => {
  test.setTimeout(120_000);
  await modelloFinto(app, [
    { toolCalls: [
      { id: 'i1', name: 'TIMER', arguments: '{"secondi":300,"etichetta":"Pasta"}' },
      { id: 'i3', name: 'SALVA_APPUNTO', arguments: '{"testo":"comprare il latte","contesto":"spesa"}' },
      { id: 'i4', name: 'LEGGI_DOCUMENTO', arguments: '{"id":"non-esiste"}' },
    ] },
    { text: 'Fatto tutto.', ritardoMs: 1500 },
  ]);
  const page = await home(app);
  await chiedi(page, 'timer e latte');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${SHOT}-viva.png` });
  await expect(page.locator('.dash-bubble').last()).toContainText('Fatto tutto.', { timeout: 15_000 });
  await page.waitForTimeout(800);
  await page.reload();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${SHOT}-dopo-ricarica.png` });
  await ripristina(app);
});

test('tre superfici, una misura', async ({ app, openTab }) => {
  const page = await home(app);
  const dl = await openTab('filo://downloads/downloads.html');
  const v = [0, 1, 1023, 1024, 1536, 1048576 * 1.25, 1073741824 * 1.5, null, undefined, NaN];
  const f = (l) => l.map((n) => { try { return window.SN_SCARICAMENTI_AVANZAMENTO.peso(n); } catch (e) { return `ROTTO ${e.message}`; } });
  console.log(JSON.stringify(await page.evaluate(f, v)), JSON.stringify(await dl.evaluate(f, v)));
});
