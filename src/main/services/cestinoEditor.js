// Il cestino dei documenti dell'Editor, sull'archivio di Filo: un elenco leggero e una chiave per documento, così
// eliminarne uno non riscrive gli altri con le loro foto. Nessun tetto di numero: escono solo quando lo dice l'utente.
// La pagina: src/pages/editor/editor-cestino.js.

const ELENCO = 'filo.editor.cestino';
const chiaveDi = (id) => `${ELENCO}.${id}`;
const ID_OK = /^[\w-]{1,120}$/;
const disco = () => require('../shim/storage');

// Due schede dell'Editor scrivono lo stesso elenco: una mossa alla volta.
let coda = Promise.resolve();
function inFila(fa) {
  const esito = coda.then(fa);
  coda = esito.catch(() => {});
  return esito;
}

const testo = (v, max) => String(v == null ? '' : v).slice(0, max);
function voceDi(v) {
  if (!v || !ID_OK.test(String(v.id || '')) || !v.file || !ID_OK.test(String(v.file.id || ''))) return null;
  return {
    id: v.id,
    fileId: v.file.id,
    titolo: testo(v.titolo, 300),
    anteprima: testo(v.anteprima, 400),
    foto: /^data:image\//i.test(String(v.foto || '')) && v.foto.length < 60_000 ? v.foto : '',
    index: Number.isFinite(v.index) ? v.index : null,
    wasActive: !!v.wasActive,
    createdBlankId: ID_OK.test(String(v.createdBlankId || '')) ? v.createdBlankId : null,
    deletedAt: Number.isFinite(v.deletedAt) ? v.deletedAt : Date.now(),
  };
}

async function leggiElenco() {
  const r = await disco().get(ELENCO);
  return Array.isArray(r[ELENCO]) ? r[ELENCO].filter((e) => e && e.id) : [];
}

const elenco = () => inFila(async () => ({ ok: true, voci: await leggiElenco() }));

// Il «sì» arriva solo a scrittura finita sul disco: su quel sì la pagina butta la sua copia.
const metti = (voci) => inFila(async () => {
  const nuove = (Array.isArray(voci) ? voci : []).map((v) => [voceDi(v), v && v.file]).filter(([v]) => v);
  if (!nuove.length) return { ok: false, code: 'vuoto' };
  const prima = await leggiElenco();
  const ids = new Set(nuove.map(([v]) => v.id));
  const D = disco();
  await D.set({
    ...Object.fromEntries(nuove.map(([v, file]) => [chiaveDi(v.id), file])),
    [ELENCO]: [...nuove.map(([v]) => v), ...prima.filter((e) => !ids.has(e.id))].sort((a, b) => b.deletedAt - a.deletedAt),
  });
  if (!D.inIncognito()) {
    await D.flushNow();
    const s = D.statoDisco();
    if (s.solaMemoria || s.ultimoErrore) {
      await D.set({ [ELENCO]: prima });
      await D.remove([...ids].filter((id) => !prima.some((e) => e.id === id)).map(chiaveDi));
      return { ok: false, code: 'disco' };
    }
  }
  return { ok: true, ids: [...ids] };
});

const leggi = (id) => inFila(async () => {
  if (!ID_OK.test(String(id || ''))) return { ok: false };
  const file = (await disco().get(chiaveDi(id)))[chiaveDi(id)];
  return file && file.id ? { ok: true, file } : { ok: false };
});

const togli = (ids) => inFila(async () => {
  const via = new Set((Array.isArray(ids) ? ids : []).filter((id) => ID_OK.test(String(id || ''))));
  if (!via.size) return { ok: false };
  await disco().set({ [ELENCO]: (await leggiElenco()).filter((e) => !via.has(e.id)) });
  await disco().remove([...via].map(chiaveDi));
  return { ok: true };
});

module.exports = { ELENCO, chiaveDi, elenco, metti, leggi, togli };
