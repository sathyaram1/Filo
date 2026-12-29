// I comandi del lettore video stanno in un'ombra chiusa: qui si trovano dall'albero vero della pagina e si premono con clic
// veri, come fa chi guarda.

const dormi = (ms) => new Promise((r) => setTimeout(r, ms));
const cdp = async (p) => p.__cdp || (p.__cdp = await p.context().newCDPSession(p));

async function tasti(p) {
  const { root } = await (await cdp(p)).send('DOM.getDocument', { depth: -1, pierce: true });
  const out = [];
  const giro = (n) => {
    if (n.localName === 'button') {
      const a = {};
      for (let i = 0; i < (n.attributes || []).length; i += 2) a[n.attributes[i]] = n.attributes[i + 1];
      const testo = (x) => (x.nodeType === 3 ? x.nodeValue : (x.children || []).map(testo).join(''));
      out.push({ id: n.nodeId, a, testo: testo(n).trim() });
    }
    for (const x of [...(n.shadowRoots || []), ...(n.children || [])]) giro(x);
  };
  giro(root);
  return out;
}

async function centro(p, scelta) {
  for (const n of (await tasti(p)).filter(scelta)) {
    try {
      const { model } = await (await cdp(p)).send('DOM.getBoxModel', { nodeId: n.id });
      const q = model.border;
      if (q[4] > q[0]) return { x: (q[0] + q[4]) / 2, y: (q[1] + q[5]) / 2 };
    } catch (_) {}
  }
  return null;
}

async function premi(p, scelta) {
  await p.mouse.move(300 + Math.random() * 20, 200);
  await p.mouse.move(330 + Math.random() * 20, 210);
  await dormi(350);
  const c = await centro(p, scelta);
  if (!c) return false;
  await p.mouse.move(c.x - 2, c.y);
  await p.mouse.click(c.x, c.y);
  return true;
}

// Un'icona della colonna, aprendo il «+» se sta lì dietro.
export async function strumento(p, id) {
  const suo = (n) => n.a['data-strumento'] === id;
  if (await premi(p, suo)) return;
  await premi(p, (n) => String(n.a.class || '').split(' ').includes('lv-piu'));
  await dormi(350);
  if (!(await premi(p, suo))) throw new Error(`lo strumento «${id}» non c'è`);
}

// Un tasto col suo nome scritto sopra.
export async function tasto(p, nome) {
  if (!(await premi(p, (n) => n.testo === nome))) throw new Error(`il tasto «${nome}» non c'è`);
}

// Tutto ciò che si legge a schermo adesso, anche nell'ombra chiusa.
export async function scritte(p) {
  const { documents, strings } = await (await cdp(p)).send('DOMSnapshot.captureSnapshot', { computedStyles: [] });
  return documents.flatMap((d) => d.layout.text.filter((i) => i >= 0).map((i) => strings[i].trim())).filter(Boolean).join(' · ');
}
