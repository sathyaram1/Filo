// I non fidati di prima di #4388 in cima ai Ricevuti: chi oggi nascerebbe fidato, con un gesto solo che si annulla, e chi
// ha una provenienza ignota. Li giudica il server; a elenco svuotato il file si toglie. Tocca il DOM solo dentro
// init(pagina), che manage.js chiama. Prove: tests/manage-nati-fidati.spec.mjs.

(function () {
  'use strict';

  const PERCHE = {
    file: 'aveva letto un file del PC',
    nota: 'aveva letto una nota o una domanda di un agente',
    web_pc: 'aveva letto il web dal tuo PC',
    feedback: 'veniva da un altro feedback dei nostri',
  };
  const RILEGGI_DOPO_MS = 5 * 60 * 1000;

  function init(pagina) {
    const {
      MR, FIDUCIA_SEGNA, esc, sendToMain, feedbackConId, descriviRiga, clicSuRiga, menuRiga, fiduciaScritta, renderList,
      updateTabCounts, reflectManage, opzSezioni,
    } = pagina;
    const FIDUCIA_ARRETRATO = (window.SN_MSG?.MSG?.FIDUCIA_ARRETRATO) || 'fiducia_arretrato';
    const el = (id) => document.getElementById(id);
    const mgNati = el('mgNati');
    const testa = el('mgNatiTesta');
    const btn = el('mgNatiBtn');
    const esitoBox = el('mgNatiEsito');
    const msg = el('mgNatiMsg');
    const annullaBtn = el('mgNatiAnnulla');
    const ignotiBtn = el('mgNatiIgnotiBtn');
    const listaIgnoti = el('mgNatiIgnoti');
    const corpo = mgNati.parentElement;

    let dati = { fidati: [], ignoti: [] };
    let lettoIl = 0;
    let lettura = 0; // vale solo l'ultima chiesta: una di prima di un gesto rimetterebbe le righe di allora
    let inCorso = false;
    let aperti = false;
    let esito = null; // { testo, il?, ids? }: con `ids` si annulla

    const chiedi = (m) => Promise.resolve(sendToMain(Object.assign({ type: FIDUCIA_ARRETRATO }, m)))
      .catch((e) => ({ ok: false, error: e && e.message })).then((r) => r || { ok: false });

    // Solo ciò che l'owner ha davanti e può ancora segnare. Chi è segnalato come attacco o spam si guarda dalla sua scheda.
    function righe(lista) {
      return lista.map((x) => Object.assign({}, x, { fb: feedbackConId(x.id) })).filter(({ fb }) => {
        const c = MR.fiduciaCheck(fb);
        return c.ok && !c.segnalato;
      });
    }

    function lista(contenitore, altreVoci) {
      const R = window.SN_MANAGE_RIGHE.init({ lista: contenitore });
      contenitore.addEventListener('click', (e) => clicSuRiga(e, R));
      contenitore.addEventListener('contextmenu', (e) => menuRiga(e, altreVoci));
      return (voci) => {
        const perche = new Map(voci.map((x) => [x.fb, (x.perche || []).map((p) => PERCHE[p]).filter(Boolean).join(', ')]));
        R.disegna(voci.map((x) => x.fb), {
          descrivi: (fb) => {
            const d = descriviRiga(fb);
            const motivo = perche.get(fb);
            if (!motivo) return d;
            const riga = d.html.trimStart().startsWith('<div class="mg-item-row">') ? d.html : `<div class="mg-item-row">${d.html}</div>`;
            return Object.assign({}, d, { classi: `${d.classi} mg-item--staged`, html: `${riga}<div class="mg-item-state">${esc(motivo)}</div>` });
          },
        });
      };
    }
    const disegnaFidati = lista(el('mgNatiLista'), (fb) => [{
      testo: 'Lascia non fidato', verbo: 'ignore', titolo: 'Esce da questo elenco e resta com’è', azione: () => lasciaNonFidato(fb),
    }]);
    const disegnaIgnoti = lista(listaIgnoti);

    function disegnaNatiFidati() {
      const qui = pagina.isAdmin && pagina.dataLoaded && pagina.currentTab === 'inbox' && !pagina.searchMode;
      if (qui && !lettoIl) leggi();
      const fidati = qui ? righe(dati.fidati) : [];
      const ignoti = qui ? righe(dati.ignoti) : [];
      mgNati.hidden = !fidati.length && !ignoti.length && !(qui && esito);
      if (mgNati.hidden) return;
      testa.hidden = !fidati.length;
      if (!inCorso) {
        el('mgNatiTitolo').textContent = `Sarebbero nati fidati (${fidati.length})`;
        btn.textContent = fidati.length === 1 ? 'Segna fidato' : `Segna fidati tutti e ${fidati.length}`;
        const inCoda = fidati.some(({ fb }) => (MR.dopoIlSi(fb, opzSezioni()) || {}).inCoda);
        btn.title = `${inCoda ? 'Chi aspettava solo questo va anche in coda. ' : ''}Restano fuori quelli di provenienza ignota e quelli segnalati come attacco o spam`;
      }
      esitoBox.hidden = !esito;
      msg.textContent = esito ? esito.testo : '';
      annullaBtn.hidden = !(esito && esito.ids);
      btn.disabled = inCorso;
      annullaBtn.disabled = inCorso;
      ignotiBtn.hidden = !ignoti.length;
      ignotiBtn.textContent = `Provenienza ignota (${ignoti.length})`;
      ignotiBtn.setAttribute('aria-expanded', aperti ? 'true' : 'false');
      listaIgnoti.hidden = !aperti || !ignoti.length;
      disegnaFidati(fidati);
      disegnaIgnoti(aperti ? ignoti : []);
    }

    // La sezione sposta in basso la lista: col puntatore sopra si aspetta che esca.
    const puntatoreFuori = () => new Promise((ok) => {
      if (corpo.matches(':hover')) corpo.addEventListener('mouseleave', () => ok(), { once: true }); else ok();
    });

    async function leggi() {
      const mia = ++lettura;
      lettoIl = Date.now();
      const r = await chiedi({ op: 'elenco' });
      // Senza risposta l'elenco non c'è, e si richiede tornando sulla scheda: qui l'owner non ha chiesto niente.
      if (!r.ok) return;
      await puntatoreFuori();
      if (mia !== lettura || inCorso) return;
      dati = { fidati: r.fidati || [], ignoti: r.ignoti || [] };
      disegnaNatiFidati();
    }

    // Lo stato di chi è andato in coda lo porta il giro dal vivo, chiesto subito.
    function dopoIlGesto(ids, fidato) {
      for (const id of ids) {
        const fb = feedbackConId(id);
        if (!fb) continue;
        fiduciaScritta(fb, fidato, null);
        fb.fiduciaDa = { by: 'owner_blocco', at: Date.now() };
        if (pagina.selectedId === id) reflectManage(fb);
      }
      renderList();
      updateTabCounts();
      Promise.resolve(pagina.refreshFromRemote({ force: true })).catch(() => {});
    }

    async function gesto(m, scrivi) {
      if (inCorso) return;
      inCorso = true;
      lettura += 1;
      disegnaNatiFidati();
      const r = await chiedi(m);
      inCorso = false;
      if (r.ok) scrivi(r);
      else {
        const causa = String(r.error || 'il server non ha risposto').replace(/[.\s]+$/, '');
        esito = Object.assign({}, m.op === 'annulla' ? esito : null, { testo: `${m.op === 'annulla' ? 'Non annullato' : 'Nessuno segnato'}: ${causa}. Riprova.` });
        disegnaNatiFidati();
      }
    }

    function testoEsito(segnati, saltati) {
      const no = saltati.filter((x) => x.perche !== 'gia_fidato');
      const cambiati = no.filter((x) => x.perche === 'cambiato').length;
      const perche = [cambiati ? 'il testo è cambiato' : '', cambiati < no.length ? 'ora viene da un estraneo' : ''].filter(Boolean).join(', o ');
      const n = segnati.length;
      return `${n} ${n === 1 ? 'segnato fidato' : 'segnati fidati'}${no.length ? `, ${no.length} no: ${perche}` : ''}.`;
    }

    btn.addEventListener('click', () => {
      const chieste = righe(dati.fidati).map(({ id, impronta }) => ({ id, impronta }));
      if (!chieste.length) return;
      gesto({ op: 'segna', righe: chieste }, (r) => {
        const visti = new Set(chieste.map((x) => x.id));
        dati.fidati = dati.fidati.filter((x) => !visti.has(x.id));
        esito = Object.assign({ testo: testoEsito(r.segnati, r.saltati) }, r.segnati.length ? { ids: r.segnati, il: r.il } : {});
        dopoIlGesto(r.segnati, true);
        leggi();
      });
    });

    annullaBtn.addEventListener('click', () => {
      if (!esito || !esito.ids) return;
      const { ids, il } = esito;
      gesto({ op: 'annulla', ids, il }, (r) => {
        const n = r.annullati.length;
        const no = ids.length - n;
        esito = { testo: `Annullato: ${n === 1 ? 'è di nuovo non fidato' : `${n} di nuovo non fidati`}${no ? `, ${no} no: nel frattempo ${no === 1 ? 'è cambiato' : 'sono cambiati'}` : ''}.` };
        dopoIlGesto(r.annullati, false);
        leggi();
      });
    });

    async function lasciaNonFidato(fb) {
      const r = await Promise.resolve(sendToMain({ type: FIDUCIA_SEGNA, feedbackId: fb._id, fidato: false })).catch((e) => ({ ok: false, error: e && e.message }));
      if (r && r.ok) dati.fidati = dati.fidati.filter((x) => x.id !== fb._id);
      else esito = Object.assign({}, esito, { testo: `Resta nell’elenco: ${String((r && r.error) || 'il server non ha risposto').replace(/[.\s]+$/, '')}. Riprova.` });
      disegnaNatiFidati();
    }

    ignotiBtn.addEventListener('click', () => { aperti = !aperti; disegnaNatiFidati(); });

    document.addEventListener('mg-scheda', (e) => {
      if (!e.detail || e.detail.tab !== 'inbox' || inCorso || Date.now() - lettoIl < RILEGGI_DOPO_MS) return;
      esito = null;
      lettoIl = 0;
      disegnaNatiFidati();
    });

    return { disegnaNatiFidati };
  }

  window.SN_MANAGE_NATI_FIDATI = { init };
})();
