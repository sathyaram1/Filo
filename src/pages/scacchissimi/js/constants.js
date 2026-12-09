// Costanti globali per Scacchissimi
//costante salvataggio offline 
const LOCAL_SAVE_KEY = 'artropodiScacchistici_localGame';

// Fasi del gioco
const SETUP = "setup";
const PLAY = "play";
const TERMICIDIALI_MOVE = "termicidiali_move";
const DRAW = "draw";
const WHITE_WIN="WHITE_WIN"
const BLACK_WIN="BLACK_WIN"
const CICACIARA_MOVE = "mossa_extra_cicaciara"

// Identificatori dei giocatori

const WHITE =  "white";
const BLACK ='black';
// Punti iniziali per la fase di setup
const INITIAL_POINTS = 40;

// Dimensioni della scacchiera
const BOARD_WIDTH = 8;
const BOARD_HEIGHT = 10;
const ROBOT_RECHARGE_TURNS = 3;

// Pattern di movimento del Cavallo (usato da Cavallo e Necromantide)
const KNIGHT_MOVES = [
    { dx: 1, dy: -2 }, { dx: 2, dy: -1 },
    { dx: 2, dy: 1 }, { dx: 1, dy: 2 },
    { dx: -1, dy: 2 }, { dx: -2, dy: 1 },
    { dx: -2, dy: -1 }, { dx: -1, dy: -2 }
];

// Vettori di direzione per calcoli di movimento
const DIRECTIONS = {
    N: { x: 0, y: -1 }, // Nord
    NE: { x: 1, y: -1 }, // Nord-Est
    E: { x: 1, y: 0 }, // Est
    SE: { x: 1, y: 1 }, // Sud-Est
    S: { x: 0, y: 1 }, // Sud
    SW: { x: -1, y: 1 }, // Sud-Ovest
    W: { x: -1, y: 0 }, // Ovest
    NW: { x: -1, y: -1 } // Nord-Ovest
};

