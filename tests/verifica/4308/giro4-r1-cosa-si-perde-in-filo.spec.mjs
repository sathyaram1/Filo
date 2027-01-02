// #4308, giro 4 — ciò che in Filo si perde spegnendo il PC: l'aggiornamento di Filo lo riconosce e aspetta, il riavvio no.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';
import { windowsFinto, fermoDaDueOre, pc } from './finto.mjs';

const elenco = (app) => app.evaluate(async () => {
  const R = globalThis.SN_RIAVVIO_PC_MAIN;
  R.imposta({ riavvia: async () => false });
  await R.chiedi({ da: 'carta', conferma: true });
  const r = R.vista().righe.map((x) => x.testo);
  await R.lascia();
  return r;
});
const sito = async (rispondi, fn) => {
  const s = createServer(rispondi);
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try { await fn(`http://127.0.0.1:${s.address().port}/`); } finally { s.closeAllConnections(); s.close(); }
};
async function esito(app) {
  const righe = await elenco(app);
  const r = await fermoDaDueOre(app);
  console.log(JSON.stringify({ titolo: test.info().title, righe, ...r }));
  return { righe, riavvii: r.riavvii };
}
const protetto = (e) => { expect.soft(e.righe.length, 'l’elenco di «Riavvia adesso» lo dice').toBeGreaterThan(0); expect(e.riavvii, 'da solo non riavvia').toBe(0); };
test.beforeEach(async ({ app }) => { await homeIntera(app); await home(app); await windowsFinto(app); });

test('r1 controllo: senza niente da perdere l’elenco è vuoto e riavvia', async ({ app }) => {
  expect(await esito(app)).toEqual({ righe: [], riavvii: 1 });
});

test('r1 un file che una scheda sta mandando a un sito', async ({ app, openTab }) => {
  await sito((q, r) => {
    r.setHeader('content-type', 'text/html');
    if (q.method !== 'POST') { r.end('<title>Consegna al cliente</title><p>carica</p>'); return; }
    q.once('data', () => q.pause());
  }, async (url) => {
    const p = await openTab(url);
    await p.evaluate(() => { fetch('/file', { method: 'POST', body: new Blob([new Uint8Array(30e6)]) }).catch(() => {}); });
    await p.waitForTimeout(1500);
    protetto(await esito(app));
  });
});

test('r1 uno scaricamento in pausa', async ({ app, openTab, testServer }) => {
  await sito((q, r) => {
    r.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="grande.bin"', 'content-length': '200000' });
    r.write(Buffer.alloc(100_000));
  }, async (url) => {
    const p = await testServer.openReady(openTab, `<title>Sito</title><a id="a" href="${url}grande.bin">Scarica</a>`);
    await p.locator('#a').click();
    await p.waitForTimeout(1500);
    const stato = await app.evaluate(async () => { const rq = process.mainModule.require; const D = rq(rq('node:path').join(process.cwd(), 'src/main/services/downloads.js')); const r = D.elenco('')[0] || D.elenco()[0]; if (r) await D.pause(r.id, ''); return [!!r, D.scaricaInCorso(), D.nonFiniti()]; });
    console.log('scaricamento', stato);
    protetto(await esito(app));
  });
});

test('r1 un disegno che la pagina dice non salvato', async ({ app, openTab, testServer }) => {
  const p = await testServer.openReady(openTab, '<title>Disegno</title><div id="x">Disegna</div><script>x.onclick=()=>{onbeforeunload=()=>"Perderai il disegno"}</script>');
  await p.locator('#x').click();
  await p.waitForTimeout(1500);
  protetto(await esito(app));
});

