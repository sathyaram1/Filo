// Una foto aperta in una pagina di Filo con i suoi strumenti sul bordo destro (#2347): la foto ingrandita della home e la
// pagina delle foto. Tiene il pannello `foto` della pagina e una sessione per foto, che torna intera riaprendola.
// Il ritocco sta in src/shared/fotoRitocco.js; l'Editor, che ha già il suo pannello, passa da src/pages/editor/editor-foto.js.

(function (global) {
  'use strict';

  const TETTO_SESSIONI = 24;

  function crea({ avviso = null, riquadroAperto = null } = {}) {
    const FR = global.SN_FOTO_RITOCCO;
    const PD = global.SN_PANNELLO_DESTRO;
    let pannello = null;
    let corrente = null;
    // Le modifiche di una foto chiusa e riaperta (o sfogliata con le frecce) non si perdono finché la pagina è aperta.
    const sessioni = new Map();

    const extra = () => ({
      appartiene: FR.appartiene,
      riquadroAperto: () => !!(corrente && corrente.sess.ritaglio()) || !!(riquadroAperto && riquadroAperto()),
    });
    function accendi() {
      if (!PD || !FR) return;
      if (!pannello) pannello = PD.crea({ app: 'foto', elementi: FR.elementi(), scorrimento: () => null, ...extra() });
      else if (pannello.app !== 'foto') pannello.cambiaApp('foto', FR.elementi(), extra());
    }

    function nomeDa(src, nome) {
      if (nome) return String(nome);
      try {
        const u = new URL(src);
        if (u.protocol === 'data:' || u.protocol === 'blob:') return '';
        return decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
      } catch (_) { return ''; }
    }

    // img: l'elemento che mostra la foto. La sua `src` diventa l'anteprima; l'indirizzo vero resta in data-originale.
    function apri({ src, img, nome = '' }) {
      if (!FR || !src || !img) return null;
      accendi();
      if (corrente && corrente.src !== src) corrente.sess.sospendi();
      img.dataset.originale = src;
      let voce = sessioni.get(src);
      if (voce && voce.sess.chiusa()) { sessioni.delete(src); voce = null; }
      if (voce) {
        voce.img = img;
        voce.sess.riprendi();
      } else {
        voce = { src, img, sess: null };
        voce.sess = FR.sessione({
          src,
          nome: nomeDa(src, nome),
          avviso,
          bersaglio: () => voce.img,
          mostra: (url) => {
            const img = voce.img;
            if (!img || img.dataset.originale !== src) return;
            const voluto = url || src;
            if (img.getAttribute('src') !== voluto) img.src = voluto;
          },
        });
        sessioni.set(src, voce);
        while (sessioni.size > TETTO_SESSIONI) {
          const [k, v] = sessioni.entries().next().value;
          if (v === voce) break;
          v.sess.chiudi();
          sessioni.delete(k);
        }
      }
      corrente = voce;
      return voce.sess;
    }

    function chiudi() {
      if (corrente) corrente.sess.sospendi();
      corrente = null;
      if (pannello && pannello.app) pannello.cambiaApp('');
    }

    return {
      apri, chiudi,
      sessione: () => (corrente ? corrente.sess : null),
      pannello: () => pannello,
    };
  }

  global.SN_FOTO_VISTA = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : this);