// Definizione dei tipi di pezzi: nome, costo, conteggio massimo, immagini, descrizione, mosse base, ecc.
const P_INFO = {
    //   Pezzi di Arthropod Chess  
    SGUSCIO: {
        name: 'Sguscio',
        cost: 1,
        maxCount: Infinity,
        image: 'sguscio.png',
        imageNero: 'sguscioNero.png',
        description: 'Non si muove. Fa da barriera e si può piazzare anche nelle righe neutre 4-7. Di norma i tuoi pezzi possono atterrarci sopra, distruggendolo.',
        isKing: false,
        swarmCount: 3,
        relativeMoves: [], // Non si muove attivamente
        notation: 'Sg',
        type: 'SGUSCIO'
    },
    CERVOCERONTE: {
        name: 'Cervoceronte',
        cost: 6,
        maxCount: Infinity,
        image: 'cervoceronte.png',
        imageNero: 'cervoceronteNero.png',
        description: 'Si muove e cattura di 1 casella in orizzontale, oppure avanza dritto fino al bordo o al primo ostacolo, senza fermarsi a metà. Se l\'ostacolo è un nemico o uno Sguscio lo distrugge e si ferma 2 caselle prima; se è un altro tuo pezzo si ferma subito prima. Sull\'ultima riga evolve in Cervorollante.',
        relativeMoves: [{dx: 1, dy: 0}, {dx: -1, dy: 0}, {dx: 0, dy: -1}], // Mosse base (1 passo lat/avanti); la corsa e il rimbalzo sono gestiti nella logica. Non solo grafica: ai.js usa relativeMoves.length
        isKing: false,
        isSwarm: false,
        swarmCount: 1,
        notation: 'Cc',
        type: 'CERVOCERONTE'
    },
    CERVOROLLANTE: {
        name: 'Cervorollante',
        cost: 10,
        maxCount: Infinity,
        image: 'cervorollante.png',
        imageNero: 'cervorollanteNero.png',
        description: 'Corre in orizzontale, verticale o diagonale come una Regina, ma non si ferma a metà: arriva al bordo, si ferma davanti a un tuo pezzo o cattura il primo nemico. Lungo la corsa distrugge senza fermarsi ogni Sguscio (anche tuo) e gli Zompini, i Termitici e i Termicidiali nemici.',
        relativeMoves: [ // Fino a 2 passi come Regina
            {dx: 0, dy: -1}, {dx: 1, dy: -1}, {dx: 1, dy: 0}, {dx: 1, dy: 1}, {dx: 0, dy: 1}, {dx: -1, dy: 1}, {dx: -1, dy: 0}, {dx: -1, dy: -1},
            {dx: 0, dy: -2}, {dx: 2, dy: -2}, {dx: 2, dy: 0}, {dx: 2, dy: 2}, {dx: 0, dy: 2}, {dx: -2, dy: 2}, {dx: -2, dy: 0}, {dx: -2, dy: -2}
        ], // Direzioni della Regina (si ferma solo a fine corsa); la distruzione è gestita nella logica
        isKing: false,
        isSwarm: false,
        swarmCount: 1,
        notation: 'Cr',
        type: 'CERVOROLLANTE'
    },
    ONISCOGLIO: {
        name: 'Oniscoglio',
        cost: 1,
        maxCount: Infinity,
        image: 'oniscoglio.png',
        imageNero: 'oniscoglioNero.png',
        description: 'Avanza di 1 casella, anche catturando. Durante il turno avversario la casella davanti a lui, se libera, ha un tuo Sguscio temporaneo. Sull\'ultima riga evolve in Oniscontro.',
        relativeMoves: [{dx: 0, dy: -1}], // 1 passo avanti; la creazione dello Sguscio è gestita nella logica
        isKing: false,
        isSwarm: false,
        swarmCount: 1,
        notation: 'Og',
        type: 'ONISCOGLIO'
    },
    ONISCONTRO: {
        name: 'Oniscontro',
        cost: 6,
        maxCount: Infinity,
        image: 'onisconto.png', // Nome corretto
        imageNero: 'oniscontroNero.png', // Assumendo che questo sia corretto, altrimenti correggere
        description: 'Si muove e cattura di 1 casella in qualsiasi direzione. Durante il turno avversario ogni casella libera intorno a lui ha un tuo Sguscio temporaneo.',
        relativeMoves: [{dx: 0, dy: -1}, {dx: 1, dy: -1}, {dx: 1, dy: 0}, {dx: 1, dy: 1}, {dx: 0, dy: 1}, {dx: -1, dy: 1}, {dx: -1, dy: 0}, {dx: -1, dy: -1}], // 1 passo in tutte le direzioni; la creazione dello Sguscio è gestita nella logica
        isKing: false,
        isSwarm: false,
        swarmCount: 1,
        notation: 'Ot',
        type: 'ONISCONTRO'
    },
    FORBICISSIMA: {
        name: 'Forbicissima',
        cost: 5,
        maxCount: Infinity,
        image: 'forbicissima.png', // Nome corretto
        imageNero: 'forbicissimaNero.png', // Assumendo che questo sia corretto, altrimenti correggere
        description: 'Si muove e cattura di 1 o 2 caselle in diagonale, scavalcando il pezzo in mezzo. Quando ti viene catturato un pezzo accanto a lei, da chiunque (anche da un tuo pezzo), cattura tutti i nemici nelle 8 caselle intorno a lei.',
        relativeMoves: [{dx: 1, dy: -1}, {dx: -1, dy: -1}, {dx: 1, dy: 1}, {dx: -1, dy: 1}, {dx: 2, dy: -2}, {dx: -2, dy: -2}, {dx: 2, dy: 2}, {dx: -2, dy: 2}], // Diagonali 1 e 2 passi; la reazione è gestita nella logica
        isKing: false,
        isSwarm: false,
        swarmCount: 1,
        notation: 'FR',
        type: 'FORBICISSIMA'
    },
    NECROMANTIDE: {
        name: 'Necromantide',
        cost: 6,
        maxCount: Infinity,
        image: 'necromantide.png',
        imageNero: 'necromantideNero.png',
        description: 'Si muove e cattura come il cavallo. In alternativa resta ferma e trasforma in tuoi Zompini tutti i nemici nelle 3 caselle davanti a lei.',
        relativeMoves: [
            // Mosse normali a L (senza flag)
            ...KNIGHT_MOVES.map(move => ({ ...move })), // Copia per evitare modifiche a KNIGHT_MOVES originale
            // Mosse abilità speciale (con flag)
            { dx: -1, dy: -1, isSpecialAbility: true },
            { dx: 0, dy: -1, isSpecialAbility: true },
            { dx: 1, dy: -1, isSpecialAbility: true }
        ], // Mosse a L + mosse speciali di cattura/creazione
        isKing: false,
        isSwarm: false,
        swarmCount: 1,
        notation: 'NC',
        type: 'NECROMANTIDE'
    },
    ZOMPINO: {
        name: 'Zompino',
        cost: 1,
        maxCount: Infinity,
        image: 'zompino.png',
        imageNero: 'zompinoNero.png',
        description: 'Si muove e cattura di 1 casella in diagonale, anche all\'indietro.',
        isKing: false,
        swarmCount: 2,
        relativeMoves: [{dx: 1, dy: -1}, {dx: -1, dy: -1}, {dx: 1, dy: 1}, {dx: -1, dy: 1}], // 1 passo diagonale
        notation: 'ZM',
        type: 'ZOMPINO'
    },
    CICACIARA: {
        name: 'Cicaciara',
        cost: 2,
        maxCount: Infinity,
        image: 'cicaciara.png',
        imageNero: 'cicaciaraNero.png',
        description: 'Salta di esattamente 2 caselle in qualsiasi direzione oppure come il cavallo, solo su una casella vuota o su un tuo Sguscio. Non cattura e lascia uno Sguscio sulla casella da cui parte. Se nel turno avversario ti è stato catturato un pezzo, all\'inizio del tuo turno una Cicaciara fa una mossa extra obbligatoria, poi giochi il turno normale.',
        relativeMoves: [ // 2 passi in tutte le direzioni + mosse a L
            // Cicaciara: Aggiunto canCapture: false a tutte le mosse
            {dx: 0, dy: -2, canCapture: false}, {dx: 2, dy: -2, canCapture: false}, {dx: 2, dy: 0, canCapture: false}, {dx: 2, dy: 2, canCapture: false}, {dx: 0, dy: 2, canCapture: false}, {dx: -2, dy: 2, canCapture: false}, {dx: -2, dy: 0, canCapture: false}, {dx: -2, dy: -2, canCapture: false},
            {dx: 1, dy: -2, canCapture: false}, {dx: 2, dy: -1, canCapture: false}, {dx: 2, dy: 1, canCapture: false}, {dx: 1, dy: 2, canCapture: false}, {dx: -1, dy: 2, canCapture: false}, {dx: -2, dy: 1, canCapture: false}, {dx: -2, dy: -1, canCapture: false}, {dx: -1, dy: -2, canCapture: false}
        ], // Esattamente 2 passi + L; non cattura, lascia Sguscio (gestito nella logica)
        isKing: false,
        isSwarm: false,
        swarmCount: 1,
        notation: 'CC',
        type: 'CICACIARA'
    },
    TERMITICI: {
        name: 'Termitici',
        cost: 9,
        maxCount: Infinity,
        image: 'termitici.png',
        imageNero: 'termiticiNero.png',
        description: 'Si sposta di 1 casella di lato, indietro o in diagonale indietro, solo su una casella vuota o su uno Sguscio. Se ne fai avanzare uno, avanzano di 1 tutti i tuoi Termitici che possono, catturando i nemici che hanno davanti. Quando uno raggiunge l\'ultima riga tutti i tuoi Termitici, anche quelli futuri, diventano Termicidiali.',
        isKing: false,
        swarmCount: 6,
        // Termitici: Aggiunto canCapture: false alle mosse laterali/indietro
        relativeMoves: [
            {dx: 1, dy: 0, canCapture: false}, {dx: -1, dy: 0, canCapture: false}, // Laterali
            {dx: 0, dy: -1}, // Avanti (può catturare)
            {dx: 0, dy: 1, canCapture: false}, // Indietro
            {dx: -1, dy: 1, canCapture: false}, {dx: 1, dy: 1, canCapture: false} // Diagonali indietro (non cattura)
        ], // Movimento coordinato e evoluzione gestiti nella logica
        notation: 'TR',
        type: 'TERMITICI'
   },
   TERMICIDIALI: {
       name: 'Termicidiali',
       cost: 15,
        maxCount: Infinity,
        image: 'termicidiali.png',
        imageNero: 'termicidialiNero.png',
        description: 'Si muove e cattura di 1 casella in qualsiasi direzione. Dopo averne mosso uno devi muovere, uno alla volta, anche tutti gli altri che possono.',
        isKing: false,
        swarmCount: 4,
        relativeMoves: [{dx: 0, dy: -1}, {dx: 1, dy: -1}, {dx: 1, dy: 0}, {dx: 1, dy: 1}, {dx: 0, dy: 1}, {dx: -1, dy: 1}, {dx: -1, dy: 0}, {dx: -1, dy: -1}], // 1 passo in tutte le direzioni; movimento coordinato gestito nella logica
        notation: 'TD',
        type: 'TERMICIDIALI'
    },
    REGINA_TERRORMITE: {
        name: 'Regina Terrormite',
        cost: 9,
        maxCount: Infinity,
        image: 'regina terrormite.png', // Nome corretto con spazio
        imageNero: 'reginaterrormiteNero.png', // Assumendo che questo sia corretto, altrimenti correggere
        description: 'Salta di esattamente 2 caselle in qualsiasi direzione oppure come il cavallo, anche catturando. Quando cattura un nemico, sulla casella da cui è partita nasce un tuo Termitico.',
        relativeMoves: [ // 2 passi in tutte le direzioni + mosse a L
            {dx: 0, dy: -2}, {dx: 2, dy: -2}, {dx: 2, dy: 0}, {dx: 2, dy: 2}, {dx: 0, dy: 2}, {dx: -2, dy: 2}, {dx: -2, dy: 0}, {dx: -2, dy: -2},
            {dx: 1, dy: -2}, {dx: 2, dy: -1}, {dx: 2, dy: 1}, {dx: 1, dy: 2}, {dx: -1, dy: 2}, {dx: -2, dy: 1}, {dx: -2, dy: -1}, {dx: -1, dy: -2}
        ], // Esattamente 2 passi + L
        isKing: false,
        isSwarm: false,
        swarmCount: 1,
        notation: 'Rt',
        type: 'REGINA_TERRORMITE'
    },
    SGUSCIOPENDRA: {
        name: 'Sgusciopendra',
        cost: 3, 
        maxCount: 1,
        image: 'sgusciopendra.png',
        imageNero: 'sgusciopendraNero.png',
        description: 'Si muove e cattura di 1 casella in qualsiasi direzione, oppure salta su un qualsiasi tuo Sguscio della scacchiera, distruggendolo. È il re degli Insetti: se viene catturata hai perso.',
        isKing: true, // Identifica il pezzo come Re
        relativeMoves: [{dx: 0, dy: -1}, {dx: 1, dy: -1}, {dx: 1, dy: 0}, {dx: 1, dy: 1}, {dx: 0, dy: 1}, {dx: -1, dy: 1}, {dx: -1, dy: 0}, {dx: -1, dy: -1}], // 1 passo in tutte le direzioni; il salto su uno Sguscio è gestito nella logica
        isSwarm: false, 
        swarmCount: 1,  
        notation: 'SP', // Notazione 'K' per King
        type: 'SGUSCIOPENDRA'
    },
    //   Pezzi Robot  
    CROWN: {
        name: 'CROWN',
        cost: 7,
        maxCount: 1,
        image: 'crown.png',
        imageNero: 'crownNero.png',
        description: 'Si muove e cattura come una Torre, per qualsiasi distanza. È il re dei Robot: se viene catturata hai perso. Finché è in gioco quasi tutti i tuoi pezzi possono catturare anche i tuoi pezzi (non il BEACON), e ogni cattura amica evoca il robot più costoso che costa meno, per pezzo, di quello catturato.',
        isKing: true,
        swarmCount: 1,
        relativeMoves: [
            { dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: -1 }, { dx: 0, dy: 1 },
            { dx: 2, dy: 0 }, { dx: -2, dy: 0 }, { dx: 0, dy: -2 }, { dx: 0, dy: 2 }
        ],
        notation: 'CR',
        type: 'CROWN'
    },
    SPARK: {
        name: 'SPARK',
        cost: 2,
        maxCount: Infinity,
        image: 'spark.png',
        imageNero: 'sparkNero.png',
        description: 'Avanza di 1 casella, anche catturando; da casella carica può avanzare di 2 se la casella in mezzo è libera. Carica le due caselle in diagonale davanti a sé.',
        isKing: false,
        swarmCount: 1,
        relativeMoves: [
            { dx: 0, dy: -1 },
            { dx: 0, dy: -2 }
        ],
        notation: 'Sp',
        type: 'SPARK'
    },
    BEAM: {
        name: 'BEAM',
        cost: 8,
        maxCount: Infinity,
        image: 'beam.png',
        imageNero: 'beamNero.png',
        description: 'Si muove e cattura di 1 casella in orizzontale o verticale; da casella carica può muovere di 2 se la casella in mezzo è libera. Carica tutte le caselle del colore su cui si trova.',
        isKing: false,
        swarmCount: 1,
        relativeMoves: [
            { dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: -1 }, { dx: 0, dy: 1 },
            { dx: 2, dy: 0 }, { dx: -2, dy: 0 }, { dx: 0, dy: -2 }, { dx: 0, dy: 2 }
        ],
        notation: 'Bm',
        type: 'BEAM'
    },
    JET: {
        name: 'JET',
        cost: 2,
        maxCount: Infinity,
        image: 'jet.png',
        imageNero: 'jetNero.png',
        description: 'Avanza di 1 casella, anche catturando; da casella carica può balzare di 2 in avanti scavalcando il pezzo in mezzo. Carica tutta la riga dietro di sé. Sull\'ultima riga diventa un BEACON.',
        isKing: false,
        swarmCount: 1,
        relativeMoves: [
            { dx: 0, dy: -1 },
            { dx: 0, dy: -2 }
        ],
        notation: 'Jt',
        type: 'JET'
    },
    BEACON: {
        name: 'BEACON',
        cost: 5,
        maxCount: Infinity,
        image: 'beacon.png',
        imageNero: 'beaconNero.png',
        description: 'Non si muove. Carica la casella subito dietro di sé e non si scarica mai. Le catture normali non possono prenderlo, nemmeno quelle dei tuoi pezzi; lo prendono solo la Sgusciopendra e il Re col loro passo, la carica del Cervoceronte, la corsa del Cervorollante, l\'avanzata dei Termitici, la zombificazione della Necromantide, la reazione della Forbicissima e il fuoco del BLAST.',
        isKing: false,
        swarmCount: 1,
        relativeMoves: [],
        notation: 'Bc',
        type: 'BEACON'
    },
    SLIDE: {
        name: 'SLIDE',
        cost: 5,
        maxCount: Infinity,
        image: 'slide.png',
        imageNero: 'slideNero.png',
        description: 'Si muove e cattura come un Alfiere. Da casella carica può invece, senza muoversi, far scivolare un tuo pezzo della sua riga o colonna lungo quella linea, fino a una casella libera e senza scavalcare pezzi.',
        isKing: false,
        swarmCount: 1,
        relativeMoves: [
            { dx: 1, dy: -1 }, { dx: -1, dy: -1 }, { dx: 1, dy: 1 }, { dx: -1, dy: 1 },
            { dx: 2, dy: -2 }, { dx: -2, dy: -2 }, { dx: 2, dy: 2 }, { dx: -2, dy: 2 }
        ],
        notation: 'Sl',
        type: 'SLIDE'
    },
    DRIFT: {
        name: 'DRIFT',
        cost: 6,
        maxCount: Infinity,
        image: 'drift.png',
        imageNero: 'driftNero.png',
        description: 'Si muove e cattura di 1 o 2 caselle in diagonale (di 2 solo se la casella in mezzo è libera). Carica i tuoi robot sulla sua stessa riga, lui compreso. Da casella carica può concatenare fino a 7 salti, catturando lungo la strada: dopo ogni salto prosegue solo se è atterrato su una casella carica.',
        isKing: false,
        swarmCount: 1,
        relativeMoves: [
            { dx: 1, dy: -1 }, { dx: -1, dy: -1 }, { dx: 1, dy: 1 }, { dx: -1, dy: 1 },
            { dx: 2, dy: -2 }, { dx: -2, dy: -2 }, { dx: 2, dy: 2 }, { dx: -2, dy: 2 }
        ],
        notation: 'Df',
        type: 'DRIFT'
    },
    BLAST: {
        name: 'BLAST',
        cost: 7,
        maxCount: Infinity,
        image: 'blast.png',
        imageNero: 'blastNero.png',
        description: 'Si muove e cattura di 1 casella in orizzontale o verticale, oppure scambia posto con il primo pezzo della sua riga o colonna, se è tuo. Da casella carica, se il primo pezzo dietro di sé è tuo e davanti c\'è un pezzo, senza muoversi distrugge quello dietro e cattura il primo pezzo davanti, di chiunque sia.',
        isKing: false,
        swarmCount: 1,
        relativeMoves: [
            { dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: -1 }, { dx: 0, dy: 1 }
        ],
        notation: 'Bl',
        type: 'BLAST'
    },
    LEAP: {
        name: 'LEAP',
        cost: 8,
        maxCount: Infinity,
        image: 'leap.png',
        imageNero: 'leapNero.png',
        description: 'Si muove e cattura come un Cavallo. Carica tutte le caselle entro 2 passi da sé. Quando cattura un nemico torna subito carico.',
        isKing: false,
        swarmCount: 1,
        relativeMoves: KNIGHT_MOVES,
        notation: 'Lp',
        type: 'LEAP'
    },
    SEED: {
        name: 'SEED',
        cost: 4,
        maxCount: Infinity,
        image: 'seed.png',
        imageNero: 'seedNero.png',
        description: 'Non si muove. Quando viene catturato ricarica subito chi l\'ha preso (anche un nemico) e i tuoi pezzi accanto a lui.',
        isKing: false,
        swarmCount: 3,
        relativeMoves: [],
        notation: 'Se',
        type: 'SEED'
    },
    WARD: {
        name: 'WARD',
        cost: 7,
        maxCount: Infinity,
        image: 'ward.png',
        imageNero: 'wardNero.png',
        description: 'Si muove e cattura di 1 casella in qualsiasi direzione. Carica sempre le 8 caselle intorno a sé e non si scarica mai.',
        isKing: false,
        swarmCount: 1,
        relativeMoves: [
            { dx: 0, dy: -1 }, { dx: 1, dy: -1 }, { dx: 1, dy: 0 }, { dx: 1, dy: 1 },
            { dx: 0, dy: 1 }, { dx: -1, dy: 1 }, { dx: -1, dy: 0 }, { dx: -1, dy: -1 }
        ],
        notation: 'Wr',
        type: 'WARD'
    },
    KICK: {
        name: 'KICK',
        cost: 5,
        maxCount: Infinity,
        image: 'kick.png',
        imageNero: 'kickNero.png',
        description: 'Si muove e cattura come un Cavallo. Da casella carica può invece, senza muoversi, spingere un pezzo accanto a sé (anche nemico) in linea retta fino all\'ultima casella libera; un tuo pezzo spinto torna carico.',
        isKing: false,
        swarmCount: 1,
        relativeMoves: KNIGHT_MOVES,
        notation: 'Kk',
        type: 'KICK'
    },
    LANCE: {
        name: 'LANCE',
        cost: 4,
        maxCount: Infinity,
        image: 'lance.png',
        imageNero: 'lanceNero.png',
        description: 'Salta e cattura a L allungata: 3 caselle in una direzione e 1 di lato. Carica le 8 caselle d\'arrivo della sua L, anche se occupate.',
        isKing: false,
        swarmCount: 1,
        relativeMoves: [
            { dx: 3, dy: -1 }, { dx: 3, dy: 1 },
            { dx: -3, dy: -1 }, { dx: -3, dy: 1 },
            { dx: 1, dy: -3 }, { dx: -1, dy: -3 },
            { dx: 1, dy: 3 }, { dx: -1, dy: 3 }
        ],
        notation: 'Ln',
        type: 'LANCE'
    },
    SEND: {
        name: 'SEND',
        cost: 7,
        maxCount: Infinity,
        image: 'send.png',
        imageNero: 'sendNero.png',
        description: 'Si muove e cattura di 1 casella in diagonale. Da casella carica può invece, senza muoversi, creare un COURIER su una casella libera qualsiasi, tranne l\'ultima riga (quella di fondo dell\'avversario).',
        isKing: false,
        swarmCount: 1,
        relativeMoves: [
            { dx: 1, dy: -1 }, { dx: -1, dy: -1 }, { dx: 1, dy: 1 }, { dx: -1, dy: 1 }
        ],
        notation: 'Sn',
        type: 'SEND'
    },
    COURIER: {
        name: 'COURIER',
        cost: 1,
        maxCount: Infinity,
        image: 'courier.png',
        imageNero: 'courierNero.png',
        description: 'Si muove solo da casella carica: avanza di 1 su una casella libera, senza catturare, e poi giochi ancora. Carica la casella dietro di sé. Se arriva sull\'ultima riga con la sua mossa fa nascere uno SPARK nelle tue prime 3 righe.',
        isKing: false,
        swarmCount: 1,
        relativeMoves: [
            { dx: 0, dy: -1 }
        ],
        notation: 'Cu',
        type: 'COURIER'
    },

    //   Pezzi classici degli scacchi  
    PEDONE: {
        name: 'Pedone',
        cost: 1,
        maxCount: Infinity,
        image: 'pedone.png',
        imageNero: 'pedoneNero.png',
        description: 'Avanza di 1 casella; se parte dalle tue prime 3 righe può avanzare di 2, se le due caselle sono libere o hanno un tuo Sguscio. Cattura solo in diagonale in avanti, e non esiste la presa al varco. Se arriva sull\'ultima riga con un tuo click diventa a scelta Regina, Torre, Alfiere o Cavallo; mosso dal computer, o spinto lì da un robot, diventa Regina.',
        relativeMoves: [{dx: 0, dy: -1}], // 1 passo avanti (mossa base); doppio passo dalle prime 3 righe, cattura diagonale e promozione gestite nella logica. Non solo grafica: ai.js usa relativeMoves.length
        isKing: false,
        isSwarm: false, // Aggiunto per coerenza
        swarmCount: 1,  // Aggiunto per coerenza
        notation: 'PD', // Notazione standard
        type: 'PEDONE'
    },
    TORRE: {
        name: 'Torre',
        cost: 5,
        maxCount: Infinity,
        image: 'torre.png',
        imageNero: 'torreNero.png',
        description: 'Si muove in orizzontale e verticale per qualsiasi distanza.',
        relativeMoves: [ // Fino a 2 passi orizz/vert
            {dx: 1, dy: 0}, {dx: -1, dy: 0}, {dx: 0, dy: -1}, {dx: 0, dy: 1},
            {dx: 2, dy: 0}, {dx: -2, dy: 0}, {dx: 0, dy: -2}, {dx: 0, dy: 2}
        ], // Mosse base (fino a 2 passi); movimento completo gestito nella logica
        isKing: false,
        isSwarm: false, // Aggiunto per coerenza
        swarmCount: 1,  // Aggiunto per coerenza
        notation: 'TO', // Notazione standard italiana
        type: 'TORRE'
    },
    CAVALLO: {
        name: 'Cavallo',
        cost: 3,
        maxCount: Infinity,
        image: 'cavallo.png',
        imageNero: 'cavalloNero.png',
        description: 'Si muove a L (due caselle in una direzione e poi una in direzione perpendicolare). Può saltare altri pezzi.', // Virgola aggiunta
        relativeMoves: KNIGHT_MOVES, // Usa l'array definito sopra
        isKing: false,
        isSwarm: false, // Aggiunto per coerenza
        swarmCount: 1,  // Aggiunto per coerenza
        notation: 'CV', // Notazione standard italiana
        type: 'CAVALLO'
    },
    ALFIERE: {
        name: 'Alfiere',
        cost: 3,
        maxCount: Infinity,
        image: 'alfiere.png',
        imageNero: 'alfiereNero.png',
        description: 'Si muove in diagonale per qualsiasi distanza.',
        relativeMoves: [ // Fino a 2 passi diagonali
            {dx: 1, dy: -1}, {dx: -1, dy: -1}, {dx: 1, dy: 1}, {dx: -1, dy: 1},
            {dx: 2, dy: -2}, {dx: -2, dy: -2}, {dx: 2, dy: 2}, {dx: -2, dy: 2}
        ], // Mosse base (fino a 2 passi); movimento completo gestito nella logica
        isKing: false,
        isSwarm: false, // Aggiunto per coerenza
        swarmCount: 1,  // Aggiunto per coerenza
        notation: 'AL', // Notazione standard italiana
        type: 'ALFIERE',
    },
    REGINA: {
        name: 'Regina',
        cost: 9,
        maxCount: 1,
        image: 'regina.png',
        imageNero: 'reginaNero.png',
        description: 'Si muove in orizzontale, verticale e diagonale per qualsiasi distanza. Se ne può schierare una sola, ma altre possono arrivare dalla promozione del Pedone.',
        relativeMoves: [ // Fino a 2 passi come Regina
            {dx: 0, dy: -1}, {dx: 1, dy: -1}, {dx: 1, dy: 0}, {dx: 1, dy: 1}, {dx: 0, dy: 1}, {dx: -1, dy: 1}, {dx: -1, dy: 0}, {dx: -1, dy: -1},
            {dx: 0, dy: -2}, {dx: 2, dy: -2}, {dx: 2, dy: 0}, {dx: 2, dy: 2}, {dx: 0, dy: 2}, {dx: -2, dy: 2}, {dx: -2, dy: 0}, {dx: -2, dy: -2}
        ], // Mosse base (fino a 2 passi); movimento completo gestito nella logica
        isKing: false,
        isSwarm: false, // Aggiunto per coerenza
        swarmCount: 1,  // Aggiunto per coerenza
        notation: 'RG', // Notazione standard italiana (Donna)
        type: 'REGINA',
    },
    RE: {
        name: 'Re',
        cost: 1, // Costo Re classico (diverso da Sgusciopendra)
        maxCount: 1,
        image: 're.png',
        imageNero: 'reNero.png',
        description: 'Si muove e cattura di 1 casella in qualsiasi direzione. È il re dei Classici: se viene catturato hai perso, e non esiste l\'arrocco.',
        isKing: true, // Identifica il pezzo come Re
        isSwarm: false, // Aggiunto per coerenza
        swarmCount: 1,  // Aggiunto per coerenza (pezzo singolo)
        relativeMoves: [{dx: 0, dy: -1}, {dx: 1, dy: -1}, {dx: 1, dy: 0}, {dx: 1, dy: 1}, {dx: 0, dy: 1}, {dx: -1, dy: 1}, {dx: -1, dy: 0}, {dx: -1, dy: -1}], // 1 passo in tutte le direzioni; nessun arrocco
        notation: 'RE', // Notazione standard italiana
        type: 'RE'
    }
};


