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
    const r = Math.max(100, Math.min(3500, Number(rating) || 1200));
    // Map 100..3500 -> Skill Level 0..20
    const skill = Math.round(((r - 100) / 3400) * 20);
    let movetime = 120;
    if (r >= 2600) movetime = 700;
    else if (r >= 2000) movetime = 420;
    else if (r >= 1500) movetime = 260;
    else if (r >= 1000) movetime = 180;
    else movetime = 90;
    return { skill, movetime };
  }

  function getBestMove(fen, rating, cb) {
    init();
    if (failed || !worker) { cb(null); return; }
    if (mode !== 'idle') send('stop');
    mode = 'bestmove';
    currentCallback = cb;
    const { skill, movetime } = eloToSkillAndTime(rating);
    send(`setoption name MultiPV value 1`);
    send(`setoption name Skill Level value ${skill}`);
    send(`position fen ${fen}`);
    send(`go movetime ${movetime}`);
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
