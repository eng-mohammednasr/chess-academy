/*
 * Stockfish 10 UCI Bridge (100% Offline local Web Worker)
 * Safely falls back to the built-in JS engine if Web Workers are blocked.
 */
(function (global) {
  'use strict';

  let worker = null;
  let ready = false;
  let failed = false;
  let mode = 'idle'; // idle | bestmove | multipv
  let currentCallback = null;
  let pvMap = {};
  let activeTurn = 'w';

  function init() {
    if (worker || failed) return;
    try {
      worker = new Worker('vendor/stockfish.js');
      worker.onmessage = (e) => handleMessage(String(e.data || ''));
      worker.onerror = () => {
        failed = true;
        ready = false;
        if (currentCallback) {
          const cb = currentCallback;
          currentCallback = null;
          cb(null);
        }
      };
      send('uci');
      send('isready');
    } catch (_) {
      failed = true;
      ready = false;
    }
  }

  function send(cmd) {
    if (worker && !failed) {
      try { worker.postMessage(cmd); } catch (_) { failed = true; }
    }
  }

  function handleMessage(line) {
    if (line === 'readyok') {
      ready = true;
      return;
    }
    if (mode === 'multipv' && line.startsWith('info ') && line.includes(' pv ')) {
      const mpvMatch = line.match(/multipv (\d+)/);
      const pvIdx = mpvMatch ? parseInt(mpvMatch[1], 10) : 1;
      const pvMatch = line.match(/ pv ([a-h1-8qrbn ]+)/);
      if (!pvMatch) return;
      const uci = pvMatch[1].trim().split(/\s+/)[0];
      let cp = 0;
      const mateMatch = line.match(/score mate (-?\d+)/);
      const cpMatch = line.match(/score cp (-?\d+)/);
      if (mateMatch) {
        const m = parseInt(mateMatch[1], 10);
        cp = (m >= 0 ? 1 : -1) * (30000 - Math.abs(m) * 10);
      } else if (cpMatch) {
        cp = parseInt(cpMatch[1], 10);
      }
      // Stockfish reports score from side-to-move's perspective -> convert to White's
      const whiteCp = activeTurn === 'w' ? cp : -cp;
      pvMap[pvIdx] = { uci, scoreFromMover: cp, scoreWhite: whiteCp };
      return;
    }
    if (line.startsWith('bestmove ')) {
      const parts = line.split(/\s+/);
      const bestUci = parts[1] && parts[1] !== '(none)' ? parts[1] : null;
      const cb = currentCallback;
      const prevMode = mode;
      currentCallback = null;
      mode = 'idle';
      if (cb) {
        if (prevMode === 'multipv') {
          const list = Object.keys(pvMap)
            .sort((a, b) => Number(a) - Number(b))
            .map(k => pvMap[k]);
          cb(list);
        } else {
          cb(bestUci);
        }
      }
    }
  }

  function eloToSkillAndTime(rating) {
    const r = Math.max(100, Math.min(3500, Number(rating) || 800));
    if (r <= 400)  return { skill: 0,  depth: 1, movetime: 0,   multiPv: 5, blunderChance: 0.48 };
    if (r <= 700)  return { skill: 1,  depth: 2, movetime: 0,   multiPv: 4, blunderChance: 0.25 };
    if (r <= 1000) return { skill: 3,  depth: 3, movetime: 0,   multiPv: 3, blunderChance: 0.12 };
    if (r <= 1400) return { skill: 6,  depth: 5, movetime: 140, multiPv: 2, blunderChance: 0.04 };
    if (r <= 1800) return { skill: 10, depth: 7, movetime: 220, multiPv: 1, blunderChance: 0 };
    if (r <= 2200) return { skill: 14, depth: 9, movetime: 360, multiPv: 1, blunderChance: 0 };
    if (r <= 2800) return { skill: 18, depth: 12, movetime: 550, multiPv: 1, blunderChance: 0 };
    return { skill: 20, depth: 14, movetime: 850, multiPv: 1, blunderChance: 0 };
  }

  let pendingDifficultyCfg = null;

  function getBestMove(fen, rating, cb) {
    init();
    if (failed || !worker) { cb(null); return; }
    if (mode !== 'idle') send('stop');
    const cfg = eloToSkillAndTime(rating);
    pendingDifficultyCfg = cfg;
    activeTurn = fen.split(' ')[1] === 'b' ? 'b' : 'w';

    if (cfg.multiPv > 1) {
      // For lower Elo ratings, query multiple candidate lines and intentionally mix in weaker moves!
      mode = 'multipv';
      pvMap = {};
      currentCallback = (pvList) => {
        if (!pvList || !pvList.length) { cb(null); return; }
        if (Math.random() < cfg.blunderChance && pvList.length >= 2) {
          const pickIdx = Math.min(pvList.length - 1, 1 + Math.floor(Math.random() * (pvList.length - 1)));
          cb(pvList[pickIdx].uci);
        } else {
          cb(pvList[0].uci);
        }
      };
      send(`setoption name MultiPV value ${cfg.multiPv}`);
      send(`setoption name Skill Level value ${cfg.skill}`);
      send(`position fen ${fen}`);
      send(cfg.movetime > 0 ? `go movetime ${cfg.movetime}` : `go depth ${cfg.depth}`);
    } else {
      mode = 'bestmove';
      currentCallback = cb;
      send(`setoption name MultiPV value 1`);
      send(`setoption name Skill Level value ${cfg.skill}`);
      send(`position fen ${fen}`);
      send(`go movetime ${cfg.movetime}`);
    }
  }

  function analyzeTopLines(fen, depth, multiPv, cb) {
    init();
    if (failed || !worker) { cb(null); return; }
    if (mode !== 'idle') send('stop');
    mode = 'multipv';
    pvMap = {};
    activeTurn = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    currentCallback = cb;
    const d = Math.max(6, Math.min(16, Number(depth) || 10));
    send(`setoption name MultiPV value ${Math.max(1, Math.min(3, multiPv || 3))}`);
    send(`setoption name Skill Level value 20`);
    send(`position fen ${fen}`);
    send(`go depth ${d}`);
  }

  function isAvailable() {
    init();
    return !failed && !!worker;
  }

  global.StockfishBridge = {
    init,
    isReady: () => ready,
    isAvailable,
    getBestMove,
    analyzeTopLines
  };
})(window);