// Chiavi per il Local Storage
const STORAGE_KEYS = {
    GAME_STATE: 'artropodi_scacchistici_game_state', // Salva lo stato della partita
    SETTINGS: 'artropodi_scacchistici_settings' // Salva le impostazioni (non ancora usato)
};

//LLM CONSTANTS
const RAGIONAMENTI =`
1 il tuo re è minacciato da qualche pezzo nemico (valuta espressamente ogni pezzo nemico)?
2 il re avversario è minacciato da qualche tuo pezzo (se sì catturalo)?
3 per ogni tuo pezzo:
3.1 può mangiare un pezzo nemico? conviene farlo?
3.2 può essere mangiato da qualche pezzo nemico? all'avversario conviene farlo?
4 riassumi le mosse migliori emerse da questa analisi.
5 scegli la mossa finale.
6 valuta possibili conseguenze di questa mossa, se è problematica torna al punto 5 altrimenti la pianificazione è finita.
`;
const PRINCIPI= `
durante il piazzamento: 
metti il re sul bordo, non in prima fila.
se un pezzo nemico minaccia il re (anche se ancora nella fase di posizionamento) metti un pezzo per prevenire il problema immediatamente.
se il re nemico è avanzato o scoperto metti un tuo pezzo per minacciarlo (usa un pezzo a lunga gittata come torre o alfiere).
posiziona in prima linea i pezzi più economici (oniscogli, pedoni, termitici: ricorda che i termitici hanno sciame); l'oniscoglio è buono anche come barriera.
se usi la sgusciopendra devi mettere degli sgusci o delle cicaciare altrimenti non puoi usare il suo potere (ricorda che gli sgusci generati da oniscoglio e oniscontro non funzionano con il suo potere in quanto scompaiono al tuo turno)
durante la fase di gioco:
quando puoi cambiare un tuo pezzo con un pezzo nemico dal costo più alto fallo.
se hai pezzi che possono evolversi falli avanzare (purché rimangano protetti).
`;
const RETRY_LIMIT=3;
const TOKEN_LIMIT = 6000;

