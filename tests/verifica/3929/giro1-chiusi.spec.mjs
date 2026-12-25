// #3929, giro 1: i componenti chiusi in una sezione nascosta, fra quella che si apre e lo spazio spento.
import { test, expect } from '../../fixtures/electron.mjs';
import { framePage, toasts } from '../../helpers/traduzione.mjs';
import { tradotta } from './pagine.mjs';

test.setTimeout(90000);

const CC = `<script>customElements.define('closed-card', class extends HTMLElement { connectedCallback() {
  this.attachShadow({ mode: 'closed' }).innerHTML = '<p>Body text nobody outside can read.</p>'; } });</script>`;
const SEZ = '<p>The answer has some words in it.</p><closed-card></closed-card>';
const APRE = `onclick="document.getElementById('s').style.display=''"`;

const siApre = {
  'details': `<details><summary>Question</summary>${SEZ}</details>`,
  'schede senza aria': `<div class="tabs"><button>Overview</button><button ${APRE}>Reviews</button></div><div>The overview text.</div><div id="s" style="display:none">${SEZ}</div>`,
  'pulsante in una barra di azioni del post': `<div><button ${APRE}>Comments</button> <button>Share</button></div><div id="s" style="display:none">${SEZ}</div>`,
  'titolo con il listener senza puntatore': `<h3 ${APRE}>Question</h3><div id="s" style="display:none">${SEZ}</div>`,
  'menu in testata': `<header><a href="/">Site</a><button ${APRE}>Menu</button></header><p>Text in the middle.</p><div id="s" style="display:none">${SEZ}</div>`,
  'ultima riga con leggi tutto': `<p>Intro of the text. <a href="javascript:void 0" ${APRE}>Read more</a></p><div id="s" style="display:none">${SEZ}</div>`,
  'pulsante con riga sopra': `<button ${APRE}>Show details</button><p>Three details are available.</p><div id="s" style="display:none">${SEZ}</div>`,
};
const nonSiApre = {
  'pubblicita dopo un pulsante': `<button>Subscribe</button><div id="s" style="display:none"><span>Advertisement</span><closed-card></closed-card></div><p>More text.</p>`,
  'banner in fondo dopo torna su': `<footer>All rights reserved here.</footer><a href="#">Back to top</a><div id="s" style="display:none"><h2>We value your privacy</h2><closed-card></closed-card></div>`,
  'pubblicita fra le schede cliccabili': `<div style="cursor:pointer">A teaser card opened by script.</div><div id="s" style="display:none"><span>Advertisement</span><closed-card></closed-card></div><p>More text.</p>`,
  'pubblicita fra paragrafi': `<p>Text one here.</p><div id="s" style="display:none"><span>Advertisement</span><closed-card></closed-card></div><p>More text.</p>`,
  'banner con riapri nel footer': `<footer><a href="/privacy">Privacy</a></footer><div id="s" style="display:none"><h2>We value your privacy</h2><closed-card></closed-card></div>`,
};

for (const [gruppo, atteso, casi] of [['si apre', /solo in parte/, siApre], ['non si apre', /^Pagina tradotta$/, nonSiApre]]) {
  for (const [nome, html] of Object.entries(casi)) {
    test(`${gruppo}: ${nome}`, async ({ app, openTab, testServer }) => {
      const page = await tradotta({ app, openTab, testServer }, framePage(html + CC));
      const t = (await toasts(page)).filter((x) => /tradotta/.test(x));
      expect(t[0]).toMatch(atteso);
    });
  }
}
