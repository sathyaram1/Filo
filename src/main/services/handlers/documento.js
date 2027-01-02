// La pagina dei documenti Word e LibreOffice (#3494). Solo da filo://documento/: legge e scrive su disco. Regole e
// custodia: services/documentiAperti.js.
'use strict';

const D = require('../documentiAperti');

const vietato = { ok: false, code: 'forbidden', error: 'forbidden' };

module.exports = function registra(on, ctx) {
  const { MSG } = ctx;
  const win = (s) => (s && s.win && !s.win.isDestroyed() ? s.win : null);
  const dallaPagina = (fn) => async (msg, sender, origin) => {
    if (!/^filo:\/\/documento\//i.test(String(origin || ''))) return vietato;
    const w = win(sender);
    return fn(msg || {}, { wc: sender && sender.wc, win: w, pri: !!(w && w._filoIncognito) });
  };
  const byte = (b) => (b instanceof Uint8Array || Buffer.isBuffer(b) ? b : b instanceof ArrayBuffer ? new Uint8Array(b) : null);

  on(MSG.DOCUMENTO_LEGGI, dallaPagina((m, s) => D.leggi(m.id, s)));
  on(MSG.DOCUMENTO_IMPRONTA, dallaPagina(async (m, s) => { const r = await D.leggi(m.id, s); return r.ok && !r.sparito ? { ok: true, hash: r.hash } : { ok: false, motivo: r.motivo || 'assente' }; }));
  on(MSG.DOCUMENTO_SALVA, dallaPagina(async (m, s) => {
    const r = await D.salvaStato(m.id, m.stato, s);
    if (r.ok && !m.soloPunto) {
      for (const w of require('electron').BrowserWindow.getAllWindows().filter((x) => x._filoTabs)) {
        for (const t of (!!w._filoIncognito === s.pri ? w._filoTabs.tabs : [])) {
          const wc = t.view && t.view.webContents;
          if (wc && wc !== s.wc && !wc.isDestroyed() && D.idDi(t.url) === m.id) wc.send('filo:broadcast', { type: MSG.DOCUMENTO_CAMBIATO, id: m.id });
        }
      }
    }
    return r;
  }));
  on(MSG.DOCUMENTO_COPIA, dallaPagina((m, s) => (byte(m.bytes) ? D.salvaCopia(m.id, { ...s, nome: m.nome, bytes: byte(m.bytes) }) : { ok: false, motivo: 'altro' })));
  on(MSG.DOCUMENTO_PRONTA, dallaPagina((m, s) => (byte(m.bytes) ? D.preparaCopia(m.id, { nome: m.nome, bytes: byte(m.bytes), pri: s.pri }) : { ok: false })));
  on(MSG.DOCUMENTO_TRASCINA, dallaPagina(async (m, s) => {
    const p = D.percorsoPronto(m.chiave);
    // Un trascinamento chiesto senza il tasto giù chiude Filo (#589.1).
    if (!p || !s.wc || !require('../permessiPagine').tastoGiu(s.wc)) return { ok: false };
    try { s.wc.startDrag({ file: p, icon: await require('../aiutoDocumenti').iconaDi(p) }); return { ok: true }; } catch (_) { return { ok: false }; }
  }));
  on(MSG.DOCUMENTO_PDF, dallaPagina(async (_m, s) => { try { return { ok: true, bytes: await D.pdf(s.wc) }; } catch (_) { return { ok: false }; } }));
  on(MSG.DOCUMENTO_STAMPA, dallaPagina((_m, s) => new Promise((fine) => {
    // Le prove non aprono il dialogo della stampante.
    if (require('../../variabiliDiProva').variabileDiProva('FILO_DOWNLOAD_DIR')) { fine({ ok: true, prova: true }); return; }
    try { s.wc.print({ printBackground: true }, (ok, perche) => fine({ ok, annullata: /cancel/i.test(perche || ''), motivo: perche || '' })); } catch (_) { fine({ ok: false }); }
  })));
  on(MSG.DOCUMENTO_DESTINAZIONE, dallaPagina(async (m, s) => {
    const v = await D.voceDi(m.id, s.pri);
    if (!v || !v.da) return { ok: false };
    let nome = '';
    try { nome = new URL(v.da.url).hostname.replace(/^www\./, ''); } catch (_) { return { ok: false }; }
    // La copia la mostra l'Aiuto di quella pagina: dove Filo è spento non comparirebbe.
    try {
      const i = await globalThis.SN_STORAGE.getSettings();
      if ((i.featureFlags && i.featureFlags.help === false) || require('./filoSpento').vociCheSpengono(i.blocklist || [], [v.da.url]).length) return { ok: false };
    } catch (_) {}
    return { ok: true, nome, titolo: v.da.titolo || '', aperta: !!D.schedaDi(v.da.url, s.win) };
  }));
  on(MSG.DOCUMENTO_RIMANDA, dallaPagina((m, s) => D.rimanda(m.id, { ...s, chiave: m.chiave, testo: m.testo })));
  on(MSG.DOCUMENTO_APRI_FUORI, dallaPagina(async (m, s) => {
    const v = await D.voceDi(m.id, s.pri);
    const p = v && (m.copia ? D.ultimaCopia(v.id) : v.percorso);
    if (!p) return { ok: false, frase: 'Il file non c\'è più: forse è stato spostato o cancellato.' };
    const r = await D.colProgramma(p);
    try { require('../accaduti').fileAperto({ percorso: p }, r, { incognito: s.pri }); } catch (_) {}
    return r;
  }));
  on(MSG.DOCUMENTO_MOSTRA, dallaPagina(async (m, s) => {
    const v = await D.voceDi(m.id, s.pri);
    if (!v) return { ok: false };
    try { await require('../cartelle/apri').mostra((m.copia && D.ultimaCopia(v.id)) || require('../archivi/colProgramma').doveSta(v.percorso), s.win); return { ok: true }; } catch (_) { return { ok: false }; }
  }));
  on(MSG.DOCUMENTO_FIRME, dallaPagina(async (m, s) => (Array.isArray(m.firme) ? D.salvaFirme(m.firme, s.pri) : { ok: true, firme: await D.firme(s.pri) })));
  on(MSG.DOCUMENTO_RICORDI, dallaPagina(async (m, s) => {
    if (Array.isArray(m.voci)) await D.ricorda(m.id, m.voci, s.pri);
    return { ok: true, voci: await D.ricordi(s.pri) };
  }));
  // Le Preferenze mostrano tutto ciò che resta dei documenti aperti, e lo tolgono voce per voce.
  on(MSG.DOCUMENTI_APERTI_STATO, async (msg, sender, origin) => {
    if (!/^filo:\/\/preferences\//i.test(String(origin || ''))) return vietato;
    const w = win(sender);
    const pri = !!(w && w._filoIncognito);
    const { cosa, id, rimetti } = msg || {};
    // Un documento aperto in una scheda non si toglie: la scheda perderebbe il posto dove salva.
    const aperti = new Set(require('electron').BrowserWindow.getAllWindows()
      .flatMap((x) => (x._filoTabs && !!x._filoIncognito === pri ? x._filoTabs.tabs.map((t) => D.idDi(t.url)) : [])).filter(Boolean));
    if (cosa === 'documento') { if (rimetti) await D.rimetti(id, { pri }); else if (!aperti.has(id)) await D.togli(id, { pri }); }
    if (cosa === 'dato') { if (!rimetti) await D.dimenticaRicordo(id, pri); else if (rimetti.chiave && rimetti.valore) await D.rimettiRicordo(rimetti, pri); }
    if (cosa === 'firma') { const altre = (await D.firme(pri)).filter((f) => f.id !== id); await D.salvaFirme(rimetti ? [rimetti, ...altre] : altre, pri); }
    return {
      ok: true, firme: await D.firme(pri), dati: await D.ricordi(pri),
      documenti: (await D.elenco(pri)).map((f) => ({ id: f.id, nome: f.nome, percorso: f.percorso, modificato: !!f.modificato, aperto: aperti.has(f.id), url: D.urlDi(f.id) })),
    };
  });
  on(MSG.DOCUMENTO_APRI, dallaPagina(async (m, s) => {
    const lista = (Array.isArray(m.percorsi) ? m.percorsi : []).filter((p) => typeof p === 'string');
    const vecchi = s.win ? lista.filter((p) => require('../indirizzoFermato').fraseFormatoVecchio(p)) : [];
    for (const p of vecchi) require('../fileDelComputer').avvisaNonAperto(s.win, { motivo: 'tipo', percorso: p });
    const r = await D.apriInSchede(lista.filter(D.eDocumento), s.win);
    return { ok: r.aperti.length + vecchi.length > 0, errori: r.errori };
  }));
};