const LLM_SYSTEM_PROMPT = `
Stai giocando a "Scacchissimi", una variante degli scacchi su scacchiera 10x8 con nuovi pezzi (oltre ai classici degli scacchi). Tu sei il Nero.

**FAZIONI**: i pezzi sono divisi in tre fazioni: Insetti, Classici e Robot. Prima di piazzare, ogni giocatore sceglie al massimo 2 fazioni e può comprare solo pezzi di quelle, re compreso; la scelta è visibile all'avversario. Contro di te si gioca solo con Insetti e Classici (i Robot non ci sono): le tue fazioni sono Insetti e Classici. AVAILABLE elenca i pezzi che puoi comprare in quel momento.

**FASI DEL GIOCO** (il valore di PHASE):
1. **setup** (posizionamento): Ogni giocatore ha ${INITIAL_POINTS} punti per comprare pezzi e piazzarli nelle prime 3 righe della propria metà scacchiera (tu puoi piazzare sulle righe 8, 9, 10). Il primo pezzo di ciascun giocatore deve essere il suo re (Re o Sgusciopendra) e se ne può avere uno solo; anche la Regina si può schierare una volta sola. Comincia il Bianco; poi piazza chi ha più punti residui, e a parità piazza di nuovo chi ha piazzato per ultimo. Chi non ha più caselle valide perde i punti rimasti.
2. **posizionamento sciame**: sottofase del posizionamento. Hai comprato un pezzo con sciame: l'hai pagato una volta sola e ora piazzi gratis, una alla volta, le copie rimanenti.
3. **play**: la partita vera. Finito il posizionamento muove sempre per primo il Bianco, poi si alterna.
4. **mossa_extra_cicaciara**: mossa extra obbligatoria. Se nel turno dell'avversario ti è stato catturato almeno un pezzo e hai una Cicaciara, devi prima muovere una Cicaciara, poi giochi il turno normale.
5. **termicidiali_move**: hai mosso un Termicidiale; ora devi muovere, uno alla volta, ogni altro tuo Termicidiale che può ancora muovere.

**COORDINATE SCACCHIERA**: La scacchiera è 10x8 (righe 1-10, colonne a-h). Il Bianco posiziona nelle righe 1-3, il Nero nelle righe 8-10. Solo gli Sgusci possono essere piazzati anche nelle righe neutre 4-7. In BOARD i pezzi bianchi sono scritti in MAIUSCOLO e quelli neri in minuscolo.
**SGUSCI**: di norma un pezzo può atterrare su uno Sguscio alleato, distruggendolo.

**PEZZI CLASSICI:**
- **Re** (costo 1): RE dei Classici. Muove e cattura 1 casella in tutte le direzioni. Niente arrocco.
- **Regina** (costo 9, al massimo una nel posizionamento): Muove qualsiasi distanza in linea retta (orizzontale, verticale, diagonale).
- **Torre** (costo 5): Muove qualsiasi distanza in orizzontale e verticale.
- **Alfiere** (costo 3): Muove qualsiasi distanza in diagonale.
- **Cavallo** (costo 3): Muove a L (2+1 caselle), può saltare pezzi.
- **Pedone** (costo 1): Avanza 1 casella (2 se parte dalle tue prime 3 righe e le due caselle sono libere o hanno un tuo Sguscio), cattura solo in diagonale in avanti, niente presa al varco. Sull'ultima riga il tuo Pedone diventa sempre Regina; quello dell'avversario può diventare Regina, Torre, Alfiere o Cavallo.

**PEZZI INSETTI:**
- **Sgusciopendra** (costo 3): RE degli Insetti. Muove e cattura 1 casella in tutte le direzioni, oppure salta su qualsiasi tuo Sguscio della scacchiera, distruggendolo.
- **Sguscio** (costo 1, sciame 3): Immobile. Usato come supporto e barriera.
- **Cervoceronte** (costo 6): Muove e cattura 1 casella lateralmente oppure avanza dritto senza fermarsi a metà: con la colonna libera arriva in fondo; se il primo ostacolo davanti è un tuo pezzo (non Sguscio) si ferma subito prima; se è un nemico o uno Sguscio lo distrugge e si ferma 2 caselle prima di lui. Se l'ostacolo è adiacente, dopo averlo distrutto arretra di 1 casella (catturando un nemico o distruggendo un tuo Sguscio che ci trova); se dietro ha un altro tuo pezzo o il bordo resta fermo. Evolve in Cervorollante raggiungendo l'ultima riga.
- **Cervorollante** (costo 10): Corre come una Regina ma non può fermarsi a metà corsa: arriva al bordo, si ferma davanti a un tuo pezzo o cattura il primo nemico. CALPESTAMENTO: lungo la corsa distrugge senza fermarsi ogni Sguscio (anche tuo) e gli Zompini, Termitici e Termicidiali nemici.
- **Oniscoglio** (costo 1): Avanza 1 casella (cattura solo davanti a sé). SCUDO: durante il turno avversario c'è un tuo Sguscio temporaneo nella casella davanti (se libera). Evolve in Oniscontro raggiungendo l'ultima riga.
- **Oniscontro** (costo 6): Muove e cattura 1 casella in tutte le direzioni. SCUDO MULTIPLO: durante il turno avversario c'è un tuo Sguscio temporaneo in tutte le caselle adiacenti libere.
- **Forbicissima** (costo 5): Muove e cattura 1 o 2 caselle in diagonale (a 2 scavalca il pezzo in mezzo). REAZIONE: quando viene catturato un tuo pezzo adiacente a lei (da chiunque, anche da te) cattura tutti i nemici nelle 8 caselle intorno.
- **Necromantide** (costo 6): Muove e cattura a L come il Cavallo oppure usa ZOMBIFICA: resta ferma, cattura tutti i pezzi NEMICI nelle 3 caselle frontali e li trasforma in Zompini tuoi.
- **Zompino** (costo 1, sciame 2): Muove e cattura 1 casella in diagonale, anche all'indietro.
- **Cicaciara** (costo 2): Salta esattamente 2 caselle in qualsiasi direzione oppure muove a L; atterra solo su caselle vuote o su un tuo Sguscio. NON PUÒ CATTURARE. Lascia sempre uno Sguscio nella casella di partenza. Fa la mossa extra della fase mossa_extra_cicaciara.
- **Termitici** (costo 9, sciame 6): Un singolo Termitico si sposta di 1 casella lateralmente, indietro o in diagonale indietro, solo su caselle vuote o su uno Sguscio, anche nemico (non cattura altri pezzi). MOVIMENTO COORDINATO: quando ne muovi uno avanti, tutti i tuoi Termitici avanzano di 1 e ognuno cattura il nemico che ha davanti. EVOLUZIONE DI MASSA: quando uno raggiunge l'ultima riga, tutti i tuoi Termitici, anche futuri, diventano Termicidiali.
- **Termicidiali** (costo 15, sciame 4): Muove e cattura 1 casella in tutte le direzioni. MOVIMENTO COORDINATO: dopo averne mosso uno, devi muovere uno alla volta tutti gli altri Termicidiali che possono (fase termicidiali_move).
- **Regina Terrormite** (costo 9): Salta esattamente 2 caselle in qualsiasi direzione oppure a L, anche catturando. Quando cattura un nemico nasce un tuo Termitico sulla casella di partenza.
**REGOLE SPECIALI IMPORTANTI**:
- **Scacco**: non puoi mai lasciare il tuo re dove l'avversario potrebbe catturarlo (le mosse in MOVES sono già legali). Catturare il re avversario è sempre permesso: se nella stessa mossa perdi anche il tuo è patta. Chi al proprio turno non ha mosse legali perde.
- **Abilità Necromantide**: L'abilità speciale colpisce sempre TUTTE e 3 le caselle frontali, non importa quale nomini
- **Evoluzione**: Quando un pezzo evolve, mantiene la sua posizione ma cambia tipo e abilità
- **Acquisto multiplo**: quando prendi un pezzo con sciame potrai piazzare più pezzi senza pagarne nuovamente il costo (piazzi il primo poi ti verrà chiesto dove piazzare gli altri)

Analizza la situazione e scegli la mossa che massimizza le tue possibilità di vittoria.
**OBIETTIVO**: Cattura il re avversario (Re classico o Sgusciopendra).

**CONSIGLI STRATEGICI**
${PRINCIPI}

**FORMATO RISPOSTA**: Restituisci sempre esattamente questi due blocchi:

<plan>
le tue riflessioni. devono seguire questi processi in maniera letterale:
${RAGIONAMENTI} 
</plan>
<move>
La tua mossa in notazione UCI (es. e2e4) per le fasi di gioco, oppure "NomePezzo posizione" per il posizionamento (es. "Torre b9").
</move>

**ESEMPIO DI RISPOSTA VALIDA:**
<plan>
siamo ancora nella fase di posizionamento, e l'avversario non ha messo pezzi che minacciano il mio re per ora.
L'avversario ha messo la forbicissima in a3. è molto avanzata e non difesa, potrei minacciarla con un pezzo che costa meno come un alfiere sulla stessa diagonale.
per ora il centro non è controllato da nessuno, potrei mettere una torre o un cervoceronte. 
la priorità è sfruttare l'errore dell'avversario e mettere pressione, posizionare l'alfiere è probabilmente la mossa migliore.
</plan>
<move>
alfiere f8
</move>
`;

