// A che punto è un lavoro, nella riga e nel dettaglio della pagina Gestione: l'iter, chi ci sta lavorando, il fermo «resta
// locale» e «Dichiara fidato com'è» che lo scioglie. Tocca il DOM solo dentro init(pagina). Prove: tests/manage-lavori-locali.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      MR, mgLavoriServer, ATT, mgWorkState, FB, sendToMain, renderList, ridisegnaDettaglioAperto, statoLeggibile,
      trovaAtteso, esc, formatDateTime, roleLabel, setManageMsg, openDetail, updateTabCounts,
    } = pagina;

    const FIDUCIA_DICHIARA = (window.SN_MSG?.MSG?.FIDUCIA_DICHIARA) || 'fiducia_dichiara';

    // Le attese che segue il server: la fusione e, per un lavoro server, il PC (#1159).
    const ATTESE_SERVER = Object.freeze({
      fusione: ['Fusione in arrivo', 'Verifica e controllo di sicurezza sono passati: il server lo porta su main al prossimo giro, entro cinque minuti.'],
      pc: ['Pronto: aspetta il PC', 'Il cancello non può portare il ramo su main di filo-security: il lavoro aspetta il tuo PC. Lo porta su main npm run orchestra -- fusioni-server, che parte anche con avvia, prima la parte dell’app e poi quella del server.'],
    });

    // ── Riga di stato della lavorazione (card pinnate + dettaglio) ────────────
    // Il segno «resta locale» lo scrive il server nel suo indice, fuori dalle schede (#2826): si legge all'apertura e a
    // ogni giro della lista, e si ridisegna solo se cambia. Senza indice (server di prima) vale il segno sulla scheda.
    const LOCALI_GET = (window.SN_MSG?.MSG?.ROUTINE_LOCALI_GET) || 'routine_locali_get';
    let localiLetti = null;
    let localiTick = 0;
    function conSegnoLocale(fb) {
      if (!fb || !localiLetti) return fb;
      return Object.assign({}, fb, { restaLocale: localiLetti[fb._id] || null });
    }
    async function caricaLocali() {
      if (!pagina.isAdmin) return;
      const nato = ++localiTick;
      let r = null;
      try { r = await sendToMain({ type: LOCALI_GET }); } catch (_) { return; }
      // Una lettura fallita tiene quello che si sapeva: un fermo non sparisce per un guasto di rete.
      if (nato !== localiTick || !r || !r.ok) return;
      const nuovi = r.lavori && typeof r.lavori === 'object' ? r.lavori : null;
      if (JSON.stringify(nuovi) === JSON.stringify(localiLetti)) return;
      localiLetti = nuovi;
      if (!pagina.dataLoaded) return;
      renderList();
      ridisegnaDettaglioAperto();
    }

    // Traduce l'avanzamento (MR.workProgress) in una riga leggibile: i tre
    // passaggi dell'iter come spunte (✓ fatto · ● in corso · ○ da fare) e se
    // un'istanza ci sta lavorando in questo momento.
    // Il segno lo ripulisce solo un giro che rivaluta il lavoro fra i pronti: fuori dai pronti per altro (lavori server
    // spenti, una domanda bloccante, attesi non fusi, un'istanza al lavoro) vale quel motivo, non il fermo (#2036.1).
    // Una regola sola per riga, dettaglio e «Dichiara fidato com'è» (#2258); un lavoro in coda non ha iter (progress null).
    function fermoRestaLocale(fb, progress = fb && statoLeggibile(fb) ? MR.workProgress(fb) : null) {
      if (!fb || (progress && progress.active)) return null;
      const fermo = MR.restaLocale(conSegnoLocale(fb), { lavoriServer: !!(mgLavoriServer && mgLavoriServer.checked) });
      if (!fermo || MR.domandeBloccantiDi(fb).includes(MR.aspettaDomanda(fb)) || (ATT && ATT.aspettaAncora(fb, trovaAtteso))) return null;
      return fermo;
    }

    function workStateHtml(progress, fb) {
      // Un lavoro passato aspetta il cancello o il PC (#1159); coi lavori server alle routine, un fidato segue il loro iter.
      const attesa = ATTESE_SERVER[fb ? MR.attesaServer(fb) : ''];
      if (attesa) {
        return `<div class="mg-item-state"><span class="mg-work-idle mg-attesa-server" title="${esc(attesa[1])}">${esc(attesa[0])}</span></div>`;
      }
      const fermo = fermoRestaLocale(fb, progress);
      if (fermo) {
        const dal = fermo.atMs ? ` Visto così il ${formatDateTime(new Date(fermo.atMs).toISOString())}.` : '';
        const cause = fermo.cause.length ? ` Perché: ${fermo.cause.join('; ')}.` : '';
        const perche = `Nessuna routine lo prende: il suo biglietto nascerebbe non fidato (${fermo.motivi.join(', ')}).${cause} Per farlo ripartire serve un gesto. ${fermo.sblocchi.join(' ')}${dal}`;
        return `<div class="mg-item-state"><span class="mg-work-idle mg-attesa-server" title="${esc(perche)}">Fermo: resta locale</span></div>`;
      }
      // Un lavoro locale non ha l'iter delle routine né il loro rientro in coda: lo porta avanti una sessione.
      if (fb && MR.isLocalOnly(fb) && !(mgLavoriServer && mgLavoriServer.checked && MR.isFidato(fb))) {
        const dove = progress.status === 'working' ? 'In lavorazione' : 'In verifica';
        return `<div class="mg-item-state"><span class="mg-work-idle">${dove} in una sessione locale</span></div>`;
      }
      const marks = { done: '✓', current: '●', pending: '○' };
      const steps = progress.steps.map((s) =>
        `<span class="mg-step mg-step--${s.state}" title="${esc(s.label)}: ${
          s.state === 'done' ? 'fatto' : s.state === 'current' ? 'in corso' : 'da fare'
        }">${marks[s.state]} ${esc(s.label)}</span>`
      ).join('<span class="mg-step-sep">·</span>');
      // Quando nessuno sta lavorando, la riga deve dire una cosa VERA. Scriveva
      // "in attesa di ripresa" per una ripresa che il sistema non sapeva fare: i
      // feedback fermi in implementazione non li raccoglieva più nessuno, e due
      // sono rimasti lì per giorni. Adesso il server li rimette in coda da solo, e
      // "sta lavorando ora" si legge dal battito, non dall'ora trascorsa dalla
      // presa in carico — con quella, ogni lavorazione più lunga di un'ora veniva
      // dichiarata morta mentre era viva.
      //
      // Nessun tempo promesso: il momento del rientro dipende da quando il ramo si
      // è fermato, e una riga che dice "fra un'ora" sarebbe di nuovo una cosa non
      // vera.
      // Chi aspetta altri feedback non lo prende nessuno finché non sono fusi: né un verificatore né il rientro in coda.
      const aspetta = !!(ATT && fb && ATT.aspettaAncora(fb, trovaAtteso));
      // Così chi è fermo su una domanda bloccante (#1577): riparte alla risposta.
      const ferme = fb && MR.domandeBloccantiDi(fb).includes(MR.aspettaDomanda(fb)) ? MR.domandeBloccantiDi(fb) : [];
      const who = progress.active
        ? `<span class="mg-work-live"><i></i>Un'istanza ci sta lavorando ora</span>`
        : `<span class="mg-work-idle">${
            ferme.length
              ? esc(`Nessuna istanza al lavoro: riparte quando rispondi a ${ferme.join(', ')}`)
              : aspetta
              ? 'Nessuna istanza al lavoro: riparte quando quelli che aspetta sono fusi'
              : progress.current.key === 'impl'
              ? 'Nessuna istanza al lavoro: rientra in coda da solo'
              : 'Nessuna istanza al lavoro: in attesa di un verificatore'
          }</span>`;
      return `<div class="mg-item-state">${steps}${who}</div>`;
    }

    // ── «Dichiara fidato com'è» (#2258) ───────────────────────────────────────
    // Un lavoro server fermo perché il suo biglietto nascerebbe sporco: l'owner, letti ramo e note, li dichiara fidati.
    // Prima il server dice cosa toglierebbe, poi la conferma rimanda quello che l'owner ha visto: se è cambiato, rifiuta.
    const TITOLO_DICHIARA = 'Ramo e note di questo lavoro diventano fidati così come sono, a tuo nome: il lavoro riparte al giro dopo. La fiducia del feedback non cambia.';
    const TITOLO_DICHIARA_UNITA = 'Le note di questa segnalazione diventano fidate così come sono, a tuo nome: il pacchetto che la contiene riparte al giro dopo. La fiducia del feedback non cambia.';
    // Un'unita scritta da un biglietto sporco ferma il suo pacchetto: il tasto sta su di lei, dove il server ha cosa togliere.
    function fermaIlPacchetto(fb) {
      const n = fb ? `#${FB.formatNum(fb.seq, fb.subSeq)}` : '';
      return pagina.allFeedbacks.some((p) => {
        const fermo = Array.isArray(p.unisce) && p.unisce.length ? fermoRestaLocale(p) : null;
        return !!fermo && fermo.motivi.some((m) => MR.unitaDelFermo(m) === n && /sporc/i.test(m));
      });
    }
    function aggiungiDichiara(fb) {
      if (!pagina.isAdmin || !mgWorkState) return;
      const fermo = fermoRestaLocale(fb);
      const suo = !!fermo && fermo.motivi.some((m) => !MR.unitaDelFermo(m));
      if (!suo && !fermaIlPacchetto(fb)) return;
      const posto = document.createElement('div');
      posto.className = 'mg-dichiara';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mg-star-btn mg-fiducia-btn';
      btn.id = 'mgDichiaraBtn';
      btn.textContent = '🤝 Dichiara fidato com’è';
      btn.title = suo ? TITOLO_DICHIARA : TITOLO_DICHIARA_UNITA;
      btn.addEventListener('click', () => guardaDichiara(fb._id, posto, btn));
      posto.appendChild(btn);
      mgWorkState.appendChild(posto);
    }
    // Si dichiara fidato dopo averlo letto: ogni ramo apre le sue modifiche rispetto a main.
    const CONFRONTO_DICHIARA = { app: 'https://github.com/sathyaram1/Filo/compare/', server: 'https://github.com/sathyaram1/filo-security/compare/' };
    function modificheDelRamo(repo, ramo) {
      const r = String(ramo || '');
      if (!CONFRONTO_DICHIARA[repo] || !/^[A-Za-z0-9._/-]{1,200}$/.test(r) || r.includes('..')) return '';
      return `${CONFRONTO_DICHIARA[repo]}main...${r.split('/').map(encodeURIComponent).join('/')}`;
    }
    function righeDichiara(r, ramo) {
      const dove = { app: 'Ramo dell’app', server: 'Ramo del server' };
      const righe = (r.rami || []).map((x) => {
        const nome = esc(dove[x.repo] || x.repo);
        const url = modificheDelRamo(x.repo, ramo);
        const testa = url ? `<a href="${esc(url)}" target="_blank" rel="noopener" title="Le modifiche rispetto a main">${nome}</a>` : nome;
        return `${testa}, all’ultimo commit ${esc(String(x.punta || '').slice(0, 7))}: ${esc(x.motivo || 'non pulito')}`;
      });
      const n = Number(r.stato) || 0;
      // Quando e da chi: l'owner trova fra le note quelle da leggere senza rileggerle tutte.
      const chi = (ruolo) => (ruolo === 'unito' ? 'da un feedback unito' : ruolo ? roleLabel(ruolo) : '');
      const scritti = (r.scritti || []).map((s) => [chi(s.ruolo), formatDateTime(s.at)].filter(Boolean).join(' ')).filter(Boolean);
      if (n) righe.push(esc(`${n === 1 ? 'Uno scritto' : `${n} scritti`} di biglietti non fidati fra note e critiche`) + (scritti.length ? `: ${esc(scritti.join('; '))}` : ''));
      return righe;
    }
    async function guardaDichiara(id, posto, btn) {
      btn.disabled = true;
      setManageMsg('Guardo cosa tiene sporco il lavoro…', '');
      const r = await sendToMain({ type: FIDUCIA_DICHIARA, feedbackId: id, prova: true }).catch((e) => ({ ok: false, error: e.message }));
      btn.disabled = false;
      if (pagina.selectedId !== id || !posto.isConnected) return;
      if (!r || r.ok === false) { setManageMsg(`Non riesco a guardarlo: ${(r && r.error) || 'il server non ha risposto'}`, 'err'); return; }
      if (r.niente) {
        const fermo = fermoRestaLocale(pagina.allFeedbacks.find((f) => f._id === id));
        setManageMsg(fermo ? `Ramo e note sono già puliti: lo tiene fermo altro (${fermo.motivi.join(', ')}).`
          : 'Ramo e note sono già puliti: il server lo rilegge al prossimo giro.', 'ok');
        return;
      }
      setManageMsg('', '');
      posto.innerHTML = `<div class="mg-dichiara-cosa">Diventano fidati così come sono:<ul>${righeDichiara(r, (pagina.allFeedbacks.find((f) => f._id === id) || {}).branch).map((x) => `<li>${x}</li>`).join('')}</ul></div>
      <div class="mg-dichiara-tasti"><button type="button" class="mg-star-btn mg-fiducia-btn" id="mgDichiaraSi">Li ho letti: dichiara fidati</button>
      <button type="button" class="mg-star-btn" id="mgDichiaraNo">Annulla</button></div>`;
      const si = posto.querySelector('#mgDichiaraSi');
      posto.querySelector('#mgDichiaraNo').addEventListener('click', () => {
        const fb = pagina.allFeedbacks.find((f) => f._id === id);
        posto.remove();
        if (fb) aggiungiDichiara(fb);
      });
      si.addEventListener('click', () => confermaDichiara(id, r.visto, si));
      si.focus();
    }
    async function confermaDichiara(id, visto, si) {
      const fb = pagina.allFeedbacks.find((f) => f._id === id);
      const num = fb ? FB.formatNum(fb.seq, fb.subSeq) : '';
      const chi = num ? ` di #${num}` : '';
      si.disabled = true;
      setManageMsg('Lo dichiaro fidato…', '');
      const r = await sendToMain({ type: FIDUCIA_DICHIARA, feedbackId: id, visto }).catch((e) => ({ ok: false, error: e.message }));
      if (!r || r.ok === false) {
        si.disabled = false;
        setManageMsg(`Non dichiarato fidato: ${(r && r.error) || 'il server non ha risposto'}`, 'err');
        return;
      }
      // Il server ha tolto il segno: la rilettura porterà lo stesso, intanto la pagina lo dice subito.
      if (fb) fb.restaLocale = null;
      if (localiLetti && localiLetti[id]) localiLetti = Object.assign({}, localiLetti, { [id]: null });
      if (pagina.selectedId === id) openDetail(id, { ridisegno: true });
      renderList();
      updateTabCounts();
      setManageMsg(`Ramo e note del lavoro${chi} sono fidati: riparte al prossimo giro, se non lo ferma altro.`, 'ok');
    }

    return { caricaLocali, fermoRestaLocale, workStateHtml, aggiungiDichiara };
  }

  window.SN_MANAGE_LAVORAZIONE = { init };
})();
