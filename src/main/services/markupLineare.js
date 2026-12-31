// Letture di HTML e XML arrivati da fuori che costano quanto è lungo il testo, comunque sia scritto: un'espressione come
// `<a[^>]*>` su tag mai chiusi costa il quadrato, e nel processo principale ferma tutto Filo (#3781).
// Prove: tests/unit/markupLineare.test.mjs.
'use strict';

/** I tag con uno di questi nomi («meta», «audio|video»), in ordine: { attr, inizio, fine }. Uno mai chiuso finisce il giro. */
function* tag(testo, nomi) {
  const t = String(testo || '');
  const re = new RegExp(`<(?:${nomi})(?!\\w)`, 'gi');
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const chiuso = t.indexOf('>', re.lastIndex);
    if (chiuso < 0) return;
    yield { attr: t.slice(re.lastIndex, chiuso), inizio: m.index, fine: chiuso + 1 };
    re.lastIndex = chiuso + 1;
  }
}

/** Ogni `<…>` con `su(tag)` al suo posto. Un `<` mai chiuso resta com'è, col resto. */
function conTag(testo, su) {
  const t = String(testo || '');
  let out = '';
  let i = 0;
  for (;;) {
    const apre = t.indexOf('<', i);
    const chiude = apre < 0 ? -1 : t.indexOf('>', apre + 1);
    if (chiude < 0) return out + t.slice(i);
    out += t.slice(i, apre) + su(t.slice(apre, chiude + 1));
    i = chiude + 1;
  }
}

/** Il testo dopo dichiarazione XML, commenti e, con `doctype`, il doctype: '' se uno non si chiude. */
function dopoPreambolo(testo, { doctype = false } = {}) {
  const t = String(testo || '');
  let i = 0;
  for (;;) {
    while (i < t.length && /\s/.test(t[i])) i += 1;
    let chiude;
    let coda = 1;
    if (t.startsWith('<!--', i)) { chiude = t.indexOf('-->', i + 4); coda = 3; } else if (t.startsWith('<?xml', i)) { chiude = t.indexOf('?>', i); coda = 2; } else if (doctype && /^<!doctype/i.test(t.slice(i, i + 9))) {
      chiude = t.indexOf('>', i);
      const interno = t.indexOf('[', i);
      if (interno >= 0 && interno < chiude) {
        const fine = t.indexOf(']', interno);
        chiude = fine < 0 ? -1 : t.indexOf('>', fine);
      }
    } else return t.slice(i);
    if (chiude < 0) return '';
    i = chiude + coda;
  }
}

/** Il titolo e la descrizione che una pagina dà di sé: { ogTitle, ogDescription }, vuoti se non li dichiara. */
function descrizioneDellaPagina(html) {
  const t = String(html || '');
  const dichiarati = {};
  for (const { attr } of tag(t, 'meta')) {
    const nome = /(?:property|name)=["'](og:title|og:description|description)["']/i.exec(attr);
    const valore = nome && /content=["']([^"']+)["']/i.exec(attr);
    if (valore) dichiarati[nome[1].toLowerCase()] ||= valore[1].trim();
  }
  let titolo = '';
  for (const { fine } of tag(t, 'title')) {
    const chiude = t.indexOf('<', fine);
    if (chiude < 0) break;
    titolo = /^<\/title>/i.test(t.slice(chiude, chiude + 8)) ? t.slice(fine, chiude).trim() : '';
    if (titolo) break;
  }
  return { ogTitle: dichiarati['og:title'] || titolo, ogDescription: dichiarati['og:description'] || dichiarati.description || '' };
}

module.exports = { tag, conTag, dopoPreambolo, descrizioneDellaPagina };