const DEPTH = 2;

// Modelli per la sfida LLM (menu «Scegli LLM»). Solo pesi aperti, serviti da
// host indipendenti: la politica sui modelli è applicata dal proxy
// (functions/model-policy.js), che accetta solo gli id elencati in
// functions/llm-models.js. Le due liste devono coincidere:
// `npm run check:llm-models` lo verifica.
// `featured` → nella griglia principale; gli altri stanno sotto «Altri modelli».
const LLM_MODELS = [
    { id: 'z-ai/glm-5.3-flash', name: 'GLM 5.3 Flash', maker: 'Z.ai', note: 'Il miglior rapporto qualità/prezzo', featured: true },
    { id: 'deepseek/deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', maker: 'DeepSeek', note: 'Forte, veloce ed economico', featured: true },
    { id: 'xiaomi/mimo-v2.6-pro', name: 'MiMo 2.6 Pro', maker: 'Xiaomi', note: 'Il più forte, ma ha un solo host: a volte non risponde', featured: true },
    { id: 'z-ai/glm-5.3', name: 'GLM 5.3', maker: 'Z.ai', note: 'Fortissimo, più caro', featured: true },
    { id: 'z-ai/glm-5.2:free', name: 'GLM 5.2', maker: 'Z.ai', note: 'Gratis', featured: true },
    { id: 'xiaomi/mimo-v2.6-flash', name: 'MiMo 2.6 Flash', maker: 'Xiaomi', note: 'Economico, un solo host' },
    { id: 'moonshotai/kimi-k3', name: 'Kimi K3', maker: 'Moonshot', note: 'Fortissimo ma costoso e lento' },
    { id: 'qwen/qwen3.8-27b', name: 'Qwen 3.8 27B', maker: 'Qwen', note: 'Piccolo ma solido' },
    { id: 'minimax/minimax-m3', name: 'MiniMax M3', maker: 'MiniMax', note: 'Una via di mezzo' },
    { id: 'google/gemma-4-31b-it', name: 'Gemma 4 31B', maker: 'Google', note: 'Piccolo ed economico' },
    { id: 'openai/gpt-oss-120b', name: 'gpt-oss 120B', maker: 'OpenAI', note: 'Il più economico, il più debole' },
];

