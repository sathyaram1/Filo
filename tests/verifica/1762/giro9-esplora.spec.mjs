// Esplorazione del giro 9 (#1762).
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, righe, salvate } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';

const S = 'Gatto-Blu-47!';
const dentro = '<!doctype html><title>Dentro</title><h1>ok</h1>';

test('f ogni campo nel suo componente', async ({ app, avvisi, openTab, testServer }) => {
  await riempi(app, {});
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html(dentro);
  const html = `<!doctype html><title>x</title><body style="padding:40px"><script>
    customElements.define('x-campo', class extends HTMLElement { constructor(){ super(); this.attachShadow({mode:'open'}); } connectedCallback(){ const r=this.shadowRoot; r.innerHTML='<label>'+this.getAttribute('label')+' <input style="width:300px;height:30px" name="'+this.getAttribute('name')+'" type="'+this.getAttribute('type')+'"></label>'; } });
  </script><form onsubmit="setTimeout(()=>location.href='${poi}',50);return false"><p><x-campo label="Nome utente" name="username" type="text"></x-campo></p><p><x-campo label="Password" name="password" type="password"></x-campo></p><button>Entra</button></form>`;
  for (const [u, p] of [['anna', S], ['bruno', 'Altra-Cosa-9']]) {
    const page = await testServer.openReady(openTab, `${html}<!-- ${u} -->`);
    await page.locator('x-campo[name="username"] input').click(); await page.keyboard.type(u);
    await page.locator('x-campo[name="password"] input').click(); await page.keyboard.type(p);
    await page.click('button');
    await page.waitForTimeout(5000);
    console.log('F', u, page.url().slice(-20), JSON.stringify((await spia.testi()).slice(-1)));
    if ((await spia.testi()).length) {
      const v = await avvisi();
      await v.getByRole('button', { name: /^(Salva|Aggiorna)$/ }).last().click({ timeout: 5000 }).catch((e) => console.log(String(e).slice(0, 100)));
      await page.waitForTimeout(700);
    }
    const d = await salvate(app);
    console.log('F salvate', JSON.stringify(d.accessi.map((x) => [x.utente, x.password])), 'cestino', d.cestino.length);
  }
  const page = await testServer.openReady(openTab, `${html}<!-- poi -->`);
  await page.locator('x-campo[name="username"] input').click();
  await page.waitForTimeout(1500);
  console.log('F proposta su utente', JSON.stringify(await righe(app)));
  await page.locator('x-campo[name="password"] input').click();
  await page.waitForTimeout(1500);
  console.log('F proposta su password', JSON.stringify(await righe(app)));
});

for (const [nome, fine] of [['resta', '0'], ['chiude dopo 4 s', '4000'], ['va avanti e poi chiude', 'avanti']]) {
  test(`g finestra di accesso che ${nome}`, async ({ app, openTab, testServer }) => {
    await riempi(app, {});
    const spia = await spiaAvvisiDellaBarra(app);
    const chiudi = testServer.html('<!doctype html><title>Fatto</title><script>setTimeout(()=>window.close(),600)</script>ok');
    const poi = testServer.html(dentro);
    const js = fine === '0' ? `location.href='${poi}'` : fine === 'avanti' ? `location.href='${chiudi}'` : "document.forms[0].remove();setTimeout(()=>window.close(),4000)";
    const login = testServer.html(`<!doctype html><title>Accedi</title><body style="padding:20px"><form onsubmit="setTimeout(()=>{${js}},300);return false"><input id="u" name="username"><input id="p" type="password" name="password"><button>Entra</button></form>`);
    const page = await testServer.openReady(openTab, `<!doctype html><title>Negozio</title><body style="padding:40px"><button id="b" onclick="window.open('${login}','login','popup,width=500,height=500')">Accedi</button>`);
    await page.click('#b');
    await expect.poll(() => app.windows().some((w) => w.url() === login), { timeout: 15000 }).toBe(true);
    const pop = app.windows().find((w) => w.url() === login);
    await pop.waitForSelector('#u');
    await pop.waitForTimeout(800);
    await pop.click('#u'); await pop.keyboard.type('anna');
    await pop.click('#p'); await pop.keyboard.type(S);
    await pop.keyboard.press('Enter');
    await page.waitForTimeout(3000);
    console.log('G', nome, 'a 3 s', pop.isClosed(), JSON.stringify(await spia.testi()), 'finestre', await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.isVisible() || w._filoTabs).length));
    await page.waitForTimeout(6000);
    console.log('G', nome, 'a 9 s', pop.isClosed(), JSON.stringify(await spia.testi()));
  });
}

for (const [nome, js] of [['tolto', "document.querySelector('iframe').remove()"], ['cambia pagina', 'location.href=POI']]) {
  test(`i accesso in un riquadro della pagina, poi ${nome}`, async ({ app, openTab, testServer }) => {
    await riempi(app, {});
    const spia = await spiaAvvisiDellaBarra(app);
    const poi = testServer.html(dentro);
    const login = testServer.html(`<!doctype html><title>Accedi</title><body style="padding:20px"><form onsubmit="setTimeout(()=>parent.postMessage('ok','*'),300);return false"><input id="u" name="username"><input id="p" type="password" name="password"><button>Entra</button></form>`);
    const page = await testServer.openReady(openTab, `<!doctype html><title>Negozio</title><body style="padding:40px"><h1>Negozio</h1><script>const POI='${poi}';addEventListener('message',(e)=>{ if(e.data==='ok'){ ${js}; } });</script><iframe src="${login}" width="500" height="300"></iframe>`);
    const f = page.frameLocator('iframe');
    await f.locator('#u').click(); await page.keyboard.type('anna');
    await f.locator('#p').click(); await page.keyboard.type(S);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(9000);
    console.log('I', nome, JSON.stringify(await spia.testi()), await page.locator('iframe').count());
  });
}
