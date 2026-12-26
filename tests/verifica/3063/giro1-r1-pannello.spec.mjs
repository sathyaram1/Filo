// #3063 giro 1, r1: i commenti stanno in un pannello con la sua barra di scorrimento (Instagram, i video, i riquadri
// laterali dei giornali) e il sito ne carica altri quando quel pannello arriva in fondo.
import { test, expect } from '../../fixtures/electron.mjs';
import { doc, tuttiICommenti } from './aiuti.mjs';

const pannello = ({ classe, sentinella, sotto }) => doc(`<h1>Il video</h1>
<div id="p" style="height:400px;overflow-y:auto;width:400px"><div id="l"></div><div style="height:${sotto}px"></div><div id="s" style="height:10px"></div></div>
<script>
let n = 0; const l = document.getElementById('l'); const p = document.getElementById('p'); const s = document.getElementById('s');
function metti() { for (let i = 0; i < 10; i++) { n++; const d = document.createElement('div'); d.className = '${classe}'; d.style.height = '90px'; d.innerHTML = '<span>persona' + n + '</span> <span>opinione numero ' + n + ' sul pane</span>'; l.append(d); } }
metti();
${sentinella
    ? 'const o = new IntersectionObserver((v) => { if (!v.some((x) => x.isIntersecting) || n >= 60) return; setTimeout(() => { metti(); o.unobserve(s); o.observe(s); }, 100); }, { root: p }); o.observe(s);'
    : 'let occupato = false; p.addEventListener("scroll", () => { if (occupato || n >= 60 || p.scrollTop + p.clientHeight < p.scrollHeight - 20) return; occupato = true; setTimeout(() => { metti(); occupato = false; }, 100); });'}
</script>`);

for (const [nome, op] of [
  ['commenti riconosciuti, sotto la lista un margine di 60 pixel, carica con una sentinella', { classe: 'comment', sentinella: true, sotto: 60 }],
  ['commenti riconosciuti, sotto la lista un margine di 60 pixel, carica allo scorrimento', { classe: 'comment', sentinella: false, sotto: 60 }],
  ['commenti con nomi generati dal sito', { classe: 'x1abc', sentinella: true, sotto: 0 }],
]) {
  test(`r1 il pannello dei commenti si scorre fino in fondo: ${nome}`, async ({ app, testServer }) => {
    test.setTimeout(90_000);
    const r = await tuttiICommenti(app, testServer.html(pannello(op)));
    expect(r.ok, r.dettaglio).toBe(true);
    expect(r.testo).toContain('opinione numero 1 sul pane');
    expect(r.testo).toContain('opinione numero 60 sul pane');
  });
}
