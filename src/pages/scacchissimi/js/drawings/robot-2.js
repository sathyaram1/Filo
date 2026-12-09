/* Disegni: robot-2 (vedi kit.js per le regole). */
import { S, L, D, P, circ, org, glow } from './kit.js';

export default {
    // Una L: colonna con la testa a becco in cima (l'occhio) e un piede a gradino.
    LEAP: () => `
      ${S('M24 81.5 L76 81.5 L76 89 L24 89 Z')}
      ${S('M32.4 14 L40.9 14 L40.9 71 L62 71 L62 67.8 L65.2 65 L73.6 65 L73.6 81.5 L27.2 81.5 L27.2 31.9 L24.4 28.8 L24.4 25 Z')}
      <g class="head" ${org(40.9, 40.8)}>
        ${L('M40.9 14 L56.7 14 L72.5 32.6 L68.9 40.8 L40.9 40.8')}
        ${glow(56, 27.5, 8)}
        <g class="eyes">
          <g class="eye" ${org(56, 27.5)}>${D('M47.5 27.5 Q56 20.5 64.5 27.5 Q56 34.5 47.5 27.5 Z')}<g class="pupil" ${org(56, 27.5)}>${P(circ(56, 27.5, 2.8))}</g></g>
        </g>
        <g class="xeyes">${D('M51.5 23.5 L60.5 31.5 M60.5 23.5 L51.5 31.5')}</g>
      </g>`,

    // Una gemma esagonale con l'occhio, e raggi tutt'intorno. Non ha piedistallo: non si muove.
    SEED: () => `
      <g class="waves">
        <g class="wave w1" ${org(50, 54)}>${L('M50 12 L50 21')}${L('M13 54 L24 54')}${L('M76 54 L87 54')}${L('M50 85 L50 90')}</g>
        <g class="wave w2" ${org(50, 54)}>${L('M28.1 32.1 L21 25')}${L('M71.9 32.1 L79 25')}${L('M28.1 75.9 L21 83')}${L('M71.9 75.9 L79 83')}</g>
      </g>
      ${S('M50 26.7 L68.1 41.7 L68.1 63.5 L50 81.5 L31.9 63.5 L31.9 41.7 Z')}
      ${D('M37.9 36.8 L37.9 60 L50 69.5 L62.1 60 L62.1 36.8')}
      ${D('M37.9 60 L31.9 63.5')}${D('M62.1 60 L68.1 63.5')}${D('M50 69.5 L50 81.5')}
      ${D('M42 44.5 Q50 39.5 58 44.5')}${D('M43 55.5 Q50 59.5 57 55.5')}
      ${glow(50, 50, 10)}
      <g class="eyes">
        <g class="eye" ${org(50, 50)}>${D('M40.5 50 Q50 42.5 59.5 50 Q50 57.5 40.5 50 Z')}<g class="pupil" ${org(50, 50)}>${D(circ(50, 50, 3.8))}${P(circ(50, 50, 1.9))}</g></g>
      </g>
      <g class="xeyes">${D('M44.5 45 L55.5 55 M55.5 45 L44.5 55')}</g>`,

    // Un obelisco: punta a triangolo, collo, fusto con l'occhio verticale, zoccolo a gradini.
    WARD: () => `
      ${S('M26 83.5 L74 83.5 L74 90 L26 90 Z')}
      ${S('M30.7 73 L69.3 73 L70.8 83.5 L29.2 83.5 Z')}
      ${L('M36.5 66.3 C36.2 69.3 35 71.3 33.8 73')}${L('M63.5 66.3 C63.8 69.3 65 71.3 66.2 73')}
      ${S('M41.6 34.4 L58.4 34.4 L64 66.3 L36 66.3 Z')}
      ${S('M42.9 31 L57.1 31 L57.1 34.4 L42.9 34.4 Z')}
      ${S('M45.4 27.6 L54.6 27.6 L54.6 31 L45.4 31 Z')}
      ${S('M50 13 L60 24 L60 27.6 L40 27.6 L40 24 Z')}
      <g class="wave w1" ${org(50, 21)}>${D('M50 17.8 L53 23 L47 23 Z')}</g>
      ${glow(50, 51, 9)}
      <g class="eyes">
        <g class="eye" ${org(50, 51)}>${D('M50 42 Q56.5 51 50 60 Q43.5 51 50 42 Z')}<g class="pupil" ${org(50, 51)}>${P('M50 46 Q53.3 51 50 56 Q46.7 51 50 46 Z')}</g></g>
      </g>
      <g class="xeyes">${D('M45.5 46 L54.5 56 M54.5 46 L45.5 56')}</g>`,

    // Un cavallo robot: testa di profilo con la cresta a pettine, su colletto e zoccolo.
    KICK: () => `
      ${S('M30.2 75.2 L70.6 75.2 L70.6 88.9 L30.2 88.9 Z')}
      ${S('M35.2 69.6 L65.7 69.6 L65.7 75.2 L35.2 75.2 Z')}
      <g class="head" ${org(52, 69.6)}>
        ${L('M39.3 69.6 L37.6 63.3 L50.8 45.7 L37 51 L34.5 49.3 L33 46.8 L29.4 46.8 L29.4 39.4 L43.4 26.7 L46.7 26.7 L46.7 20.4 L39.3 16.3 L39.3 13 L68.2 24.6 L68.2 69.6')}
        ${D('M46.7 26.7 L63.2 26.7 L63.2 65')}
        ${D('M63.2 32 L68.2 32 M63.2 38 L68.2 38 M63.2 44 L68.2 44 M63.2 50 L68.2 50 M63.2 56 L68.2 56 M63.2 62 L68.2 62')}
        ${glow(45, 35.5, 6)}
        <g class="eyes">
          <g class="eye" ${org(45, 35.5)}>${D(circ(45, 35.5, 3.2))}<g class="pupil" ${org(45, 35.5)}>${P(circ(45, 35.5, 1.5))}</g></g>
        </g>
        <g class="xeyes">${D('M41.5 32 L48.5 39 M48.5 32 L41.5 39')}</g>
      </g>`,

    // Un braccio a L piegato a soffietto: il blocco orizzontale ha l'occhio, le due punte emettono.
    LANCE: () => `
      <g class="arm arm-l" ${org(37.5, 63)}>
        ${S('M17 25 L36 31.6 L37.5 63 L16 72 Z')}
        <g class="wave w1" ${org(28.5, 19.5)}>${S('M21.7 15.4 L35.4 20.1 L32.7 23 L24.3 21.5 Z')}</g>
      </g>
      ${L('M16 72 L29.3 87.7')}
      ${D('M37.5 63 L19.8 79.5 M37.5 63 L24.2 84.4')}
      ${S('M37.5 63 L75 63 L75 87.7 L29.3 87.7 Z')}
      <g class="wave w1" ${org(80.6, 75.3)}>${S('M78.7 70.6 L82.5 67.8 L82.5 83 L78.7 80.1 Z')}</g>
      ${glow(56, 75.3, 9)}
      <g class="eyes">
        <g class="eye" ${org(56, 75.3)}>${D('M46 75.3 Q56 67.5 66 75.3 Q56 83.1 46 75.3 Z')}<g class="pupil" ${org(56, 75.3)}>${P(circ(56, 75.3, 3.4))}</g></g>
      </g>
      <g class="xeyes">${D('M50.5 70.5 L61.5 80 M61.5 70.5 L50.5 80')}</g>`,

    // Una torre col visore a righe e l'occhio, e una croce-antenna in cima.
    SEND: () => `
      <g class="ant" ${org(50, 24.3)}>
        ${S('M48 11 L52 11 L52 14 L55.5 14 L55.5 18 L52 18 L52 21 L48 21 L48 18 L44.5 18 L44.5 14 L48 14 Z')}
        ${D('M50 21 L50 24.3')}
      </g>
      ${S('M32 77.5 L68 77.5 L68 89 L32 89 Z')}
      ${S('M35 24.3 L65 24.3 Q62.5 38 65 51.6 L56.7 57.2 L56.7 69.5 C56.7 73 60 75 63.5 77.5 L36.5 77.5 C40 75 43.3 73 43.3 69.5 L43.3 57.2 L35 51.6 Q37.5 38 35 24.3 Z')}
      ${D('M43.3 70 L56.7 70')}
      ${D('M41.5 29 L58.5 29 L58.5 36 L41.5 36 Z')}
      ${D('M44 36 L47 29 M48.5 36 L51.5 29 M53 36 L56 29')}
      ${glow(50, 47.4, 10)}
      <g class="eyes">
        <g class="eye" ${org(50, 47.4)}>${D('M40.5 47.4 Q50 39.5 59.5 47.4 Q50 55.3 40.5 47.4 Z')}<g class="pupil" ${org(50, 47.4)}>${P(circ(50, 47.4, 3.8))}</g></g>
      </g>
      <g class="xeyes">${D('M44.5 42.4 L55.5 52.4 M55.5 42.4 L44.5 52.4')}</g>`,

    // Un microdrone: freccia in cima, cappello, testa con l'occhio e due alette ai lati, su un piedistallo.
    COURIER: () => `
      <g class="ant" ${org(50, 28)}>
        ${S('M50 12 L56.5 22.6 L43.6 22.6 Z')}
        ${D('M50 22.6 L50 28')}
      </g>
      ${S('M31.2 85 L68.8 85 L68.8 89.1 L31.2 89.1 Z')}
      ${S('M33.7 78.1 L66.3 78.1 L66.3 84.5 L33.7 84.5 Z')}
      ${S('M44.4 55.3 L55.6 55.3 C56 64 58 70 60.5 73 C62 74.5 62.6 76 62.6 78.1 L37.4 78.1 C37.4 76 38 74.5 39.5 73 C42 70 44 64 44.4 55.3 Z')}
      ${D('M39.5 73 L60.5 73')}${D('M50 55.3 L50 73')}
      ${S('M39.8 28 L60.2 28 L55.8 38.3 L44.2 38.3 Z')}
      ${S('M37.5 38.3 L62.5 38.3 L62.5 55.3 L37.5 55.3 Z')}
      <g class="arm arm-l" ${org(37.5, 47)}>${L('M37.5 38.9 L30.1 35.9 L30.1 50.8 L37.5 55.3')}</g>
      <g class="arm arm-r" ${org(62.5, 47)}>${L('M62.5 38.9 L69.9 35.9 L69.9 50.8 L62.5 55.3')}</g>
      ${glow(50, 47, 8)}
      <g class="eyes">
        <g class="eye" ${org(50, 47)}>${D('M41 47 Q50 40 59 47 Q50 54 41 47 Z')}<g class="pupil" ${org(50, 47)}>${D(circ(50, 47, 3.8))}${P(circ(50, 47, 1.9))}</g></g>
      </g>
      <g class="xeyes">${D('M45 42.5 L55 51.5 M55 42.5 L45 51.5')}</g>`,
};
