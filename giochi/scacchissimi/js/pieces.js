import {
    DIRECTIONS, BOARD_WIDTH, BOARD_HEIGHT, ROBOT_RECHARGE_TURNS,
    WHITE, BLACK, KNIGHT_MOVES,
    CICACIARA_MOVE, TERMICIDIALI_MOVE, PLAY, P_INFO,
} from './constants.js';

class Piece { // Base Piece class that all specific pieces inherit from
    static nextId = 0; // Static counter for unique IDs
    constructor(type, player, position, id=null, timer=0, chargeCooldown=0) {
        if (id!==null) {
            this.id=id;
            if (id >= Piece.nextId)
                Piece.nextId = id +1;
        } else
            this.id = Piece.nextId++;
        this.type = type;
        this.player = player;
        this.position = position;
        this.timer=timer;
        this.chargeCooldown = chargeCooldown;
    }
    getValidMoves(game, hypotetycal=false){
        return [];
    }
    // Riporta il pezzo ai valori di uno snapshot: loadGameState riusa
    // l'oggetto invece di crearne uno nuovo. Chi ha campi derivati li ricalcola.
    restoreState(player, position, timer, chargeCooldown){
        this.player = player;
        this.position = position;
        this.timer = timer;
        this.chargeCooldown = chargeCooldown;
    }
    // Una mossa di questo pezzo arriva su pos? Usata per lo scacco; i pezzi
    // con molte mosse possono rispondere senza generarle tutte.
    attacksSquare(game, pos){
        const moves = this.getValidMoves(game, true) || [];
        return moves.some(move => move.x === pos.x && move.y === pos.y);
    }
    isChargeProvider(){
        return false;
    }
    providesChargeTo(/* pos, game */){
        return false;
    }
    isCharged(){
        return this.chargeCooldown <= 0;
    }
    doesConsumeCharge(){
        return true;
    }
    getChargeCooldown(){
        return ROBOT_RECHARGE_TURNS;
    }
    consumeCharge(){
        if (this.doesConsumeCharge())
            this.chargeCooldown = this.getChargeCooldown();
    }
    tickChargeCooldown(){
        if (this.chargeCooldown > 0)
            this.chargeCooldown -= 1;
    }
    isProvidingCharge(game){
        if (!this.isChargeProvider())
            return false;
        if (!this.doesConsumeCharge())
            return true;
        return this.isCharged();
    }
    resetCharge(){
        this.chargeCooldown = 0;
    }
    onCaptured(game, byPiece){
        //
    }
    canEvolve(game) {
        // Check if the piece has reached the last row
        return (this.player === WHITE && this.position.y === 0) ||
               (this.player === BLACK && this.position.y === BOARD_HEIGHT - 1);    
    }
    evolve(game) {
        // Default implementation
    }
    handleReactiveAbilities(game, capture) {  
        //
    }
    startTurnAbility(game) {  
        //
    }
    executeMove(move, game, flag) {
        const consumeSources = [];
        if (move && move.consumeChargeFrom) {
            if (Array.isArray(move.consumeChargeFrom))
                consumeSources.push(...move.consumeChargeFrom.map(clonePos));
            else
                consumeSources.push(clonePos(move.consumeChargeFrom));
        }
        game.basicMove(this, move);
        consumeSources.forEach(pos => game.consumeChargeAt(pos));
        game.endTurn(flag); // moveResult contiene { piece, from, to, capturedPiece, specialEffects }
    }
 }
