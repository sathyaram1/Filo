/* Disegni: sciame-2 (vedi kit.js per le regole). */
import { S, L, D, P, circ, org, glow } from './kit.js';

export default {
    // Forbicione di profilo: testa a punta a sinistra, due pinze (cerci) in coda.
    FORBICISSIMA: () => `
      <g class="leg leg-a" ${org(25, 66.5)}>${L('M25 66.5 L20 77')}</g>
      <g class="leg leg-b" ${org(39, 67.5)}>${L('M39 67.5 L38 78')}</g>
      <g class="leg leg-a" ${org(53, 67.8)}>${L('M53 67.8 L57 78')}</g>
      <g class="ant" ${org(22, 55.5)}>${D('M22 55.5 C19 51 15.5 48.5 11.5 47.5')}</g>
      <g class="arm arm-l" ${org(62, 50)}>${S('M57.5 47 C61 40 65 34 69 32.5 L76 31.5 C72 38 67 45 63.5 50 L67 54')}</g>
      <g class="arm arm-r" ${org(64, 59.5)}>${S('M63.5 56.5 C70 51 78 46 85 41 C86 50 76 58 64 62.5')}</g>
      ${L('M66 50.5 C58 45 48 44 38 47 C26 51 17 57 13 66 C24 66.5 40 68 56 67.5 L70 66.5 L69 62.5')}
      ${D('M39 47 C43 53 45 60 45 67.5')}
      ${D('M48 45.5 C51 52 53 60 53 67.5')}
      ${D('M55.5 47 C58 53 59 60 59 67')}
      <g class="eyes">
        <g class="eye" ${org(23, 61)}>${D(circ(23, 61, 2.6))}${P(circ(22.6, 61, 0.8))}</g>
      </g>
      <g class="xeyes">${D('M20.5 58.5 L25.5 63.5 M25.5 58.5 L20.5 63.5')}</g>`,

    // Cicala di profilo: ala a cuneo sopra, testa tonda a destra con l'occhio grande.
    CICACIARA: () => `
      <g class="leg leg-a" ${org(50, 68)}>${L('M50 68 L47 77')}</g>
      <g class="leg leg-b" ${org(61, 67.8)}>${L('M61 67.8 L61 78')}</g>
      <g class="leg leg-a" ${org(72, 67.5)}>${L('M72 67.5 L75 77')}</g>
      ${L('M21.5 53 C18 58 17 63 17 68 C38 67 60 66.5 83 66.5 C82 58 79 50 74 44.5 C69 40 62 39 56 40')}
      ${L('M76 47 C82 47 86 51 85 54 C84.5 56.5 83 58 81.5 58.5')}
      ${D('M27 56.5 C28 60 28.5 63 28.3 66.8')}
      ${D('M35.5 57.2 C36.5 60 36.7 63 36.5 66.6')}
      <g class="wing" ${org(52, 46)}>${S('M13 44 C17 51 26 56 37 56 C41 56 45 55.5 48 55 L55 37.5 C41 38.5 27 40.5 13 44 Z')}</g>
      <g class="eyes">
        <g class="eye" ${org(64.4, 53.5)}>${D(circ(64.4, 53.5, 6.8))}<g class="pupil" ${org(66, 53.5)}>${P(circ(66, 53.5, 1.8))}</g></g>
      </g>
      <g class="xeyes">${D('M60 49 L68.8 58 M68.8 49 L60 58')}</g>`,

    // Termite operaia di fronte: sagoma a blocchi, due occhi, riga del muso;
    // i sei trattini sui fianchi sono le zampe, in treppiedi alterni.
    TERMITICI: () => `
      ${S('M35.5 19 L62.5 14.5 L72 29.5 L64.5 44 L75 72 L66.5 86.5 L37 88 L25.5 75.5 L35 43.5 L25 32.5 Z')}
      ${D('M50.7 24.2 L50 42.5')}
      <g class="leg leg-a" ${org(32.5, 52.6)}>${D('M32.5 52.6 L44 52.6')}</g>
      <g class="leg leg-b" ${org(29.5, 62)}>${D('M29.5 62 L42.8 65')}</g>
      <g class="leg leg-a" ${org(27.3, 70)}>${D('M27.3 70 L36.7 75.6')}</g>
      <g class="leg leg-b" ${org(66, 48)}>${D('M66 48 L56 49.4')}</g>
      <g class="leg leg-a" ${org(68.8, 55.7)}>${D('M68.8 55.7 L58 60.5')}</g>
      <g class="leg leg-b" ${org(72.8, 66.5)}>${D('M72.8 66.5 L63.8 72.5')}</g>
      <g class="eyes">
        <g class="eye" ${org(40.6, 27.1)}>${P(circ(40.6, 27.1, 1.9))}</g>
        <g class="eye" ${org(60.6, 26.6)}>${P(circ(60.6, 26.6, 1.9))}</g>
      </g>
      <g class="xeyes">${D('M38 24.5 L43.2 29.7 M43.2 24.5 L38 29.7')}${D('M58 24 L63.2 29.2 M63.2 24 L58 29.2')}</g>`,

    // Termite soldato: come l'operaia, ma con le due corna-mandibole in cima.
    TERMICIDIALI: () => `
      ${S('M28 38.7 L41 11.4 L42.2 24.7 L54.3 23.9 L53.1 10.6 L69.6 36 L63.2 48.9 L72 73.1 L64.4 86.8 L38.6 88 L28.9 76.7 L37.4 48.1 Z')}
      ${D('M50.8 31 L50.5 46.6')}
      <g class="leg leg-a" ${org(35, 56.5)}>${D('M35 56.5 L45.4 56.3')}</g>
      <g class="leg leg-b" ${org(32.4, 65)}>${D('M32.4 65 L44.2 67.6')}</g>
      <g class="leg leg-a" ${org(30.2, 72.3)}>${D('M30.2 72.3 L38.6 76.7')}</g>
      <g class="leg leg-b" ${org(64.7, 53)}>${D('M64.7 53 L55.9 54')}</g>
      <g class="leg leg-a" ${org(67, 59.5)}>${D('M67 59.5 L57.5 63.6')}</g>
      <g class="leg leg-b" ${org(70.4, 68.8)}>${D('M70.4 68.8 L62.4 74.3')}</g>
      <g class="eyes">
        <g class="eye" ${org(42.2, 33.3)}>${P(circ(42.2, 33.3, 1.9))}</g>
        <g class="eye" ${org(59.9, 32.6)}>${P(circ(59.9, 32.6, 1.9))}</g>
      </g>
      <g class="xeyes">${D('M39.6 30.7 L44.8 35.9 M44.8 30.7 L39.6 35.9')}${D('M57.3 30 L62.5 35.2 M62.5 30 L57.3 35.2')}</g>`,

    // Regina: corona a gemma in cima, corpo alto con tre occhietti, zampe ad arco.
    REGINA_TERRORMITE: () => `
      <g class="leg leg-a" ${org(41, 71.5)}>${L('M41 71.5 C36 71.5 31.5 73.5 31 77 L31 81.5')}</g>
      <g class="leg leg-b" ${org(47, 72.5)}>${L('M47 72.5 C42.5 75 40.5 80 41 87.5')}</g>
      <g class="leg leg-a" ${org(57, 72)}>${L('M57 72 C64 72.5 69 78 69.5 86.5')}</g>
      ${S('M42 35 L57.5 34.5 L58 38.5 C57 44 56 50 55.5 56 C56.5 62 58 67 59.5 72 C53 73 47 73 40.5 71.5 C42 66 44 60 44 55 C44 49 43 44 41 40 Z')}
      <g class="eyes">
        <g class="eye" ${org(51, 38.3)}>${D(circ(51, 38.3, 1.4))}</g>
        <g class="eye" ${org(47.9, 43)}>${D(circ(47.9, 43, 1.4))}</g>
        <g class="eye" ${org(54.6, 43.5)}>${D(circ(54.6, 43.5, 1.4))}</g>
      </g>
      <g class="xeyes">${D('M49.5 36.8 L52.5 39.8 M52.5 36.8 L49.5 39.8')}${D('M46.4 41.5 L49.4 44.5 M49.4 41.5 L46.4 44.5')}${D('M53.1 42 L56.1 45 M56.1 42 L53.1 45')}</g>
      <g class="head" ${org(48.5, 33.5)}>
        ${S('M32.5 25 C33 19 33.5 14 35 10 L38.4 19.5 L41.8 11 L45.2 19.5 L48.5 9.5 L51.8 19.5 L55.2 11 L58.6 19.5 L62 10 C63.5 14 64 19 64.5 25 L57.5 33 L39.5 33 Z')}
        ${D('M32.5 25 L64.5 25')}
        ${D('M48.5 15 L48.5 33')}
      </g>`,
};
