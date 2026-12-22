// Il segno sulla bolla dell'utente quando il suo messaggio ha cambiato lo stato di Filo (#867): al
// passaggio del mouse dice in parole cosa è cambiato e offre «annulla». Lo stato vero dei cambi lo
// tiene il main (src/main/services/registroCambi.js): qui solo il disegno. Non tocca il DOM al caricamento.
(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  let send = async () => null;
  const segni = new Set();

  function bollaUtenteDi(el) {
    for (let n = el; n; n = n.previousElementSibling) {
      if (n.classList && n.classList.contains('dash-bubble-user')) return n;
    }
    return null;
  }

  function icona(nome, size = 11) {
    const I = global.SN_ICONS;
    return I && typeof I[nome] === 'function' ? I[nome](size) : '';
  }

  // Sopra la bolla, o sotto quando sopra non c'è posto nell'area che scorre.
  function posiziona(s) {
    const area = s.bolla.parentElement;
    if (!area) return;
    const spazio = s.bolla.getBoundingClientRect().top - area.getBoundingClientRect().top;
    s.bolla.classList.toggle('dash-cambi-sotto', spazio < s.pop.offsetHeight + 16);
  }

  function crea(bolla) {
    bolla.dataset.cambiTesto = bolla.textContent;
    bolla.classList.add('dash-bubble-cambi');
    const segno = document.createElement('button');
    segno.type = 'button';
    segno.className = 'dash-cambi-segno';
    segno.innerHTML = icona('check');
    const pop = document.createElement('div');
    pop.className = 'dash-cambi-pop';
    bolla.append(segno, pop);
    const s = { bolla, segno, pop, ids: [], viste: new Map() };
    segno.addEventListener('mouseenter', () => posiziona(s));
    segno.addEventListener('focus', () => posiziona(s));
    // Al tocco e da tastiera il segno apre e chiude: il passaggio del mouse lì non c'è.
    segno.addEventListener('click', (e) => {
      e.stopPropagation();
      posiziona(s);
      bolla.classList.toggle('dash-cambi-aperto');
    });
    segni.add(s);
    return s;
  }

  function riga(s, v) {
    const r = document.createElement('div');
    r.className = 'dash-cambi-riga';
    r.dataset.id = v.id;
    const testo = document.createElement('span');
    testo.className = 'dash-cambi-frase';
    const frase = (v.frasi && v.frasi.length) ? v.frasi.join('; ') : 'era già così';
    const prima = v.annulla ? 'rimesso com\'era · ' : '';
    // I valori non di Filo nel loro riquadro, come nella riga del diario sotto (#2657).
    const parti = v.frasi && v.frasi.length ? global.SN_ESITO.partiDellaRiga(v.frasiParti, frase) : null;
    if (parti) global.SN_FILO_ATTESA.scriviAPezzi(testo, [prima, ...parti]);
    else testo.textContent = `${prima}${frase}`;
    r.appendChild(testo);
    if (v.annullatoDa) {
      r.classList.add('dash-cambi-annullato');
      const stato = document.createElement('span');
      stato.className = 'dash-cambi-stato';
      stato.textContent = 'annullato';
      r.appendChild(stato);
      r.appendChild(bottone(s, 'rifai', 'Rimetti questo cambio', v.annullatoDa));
    } else if (v.annullabile) {
      r.appendChild(bottone(s, 'annulla', 'Rimetti com\'era prima', v.id));
    } else if (!v.annulla) {
      const stato = document.createElement('span');
      stato.className = 'dash-cambi-stato';
      stato.textContent = 'non si annulla';
      stato.title = 'Il valore di prima è un segreto: Filo non lo conserva';
      r.appendChild(stato);
    }
    return r;
  }

  function bottone(s, testo, titolo, id) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dash-cambi-annulla';
    b.textContent = testo;
    b.title = titolo;
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (b.disabled) return;
      b.disabled = true;
      b.classList.add('dash-cambi-in-corso');
      const r = await esegui(s, id);
      if (r && r.rinuncia) {
        b.disabled = false;
        b.classList.remove('dash-cambi-in-corso');
      } else if (!r || !r.ok) {
        b.disabled = false;
        b.classList.remove('dash-cambi-in-corso');
        b.textContent = 'non riuscito';
        b.title = (r && r.error) ? `Non riuscito: ${r.error}` : 'Non riuscito';
        // Lo stato può essere cambiato da un'altra strada nel frattempo: il segno lo rilegge.
        setTimeout(() => { if (b.isConnected) aggiorna([s]).catch(() => {}); }, 2500);
      }
    });
    return b;
  }

  // Annulla (o rifà) e ridisegna: la stessa cosa dal bottone della pastiglia e dal tasto destro.
  async function esegui(s, id) {
    const r = await annulla(id);
    if (r && r.ok) await aggiorna([s]);
    return r;
  }

  // L'unico annullo delle pagine: rimettere com'era un cambio che stringeva quanto esce verso i modelli lo riallarga
  // (#1589), e il main lo rifiuta finché non c'è la parola scritta. Detto no: `{ ok: false, rinuncia: true }`.
  async function annulla(id) {
    let r = null;
    try { r = await send({ type: MSG.CAMBI_ANNULLA, id }); } catch (_) { r = null; }
    if (r && r.error === 'conferma' && r.conferma) {
      const C = global.SN_CONFIRM_UI;
      const ok = C ? await C.confirmTyped(r.conferma).catch(() => false) : false;
      if (!ok) return { ok: false, rinuncia: true };
      try { r = await send({ type: MSG.CAMBI_ANNULLA, id, confermato: true }); } catch (_) { r = null; }
    }
    return r;
  }

  // Il fiocco di un nodo (#1374): gli stessi annulla e rifai della pastiglia, per i cambi del nodo. `daQui`: il blocco.
  async function tiraCambi(daQui, ids, verso = 'annulla') {
    const bolla = bollaUtenteDi(daQui);
    const s = [...segni].find((x) => x.bolla === bolla);
    if (!s) return { ok: false };
    const vista = (id) => s.viste.get(id);
    const da = (Array.isArray(ids) ? ids : []).map(vista).filter(Boolean)
      .map((v) => (verso === 'annulla' ? (v.annullabile && !v.annullatoDa ? v.id : '') : (v.annullatoDa || '')))
      .filter(Boolean);
    if (!da.length) return { ok: false, error: 'niente da fare' };
    let r = null;
    for (const id of da) {
      r = await annulla(id);
      if (!r || !r.ok) break;
    }
    await aggiorna([s]).catch(() => {});
    return r;
  }

  // Il tasto destro sulla bolla, e sul blocco di attività che racconta il turno, offre le stesse cose
  // della pastiglia (letto da src/content/content.js). Su una riga del blocco, solo i cambi di quella riga.
  function vociMenu(target) {
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    if (!el) return [];
    const blocco = el.closest('.dash-activity');
    const bolla = blocco ? bollaUtenteDi(blocco) : null;
    const s = [...segni].find((x) => x.bolla.isConnected && (x.bolla.contains(el) || x.bolla === bolla));
    if (!s) return [];
    const riga = blocco ? el.closest('[data-cambi]') : null;
    const soli = riga ? new Set(riga.dataset.cambi.split(' ')) : null;
    const voci = [];
    for (const id of s.ids) {
      if (soli && !soli.has(id)) continue;
      const v = s.viste.get(id);
      if (!v) continue;
      const frase = (v.frasi && v.frasi.length) ? v.frasi.join('; ') : '';
      if (v.annullatoDa) {
        voci.push({ type: 'item', icon: icona('undo', 16), label: frase ? `Rifai · ${frase}` : 'Rifai il cambio', onClick: () => esegui(s, v.annullatoDa) });
      } else if (v.annullabile) {
        voci.push({ type: 'item', icon: icona('undo', 16), label: frase ? `Annulla · ${frase}` : 'Annulla il cambio', onClick: () => esegui(s, v.id) });
      }
    }
    return voci;
  }

  function disegna(s) {
    const viste = s.ids.map((id) => s.viste.get(id)).filter(Boolean);
    s.pop.replaceChildren(...viste.map((v) => riga(s, v)));
    // Il segno dice a colpo d'occhio se i cambi sono ancora in piedi.
    const tutti = viste.length > 0 && viste.every((v) => v.annullatoDa);
    s.segno.classList.toggle('dash-cambi-tutti-annullati', tutti);
    s.segno.innerHTML = icona(tutti ? 'undo' : 'check');
    const detto = viste.map((v) => (v.frasi || []).join('; ')).filter(Boolean).join('; ');
    s.segno.setAttribute('aria-label', `${tutti ? 'Cambi annullati' : 'Cambi fatti'}${detto ? `: ${detto}` : ''}`);
    s.bolla.classList.toggle('dash-cambi-vuoto', !viste.length);
    righe(s);
  }

  // Le righe del blocco di attività che raccontano questi cambi dicono anche se sono stati annullati.
  function righe(s) {
    const area = s.bolla.parentElement;
    if (!area) return;
    for (const r of area.querySelectorAll('.dash-activity-row[data-cambi]')) {
      const ids = r.dataset.cambi.split(' ').filter((id) => s.ids.includes(id));
      if (!ids.length) continue;
      const viste = ids.map((id) => s.viste.get(id));
      const annullata = viste.every((v) => v && v.annullatoDa);
      r.classList.toggle('dash-cambi-annullato', annullata);
      // Il fiocco del nodo (#1374) legge lo stato della riga: sciolto se annullata, puntino se non si annulla.
      const perFiocco = annullata ? 'annullato' : (viste.some((v) => !v || (v.annullabile && !v.annullatoDa)) ? 'annullabile' : 'fisso');
      if (r.dataset.cambiStato !== perFiocco) {
        r.dataset.cambiStato = perFiocco;
        r.dispatchEvent(new CustomEvent('dash-cambi-stato', { bubbles: true }));
      }
      let stato = r.querySelector('.dash-cambi-stato');
      if (annullata && !stato) {
        stato = document.createElement('span');
        stato.className = 'dash-cambi-stato';
        stato.textContent = 'annullato';
        r.appendChild(stato);
      } else if (!annullata && stato) {
        stato.remove();
      }
    }
  }

  async function aggiorna(lista = [...segni]) {
    const vivi = lista.filter((s) => s.bolla.isConnected);
    for (const s of lista) if (!s.bolla.isConnected) segni.delete(s);
    const ids = [...new Set(vivi.flatMap((s) => s.ids))];
    if (!ids.length) return;
    const r = await send({ type: MSG.CAMBI_LEGGI, ids });
    const per = new Map(((r && r.ok && r.eventi) || []).map((v) => [v.id, v]));
    for (const s of vivi) {
      for (const id of s.ids) if (per.has(id)) s.viste.set(id, per.get(id));
      disegna(s);
    }
  }

  // `daQui`: la bolla dell'utente, o un elemento che le sta sotto (il blocco di attività del turno).
  // `cambi`: gli id, o le voci { id, frase, parti } che il main manda con l'azione.
  function segna(daQui, cambi) {
    const bolla = bollaUtenteDi(daQui);
    const voci = (Array.isArray(cambi) ? cambi : []).map((c) => (typeof c === 'string' ? { id: c } : c)).filter((c) => c && c.id);
    if (!bolla || !voci.length) return;
    let s = null;
    for (const x of segni) if (x.bolla === bolla) s = x;
    if (!s) s = crea(bolla);
    for (const c of voci) {
      if (s.ids.includes(c.id)) continue;
      s.ids.push(c.id);
      // Subito la frase arrivata con l'azione; lo stato preciso arriva dal main un attimo dopo.
      if (c.frase && !s.viste.has(c.id)) s.viste.set(c.id, { id: c.id, frasi: [c.frase], ...(c.parti ? { frasiParti: c.parti } : {}), annullabile: true });
    }
    disegna(s);
    aggiorna([s]).catch(() => {});
  }

  // Una conversazione ridisegnata da capo (l'intervista di benvenuto si riallinea a ogni turno) rifà
  // le bolle: i segni si riprendono dalla bolla con lo stesso testo, contata nello stesso ordine.
  function bolleUtente(area) {
    return [...area.querySelectorAll('.dash-bubble-user')];
  }
  function testoDi(bolla) {
    return bolla.dataset.cambiTesto != null ? bolla.dataset.cambiTesto : bolla.textContent;
  }
  function fotografa(area) {
    const bolle = bolleUtente(area);
    return [...segni].filter((s) => area.contains(s.bolla)).map((s) => {
      const testo = testoDi(s.bolla);
      const n = bolle.filter((b) => testoDi(b) === testo).indexOf(s.bolla);
      return { testo, n, ids: s.ids.slice() };
    });
  }
  function rimetti(area, foto) {
    const bolle = bolleUtente(area);
    for (const f of Array.isArray(foto) ? foto : []) {
      const b = bolle.filter((x) => testoDi(x) === f.testo)[f.n];
      if (b) segna(b, f.ids);
    }
  }

  let attesa = null;
  function init(deps) {
    if (deps && deps.send) send = deps.send;
    global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
    if (!global.SN_VOCI_PAGINA.includes(vociMenu)) global.SN_VOCI_PAGINA.push(vociMenu);
    try {
      global.chrome.runtime.onMessage.addListener((m) => {
        if (!m || m.type !== MSG.CAMBI_AGGIORNATI || !segni.size) return;
        clearTimeout(attesa);
        attesa = setTimeout(() => { aggiorna().catch(() => {}); }, 80);
      });
    } catch (_) {}
    // Fuori dalla bolla il segno aperto col tocco si richiude.
    document.addEventListener('click', (e) => {
      for (const s of segni) {
        if (!s.bolla.contains(e.target)) s.bolla.classList.remove('dash-cambi-aperto');
      }
    });
  }

  global.SN_DASH_CAMBI = { init, segna, aggiorna, fotografa, rimetti, annulla, tiraCambi };
})(typeof globalThis !== 'undefined' ? globalThis : window);