class Sguscio extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('SGUSCIO', player, position, id, timer, chargeCooldown);
    }
    startTurnAbility(game) {  
        if (game.currentPlayer === this.player && this.timer === 1) 
            game.pieces = game.pieces.filter(p => p.id !== this.id); // Rimuove per ID
    }
}
class Cervoceronte extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('CERVOCERONTE', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal=false){
        const moves = [];
        // Horizontal movement (1 square)
        const horizontalDirs = [DIRECTIONS.E, DIRECTIONS.W];
        for (const dir of horizontalDirs) {
            const newPos = { x: this.position.x + dir.x, y: this.position.y + dir.y };
            if (isInBoard(newPos)) {
                const targetPiece = game.getPieceAt(newPos);
                if (!targetPiece || canOccupySquare(game, this, targetPiece)) {
                    moves.push(mossa(game,newPos));
                }
            }
        }
        // Forward movement (MAXIMUM distance only)
        const forwardDir = this.player === WHITE ? DIRECTIONS.N : DIRECTIONS.S;
        // Riga finale del giocatore: 0 per il Bianco (che avanza verso Nord),
        // BOARD_HEIGHT-1 per il Nero. Il vecchio controllo (y===1) sbagliava di
        // una riga per il Bianco: da y=1 con y=0 libera la scansione usciva dal
        // board e il while non terminava mai (getPieceAt fuori board è null).
        const lastRow = this.player === WHITE ? 0 : BOARD_HEIGHT - 1;
        let  nextPos = {
            x: this.position.x,
            y: this.position.y
        };
        // Il rimbalzo può riportarlo sulla casella di partenza: resta fermo
        // (mossa BASE, non una cattura di se stesso)
        const bounce = pos => positionsEqual(pos, this.position)
            ? { x: pos.x, y: pos.y, type: "BASE" }
            : mossa(game, pos);
        while (true) {
            //prova ad avanzare di 1
            nextPos = {x: nextPos.x + forwardDir.x,y: nextPos.y + forwardDir.y};
            if (!isInBoard(nextPos)) break; // guardia: mai scansionare fuori dal board
            const targetPiece = game.getPieceAt(nextPos);
            if(!targetPiece){
                if (nextPos.y===lastRow) { //l'ultima casella è vuota
                    moves.push(mossa(game,nextPos));
                    break;
                } else 
                    continue;
            } else if (targetPiece.player === this.player && targetPiece.type !== 'SGUSCIO'){
                const stopPos = {x: nextPos.x - forwardDir.x,y: nextPos.y - forwardDir.y};
                if (!positionsEqual(stopPos, this.position)) // alleato subito davanti: nessuna mossa, non un "passo"
                    moves.push(mossa(game,stopPos));
                break;
            } else { //pezzo catturabile
                moves.push({ //aggiungi cattura
                    x: nextPos.x, 
                    y: nextPos.y,     
                    type: "DISTRUZIONE" 
                });
                const finalPos = {//rimbalzo massimo
                    x: nextPos.x -2* forwardDir.x,
                    y: nextPos.y -2* forwardDir.y
                };
                if (isInBoard(finalPos)){//se può andare indietro di 2
                    const targetPiece = game.getPieceAt(finalPos);
                    // la sua casella di partenza si libera muovendosi: non blocca il rimbalzo
                    if (!targetPiece || targetPiece.id === this.id || targetPiece.player !== this.player || targetPiece.type === 'SGUSCIO') {
                        moves.push(bounce(finalPos));
                        break;
                    }
                } 
                    moves.push(bounce({
                        x: nextPos.x - forwardDir.x, 
                        y: nextPos.y - forwardDir.y,      
                    }));
                    break;
            } 
        }
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
    evolve(game) {
        game.pieces = game.pieces.filter(p => p.id !== this.id); // Rimuove per ID
        game.pieces.push (new Cervorollante(this.player, this.position));
    }
    executeMove(move, game, flag) {
        if (move.x !== this.position.x)//mossa di lato
            game.basicMove(this, move);
        else{//mossa frontale
            const forwardMoves = this.getValidMoves(game,true);
            const distruzione = forwardMoves.find(m => m.type === "DISTRUZIONE");
            // La mossa frontale ha la stessa x. Il vecchio filtro (y diversa)
            // escludeva il rimbalzo bloccato che riporta sulla PROPRIA casella
            // (nemico adiacente + alleato alle spalle): find dava undefined e
            // basicMove(this, undefined) lasciava il pezzo senza posizione.
            const destinazione = forwardMoves.find(m =>
                (m.type === "BASE" || m.type === "CATTURA") && m.x === this.position.x);
            const staysInPlace = destinazione &&
                destinazione.x === this.position.x && destinazione.y === this.position.y;
            if (destinazione && !staysInPlace) // rimbalzo sulla propria casella: cattura senza muoversi
                game.basicMove(this, destinazione);
            if (distruzione) //rimuovi il pezzo da distruggere
                game.capture(game.getPieceAt(distruzione), this);
        }
        game.endTurn(flag);
    }
}
class Cervorollante extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('CERVOROLLANTE', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal=false){
        const moves = [];
        const directions = Object.values(DIRECTIONS);
        for (const dir of directions) {
            let nextPos = {
                x: this.position.x,
                y: this.position.y
            };
            while (true) {
                //prova ad avanzare di 1
                nextPos = {
                    x: nextPos.x + dir.x,
                    y: nextPos.y + dir.y
                };
                const prevPos = { x: nextPos.x - dir.x, y: nextPos.y - dir.y };
                if (!isInBoard(nextPos)) {
                    // Se nextPos è fuori, la mossa valida è la casella precedente
                    // solo se non è la casella di partenza (cioè, se il pezzo si è mosso almeno di uno)
                    if (prevPos.x !== this.position.x || prevPos.y !== this.position.y) {
                        moves.push(mossa(game, prevPos));
                    }
                    break;
                }
                const targetPiece = game.getPieceAt(nextPos);
                if(!targetPiece){
                        continue;
                } else if (targetPiece.type === 'SGUSCIO' || (targetPiece.player !== this.player && (targetPiece.type === 'ZOMPINO'|| targetPiece.type === 'TERMICIDIALI'|| targetPiece.type === 'TERMITICI'))){
                    // Distrutto al passaggio senza fermarsi: non è una mossa a
                    // sé (era un marker che non faceva nulla e poteva coprire
                    // la cattura sulla stessa casella). Lo fa executeMove.
                    continue;
                } else if (targetPiece.player !== this.player){ //pezzo catturabile
                    moves.push(mossa(game,nextPos));
                    break;
                } else{
                    if (prevPos.x !== this.position.x || prevPos.y !== this.position.y)
                        moves.push(mossa(game,prevPos));
                    break;
                }
            }
        }
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
    executeMove(move, game, flag) {    
        // Determina la direzione del movimento (Math.sign restituisce -1, 0, o 1
        if (move.type === "DISTRUZIONE") return;
        if (move.x === this.position.x && move.y === this.position.y)
            return;
        const dirX = Math.sign(move.x - this.position.x);
        const dirY = Math.sign(move.y - this.position.y);
        // I pezzi distrutti lungo la corsa e quello preso all'arrivo escono
        // subito, ma le reazioni (Forbicissima) scattano solo a corsa finita,
        // col Cervorollante sulla casella d'arrivo, nell'ordine delle catture:
        // nessuna reazione lo colpisce a metà strada né gli accorcia la corsa,
        // e una Forbicissima lo prende solo se si è fermato accanto a lei.
        const captured = [];
        // Itera sulle caselle tra startPos ed move
        let currentX = this.position.x + dirX;
        let currentY = this.position.y + dirY;
        while (currentX !== move.x || currentY !== move.y) {
            // se c'è un pezzo catturalo
            const pieceOnPath = game.getPieceAt({x: currentX, y: currentY});
            if (pieceOnPath) {
                game.removeCaptured(pieceOnPath, this);
                captured.push({ piece: pieceOnPath, from: null });
            }
            currentX += dirX;
            currentY += dirY;
        }
        // Arrivo (come basicMove, con la reazione rimandata)
        const target = game.getPieceAt(move);
        const fromPosition = { x: this.position.x, y: this.position.y };
        this.position = move; // Passiamo l'oggetto posizione finale
        if (target) {
            game.removeCaptured(target, this);
            captured.push({ piece: target, from: fromPosition });
        }
        captured.forEach(({ piece, from }) => game.reactToCapture(piece, this, from));
        game.endTurn(flag);
    }
}
class Oniscoglio extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('ONISCOGLIO', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal=false){
        const moves = [];
        const forwardDir = this.player === WHITE ? DIRECTIONS.N : DIRECTIONS.S;
        const newPos = {
            x: this.position.x + forwardDir.x,
            y: this.position.y + forwardDir.y
        };
        if (isInBoard(newPos)) {
            const targetPiece = game.getPieceAt(newPos);
            if (!targetPiece || canOccupySquare(game, this, targetPiece))
                moves.push(mossa(game,newPos));            
        }
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
    startTurnAbility(game) {
        const forwardDir = this.player === WHITE ? DIRECTIONS.N : DIRECTIONS.S;
            const defensePos = {
                x: this.position.x + forwardDir.x,
                y: this.position.y + forwardDir.y
            };
            if (isInBoard(defensePos) && this.player !==game.currentPlayer) {
                const targetPiece = game.getPieceAt(defensePos);
                if (!targetPiece || (targetPiece.type === "SGUSCIO" && targetPiece.player !== this.player)) { 
                    if(targetPiece)
                        targetPiece.startTurnAbility(game);
                    // Lo Sguscio nemico può non essere sparito (se è permanente):
                    // lo scudo nasce solo su una casella rimasta libera.
                    if (!game.getPieceAt(defensePos))
                        game.pieces.push(new Sguscio( this.player, defensePos, undefined ,1));
                }
            }
    }
    evolve(game) {
        game.pieces = game.pieces.filter(p => p.id !== this.id); // Rimuove per ID
        // Quando Oniscoglio evolve, il nuovo Oniscontro dovrebbe ereditare l'ID e il timer?
        // Per ora, passiamo l'ID ma non un timer specifico (userà il default o quello passato se createPiece fosse usato qui)
        // Se il timer dell'Oniscoglio fosse rilevante per l'Oniscontro, bisognerebbe passarlo: new Oniscontro(this.player, this.position, this.id, this.timer)
        game.pieces.push (new Oniscontro(this.player, this.position, this.id));
    }
}
class Oniscontro extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('ONISCONTRO', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal=false){
        const moves = [];
        const directions = Object.values(DIRECTIONS);
        for (const dir of directions) {
            const newPos = {
                x: this.position.x + dir.x,
                y: this.position.y + dir.y
            };
            if (!isInBoard(newPos)) 
                continue;
            const targetPiece = game.getPieceAt(newPos);
            // Può muoversi su casella vuota, nemica o Sguscio alleato.
            if (!targetPiece || canOccupySquare(game, this, targetPiece)) 
                moves.push(mossa(game,newPos));            
        }
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
    startTurnAbility(game) {
    if (this.player === game.currentPlayer) 
        return;
    
    const directions = Object.values(DIRECTIONS);
    for (const dir of directions) {
        const adjacentPos = {
            x: this.position.x + dir.x,
            y: this.position.y + dir.y
        };
        if (isInBoard(adjacentPos)) {
            const targetPiece = game.getPieceAt(adjacentPos);
            if (!targetPiece || (targetPiece.type === "SGUSCIO" && targetPiece.player !== this.player)) {
                if (targetPiece) {
                    targetPiece.startTurnAbility(game);
                }
                // Lo scudo nasce solo se la casella è rimasta libera.
                if (!game.getPieceAt(adjacentPos))
                    game.pieces.push(new Sguscio(this.player, adjacentPos, undefined , 1));
            }
        }
    }
}
}
class Forbicissima extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('FORBICISSIMA', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal=false){
        const moves = [];
        const diagonalDirs = [
            DIRECTIONS.NE, DIRECTIONS.SE,
            DIRECTIONS.SW, DIRECTIONS.NW
        ];
        for (const dir of diagonalDirs) {
            // 1 square move
            let newPos = {
                x: this.position.x + dir.x,
                y: this.position.y + dir.y
            };
            if (isInBoard(newPos)) {
                const targetPiece = game.getPieceAt(newPos);
                if (!targetPiece || canOccupySquare(game, this, targetPiece)) {
                    moves.push(mossa(game, newPos));
                }
            }
            // 2 square move (can jump over pieces)
            newPos = {
                x: this.position.x + (dir.x * 2),
                y: this.position.y + (dir.y * 2)
            };
            if (isInBoard(newPos)) {
                const targetPiece = game.getPieceAt(newPos);
                if (!targetPiece || canOccupySquare(game, this, targetPiece))
                    moves.push(mossa(game,newPos));            
                
            }
        }
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
    handleReactiveAbilities(game, capture) {            
        // Reagisce alla cattura di un pezzo alleato entro una casella di
        // distanza, chiunque l'abbia catturato (anche un'autocattura, es.
        // Sgusciopendra sul proprio Sguscio). La cattura di un nemico vicino no.
        const dx = Math.abs(capture.position.x - this.position.x);
        const dy = Math.abs(capture.position.y - this.position.y);
        // Verifica se la cattura è avvenuta entro una casella (distanza Manhattan <= 1 o diagonale dx=1, dy=1)
        if (dx <= 1 && dy <= 1 && capture.player === this.player) {
            const directions = Object.values(DIRECTIONS);
            for (const dir of directions) {
                if (!game.pieces.includes(this)) // catturata da una contro-reazione: si ferma
                    return;
                const targetPosition = {
                    x: this.position.x + dir.x,
                    y: this.position.y + dir.y
                };
                // Controlla ogni casella target
                if (isInBoard(targetPosition)) {
                    let targetPiece = game.getPieceAt(targetPosition);
                    if(targetPiece && targetPiece.player !== this.player)
                        game.capture(targetPiece, this);
                }
            }
        }
    }
}
class Necromantide extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('NECROMANTIDE', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal=false){
        const moves = []; // Unico array per tutte le mosse valide
        // Knight movement (mosse normali)
        for (const move of KNIGHT_MOVES) {
            const newPos = {
                x: this.position.x + move.dx,
                y: this.position.y + move.dy
            };
            if (!isInBoard(newPos)) continue;
            const targetPiece = game.getPieceAt(newPos);
            if (!targetPiece || canOccupySquare(game, this, targetPiece))
                moves.push(mossa(game,newPos));            
        }
        // Special capture ability 
        const forwardDir = this.player === WHITE ? DIRECTIONS.N : DIRECTIONS.S;
        const potentialTargetPositions = [
            { x: forwardDir.x, y: forwardDir.y },             // Front
            { x: forwardDir.x - 1, y: forwardDir.y },         // Front-Left
            { x: forwardDir.x + 1, y: forwardDir.y }          // Front-Right
        ];
        potentialTargetPositions.forEach(dir => {
            const newPos = {x: this.position.x + dir.x, y: this.position.y + dir.y};
            if (isInBoard(newPos)) {
                const targetPiece = game.getPieceAt(newPos);
                if (targetPiece && targetPiece.player !== this.player)
                    moves.push({x: newPos.x, y: newPos.y, type: "ZOMBIFICA"});            
            } 
        });
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
    executeMove(move, game, flag) {
        if (move.type === 'BASE' || move.type==="CATTURA") 
            game.basicMove(this, move);
        else
            this.getValidMoves(game,true).filter(m => m.type==="ZOMBIFICA").forEach(zombieMove =>{
                const targetPiece = game.getPieceAt(zombieMove);
                game.pieces.push(new Zompino(this.player, {x: zombieMove.x, y: zombieMove.y}));
                game.capture(targetPiece, this); // Corretto getPieceAt
            });
        game.endTurn(flag);
    }
}
class Zompino extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('ZOMPINO', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal=false){
        const moves = [];
        [
            DIRECTIONS.NE, DIRECTIONS.SE,
            DIRECTIONS.SW, DIRECTIONS.NW
        ].forEach(dir =>{
            const newPos = {
                x: this.position.x + dir.x,
                y: this.position.y + dir.y
            };
            if (!isInBoard(newPos)) return;
            const targetPiece = game.getPieceAt(newPos);
            if (!targetPiece || canOccupySquare(game, this, targetPiece)) 
                moves.push(mossa(game,newPos));            
        });
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
}
class Cicaciara extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('CICACIARA', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal=false){
        const moves = [];
        Object.values(DIRECTIONS).forEach(dir =>{
            const newPos = {
                x: this.position.x + 2*dir.x,
                y: this.position.y + 2*dir.y
            };
            if (!isInBoard(newPos)) 
                return;
            const targetPiece = game.getPieceAt(newPos);
            if (!targetPiece || (targetPiece.type === 'SGUSCIO' && targetPiece.player === this.player))
                moves.push({
                    x: newPos.x,
                    y: newPos.y,
                    type: "SPOSTAMENTO"
                });                       
        });
        