const MODULO = (campo) => `<title>Modulo</title><form>${campo}<button id="invia">Invia</button></form>`;
for (const [cosa, html, gesto] of [
  ['una data', MODULO('<input type="date" id="x">'), async (p) => { await p.locator('#x').focus(); await p.keyboard.type('02031990'); }],
  ['una sola risposta di un questionario', MODULO('<label><input type="radio" name="r" id="x">Sì</label><label><input type="radio" name="r">No</label>'), (p) => p.locator('#x').click()],
  ['una voce di una tendina', MODULO('<select id="x"><option>Scegli<option>Roma</select>'), async (p) => { await p.locator('#x').focus(); await p.keyboard.press('ArrowDown'); }],
  ['un file scelto', MODULO('<input type="file" id="x">'), (p) => p.locator('#x').setInputFiles({ name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })],
  ['una firma', MODULO('<canvas id="x" width="300" height="100"></canvas>'), async (p) => { const b = await p.locator('#x').boundingBox(); await p.mouse.move(b.x + 10, b.y + 8); await p.mouse.down(); await p.mouse.move(b.x + 110, b.y + 48, { steps: 8 }); await p.mouse.up(); }],
  ['un testo in un editor della pagina', '<title>Annuncio</title><div id="x" contenteditable style="width:400px;height:60px"><p>Il commento di ieri.</p></div>', async (p) => { await p.locator('#x').click(); await p.keyboard.press('ControlOrMeta+End'); await p.keyboard.type(' E una frase nuova.'); }],
]) {
  test(`r1 un modulo a metà: ${cosa}`, async ({ app, openTab, testServer }) => {
    const p = await testServer.openReady(openTab, html);
    await gesto(p);
    await p.waitForTimeout(1500);
    protetto(await esito(app));
  });
}

test('r1 la ricevuta di un invio, che dal suo indirizzo non si riapre', async ({ app, openTab }) => {
  await sito((q, r) => {
    r.setHeader('content-type', 'text/html');
    if (q.method === 'POST') { q.resume(); q.on('end', () => r.end('<title>Ricevuta</title><h1>Pratica 12345 ricevuta</h1>')); return; }
    r.end('<title>Sito</title><form method="post" action="/ricevuta"><input name="a"><button id="invia">Invia</button></form>');
  }, async (url) => {
    const p = await openTab(url);
    await p.locator('#invia').click();
    await p.waitForTimeout(1500);
    protetto(await esito(app));
  });
});

test('r1 una domanda a metà nell’Aiuto di una scheda', async ({ app, shell, openTab, testServer }) => {
  const p = await testServer.openReady(openTab, '<title>Con Aiuto</title><p>Una pagina</p>');
  await shell.evaluate(async () => window.filoShell.tabs.help((await window.filoShell.tabs.snapshot()).activeId));
  const aiuto = await paginaDellAiuto(app, p);
  await aiuto.locator('.sn-sidebar-input textarea').click();
  await aiuto.keyboard.type('una domanda lunga lasciata a metà');
  await p.waitForTimeout(1500);
  protetto(await esito(app));
});

test('r1 Filo sta rileggendo la giornata', async ({ app }) => {
  // La rilettura parte proprio a PC fermo: qui il modello non ha ancora risposto.
  const gira = await app.evaluate(async () => {
    const rq = process.mainModule.require;
    const Rif = rq(rq('node:path').join(process.cwd(), 'src/main/services/riflessione.js'));
    Rif.staRiflettendo = () => true;
    return Rif.staRiflettendo();
  });
  expect(gira).toBe(true);
  protetto(await esito(app));
});

test('r1 un lavoro di un modello ancora in corso fuori dalla chat', async ({ app }) => {
  await app.evaluate(() => {
    const rq = process.mainModule.require;
    const C = rq(rq('node:path').join(process.cwd(), 'src/main/services/chiamateInCorso.js'));
    C.segui(() => new Promise(() => {}))();
  });
  protetto(await esito(app));
});

test('r1 un comando lasciato acceso da Filo', async ({ app }) => {
  await app.evaluate(() => {
    const rq = process.mainModule.require;
    return rq(rq('node:path').join(process.cwd(), 'src/main/services/terminal.js')).runCommand('sleep 300 >/dev/null 2>&1 &', {});
  });
  protetto(await esito(app));
});
