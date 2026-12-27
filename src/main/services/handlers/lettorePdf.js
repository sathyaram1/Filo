// Ciò che chiede la pagina del lettore PDF (#3490). Il documento è sempre quello del suo indirizzo, mai uno scritto nel
// messaggio: una pagina non può nominare un file che non mostra.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { soloFilo } = require('./origine');
const { sottoIlTastoDestro } = require('./eccezioniSiti');
const L = require('../lettorePdf');

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const electron = () => require('electron');
  const D = () => require('../downloads');

  const delLettore = (fn) => soloFilo(async (msg, sender) => {
    let id = '';
    try { id = L.idDellIndirizzo(sender.wc.getURL()); } catch (_) {}
    return id ? fn({ id, msg: msg || {}, sender }) : { ok: false, motivo: 'ignoto' };
  });
  const schedaDi = (sender) => {
    const tm = sender.win && sender.win._filoTabs;
    const tab = tm && sender.tab && tm.tabs.find((t) => t.id === sender.tab.id);
    return tab ? { tm, tab } : {};
  };

  on(MSG.PDF_APRI, delLettore(({ id }) => L.apri(id)));
  // In incognito il punto non si ricorda: la finestra non lascia niente dietro di sé.
  on(MSG.PDF_RICORDA, delLettore(({ msg, sender }) => ({ ok: !sender.isIncognito && L.ricorda(msg.impronta, msg.vista) })));

  on(MSG.PDF_TITOLO, delLettore(({ id, msg }) => ({ nome: L.intitola(id, msg.titolo) })));

  // «Apri nel lettore» dal menu su un PDF dentro una pagina: quale PDF lo dice il riquadro sotto il tasto destro.
  on(MSG.PDF_DAL_RIQUADRO, async (_msg, sender) => {
    const { tm, tab } = schedaDi(sender || {});
    const url = tm && sottoIlTastoDestro(sender) ? L.incorniciato(sender.frame) : '';
    if (!url) return { ok: false };
    L.apriIncorniciato(tm, tab, url);
    return { ok: true };
  });

  on(MSG.PDF_SALVA_COPIA,delLettore(async ({ id, sender }) => {
    const da = L.percorsoLetto(id);
    let st = null;
    try { st = await fs.promises.stat(da); } catch (_) { return { ok: false, motivo: 'assente' }; }
    const nome = D().safeName(L.nomeDi(id) || 'documento.pdf');
    const dove = D().uniquePath(D().downloadsDir(), globalThis.SN_DOC_PDF.eNome(nome) ? nome : `${nome}.pdf`);
    const v = D().beginManual({ url: /^https?:/i.test(L.documento(id).url || '') ? L.documento(id).url : '', filename: path.basename(dove), totalBytes: st.size, scope: D().scopeOfWindow(sender.win), webContents: sender.wc });
    try {
      await fs.promises.copyFile(da, dove, fs.constants.COPYFILE_EXCL);
      await v.done(dove);
      return { ok: true, nome: path.basename(dove) };
    } catch (e) {
      v.fail('La copia non è riuscita: il disco può essere pieno o la cartella protetta.', { riprovabile: false });
      return { ok: false, motivo: e && e.code === 'ENOSPC' ? 'pieno' : 'scrittura' };
    }
  }));

  on(MSG.PDF_CARTELLA, delLettore(({ id }) => {
    const p = L.percorsoLetto(id);
    if (!fs.existsSync(p)) return { ok: false, motivo: 'assente' };
    electron().shell.showItemInFolder(p);
    return { ok: true };
  }));
  on(MSG.PDF_PROGRAMMA, delLettore(async ({ id, sender }) => {
    const p = L.percorsoLetto(id);
    if (!globalThis.SN_DOC_PDF.eNome(p) ||!fs.existsSync(p)) return { ok: false, motivo: 'assente' };
    const r = { ok: !(await electron().shell.openPath(p)) };
    try { require('../accaduti').fileAperto({ percorso: p }, r, { incognito: !!sender.isIncognito }); } catch (_) {}
    return r;
  }));

  on(MSG.PDF_RIPROVA, delLettore(({ sender }) => {
    const { tm, tab } = schedaDi(sender);
    if (!tm) return { ok: false };
    tm.reload(tab.id);
    return { ok: true };
  }));

  // La domanda va alla chat accanto col documento e con ciò che chi chiede ha davanti. Spende: vuole il suo gesto.
  on(MSG.PDF_CHIEDI, delLettore(({ id, msg, sender }) => {
    const chat = sender.win && sender.win._filoTabs && sender.win._filoTabs.chatAccanto;
    const domanda = typeof msg.testo === 'string' ? msg.testo.trim() : '';
    if (!chat || !require('../permessiPagine').gestoPerFilo(sender.wc)) return { ok: false };
    const r = msg.riferimento && typeof msg.riferimento === 'object' ? msg.riferimento : null;
    if (!domanda) return chat.apri({ riferimento: r });
    return chat.apri({ domanda, riferimento: r, scheda: { id: sender.tab ? sender.tab.id : '', titolo: L.nomeDi(id), url: L.indirizzoDi(id) } });
  }));

  // Un collegamento interno o un rimando aperto a parte, accanto alla scheda da cui viene.
  on(MSG.PDF_A_PARTE, delLettore(({ id, msg, sender }) => {
    const { tm, tab } = schedaDi(sender);
    const url = L.indirizzoDi(id, String(msg.dove || ''));
    if (!tm || !globalThis.SN_DOC_PDF.puntoDi(url) || !require('../permessiPagine').gestoPerFilo(sender.wc)) return { ok: false };
    return { ok: !!tm.openTab(url, { activate: msg.sfondo !== true, allowDuplicate: true, openedByLink: true, dopoDi: tab.id, origine: { tipo: 'filo', gesto: true } }) };
  }));

  // «Vedi allegato B.pdf»: un collegamento a un file accanto vale come dalla pagina di un file aperto.
  on(MSG.PDF_VICINO, delLettore(({ id, msg, sender }) => {
    const { tm, tab } = schedaDi(sender);
    const d = L.documento(id);
    if (!tm || !d || d.tipo !== 'file' || !require('../permessiPagine').gestoPerFilo(sender.wc)) return { ok: false };
    let url = '';
    try { url = new URL(String(msg.percorso || '').replace(/\\/g, '/'), L.originale(sender.wc.getURL())).href; } catch (_) { return { ok: false }; }
    if (!/^file:/i.test(url)) return { ok: false };
    const aperto = tm.apriFileDallaScheda(tab.id, url);
    if (aperto === null) tm._avvisaFermato(tab, url);
    return { ok: !!aperto };
  }));
};