        for (const move of KNIGHT_MOVES) {
            const newPos = {
                x: this.position.x + move.dx,
                y: this.position.y + move.dy
            };
            if (!isInBoard(newPos)) 
                continue;
            const targetPiece = game.getPieceAt(newPos);
            if (!targetPiece || (targetPiece.type === 'SGUSCIO' && targetPiece.player === this.player))
                moves.push({
                    x: newPos.x,
                    y: newPos.y,
                    type: "SPOSTAMENTO"
                });            
        }
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
    
    executeMove(move, game, flag) {
        const originalPosition = this.position; // Salva posizione prima di muovere
        const wasCicaciaraPhase = game.phase === CICACIARA_MOVE;
        if (wasCicaciaraPhase) game.lastTurnCapture = false; // Reset flag cattura stantio — solo una NUOVA cattura della cicaciara lo riattiva
        game.basicMove(this, move); //muovi
        // Sguscio creato senza ID specifico o timer specifico (useranno default)
        game.pieces.push(new Sguscio( this.player, originalPosition));
        if(wasCicaciaraPhase){
            game.phase = PLAY;
            game.checkKingCapture(); // anche la mossa extra può far cadere un re (reazione di Forbicissima)
            game.aggiorna();
        } else
        game.endTurn(flag);
    }
}
class Termitici extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('TERMITICI', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal=false){ 
        const moves = [];
        Object.values(DIRECTIONS).forEach(dir => {
            const newPos = {
                x: this.position.x + dir.x,
                y: this.position.y + dir.y
            };
            if (this.player === WHITE && dir.y === -1 || this.player === BLACK && dir.y === 1) {
                return;
            }
            if (!isInBoard(newPos))
                return;
            let target = game.getPieceAt(newPos);
            if(!target ||target.type==="SGUSCIO")
                moves.push({
                    x: newPos.x,
                    y: newPos.y,
                    type: "SPOSTAMENTO"
                });    
        });
        const forwardDir = this.player === WHITE ? DIRECTIONS.N : DIRECTIONS.S;
        const newPos = { 
            x: this.position.x + forwardDir.x,
            y: this.position.y + forwardDir.y
        };
        if (isInBoard(newPos)) { // dall'ultima riga non c'è avanti
            let target = game.getPieceAt(newPos);
            if(!target ||target.type==="SGUSCIO" ||target.player !== this.player)
                moves.push(mossa(game,newPos));
        }
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);      
    }
    executeMove(move, game, flag) {
        if(move.type ==="SPOSTAMENTO")
            game.basicMove(this, move);
        else
            game.pieces
                .filter(p=> p.type === "TERMITICI" && p.player === this.player)
                .sort((a, b) => this.player === WHITE ? a.position.y - b.position.y : b.position.y - a.position.y)
                .forEach(termitici =>{
                    if (!game.pieces.includes(termitici)) // catturato durante l'avanzata del gruppo
                        return;
                    // Mossa pseudo-legale, come nella simulazione che l'ha
                    // convalidata: la legalità è del gruppo intero, non del singolo
                    let avanzamento = termitici.getValidMoves(game,true).find(mossa => mossa.type !== "SPOSTAMENTO");
                    if (avanzamento)
                        game.basicMove(termitici, avanzamento);
                });
        game.endTurn(flag);
    }
    canEvolve(game) {
        // Check if the piece has reached the last row
        return (this.player === WHITE && this.position.y === 0) ||
               (this.player === BLACK && this.position.y === BOARD_HEIGHT - 1)||
               !!game.termiticiEvolved?.[this.player];
    }
    evolve(game) {
        // Basta un Termitico sull'ultima riga: evolvono tutti i Termitici di
        // quel giocatore, e da lì in poi anche quelli che gli nasceranno.
        game.termiticiEvolved[this.player] = true;
        game.pieces.forEach(p=>{
            if(p.type==="TERMITICI" && p.player === this.player){
                game.pieces = game.pieces.filter(R => R.id !== p.id); // Rimuove per ID
                // Passa l'ID del Termitico originale e il suo timer al nuovo Termicidiale
                game.pieces.push (new Termicidiali(this.player, p.position, p.id, p.timer));
            }
        });
    }
}
class Termicidiali extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('TERMICIDIALI', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal=false){
        const moves = [];
        const directions = Object.values(DIRECTIONS);
        for (const dir of directions) {
            const newPos = {
                x: this.position.x + dir.x,
                y: this.position.y + dir.y
            };
            if (!isInBoard(newPos)) 
                continue;
            const targetPiece = game.getPieceAt(newPos);
            // Può muoversi su casella vuota, nemica o Sguscio alleato.
            if (!targetPiece || canOccupySquare(game, this, targetPiece))
                moves.push(mossa(game,newPos));            
        }
        
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
    executeMove(move, game, flag) {
        game.basicMove(this, move); //muovi
        //aggiunta id del pezzo mosso
        game.termicidialiMovedThisTurn.push(this.id);
        game.phase = TERMICIDIALI_MOVE;
        game.clearSelection();
        // Il gruppo muove tutto: il turno finisce quando ha mosso ogni
        // Termicidiale ancora vivo che può muovere. Chi è stato catturato nel
        // frattempo esce dall'elenco, chi non ha mosse viene saltato.
        const alive = game.pieces.filter(p=> p.player ===this.player && p.type === "TERMICIDIALI");
        game.termicidialiMovedThisTurn = game.termicidialiMovedThisTurn.filter(id => alive.some(p => p.id === id));
        const remaining = alive.filter(p => !game.termicidialiMovedThisTurn.includes(p.id) && p.getValidMoves(game, true).length > 0);
        // se non ci sono più termicidiali da muovere (o un re è caduto)
        if(!remaining.length || !game.hasKing(WHITE) || !game.hasKing(BLACK)){
            game.phase = PLAY; 
            game.termicidialiMovedThisTurn =[];
            game.endTurn(flag);
        }
    }
}
class ReginaTerrormite extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('REGINA_TERRORMITE', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal=false){
        const moves = [];
        Object.values(DIRECTIONS).forEach(dir =>{
            const newPos = {
                x: this.position.x + 2*dir.x,
                y: this.position.y + 2*dir.y
            };
            if (!isInBoard(newPos)) 
                return;
            const targetPiece = game.getPieceAt(newPos);
            if (!targetPiece || canOccupySquare(game, this, targetPiece))
                moves.push(mossa(game,newPos));                       
        });
        
