// Giro 9, rilievo 4 (#1762): nome utente e password ognuno dentro un componente suo (shadow root), nello stesso modulo.
import { test, expect } from '../../fixtures/electron.mjs';
import { ferma, riempi, righe, tasto } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';

const SEGRETO = 'Gatto-Blu-47!';
const pagina = (poi) => `<!doctype html><title>Accedi</title><body style="padding:40px"><script>
  customElements.define('x-campo', class extends HTMLElement {
    static formAssociated = true;
    constructor() { super(); this.i = this.attachInternals(); this.attachShadow({ mode: 'open' }); }
    connectedCallback() {
      this.shadowRoot.innerHTML = '<label>' + this.getAttribute('label') + ' <input style="width:300px;height:30px" name="' + this.getAttribute('name') + '" type="' + this.getAttribute('type') + '"></label>';
      const c = this.shadowRoot.querySelector('input');
      c.addEventListener('input', () => this.i.setFormValue(c.value));
      c.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.i.form.requestSubmit(); });
    }
  });
</script><form onsubmit="setTimeout(()=>location.href='${poi}',50);return false">
<p><x-campo label="Nome utente" name="username" type="text"></x-campo></p>
<p><x-campo label="Password" name="password" type="password"></x-campo></p><button>Entra</button></form>`;
const campo = (page, nome) => page.locator(`x-campo[name="${nome}"] input`);

for (const [come, manda] of [['il pulsante', (p) => p.click('button')], ['Invio', (p) => p.keyboard.press('Enter')]]) {
  test(`r4 accesso con ${come}: Filo chiede di salvare la password col suo nome utente`, async ({ app, openTab, testServer }) => {
    await riempi(app, {});
    const spia = await spiaAvvisiDellaBarra(app);
    const poi = testServer.html('<!doctype html><title>Dentro</title><h1>ok</h1>');
    const page = await testServer.openReady(openTab, pagina(poi));
    await campo(page, 'username').click(); await page.keyboard.type('anna');
    await campo(page, 'password').click(); await page.keyboard.type(SEGRETO);
    await manda(page);
    await expect(page.locator('h1')).toHaveText('ok', { timeout: 10000 });
    await expect.poll(async () => (await spia.testi()).join('\n'), { timeout: 15000 }).toContain('Salvo la password di anna');
  });
}

test('r4 scelto il nome utente, la password arriva nel campo accanto', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: SEGRETO }] });
  const page = await testServer.openReady(openTab, pagina('/'));
  await campo(page, 'username').click();
  await expect.poll(async () => (await righe(app))?.testi || null, { timeout: 8000, message: 'nessuna proposta sul nome utente' }).toContain('anna');
  await ferma(app);
  await tasto(app, 'Down');
  await tasto(app, 'Return');
  await expect(campo(page, 'username')).toHaveValue('anna');
  await expect.poll(async () => (await campo(page, 'password').inputValue()) === SEGRETO || !!(await righe(app)), { timeout: 8000, message: 'la password non si propone nel campo accanto' }).toBe(true);
});
