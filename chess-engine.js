/*
 * Complete pure-JS Chess Engine
 * Supports: all piece rules, castling, en passant, promotion,
 * check/checkmate/stalemate/draw, FEN, SAN, undo, attackers/defenders.
 */
(function (global) {
  'use strict';

  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const PIECE_VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
  const PIECE_NAME_AR = {
    p: 'البيدق',
    n: 'الحصان',
    b: 'الفيل',
    r: 'القلعة',
    q: 'الوزير',
    k: 'الملك'
  };

  function inBounds(r, c) {
    return r >= 0 && r < 8 && c >= 0 && c < 8;
  }

  function rcToSq(r, c) {
    return FILES[c] + (8 - r);
  }

  function sqToRc(sq) {
    if (!sq || sq.length !== 2) return null;
    const c = FILES.indexOf(sq[0]);
    const r = 8 - parseInt(sq[1], 10);
    if (c < 0 || r < 0 || r > 7 || Number.isNaN(r)) return null;
    return { r, c };
  }

  function opp(color) {
    return color === 'w' ? 'b' : 'w';
  }

  class ChessGame {
    constructor(fen = START_FEN) {
      this.load(fen);
    }

    load(fen = START_FEN) {
      const parts = fen.trim().split(/\s+/);
      this.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      const rows = parts[0].split('/');
      for (let r = 0; r < 8; r++) {
        let c = 0;
        for (const ch of rows[r]) {
          if (ch >= '1' && ch <= '8') {
            c += parseInt(ch, 10);
          } else {
            const color = ch === ch.toUpperCase() ? 'w' : 'b';
            this.board[r][c] = { type: ch.toLowerCase(), color };
            c++;
          }
        }
      }
      this.turn = parts[1] === 'b' ? 'b' : 'w';
      const cast = parts[2] || '-';
      this.castling = {
        wK: cast.includes('K'),
        wQ: cast.includes('Q'),
        bK: cast.includes('k'),
        bQ: cast.includes('q')
      };
      this.epSquare = parts[3] && parts[3] !== '-' ? sqToRc(parts[3]) : null;
      this.halfmove = parseInt(parts[4] || '0', 10);
      this.fullmove = parseInt(parts[5] || '1', 10);
      this.history = [];
      this.positionCounts = {};
      this._recordPosition();
    }

    clone() {
      const g = new ChessGame(this.fen());
      g.history = this.history.map(h => ({ ...h }));
      g.positionCounts = { ...this.positionCounts };
      return g;
    }

    fen() {
      const rows = [];
      for (let r = 0; r < 8; r++) {
        let empty = 0;
        let s = '';
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (!p) {
            empty++;
          } else {
            if (empty) { s += empty; empty = 0; }
            s += p.color === 'w' ? p.type.toUpperCase() : p.type;
          }
        }
        if (empty) s += empty;
        rows.push(s);
      }
      let cast = '';
      if (this.castling.wK) cast += 'K';
      if (this.castling.wQ) cast += 'Q';
      if (this.castling.bK) cast += 'k';
      if (this.castling.bQ) cast += 'q';
      if (!cast) cast = '-';
      const ep = this.epSquare ? rcToSq(this.epSquare.r, this.epSquare.c) : '-';
      return `${rows.join('/')} ${this.turn} ${cast} ${ep} ${this.halfmove} ${this.fullmove}`;
    }

    positionKey() {
      const f = this.fen().split(' ');
      const boardPart = f[0];
      const turnPart = f[1];
      const castPart = f[2];
      // FIDE rule: en passant square only distinguishes positions if an enemy pawn can ACTUALLY capture it legally
      let epPart = '-';
      if (this.epSquare) {
        const ep = this.epSquare;
        const capRow = this.turn === 'w' ? ep.r + 1 : ep.r - 1;
        for (const dc of [-1, 1]) {
          const pc = this.get(capRow, ep.c + dc);
          if (pc && pc.color === this.turn && pc.type === 'p') {
            const st = this._applyRaw({ fromR: capRow, fromC: ep.c + dc, toR: ep.r, toC: ep.c, piece: 'p', color: this.turn, captured: 'p', ep: true });
            const legalEp = !this.inCheck(this.turn === 'w' ? 'b' : 'w');
            this._undoRaw(st);
            if (legalEp) {
              epPart = rcToSq(ep.r, ep.c);
              break;
            }
          }
        }
      }
      return `${boardPart} ${turnPart} ${castPart} ${epPart}`;
    }

    _recordPosition() {
      const key = this.positionKey();
      this.positionCounts[key] = (this.positionCounts[key] || 0) + 1;
    }

    get(r, c) {
      return inBounds(r, c) ? this.board[r][c] : null;
    }

    getSq(sq) {
      const rc = sqToRc(sq);
      return rc ? this.board[rc.r][rc.c] : null;
    }

    findKing(color) {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && p.type === 'k' && p.color === color) return { r, c };
        }
      }
      return null;
    }

    getAttackers(r, c, byColor) {
      const attackers = [];
      // Pawn attacks
      const pawnDir = byColor === 'w' ? 1 : -1;
      for (const dc of [-1, 1]) {
        const pr = r + pawnDir, pc = c + dc;
        const p = this.get(pr, pc);
        if (p && p.color === byColor && p.type === 'p') {
          attackers.push({ r: pr, c: pc, piece: p });
        }
      }
      // Knight attacks
      const knightDirs = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
      for (const [dr, dc] of knightDirs) {
        const nr = r + dr, nc = c + dc;
        const p = this.get(nr, nc);
        if (p && p.color === byColor && p.type === 'n') {
          attackers.push({ r: nr, c: nc, piece: p });
        }
      }
      // King attacks
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const kr = r + dr, kc = c + dc;
          const p = this.get(kr, kc);
          if (p && p.color === byColor && p.type === 'k') {
            attackers.push({ r: kr, c: kc, piece: p });
          }
        }
      }
      // Diagonal sliders (bishop / queen)
      const diagDirs = [[-1,-1],[-1,1],[1,-1],[1,1]];
      for (const [dr, dc] of diagDirs) {
        let nr = r + dr, nc = c + dc;
        while (inBounds(nr, nc)) {
          const p = this.board[nr][nc];
          if (p) {
            if (p.color === byColor && (p.type === 'b' || p.type === 'q')) {
              attackers.push({ r: nr, c: nc, piece: p });
            }
            break;
          }
          nr += dr; nc += dc;
        }
      }
      // Orthogonal sliders (rook / queen)
      const orthoDirs = [[-1,0],[1,0],[0,-1],[0,1]];
      for (const [dr, dc] of orthoDirs) {
        let nr = r + dr, nc = c + dc;
        while (inBounds(nr, nc)) {
          const p = this.board[nr][nc];
          if (p) {
            if (p.color === byColor && (p.type === 'r' || p.type === 'q')) {
              attackers.push({ r: nr, c: nc, piece: p });
            }
            break;
          }
          nr += dr; nc += dc;
        }
      }
      return attackers;
    }

    isSquareAttacked(r, c, byColor) {
      return this.getAttackers(r, c, byColor).length > 0;
    }

    inCheck(color = this.turn) {
      const k = this.findKing(color);
      if (!k) return false;
      return this.isSquareAttacked(k.r, k.c, opp(color));
    }

    generatePseudoMoves(color = this.turn) {
      const moves = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (!p || p.color !== color) continue;

          if (p.type === 'p') {
            const dir = color === 'w' ? -1 : 1;
            const startRow = color === 'w' ? 6 : 1;
            const promoRow = color === 'w' ? 0 : 7;

            // Forward 1
            const r1 = r + dir;
            if (inBounds(r1, c) && !this.board[r1][c]) {
              if (r1 === promoRow) {
                for (const promo of ['q', 'r', 'b', 'n']) {
                  moves.push({ fromR: r, fromC: c, toR: r1, toC: c, piece: p.type, color, promo });
                }
              } else {
                moves.push({ fromR: r, fromC: c, toR: r1, toC: c, piece: p.type, color });
                // Forward 2
                const r2 = r + dir * 2;
                if (r === startRow && !this.board[r2][c]) {
                  moves.push({ fromR: r, fromC: c, toR: r2, toC: c, piece: p.type, color, doublePush: true });
                }
              }
            }
            // Captures
            for (const dc of [-1, 1]) {
              const nc = c + dc;
              if (!inBounds(r1, nc)) continue;
              const target = this.board[r1][nc];
              if (target && target.color !== color) {
                if (r1 === promoRow) {
                  for (const promo of ['q', 'r', 'b', 'n']) {
                    moves.push({ fromR: r, fromC: c, toR: r1, toC: nc, piece: p.type, color, captured: target.type, promo });
                  }
                } else {
                  moves.push({ fromR: r, fromC: c, toR: r1, toC: nc, piece: p.type, color, captured: target.type });
                }
              } else if (this.epSquare && this.epSquare.r === r1 && this.epSquare.c === nc) {
                moves.push({ fromR: r, fromC: c, toR: r1, toC: nc, piece: p.type, color, captured: 'p', ep: true });
              }
            }
          } else if (p.type === 'n') {
            const dirs = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
            for (const [dr, dc] of dirs) {
              const nr = r + dr, nc = c + dc;
              if (!inBounds(nr, nc)) continue;
              const t = this.board[nr][nc];
              if (!t || t.color !== color) {
                moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, piece: p.type, color, captured: t ? t.type : null });
              }
            }
          } else if (p.type === 'b' || p.type === 'r' || p.type === 'q') {
            const dirs = [];
            if (p.type === 'b' || p.type === 'q') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
            if (p.type === 'r' || p.type === 'q') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
            for (const [dr, dc] of dirs) {
              let nr = r + dr, nc = c + dc;
              while (inBounds(nr, nc)) {
                const t = this.board[nr][nc];
                if (!t) {
                  moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, piece: p.type, color });
                } else {
                  if (t.color !== color) {
                    moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, piece: p.type, color, captured: t.type });
                  }
                  break;
                }
                nr += dr; nc += dc;
              }
            }
          } else if (p.type === 'k') {
            for (let dr = -1; dr <= 1; dr++) {
              for (let dc = -1; dc <= 1; dc++) {
                if (!dr && !dc) continue;
                const nr = r + dr, nc = c + dc;
                if (!inBounds(nr, nc)) continue;
                const t = this.board[nr][nc];
                if (!t || t.color !== color) {
                  moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, piece: p.type, color, captured: t ? t.type : null });
                }
              }
            }
            // Castling
            const row = color === 'w' ? 7 : 0;
            if (r === row && c === 4 && !this.isSquareAttacked(row, 4, opp(color))) {
              if ((color === 'w' ? this.castling.wK : this.castling.bK) &&
                  !this.board[row][5] && !this.board[row][6] &&
                  this.board[row][7]?.type === 'r' && this.board[row][7]?.color === color &&
                  !this.isSquareAttacked(row, 5, opp(color)) &&
                  !this.isSquareAttacked(row, 6, opp(color))) {
                moves.push({ fromR: row, fromC: 4, toR: row, toC: 6, piece: 'k', color, castle: 'K' });
              }
              if ((color === 'w' ? this.castling.wQ : this.castling.bQ) &&
                  !this.board[row][3] && !this.board[row][2] && !this.board[row][1] &&
                  this.board[row][0]?.type === 'r' && this.board[row][0]?.color === color &&
                  !this.isSquareAttacked(row, 3, opp(color)) &&
                  !this.isSquareAttacked(row, 2, opp(color))) {
                moves.push({ fromR: row, fromC: 4, toR: row, toC: 2, piece: 'k', color, castle: 'Q' });
              }
            }
          }
        }
      }
      return moves;
    }

    _applyRaw(m) {
      const state = {
        move: m,
        capturedPiece: this.board[m.toR][m.toC],
        epCapturedPiece: null,
        epSquare: this.epSquare ? { ...this.epSquare } : null,
        castling: { ...this.castling },
        halfmove: this.halfmove,
        fullmove: this.fullmove
      };

      const moving = this.board[m.fromR][m.fromC];
      this.board[m.fromR][m.fromC] = null;

      if (m.ep) {
        const capR = m.color === 'w' ? m.toR + 1 : m.toR - 1;
        state.epCapturedPiece = this.board[capR][m.toC];
        this.board[capR][m.toC] = null;
      }

      if (m.castle === 'K') {
        this.board[m.fromR][5] = this.board[m.fromR][7];
        this.board[m.fromR][7] = null;
      } else if (m.castle === 'Q') {
        this.board[m.fromR][3] = this.board[m.fromR][0];
        this.board[m.fromR][0] = null;
      }

      this.board[m.toR][m.toC] = m.promo ? { type: m.promo, color: m.color } : moving;

      // Update castling rights
      if (moving.type === 'k') {
        if (m.color === 'w') { this.castling.wK = false; this.castling.wQ = false; }
        else { this.castling.bK = false; this.castling.bQ = false; }
      }
      if (m.fromR === 7 && m.fromC === 7) this.castling.wK = false;
      if (m.fromR === 7 && m.fromC === 0) this.castling.wQ = false;
      if (m.fromR === 0 && m.fromC === 7) this.castling.bK = false;
      if (m.fromR === 0 && m.fromC === 0) this.castling.bQ = false;
      if (m.toR === 7 && m.toC === 7) this.castling.wK = false;
      if (m.toR === 7 && m.toC === 0) this.castling.wQ = false;
      if (m.toR === 0 && m.toC === 7) this.castling.bK = false;
      if (m.toR === 0 && m.toC === 0) this.castling.bQ = false;

      // En passant square
      if (m.doublePush) {
        this.epSquare = { r: (m.fromR + m.toR) / 2, c: m.fromC };
      } else {
        this.epSquare = null;
      }

      if (moving.type === 'p' || m.captured) this.halfmove = 0;
      else this.halfmove++;

      if (this.turn === 'b') this.fullmove++;
      this.turn = opp(this.turn);
      return state;
    }

    _undoRaw(state) {
      const m = state.move;
      this.turn = opp(this.turn);
      this.castling = state.castling;
      this.epSquare = state.epSquare;
      this.halfmove = state.halfmove;
      this.fullmove = state.fullmove;

      const moving = { type: m.piece, color: m.color };
      this.board[m.fromR][m.fromC] = moving;
      this.board[m.toR][m.toC] = state.capturedPiece;

      if (m.ep) {
        const capR = m.color === 'w' ? m.toR + 1 : m.toR - 1;
        this.board[capR][m.toC] = state.epCapturedPiece;
      }
      if (m.castle === 'K') {
        this.board[m.fromR][7] = this.board[m.fromR][5];
        this.board[m.fromR][5] = null;
      } else if (m.castle === 'Q') {
        this.board[m.fromR][0] = this.board[m.fromR][3];
        this.board[m.fromR][3] = null;
      }
    }

    generateLegalMoves(color = this.turn) {
      const pseudo = this.generatePseudoMoves(color);
      const legal = [];
      for (const m of pseudo) {
        const st = this._applyRaw(m);
        if (!this.inCheck(color)) {
          legal.push(m);
        }
        this._undoRaw(st);
      }
      return legal;
    }

    getLegalMovesFrom(r, c) {
      return this.generateLegalMoves(this.turn).filter(m => m.fromR === r && m.fromC === c);
    }

    _computeSan(m, legalMoves) {
      if (m.castle === 'K') return 'O-O';
      if (m.castle === 'Q') return 'O-O-O';
      let san = '';
      if (m.piece !== 'p') {
        san += m.piece.toUpperCase();
        const amb = legalMoves.filter(x =>
          x.piece === m.piece && x.toR === m.toR && x.toC === m.toC &&
          (x.fromR !== m.fromR || x.fromC !== m.fromC)
        );
        if (amb.length > 0) {
          const sameFile = amb.some(x => x.fromC === m.fromC);
          const sameRank = amb.some(x => x.fromR === m.fromR);
          if (!sameFile) san += FILES[m.fromC];
          else if (!sameRank) san += (8 - m.fromR);
          else san += rcToSq(m.fromR, m.fromC);
        }
      } else if (m.captured) {
        san += FILES[m.fromC];
      }
      if (m.captured) san += 'x';
      san += rcToSq(m.toR, m.toC);
      if (m.promo) san += '=' + m.promo.toUpperCase();
      return san;
    }

    makeMove(fromR, fromC, toR, toC, promo = 'q') {
      const legal = this.generateLegalMoves(this.turn);
      const m = legal.find(x =>
        x.fromR === fromR && x.fromC === fromC && x.toR === toR && x.toC === toC &&
        (!x.promo || x.promo === promo)
      );
      if (!m) return null;
      return this.makeMoveObj(m, legal);
    }

    makeMoveObj(m, preLegal = null) {
      const legal = preLegal || this.generateLegalMoves(this.turn);
      let san = this._computeSan(m, legal);
      const st = this._applyRaw(m);

      const oppCheck = this.inCheck(this.turn);
      const oppLegal = this.generateLegalMoves(this.turn);
      if (oppCheck) {
        san += oppLegal.length === 0 ? '#' : '+';
      }

      const fullMove = {
        ...m,
        from: rcToSq(m.fromR, m.fromC),
        to: rcToSq(m.toR, m.toC),
        uci: rcToSq(m.fromR, m.fromC) + rcToSq(m.toR, m.toC) + (m.promo || ''),
        san,
        isCheck: oppCheck,
        isCheckmate: oppCheck && oppLegal.length === 0
      };
      st.move = fullMove;
      this.history.push(st);
      this._recordPosition();
      return fullMove;
    }

    undoMove() {
      if (this.history.length === 0) return null;
      const key = this.positionKey();
      if (this.positionCounts[key]) {
        this.positionCounts[key]--;
        if (this.positionCounts[key] <= 0) delete this.positionCounts[key];
      }
      const st = this.history.pop();
      this._undoRaw(st);
      return st.move;
    }

    isCheckmate() {
      return this.inCheck(this.turn) && this.generateLegalMoves(this.turn).length === 0;
    }

    isStalemate() {
      return !this.inCheck(this.turn) && this.generateLegalMoves(this.turn).length === 0;
    }

    isInsufficientMaterial() {
      const pieces = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && p.type !== 'k') pieces.push({ ...p, r, c });
        }
      }
      if (pieces.length === 0) return true;
      if (pieces.length === 1 && (pieces[0].type === 'n' || pieces[0].type === 'b')) return true;
      // All remaining pieces are bishops on the same square color (FIDE dead position)
      if (pieces.length >= 2 && pieces.every(p => p.type === 'b')) {
        const firstColor = (pieces[0].r + pieces[0].c) % 2;
        if (pieces.every(p => (p.r + p.c) % 2 === firstColor)) return true;
      }
      return false;
    }

    hasMatingMaterial(color) {
      // FIDE Article 6.9: Can this side deliver checkmate by any legal sequence?
      // Lone K, or K + single N/B (without enemy non-king pieces? Even simpler: standard FIDE check:
      // any pawn, rook, or queen, OR 2+ minor pieces can mate)
      let pawns = 0, rooks = 0, queens = 0, knights = 0, bishops = 0;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (!p || p.color !== color || p.type === 'k') continue;
          if (p.type === 'p') pawns++;
          else if (p.type === 'r') rooks++;
          else if (p.type === 'q') queens++;
          else if (p.type === 'n') knights++;
          else if (p.type === 'b') bishops++;
        }
      }
      if (pawns > 0 || rooks > 0 || queens > 0) return true;
      if (bishops >= 2 || (bishops >= 1 && knights >= 1) || knights >= 2) return true;
      return false;
    }

    isFivefold() {
      return this.getRepetitionCount() >= 5;
    }

    getRepetitionCount() {
      return this.positionCounts[this.positionKey()] || 0;
    }

    isThreefold() {
      return this.getRepetitionCount() >= 3;
    }

    getStatus() {
      if (this.isCheckmate()) return { over: true, type: 'checkmate', winner: opp(this.turn) };
      if (this.isStalemate()) return { over: true, type: 'stalemate', winner: null };
      if (this.halfmove >= 150) return { over: true, type: 'seventyfive', winner: null };
      if (this.halfmove >= 100) return { over: true, type: 'fifty', winner: null };
      if (this.isInsufficientMaterial()) return { over: true, type: 'insufficient', winner: null };
      if (this.isThreefold()) return { over: true, type: 'repetition', winner: null };
      return { over: false, type: this.inCheck() ? 'check' : 'playing', winner: null, repetitions: this.getRepetitionCount(), halfmove: this.halfmove };
    }

    getCapturedPieces() {
      const start = { w: { p: 8, n: 2, b: 2, r: 2, q: 1 }, b: { p: 8, n: 2, b: 2, r: 2, q: 1 } };
      const cur = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && p.type !== 'k') cur[p.color][p.type]++;
        }
      }
      const capturedByWhite = [];
      const capturedByBlack = [];
      for (const t of ['q', 'r', 'b', 'n', 'p']) {
        for (let i = 0; i < start.b[t] - cur.b[t]; i++) capturedByWhite.push(t);
        for (let i = 0; i < start.w[t] - cur.w[t]; i++) capturedByBlack.push(t);
      }
      return { w: capturedByWhite, b: capturedByBlack };
    }
  }

  global.ChessLib = {
    ChessGame,
    START_FEN,
    FILES,
    PIECE_VALUE,
    PIECE_NAME_AR,
    rcToSq,
    sqToRc,
    opp,
    inBounds
  };
})(window);