        for (const move of KNIGHT_MOVES) {
            const newPos = {
                x: this.position.x + move.dx,
                y: this.position.y + move.dy
            };
            if (!isInBoard(newPos)) 
                continue;
            const targetPiece = game.getPieceAt(newPos);
            if (!targetPiece || canOccupySquare(game, this, targetPiece))
                moves.push(mossa(game,newPos));            
        }
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
    executeMove(move, game, flag) {
        const originalPosition = this.position; // Salva posizione prima di muovere
        const targetPiece = game.getPieceAt(move);
        if(!targetPiece || targetPiece.player === this.player)
            game.basicMove(this, move); //muovi
        else{
            game.basicMove(this, move); //muovi e crea 
            // Termitici creato senza ID specifico o timer specifico (useranno default)
            game.pieces.push(new Termitici( this.player, originalPosition));
        }
        game.endTurn(flag);
    }
}
class Sgusciopendra extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('SGUSCIOPENDRA', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal=false){
        const moves = [];
        Object.values(DIRECTIONS).forEach(dir =>{//movimento base
            const newPos = {
                x: this.position.x + dir.x,
                y: this.position.y + dir.y
            };
            if (!isInBoard(newPos)) 
                return;
            const targetPiece = game.getPieceAt(newPos);
            if (!targetPiece || targetPiece.player !== this.player)
                moves.push(mossa(game,newPos));      
        });
        game.pieces.filter(p=>p.type==="SGUSCIO" && p.player===this.player).forEach(sguscio =>{
            moves.push(mossa(game,sguscio.position)); // sostituzione sguscio
        });
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
}
//BASE
class Pedone extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('PEDONE', player, position, id, timer, chargeCooldown);
    }
    // Accetta l'istanza board
    getValidMoves(game, hypotetycal=false){
        const moves = [];
        const forwardDir = this.player === WHITE ? DIRECTIONS.N : DIRECTIONS.S;
        let first = false;
        //avanza di 1
        let forward = {
            x: this.position.x + forwardDir.x,
            y: this.position.y + forwardDir.y
        };
        if (isInBoard(forward) && (!game.getPieceAt(forward) ||(game.getPieceAt(forward).player===this.player &&game.getPieceAt(forward).type==="SGUSCIO"))){
            moves.push({
                x: forward.x,
                y: forward.y,
                type: "SPOSTAMENTO"
            }); 
            first = true;
        }
        // Capture moves (diagonally)
        const captureDirs = [
            { x: forwardDir.x + 1, y: forwardDir.y },
            { x: forwardDir.x - 1, y: forwardDir.y }
        ];
        for (const dir of captureDirs) {
            const capturePos = {
                x: this.position.x + dir.x,
                y: this.position.y + dir.y
            };
            if (isInBoard(capturePos)) {
                const targetPiece = game.getPieceAt(capturePos);
                if (targetPiece && (canOccupySquare(game, this, targetPiece)))
                    moves.push(mossa(game,capturePos)); 
            }
        }
        if(first){
            //movimento di 2
            forward = {
                x: this.position.x + 2*forwardDir.x,
                y: this.position.y + 2*forwardDir.y
            };
            // come il passo singolo: casella d'arrivo libera (o Sguscio alleato),
            // mai una cattura
            const target = isInBoard(forward) ? game.getPieceAt(forward) : null;
            const free = isInBoard(forward) && (!target || (target.player === this.player && target.type === "SGUSCIO"));
            if (free && ((this.player === BLACK && this.position.y < 3) ||(this.player === WHITE && this.position.y >= 7)))
                moves.push({
                    x: forward.x,
                    y: forward.y,
                    type: "SPOSTAMENTO"
                });
            }
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
    evolve(game) { // il chiamante (endTurn) passa l'istanza: senza parametro era un ReferenceError
        game.showPromotionModal(this); // Mostra il modale
    }
}
class Torre extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('TORRE', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal=false){
        const moves = [];
        const orthogonalDirs = [
            DIRECTIONS.N, DIRECTIONS.E,
            DIRECTIONS.S, DIRECTIONS.W
        ];
        for (const dir of orthogonalDirs) {
            let currentPos = this.position;
            while (true) {
                currentPos = {
                    x: currentPos.x + dir.x,
                    y: currentPos.y + dir.y
                };
                if (!isInBoard(currentPos)) 
                    break;
                const targetPiece = game.getPieceAt(currentPos);
                if (!targetPiece) {
                    moves.push(mossa(game,currentPos));
                    continue;
                } else if (canOccupySquare(game, this, targetPiece)) 
                    moves.push(mossa(game,currentPos));
                break;
            }
        }
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
}
class Cavallo extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('CAVALLO', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal=false){
        const moves = [];
        for (const move of KNIGHT_MOVES) {
            const newPos = {
                x: this.position.x + move.dx,
                y: this.position.y + move.dy
            };
            if (!isInBoard(newPos)) 
                continue;
            const targetPiece = game.getPieceAt(newPos);
            if (!targetPiece || canOccupySquare(game, this, targetPiece)) {
                moves.push(mossa(game,newPos));            }
        }
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
}
class Alfiere extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('ALFIERE', player, position, id, timer, chargeCooldown);
    }
    // Accetta l'istanza board
    getValidMoves(game, hypotetycal=false){
        const moves = [];
        const diagonalDirs = [
            DIRECTIONS.NE, DIRECTIONS.SE,
            DIRECTIONS.SW, DIRECTIONS.NW
        ];
        for (const dir of diagonalDirs) {
            let currentPos = this.position;
            while (true) {
                currentPos = {
                    x: currentPos.x + dir.x,
                    y: currentPos.y + dir.y
                };
                if (!isInBoard(currentPos)) 
                    break;
                const targetPiece = game.getPieceAt(currentPos);
                if (!targetPiece) {
                    moves.push(mossa(game,currentPos));
                    continue;
                } else if (canOccupySquare(game, this, targetPiece)) 
                    moves.push(mossa(game,currentPos));      
                break;
            }
        }
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
}
class Regina extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('REGINA', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal=false){
        const moves = [];
        for (const dir of Object.values(DIRECTIONS)) {
            let currentPos = this.position;
            while (true) {
                currentPos = {
                    x: currentPos.x + dir.x,
                    y: currentPos.y + dir.y
                };
                if (!isInBoard(currentPos)) 
                    break;
                const targetPiece = game.getPieceAt(currentPos);
                if (!targetPiece) {
                    moves.push(mossa(game,currentPos));     
                    continue;
                } else if (canOccupySquare(game, this, targetPiece)) 
                    moves.push(mossa(game,currentPos));     
                break;
            }
        }
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
}
class Re extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
        super('RE', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal=false){
        const moves = [];
        for (const dir of Object.values(DIRECTIONS)) {
            const newPos = {
                x: this.position.x + dir.x,
                y: this.position.y + dir.y
            };
            if (!isInBoard(newPos)) 
                continue;
            const targetPiece = game.getPieceAt(newPos);
            if (!targetPiece || targetPiece.player !== this.player || targetPiece.type === 'SGUSCIO' )
                moves.push(mossa(game,newPos));               
        }
        if(hypotetycal)
            return moves;
        else
            return game.validMove(moves, this);
    }
}
// ROBOT
class Crown extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) {
        super('CROWN', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal = false) {
        const moves = collectLinearMoves(game, this, [DIRECTIONS.N, DIRECTIONS.S, DIRECTIONS.E, DIRECTIONS.W]);
        if (hypotetycal)
            return moves;
        return game.validMove(moves, this);
    }
    isKing() {
        return true;
    }
}
class Spark extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) {
        super('SPARK', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal = false) {
        const moves = [];
        const forward = getForwardDirection(this.player);
        const oneStep = addPos(this.position, forward);
        if (isInBoard(oneStep)) {
            const target = game.getPieceAt(oneStep);
            if (!target || canOccupySquare(game, this, target))
                moves.push(mossa(game, oneStep));
        }
        if (game.isSquareCharged(this.position)) {
            const mid = addPos(this.position, forward);
            const twoStep = addPos(this.position, forward, 2);
            if (
                isInBoard(twoStep) &&
                (!game.getPieceAt(mid)) &&
                (!game.getPieceAt(twoStep) || canOccupySquare(game, this, game.getPieceAt(twoStep)))
            ) {
                const move = mossa(game, twoStep);
                move.consumeChargeFrom = clonePos(this.position);
                move.isChargeAbility = true;
                moves.push(move);
            }
        }
        if (hypotetycal)
            return moves;
        return game.validMove(moves, this);
    }
    isChargeProvider() {
        return true;
    }
    providesChargeTo(pos) {
        const forward = getForwardDirection(this.player);
        const diagLeft = { x: this.position.x - 1, y: this.position.y + forward.y };
        const diagRight = { x: this.position.x + 1, y: this.position.y + forward.y };
        return positionsEqual(pos, diagLeft) || positionsEqual(pos, diagRight);
    }
}
class Beam extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) {
        super('BEAM', player, position, id, timer, chargeCooldown);
        this._squareColor = (this.position.x + this.position.y) % 2;
    }
    restoreState(player, position, timer, chargeCooldown) {
        super.restoreState(player, position, timer, chargeCooldown);
        this._squareColor = (this.position.x + this.position.y) % 2; // come un Beam appena creato
    }
    getValidMoves(game, hypotetycal = false) {
        const moves = [];
        const directions = [DIRECTIONS.N, DIRECTIONS.S, DIRECTIONS.E, DIRECTIONS.W];
        directions.forEach(dir => {
            const one = addPos(this.position, dir);
            if (!isInBoard(one))
                return;
            const target = game.getPieceAt(one);
            if (!target || canOccupySquare(game, this, target))
                moves.push(mossa(game, one));
            if (target)
                return;
            if (!game.isSquareCharged(this.position))
                return;
            const two = addPos(this.position, dir, 2);
            if (!isInBoard(two))
                return;
            if (game.getPieceAt(two) && !canOccupySquare(game, this, game.getPieceAt(two)))
                return;
            const move = mossa(game, two);
            move.consumeChargeFrom = clonePos(this.position);
            move.isChargeAbility = true;
            moves.push(move);
        });
        if (hypotetycal)
            return moves;
        return game.validMove(moves, this);
    }
    executeMove(move, game, flag) {
        super.executeMove(move, game, flag);
        this._squareColor = (this.position.x + this.position.y) % 2;
    }
    isChargeProvider() {
        return true;
    }
    providesChargeTo(pos) {
        return (pos.x + pos.y) % 2 === this._squareColor;
    }
}
class Jet extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) {
        super('JET', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal = false) {
        const moves = [];
        const forward = getForwardDirection(this.player);
        const one = addPos(this.position, forward);
        if (isInBoard(one)) {
            const target = game.getPieceAt(one);
            if (!target || canOccupySquare(game, this, target))
                moves.push(mossa(game, one));
        }
        if (game.isSquareCharged(this.position)) {
            const two = addPos(this.position, forward, 2);
            if (isInBoard(two)) {
                const targetTwo = game.getPieceAt(two);
                if (!targetTwo || canOccupySquare(game, this, targetTwo)) {
                    const move = mossa(game, two);
                    move.consumeChargeFrom = clonePos(this.position);
                    move.isChargeAbility = true;
                    moves.push(move);
                }
            }
        }
        if (hypotetycal)
            return moves;
        return game.validMove(moves, this);
    }
    executeMove(move, game, flag) {
        super.executeMove(move, game, flag);
    }
    isChargeProvider() {
        return true;
    }
    providesChargeTo(pos) {
        const back = getBackwardDirection(this.player);
        return pos.y === this.position.y + back.y;
    }
    enumerateChargedSquares() {
        const back = getBackwardDirection(this.player);
        const y = this.position.y + back.y;
        if (y < 0 || y >= BOARD_HEIGHT)
            return [];
        const squares = [];
        for (let x = 0; x < BOARD_WIDTH; x++)
            squares.push({ x, y });
        return squares;
    }
    canEvolve(game) {
        return (this.player === WHITE && this.position.y === 0) ||
               (this.player === BLACK && this.position.y === BOARD_HEIGHT - 1);
    }
    evolve(game) {
        game.pieces = game.pieces.filter(p => p.id !== this.id);
        const beacon = new Beacon(this.player, clonePos(this.position), this.id, this.timer, this.chargeCooldown);
        game.pieces.push(beacon);
    }
}
class Beacon extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) {
        super('BEACON', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal = false) {
        return [];
    }
    doesConsumeCharge() {
        return false;
    }
    isChargeProvider() {
        return true;
    }
    providesChargeTo(pos) {
        const back = getBackwardDirection(this.player);
        const behind = addPos(this.position, back);
        return positionsEqual(pos, behind);
    }
}
class Slide extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) {
        super('SLIDE', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal = false) {
        const moves = collectLinearMoves(game, this, [DIRECTIONS.NE, DIRECTIONS.NW, DIRECTIONS.SE, DIRECTIONS.SW]);
        if (game.isSquareCharged(this.position))
            moves.push(...this._collectShiftMoves(game));
        if (hypotetycal)
            return moves;
        return game.validMove(moves, this);
    }
    _collectShiftMoves(game) {
        const results = [];
        const sameRow = this.position.y;
        const sameCol = this.position.x;
        const chargeSource = clonePos(this.position);
        const allies = game.pieces.filter(p =>
            p.player === this.player &&
            p.id !== this.id &&
            (p.position.y === sameRow || p.position.x === sameCol)
        );
        allies.forEach(target => {
            const destinations = target.position.y === sameRow
                ? this._collectRowDestinations(game, target)
                : this._collectColumnDestinations(game, target);
            destinations.forEach(dest => {
                results.push({
                    x: dest.x,
                    y: dest.y,
                    type: "SPOSTAMENTO",
                    action: 'slide_shift',
                    targetId: target.id,
                    consumeChargeFrom: chargeSource,
                    isChargeAbility: true
                });
            });
        });
        return results;
    }
    _collectRowDestinations(game, target) {
        const results = [];
        const y = target.position.y;
        for (let x = target.position.x - 1; x >= 0; x--) {
            const pos = { x, y };
            if (game.getPieceAt(pos))
                break;
            results.push(pos);
        }
        for (let x = target.position.x + 1; x < BOARD_WIDTH; x++) {
            const pos = { x, y };
            if (game.getPieceAt(pos))
                break;
            results.push(pos);
        }
        return results;
    }
    _collectColumnDestinations(game, target) {
        const results = [];
        const x = target.position.x;
        for (let y = target.position.y - 1; y >= 0; y--) {
            const pos = { x, y };
            if (game.getPieceAt(pos))
                break;
            results.push(pos);
        }
        for (let y = target.position.y + 1; y < BOARD_HEIGHT; y++) {
            const pos = { x, y };
            if (game.getPieceAt(pos))
                break;
            results.push(pos);
        }
        return results;
    }
    executeMove(move, game, flag) {
        if (move && move.action === 'slide_shift') {
            const targetPiece = game.pieces.find(p => p.id === move.targetId);
            if (!targetPiece)
                return;
            targetPiece.position = { x: move.x, y: move.y };
            if (move.consumeChargeFrom)
                game.consumeChargeAt(move.consumeChargeFrom);
            game.endTurn(flag);
            return;
        }
        super.executeMove(move, game, flag);
    }
}
const DRIFT_MAX_CHAIN_DEPTH = 6;
// DRIFT_REACH[r]: spostamenti "dx,dy" raggiungibili con 1..r salti diagonali
// di 1 o 2 caselle, a scacchiera vuota.
const DRIFT_REACH = (() => {
    const steps = [];
    [1, 2].forEach(k => [-1, 1].forEach(sx => [-1, 1].forEach(sy => steps.push({ x: sx * k, y: sy * k }))));
    const reach = [new Set()];
    let frontier = [{ x: 0, y: 0 }];
    for (let r = 1; r <= DRIFT_MAX_CHAIN_DEPTH + 1; r++) {
        const next = new Map();
        frontier.forEach(from => steps.forEach(step => {
            const to = { x: from.x + step.x, y: from.y + step.y };
            next.set(`${to.x},${to.y}`, to);
        }));
        reach.push(new Set([...reach[r - 1], ...next.keys()]));
        frontier = [...next.values()];
    }
    return reach;
})();
class Drift extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) {
        super('DRIFT', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal = false) {
        const moves = this._collectBaseMoves(game, this.position);
        if (game.isSquareCharged(this.position))
            this._collectChainMoves(game).forEach(move => moves.push(move));
        if (hypotetycal)
            return moves;
        // Chi gioca sceglie solo la casella d'arrivo e si esegue la prima mossa
        // legale verso quella casella: le altre catene non serve validarle.
        const legal = [];
        const covered = new Set();
        moves.forEach(move => {
            const square = `${move.x},${move.y}`;
            if (covered.has(square) || !game.validMove([move], this).length)
                return;
            covered.add(square);
            legal.push(move);
        });
        return legal;
    }
    _collectBaseMoves(game, fromPos) {
        const results = [];
        const directions = [DIRECTIONS.NE, DIRECTIONS.NW, DIRECTIONS.SE, DIRECTIONS.SW];
        directions.forEach(dir => {
            const one = { x: fromPos.x + dir.x, y: fromPos.y + dir.y };
            if (isInBoard(one)) {
                const target = game.getPieceAt(one);
                if (!target || canOccupySquare(game, this, target))
                    results.push(mossa(game, one));
            }
            const mid = { x: fromPos.x + dir.x, y: fromPos.y + dir.y };
            const two = { x: fromPos.x + dir.x * 2, y: fromPos.y + dir.y * 2 };
            if (isInBoard(two) && !game.getPieceAt(mid)) {
                const target = game.getPieceAt(two);
                if (!target || canOccupySquare(game, this, target))
                    results.push(mossa(game, two));
            }
        });
        return results;
    }
    // Il DRIFT carica anche la propria casella (è un robot nella sua riga),
    // quindi ogni casella su cui atterra è carica e la catena arriva quasi
    // sempre alla profondità massima: i percorsi sono centinaia di migliaia,
    // gli esiti distinti poche centinaia. Si tiene il primo percorso per ogni
    // esito, nello stesso ordine della ricerca completa, e non si riesplora un
    // nodo equivalente a uno già visitato.
    _collectChainMoves(game) {
        const baseState = game.getGameState(true);
        // Selezione e render chiedono le mosse più volte sulla stessa
        // scacchiera: l'ultimo risultato si riusa finché lo stato non cambia.
        const cacheKey = `${this.id}|${JSON.stringify(baseState)}`;
        if (game._driftChainCache && game._driftChainCache.key === cacheKey)
            return game._driftChainCache.moves.slice();
        const baseIds = new Set(baseState.pieces.map(p => p.id));
        const results = [];
        const outcomes = new Set();
        const visited = new Set();
        const search = {
            baseIds,
            enter: (piece, sources, depth, boardKey) => {
                const key = this._driftNodeKey(game, piece, sources, depth, boardKey, baseIds);
                if (visited.has(key))
                    return false;
                visited.add(key);
                return true;
            },
            emit: (path, sources, dest, type, boardKey) => {
                // L'esito è la scacchiera dopo il consumo delle cariche: conta
                // la ricarica finale di ogni pezzo, non chi l'ha consumata
                // (una cattura lungo la catena può averla già consumata).
                const key = [
                    search.shapes.get(boardKey),
                    this._driftPositionKey(game),
                    driftFinalCooldowns(game, sources),
                    type
                ].join('|');
                if (!outcomes.has(key)) {
                    outcomes.add(key);
                    results.push({
                        x: dest.x,
                        y: dest.y,
                        type,
                        action: 'drift_chain',
                        chain: path.map(clonePos),
                        consumeChargeFrom: sources.map(clonePos),
                        isChargeAbility: true
                    });
                }
                return false;
            },
        };
        this._runDriftSearch(game, baseState, search);
        game._driftChainCache = { key: cacheKey, moves: results };
        return results.slice();
    }
    // Una catena arriva su pos? Per l'arrivo contano solo la casella del DRIFT
    // e la scacchiera, non le caselle lasciate: si visita in ampiezza ogni
    // coppia (scacchiera, casella) una volta sola, alla profondità minima,
    // che è quella con più salti rimasti.
    _chainReaches(game, pos) {
        const baseState = game.getGameState(true);
        const search = { baseIds: new Set(baseState.pieces.map(p => p.id)) };
        return this._simulateFrom(game, baseState, () => {
            const snapshots = new Map();
            const rootBoard = this._driftBoardKey(game, search);
            snapshots.set(rootBoard, baseState);
            const seen = new Set();
            let loaded = rootBoard;
            let frontier = [{ board: rootBoard, square: clonePos(this.position) }];
            for (let depth = 0; depth <= DRIFT_MAX_CHAIN_DEPTH && frontier.length; depth++) {
                const next = [];
                for (const node of frontier) {
                    if (loaded !== node.board) {
                        game.loadGameState(snapshots.get(node.board));
                        loaded = node.board;
                    }
                    game.pieces.find(p => p.id === this.id).position = clonePos(node.square);
                    for (const move of this._collectBaseMoves(game, node.square)) {
                        const dest = { x: move.x, y: move.y };
                        const hopper = game.pieces.find(p => p.id === this.id);
                        const target = game.getPieceAt(dest);
                        if (target)
                            game.capture(target, hopper);
                        hopper.position = clonePos(dest);
                        if (depth > 0 && positionsEqual(dest, pos))
                            return true;
                        if (game.pieces.some(p => p.id === this.id) && game.isSquareCharged(dest)) {
                            const board = target ? this._driftBoardKey(game, search) : node.board;
                            if (!snapshots.has(board))
                                snapshots.set(board, game.getGameState(true));
                            const key = `${board}|${dest.x},${dest.y}`;
                            if (!seen.has(key)) {
                                seen.add(key);
                                next.push({ board, square: clonePos(dest) });
                            }
                        }
                        if (target)
                            game.loadGameState(snapshots.get(node.board));
                        game.pieces.find(p => p.id === this.id).position = clonePos(node.square);
                    }
                }
                frontier = next;
            }
            return false;
        });
    }
    attacksSquare(game, pos) {
        // Si muove solo in diagonale: non cambia mai colore di casella.
        if ((pos.x + pos.y) % 2 !== (this.position.x + this.position.y) % 2)
            return false;
        if (this._collectBaseMoves(game, this.position).some(move => positionsEqual(move, pos)))
            return true;
        return game.isSquareCharged(this.position) && this._chainReaches(game, pos);
    }
    _runDriftSearch(game, baseState, search) {
        return this._simulateFrom(game, baseState, () =>
            this._driftHops(game, [], [], 0, this._driftBoardKey(game, search), search));
    }
    // Simula a partire da baseState e poi la ripristina: generare le mosse non
    // deve cambiare la partita, né le mosse del pezzo selezionato, che
    // loadGameState azzera.
    _simulateFrom(game, baseState, simulate) {
        const validMoves = game.validMoves;
        try {
            return game.withoutSideEffects(() => {
                game.loadGameState(baseState);
                return simulate();
            });
        } finally {
            game.withoutSideEffects(() => game.loadGameState(baseState));
            game.validMoves = validMoves;
        }
    }
    // Salti dal nodo corrente, come nella ricerca originale: il primo salto
    // (depth 0) non è una mossa a sé, i successivi sì, e si prosegue solo da
    // caselle cariche. Restituisce true se search.emit chiede di fermarsi.
    // Il nodo torna com'era: un salto senza cattura si annulla rimettendo il
    // DRIFT al suo posto, uno con cattura ricaricando lo stato.
    _driftHops(game, path, consumeSources, depth, boardKey, search) {
        if (depth > DRIFT_MAX_CHAIN_DEPTH)
            return false;
        const piece = game.pieces.find(p => p.id === this.id);
        if (!piece)
            return false;
        const currentPos = clonePos(piece.position);
        const sources = [...consumeSources, currentPos];
        if (depth > 0 && !search.enter(piece, sources, depth, boardKey))
            return false;
        let snapshot = null;
        for (const move of this._collectBaseMoves(game, currentPos)) {
            const dest = { x: move.x, y: move.y };
            const hopper = game.pieces.find(p => p.id === this.id);
            const target = game.getPieceAt(dest);
            if (target) {
                snapshot = snapshot || game.getGameState(true);
                game.capture(target, hopper);
            }
            hopper.position = clonePos(dest);
            const childKey = target ? this._driftBoardKey(game, search) : boardKey;
            let stop = depth > 0 && search.emit(path, sources, dest, target ? "CATTURA" : "BASE", childKey);
            if (!stop && game.isSquareCharged(dest))
                stop = this._driftHops(game, [...path, clonePos(dest)], sources, depth + 1, childKey, search);
            if (stop)
                return true;
            if (target)
                game.loadGameState(snapshot);
            else
                game.pieces.find(p => p.id === this.id).position = clonePos(currentPos);
        }
        return false;
    }
    // Stato della scacchiera senza la casella di questo DRIFT, l'unica cosa
    // che cambia fra una cattura e l'altra. Le chiavi sono lunghe: si
    // numerano, così quelle dei nodi restano corte. search.shapes associa a
    // ogni scacchiera la stessa senza le ricariche, per le chiavi degli esiti.
    _driftBoardKey(game, search) {
        search.boards = search.boards || new Map();
        search.shapes = search.shapes || new Map();
        search.shapeIds = search.shapeIds || new Map();
        const state = game.getGameState(true);
        const key = driftStateKey(state, search.baseIds, this.id);
        if (!search.boards.has(key)) {
            const id = search.boards.size;
            search.boards.set(key, id);
            const shape = driftStateKey(state, search.baseIds, this.id, false);
            if (!search.shapeIds.has(shape))
                search.shapeIds.set(shape, search.shapeIds.size);
            search.shapes.set(id, search.shapeIds.get(shape));
        }
        return search.boards.get(key);
    }
    _driftPositionKey(game) {
        const piece = game.pieces.find(p => p.id === this.id);
        return piece ? `${piece.position.x},${piece.position.y}` : '-';
    }
    // Due nodi con la stessa chiave portano agli stessi esiti. Le caselle
    // lasciate (sources) contano solo per le cariche consumate a fine catena,
    // valutate sulla scacchiera finale:
    // - un fornitore non DRIFT carica in base alla sola posizione, che non
    //   cambia durante la catena: basta sapere se tocca una casella lasciata;
    // - un DRIFT carica una casella solo se occupata da un suo robot, e una
    //   casella lasciata può esserlo alla fine solo se lo è già, se il DRIFT
    //   ci torna (entro la portata dei salti rimasti) o se un'evocazione della
    //   CROWN ci mette un pezzo (e allora contano tutte).
    // Un'evocazione richiede la CROWN e la cattura di un pezzo alleato: se
    // nessun alleato è catturabile entro i salti rimasti, non ce ne saranno.
    _driftNodeKey(game, piece, sources, depth, boardKey, baseIds) {
        const touchedProviders = game.pieces
            .filter(p => p.type !== 'DRIFT' && p.isChargeProvider() && p.doesConsumeCharge() &&
                sources.some(pos => p.providesChargeTo(pos, game)))
            .map(p => driftCanonicalId(p, baseIds))
            .sort();
        const current = piece.position;
        const reach = DRIFT_REACH[DRIFT_MAX_CHAIN_DEPTH - depth + 1];
        const inReach = pos => reach.has(`${pos.x - current.x},${pos.y - current.y}`);
        const anySquare = game.hasCrown(this.player) && game.pieces.some(p =>
            p.id !== this.id && p.player === this.player && inReach(p.position) && canCapturePiece(game, piece, p));
        const squares = sources
            .filter(pos => {
                if (anySquare || inReach(pos))
                    return true;
                const occupant = game.getPieceAt(pos);
                return occupant && occupant.id !== this.id;
            })
            .map(pos => `${pos.x},${pos.y}`);
        return [
            depth,
            boardKey,
            `${current.x},${current.y}`,
            touchedProviders.join(','),
            [...new Set(squares)].sort().join(';')
        ].join('|');
    }
    executeMove(move, game, flag) {
        if (move && move.action === 'drift_chain' && Array.isArray(move.chain)) {
            const consume = [];
            if (move.consumeChargeFrom) {
                if (Array.isArray(move.consumeChargeFrom))
                    consume.push(...move.consumeChargeFrom.map(clonePos));
                else
                    consume.push(clonePos(move.consumeChargeFrom));
            }
            const sequence = [...move.chain, { x: move.x, y: move.y }];
            let from = clonePos(this.position);
            sequence.forEach(dest => {
                const target = game.getPieceAt(dest);
                if (target)
                    game.capture(target, this);
                this.position = clonePos(dest);
            });
            consume.forEach(pos => game.consumeChargeAt(pos));
            game.endTurn(flag);
            return;
        }
        super.executeMove(move, game, flag);
    }
    isChargeProvider() {
        return true;
    }
    providesChargeTo(pos, game) {
        if (pos.y !== this.position.y)
            return false;
        const piece = game.getPieceAt(pos);
        return piece && piece.player === this.player && isRobotType(piece.type);
    }
}
class Blast extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) {
        super('BLAST', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal = false) {
        const moves = collectLinearMoves(game, this, [DIRECTIONS.N, DIRECTIONS.S, DIRECTIONS.E, DIRECTIONS.W], 1);
        moves.push(...this._collectSwapMoves(game));
        if (game.isSquareCharged(this.position)) {
            const ability = this._collectAbility(game);
            if (ability)
                moves.push(ability);
        }
        if (hypotetycal)
            return moves;
        return game.validMove(moves, this);
    }
    _collectSwapMoves(game) {
        const results = [];
        const dirs = [DIRECTIONS.N, DIRECTIONS.S, DIRECTIONS.E, DIRECTIONS.W];
        dirs.forEach(dir => {
            let cursor = addPos(this.position, dir);
            while (isInBoard(cursor)) {
                const piece = game.getPieceAt(cursor);
                if (piece) {
                    if (piece.player === this.player) {
                        results.push({
                            x: cursor.x,
                            y: cursor.y,
                            type: "SPOSTAMENTO",
                            action: 'blast_swap',
                            targetId: piece.id
                        });
                    }
                    break;
                }
                cursor = addPos(cursor, dir);
            }
        });
        return results;
    }
    _collectAbility(game) {
        const forward = getForwardDirection(this.player);
        const backward = getBackwardDirection(this.player);
        let allyBehind = null;
        let cursor = addPos(this.position, backward);
        while (isInBoard(cursor)) {
            const piece = game.getPieceAt(cursor);
            if (piece) {
                if (piece.player === this.player)
                    allyBehind = piece;
                break;
            }
            cursor = addPos(cursor, backward);
        }
        if (!allyBehind)
            return null;
        let targetAhead = null;
        cursor = addPos(this.position, forward);
        while (isInBoard(cursor)) {
            const piece = game.getPieceAt(cursor);
            if (piece) {
                targetAhead = clonePos(cursor);
                break;
            }
            cursor = addPos(cursor, forward);
        }
        if (!targetAhead)
            return null;
        return {
            x: this.position.x,
            y: this.position.y,
            type: "DISTRUZIONE",
            action: 'blast_fire',
            allyId: allyBehind.id,
            targetPosition: targetAhead,
            consumeChargeFrom: clonePos(this.position),
            isChargeAbility: true
        };
    }
    executeMove(move, game, flag) {
        if (move && move.action === 'blast_swap') {
            const targetPiece = game.pieces.find(p => p.id === move.targetId);
            if (!targetPiece)
                return;
            const temp = clonePos(this.position);
            this.position = clonePos(targetPiece.position);
            targetPiece.position = temp;
            game.endTurn(flag);
            return;
        }
        if (move && move.action === 'blast_fire') {
            const ally = game.pieces.find(p => p.id === move.allyId);
            if (ally)
                game.capture(ally, this);
            if (move.targetPosition) {
                const victim = game.getPieceAt(move.targetPosition);
                if (victim)
                    game.capture(victim, this);
            }
            if (move.consumeChargeFrom)
                game.consumeChargeAt(move.consumeChargeFrom);
            game.endTurn(flag);
            return;
        }
        super.executeMove(move, game, flag);
    }
}
class Leap extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) {
        super('LEAP', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal = false) {
        const moves = collectJumpMoves(game, this, KNIGHT_MOVES);
        if (hypotetycal)
            return moves;
        return game.validMove(moves, this);
    }
    executeMove(move, game, flag) {
        const target = game.getPieceAt({ x: move.x, y: move.y });
        super.executeMove(move, game, flag);
        if (target && target.player !== this.player)
            this.resetCharge();
    }
    isChargeProvider() {
        return true;
    }
    providesChargeTo(pos) {
        const dx = Math.abs(pos.x - this.position.x);
        const dy = Math.abs(pos.y - this.position.y);
        return Math.max(dx, dy) <= 2;
    }
}
class Seed extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) {
        super('SEED', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal = false) {
        return [];
    }
    onCaptured(game, byPiece) {
        if (byPiece && typeof byPiece.resetCharge === 'function')
            byPiece.resetCharge();
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                if (dx === 0 && dy === 0)
                    continue;
                const pos = { x: this.position.x + dx, y: this.position.y + dy };
                if (!isInBoard(pos))
                    continue;
                const neighbor = game.getPieceAt(pos);
                if (neighbor && neighbor.player === this.player)
                    neighbor.resetCharge();
            }
        }
    }
}
class Ward extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) {
        super('WARD', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal = false) {
        const moves = collectLinearMoves(game, this, Object.values(DIRECTIONS), 1);
        if (hypotetycal)
            return moves;
        return game.validMove(moves, this);
    }
    doesConsumeCharge() {
        return false;
    }
    isChargeProvider() {
        return true;
    }
    providesChargeTo(pos) {
        const dx = Math.abs(pos.x - this.position.x);
        const dy = Math.abs(pos.y - this.position.y);
        return Math.max(dx, dy) === 1;
    }
}
class Kick extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) {
        super('KICK', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal = false) {
        const moves = collectJumpMoves(game, this, KNIGHT_MOVES);
        if (game.isSquareCharged(this.position))
            moves.push(...this._collectKickMoves(game));
        if (hypotetycal)
            return moves;
        return game.validMove(moves, this);
    }
    _collectKickMoves(game) {
        const results = [];
        Object.values(DIRECTIONS).forEach(dir => {
            const targetPos = addPos(this.position, dir);
            if (!isInBoard(targetPos))
                return;
            const targetPiece = game.getPieceAt(targetPos);
            if (!targetPiece)
                return;
            const landing = this._findKickDestination(game, targetPos, dir);
            if (!landing)
                return;
            results.push({
                x: this.position.x,
                y: this.position.y,
                type: "SPOSTAMENTO",
                action: 'kick_push',
                targetId: targetPiece.id,
                destination: landing,
                consumeChargeFrom: clonePos(this.position),
                chargeAlly: targetPiece.player === this.player,
                isChargeAbility: true
            });
        });
        return results;
    }
    _findKickDestination(game, start, dir) {
        let current = clonePos(start);
        let next = addPos(current, dir);
        let lastFree = null;
        while (isInBoard(next)) {
            if (game.getPieceAt(next))
                break;
            lastFree = clonePos(next);
            current = next;
            next = addPos(current, dir);
        }
        return lastFree;
    }
    executeMove(move, game, flag) {
        if (move && move.action === 'kick_push') {
            const target = game.pieces.find(p => p.id === move.targetId);
            if (!target)
                return;
            target.position = clonePos(move.destination);
            if (move.consumeChargeFrom)
                game.consumeChargeAt(move.consumeChargeFrom);
            if (move.chargeAlly)
                target.resetCharge();
            game.endTurn(flag);
            return;
        }
        super.executeMove(move, game, flag);
    }
}
class Lance extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) {
        super('LANCE', player, position, id, timer, chargeCooldown);
        this._offsets = [
            { dx: 3, dy: -1 }, { dx: 3, dy: 1 },
            { dx: -3, dy: -1 }, { dx: -3, dy: 1 },
            { dx: 1, dy: -3 }, { dx: -1, dy: -3 },
            { dx: 1, dy: 3 }, { dx: -1, dy: 3 }
        ];
    }
    getValidMoves(game, hypotetycal = false) {
        const moves = collectJumpMoves(game, this, this._offsets);
        if (hypotetycal)
            return moves;
        return game.validMove(moves, this);
    }
    isChargeProvider() {
        return true;
    }
    providesChargeTo(pos) {
        return this._offsets.some(offset => positionsEqual(pos, {
            x: this.position.x + offset.dx,
            y: this.position.y + offset.dy
        }));
    }
}
class Send extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) {
        super('SEND', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal = false) {
        const moves = collectLinearMoves(game, this, [DIRECTIONS.NE, DIRECTIONS.NW, DIRECTIONS.SE, DIRECTIONS.SW], 1);
        if (game.isSquareCharged(this.position))
            moves.push(...this._collectDeployMoves(game));
        if (hypotetycal)
            return moves;
        return game.validMove(moves, this);
    }
    _collectDeployMoves(game) {
        const results = [];
        const forbiddenRow = this.player === WHITE ? 0 : BOARD_HEIGHT - 1;
        for (let y = 0; y < BOARD_HEIGHT; y++) {
            if (y === forbiddenRow)
                continue;
            for (let x = 0; x < BOARD_WIDTH; x++) {
                if (game.getPieceAt({ x, y }))
                    continue;
                results.push({
                    x: this.position.x,
                    y: this.position.y,
                    type: "SPOSTAMENTO",
                    action: 'send_deploy',
                    spawn: { x, y },
                    consumeChargeFrom: clonePos(this.position),
                    isChargeAbility: true
                });
            }
        }
        return results;
    }
    executeMove(move, game, flag) {
        if (move && move.action === 'send_deploy') {
            if (move.consumeChargeFrom)
                game.consumeChargeAt(move.consumeChargeFrom);
            const spawn = move.spawn;
            if (spawn && !game.getPieceAt(spawn)) {
                const courier = createPiece('COURIER', this.player, clonePos(spawn));
                if (courier)
                    game.pieces.push(courier);
            }
            game.endTurn(flag);
            return;
        }
        super.executeMove(move, game, flag);
    }
}
class Courier extends Piece {
    constructor(player, position, id = null, timer = 0, chargeCooldown = 0) {
        super('COURIER', player, position, id, timer, chargeCooldown);
    }
    getValidMoves(game, hypotetycal = false) {
        const moves = [];
        if (game.isSquareCharged(this.position)) {
            const forward = getForwardDirection(this.player);
            const dest = addPos(this.position, forward);
            if (isInBoard(dest) && !game.getPieceAt(dest)) {
                moves.push({
                    x: dest.x,
                    y: dest.y,
                    type: "BASE",
                    action: 'courier_dash',
                    consumeChargeFrom: clonePos(this.position),
                    isChargeAbility: true
                });
            }
        }
        if (hypotetycal)
            return moves;
        return game.validMove(moves, this);
    }
    isChargeProvider() {
        return true;
    }
    providesChargeTo(pos) {
        const back = getBackwardDirection(this.player);
        const behind = addPos(this.position, back);
        return positionsEqual(pos, behind);
    }
    executeMove(move, game, flag) {
        if (move && move.action === 'courier_dash') {
            if (move.consumeChargeFrom)
                game.consumeChargeAt(move.consumeChargeFrom);
            this.position = { x: move.x, y: move.y };
            this.resetCharge();
            game.lastTurnCapture = false;
            game.phase = PLAY;
            game.checkedPlayer = null;
            this._handleArrival(game);
            game.clearSelection();
            game.validMoves = [];
            game._pushHistorySnapshot();
            game.aggiorna();
            return;
        }
        super.executeMove(move, game, flag);
    }
    _handleArrival(game) {
        const atEnd = (this.player === WHITE && this.position.y === 0) ||
                      (this.player === BLACK && this.position.y === BOARD_HEIGHT - 1);
        if (!atEnd)
            return;
        const maxCost = 3;
        const spawnRows = this.player === WHITE ? [BOARD_HEIGHT - 3, BOARD_HEIGHT - 2, BOARD_HEIGHT - 1] : [0, 1, 2];
        const candidates = Array.from(ROBOT_TYPES).filter(type =>
            type !== 'CROWN' && getPerPieceCost(type) <= maxCost
        );
        if (!candidates.length)
            return;
        candidates.sort((a, b) => getPerPieceCost(b) - getPerPieceCost(a));
        const selectedType = candidates[0];
        for (const y of spawnRows) {
            for (let x = 0; x < BOARD_WIDTH; x++) {
                if (!game.getPieceAt({ x, y })) {
                    const piece = createPiece(selectedType, this.player, { x, y });
                    if (piece) {
                        game.pieces.push(piece);
                        return;
                    }
                }
            }
        }
    }
}
//   Funzioni Helper   
function createPiece(type, player, position, id = null, timer = 0, chargeCooldown = 0) { // Accept optional id and timer
    switch (type) {
        // Pezzi di Scacchi 2
        case 'SGUSCIO':
            return new Sguscio(player, position, id, timer, chargeCooldown);
        case 'CERVOCERONTE':
            return new Cervoceronte(player, position, id, timer, chargeCooldown);
        case 'CERVOROLLANTE':
            return new Cervorollante(player, position, id, timer, chargeCooldown);
        case 'ONISCOGLIO':
            return new Oniscoglio(player, position, id, timer, chargeCooldown);
        case 'ONISCONTRO':
            // Se Oniscontro viene creato da evolve di Oniscoglio, l'ID e il timer dell'Oniscoglio originale
            // dovrebbero essere passati qui se createPiece fosse usata in evolve.
            // Attualmente evolve crea new Oniscontro() direttamente.
            return new Oniscontro(player, position, id, timer, chargeCooldown);
        case 'FORBICISSIMA':
            return new Forbicissima(player, position, id, timer, chargeCooldown);
        case 'NECROMANTIDE':
            return new Necromantide(player, position, id, timer, chargeCooldown);
        case 'ZOMPINO':
            return new Zompino(player, position, id, timer, chargeCooldown);
        case 'CICACIARA':
            return new Cicaciara(player, position, id, timer, chargeCooldown);
        case 'TERMITICI':
            return new Termitici(player, position, id, timer, chargeCooldown);
        case 'TERMICIDIALI':
             // Se Termicidiali viene creato da evolve di Termitici, l'ID e il timer del Termitico originale
            // dovrebbero essere passati qui se createPiece fosse usata in evolve.
            // Attualmente evolve crea new Termicidiali() direttamente.
            return new Termicidiali(player, position, id, timer, chargeCooldown);
        case 'REGINA_TERRORMITE':
            return new ReginaTerrormite(player, position, id, timer, chargeCooldown);
        case 'SGUSCIOPENDRA':
            return new Sgusciopendra(player, position, id, timer, chargeCooldown);
        case 'CROWN':
            return new Crown(player, position, id, timer, chargeCooldown);
        case 'SPARK':
            return new Spark(player, position, id, timer, chargeCooldown);
        case 'BEAM':
            return new Beam(player, position, id, timer, chargeCooldown);
        case 'JET':
            return new Jet(player, position, id, timer, chargeCooldown);
        case 'BEACON':
            return new Beacon(player, position, id, timer, chargeCooldown);
        case 'SLIDE':
            return new Slide(player, position, id, timer, chargeCooldown);
        case 'DRIFT':
            return new Drift(player, position, id, timer, chargeCooldown);
        case 'BLAST':
            return new Blast(player, position, id, timer, chargeCooldown);
        case 'LEAP':
            return new Leap(player, position, id, timer, chargeCooldown);
        case 'SEED':
            return new Seed(player, position, id, timer, chargeCooldown);
        case 'WARD':
            return new Ward(player, position, id, timer, chargeCooldown);
        case 'KICK':
            return new Kick(player, position, id, timer, chargeCooldown);
        case 'LANCE':
            return new Lance(player, position, id, timer, chargeCooldown);
        case 'SEND':
            return new Send(player, position, id, timer, chargeCooldown);
        case 'COURIER':
            return new Courier(player, position, id, timer, chargeCooldown);
        // Pezzi classici degli scacchi
        case 'PEDONE':
            return new Pedone(player, position, id, timer, chargeCooldown);
        case 'TORRE':
            return new Torre(player, position, id, timer, chargeCooldown);
        case 'CAVALLO':
            return new Cavallo(player, position, id, timer, chargeCooldown);
        case 'ALFIERE':
            return new Alfiere(player, position, id, timer, chargeCooldown);
        case 'REGINA':
            return new Regina(player, position, id, timer, chargeCooldown);
        case 'RE':
            return new Re(player, position, id, timer, chargeCooldown);
        default:
            console.error(`Unknown piece type: ${type}`);
            return null;
    }
}
function canCapturePiece(game, piece, targetPiece){
    if (!targetPiece)
        return false;
    if (targetPiece.type === 'BEACON')
        return false;
    if (targetPiece.player !== piece.player)
        return true;
    if (targetPiece.type === 'SGUSCIO')
        return true;
    return game.canFriendlyCapture(piece.player);
}
function canOccupySquare(game, piece, targetPiece){
    if (!targetPiece)
        return true;
    return canCapturePiece(game, piece, targetPiece);
}
function isInBoard(pos) {
    return pos.x >= 0 && pos.x < BOARD_WIDTH && pos.y >= 0 && pos.y < BOARD_HEIGHT;
}
function mossa (game, pos){//aggiunge la mossa cattura o base
    if (!game.getPieceAt(pos))
        return {
            x: pos.x,     // Assegna direttamente x
            y: pos.y,     // Assegna direttamente y
            type: "BASE" // Assegna il tipo
        };
    else
        return {
            x: pos.x,     // Assegna direttamente x
            y: pos.y,     // Assegna direttamente y
            type: "CATTURA" // Assegna il tipo
        }
}

