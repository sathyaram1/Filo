// Giro 5 di #4296: cosa torna e cosa no, una pagina per caso, anche dopo due riavvii senza aprirla.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { mp4DiSilenzio } from '../../helpers/mp4Finto.mjs';
import { createServer } from 'node:http';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const impedimento = (app) => app.evaluate(async (_e, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false }, { ultimo: true });
  return r ? r.codice : null;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));
const lancia = (dati, inPiu = []) => electron.launch({
  args: [...argomentiScala, '.', ...inPiu], cwd: ROOT, env: { ...process.env, FILO_USER_DATA: dati, NODE_ENV: 'test' },
});
const chiudiBene = (app) => app.evaluate(async (_e, f) => {
  await globalThis.SN_STORAGE.setRaw(globalThis.SN_CONST.STORAGE_KEYS.ULTIMO_AGGIORNAMENTO, { versione: '0.0.1' });
  return process.mainModule.require(f).chiudiBene(process.mainModule.require('electron').app.getVersion());
}, join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js'));
const dice = (...x) => console.log('ESITO |', ...x);

const T = 'una frase scritta a mano, lunga abbastanza';
const scrivi = (sel, testo = T) => async (p) => { await p.locator(sel).click(); await p.keyboard.type(testo); };
const val = (sel) => (p) => p.locator(sel).evaluate((n) => (n.value !== undefined ? n.value : n.innerHTML));
const mp4 = mp4DiSilenzio(60);
const casuale = () => Math.random().toString(36).slice(2, 9);
const CASI = {
  precompilato: { html: () => '<textarea id="x">Testo del sito</textarea>', fai: async (p) => { await p.locator('#x').click(); await p.keyboard.press('Control+End'); await p.keyboard.type(` ${T}`); }, leggi: val('#x') },
  grassetto: { html: () => '<div id="x" contenteditable style="width:400px;height:100px"></div>', fai: async (p) => { await p.locator('#x').click(); await p.keyboard.type('Una frase normale e '); await p.keyboard.press('Control+b'); await p.keyboard.type('una in grassetto'); }, leggi: val('#x') },
  email: { html: () => '<input id="x" type="email" name="email">', fai: scrivi('#x', 'maria.rossi@example.com'), leggi: val('#x') },
  telefono: { html: () => '<input id="x" type="tel" name="tel">', fai: scrivi('#x', '3331234567'), leggi: val('#x') },
  numero: { html: () => '<input id="x" type="number" name="qta">', fai: scrivi('#x', '12345'), leggi: val('#x') },
  corto: { html: () => '<input id="x" name="nome">', fai: scrivi('#x', 'Ada'), leggi: val('#x') },
  carta: { html: () => '<input id="x" name="cc" autocomplete="cc-number">', fai: scrivi('#x', '4242424242424242'), leggi: val('#x') },
  idcasuali: { html: () => `<p>Commento</p><textarea id="r${casuale()}" name="n${casuale()}"></textarea><p>Note</p><textarea id="r${casuale()}" name="n${casuale()}"></textarea>`, fai: async (p) => { await p.locator('textarea').nth(1).click(); await p.keyboard.type(T); }, leggi: (p) => p.evaluate(() => [...document.querySelectorAll('textarea')].map((n) => n.value).join('|')) },
  tardi: { html: () => '<div id="d"></div><script>setTimeout(()=>{d.innerHTML="<textarea id=x></textarea>"},6000)</script>', fai: async (p) => { await p.locator('#x').waitFor({ timeout: 15000 }); await scrivi('#x')(p); }, leggi: async (p) => { await p.locator('#x').waitFor({ timeout: 15000 }); await p.waitForTimeout(2000); return val('#x')(p); } },
  svuotato: { html: () => '<textarea id="x"></textarea><script>setTimeout(()=>{if(!x.matches(":focus"))x.value=""},1500)</script>', fai: async (p) => { await p.waitForTimeout(2000); await scrivi('#x')(p); }, leggi: async (p) => { await p.waitForTimeout(2500); return val('#x')(p); } },
  ombra: { html: () => '<div id="h"></div><script>h.attachShadow({mode:"open"}).innerHTML="<textarea id=x></textarea>"</script>', fai: scrivi('#x'), leggi: val('#x') },
  ombrachiusa: { html: () => '<div id="h"></div><script>window.rr=h.attachShadow({mode:"closed"});rr.innerHTML="<textarea id=x></textarea>"</script>', fai: async (p) => { await p.locator('#h').click({ position: { x: 20, y: 10 } }); await p.keyboard.type(T); }, leggi: (p) => p.evaluate(() => window.rr.querySelector('textarea').value) },
  riquadro: { html: () => '<iframe src="/dentro" width="500" height="200"></iframe>', fai: async (p) => { await p.frameLocator('iframe').locator('#x').click(); await p.keyboard.type(T); }, leggi: (p) => p.frameLocator('iframe').locator('#x').inputValue() },
  rispondi: { html: () => '<button id="b" onclick="d.innerHTML=\'<textarea id=x></textarea>\'">Rispondi</button><div id="d"></div>', fai: async (p) => { await p.locator('#b').click(); await scrivi('#x')(p); }, leggi: async (p) => { const n = await p.locator('#x').count(); if (!n) return 'NESSUN CAMPO'; return val('#x')(p); } },
  vista: { html: () => '<div id="q"><textarea id="x"></textarea></div>', fai: async (p) => { await scrivi('#x')(p); await p.waitForTimeout(1200); await p.evaluate(() => { history.pushState(null, '', '#altra'); document.getElementById('q').innerHTML = 'altra'; }); }, leggi: (p) => p.evaluate(() => document.body.innerText) },
  lungo: { html: () => '<textarea id="x"></textarea>', fai: async (p, app) => { await app.evaluate(({ clipboard }) => clipboard.writeText('parola '.repeat(30000))); await p.locator('#x').click(); await p.keyboard.press('Control+v'); }, leggi: async (p) => String((await val('#x')(p)).length) },
  campomaschera: { html: () => '<input id="x" name="iban"><script>x.oninput=()=>{x.value=x.value.replace(/\\s/g,"").replace(/(.{4})/g,"$1 ").trim()}</script>', fai: scrivi('#x', 'IT60X0542811101000000123456'), leggi: val('#x') },
  // secondo giro di casi
  precompinput: { html: () => '<form><label>Titolo <input id="x" name="titolo" value="Vendo bici"></label><button>Salva</button></form>', fai: async (p) => { await p.locator('#x').click(); await p.keyboard.press('End'); await p.keyboard.type(' da corsa, usata poco, 250 euro'); }, leggi: val('#x') },
  precompeditor: { html: () => '<div id="x" contenteditable style="width:400px;height:100px"><p>Il mio commento di ieri.</p></div>', fai: async (p) => { await p.locator('#x').click(); await p.keyboard.press('Control+End'); await p.keyboard.type(' E una frase aggiunta oggi, lunga'); }, leggi: (p) => p.locator('#x').innerText() },
  dueeditor: { html: () => '<div class="e" contenteditable style="width:400px;height:60px;border:1px solid"></div><div class="e" contenteditable style="width:400px;height:60px;border:1px solid"></div>', fai: async (p) => { await p.locator('.e').nth(0).click(); await p.keyboard.type('Primo testo lungo a mano'); await p.locator('.e').nth(1).click(); await p.keyboard.type('Secondo testo lungo a mano'); }, leggi: (p) => p.evaluate(() => [...document.querySelectorAll('.e')].map((n) => n.innerText).join('|')) },
  unocasuale: { html: () => `<textarea id="r${casuale()}" name="n${casuale()}"></textarea>`, fai: scrivi('textarea'), leggi: val('textarea') },
  idreact: { html: () => `<label for="a${casuale()}">Commento</label><textarea class="c${casuale()}"></textarea><label>Note <textarea class="c${casuale()}"></textarea></label>`, fai: async (p) => { await p.locator('textarea').nth(1).click(); await p.keyboard.type(T); }, leggi: (p) => p.evaluate(() => [...document.querySelectorAll('textarea')].map((n) => n.value).join('|')) },
  datitardi: { html: () => '<form><input id="x" name="titolo"></form><script>setTimeout(()=>{x.value="Vendo bici"},1500)</script>', fai: async (p) => { await p.waitForTimeout(2000); await p.locator('#x').click(); await p.keyboard.press('End'); await p.keyboard.type(' da corsa, usata poco'); }, leggi: async (p) => { await p.waitForTimeout(3000); return val('#x')(p); } },
  videofermo: { html: () => '<video id="v" src="/film.mp4" controls width="300"></video>', fai: async (p) => { await p.evaluate(async () => { await v.play(); v.currentTime = 20; await new Promise((r) => setTimeout(r, 600)); v.pause(); }); }, leggi: async (p) => { await p.waitForTimeout(2500); return p.evaluate(() => `${Math.round(v.currentTime)} fermo=${v.paused}`); } },
  videoautomatico: { html: () => '<video id="v" src="/film.mp4" autoplay controls width="300"></video>', fai: async (p) => { await p.evaluate(async () => { await v.play(); v.currentTime = 30; await new Promise((r) => setTimeout(r, 600)); v.pause(); }); }, leggi: async (p) => { await p.waitForTimeout(3000); return p.evaluate(() => `${Math.round(v.currentTime)} fermo=${v.paused}`); } },
  videoscript: { html: () => '<div id="d"></div><script>setTimeout(()=>{window.v=document.createElement("video");v.src="/film.mp4";v.width=300;d.append(v);v.play().catch(()=>{})},1500)</script>', fai: async (p) => { await p.waitForFunction(() => window.v && !window.v.paused, null, { timeout: 8000 }).catch(() => p.evaluate(() => window.v.play())); await p.evaluate(async () => { v.currentTime = 25; await new Promise((r) => setTimeout(r, 600)); v.pause(); }); }, leggi: async (p) => { await p.waitForTimeout(5000); return p.evaluate(() => `${Math.round(v.currentTime)} fermo=${v.paused}`); } },
  audiostaccato: { html: () => '<button id="b">musica</button><script>window.v=new Audio("/film.mp4");b.onclick=()=>v.play()</script>', fai: async (p) => { await p.locator('#b').click(); await p.evaluate(async () => { v.currentTime = 25; await new Promise((r) => setTimeout(r, 600)); v.pause(); }); }, leggi: async (p) => { await p.waitForTimeout(1500); return p.evaluate(() => `${Math.round(v.currentTime)} fermo=${v.paused}`); } },
};

const schede = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.map((s) => ({ id: s.id, url: s.url, titolo: s.title })));
const attiva = (app, id) => app.evaluate(({ BrowserWindow }, x) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(x), id);

