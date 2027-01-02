// Con la ripresa da sola spenta uno scaricamento caduto si ferma e offre «Riprova»: è così che si provano le strade di
// quel pulsante. La ripresa da sola la prova download-riprende.spec.mjs.
export const ripresaSpenta = (app) => app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ scaricamenti: { riprendiDaSoli: false } }));