// --- Helper funzioni ROBOT ---
const ROBOT_TYPES = new Set([
    'CROWN',
    'SPARK',
    'BEAM',
    'JET',
    'BEACON',
    'SLIDE',
    'DRIFT',
    'BLAST',
    'LEAP',
    'SEED',
    'WARD',
    'KICK',
    'LANCE',
    'SEND',
    'COURIER'
]);

function isRobotType(type) {
    return ROBOT_TYPES.has(type);
}

function getPerPieceCost(type) {
    const info = P_INFO[type];
    if (!info)
        return Infinity;
    const swarmCount = info.swarmCount || 1;
    return info.cost / swarmCount;
}

function getForwardDirection(player) {
    return player === WHITE ? DIRECTIONS.N : DIRECTIONS.S;
}

function getBackwardDirection(player) {
    return player === WHITE ? DIRECTIONS.S : DIRECTIONS.N;
}

function getLeftDirection(player) {
    return player === WHITE ? DIRECTIONS.W : DIRECTIONS.E;
}

function getRightDirection(player) {
    return player === WHITE ? DIRECTIONS.E : DIRECTIONS.W;
}

function clonePos(pos) {
    if (!pos)
        return null;
    return { x: pos.x, y: pos.y };
}

function positionsEqual(a, b) {
    return a && b && a.x === b.x && a.y === b.y;
}

