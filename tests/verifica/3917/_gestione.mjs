// Gestione col canale finto per le prove del giro 2 di #3917: risponde come il server (la fiducia mette in coda).
let n = 3917000;
const base = (id, over) => Object.assign({
  _id: id, name: id, text: `Testo di ${id}`, seq: n++, subSeq: 0, statusPublic: 'open', fiducia: 'non_fidato',
  createdAt: '2026-12-11T19:49:54Z', images: [],
}, over);
export const chiede = (id, over) => base(id, Object.assign({
  clientId: 'routine:verifier', senderProof: 'server', status: 'design', statusReason: 'chiede_fiducia',
}, over));
export const utente = (id, over) => base(id, Object.assign({ clientId: 'tester@esempio', senderProof: '', status: 'aligned' }, over));

export async function apri(page, fbs, { ms = 0 } = {}) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((attesa) => {
    window.__gesti = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t !== 'fiducia_segna' && t !== 'feedback_update') return orig(msg);
      window.__gesti.push([t, msg.feedbackId || msg.id, msg.status].filter(Boolean).join(':'));
      await new Promise((r) => setTimeout(r, attesa));
      return t === 'fiducia_segna' ? { ok: true, fiducia: 'fidato', inCoda: true } : { ok: true };
    };
  }, ms);
  await page.evaluate((list) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(list); window.__mgTest.setTab('inbox'); }, fbs);
}

export const gesti = (page) => page.evaluate(() => window.__gesti);
