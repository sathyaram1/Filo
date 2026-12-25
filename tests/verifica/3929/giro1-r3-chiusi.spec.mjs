// #3929, giro 1: i componenti chiusi in una sezione nascosta, fra quella che si apre e lo spazio spento.
import { test, expect } from '../../fixtures/electron.mjs';
import { clickTranslateIcon, framePage, stubTranslationProvider, toasts, watchToasts } from '../../helpers/traduzione.mjs';

test.setTimeout(90000);

const CC = `<script>customElements.define('closed-card', class extends HTMLElement { connectedCallback() {
  this.attachShadow({ mode: 'closed' }).innerHTML = '<p>Body text nobody outside can read.</p>'; } });</script>`;
const APRE = `onclick="document.getElementById('s').style.display=''"`;
const chiusa = (testo) => `<div id="s" style="display:none">${testo}<closed-card></closed-card></div>`;
const SEZ = chiusa('<p>The answer has some words in it.</p>');
const PUBB = chiusa('<span>Advertisement</span>');

const siApre = {
  'le schede fatte di soli pulsanti': `<div class="tabs"><button>Overview</button><button ${APRE}>Reviews</button></div><div>The overview text.</div>${SEZ}`,
  'il pulsante Comments nella barra di azioni di un post': `<div><button ${APRE}>Comments</button> <button>Share</button></div>${SEZ}`,
  'il menu della testata': `<header><a href="/">Site</a><button ${APRE}>Menu</button></header><p>Text in the middle.</p>${SEZ}`,
  'il collegamento «Read more» in fondo al paragrafo': `<p>Intro of the text. <a href="javascript:void 0" ${APRE}>Read more</a></p>${SEZ}`,
};
const nonSiApre = {
  'la pubblicità spenta dopo un pulsante': `<button>Subscribe</button>${PUBB}<p>More text.</p>`,
  'il banner chiuso in fondo, dopo «Back to top»': `<footer>All rights reserved here.</footer><a href="#">Back to top</a>${chiusa('<h2>We value your privacy</h2>')}`,
};

for (const [gruppo, atteso, casi] of [['si apre con', /solo in parte/, siApre], ['non si apre', /^Pagina tradotta$/, nonSiApre]]) {
  for (const [nome, html] of Object.entries(casi)) {
    test(`r3 ${gruppo}: ${nome}`, async ({ app, openTab, testServer }) => {
      await stubTranslationProvider(app);
      const page = await testServer.openReady(openTab, framePage(html + CC));
      await watchToasts(page);
      await clickTranslateIcon(app);
      await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 40000 }).toMatch(/Pagina tradotta/);
      expect((await toasts(page)).filter((x) => /tradotta/.test(x))[0]).toMatch(atteso);
    });
  }
}
