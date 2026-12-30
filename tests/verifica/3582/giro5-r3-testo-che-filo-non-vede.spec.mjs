import { expect, test } from '@playwright/test';
import { dopo } from './aiuto.mjs';

const CASI = [
  ['il primo passo di un modulo a passi', '<div id=p><input id=nome name=nome><button type=button onclick="document.getElementById(\'p\').innerHTML=\'<input id=classe name=classe>\'">Avanti</button></div>',
    async (p) => { await p.click('#nome'); await p.keyboard.type('emma'); await p.click('button'); }],
  ['un campo dentro un componente del sito', '<x-campo></x-campo><script>customElements.define("x-campo",class extends HTMLElement{connectedCallback(){this.attachShadow({mode:"open"}).innerHTML="<textarea></textarea>"}})</script>',
    async (p) => { await p.click('x-campo textarea'); await p.keyboard.type('un messaggio lungo'); }],
  ['un riquadro di solo testo', '<div contenteditable="plaintext-only" style="height:40px"></div>', async (p) => { await p.click('div'); await p.keyboard.type('un messaggio lungo'); }],
];

// Basta che Filo sappia che c'è qualcosa di non inviato, comunque lo scriva: da lì dipende se la pagina si richiude da sola.
const segni = ({ y, frase, sopra, lettere, password, ...resto }) => JSON.stringify(resto);

for (const [cosa, html, fai] of CASI) {
  test(`r3 Filo si accorge di ciò che si è scritto e non inviato: ${cosa}`, async () => {
    expect(segni(await dopo(html, fai))).not.toBe(segni(await dopo(html, async () => {})));
  });
}
