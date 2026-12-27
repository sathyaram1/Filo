// Esplorazione del giro 9 (#1762).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { ferma, riempi, righe, salvate, tasto, mostrata } from '../../helpers/cassaforte.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';

const S = 'Gatto-Blu-47!';
const apri = async (openTab, a = '') => { const p = await openTab(`filo://password/password.html${a}`); await p.waitForSelector('body[data-pronto="1"]'); return p; };
const riga = (page, t) => page.locator('.pw-riga', { hasText: t });
const dentro = '<!doctype html><title>Dentro</title><h1>ok</h1>';

test('d chiusura di Filo con la password negli appunti', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna', password: S }] });
  const page = await apri(openTab);
  await riga(page, 'banca.example').click();
  await page.getByTitle('Copia').click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(S);
  const file = join(cartellaTemporanea('filo-appunti-'), 'x');
  await app.evaluate(({ clipboard, app: a }, f) => {
    const fs = process.getBuiltinModule('fs');
    for (const k of ['clear', 'writeText']) { const v = clipboard[k].bind(clipboard); clipboard[k] = (...r) => { fs.appendFileSync(f, `${k}:${r[0] || ''}\n`); return v(...r); }; }
    a.on('will-quit', () => fs.appendFileSync(f, 'chiuso\n'));
  }, file);
  await app.close();
  console.log('D', existsSync(file) ? readFileSync(file, 'utf8') : 'niente');
});

test('f ogni campo nel suo componente chiuso', async ({ app, avvisi, openTab, testServer }) => {
  await riempi(app, {});
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html(dentro);
  const html = `<!doctype html><title>x</title><body style="padding:40px"><script>
    customElements.define('x-campo', class extends HTMLElement { static formAssociated = true; constructor(){ super(); this.i=this.attachInternals(); const r=this.attachShadow({mode:'open'}); r.innerHTML='<label>'+this.getAttribute('label')+' <input style="width:300px;height:30px" name="'+this.getAttribute('name')+'" type="'+this.getAttribute('type')+'"></label>'; this.f=r.querySelector('input'); this.f.addEventListener('input',()=>this.i.setFormValue(this.f.value)); this.f.addEventListener('keydown',(e)=>{ if(e.key==='Enter') this.i.form.requestSubmit(); }); } });
  </script><form onsubmit="setTimeout(()=>location.href='${poi}',50);return false"><p><x-campo label="Nome utente" name="username" type="text"></x-campo></p><p><x-campo label="Password" name="password" type="password"></x-campo></p><button>Entra</button></form>`;
  for (const [u, p] of [['anna', S], ['bruno', 'Altra-Cosa-9']]) {
    const page = await testServer.openReady(openTab, `${html}<!-- ${u} -->`);
    await page.locator('x-campo[name="username"] input').click(); await page.keyboard.type(u);
    await page.locator('x-campo[name="password"] input').click(); await page.keyboard.type(p);
    await page.keyboard.press('Enter');
    const v = await avvisi();
    const b = v.getByRole('button', { name: /^(Salva|Aggiorna)$/ }).last();
    await b.waitFor({ timeout: 20000 }).catch(() => {});
    console.log('F', u, (await spia.testi()).slice(-1));
    await b.click().catch(() => {});
    await page.waitForTimeout(700);
    console.log('F salvate', (await salvate(app)).accessi.map((x) => [x.utente, x.password]), 'cestino', (await salvate(app)).cestino.length);
  }
  const page = await testServer.openReady(openTab, `${html}<!-- poi -->`);
  await page.locator('x-campo[name="username"] input').click();
  await page.waitForTimeout(1500);
  console.log('F proposta su utente', await righe(app));
  await page.locator('x-campo[name="password"] input').click();
  await page.waitForTimeout(1500);
  console.log('F proposta su password', await righe(app));
});

test('g la finestra di accesso che si chiude da sola, e la scheda chiusa subito', async ({ app, avvisi, openTab, testServer }) => {
  await riempi(app, {});
  const spia = await spiaAvvisiDellaBarra(app);
  const login = testServer.html(`<!doctype html><title>Accedi</title><body style="padding:20px"><form onsubmit="setTimeout(()=>window.close(),900);return false"><input id="u" name="username"><input id="p" type="password" name="password"><button>Entra</button></form>`);
  const page = await testServer.openReady(openTab, `<!doctype html><title>Negozio</title><body style="padding:40px"><button id="b" onclick="window.open('${login}','login','popup,width=500,height=500')">Accedi</button>`);
  await page.click('#b');
  await expect.poll(() => app.windows().some((w) => w.url() === login), { timeout: 15000 }).toBe(true);
  const pop = app.windows().find((w) => w.url() === login);
  await pop.waitForSelector('#u');
  await pop.waitForTimeout(800);
  await pop.click('#u'); await pop.keyboard.type('anna');
  await pop.click('#p'); await pop.keyboard.type(S);
  await pop.keyboard.press('Enter');
  await page.waitForTimeout(8000);
  console.log('G chiusa', pop.isClosed(), 'avvisi', await spia.testi());
});

test('h dalla chat: spegnere e riaccendere', async ({ app }) => {
  const r = await app.evaluate(() => {
    const P = globalThis.SN_PREFERENCES;
    const nomi = Object.keys(P || {});
    const f = P && (P.resolve || P.risolvi || P.trova || P.interpreta);
    return { nomi, prova: f ? ['password', 'gestore di password', 'salva password', 'indirizzi', 'carte di credito'].map((k) => { try { const x = f(k, 'no'); return [k, x && (x.label || x.partial || x.errore || JSON.stringify(x).slice(0, 200))]; } catch (e) { return [k, String(e)]; } }) : null };
  });
  console.log('H', JSON.stringify(r).slice(0, 2500));
});
