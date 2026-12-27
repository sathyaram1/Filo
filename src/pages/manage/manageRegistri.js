// La scheda «Log» della pagina Gestione: gli ultimi worker partiti e i registri del canale delle routine. Tocca il DOM
// solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-worker-log.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const { MR, esc, formatDateTime, sendToMain } = pagina;

    const mgLogLoading = document.getElementById('mgLogLoading');
    const mgLogDenied  = document.getElementById('mgLogDenied');
    const mgLogEmpty   = document.getElementById('mgLogEmpty');
    const mgLogList    = document.getElementById('mgLogList');
    const mgChannelSection = document.getElementById('mgChannelSection');
    const mgChannelEmpty   = document.getElementById('mgChannelEmpty');
    const mgChannelList    = document.getElementById('mgChannelList');

    // Tab «Log»: gli ultimi worker spawnati. Fonte config/automation.workerLog, scritto dal
    // server al rilascio di ogni biglietto; sola lettura via main (owner-gated).
    const WORKER_LOG_GET = (window.SN_MSG?.MSG?.WORKER_LOG_GET) || 'worker_log_get';
    // Il ruolo detto all'owner, mai l'id grezzo: la traduzione sta in mergeApprovals.etichettaRuolo, che serve anche la pagina da browser (#555).
    function roleLabel(role) {
      const UI = window.SN_MERGE_APPROVALS;
      return (UI && UI.etichettaRuolo(role)) || String(role || '').trim() || 'Sconosciuto';
    }
    let logLoaded  = false;   // true dopo il primo caricamento riuscito
    let logLoading = false;

    // Tempo trascorso «umano»: uno spawn recente si misura in minuti, non in «oggi».
    function timeAgo(iso) {
      if (!iso) return '—';
      const t = new Date(iso).getTime();
      if (isNaN(t)) return '—';
      const s = Math.max(0, Math.round((Date.now() - t) / 1000));
      if (s < 45) return 'adesso';
      const m = Math.round(s / 60);
      if (m < 60) return `${m} min fa`;
      const h = Math.round(m / 60);
      if (h < 24) return h === 1 ? '1 ora fa' : `${h} ore fa`;
      const d = Math.round(h / 24);
      return d === 1 ? 'ieri' : `${d} giorni fa`;
    }

    function setLogView(which) {
      // which ∈ 'loading' | 'denied' | 'empty' | 'list'
      if (mgLogLoading) mgLogLoading.hidden = which !== 'loading';
      if (mgLogDenied)  mgLogDenied.hidden  = which !== 'denied';
      if (mgLogEmpty)   mgLogEmpty.hidden   = which !== 'empty';
      if (mgLogList)    mgLogList.hidden     = which !== 'list';
    }

    function renderWorkerLog(entries) {
      if (!mgLogList) return;
      const list = Array.isArray(entries) ? entries : [];
      if (!list.length) { setLogView('empty'); mgLogList.innerHTML = ''; return; }
      mgLogList.innerHTML = list.map((e) => {
        const role = roleLabel(e && e.role);
        // Il server scrive già «#500», le righe vecchie il numero nudo: un cancelletto solo in ogni caso (#512).
        const n = String((e && e.num) || '').trim().replace(/^#+/, '');
        const num  = n ? ` · #${esc(n)}` : '';
        const rel  = timeAgo(e && e.startedAt);
        const abs  = formatDateTime(e && e.startedAt);
        return `<li class="mg-log-row" title="${esc(abs)}">`
          + `<span class="mg-log-role">${esc(role)}</span>`
          + `<span class="mg-log-when">${esc(rel)}${num}</span>`
          + (abs ? `<span class="mg-log-abs">${esc(abs)}</span>` : '')
          + `</li>`;
      }).join('');
      setLogView('list');
    }

    async function loadWorkerLog() {
      if (logLoading) return;
      logLoading = true;
      if (!pagina.isAdmin) { setLogView('denied'); logLoading = false; return; }
      setLogView('loading');
      try {
        const r = await sendToMain({ type: WORKER_LOG_GET });
        if (!r || r.ok === false) {
          // Non-admin o sessione scaduta lato main → sezione riservata.
          setLogView('denied');
          logLoading = false;
          return;
        }
        renderWorkerLog(r.entries || []);
        logLoaded = true;
      } catch (err) {
        console.error('[manage] caricamento log worker fallito:', err);
        setLogView('empty');
      }
      loadChannelLog();
      logLoading = false;
    }

    // Canale autenticato delle routine: rifiuti e confronti vivono in collezioni che nessun
    // client legge, si passa dalla callable owner-only. Registri vuoti → blocco nascosto.
    const ROUTINE_LOG_GET = (window.SN_MSG?.MSG?.ROUTINE_LOG_GET) || 'routine_log_get';

    // Perché una richiesta è stata respinta: la frase, col dettaglio del server accanto, sta in MR.testoRifiuto (#773.2).
    // Il numero del feedback viene subito dopo il motivo: da qui si deve leggere chi è fermo (#1653).
    const numDiRifiuto = (r) => { const n = String((r && r.num) || '').trim().replace(/^#+/, ''); return n ? ` · #${n}` : ''; };
    // Un blocco L5 su un lavoro che si fonde lo stesso (fidato o pre-approvato) si registra soltanto: non è un fermo.
    const bloccoCheSiFonde = (r) => String(r && r.reason) === 'l5_blocked'
      && (r.siFonde === true || /si fonde e si registra/.test(String(r.detail || '')));
    const rigaBloccoRegistrato = (r) => ({
      at: r && r.at,
      kind: 'l5reg',
      label: 'Registrato',
      text: `controlli di sicurezza scattati, ${/^pre-approvata/.test(String(r.detail || '')) ? 'pre-approvata dall’owner' : 'lavoro fidato'}: la fusione prosegue`
        + `${numDiRifiuto(r)}${r.slug ? ` · ${r.slug}` : ''}`,
    });

    // Una sessione uscita per lasciare il posto all'altra voce (#1652): chi, quale lavoro ha lasciato, per quale.
    function righePostiLasciati(posti) {
      const lavoro = (w) => `${(w && w.num) || '—'} (${roleLabel(w && w.role)}, p${Number(w && w.priority) || 0})`;
      return (Array.isArray(posti) ? posti : []).map((p) => {
        const per = Array.isArray(p && p.perIl) ? p.perIl : [];
        const altri = Number(p && p.altriInAttesa) || per.length;
        return {
          at: p && p.at,
          kind: 'cmp',
          label: 'Posto lasciato',
          text: `${lavoro(p && p.lasciato)} lasciato alla routine ${p && p.altraVoce === 'server' ? 'server' : 'normale'} per ${per.map(lavoro).join(', ') || '—'}`
            + `${altri > per.length ? ` e altri ${altri - per.length}` : ''}${p && p.slug ? ` · ${p.slug}` : ''}`,
        };
      });
    }

    // Chi ha letto schede e testi dei feedback dal cloud, o ne ha scritto una scheda (#1785). Solo le più recenti: tante
    // letture non devono spingere fuori dall'elenco i rifiuti, che sono il segnale da vedere.
    const LETTURE_IN_ELENCO = 10;
    function righeLetture(letture) {
      return (Array.isArray(letture) ? letture : []).slice(0, LETTURE_IN_ELENCO).map((l) => {
        const numeri = (Array.isArray(l && l.numeri) ? l.numeri : []).map((n) => `#${String(n).replace(/^#+/, '')}`);
        const quanti = Math.max(Number(l && l.quanti) || 0, numeri.length);
        const cosa = l && l.op === 'scheda' ? 'scheda scritta' : l && l.testi ? 'testi letti' : l && l.schede ? 'schede lette' : 'indice letto';
        const quali = l && l.aperti ? `tutti gli aperti (${quanti})` : `${numeri.slice(0, 8).join(', ')}${quanti > 8 ? ` e altri ${quanti - 8}` : ''}`;
        return {
          at: l && l.at,
          kind: 'cmp',
          label: 'Lettura',
          text: `${cosa}: ${quali || '—'}${l && l.slug ? ` · ${l.slug}` : ''}${l && l.role && l.role !== l.slug ? ` · ${roleLabel(l.role)}` : ''}`,
        };
      });
    }

    function renderChannelLog(rejections, comparisons, posti = null, letture = null) {
      if (!mgChannelSection || !mgChannelList) return;
      const rows = righePostiLasciati(posti).concat(righeLetture(letture));
      for (const r of (Array.isArray(rejections) ? rejections : [])) {
        if (bloccoCheSiFonde(r)) { rows.push(rigaBloccoRegistrato(r)); continue; }
        const t = MR.testoRifiuto(r);
        rows.push({
          at: r && r.at,
          kind: 'deny',
          label: 'Respinto',
          text: `${t.frase}${numDiRifiuto(r)}`
            + `${r && r.slug ? ` · ${r.slug}` : ''}${r && r.action ? ` · ${r.action}` : ''}`,
          dettaglio: t.dettaglio,
        });
      }
      for (const c of (Array.isArray(comparisons) ? comparisons : [])) {
        const git = (c && c.git) || {};
        const srv = (c && c.server) || {};
        rows.push({
          at: c && c.at,
          kind: 'cmp',
          label: c && c.same ? 'Accordo' : 'Scelte diverse',
          text: c && c.same
            ? `${roleLabel(git.role)}${git.num ? ` · ${git.num}` : ''}`
            : `routine: ${roleLabel(git.role)}${git.num ? ` ${git.num}` : ''}`
              + ` — server: ${roleLabel(srv.role)}${srv.num ? ` ${srv.num}` : ''}`
              + (c && c.serverBlindToBranchState ? ' (il server non vede ancora lo stato dei rami)' : ''),
        });
      }
      if (!rows.length) {
        mgChannelSection.hidden = false;
        if (mgChannelEmpty) mgChannelEmpty.hidden = false;
        mgChannelList.hidden = true;
        mgChannelList.innerHTML = '';
        return;
      }
      rows.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
      mgChannelList.innerHTML = rows.slice(0, 60).map((row) => {
        const abs = formatDateTime(row.at);
        const cls = row.kind === 'deny' ? ' mg-log-role--deny' : '';
        return `<li class="mg-log-row" title="${esc(abs)}">`
          + `<span class="mg-log-role${cls}">${esc(row.label)}</span>`
          + `<span class="mg-log-when">${esc(row.text)}${row.dettaglio ? `<span class="mg-log-dettaglio">${esc(row.dettaglio)}</span>` : ''}</span>`
          + (abs ? `<span class="mg-log-abs">${esc(timeAgo(row.at))}</span>` : '')
          + `</li>`;
      }).join('');
      if (mgChannelEmpty) mgChannelEmpty.hidden = true;
      mgChannelList.hidden = false;
      mgChannelSection.hidden = false;
    }

    async function loadChannelLog() {
      if (!mgChannelSection || !pagina.isAdmin) return;
      try {
        const r = await sendToMain({ type: ROUTINE_LOG_GET });
        if (!r || r.ok === false) { mgChannelSection.hidden = true; return; }
        renderChannelLog(r.rejections, r.comparisons, r.postiLasciati, r.letture);
      } catch (err) {
        console.error('[manage] caricamento registri canale fallito:', err);
        mgChannelSection.hidden = true;
      }
    }

    return {
      WORKER_LOG_GET, roleLabel, renderWorkerLog, loadWorkerLog, renderChannelLog,
      get logLoaded() { return logLoaded; },
      set logLoaded(v) { logLoaded = v; },
    };
  }

  window.SN_MANAGE_REGISTRI = { init };
})();
