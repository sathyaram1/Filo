// Uno YouTube finto che dà i commenti a pagine, come youtubei/v1/next: per tests/unit/commentiYoutube.test.mjs e
// tests/commenti-tutti.spec.mjs. La forma imita quella vista nella pagina del sito; dal vivo da qui non si prova.

const seguito = (token) => ({ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token } } } });

/**
 * `commenti`: [{ id, autore, testo, voti, quando, risposte: [...] }]. → { html, rispondi(corpo) → dati | null }.
 * `vecchio`: il formato di prima, col testo dentro il commento.
 */
export function youtubeCoiCommenti(commenti, { perPagina = 20, titolo = 'Il pane in un minuto', id = 'shortVideo1', vecchio = false, senzaInizio = false } = {}) {
  const conto = commenti.reduce((n, c) => n + 1 + (c.risposte || []).length, 0);
  const entita = (c) => ({ payload: { commentEntityPayload: {
    key: `k-${c.id}`, properties: { commentId: c.id, content: { content: c.testo }, publishedTime: c.quando || '1 giorno fa' },
    author: { displayName: c.autore }, toolbar: { likeCountNotliked: c.voti || ' ' },
  } } });
  const vm = (c) => ({ commentViewModel: { commentKey: `k-${c.id}`, commentId: c.id } });
  const renderer = (c) => ({ commentRenderer: {
    commentId: c.id, authorText: { simpleText: c.autore }, contentText: { runs: [{ text: c.testo }] },
    voteCount: { simpleText: c.voti || '' }, publishedTimeText: { runs: [{ text: c.quando || '1 giorno fa' }] },
  } });
  const filo = (c) => ({ commentThreadRenderer: {
    ...(vecchio ? { comment: renderer(c) } : { commentViewModel: vm(c) }),
    ...(c.risposte && c.risposte.length ? { replies: { commentRepliesRenderer: { contents: [seguito(`r-${c.id}-0`)] } } } : {}),
  } });
  const esito = (chiave, voci, dati) => ({
    onResponseReceivedEndpoints: [{ [chiave]: { continuationItems: voci } }],
    ...(vecchio ? {} : { frameworkUpdates: { entityBatchUpdate: { mutations: dati.map(entita) } } }),
  });
  const pannello = { engagementPanels: [{ engagementPanelSectionListRenderer: {
    panelIdentifier: 'engagement-panel-comments-section',
    // Il gettone di «Più recenti» sta nell'intestazione: non è il seguito dei commenti.
    header: { engagementPanelTitleHeaderRenderer: { menu: { sortFilterSubMenuRenderer: { subMenuItems: [{ serviceEndpoint: { continuationCommand: { token: 'ordine' } } }] } } } },
    content: { sectionListRenderer: { contents: [{ itemSectionRenderer: { sectionIdentifier: 'comment-item-section', contents: [seguito('p-0')] } }] } },
  } }] };
  const lettore = { playabilityStatus: { status: 'OK' }, videoDetails: { videoId: id, title: titolo } };
  return {
    html: `<!doctype html><html><head><title>${titolo}</title></head><body><script>var ytInitialPlayerResponse = ${JSON.stringify(lettore)};`
      + `${senzaInizio ? '' : `var ytInitialData = ${JSON.stringify(pannello)};`}ytcfg.set({"INNERTUBE_API_KEY":"KEY123","INNERTUBE_CLIENT_VERSION":"2.20261201.00.00"});</script></body></html>`,
    conto,
    rispondi(corpo) {
      const token = corpo && corpo.continuation;
      if (!token) return corpo && corpo.videoId === id ? pannello : null;
      const p = /^p-(\d+)$/.exec(token);
      if (p) {
        const da = Number(p[1]);
        const qui = commenti.slice(da, da + perPagina);
        const voci = [
          ...(da ? [] : [{ commentsHeaderRenderer: { countText: { runs: [{ text: conto.toLocaleString('it-IT', { useGrouping: true }) }, { text: ' commenti' }] } } }]),
          ...qui.map(filo), ...(da + perPagina < commenti.length ? [seguito(`p-${da + perPagina}`)] : []),
        ];
        return esito(da ? 'appendContinuationItemsAction' : 'reloadContinuationItemsCommand', voci, qui);
      }
      const r = /^r-(.+)-(\d+)$/.exec(token);
      const padre = r && commenti.find((c) => c.id === r[1]);
      if (!padre) return null;
      const da = Number(r[2]);
      const qui = padre.risposte.slice(da, da + 10);
      return esito('appendContinuationItemsAction', [
        ...qui.map((c) => (vecchio ? renderer(c) : vm(c))), ...(da + 10 < padre.risposte.length ? [seguito(`r-${padre.id}-${da + 10}`)] : []),
      ], qui);
    },
  };
}

/** `n` commenti finti, uno ogni cinque con una risposta; ripetibili. */
export function tantiCommenti(n, testo = (i) => `Commento numero ${i} sul pane fatto in casa`) {
  return Array.from({ length: n }, (_, i) => ({
    id: `c${i}`, autore: `@persona${i}`, testo: testo(i), voti: String((i * 7) % 100),
    ...(i % 5 === 0 ? { risposte: [{ id: `c${i}.r`, autore: `@risponde${i}`, testo: `Risposta al numero ${i}`, voti: '1' }] } : {}),
  }));
}
