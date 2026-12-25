/*
 * Smart Chess AI + Move Classifier (Brilliant/Great/Best/Excellent/Good/Book/Inaccuracy/Mistake/Blunder)
 * + Arabic Coaching Explanation Engine
 */
(function (global) {
  'use strict';

  const { PIECE_VALUE, PIECE_NAME_AR, opp, rcToSq } = global.ChessLib;

  const MATE_SCORE = 30000;

  // Piece-square tables from White's perspective (row 0 = rank 8)
  const PST = {
    p: [
      [0,  0,  0,  0,  0,  0,  0,  0],
      [50, 50, 50, 50, 50, 50, 50, 50],
      [10, 10, 20, 30, 30, 20, 10, 10],
      [5,  5, 10, 28, 28, 10,  5,  5],
      [0,  0,  0, 24, 24,  0,  0,  0],
      [5, -5,-10,  0,  0,-10, -5,  5],
      [5, 10, 10,-20,-20, 10, 10,  5],
      [0,  0,  0,  0,  0,  0,  0,  0]
    ],
    n: [
      [-50,-40,-30,-30,-30,-30,-40,-50],
      [-40,-20,  0,  0,  0,  0,-20,-40],
      [-30,  0, 12, 16, 16, 12,  0,-30],
      [-30,  5, 16, 22, 22, 16,  5,-30],
      [-30,  0, 16, 22, 22, 16,  0,-30],
      [-30,  5, 12, 16, 16, 12,  5,-30],
      [-40,-20,  0,  5,  5,  0,-20,-40],
      [-50,-40,-30,-30,-30,-30,-40,-50]
    ],
    b: [
      [-20,-10,-10,-10,-10,-10,-10,-20],
      [-10,  0,  0,  0,  0,  0,  0,-10],
      [-10,  0,  8, 12, 12,  8,  0,-10],
      [-10,  6,  8, 12, 12,  8,  6,-10],
      [-10,  0, 12, 12, 12, 12,  0,-10],
      [-10, 10, 10, 10, 10, 10, 10,-10],
      [-10,  6,  0,  0,  0,  0,  6,-10],
      [-20,-10,-10,-10,-10,-10,-10,-20]
    ],
    r: [
      [0,  0,  0,  0,  0,  0,  0,  0],
      [6, 12, 12, 12, 12, 12, 12,  6],
      [-5, 0,  0,  0,  0,  0,  0, -5],
      [-5, 0,  0,  0,  0,  0,  0, -5],
      [-5, 0,  0,  0,  0,  0,  0, -5],
      [-5, 0,  0,  0,  0,  0,  0, -5],
      [-5, 0,  0,  0,  0,  0,  0, -5],
      [0,  0,  0,  6,  6,  0,  0,  0]
    ],
    q: [
      [-20,-10,-10, -5, -5,-10,-10,-20],
      [-10,  0,  0,  0,  0,  0,  0,-10],
      [-10,  0,  5,  5,  5,  5,  0,-10],
      [-5,   0,  5,  5,  5,  5,  0, -5],
      [0,    0,  5,  5,  5,  5,  0, -5],
      [-10,  5,  5,  5,  5,  5,  0,-10],
      [-10,  0,  5,  0,  0,  0,  0,-10],
      [-20,-10,-10, -5, -5,-10,-10,-20]
    ],
    k: [
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-20,-30,-30,-40,-40,-30,-30,-20],
      [-10,-20,-20,-20,-20,-20,-20,-10],
      [ 20, 20,  0,  0,  0,  0, 20, 20],
      [ 20, 32, 10,  0,  0, 10, 32, 20]
    ]
  };

  // Compact opening book: key = space-joined UCI history -> { moves, name }
  const OPENING_BOOK = {
    '': { moves: ['e2e4', 'd2d4', 'c2c4', 'g1f3'], name: 'بداية اللعبة' },
    'e2e4': { moves: ['e7e5', 'c7c5', 'e7e6', 'c7c6'], name: 'افتتاح بيدق الملك' },
    'e2e4 e7e5': { moves: ['g1f3', 'f1c4', 'b1c3'], name: 'الافتتاح المفتوح' },
    'e2e4 e7e5 g1f3': { moves: ['b8c6', 'g8f6'], name: 'دفاع الحصان' },
    'e2e4 e7e5 g1f3 b8c6': { moves: ['f1c4', 'f1b5', 'd2d4'], name: 'المباراة الإيطالية / الإسبانية' },
    'e2e4 e7e5 g1f3 b8c6 f1c4': { moves: ['f8c5', 'g8f6'], name: 'الافتتاح الإيطالي' },
    'e2e4 e7e5 g1f3 b8c6 f1b5': { moves: ['a7a6', 'g8f6'], name: 'افتتاح روي لوبيز (الإسباني)' },
    'e2e4 c7c5': { moves: ['g1f3', 'b1c3'], name: 'الدفاع الصقلي' },
    'e2e4 c7c5 g1f3': { moves: ['d7d6', 'b8c6', 'e7e6'], name: 'الدفاع الصقلي' },
    'e2e4 e7e6': { moves: ['d2d4'], name: 'الدفاع الفرنسي' },
    'e2e4 c7c6': { moves: ['d2d4'], name: 'دفاع كارو-كان' },
    'd2d4': { moves: ['d7d5', 'g8f6', 'e7e6'], name: 'افتتاح بيدق الوزير' },
    'd2d4 d7d5': { moves: ['c2c4', 'g1f3', 'c1f4'], name: 'مناورة الوزير / نظام لندن' },
    'd2d4 d7d5 c2c4': { moves: ['e7e6', 'c7c6', 'd5c4'], name: 'مناورة الوزير' },
    'd2d4 g8f6': { moves: ['c2c4', 'g1f3'], name: 'الدفاع الهندي' }
  };

  // Classification definitions
  const CLASSES = {
    brilliant: { key: 'brilliant', labelAr: 'بريلينت', symbol: '!!', color: '#14b8a6' },
    great:     { key: 'great',     labelAr: 'رائعة',    symbol: '!',  color: '#3b82f6' },
    best:      { key: 'best',      labelAr: 'أفضل نقلة', symbol: '★', color: '#22c55e' },
    excellent: { key: 'excellent', labelAr: 'ممتازة',   symbol: '✓',  color: '#84cc16' },
    good:      { key: 'good',      labelAr: 'جيدة',     symbol: '○',  color: '#65a30d' },
    book:      { key: 'book',      labelAr: 'نظرية',    symbol: '📖', color: '#d97706' },
    tricky:    { key: 'tricky',    labelAr: 'فخ / مخادعة', symbol: '🪤', color: '#a855f7' },
    inaccuracy:{ key: 'inaccuracy',labelAr: 'غير دقيقة', symbol: '?!', color: '#facc15' },
    mistake:   { key: 'mistake',   labelAr: 'خطأ',      symbol: '?',  color: '#f97316' },
    miss:      { key: 'miss',      labelAr: 'ميس',      symbol: '✕',  color: '#f43f5e' },
    blunder:   { key: 'blunder',   labelAr: 'بلندر',    symbol: '??', color: '#ef4444' }
  };

  function evaluateBoard(game) {
    // Returns score from White's perspective (positive = White better)
    let score = 0;
    let wBishops = 0, bBishops = 0;

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = game.board[r][c];
        if (!p) continue;
        const val = PIECE_VALUE[p.type];
        const pstRow = p.color === 'w' ? r : 7 - r;
        const pstVal = PST[p.type][pstRow][c];
        if (p.color === 'w') {
          score += val + pstVal;
          if (p.type === 'b') wBishops++;
        } else {
          score -= val + pstVal;
          if (p.type === 'b') bBishops++;
        }
      }
    }
    if (wBishops >= 2) score += 28;
    if (bBishops >= 2) score -= 28;

    return score;
  }

  function moveOrderScore(m) {
    let s = 0;
    if (m.captured) {
      s += 1000 + PIECE_VALUE[m.captured] - PIECE_VALUE[m.piece] * 0.1;
    }
    if (m.promo) s += 800 + PIECE_VALUE[m.promo];
    if (m.castle) s += 80;
    // Slight bonus for central moves
    if (m.toR >= 2 && m.toR <= 5 && m.toC >= 2 && m.toC <= 5) s += 15;
    return s;
  }

  function quiescence(game, alpha, beta, colorSign, qDepth = 3) {
    const standPat = evaluateBoard(game) * colorSign;
    if (standPat >= beta) return beta;
    if (alpha < standPat) alpha = standPat;
    if (qDepth <= 0) return standPat;

    const moves = game.generateLegalMoves(game.turn)
      .filter(m => m.captured || m.promo)
      .sort((a, b) => moveOrderScore(b) - moveOrderScore(a));

    for (const m of moves) {
      const st = game._applyRaw(m);
      const score = -quiescence(game, -beta, -alpha, -colorSign, qDepth - 1);
      game._undoRaw(st);
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  function negamax(game, depth, alpha, beta, colorSign) {
    const legal = game.generateLegalMoves(game.turn);
    if (legal.length === 0) {
      if (game.inCheck(game.turn)) {
        return -MATE_SCORE - depth; // Mate sooner is better for attacker
      }
      return 0; // Stalemate
    }
    if (game.halfmove >= 100 || game.isInsufficientMaterial()) return 0;
    if (depth === 0) {
      return quiescence(game, alpha, beta, colorSign, 3);
    }

    legal.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
    let best = -Infinity;
    for (const m of legal) {
      const st = game._applyRaw(m);
      const score = -negamax(game, depth - 1, -beta, -alpha, -colorSign);
      game._undoRaw(st);
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    return best;
  }

  function analyzePosition(game, depth = 2) {
    const color = game.turn;
    const colorSign = color === 'w' ? 1 : -1;
    const legal = game.generateLegalMoves(color);
    if (legal.length === 0) return [];

    legal.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
    const results = [];

    for (const m of legal) {
      const st = game._applyRaw(m);
      const score = -negamax(game, depth - 1, -MATE_SCORE - 10, MATE_SCORE + 10, -colorSign);
      game._undoRaw(st);
      results.push({
        move: m,
        uci: rcToSq(m.fromR, m.fromC) + rcToSq(m.toR, m.toC) + (m.promo || ''),
        score // From mover's perspective (cp)
      });
    }
    results.sort((a, b) => b.score - a.score);
    return results;
  }

  function chooseAIMove(game, levelOrRating = 800) {
    // Convert legacy level 1..4 to Elo rating
    const legacyMap = { 1: 400, 2: 800, 3: 1200, 4: 1800 };
    const rating = levelOrRating <= 4
      ? (legacyMap[levelOrRating] || 800)
      : Math.max(100, Math.min(3500, Number(levelOrRating) || 800));

    // Check opening book for rating >= 700
    const histKey = game.history.map(h => h.move.uci).join(' ');
    if (rating >= 700 && OPENING_BOOK[histKey]) {
      const bookMoves = OPENING_BOOK[histKey].moves;
      const legal = game.generateLegalMoves(game.turn);
      const matches = legal.filter(m =>
        bookMoves.includes(rcToSq(m.fromR, m.fromC) + rcToSq(m.toR, m.toC) + (m.promo || ''))
      );
      const bookProb = rating >= 1800 ? 0.92 : (rating >= 1200 ? 0.80 : 0.65);
      if (matches.length > 0 && Math.random() < bookProb) {
        return matches[Math.floor(Math.random() * matches.length)];
      }
    }

    // Search depth scales with rating (kept responsive inside browser)
    const pieceCount = game.board.flat().filter(Boolean).length;
    let depth = 2;
    if (rating >= 2800 && pieceCount <= 14) depth = 4;
    else if (rating >= 1800) depth = 3;
    else if (rating <= 450) depth = 1;

    const scored = analyzePosition(game, depth);
    if (scored.length === 0) return null;

    if (rating <= 300) {
      // Very weak beginner: often plays random/poor moves
      if (Math.random() < 0.55) {
        return scored[Math.floor(Math.random() * scored.length)].move;
      }
      const pool = scored.slice(0, Math.min(10, scored.length));
      return pool[Math.floor(Math.random() * pool.length)].move;
    }
    if (rating <= 600) {
      if (Math.random() < 0.25 && scored.length > 4) {
        return scored[Math.floor(Math.random() * scored.length)].move;
      }
      const pool = scored.slice(0, Math.min(6, scored.length));
      return pool[Math.floor(Math.random() * pool.length)].move;
    }
    if (rating <= 1000) {
      const bestScore = scored[0].score;
      const pool = scored.filter(x => bestScore - x.score <= 150).slice(0, 4);
      const pickPool = pool.length ? pool : scored.slice(0, 2);
      return pickPool[Math.floor(Math.random() * pickPool.length)].move;
    }
    if (rating <= 1450) {
      const bestScore = scored[0].score;
      const pool = scored.filter(x => bestScore - x.score <= 70).slice(0, 3);
      const pickPool = pool.length ? pool : scored.slice(0, 2);
      return pickPool[Math.floor(Math.random() * pickPool.length)].move;
    }
    if (rating <= 2000) {
      const bestScore = scored[0].score;
      const pool = scored.filter(x => bestScore - x.score <= 28).slice(0, 2);
      const pickPool = pool.length ? pool : [scored[0]];
      return pickPool[Math.floor(Math.random() * pickPool.length)].move;
    }
    // 2050 - 3500: strongest move available from local search!
    return scored[0].move;
  }

  function findHangingPiecesAfterMove(gameAfter, movedColor) {
    const enemy = opp(movedColor);
    const hanging = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = gameAfter.board[r][c];
        if (!p || p.color !== movedColor || p.type === 'k' || p.type === 'p') continue;
        const attackers = gameAfter.getAttackers(r, c, enemy);
        if (attackers.length === 0) continue;
        const defenders = gameAfter.getAttackers(r, c, movedColor);
        const minAttVal = Math.min(...attackers.map(a => PIECE_VALUE[a.piece.type]));
        if (defenders.length === 0 || minAttVal < PIECE_VALUE[p.type] - 40) {
          hanging.push({
            r, c, sq: rcToSq(r, c), type: p.type,
            nameAr: PIECE_NAME_AR[p.type],
            val: PIECE_VALUE[p.type],
            undefended: defenders.length === 0
          });
        }
      }
    }
    hanging.sort((a, b) => b.val - a.val);
    return hanging;
  }

  function detectFork(gameAfter, movedMove) {
    if (movedMove.piece === 'k' || movedMove.piece === 'p') return null;
    const enemy = opp(movedMove.color);
    const r = movedMove.toR, c = movedMove.toC;
    const targets = [];

    // Re-use getAttackers trick: check every enemy valuable piece to see if (r,c) attacks it
    for (let tr = 0; tr < 8; tr++) {
      for (let tc = 0; tc < 8; tc++) {
        const p = gameAfter.board[tr][tc];
        if (!p || p.color !== enemy) continue;
        if (p.type === 'p') continue;
        const attackers = gameAfter.getAttackers(tr, tc, movedMove.color);
        if (attackers.some(a => a.r === r && a.c === c)) {
          targets.push({ type: p.type, nameAr: PIECE_NAME_AR[p.type], sq: rcToSq(tr, tc) });
        }
      }
    }
    if (targets.length >= 2) {
      return targets;
    }
    return null;
  }

  function detectTrapMove(gameAfter, playedMove, playedScore) {
    // Only consider positions where the player hasn't blatantly blundered
    if (playedScore < -180 || gameAfter.getStatus().over) return null;
    const oppMoves = gameAfter.generateLegalMoves(gameAfter.turn);
    if (oppMoves.length < 2) return null;

    // Prioritize tempting captures (especially capturing the moved piece = poisoned piece!)
    const captures = oppMoves
      .filter(m => m.captured)
      .sort((a, b) => {
        const aHit = (a.toR === playedMove.toR && a.toC === playedMove.toC) ? 1000 : 0;
        const bHit = (b.toR === playedMove.toR && b.toC === playedMove.toC) ? 1000 : 0;
        return (bHit + (PIECE_VALUE[b.captured] || 0)) - (aHit + (PIECE_VALUE[a.captured] || 0));
      })
      .slice(0, 4);

    if (captures.length === 0) return null;

    // Check if the best response for opponent exists vs. a tempting capture that loses big
    const oppScored = analyzePosition(gameAfter, 1);
    if (oppScored.length < 2) return null;
    const oppBestScore = oppScored[0].score; // from opponent's perspective

    for (const cap of captures) {
      const capEntry = oppScored.find(e => e.uci === cap.uci);
      if (!capEntry) continue;
      // If taking the bait gives opponent a massive drop (losing >= 250cp or mate) compared to their best safe reply
      const trapDrop = oppBestScore - capEntry.score;
      if (trapDrop >= 250 || (capEntry.score <= -MATE_SCORE + 500 && oppBestScore > -MATE_SCORE + 500)) {
        const tmp = gameAfter.clone();
        const tm = tmp.makeMove(cap.fromR, cap.fromC, cap.toR, cap.toC, cap.promo || 'q');
        return {
          trapSan: tm ? tm.san : cap.uci,
          trapUci: cap.uci,
          isBaitPiece: cap.toR === playedMove.toR && cap.toC === playedMove.toC,
          swingCp: Math.min(9900, trapDrop)
        };
      }
    }
    return null;
  }

  function classifyMove(gameBefore, playedMove, gameAfter, prevHistoryKey) {
    const color = playedMove.color;
    const analysisDepth = 2;
    const scored = analyzePosition(gameBefore, analysisDepth);

    const bestEntry = scored[0];
    const secondEntry = scored[1];
    const playedUci = playedMove.uci;
    let playedEntry = scored.find(x => x.uci === playedUci);

    if (!playedEntry) {
      // Fallback: evaluate directly
      const colorSign = gameAfter.turn === 'w' ? 1 : -1;
      const sc = -negamax(gameAfter, 1, -MATE_SCORE - 10, MATE_SCORE + 10, colorSign);
      playedEntry = { move: playedMove, uci: playedUci, score: sc };
    }

    const bestScore = bestEntry ? bestEntry.score : playedEntry.score;
    const playedScore = playedEntry.score;
    const cpLoss = Math.max(0, bestScore - playedScore);

    // Format SAN for best move
    let bestSan = '';
    if (bestEntry) {
      const tmp = gameBefore.clone();
      const bm = tmp.makeMove(bestEntry.move.fromR, bestEntry.move.fromC, bestEntry.move.toR, bestEntry.move.toC, bestEntry.move.promo || 'q');
      bestSan = bm ? bm.san : bestEntry.uci;
    }

    // Check opening book
    const bookEntry = OPENING_BOOK[prevHistoryKey];
    const isBook = !!(bookEntry && bookEntry.moves.includes(playedUci));

    // Check if player sacrificed material (quiet sacrifice OR sacrificing a higher-value piece on a lesser target like Bxh7+, Qxf7+, Rxf6+)
    const hangingAfter = findHangingPiecesAfterMove(gameAfter, color);
    const movedPieceHanging = hangingAfter.find(h => h.r === playedMove.toR && h.c === playedMove.toC);
    const capturedVal = playedMove.captured ? (PIECE_VALUE[playedMove.captured] || 0) : 0;
    const isSacrifice = !!(movedPieceHanging && movedPieceHanging.val >= 300 && movedPieceHanging.val > capturedVal);

    // Check if this move sets a tricky trap (poisoned piece / tempting capture loses big!)
    const trapInfo = (!playedMove.isCheckmate && cpLoss <= 160 && playedScore >= -180)
      ? detectTrapMove(gameAfter, playedMove, playedScore)
      : null;

    // Classify!
    let clsKey = 'good';
    if (playedMove.isCheckmate) {
      clsKey = 'best';
    } else if (isBook && cpLoss <= 55) {
      clsKey = 'book';
    } else if (isSacrifice && cpLoss <= 35 && playedScore >= 120) {
      clsKey = 'brilliant';
    } else if (trapInfo && cpLoss <= 160 && (trapInfo.isBaitPiece || trapInfo.swingCp >= 300)) {
      clsKey = 'tricky';
    } else if (
      cpLoss <= 15 &&
      secondEntry &&
      (bestScore - secondEntry.score) >= 160 &&
      playedScore >= -40
    ) {
      clsKey = 'great';
    } else if (bestEntry && bestEntry.uci === playedUci) {
      clsKey = 'best';
    } else if (cpLoss <= 14) {
      clsKey = 'best';
    } else if (cpLoss <= 38) {
      clsKey = 'excellent';
    } else if (cpLoss <= 85) {
      clsKey = 'good';
    } else if (cpLoss <= 160) {
      clsKey = 'inaccuracy';
    } else if (
      cpLoss >= 200 &&
      !movedPieceHanging &&
      (bestScore >= 240 || (bestEntry && bestEntry.move.captured && PIECE_VALUE[bestEntry.move.captured] >= 300)) &&
      playedScore >= -120
    ) {
      // Chess.com-style MISS: you missed a winning tactic / free piece, without hanging your own piece into a losing position
      clsKey = 'miss';
    } else if (cpLoss <= 350) {
      clsKey = 'mistake';
    } else {
      clsKey = 'blunder';
    }

    // Override to blunder if player allowed forced mate in 1
    if (playedScore <= -MATE_SCORE + 50 && bestScore > -MATE_SCORE + 50) {
      clsKey = 'blunder';
    }
    // Override to blunder ONLY if player actually left their own Queen/Rook hanging to lose major material
    if (clsKey === 'mistake' && movedPieceHanging && movedPieceHanging.val >= 500 && cpLoss >= 260) {
      clsKey = 'blunder';
    }

    const cls = CLASSES[clsKey];
    const evalAfterWhite = (color === 'w' ? playedScore : -playedScore);
    const evalBeforeWhite = (color === 'w' ? bestScore : -bestScore);

    // Build clear Arabic explanation!
    const reasons = [];
    const pName = PIECE_NAME_AR[playedMove.piece];

    if (playedMove.isCheckmate) {
      reasons.push(`كش مات! 🏆 أنهيت المباراة بنقلة قاضية بالـ${pName} إلى المربع ${playedMove.to}.`);
    } else if (clsKey === 'brilliant') {
      const forkTargets = detectFork(gameAfter, playedMove);
      const advantage = (playedScore / 100).toFixed(1);
      const whyParts = [`لأنك ضحّيت بالـ${pName} في المربع ${playedMove.to}`];
      if (playedMove.isCheck) whyParts.push('مع كش ملك يجبر الخصم على رد محدد');
      if (forkTargets) whyParts.push(`وصنعت شوكة مزدوجة على ${forkTargets.map(t => t.nameAr).join(' و')}`);
      if (playedScore >= MATE_SCORE - 200) whyParts.push('مما يقود إلى كش مات إجباري!');
      else whyParts.push(`ورغم ترك القطعة عرضة للأكل، التقييم يبقى لصالحك (+${advantage} بيدق تقريباً) بسبب التهديد التكتيكي القوي!`);
      reasons.push(`!! نقلة بريلينت — ليه هي عبقرية؟ ${whyParts.join('، ')}.`);
    } else if (clsKey === 'great') {
      reasons.push(`نقلة رائعة! هذه كانت تقريباً النقلة الوحيدة القوية في الموقف وتمنحك أفضلية كبيرة أو تنقذك من خطر حقيقي.`);
    } else if (clsKey === 'book') {
      reasons.push(`نقلة افتتاحية نظرية صحيحة ضمن «${bookEntry.name}». أنت تلعب حسب قواعد الافتتاح السليمة!`);
    } else if (clsKey === 'tricky') {
      const baitMsg = trapInfo.isBaitPiece ? `بتُرك الـ${pName} كطُعم مسموم` : 'بنقلة مخادعة';
      const swingStr = trapInfo.swingCp >= 5000 ? 'كش مات / خسارة فادحة' : `خسارة حوالي ${(trapInfo.swingCp / 100).toFixed(1)} بيدق`;
      reasons.push(`🪤 نقلة فخ / مخادعة! نصبت فخاً ذكياً ${baitMsg} — لو الخصم طمع ولعب ${trapInfo.trapSan} هيقع في الفخ (${swingStr})!`);
    } else if (clsKey === 'miss') {
      if (bestEntry && bestEntry.move.captured) {
        reasons.push(`✕ ميس (فرصة ضائعة): فوّت أكل ${PIECE_NAME_AR[bestEntry.move.captured]} بالنقلة ${bestSan}! موقفك لم ينهار لكنك ضيّعت مكسباً واضحاً.`);
      } else {
        reasons.push(`✕ ميس (فرصة ضائعة): كان عندك نقلة قاضية هي ${bestSan} تمنحك أفضلية كبيرة، لكنك ضيّعت الفرصة.`);
      }
    } else if (clsKey === 'blunder') {
      if (playedScore <= -MATE_SCORE + 50) {
        reasons.push(`⚠️ هذه النقلة سمحت للخصم بتنفيذ كش مات! قبل أي نقلة تأكد دائماً إن ملكك مش مكشوف لتهديد مباشر.`);
      } else if (movedPieceHanging) {
        reasons.push(`❌ تركت ${movedPieceHanging.nameAr} في المربع ${movedPieceHanging.sq} ${movedPieceHanging.undefended ? 'بدون أي حماية' : 'مهاجَماً بقطعة أقل قيمة'}، فيقدر الخصم ياكله مجاناً!`);
      } else if (hangingAfter.length > 0) {
        const h = hangingAfter[0];
        reasons.push(`❌ بعد هذه النقلة أصبح ${h.nameAr} في المربع ${h.sq} ${h.undefended ? 'مكشوفاً بدون حماية' : 'في خطر السقوط'}!`);
      } else if (bestEntry && bestEntry.move.captured) {
        const capName = PIECE_NAME_AR[bestEntry.move.captured];
        reasons.push(`❌ فوّت فرصة كبيرة: كان بإمكانك أكل ${capName} الخصم بالنقلة ${bestSan}!`);
      } else {
        reasons.push(`❌ هذه النقلة خسّرتك تقييماً كبيراً (حوالي ${(cpLoss / 100).toFixed(1)} بيدق). النقلة الأفضل كانت ${bestSan}.`);
      }
    } else if (clsKey === 'mistake') {
      if (hangingAfter.length > 0) {
        const h = hangingAfter[0];
        reasons.push(`انتبه: ${h.nameAr} في المربع ${h.sq} أصبح معرضاً للخطر بعد نقلتك.`);
      } else if (bestEntry && bestEntry.move.captured) {
        reasons.push(`فوّت أكل ${PIECE_NAME_AR[bestEntry.move.captured]} بالنقلة ${bestSan} مما أعطى الخصم فرصة للتعافي.`);
      } else {
        reasons.push(`نقلة أضعفت موقفك بحوالي ${(cpLoss / 100).toFixed(1)} بيدق. جرّب ${bestSan} لأنها أنشط وأكثر أماناً.`);
      }
    } else if (clsKey === 'inaccuracy') {
      reasons.push(`نقلة مقبولة لكنها غير دقيقة (خسرت نحو ${(cpLoss / 100).toFixed(1)} بيدق). كان هناك خيار أقوى هو ${bestSan}.`);
    } else {
      // Positive contextual comments
      if (playedMove.castle) {
        reasons.push(`تبييت ممتاز! أمّنت ملكك وأدخلت القلعة إلى اللعب.`);
      } else if (playedMove.promo) {
        reasons.push(`ترقية رائعة إلى ${PIECE_NAME_AR[playedMove.promo]}! زدت قوتك الهجومية بشكل حاسم.`);
      } else {
        const forkTargets = detectFork(gameAfter, playedMove);
        if (forkTargets) {
          reasons.push(`تكتيك شوكة ممتاز! ${pName} يهاجم الآن ${forkTargets.map(t => t.nameAr).join(' و')} في نفس الوقت!`);
        } else if (playedMove.captured && PIECE_VALUE[playedMove.captured] >= PIECE_VALUE[playedMove.piece]) {
          reasons.push(`أكل موفق للـ${PIECE_NAME_AR[playedMove.captured]}! كسبت مادة وحسّنت وضعك.`);
        } else if (playedMove.isCheck) {
          reasons.push(`كش ملك! ضغطت على ملك الخصم وأجبرته على الرد.`);
        } else if (gameBefore.fullmove <= 8 && (playedMove.piece === 'n' || playedMove.piece === 'b')) {
          reasons.push(`تطوير جيد! إخراج الـ${pName} مبكراً يساعدك في السيطرة على وسط الرقعة.`);
        } else if (gameBefore.fullmove <= 4 && playedMove.piece === 'p' && (playedMove.to === 'e4' || playedMove.to === 'd4' || playedMove.to === 'e5' || playedMove.to === 'd5')) {
          reasons.push(`سيطرة ممتازة على وسط الرقعة ببيدق مركزي.`);
        } else if (clsKey === 'best') {
          reasons.push(`ممتاز! اخترت أقوى نقلة في الموقف حسب تقييم المحرك.`);
        } else {
          reasons.push(`نقلة سليمة تحافظ على تماسك موقفك.`);
        }
      }
    }

    // Small coaching reminder if king is exposed early
    if (clsKey === 'blunder' || clsKey === 'mistake') {
      reasons.push('💡 قاعدة ذهبية: قبل ما تحرك، اسأل نفسك 3 أسئلة: هل الخصم عامل كش؟ هل في قطعة ليّا غير محمية؟ وهل الخصم تارك قطعة مجانية؟');
    }

    return {
      cls,
      cpLoss,
      evalBeforeWhite,
      evalAfterWhite,
      bestMove: bestEntry ? bestEntry.move : null,
      bestSan,
      isBook,
      trapInfo,
      explanationAr: reasons.join(' ')
    };
  }

  function accuracyFromCpLoss(cpLoss) {
    // Smooth Chess.com-like accuracy curve per move
    if (cpLoss <= 5) return 100;
    const acc = 103.1668 * Math.exp(-0.004354 * cpLoss) - 3.1669;
    return Math.max(0, Math.min(100, acc));
  }

  // Coach Personalities (with distinct Arabic + English commentary style + TTS voice profile)
  const COACHES = {
    levy: {
      id: 'levy',
      name: 'Coach Levy',
      icon: '🔥',
      rate: 1.12,
      pitch: 1.03,
      defaultLang: 'en',
      intro: 'أهلاً بيك في الحلبة! جاهز نشوف تضحيات عبقرية ولا بلندرات تاريخية النهاردة؟',
      introEn: "Alright, let's go! Put your pieces in the center, protect your king, and PLEASE don't hang your queen today!",
      reactions: {
        brilliant: ['ياااا نهار أبيض! تضحية أسطورية يا بطل!', 'أوووه ماي جاد! انت بتلعب زي الأبطال!', 'ده شغل ماسترز! بريلينت من العيار الثقيل!'],
        great: ['يا سلام عليك! نقلة حاسمة في وقتها!', 'هو ده الكلام! لقيت النقلة الوحيدة اللي تقلب الدنيا!'],
        best: ['مظبوط يا نجم! نفس نقلة الكمبيوتر بالمللي!', 'نظرة ثاقبة! أفضل نقلة في الموقف!'],
        excellent: ['شغل نظيف أوي! نقلة ممتازة ومكملة ضغطك!'],
        good: ['تمام، نقلة كويسة ومش وحشة، كمّل!'],
        book: ['آها! شغل نظري ومحفوظ، برافو عليك!'],
        tricky: ['يا عيني على المكر! ده فخ محترم، لو أكل هيقع!', 'أوووه! نقلة مخادعة جداً! يا ترى هيبلع الطُعم؟'],
        inaccuracy: ['ممم... مش أسوأ حاجة، بس كان في أقوى من كده!', 'استنى شوية، فوتّ فرصة أحسن هنا!'],
        mistake: ['آخ! غلطة واضحة شوية، خلي بالك من الموقف!', 'أوه لا! دي سابت للخصم نفس يتنفس فيه!'],
        miss: ['أوووه! ضيّعت فرصة ذهبية يا كابتن (ميس)!', 'آه دي كانت هتكسبك الجيم! فوّت ضربة واضحة!'],
        blunder: ['يا نهار أبيض! إيه البلندر التاريخي ده؟!', 'لا لا لا! وقفت قلب الكمبيوتر من الصدمة!', 'إيه ده يا كابتن؟ سيبتله القطعة هدية على طبق من ذهب!']
      },
      reactionsEn: {
        brilliant: [
          'WAIT A SECOND! Did you just play a BRILLIANT move?! What a sacrifice!',
          'OH MY GOODNESS! You are playing like a grandmaster right now!',
          'THAT IS PURE GENIUS! Absolute cinema on the chessboard!'
        ],
        great: [
          'BOOM! Great move! You found the only winning idea in the position!',
          'YES! That is clutch! Huge pressure on the board!'
        ],
        best: [
          'Best move! Top engine choice. Clean, sharp, love to see it!',
          'Spot on! That is literally the number one move!'
        ],
        excellent: [
          'Very nice! Excellent move, keep the momentum going!',
          'Super solid! Almost as good as the top engine move.'
        ],
        good: [
          'Good move, keeping things solid. Let us see what happens next!',
          'Totally fine, playable move. Stay focused!'
        ],
        book: [
          'Book move! Classical opening theory, nice and easy!',
          'Straight out of the opening book. Love the discipline!'
        ],
        tricky: [
          'Ooh, sneaky trap! Let us see if they take the bait!',
          'What a tricky move! Pure poison on the board!'
        ],
        inaccuracy: [
          'Ehhh, slight inaccuracy. Not the end of the world, but there was a stronger move.',
          'Hold on, that was a little inaccurate. Look a bit closer next time!'
        ],
        mistake: [
          'Ouch! That is a mistake. You just gave your opponent real counterplay!',
          'Careful! That hurts your position. Always check threats first!'
        ],
        miss: [
          'That was a MISS! You had a huge tactical shot right there!',
          'Oh no, you missed the winning move! Look at the green arrow!'
        ],
        blunder: [
          'OH NO! That is a MASSIVE blunder! You just gave away material for free!',
          'STOP EVERYTHING! What was that?! Check your hanging pieces!',
          'NOOOO! That blunder hurts my soul! Hit undo and look at the green arrow!'
        ]
      }
    },
    hakim: {
      id: 'hakim',
      name: 'أ. حكيم',
      icon: '🧘',
      rate: 0.92,
      pitch: 0.94,
      defaultLang: 'ar',
      intro: 'أهلاً بك يا بني. خذ وقتك في التفكير، فالشطرنج لعبة الهدوء والتحقق قبل كل نقلة.',
      introEn: 'Welcome. Take your time and think calmly before every single move.',
      reactions: {
        brilliant: ['ما شاء الله! تضحية محسوبة بدقة وبراعة.'],
        great: ['أحسنت التفكير، هذه نقلة قوية جداً وحاسمة.'],
        best: ['ممتاز، اخترت النقلة الأدق في هذا الموقف.'],
        excellent: ['عمل طيب جداً، نقلة قريبة من المثالية.'],
        good: ['نقلة سليمة ومتزنة، واصل على هذا النهج.'],
        book: ['بداية صحيحة وفق قواعد الافتتاح المعتمدة.'],
        tricky: ['نقلة مخادعة ذكية! انتظر لنرى إن كان الخصم سينتبه للفخ.'],
        inaccuracy: ['لا بأس، لكن حاول البحث عن مربع أنشط لقطعك.'],
        mistake: ['تمهّل قليلاً، هذه النقلة منحت الخصم أفضلية.'],
        blunder: ['انتبه يا بني، هذه غلطة كبيرة. راجع القطع غير المحمية قبل أن تنقل.']
      },
      reactionsEn: {
        brilliant: ['Wonderful! A deeply calculated and brilliant sacrifice.'],
        great: ['Very well spotted. That is a decisive move.'],
        best: ['Excellent. You found the most precise move.'],
        excellent: ['Very solid play. Keep it steady.'],
        good: ['A sensible and balanced move.'],
        book: ['Correct opening theory. Well done.'],
        tricky: ['A clever trap! Let us see if your opponent spots the danger.'],
        inaccuracy: ['Acceptable, though there was a slightly stronger square.'],
        mistake: ['Slow down. That gave your opponent an advantage.'],
        blunder: ['Be careful. That is a major mistake. Always verify undefended pieces first.']
      }
    },
    tactic: {
      id: 'tactic',
      name: 'كابتن تكتيك',
      icon: '⚔️',
      rate: 1.06,
      pitch: 0.92,
      defaultLang: 'ar',
      intro: 'تركيز عالي! ابحث عن الكش، الأكل، والتهديدات المباشرة قبل أي نقلة.',
      introEn: 'Stay sharp! Scan for checks, captures, and threats on every turn!',
      reactions: {
        brilliant: ['ضربة قاضية! تكتيك عالي المستوى!'],
        great: ['ممتاز! اقتنصت اللحظة الحاسمة بدقة!'],
        best: ['دقة عسكرية! أفضل نقلة هجومية ودفاعية!'],
        excellent: ['ضغط ممتاز، واصل الهجوم!'],
        good: ['موقفك متماسك، جهّز للهجمة القادمة.'],
        book: ['تموضع افتتاحي سليم، استعد للوسط.'],
        tricky: ['كمين تكتيكي! إذا طمع الخصم فسيسقط في الفخ!'],
        inaccuracy: ['أضعفت إيقاع الهجوم قليلاً، ركّز أكثر.'],
        mistake: ['ثغرة في الدفاع! الخصم قد يستغلها فوراً.'],
        blunder: ['خطر فادح! كشفت جبهتك وتركت هدفاً مجانياً للخصم!']
      },
      reactionsEn: {
        brilliant: ['Knockout blow! High level tactics!'],
        great: ['Sharp! You seized the critical moment!'],
        best: ['Tactical precision! Best move on the board!'],
        excellent: ['Strong pressure! Keep attacking!'],
        good: ['Solid setup. Prepare the next strike.'],
        book: ['Good opening formation. Control the center.'],
        tricky: ['Tactical ambush! If they get greedy, they fall right in!'],
        inaccuracy: ['You lost a bit of initiative. Stay sharp.'],
        mistake: ['Defensive gap! Your opponent can strike now.'],
        blunder: ['Critical danger! You left a free target on the board!']
      }
    },
    nada: {
      id: 'nada',
      name: 'كوتش ندى',
      icon: '✨',
      rate: 0.98,
      pitch: 1.15,
      defaultLang: 'ar',
      intro: 'أهلاً بيك! مبسوطة إنك بتتعلم الشطرنج — كل غلطة هنا بتعلمنا حاجة جديدة وممتعة!',
      introEn: 'Welcome! Every single move helps you learn and improve!',
      reactions: {
        brilliant: ['برافو عليك! دي نقلة عبقرية بجد، فخورة بيك!'],
        great: ['رائع جداً! لقطت نقلة ذكية أوي!'],
        best: ['شاطر جداً! دي فعلاً أحسن نقلة ممكنة!'],
        excellent: ['ممتاز! ماشي بخطوات ثابتة وحلوة!'],
        good: ['جميل جداً، نقلة لطيفة ومرتبة!'],
        book: ['بداية شيك أوي على أصول اللعبة!'],
        tricky: ['يا سلام على الذكاء! نصبت فخ لطيف أوي، هنشوف هيقع فيه ولا لأ!'],
        inaccuracy: ['قريبة جداً! بس في نقلة ألطف وأقوى شوية.'],
        mistake: ['ولا يهمك، غلطة بسيطة ونتعلم منها سوا!'],
        blunder: ['آه خد بالك بس المرة دي! مفيش مشكلة، اضغط تراجع وجرّب النقلة الأفضل.']
      },
      reactionsEn: {
        brilliant: ['Bravo! That was truly brilliant, so proud of you!'],
        great: ['Awesome job! What a smart move!'],
        best: ['Nice work! That is the best move!'],
        excellent: ['Great progress! Very nice move!'],
        good: ['Nice and clean! Keep going!'],
        book: ['Classic opening move, well done!'],
        tricky: ['Ooh, clever little trap! Let us see if they take it!'],
        inaccuracy: ['So close! There is an even stronger option.'],
        mistake: ['No worries at all! Every mistake helps us learn.'],
        blunder: ['Oops, watch out there! Hit undo and try the green arrow move.']
      }
    }
  };

  const _lastPicked = {};
  function pickNoRepeat(key, list) {
    if (!list || !list.length) return '';
    if (list.length === 1) return list[0];
    const lastIdx = _lastPicked[key];
    let idx = Math.floor(Math.random() * list.length);
    if (idx === lastIdx) idx = (idx + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
    _lastPicked[key] = idx;
    return list[idx];
  }

  function getCoachCommentary(coachId, clsKey, baseExplanationAr) {
    const coach = COACHES[coachId] || COACHES.levy;
    const list = coach.reactions[clsKey] || [];
    const prefix = pickNoRepeat(`ar_${coachId}_${clsKey}`, list);
    return prefix ? `${prefix} ${baseExplanationAr}` : baseExplanationAr;
  }

  function getCoachSpeechEn(coachId, clsKey, bestSan, playedMove) {
    const coach = COACHES[coachId] || COACHES.levy;
    const list = (coach.reactionsEn && coach.reactionsEn[clsKey]) || [];
    let line = pickNoRepeat(`en_${coachId}_${clsKey}`, list) || 'Good move.';
    if ((clsKey === 'blunder' || clsKey === 'mistake' || clsKey === 'miss' || clsKey === 'inaccuracy') && bestSan && bestSan !== (playedMove && playedMove.san)) {
      line += ` The better move was ${bestSan}.`;
    } else if (playedMove && playedMove.isCheckmate) {
      line = 'CHECKMATE! Game over! What a finish!';
    }
    return line;
  }

  global.ChessCoach = {
    CLASSES,
    COACHES,
    OPENING_BOOK,
    evaluateBoard,
    analyzePosition,
    chooseAIMove,
    classifyMove,
    accuracyFromCpLoss,
    getCoachCommentary,
    getCoachSpeechEn,
    MATE_SCORE
  };
})(window);