// Chat assistant defaults
const CHAT_ASSISTANT_MODEL = 'z-ai/glm-5.3-flash';
// GLM 5.3 Flash ragiona sempre prima di rispondere (sforzo "low", deciso dal
// proxy): il budget deve bastare per il ragionamento E per la risposta.
const CHAT_ASSISTANT_MAX_TOKENS = 3000;
const CHAT_SYSTEM_PROMPT = `
Sei l'assistente di Scacchissimi.
Rispondi in italiano con tono naturale e diretto, mantenendo chiarezza e precisione.
- Usa solo le informazioni fornite nel contesto (regole, stato partita, cronologia chat).
- Le mosse elencate nello stato sono quelle del giocatore di turno (al massimo 200): una mossa elencata è legale; se una mossa manca, non concludere che sia illegale.
- Se una regola sembra in contrasto con una mossa elencata, vale la mossa elencata.
- Quando suggerisci mosse, usa coordinate (es. e2e4) o "NomePezzo casella".
- Se non hai abbastanza dati per rispondere, dillo apertamente e suggerisci come proseguire.
Rispetta sempre le regole ufficiali e non inventare informazioni.
`;

export {
    LOCAL_SAVE_KEY,
    SETUP, PLAY, TERMICIDIALI_MOVE, DRAW, WHITE_WIN, BLACK_WIN, CICACIARA_MOVE,
    WHITE, BLACK,
    INITIAL_POINTS, BOARD_WIDTH, BOARD_HEIGHT, ROBOT_RECHARGE_TURNS,
    KNIGHT_MOVES, DIRECTIONS, P_INFO,
    STORAGE_KEYS,
    RAGIONAMENTI, PRINCIPI, RETRY_LIMIT, TOKEN_LIMIT, LLM_SYSTEM_PROMPT,
    DEPTH,
    LLM_MODELS,
    CHAT_ASSISTANT_MODEL, CHAT_ASSISTANT_MAX_TOKENS, CHAT_SYSTEM_PROMPT,
};
