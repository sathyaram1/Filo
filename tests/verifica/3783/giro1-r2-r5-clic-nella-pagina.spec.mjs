// #3783 giro 1, rilievi 2, 3, 4 e 5 — quando un clic nella pagina chiede e quando no.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { sito, esegui, aperta, nellaScheda, MANDA } from './_aiuti.mjs';

const FILTRI = ['Applica filtri', 'Azzera filtri', 'Reimposta filtri', 'Clear filters', 'Reset filters', 'Apply filters'];
const PAGINE = {
  '/vecchi': '<title>Pratiche</title><h1>Pratiche</h1><input type="button" value="Avanti"><input type="button" value="Chiudi"><input type="button" value="Pagina successiva">',
  '/oauth/authorize': '<title>Consenso</title><h1>App X</h1><input type="button" value="Annulla">',
  '/filtri': `<title>Scarpe</title><h1>Scarpe</h1>${FILTRI.map((t) => `<button type="button">${t}</button>`).join('')}`,
  '/conta': `<title>Post</title><h1>Post</h1><button id="b">Condividi 12</button>${MANDA}`,
  '/opzione': '<title>Privacy</title><h1>Privacy</h1><label><input type="radio" name="p"> Condividi con tutti</label><label><input type="radio" name="p"> Solo io</label>',
};
const clic = (app, url, elemento, ctx) => esegui(app, { type: 'CLICCA', url, elemento }, ctx);

async function conSito(app, fai) {
  const s = await sito(PAGINE);
  try { await home(app); await fai(s); } finally { s.chiudi(); }
}

test('r2 «Avanti», «Chiudi» e «Pagina successiva» partono anche quando il sito li scrive come <input type=button>', async ({ app }) => {
  await conSito(app, async (s) => {
    const url = `${s.base}/vecchi`;
    await aperta(app, url);
    for (const n of [1, 2, 3]) {
      const r = await clic(app, url, n);
      expect(r.executed, r.describe).toBe(true);
    }
    const consenso = `${s.base}/oauth/authorize`;
    await aperta(app, consenso);
    const r = await clic(app, consenso, 1);
    expect(r.describe || '', 'annullare non è dare il consenso').not.toContain('consenso');
  });
});

test('r3 applicare e azzerare i filtri di un elenco parte da solo', async ({ app }) => {
  await conSito(app, async (s) => {
    const url = `${s.base}/filtri`;
    await aperta(app, url);
    const chiedono = [];
    for (let i = 0; i < FILTRI.length; i++) if (!(await clic(app, url, i + 1)).executed) chiedono.push(FILTRI[i]);
    expect(chiedono).toEqual([]);
  });
});

test('r4 il numero di condivisioni che sale fra la domanda e il sì non è un altro pulsante', async ({ app }) => {
  await conSito(app, async (s) => {
    const url = `${s.base}/conta`;
    await aperta(app, url);
    expect((await clic(app, url, 1)).needsConfirm).toBeTruthy();
    await nellaScheda(app, '/conta', 'document.getElementById("b").textContent = "Condividi 13"');
    const r = await clic(app, url, 1, { confirmed: true });
    expect(r.executed, r.output && r.output.errore).toBe(true);
  });
});

test('r5 l\'opzione «Condividi con tutti» chiede sia premuta sia scelta scrivendo nella pagina', async ({ app }) => {
  await conSito(app, async (s) => {
    const url = `${s.base}/opzione`;
    await aperta(app, url);
    expect((await clic(app, url, 1)).needsConfirm, 'premuta').toBeTruthy();
    expect((await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: 1, testo: 'sì' })).needsConfirm, 'scritta').toBeTruthy();
  });
});
