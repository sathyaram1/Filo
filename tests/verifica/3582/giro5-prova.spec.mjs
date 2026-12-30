import { test } from '@playwright/test';
import { dopo } from './aiuto.mjs';

const scrivi = (sel, testo) => async (p) => { await p.click(sel); await p.keyboard.type(testo); };
const CASI = {
  'carta, nome italiano': ['<form><label>Numero carta <input name=numero_carta></label></form>', scrivi('input', '4111 1111 1111 1111')],
  'carta, numeroCarta': ['<form><input name=numeroCarta placeholder="Numero della carta"></form>', scrivi('input', '4111111111111111')],
  'carta, solo etichetta': ['<form><label for=a>Numero della carta di credito</label><input id=a name=campo1></form>', scrivi('input', '4111111111111111')],
  'carta, pan': ['<form><input name=pan inputmode=numeric></form>', scrivi('input', '4111111111111111')],
  'codice di verifica': ['<form><label>Codice di verifica<input name=codice></label></form>', scrivi('input', '482913')],
  'codice in sei caselle': ['<form>' + '<input maxlength=1 style="width:30px">'.repeat(6) + '</form>', async (p) => { for (let i = 0; i < 6; i++) { await p.locator('input').nth(i).click(); await p.keyboard.type(String(i)); } }],
  'password mostrata, pwd': ['<form><input name=email><input name=pwd type=password><button type=button onclick="this.previousElementSibling.type=\'text\'">occhio</button></form>', async (p) => { await p.click('[name=pwd]'); await p.keyboard.type('Segreta99'); await p.click('button'); }],
  'password mostrata, password': ['<form><input name=password type=password><button type=button onclick="this.previousElementSibling.type=\'text\'">occhio</button></form>', async (p) => { await p.click('[name=password]'); await p.keyboard.type('Segreta99'); await p.click('button'); }],
  'accesso a metà': ['<form><input name=utente><input name=pwd type=password></form>', scrivi('[name=utente]', 'emma')],
  'ordina per': ['<select name=ordina><option>Rilevanza<option>Prezzo</select>', async (p) => { await p.click('select'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); }],
  'filtro del negozio': ['<label><input type=checkbox name=marca>Bianco</label>', (p) => p.click('input')],
  'accetto i cookie': ['<label><input type=checkbox name=marketing>Marketing</label>', (p) => p.click('input')],
  'componente': ['<x-campo></x-campo><script>customElements.define("x-campo",class extends HTMLElement{connectedCallback(){this.attachShadow({mode:"open"}).innerHTML="<textarea></textarea>"}})</script>', scrivi('x-campo textarea', 'un messaggio lungo')],
  'plaintext-only': ['<div contenteditable="plaintext-only" style="height:40px">.</div>', scrivi('div', 'un messaggio')],
  'aria textbox sola': ['<div contenteditable style="height:40px">.</div>', scrivi('div', 'un messaggio')],
  'un passo dopo l\'altro': ['<div id=p><input id=nome name=nome><button type=button onclick="document.getElementById(\'p\').innerHTML=\'<input id=classe name=classe>\'">Avanti</button></div>', async (p) => { await p.click('#nome'); await p.keyboard.type('emma'); await p.click('button'); }],
  'scelta multipla': ['<select multiple name=giorni><option>lun<option>mar<option>mer</select>', async (p) => { await p.locator('option').nth(0).click(); await p.locator('option').nth(2).click({ modifiers: ['Control'] }); }],
};

test('esplora', async () => {
  for (const [nome, [html, fai]] of Object.entries(CASI)) {
    const s = await dopo(html, fai).catch((e) => ({ errore: e.message.slice(0, 200) }));
    console.log(`${nome}: ${JSON.stringify(s.errore || s.campi)} password=${s.password}`);
  }
});