test('r1 cosa torna dopo uno e due riavvii', async () => {
  test.setTimeout(900_000);
  const sito = createServer((q, r) => {
    if (q.url.startsWith('/film.mp4')) {
      const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
      const da = m ? +m[1] : 0; const a = m && m[2] ? +m[2] : mp4.length - 1;
      r.writeHead(m ? 206 : 200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': a - da + 1, ...(m ? { 'content-range': `bytes ${da}-${a}/${mp4.length}` } : {}) });
      r.end(mp4.subarray(da, a + 1)); return;
    }
    r.setHeader('content-type', 'text/html; charset=utf-8');
    if (q.url === '/dentro') { r.end('<title>d</title><textarea id="x"></textarea>'); return; }
    const k = q.url.slice(1).split(/[?#]/)[0];
    r.end(`<!doctype html><title>${k}</title>${CASI[k] ? CASI[k].html() : ''}`);
  });
  await new Promise((r) => sito.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${sito.address().port}/`;
  const quali = (process.env.CASI || Object.keys(CASI).join(',')).split(',');
  const dati = cartellaTemporanea('filo-g5-');
  let app = await lancia(dati);
  const pagina = async (u) => { let p = null; await expect.poll(() => { p = app.windows().find((w) => w.url().split('#')[0] === u); return !!p; }, { timeout: 20_000 }).toBe(true); return p; };
  const valori = {};
  try {
    const shell = await primaFinestra(app);
    const casa = (await schede(app))[0];
    const tieni = [];
    for (const k of quali) {
      await shell.evaluate((x) => window.filoShell.tabs.open(x), base + k);
      const p = await pagina(base + k);
      await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
      await p.bringToFront();
      try { await CASI[k].fai(p, app); } catch (e) { dice(k, 'gesto fallito', e.message.slice(0, 200)); }
      await p.waitForTimeout(1500);
      valori[k] = await CASI[k].leggi(p).catch((e) => `errore ${e.message.slice(0, 80)}`);
      const i = await impedimento(app);
      dice(k, '| impedimento', i, '| valore', String(valori[k]).slice(0, 90));
      if (i) {
        await app.evaluate(({ BrowserWindow }, u) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; t.closeTab(t.tabs.find((s) => s.url.split('#')[0] === u).id); }, base + k);
      } else tieni.push(k);
    }
    await attiva(app, casa.id);
    for (let giro = 1; giro <= (+process.env.GIRI || 2); giro++) {
      expect(await chiudiBene(app)).toBe(true);
      await chiudiApp(app);
      app = await lancia(dati, ['--updated']);
      await primaFinestra(app);
      await new Promise((r) => setTimeout(r, 4000));
      if (process.env.VIDEO) dice(JSON.stringify(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.map((t) => [t.url.slice(-16), t.restoreVideo]))));
      dice('riavvio', giro, 'schede', (await schede(app)).length, 'impedimento', await impedimento(app));
    }
    for (const k of tieni) {
      const s = (await schede(app)).find((x) => x.url.split('#')[0] === base + k);
      if (!s) { dice(k, 'SCHEDA SPARITA'); continue; }
      await attiva(app, s.id);
      const p = await pagina(base + k);
      await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1').catch(() => {});
      await p.waitForTimeout(1500);
      await p.screenshot({ path: join(ROOT, 'tests', '.shots', `g5-${k}.png`) }).catch(() => {});
      const v = await CASI[k].leggi(p).catch((e) => `errore ${e.message.slice(0, 80)}`);
      dice(v === valori[k] ? 'UGUALE  ' : 'DIVERSO ', k, '|', String(v).slice(0, 120), v === valori[k] ? '' : `| prima ${String(valori[k]).slice(0, 120)}`);
    }
  } finally { await chiudiApp(app); sito.closeAllConnections(); sito.close(); }
});