function addPos(pos, dir, steps = 1) {
    return { x: pos.x + dir.x * steps, y: pos.y + dir.y * steps };
}

// Chiavi della ricerca a catena del DRIFT. I pezzi evocati durante la
// simulazione ricevono id sempre nuovi: nella chiave li distingue la casella,
// così due catene che evocano lo stesso pezzo nello stesso posto coincidono.
function driftCanonicalId(piece, baseIds) {
    return baseIds.has(piece.id) ? String(piece.id) : `n${piece.position.x},${piece.position.y}`;
}

// Stato serializzato, senza la casella del pezzo movingId (e, se richiesto,
// senza le ricariche).
function driftStateKey(state, baseIds, movingId, withCooldowns = true) {
    const { chatMessages, pieces, ...rest } = state;
    const pieceKeys = pieces.map(p => {
        const square = p.id === movingId ? '' : `${p.position.x},${p.position.y}`;
        const cooldown = withCooldowns ? p.chargeCooldown : '';
        return `${driftCanonicalId(p, baseIds)}:${p.type}:${p.player}:${square}:${p.timer}:${cooldown}`;
    });
    return `${JSON.stringify(rest)}#${pieceKeys.join(';')}`;
}

// Ricarica di ogni pezzo dopo consumeChargeAt sulle caselle lasciate, come a
// fine catena. Il consumo porta sempre la ricarica allo stesso valore, quindi
// l'ordine delle caselle non conta.
function driftFinalCooldowns(game, consumeSources) {
    const consumed = new Set();
    consumeSources.forEach(pos => {
        game.getChargeProvidersAt(pos).forEach(provider => {
            if (provider.doesConsumeCharge())
                consumed.add(provider);
        });
    });
    return game.pieces.map(p => consumed.has(p) ? p.getChargeCooldown() : p.chargeCooldown).join(',');
}

