// Gli allegati della conversazione nella pagina Gestione: immagini e documenti decifrati dal main, e l'immagine a tutta
// pagina. Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-image-decrypt.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const { sendToMain } = pagina;

    const mgLightbox    = document.getElementById('mgLightbox');
    const mgLightboxImg = document.getElementById('mgLightboxImg');

    // Allegati immagine cifrati: byte opachi, un <img src=URL> diretto è un allegato rotto; il
    // main decifra. `error` porta il MOTIVO, `soloDestinatario` = è di un altro, non è rotto.
    const imgCache = new Map();
    async function resolveImageSrc(url) {
      if (!url) return { dataUrl: null, error: '', soloDestinatario: false };
      if (imgCache.has(url)) return imgCache.get(url);
      let dataUrl = null;
      let error = '';
      let soloDestinatario = false;
      try {
        const r = await sendToMain({ type: 'feedback_decrypt_image', url });
        if (r && r.ok && r.dataUrl) dataUrl = r.dataUrl;
        else if (r && r.error) { error = String(r.error); soloDestinatario = !!r.soloDestinatario; }
        else error = 'immagine non disponibile';
      } catch (_) {
        // rete/canale: trattala come non disponibile
        error = 'immagine non raggiungibile';
      }
      const res = { dataUrl, error, soloDestinatario };
      imgCache.set(url, res);
      return res;
    }

    // Il click apre il lightbox su `data-full`, mai sull'URL cifrato. Il motivo del fallimento
    // va nel `title`: un'immagine muta non dice se manca la chiave o se il file è corrotto.
    function resolveBubbleImages(bubble) {
      bubble.querySelectorAll('.mg-bubble-imgs img').forEach((img) => {
        img.addEventListener('click', () => {
          const full = img.dataset.full;
          if (full) openLightbox(full);
        });
        caricaImmagine(img);
      });
    }
    function caricaImmagine(img) {
      return resolveImageSrc(img.dataset.url || '').then(({ dataUrl, error, soloDestinatario }) => {
        img.classList.remove('mg-img-loading');
        if (dataUrl) {
          img.src = dataUrl;
          img.dataset.full = dataUrl;
          return true;
        }
        img.classList.add('mg-img-failed');
        // «Non disponibile» fa sembrare un guasto quello che è roba di qualcun altro. E non
        // «consegnato»: da qui non sappiamo se sia mai arrivato. Resta vero solo chi lo può aprire.
        img.alt = soloDestinatario ? '(allegato riservato)' : 'immagine non disponibile';
        if (error) img.title = error;
        return false;
      });
    }

    // La bozza di un'opzione (#2124): senza, l'owner non ha su cosa scegliere, quindi una che non arriva si riprova col clic.
    function apriBozza(img) {
      const nome = img.alt;
      const carica = () => caricaImmagine(img).then((ok) => {
        if (!ok) img.alt = img.title = 'La bozza non si è caricata: clic per riprovare';
      });
      img.addEventListener('click', () => {
        if (img.dataset.full) { openLightbox(img.dataset.full); return; }
        if (!img.classList.contains('mg-img-failed')) return;
        imgCache.delete(img.dataset.url);
        img.classList.replace('mg-img-failed', 'mg-img-loading');
        img.alt = nome;
        img.removeAttribute('title');
        carica();
      });
      carica();
    }

    // Perché una pillola non si apre, DETTO PRIMA del clic: senza, quella di un allegato altrui
    // arriva identica a una che si apre. Cache url → { error, soloDestinatario } | null.
    const fileWhyCache = new Map();
    async function fileClosedReason(url) {
      if (!url) return null;
      if (fileWhyCache.has(url)) return fileWhyCache.get(url);
      let res = null;
      try {
        const r = await sendToMain({ type: 'feedback_decrypt_image', url });
        if (!r || !r.ok) {
          res = { error: String((r && r.error) || 'allegato non disponibile'), soloDestinatario: !!(r && r.soloDestinatario) };
        }
      } catch (_) {
        res = { error: 'allegato non raggiungibile', soloDestinatario: false };
      }
      fileWhyCache.set(url, res);
      return res;
    }

    function markFileClosed(a, motivo, soloDestinatario) {
      a.title = motivo || '';
      a.classList.add('mg-img-failed');
      let nota = a.querySelector('.mg-file-note');
      if (!nota) {
        nota = document.createElement('span');
        nota.className = 'mg-file-note';
        a.appendChild(nota);
      }
      nota.textContent = soloDestinatario ? ' (riservato)' : ' (non disponibile)';
    }

    // I documenti allegati si scaricano decifrati (stesso canale delle immagini) e si salvano
    // col nome originale; il motivo di un fallimento va nel `title`.
    function resolveBubbleFiles(bubble) {
      bubble.querySelectorAll('.mg-file-link').forEach((a) => {
        if (!pagina.isAdmin) {
          fileClosedReason(a.dataset.url || '').then((r) => { if (r) markFileClosed(a, r.error, r.soloDestinatario); });
        }
        a.addEventListener('click', async (ev) => {
          ev.preventDefault();
          const url = a.dataset.url || '';
          const name = a.dataset.name || 'allegato';
          const mime = a.dataset.type || 'application/octet-stream';
          a.classList.add('mg-img-loading');
          try {
            const r = await sendToMain({ type: 'feedback_decrypt_image', url, mime });
            if (r && r.ok && r.dataUrl) {
              const dl = document.createElement('a');
              dl.href = r.dataUrl;
              dl.download = name;
              document.body.appendChild(dl);
              dl.click();
              dl.remove();
            } else {
              markFileClosed(a, (r && r.error) ? String(r.error) : 'allegato non disponibile', !!(r && r.soloDestinatario));
            }
          } catch (_) {
            a.title = 'allegato non raggiungibile';
          } finally {
            a.classList.remove('mg-img-loading');
          }
        });
      });
    }

    // Esc chiude l'immagine a tutta pagina, e a schermo intero serve anche a uscire: chi dei
    // due lo prende lo decide src/content/content.js, qui si DICHIARA di averlo preso.
    function openLightbox(src) {
      mgLightboxImg.src = src;
      mgLightbox.classList.add('open');
    }
    function closeLightbox() {
      if (!mgLightbox.classList.contains('open')) return false;
      mgLightbox.classList.remove('open');
      mgLightboxImg.removeAttribute('src');
      return true;
    }
    mgLightbox.addEventListener('click', closeLightbox);
    // Esc chiude l'immagine, come ovunque in Filo. In capture: il visore è l'ultima cosa aperta
    // e sta sopra tutto, quindi l'Esc è suo prima della ricerca o di un menu aperto.
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!closeLightbox()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);

    return { imgCache, fileWhyCache, resolveBubbleImages, resolveBubbleFiles, apriBozza, openLightbox, closeLightbox };
  }

  window.SN_MANAGE_IMMAGINI = { init };
})();