function collectLinearMoves(game, piece, directions, maxSteps = Infinity, { allowCapture = true } = {}) {
    const moves = [];
    directions.forEach(dir => {
        for (let step = 1; step <= maxSteps; step++) {
            const newPos = addPos(piece.position, dir, step);
            if (!isInBoard(newPos))
                break;
            const targetPiece = game.getPieceAt(newPos);
            if (!targetPiece) {
                moves.push(mossa(game, newPos));
                continue;
            }
            if (allowCapture && canOccupySquare(game, piece, targetPiece))
                moves.push(mossa(game, newPos));
            break;
        }
    });
    return moves;
}

function collectJumpMoves(game, piece, offsets, { allowCapture = true, requireEmptyLanding = false } = {}) {
    const moves = [];
    offsets.forEach(offset => {
        const newPos = {
            x: piece.position.x + offset.dx,
            y: piece.position.y + offset.dy
        };
        if (!isInBoard(newPos))
            return;
        const targetPiece = game.getPieceAt(newPos);
        if (!targetPiece) {
            if (!requireEmptyLanding)
                moves.push(mossa(game, newPos));
            else
                moves.push({ x: newPos.x, y: newPos.y, type: "BASE" });
            return;
        }
        if (!allowCapture)
            return;
        if (canOccupySquare(game, piece, targetPiece))
            moves.push(mossa(game, newPos));
    });
    return moves;
}

export {
    Piece, Sguscio, Cervoceronte, Cervorollante, Oniscoglio, Oniscontro,
    Forbicissima, Necromantide, Zompino, Cicaciara, Termitici, Termicidiali,
    ReginaTerrormite, Sgusciopendra, Pedone, Torre, Cavallo, Alfiere, Regina, Re,
    Crown, Spark, Beam, Jet, Beacon, Slide, Drift, Blast, Leap, Seed, Ward, Kick,
    Lance, Send, Courier,
    createPiece, canCapturePiece, canOccupySquare, isInBoard, mossa,
    ROBOT_TYPES, isRobotType, getPerPieceCost,
    getForwardDirection, getBackwardDirection, getLeftDirection, getRightDirection,
    clonePos, positionsEqual, addPos,
    collectLinearMoves, collectJumpMoves,
};
