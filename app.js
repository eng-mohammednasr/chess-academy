/*
 * Chess Academy UI Controller
 * Wires ChessLib + ChessCoach + ChessContent to the interactive RTL interface.
 */
(function () {
  'use strict';

  const { ChessGame, START_FEN, FILES, rcToSq, sqToRc, PIECE_NAME_AR, PIECE_VALUE, opp } = window.ChessLib;
  const { CLASSES, COACHES, OPENING_BOOK, evaluateBoard, analyzePosition, chooseAIMove, classifyMove, accuracyFromCpLoss, getCoachCommentary, getCoachSpeechEn, MATE_SCORE } = window.ChessCoach;
  const { LESSONS, PUZZLES, PLACEMENT } = window.ChessContent;

  const STORAGE_KEY = 'chess_academy_ar_v1';
  const MODS_KEY = 'chess_academy_mods_v1';
  const ARCHIVE_KEY = 'chess_academy_games_v1';

  function loadArchive() {
    try {
      const raw = localStorage.getItem(ARCHIVE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr;
      }
    } catch (_) {}
    return [];
  }

  function saveArchive(arr) {
    try { localStorage.setItem(ARCHIVE_KEY, JSON.stringify(arr.slice(0, 30))); } catch (_) {}
  }

  function getTodayKey() {
    return new Date().toISOString().slice(0, 10);
  }

  function loadMods() {
    try {
      const raw = localStorage.getItem(MODS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (_) {}
    return [];
  }

  function saveMods(list) {
    try { localStorage.setItem(MODS_KEY, JSON.stringify(list)); } catch (_) {}
  }

  let userMods = loadMods();
  const BASE_PUZZLES_LEN = PUZZLES.length;
  const BASE_COACH_IDS = Object.keys(COACHES);

  function applyAllMods() {
    // 1) Puzzles: keep base puzzles, then append enabled puzzle mods
    PUZZLES.length = BASE_PUZZLES_LEN;
    userMods.filter(m => m.type === 'puzzle' && m.enabled !== false).forEach(m => {
      PUZZLES.push({
        id: m.id,
        title: `🧩 ${m.title}`,
        diff: m.diff || 2,
        diffLabel: 'مود مخصص',
        fen: m.fen,
        prompt: m.prompt || 'جد أفضل نقلة في هذا الموقف!',
        hint: m.hint || `انظر إلى النقلة ${m.expected?.[0] || ''}`,
        expected: m.expected || [],
        explain: m.explain || 'رائع! حللت اللغز المخصص بنجاح.'
      });
    });

    // 2) Coaches: remove previously injected custom coaches, then add enabled ones
    Object.keys(COACHES).forEach(k => {
      if (!BASE_COACH_IDS.includes(k)) delete COACHES[k];
    });
    const picker = $('coachPicker');
    if (picker) {
      picker.querySelectorAll('.coach-chip.custom-coach').forEach(el => el.remove());
    }
    userMods.filter(m => m.type === 'coach' && m.enabled !== false).forEach(m => {
      COACHES[m.id] = {
        id: m.id,
        name: m.name,
        icon: m.icon || '😎',
        rate: m.rate || 1.05,
        pitch: m.pitch || 1.0,
        defaultLang: 'en',
        intro: m.introAr || `أهلاً بيك مع ${m.name}!`,
        introEn: m.introEn || `Hey! ${m.name} is ready to coach you!`,
        reactions: {
          brilliant: [m.brilliantAr || 'نقلة عبقرية!'],
          great: ['نقلة رائعة!'],
          best: ['أفضل نقلة!'],
          excellent: ['ممتازة!'],
          good: ['جيدة!'],
          book: ['نظرية افتتاحية!'],
          tricky: ['نقلة فخ ذكية! هل سيقع الخصم؟'],
          inaccuracy: ['غير دقيقة قليلاً.'],
          mistake: ['خطأ، انتبه.'],
          miss: ['فرصة ضائعة (ميس)! كانت هناك نقلة أقوى.'],
          blunder: [m.blunderAr || 'بلندر! خلي بالك من قطعك.']
        },
        reactionsEn: {
          brilliant: [m.brilliantEn || 'WHAT A BRILLIANT MOVE!'],
          great: ['Great move!'],
          best: ['Best move!'],
          excellent: ['Excellent!'],
          good: ['Good move!'],
          book: ['Book move!'],
          tricky: ['Sneaky trap! Will they fall for it?'],
          inaccuracy: ['Slight inaccuracy.'],
          mistake: ['That is a mistake.'],
          miss: ['That was a miss!'],
          blunder: [m.blunderEn || 'OH NO! Huge blunder!']
        }
      };
      if (picker) {
        const btn = document.createElement('button');
        btn.className = 'coach-chip custom-coach';
        btn.dataset.coach = m.id;
        btn.textContent = `${m.icon || '😎'} ${m.name}`;
        btn.addEventListener('click', () => {
          state.coachId = m.id;
          state.voiceLang = 'en';
          saveProgress();
          updateCoachHeaderUI();
          $('coachExplanation').textContent = COACHES[m.id].intro;
          speakCoach(COACHES[m.id].introEn, state.voiceOn, 'en');
        });
        picker.appendChild(btn);
      }
    });

    // 3) Board Themes: refresh custom options in theme selector
    const themeSel = $('boardThemeSelect');
    if (themeSel) {
      themeSel.querySelectorAll('option.custom-theme-opt').forEach(o => o.remove());
      userMods.filter(m => m.type === 'theme' && m.enabled !== false).forEach(m => {
        const opt = document.createElement('option');
        opt.className = 'custom-theme-opt';
        opt.value = m.id;
        opt.textContent = `🎨 ${m.name}`;
        themeSel.appendChild(opt);
      });
    }

    renderModsList();
    renderPuzzlesList();
  }

  function renderModsList() {
    const box = $('modsList');
    const tag = $('modsCountTag');
    if (tag) tag.textContent = `${userMods.length} مود`;
    if (!box) return;
    if (userMods.length === 0) {
      box.innerHTML = '<div class="empty-hint">لا توجد مودات مضافة بعد. أنشئ أول مود بالأعلى!</div>';
      return;
    }
    const typeLabels = { puzzle: '🧩 لغز', coach: '🗣️ كوتش', theme: '🎨 ثيم' };
    box.innerHTML = '';
    userMods.forEach((m, idx) => {
      const row = document.createElement('div');
      row.className = 'mod-item';
      const title = m.title || m.name || m.id;
      row.innerHTML = `
        <div>
          <div class="item-title">${typeLabels[m.type] || 'مود'}: ${title}</div>
          <div class="item-sub">${m.enabled === false ? 'متوقف' : 'مفعّل'}</div>
        </div>
        <div class="mod-item-actions">
          <button class="btn-tiny ghost-tiny mod-toggle-btn">${m.enabled === false ? 'تفعيل' : 'إيقاف'}</button>
          <button class="mod-del-btn">حذف</button>
        </div>
      `;
      row.querySelector('.mod-toggle-btn').addEventListener('click', () => {
        userMods[idx].enabled = userMods[idx].enabled === false ? true : false;
        saveMods(userMods);
        applyAllMods();
      });
      row.querySelector('.mod-del-btn').addEventListener('click', () => {
        userMods.splice(idx, 1);
        saveMods(userMods);
        applyAllMods();
      });
      box.appendChild(row);
    });
  }

  function exportModsJson() {
    if (!userMods.length) { alert('لا توجد مودات لتصديرها بعد.'); return; }
    const blob = new Blob([JSON.stringify(userMods, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'chess-academy-mods.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // Crisp inline SVG chess pieces (works 100% offline)
  const PIECE_UNICODE = {
    wp: '♙', wn: '♘', wb: '♗', wr: '♖', wq: '♕', wk: '♔',
    bp: '♟', bn: '♞', bb: '♝', br: '♜', bq: '♛', bk: '♚'
  };

  function getPieceSvg(type, color) {
    // 3 visibly distinct 100% offline vector chess piece sets — ZERO cross shapes on any piece!
    const style = (typeof state !== 'undefined' && state && state.pieceStyle) ? state.pieceStyle : 'staunton';
    let fill, shade, stroke, detail, hi, sw;
    if (style === 'neo') {
      fill = color === 'w' ? '#fffdf7' : '#3a3d42';
      shade = color === 'w' ? '#e7dfcf' : '#222428';
      stroke = color === 'w' ? '#2c2e33' : '#111214';
      detail = color === 'w' ? '#2c2e33' : '#cbd5e1';
      hi = color === 'w' ? '#ffffff' : '#64748b';
      sw = 2.0;
    } else if (style === 'classic') {
      fill = color === 'w' ? '#f6dfb0' : '#4a2e1a';
      shade = color === 'w' ? '#d9b372' : '#2b190d';
      stroke = color === 'w' ? '#2b1a0e' : '#120a04';
      detail = color === 'w' ? '#2b1a0e' : '#f1d39f';
      hi = color === 'w' ? '#fff3d6' : '#85583a';
      sw = 2.2;
    } else {
      fill = color === 'w' ? '#fbfbf8' : '#26292e';
      shade = color === 'w' ? '#dedad0' : '#141619';
      stroke = color === 'w' ? '#1c1e22' : '#0b0c0e';
      detail = color === 'w' ? '#1c1e22' : '#f1f5f9';
      hi = color === 'w' ? '#ffffff' : '#4f5560';
      sw = 1.5;
    }

    const shapes = {
      p: `<g stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round">
            <path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" fill="${fill}"/>
            <path d="M12.5 39.5c1.5-5.8 5-9.8 10-10.5 4.8.7 8.4 4.7 9.9 10.5h-19.9z" fill="${shade}" stroke="none" opacity="0.32"/>
            <path d="M18.2 26.2h8.6" stroke="${detail}" stroke-width="1.3" fill="none" opacity="0.7"/>
            <path d="M19.8 11.4c.5-.8 1.5-1.2 2.4-1" stroke="${hi}" stroke-width="1.1" fill="none" opacity="0.8"/>
          </g>`,
      r: `<g stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round">
            <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" fill="${fill}"/>
            <path d="M34 14l-3 3H14l-3-3" fill="${fill}"/>
            <path d="M31 17v12.5H14V17" fill="${fill}"/>
            <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" fill="${fill}"/>
            <path d="M25.5 17H31v12.5h-5.5z" fill="${shade}" stroke="none" opacity="0.28"/>
            <path d="M11 14h23M14 17h17M14 29.5h17" stroke="${detail}" stroke-width="1.2" fill="none" opacity="0.65"/>
            <path d="M12 35.5h21" stroke="${detail}" stroke-width="1.1" fill="none" opacity="0.5"/>
          </g>`,
      n: `<g stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round">
            <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" fill="${fill}"/>
            <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" fill="${fill}"/>
            <path d="M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0z" fill="${detail}" stroke="${detail}" stroke-width="1"/>
            <path d="M14.933 15.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z" fill="${detail}" stroke="${detail}" stroke-width="1"/>
            <path d="M24.55 10.4l-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34-2.37-4.49-5.79-6.64-9.19-7.16l-.51-.1z" fill="${color === 'w' ? stroke : '#8e95a0'}" stroke="none" opacity="${color === 'w' ? '0.9' : '0.45'}"/>
          </g>`,
      b: `<g stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round">
            <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" fill="${fill}"/>
            <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" fill="${fill}"/>
            <circle cx="22.5" cy="8.2" r="2.6" fill="${fill}"/>
            <path d="M17.5 26h10M15 30h15M25.2 14.2l-5.2 6.8" stroke="${detail}" stroke-width="1.45" fill="none"/>
          </g>`,
      q: `<g stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round">
            <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" fill="${fill}"/>
            <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" fill="${fill}"/>
            <circle cx="6" cy="12" r="2" fill="${fill}"/>
            <circle cx="14" cy="9" r="2" fill="${fill}"/>
            <circle cx="22.5" cy="8" r="2" fill="${fill}"/>
            <circle cx="31" cy="9" r="2" fill="${fill}"/>
            <circle cx="39" cy="12" r="2" fill="${fill}"/>
            <path d="M11 30c3.5-1 18.5-1 22 0M11.5 33.5c6-1 15-1 22 0M10.5 36.5c6.5-1 17.5-1 24 0" stroke="${detail}" stroke-width="1.2" fill="none" opacity="0.72"/>
          </g>`,
      k: `<g stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round">
            <circle cx="22.5" cy="8.2" r="3" fill="${fill}"/>
            <circle cx="22.5" cy="8.2" r="1.05" fill="${detail}" stroke="none" opacity="0.65"/>
            <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" fill="${fill}"/>
            <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" fill="${fill}"/>
            <path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0" stroke="${detail}" stroke-width="1.25" fill="none" opacity="0.72"/>
          </g>`
    };
    return `<svg class="piece-svg" viewBox="0 0 45 45" aria-hidden="true">${shapes[type]}</svg>`;
  }

  // Soft Chess.com-style Wooden Offline Sound Engine (Web Audio API)
  let audioCtx = null;
  let noiseBuffer = null;

  function ensureAudioCtx() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    if (!noiseBuffer) {
      const len = Math.floor(audioCtx.sampleRate * 0.12);
      noiseBuffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (audioCtx.sampleRate * 0.015));
      }
    }
    return audioCtx;
  }

  function playWoodTap(ctx, when, vol, freqStart, freqEnd, filterFreq, dur) {
    // Clean damped wooden tap (like Lichess/Chess.com classic wood)
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqStart, when);
    osc.frequency.exponentialRampToValueAtTime(freqEnd, when + dur * 0.85);
    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(0.0001, when);
    oGain.gain.linearRampToValueAtTime(vol * 0.58, when + 0.003);
    oGain.gain.exponentialRampToValueAtTime(0.0008, when + dur);
    osc.connect(oGain); oGain.connect(ctx.destination);
    osc.start(when); osc.stop(when + dur + 0.01);

    // Very short subtle wooden click transient
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(filterFreq, when);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(vol * 0.22, when);
    nGain.gain.exponentialRampToValueAtTime(0.0008, when + Math.min(0.022, dur));
    nSrc.connect(lp); lp.connect(nGain); nGain.connect(ctx.destination);
    nSrc.start(when); nSrc.stop(when + 0.03);
  }

  function getEffectiveSfxVol() {
    if (!state.soundOn) return 0;
    return Math.max(0, Math.min(1, state.masterVolume * state.sfxVolume));
  }

  function getEffectiveVoiceVol() {
    return Math.max(0, Math.min(1, state.masterVolume * state.voiceVolume));
  }

  function playTone(ctx, when, freq, vol, dur, type = 'sine') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, when + dur);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(when); osc.stop(when + dur + 0.015);
  }

  function playSound(kind) {
    const vol = getEffectiveSfxVol();
    if (vol <= 0.001) return;
    try {
      const ctx = ensureAudioCtx();
      const now = ctx.currentTime;

      if (kind === 'move') {
        playWoodTap(ctx, now, vol * 0.65, 220, 105, 1100, 0.042);
      } else if (kind === 'castle') {
        playWoodTap(ctx, now, vol * 0.58, 210, 100, 1050, 0.038);
        playWoodTap(ctx, now + 0.09, vol * 0.64, 240, 112, 1200, 0.042);
      } else if (kind === 'capture') {
        playWoodTap(ctx, now, vol * 0.85, 180, 72, 900, 0.06);
      } else if (kind === 'check') {
        playWoodTap(ctx, now, vol * 0.68, 230, 108, 1250, 0.045);
        playWoodTap(ctx, now + 0.055, vol * 0.38, 420, 320, 1500, 0.04);
      } else if (kind === 'promotion') {
        [440, 554.37, 659.25].forEach((f, i) => playTone(ctx, now + i * 0.055, f, vol * 0.12, 0.16));
      } else if (kind === 'checkmate') {
        [392, 523.25, 659.25, 783.99].forEach((f, i) => playTone(ctx, now + i * 0.075, f, vol * 0.14, 0.28));
      } else if (kind === 'brilliant' || kind === 'success') {
        [523.25, 659.25, 880].forEach((f, i) => playTone(ctx, now + i * 0.06, f, vol * 0.13, 0.22));
      } else if (kind === 'great') {
        [493.88, 659.25].forEach((f, i) => playTone(ctx, now + i * 0.06, f, vol * 0.11, 0.18));
      } else if (kind === 'best') {
        playTone(ctx, now, 587.33, vol * 0.09, 0.14);
      } else if (kind === 'excellent') {
        playTone(ctx, now, 523.25, vol * 0.07, 0.11);
      } else if (kind === 'good') {
        playTone(ctx, now, 440, vol * 0.05, 0.09);
      } else if (kind === 'book') {
        playWoodTap(ctx, now, vol * 0.38, 300, 180, 1400, 0.032);
      } else if (kind === 'tricky') {
        playTone(ctx, now, 392, vol * 0.09, 0.09, 'triangle');
        playTone(ctx, now + 0.065, 523.25, vol * 0.09, 0.09, 'triangle');
        playTone(ctx, now + 0.13, 466.16, vol * 0.10, 0.16, 'triangle');
      } else if (kind === 'inaccuracy') {
        playTone(ctx, now, 329.63, vol * 0.07, 0.12, 'triangle');
      } else if (kind === 'miss') {
        playTone(ctx, now, 349.23, vol * 0.08, 0.11, 'triangle');
        playTone(ctx, now + 0.075, 293.66, vol * 0.08, 0.14, 'triangle');
      } else if (kind === 'mistake') {
        playTone(ctx, now, 261.63, vol * 0.09, 0.13, 'triangle');
        playTone(ctx, now + 0.08, 220, vol * 0.08, 0.14, 'triangle');
      } else if (kind === 'blunder' || kind === 'err') {
        playWoodTap(ctx, now, vol * 0.55, 145, 78, 600, 0.055);
        playWoodTap(ctx, now + 0.08, vol * 0.45, 125, 68, 520, 0.06);
      }
    } catch (_) {}
  }

  // Persistence
  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return {
      xp: 0,
      level: 1,
      levelLabel: 'مبتدئ من الصفر',
      completedLessons: [],
      solvedPuzzles: [],
      soundOn: true,
      masterVolume: 0.60,
      sfxVolume: 0.45,
      voiceVolume: 0.75,
      coachId: 'levy',
      voiceOn: true,
      voiceLang: 'en',
      voiceName: '',
      boardTheme: 'green',
      pieceStyle: 'staunton',
      dailyDate: getTodayKey(),
      dailyDone: 0,
      streak: 1,
      showMoveEval: true,
      showBrilliantOnly: false,
      showEnginePanel: true,
      showEvalBar: true,
      showEvalGraph: true,
      showCoords: true,
      moveAnim: true
    };
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        xp: state.xp,
        level: state.playerLevel,
        levelLabel: state.playerLevelLabel,
        completedLessons: state.completedLessons,
        solvedPuzzles: state.solvedPuzzles,
        soundOn: state.soundOn,
        masterVolume: state.masterVolume,
        sfxVolume: state.sfxVolume,
        voiceVolume: state.voiceVolume,
        coachId: state.coachId,
        voiceOn: state.voiceOn,
        voiceLang: state.voiceLang,
        voiceName: state.voiceName,
        boardTheme: state.boardTheme,
        pieceStyle: state.pieceStyle,
        dailyDate: state.dailyDate,
        dailyDone: state.dailyDone,
        streak: state.streak,
        showMoveEval: state.showMoveEval,
        showBrilliantOnly: state.showBrilliantOnly,
        showEnginePanel: state.showEnginePanel,
        showEvalBar: state.showEvalBar,
        showEvalGraph: state.showEvalGraph,
        showCoords: state.showCoords,
        moveAnim: state.moveAnim,
        aiRating: state.aiRating,
        selectedBotId: state.selectedBotId,
        engineKind: state.engineKind,
        playerName: state.playerName,
        playerAvatar: state.playerAvatar,
        playerFlag: state.playerFlag,
        eloBullet: state.eloBullet,
        eloBlitz: state.eloBlitz,
        eloRapid: state.eloRapid,
        eloPuzzles: state.eloPuzzles
      }));
    } catch (_) {}
  }

  const saved = loadProgress();

  const state = {
    view: 'play', // play | lessons | puzzles | placement
    game: new ChessGame(START_FEN),
    gameMode: 'ai', // ai | pvp
    timeControl: '0',
    clockW: 0,
    clockB: 0,
    clockInc: 0,
    clockTimer: null,
    clockOver: false,
    playerColor: 'w',
    aiLevel: 2,
    flipped: false,
    selected: null,
    legalTargets: [],
    lastMove: null,
    lastAnalysis: null,
    aiThinking: false,
    pendingPromo: null,

    // Play history & stats & Game Review
    moveRecords: [], // { move, analysis, color, fenAfter, evalWhite }
    reviewIdx: null, // null = live, -1 = start, 0..N-1 = reviewing move
    dragState: null, // { fromR, fromC, ghostEl, moved, color }
    playerCounts: { brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, book: 0, tricky: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0 },
    playerAccList: [],
    arrows: [], // { from, to, color } - coach/hint arrows
    userArrows: [], // { from, to, color } - player drawn arrows
    userHighlights: {}, // sq -> color
    arrowMode: false,
    arrowColor: '#f59e0b',
    arrowDragFrom: null,
    arrowPreview: null,
    badgeOverlay: null, // { sq, symbol, color }

    // Lessons
    activeLessonIdx: 0,
    activeLessonStep: 0,
    lessonDoneStep: false,

    // Puzzles
    puzzleFilter: 'all',
    activePuzzleIdx: 0,
    puzzleDoneCurrent: false,

    // Placement
    placementActive: false,
    placementIdx: 0,
    placementScore: 0,
    placementAnswered: false,

    // Progress
    xp: saved.xp || 0,
    playerLevel: saved.level || 1,
    playerLevelLabel: saved.levelLabel || 'مبتدئ من الصفر',
    completedLessons: saved.completedLessons || [],
    solvedPuzzles: saved.solvedPuzzles || [],
    soundOn: saved.soundOn !== undefined ? saved.soundOn : true,
    masterVolume: saved.masterVolume !== undefined ? saved.masterVolume : 0.60,
    sfxVolume: saved.sfxVolume !== undefined ? saved.sfxVolume : 0.45,
    voiceVolume: saved.voiceVolume !== undefined ? saved.voiceVolume : 0.75,
    coachId: saved.coachId && COACHES[saved.coachId] ? saved.coachId : 'levy',
    voiceOn: saved.voiceOn !== undefined ? saved.voiceOn : true,
    voiceLang: saved.voiceLang || 'en',
    voiceName: saved.voiceName || '',
    lastSpokenText: '',
    lastClipKey: 'intro',
    showThreats: false,
    engineEnabled: true,
    engineKind: saved.engineKind || 'stockfish',
    engineDepth: 2,
    boardTheme: saved.boardTheme || 'green',
    pieceStyle: saved.pieceStyle || 'staunton',
    openingName: '',
    premove: null, // legacy pointer (unused)
    premoves: [], // Chess.com-style queue: [{ fromR, fromC, toR, toC, promo }]
    onlinePeer: null,
    onlineConn: null,
    onlineRoomCode: '',
    onlineRole: '', // host | guest | ''
    onlineConnected: false,
    onlineGameEnded: false,
    pendingOnlineReq: '', // takeback | draw | ''
    aiRating: saved.aiRating || 800,
    selectedBotId: saved.selectedBotId || '',
    retryMistakesList: [],
    retryMistakesPos: 0,
    dailyDate: saved.dailyDate || getTodayKey(),
    dailyDone: saved.dailyDate === getTodayKey() ? (saved.dailyDone || 0) : 0,
    streak: saved.streak || 1,
    showMoveEval: saved.showMoveEval !== undefined ? saved.showMoveEval : true,
    showBrilliantOnly: saved.showBrilliantOnly !== undefined ? saved.showBrilliantOnly : false,
    showEnginePanel: saved.showEnginePanel !== undefined ? saved.showEnginePanel : true,
    showEvalBar: saved.showEvalBar !== undefined ? saved.showEvalBar : true,
    showEvalGraph: saved.showEvalGraph !== undefined ? saved.showEvalGraph : true,
    showCoords: saved.showCoords !== undefined ? saved.showCoords : true,
    moveAnim: saved.moveAnim !== undefined ? saved.moveAnim : true,
    playerName: saved.playerName || 'أنت',
    playerAvatar: saved.playerAvatar || '👤',
    playerFlag: saved.playerFlag || '🇪🇬',
    eloBullet: saved.eloBullet || 800,
    eloBlitz: saved.eloBlitz || 800,
    eloRapid: saved.eloRapid || 800,
    eloPuzzles: saved.eloPuzzles || 800,
    puzzleStep: 0
  };

  // ========= OFFLINE BOTS & TOP-10 LEGENDS ROSTER =========
  const BOT_ROSTER = [
    { id: 'martin',     name: 'مارتن (مبتدئ)',        avatar: '👶', flag: '🇧🇬', elo: 250,  style: 'أسلوب عشوائي جداً' },
    { id: 'elani',      name: 'إيلاني (هاوية)',       avatar: '🙂', flag: '🇬🇷', elo: 450,  style: 'بتتعلّم الأساسيات' },
    { id: 'nelson',     name: 'نيلسون (الوزير)',      avatar: '👸', flag: '🇺🇸', elo: 900,  style: 'بيطلع بالوزير بدري' },
    { id: 'antonio',    name: 'أنطونيو (متوازن)',     avatar: '🎯', flag: '🇮🇹', elo: 1200, style: 'دفاعي ومنظم' },
    { id: 'levy_bot',   name: 'Levy (GothamChess)',   avatar: '🔥', flag: '🇺🇸', elo: 2350, style: 'أسلوب هجومي وتكتيكي' },
    { id: 'mittens',    name: 'Mittens (القطة)',      avatar: '🐱', flag: '🌍', elo: 3500, style: 'أقوى بوت مرعب!' },
    // Top-10 & All-Time Legends
    { id: 'magnus',     name: 'Magnus Carlsen',       avatar: '👑', flag: '🇳🇴', elo: 2882, style: 'نهايات ودقة أسطورية' },
    { id: 'hikaru',     name: 'Hikaru Nakamura',      avatar: '⚡', flag: '🇺🇸', elo: 2800, style: 'سرعة وتكتيك خارق' },
    { id: 'fischer',    name: 'Bobby Fischer',        avatar: '🇺🇸', flag: '🇺🇸', elo: 2785, style: 'دقة كلاسيكية حاسمة' },
    { id: 'tal',        name: 'Mikhail Tal',          avatar: '🧙', flag: '🇱🇻', elo: 2705, style: 'تضحيات وهجوم ناري' },
    { id: 'kasparov',   name: 'Garry Kasparov',       avatar: '🦁', flag: '🇷🇺', elo: 2851, style: 'ضغط وهجوم بلا رحمة' },
    { id: 'karpov',     name: 'Anatoly Karpov',       avatar: '🧊', flag: '🇷🇺', elo: 2780, style: 'خنق وضغط موقعي' },
    { id: 'capablanca', name: 'José Capablanca',      avatar: '🎩', flag: '🇨🇺', elo: 2725, style: 'بساطة ونهايات مثالية' },
    { id: 'caruana',    name: 'Fabiano Caruana',      avatar: '🧮', flag: '🇺🇸', elo: 2844, style: 'تحضير وافتتاحيات عميقة' },
    { id: 'anand',      name: 'Viswanathan Anand',    avatar: '🐯', flag: '🇮🇳', elo: 2817, style: 'رؤية تكتيكية سريعة' },
    { id: 'polgar',     name: 'Judit Polgar',         avatar: '⚔️', flag: '🇭🇺', elo: 2735, style: 'هجوم جريء ومباشر' },
    { id: 'gukesh',     name: 'Gukesh D',             avatar: '🌟', flag: '🇮🇳', elo: 2794, style: 'حساب عميق وبطولة عالم' }
  ];

  const BOT_SPEECH_LINES = {
    start: ['جاهز نلعب؟ ورّيني أحلى نقلاتك! 😄', 'يلا بينا! ركّز واحمي ملكك!', 'مباراة ممتعة، بالتوفيق! 🤝'],
    book: ['آها، افتتاح معروف! حافظ شغلك 📖', 'بداية نظيفة حسب الكتاب!'],
    best: ['أوف! دي نفس نقلة المحرك بالمللي! 👏', 'دقة عالية جداً، ممتاز!'],
    excellent: ['نقلة ممتازة، بتضغط عليا! 💪', 'شغل نظيف جداً، كمّل!'],
    good: ['تمام، موقفك متماسك! 👍', 'نقلة هادية وكويسة.'],
    capture: ['أكلت قطعتي! هرد عليك دلوقتي ⚔️', 'تمام، تبادل مثير!'],
    inaccuracy: ['ممم... كان ممكن تلعب أقوى من كده! 🤔'],
    mistake: ['آخ! غلطة صغيرة — هشوف أستغلها إزاي! 👀'],
    brilliant: ['يا نهار أبيض! إيه النقلة العبقرية دي؟! 😲', 'واو! بريلينت فعلاً، برافو عليك!'],
    tricky: ['ممم... إنت بتنصبلي فخ صح؟ 😏', 'نقلة مخادعة! خليني أركز عشان ما أقعش في الطُعم!'],
    blunder: ['أوووه! شكراً على الهدية 😅', 'خلي بالك المرة الجاية من قطعك المكشوفة!'],
    miss: ['لحسن حظي فوّت الفرصة دي! 😅'],
    check: ['كش! بتضغط عليا جامد!', 'استنى، ملكي في خطر!'],
    win: ['كش مات! أنت جامد جداً، نلعب تاني؟ 🏆'],
    lose: ['كش مات! حظ أوفر المرة الجاية — شوف Game Review!'],
    draw: ['تعادل! مباراة متوازنة جداً 🤝']
  };

  function updateBotSpeech(eventKey, customText) {
    const card = $('botSpeechCard');
    if (!card) return;
    card.classList.toggle('hidden', state.gameMode !== 'ai');
    if (state.gameMode !== 'ai') return;
    const bot = getSelectedBot();
    if ($('botSpeechAvatar')) $('botSpeechAvatar').textContent = bot ? bot.avatar : '🤖';
    if ($('botSpeechName')) $('botSpeechName').textContent = bot ? bot.name : 'بوت مخصص';
    if ($('botSpeechFlag')) $('botSpeechFlag').textContent = bot ? (bot.flag || '') : '';
    if ($('botSpeechElo')) $('botSpeechElo').textContent = String(bot ? bot.elo : state.aiRating);
    if (customText && $('botSpeechBubble')) {
      $('botSpeechBubble').textContent = customText;
    } else if (eventKey && BOT_SPEECH_LINES[eventKey] && $('botSpeechBubble')) {
      const arr = BOT_SPEECH_LINES[eventKey];
      $('botSpeechBubble').textContent = arr[Math.floor(Math.random() * arr.length)];
    }
  }

  function getActiveModeEloKey() {
    if (state.timeControl === '180+2') return 'eloBullet';
    if (state.timeControl === '300+0') return 'eloBlitz';
    return 'eloRapid';
  }

  function updateProfileUI() {
    const eloKey = getActiveModeEloKey();
    const curElo = state[eloKey] || 800;
    if ($('sidebarProfileAvatar')) $('sidebarProfileAvatar').textContent = state.playerAvatar || '👤';
    if ($('sidebarProfileName')) $('sidebarProfileName').textContent = state.playerName || 'أنت';
    if ($('sidebarProfileFlag')) {
      $('sidebarProfileFlag').innerHTML = `${state.playerFlag || '🇪🇬'} • <span id="sidebarQuickElo">${curElo}</span>`;
    }
    if ($('bottomPlayerFlag')) $('bottomPlayerFlag').textContent = state.playerFlag || '🇪🇬';
    if ($('bottomPlayerElo')) $('bottomPlayerElo').textContent = String(curElo);
    if ($('eloValBullet')) $('eloValBullet').textContent = String(state.eloBullet || 800);
    if ($('eloValBlitz')) $('eloValBlitz').textContent = String(state.eloBlitz || 800);
    if ($('eloValRapid')) $('eloValRapid').textContent = String(state.eloRapid || 800);
    if ($('eloValPuzzles')) $('eloValPuzzles').textContent = String(state.eloPuzzles || 800);
  }

  function updateModeElo(result, oppElo) {
    const key = getActiveModeEloKey();
    const cur = state[key] || 800;
    const expected = 1 / (1 + Math.pow(10, ((oppElo || 800) - cur) / 400));
    const score = result === 'win' ? 1 : (result === 'loss' ? 0 : 0.5);
    const delta = Math.round(24 * (score - expected));
    state[key] = Math.max(100, Math.min(3500, cur + delta));
    saveProgress();
    updateProfileUI();
    return delta;
  }

  function highlightAvailableBrilliantMove(showEmptyToast = false) {
    if (state.view !== 'play' || isOnlineFairPlayLocked() || state.game.getStatus().over) return false;
    // Fast single-pass scan using analyzePosition once!
    const scored = analyzePosition(state.game, 2);
    if (!scored || scored.length === 0) return false;
    const bestScore = scored[0].score;
    const prevKey = state.game.history.map(h => h.move.uci).join(' ');
    const candidates = scored.filter(e => (bestScore - e.score) <= 35 && e.score >= 120).slice(0, 6);

    for (const cand of candidates) {
      const m = cand.move;
      const gAfter = state.game.clone();
      const ex = gAfter.makeMove(m.fromR, m.fromC, m.toR, m.toC, m.promo || 'q');
      if (!ex) continue;
      const an = classifyMove(state.game, ex, gAfter, prevKey);
      if (an && an.cls.key === 'brilliant') {
        state.arrows = [{ from: ex.from, to: ex.to, color: '#14b8a6' }];
        state.badgeOverlay = { sq: ex.to, key: 'brilliant', symbol: '!!', color: '#14b8a6' };
        renderArrows();
        renderBadgeOverlay();
        playSound('brilliant');
        updateBotSpeech('brilliant', `في نقلة بريلينت (!!) قدامك دلوقتي (${ex.san})! شوف السهم الأزرق الفاتح! 🔥`);
        if ($('coachExplanation')) $('coachExplanation').textContent = an.explanationAr;
        showBanner(`!! توجد نقلة بريلينت متاحة الآن: ${ex.san} — شوف السهم!`, '#14b8a6', 3500);
        return true;
      }
    }
    if (showEmptyToast) {
      showBanner('ℹ️ مفيش نقلة بريلينت (!!) في الموقف الحالي — هظهرلك سهم تلقائي أول ما تظهر واحدة!', '#14b8a6', 3000);
    }
    return false;
  }

  function getSelectedBot() {
    return BOT_ROSTER.find(b => b.id === state.selectedBotId) || null;
  }

  function renderBotRoster() {
    const grid = $('botsGrid');
    const badge = $('selectedBotBadge');
    if (!grid) return;
    const curBot = getSelectedBot();
    if (badge) badge.textContent = curBot ? `${curBot.avatar} ${curBot.name} (${curBot.elo})` : `بوت مخصص (${state.aiRating})`;

    grid.innerHTML = '';
    BOT_ROSTER.forEach(bot => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bot-card' + (state.selectedBotId === bot.id ? ' active' : '');
      btn.innerHTML = `
        <div class="bot-avatar">${bot.avatar}</div>
        <div class="bot-meta">
          <div class="bot-name">${bot.name}</div>
          <div class="bot-elo">Elo ${bot.elo}</div>
          <div class="bot-style">${bot.style}</div>
        </div>
      `;
      btn.addEventListener('click', () => {
        state.selectedBotId = bot.id;
        state.aiRating = bot.elo;
        if ($('aiRatingRange')) $('aiRatingRange').value = String(bot.elo);
        if ($('aiRatingVal')) $('aiRatingVal').textContent = String(bot.elo);
        document.querySelectorAll('.elo-btn').forEach(b => {
          b.classList.toggle('active', Number(b.dataset.elo) === bot.elo);
        });
        saveProgress();
        renderBotRoster();
        updatePlayerBars();
        if (state.gameMode !== 'ai' && $('gameModeSelect')) {
          $('gameModeSelect').value = 'ai';
          startNewGame();
        }
      });
      grid.appendChild(btn);
    });
  }

  // ========= ONLINE FAIR-PLAY LOCK & ASSISTANT VISIBILITY TOGGLES =========
  function isOnlineFairPlayLocked() {
    return state.view === 'play' && state.gameMode === 'online' && !state.onlineGameEnded && !state.game.getStatus().over;
  }

  function canShowMoveEval() {
    return state.showMoveEval && !isOnlineFairPlayLocked();
  }

  function canShowEnginePanel() {
    return state.showEnginePanel && state.engineEnabled && !isOnlineFairPlayLocked();
  }

  function canShowEvalBar() {
    return state.showEvalBar && !isOnlineFairPlayLocked();
  }

  function canShowEvalGraph() {
    return state.showEvalGraph && !isOnlineFairPlayLocked();
  }

  function applyAssistantVisibility() {
    const locked = isOnlineFairPlayLocked();
    const showCoach = (state.showMoveEval || state.showBrilliantOnly) && !locked;
    const showEng = state.showEnginePanel && !locked;
    const showBar = state.showEvalBar && !locked;
    const showGraph = state.showEvalGraph && !locked;

    if ($('assistToggleBar')) $('assistToggleBar').classList.toggle('hidden', locked);
    if ($('fairPlayNotice')) $('fairPlayNotice').classList.toggle('hidden', !locked);

    if ($('coachCard')) $('coachCard').classList.toggle('hidden', !showCoach);
    if ($('botRosterCard')) $('botRosterCard').classList.toggle('hidden', state.gameMode !== 'ai');
    if ($('statsCard')) $('statsCard').classList.toggle('hidden', !showCoach);
    if ($('engineCard')) $('engineCard').classList.toggle('hidden', !showEng);
    if ($('evalBarWrap')) $('evalBarWrap').classList.toggle('hidden', !showBar);
    if ($('evalGraphWrap')) $('evalGraphWrap').classList.toggle('hidden', !showGraph);

    if ($('btnHint')) $('btnHint').classList.toggle('hidden', locked);
    if ($('btnThreats')) $('btnThreats').classList.toggle('hidden', locked);

    if ($('togMoveEval')) $('togMoveEval').classList.toggle('active', state.showMoveEval);
    if ($('togBrilliantOnly')) $('togBrilliantOnly').classList.toggle('active', state.showBrilliantOnly);
    if ($('togEnginePanel')) $('togEnginePanel').classList.toggle('active', state.showEnginePanel);
    if ($('togEvalBar')) $('togEvalBar').classList.toggle('active', state.showEvalBar);
    if ($('togEvalGraph')) $('togEvalGraph').classList.toggle('active', state.showEvalGraph);

    if (locked) {
      state.showThreats = false;
      state.arrows = [];
      state.badgeOverlay = null;
      stopCoachAudio();
      if ($('threatBox')) $('threatBox').classList.add('hidden');
      renderBadgeOverlay();
      renderArrows();
    }
  }

  // Offline Local Audio Player (zero internet required!)
  let currentCoachAudio = null;
  function stopCoachAudio() {
    try {
      if (currentCoachAudio) {
        currentCoachAudio.pause();
        currentCoachAudio.currentTime = 0;
        currentCoachAudio = null;
      }
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch (_) {}
  }

  const _lastClipVariant = {};
  const VARIED_LEVY_KEYS = new Set(['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'tricky', 'inaccuracy', 'mistake', 'miss', 'blunder']);

  function pickClipPath(coachId, clipKey) {
    if (coachId === 'levy' && VARIED_LEVY_KEYS.has(clipKey)) {
      const last = _lastClipVariant[clipKey] || 0;
      let v = 1 + Math.floor(Math.random() * 3);
      if (v === last) v = (v % 3) + 1;
      _lastClipVariant[clipKey] = v;
      return `voices/levy_${clipKey}_${v}.mp3`;
    }
    return `voices/${coachId}_${clipKey}.mp3`;
  }

  function playOfflineClip(coachId, clipKey, fallbackText = '', force = false) {
    state.lastClipKey = clipKey;
    if (fallbackText) state.lastSpokenText = cleanTextForSpeech(fallbackText);
    if (!state.voiceOn && !force) return;

    const statusEl = $('voiceStatusText');
    const coach = COACHES[coachId] || COACHES.levy;
    stopCoachAudio();

    const clipPath = pickClipPath(coach.id, clipKey);
    const tryPlay = (path, nextFallbacks) => {
      try {
        const audio = new Audio(path);
        audio.volume = getEffectiveVoiceVol();
        currentCoachAudio = audio;
        audio.onplay = () => { if (statusEl) statusEl.textContent = `🎙️ ${coach.name}`; };
        audio.onended = () => {
          if (statusEl) statusEl.textContent = '';
          if (currentCoachAudio === audio) currentCoachAudio = null;
        };
        const handleFail = () => {
          if (currentCoachAudio === audio) currentCoachAudio = null;
          if (nextFallbacks && nextFallbacks.length) {
            tryPlay(nextFallbacks[0], nextFallbacks.slice(1));
          } else if (statusEl) {
            statusEl.textContent = '';
          }
        };
        audio.onerror = handleFail;
        const p = audio.play();
        if (p && typeof p.catch === 'function') p.catch(handleFail);
      } catch (_) {
        if (statusEl) statusEl.textContent = '';
      }
    };
    const fallbacks = [
      `voices/${coach.id}_${clipKey}.mp3`,
      `voices/levy_${clipKey}_1.mp3`,
      `voices/levy_${clipKey}.mp3`
    ].filter((x, i, arr) => x !== clipPath && arr.indexOf(x) === i);
    tryPlay(clipPath, fallbacks);
  }

  // Text-to-Speech (English Natural Levy-style + Arabic Coach Voice Engine)
  let cachedVoices = [];
  function loadVoices() {
    try {
      if (!('speechSynthesis' in window)) return;
      cachedVoices = window.speechSynthesis.getVoices() || [];
    } catch (_) {}
  }
  if ('speechSynthesis' in window) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }

  function cleanTextForSpeech(text) {
    return (text || '')
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
      .replace(/[«»•★✓○]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function pickPreferredVoice(langMode) {
    if (!cachedVoices.length) loadVoices();
    if (state.voiceName) {
      const chosen = cachedVoices.find(v => v.name === state.voiceName);
      if (chosen) return chosen;
    }
    // Prefer strictly local/offline voices first so speech works without internet
    const localPool = cachedVoices.filter(v => v.localService);
    const pool = localPool.length ? localPool : cachedVoices;
    if (langMode === 'en') {
      const patterns = [
        /Microsoft David|Microsoft Mark|Andrew|Brian|Guy|Davis/i,
        /^en-US/i
      ];
      for (const rx of patterns) {
        const match = pool.find(v => (rx.test(v.name) || rx.test(v.lang)) && /^en/i.test(v.lang));
        if (match) return match;
      }
      return pool.find(v => /^en/i.test(v.lang)) || null;
    }
    return pool.find(v => /^ar-EG/i.test(v.lang))
      || pool.find(v => /^ar/i.test(v.lang))
      || pool.find(v => /arabic|عربي|hoda|shakir|salma|naayf|tarik/i.test(v.name))
      || null;
  }

  function speakCoach(text, force = false, langOverride = null) {
    const clean = cleanTextForSpeech(text);
    if (!clean) return;
    state.lastSpokenText = clean;
    if ((!state.voiceOn && !force) || !('speechSynthesis' in window)) return;

    const statusEl = $('voiceStatusText');
    const langMode = langOverride || state.voiceLang || 'en';
    try {
      window.speechSynthesis.cancel();
      const coach = COACHES[state.coachId] || COACHES.levy;
      const utt = new SpeechSynthesisUtterance(clean);
      const voice = pickPreferredVoice(langMode);
      if (voice) {
        utt.voice = voice;
        utt.lang = voice.lang;
      } else {
        utt.lang = langMode === 'en' ? 'en-US' : 'ar-EG';
      }
      utt.rate = coach.rate || 1.05;
      utt.pitch = coach.pitch || 1.0;
      utt.volume = getEffectiveVoiceVol();

      utt.onstart = () => { if (statusEl) statusEl.textContent = `🎙️ ${coach.name}...`; };
      utt.onend = () => { if (statusEl) statusEl.textContent = ''; };
      utt.onerror = () => { if (statusEl) statusEl.textContent = ''; };
      window.speechSynthesis.speak(utt);
    } catch (_) {
      if (statusEl) statusEl.textContent = '';
    }
  }

  function updateCoachHeaderUI() {
    const coach = COACHES[state.coachId] || COACHES.levy;
    if ($('coachAvatarIcon')) $('coachAvatarIcon').textContent = coach.icon;
    if ($('coachTitleName')) $('coachTitleName').textContent = `تحليل ${coach.name}`;
    document.querySelectorAll('.coach-chip').forEach(ch => {
      ch.classList.toggle('active', ch.dataset.coach === state.coachId);
    });
    const vBtn = $('btnToggleVoice');
    if (vBtn) {
      vBtn.textContent = state.voiceOn ? '🗣️ صوت الكوتش: شغال' : '🔇 صوت الكوتش: مكتوم';
      vBtn.classList.toggle('muted', !state.voiceOn);
    }
  }

  // DOM helpers
  const $ = id => document.getElementById(id);

  function addXp(amount) {
    state.xp += amount;
    $('playerXpText').textContent = state.xp;
    saveProgress();
    if (window.__renderAchievements) window.__renderAchievements();
  }

  function setPlayerLevel(lvl, label) {
    state.playerLevel = lvl;
    state.playerLevelLabel = label;
    state.aiLevel = Math.min(4, Math.max(1, lvl));
    $('playerLevelText').textContent = label;
    $('aiLevelSelect').value = String(state.aiLevel);
    updatePlayerBars();
    saveProgress();
  }

  // Rendering: Board & Arrows & Badge
  function getDisplayGame() {
    if (state.view === 'play' && state.reviewIdx !== null) {
      if (state.reviewIdx < 0) return new ChessGame(START_FEN);
      const rec = state.moveRecords[state.reviewIdx];
      if (rec && rec.fenAfter) return new ChessGame(rec.fenAfter);
    }
    return state.game;
  }

  function renderBoard() {
    const boardEl = $('chessBoard');
    boardEl.innerHTML = '';

    const activeGame = getDisplayGame();
    const status = activeGame.getStatus();
    const inCheckColor = activeGame.inCheck() ? activeGame.turn : null;
    const kingCheckRc = inCheckColor ? activeGame.findKing(inCheckColor) : null;

    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const r = state.flipped ? 7 - vr : vr;
        const c = state.flipped ? 7 - vc : vc;
        const isLight = (r + c) % 2 === 0;
        const sqEl = document.createElement('div');
        sqEl.className = `square ${isLight ? 'light' : 'dark'}`;
        sqEl.dataset.r = r;
        sqEl.dataset.c = c;

        if (state.lastMove &&
            ((state.lastMove.fromR === r && state.lastMove.fromC === c) ||
             (state.lastMove.toR === r && state.lastMove.toC === c))) {
          sqEl.classList.add('last-move');
        }
        if (state.selected && state.selected.r === r && state.selected.c === c) {
          sqEl.classList.add('selected');
        }
        if (state.premoves && state.premoves.some(pm =>
            (pm.fromR === r && pm.fromC === c) || (pm.toR === r && pm.toC === c))) {
          sqEl.classList.add('premove-sq');
        }
        if (state.dragState && state.dragState.moved && state.dragState.fromR === r && state.dragState.fromC === c) {
          sqEl.classList.add('dragging-src');
        }
        if (kingCheckRc && kingCheckRc.r === r && kingCheckRc.c === c) {
          sqEl.classList.add('in-check');
        }
        const sqName = rcToSq(r, c);
        if (state.userHighlights[sqName]) {
          sqEl.classList.add('manual-hl');
          sqEl.style.setProperty('--hl-color', state.userHighlights[sqName] + '70');
        }
        const legalT = state.legalTargets.find(m => m.toR === r && m.toC === c);
        if (legalT) {
          sqEl.classList.add(legalT.captured ? 'legal-capture' : 'legal-dot');
        }

        // Coordinates on edges
        if (vc === 0) {
          const rk = document.createElement('span');
          rk.className = 'coord-rank';
          rk.textContent = 8 - r;
          sqEl.appendChild(rk);
        }
        if (vr === 7) {
          const fl = document.createElement('span');
          fl.className = 'coord-file';
          fl.textContent = FILES[c];
          sqEl.appendChild(fl);
        }

        const p = activeGame.board[r][c];
        if (p) {
          sqEl.insertAdjacentHTML('beforeend', getPieceSvg(p.type, p.color));
          if (state.lastMove && state.lastMove.toR === r && state.lastMove.toC === c && !(state.dragState && state.dragState.moved)) {
            const svgEl = sqEl.querySelector('.piece-svg');
            if (svgEl) svgEl.classList.add('piece-land');
          }
          // Chess.com-style King end-of-game badges (👑 winner, # checkmate, ½ draw)
          if (p.type === 'k' && status.over) {
            const kb = document.createElement('span');
            if (status.type === 'checkmate') {
              const isWin = status.winner === p.color;
              kb.className = 'king-end-badge ' + (isWin ? 'win' : 'lose');
              kb.textContent = isWin ? '👑' : '#';
            } else {
              kb.className = 'king-end-badge draw';
              kb.textContent = '½';
            }
            sqEl.appendChild(kb);
          }
        }

        sqEl.addEventListener('click', () => handleSquareClick(r, c));
        boardEl.appendChild(sqEl);
      }
    }

    renderArrows();
    renderBadgeOverlay();
    updateEvalBar();
    updatePlayerBars();
  }

  function sqCenter(sq) {
    const rc = sqToRc(sq);
    if (!rc) return null;
    const vr = state.flipped ? 7 - rc.r : rc.r;
    const vc = state.flipped ? 7 - rc.c : rc.c;
    return { x: vc * 100 + 50, y: vr * 100 + 50 };
  }

  function renderArrows() {
    const svg = $('boardArrows');
    svg.innerHTML = '';
    const premoveArrows = (state.premoves || []).map(pm => ({
      from: rcToSq(pm.fromR, pm.fromC),
      to: rcToSq(pm.toR, pm.toC),
      color: '#eb6150',
      isPremove: true
    }));
    const allArrows = [
      ...state.arrows,
      ...state.userArrows,
      ...premoveArrows,
      ...(state.arrowPreview ? [state.arrowPreview] : [])
    ];
    if (!allArrows.length) return;

    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    allArrows.forEach((a, i) => {
      const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
      marker.setAttribute('id', `arrowHead${i}`);
      marker.setAttribute('markerWidth', '4');
      marker.setAttribute('markerHeight', '4');
      marker.setAttribute('refX', '2.5');
      marker.setAttribute('refY', '2');
      marker.setAttribute('orient', 'auto');
      const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      poly.setAttribute('points', '0 0, 4 2, 0 4');
      poly.setAttribute('fill', a.color);
      marker.appendChild(poly);
      defs.appendChild(marker);
    });
    svg.appendChild(defs);

    allArrows.forEach((a, i) => {
      const p1 = sqCenter(a.from);
      const p2 = sqCenter(a.to);
      if (!p1 || !p2) return;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const adx = Math.round(Math.abs(dx));
      const ady = Math.round(Math.abs(dy));
      const isKnightMove = (adx === 200 && ady === 100) || (adx === 100 && ady === 200);
      const opacity = a === state.arrowPreview ? '0.52' : (a.isPremove ? '0.68' : '0.86');

      if (isKnightMove) {
        // Classic Chess.com / Lichess L-shaped knight arrow!
        // Go 2 squares along the longer axis first, then turn 90° toward the target square.
        const elbowX = adx === 200 ? p2.x : p1.x;
        const elbowY = adx === 200 ? p1.y : p2.y;
        const lastDx = p2.x - elbowX;
        const lastDy = p2.y - elbowY;
        const lastLen = Math.hypot(lastDx, lastDy) || 1;
        const endX = p2.x - (lastDx / lastLen) * 24;
        const endY = p2.y - (lastDy / lastLen) * 24;

        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', `M ${p1.x} ${p1.y} L ${elbowX} ${elbowY} L ${endX} ${endY}`);
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', a.color);
        path.setAttribute('stroke-width', '14');
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        path.setAttribute('opacity', opacity);
        if (a.isPremove) path.setAttribute('stroke-dasharray', '18 12');
        path.setAttribute('marker-end', `url(#arrowHead${i})`);
        svg.appendChild(path);
      } else {
        const len = Math.hypot(dx, dy) || 1;
        const endX = p2.x - (dx / len) * 24;
        const endY = p2.y - (dy / len) * 24;

        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', p1.x);
        line.setAttribute('y1', p1.y);
        line.setAttribute('x2', endX);
        line.setAttribute('y2', endY);
        line.setAttribute('stroke', a.color);
        line.setAttribute('stroke-width', '14');
        line.setAttribute('stroke-linecap', 'round');
        line.setAttribute('opacity', opacity);
        if (a.isPremove) line.setAttribute('stroke-dasharray', '18 12');
        line.setAttribute('marker-end', `url(#arrowHead${i})`);
        svg.appendChild(line);
      }
    });
  }

  function resolveArrowColor(e) {
    if (e && e.shiftKey) return '#ef4444';
    if (e && e.ctrlKey) return '#22c55e';
    if (e && e.altKey) return '#3b82f6';
    return state.arrowColor;
  }

  function toggleUserArrow(from, to, color) {
    const idx = state.userArrows.findIndex(a => a.from === from && a.to === to);
    if (idx >= 0) {
      if (state.userArrows[idx].color === color) state.userArrows.splice(idx, 1);
      else state.userArrows[idx].color = color;
    } else {
      state.userArrows.push({ from, to, color });
    }
    renderArrows();
  }

  function toggleUserHighlight(sq, color) {
    if (state.userHighlights[sq] === color) delete state.userHighlights[sq];
    else state.userHighlights[sq] = color;
    renderBoard();
  }

  function clearUserDrawings() {
    state.userArrows = [];
    state.userHighlights = {};
    state.arrowPreview = null;
    state.arrowDragFrom = null;
    renderBoard();
  }

  function getSquareFromPointerEvent(e) {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const sqEl = el ? el.closest('.square') : null;
    if (!sqEl) return null;
    return rcToSq(parseInt(sqEl.dataset.r, 10), parseInt(sqEl.dataset.c, 10));
  }

  function renderBadgeOverlay() {
    const el = $('moveBadgeOverlay');
    if (!state.badgeOverlay || !state.badgeOverlay.sq || (state.view === 'play' && (isOnlineFairPlayLocked() || (!state.showMoveEval && !state.showBrilliantOnly)))) {
      el.classList.add('hidden');
      return;
    }
    if (state.view === 'play' && !state.showMoveEval && state.showBrilliantOnly && state.reviewIdx === null && state.badgeOverlay.key !== 'brilliant') {
      el.classList.add('hidden');
      return;
    }
    const rc = sqToRc(state.badgeOverlay.sq);
    if (!rc) { el.classList.add('hidden'); return; }
    const vr = state.flipped ? 7 - rc.r : rc.r;
    const vc = state.flipped ? 7 - rc.c : rc.c;
    el.style.left = `calc(${(vc + 1) * 12.5}% - 28px)`;
    el.style.top = `calc(${vr * 12.5}% + 2px)`;
    el.style.background = state.badgeOverlay.color;
    el.textContent = state.badgeOverlay.symbol;
    el.classList.remove('hidden');
  }

  function updateEvalBar(overrideCp = null) {
    let cp = overrideCp !== null ? overrideCp : evaluateBoard(state.game);
    const status = state.game.getStatus();
    if (status.over && status.type === 'checkmate') {
      cp = status.winner === 'w' ? MATE_SCORE : -MATE_SCORE;
    }
    let text = '0.0';
    let whitePct = 50;
    if (Math.abs(cp) >= MATE_SCORE - 200) {
      text = cp > 0 ? '+M' : '-M';
      whitePct = cp > 0 ? 100 : 0;
    } else {
      const pawns = cp / 100;
      text = (pawns > 0 ? '+' : '') + pawns.toFixed(1);
      whitePct = 50 + 50 * Math.tanh(pawns / 3.8);
    }
    $('evalFillWhite').style.height = `${Math.max(4, Math.min(96, whitePct))}%`;
    $('evalScoreText').textContent = text;
  }

  function updatePlayerBars() {
    const caps = state.game.getCapturedPieces();
    const fmt = (arr, color) => arr.map(t => PIECE_UNICODE[color + t]).join('');

    const levelNames = { 1: 'مبتدئ جداً ~400', 2: 'مبتدئ ~800', 3: 'متوسط ~1200', 4: 'متقدم ~1600' };
    const topIsWhite = state.flipped;
    const aiColor = state.playerColor === 'w' ? 'b' : 'w';

    // Clear manual arrows when user makes a real move
    state.userArrows = [];
    state.userHighlights = {};
    state.arrowPreview = null;

    if (state.view === 'play') {
      const selBot = getSelectedBot();
      const oppLabel = state.gameMode === 'online'
        ? 'صاحبك (أونلاين)'
        : (state.gameMode === 'pvp'
            ? 'لاعب 2'
            : (state.gameMode === 'analysis'
                ? 'تحليل حر (الأسود)'
                : (selBot ? `${selBot.avatar} ${selBot.name} (${selBot.elo})` : `البوت (Elo ${state.aiRating})`)));
      const topName = (topIsWhite === (aiColor === 'w'))
        ? oppLabel
        : `${state.playerName || 'أنت'} (${state.playerColor === 'w' ? 'الأبيض' : 'الأسود'})`;
      const bottomName = (topIsWhite === (aiColor === 'w'))
        ? `${state.playerName || 'أنت'} (${state.playerColor === 'w' ? 'الأبيض' : 'الأسود'})`
        : oppLabel;
      $('topPlayerName').textContent = topName;
      $('bottomPlayerName').textContent = bottomName;
      if ($('topPlayerFlag')) $('topPlayerFlag').textContent = (state.gameMode === 'ai' && selBot) ? (selBot.flag || '') : '';
      if ($('topAvatar') && state.gameMode === 'ai' && selBot) $('topAvatar').textContent = selBot.avatar;
      if ($('bottomAvatar')) $('bottomAvatar').textContent = state.playerAvatar || '👤';
      updateProfileUI();
      updateBotSpeech();
    } else if (state.view === 'lessons') {
      $('topPlayerName').textContent = 'رقعة التدريب (تعلّم من الصفر)';
      $('bottomPlayerName').textContent = state.playerName || 'أنت (الأبيض)';
    } else if (state.view === 'openings') {
      $('topPlayerName').textContent = '📖 تدريب الافتتاحيات بالتجربة';
      $('bottomPlayerName').textContent = state.playerName || 'أنت (الأبيض)';
    } else if (state.view === 'traps') {
      $('topPlayerName').textContent = '🪤 تدريب الفخاخ بالتجربة';
      $('bottomPlayerName').textContent = state.playerName || 'أنت (الأبيض)';
    } else if (state.view === 'puzzles') {
      $('topPlayerName').textContent = 'تحدي الألغاز التكتيكية';
      $('bottomPlayerName').textContent = state.playerName || 'أنت (الأبيض)';
    } else if (state.view === 'mods') {
      $('topPlayerName').textContent = '🛠️ تجربة المودات المخصصة';
      $('bottomPlayerName').textContent = state.playerName || 'أنت (الأبيض)';
    } else {
      $('topPlayerName').textContent = 'اختبار تحديد المستوى';
      $('bottomPlayerName').textContent = state.playerName || 'أنت (الأبيض)';
    }

    $('topCaptured').textContent = topIsWhite ? fmt(caps.w, 'b') : fmt(caps.b, 'w');
    $('bottomCaptured').textContent = topIsWhite ? fmt(caps.b, 'w') : fmt(caps.w, 'b');

    // Show Material Advantage (+1, +3, +5, +9) like Chess.com!
    const matVal = { p: 1, n: 3, b: 3, r: 5, q: 9 };
    const sumMat = arr => arr.reduce((a, t) => a + (matVal[t] || 0), 0);
    const wMat = sumMat(caps.w);
    const bMat = sumMat(caps.b);
    const diff = wMat - bMat;
    if (diff !== 0) {
      const wLead = diff > 0;
      const badgeHtml = ` <span class="mat-diff">+${Math.abs(diff)}</span>`;
      if (topIsWhite === wLead) $('topCaptured').insertAdjacentHTML('beforeend', badgeHtml);
      else $('bottomCaptured').insertAdjacentHTML('beforeend', badgeHtml);
    }

    const turnColor = state.game.turn;
    const turnText = state.game.getStatus().over
      ? 'انتهت'
      : (turnColor === 'w' ? 'دور الأبيض' : 'دور الأسود');
    $('topTurnBadge').textContent = (topIsWhite === (turnColor === 'w')) ? turnText : '';
  }

  let _bannerTimer = null;
  function showBanner(msg, borderColor = '#22c55e', autoHideMs = 3500) {
    const el = $('boardBanner');
    if (!el) return;
    if (_bannerTimer) { clearTimeout(_bannerTimer); _bannerTimer = null; }
    el.textContent = msg;
    el.title = 'اضغط لإغلاق التنبيه';
    el.style.borderColor = borderColor;
    el.classList.remove('hidden');
    if (autoHideMs > 0) {
      _bannerTimer = setTimeout(() => {
        el.classList.add('hidden');
        _bannerTimer = null;
      }, autoHideMs);
    }
  }

  function hideBanner() {
    if (_bannerTimer) { clearTimeout(_bannerTimer); _bannerTimer = null; }
    const el = $('boardBanner');
    if (el) el.classList.add('hidden');
  }

  // ========= PREMOVE HELPERS (Chess.com style queue!) =========
  function isWaitingForOpponentTurn() {
    if (state.view !== 'play') return false;
    if (state.reviewIdx !== null || state.clockOver || state.game.getStatus().over) return false;
    if (state.gameMode === 'ai') {
      return state.aiThinking || state.game.turn !== state.playerColor;
    }
    if (state.gameMode === 'online') {
      return state.onlineConnected && state.game.turn !== state.playerColor;
    }
    return false;
  }

  function getVirtualPremoveBoard() {
    // Copy current board and simulate all queued premoves so unlimited chaining works!
    const vb = state.game.board.map(row => row.map(cell => cell ? { ...cell } : null));
    for (const pm of (state.premoves || [])) {
      const p = vb[pm.fromR]?.[pm.fromC];
      if (!p) continue;
      vb[pm.fromR][pm.fromC] = null;
      vb[pm.toR][pm.toC] = p;
    }
    return vb;
  }

  function queuePremove(fromR, fromC, toR, toC, promo = 'q') {
    if (fromR === toR && fromC === toC) return;
    // Unlimited premove queue (supports chaining 1, 2, 3, 10+ moves in a row!)
    state.premoves.push({ fromR, fromC, toR, toC, promo });
    state.selected = null;
    state.legalTargets = [];
    if ($('gameStatusTag')) $('gameStatusTag').textContent = `⚡ بريموف جاهز: ${state.premoves.length}`;
    playSound('book');
    renderBoard();
  }

  function clearPremoves() {
    if (!state.premoves.length) return;
    state.premoves = [];
    if ($('gameStatusTag') && isWaitingForOpponentTurn()) $('gameStatusTag').textContent = 'في انتظار الخصم...';
    renderBoard();
  }

  function tryExecuteQueuedPremove() {
    if (!state.premoves || !state.premoves.length) return;
    if (state.game.getStatus().over) { state.premoves = []; return; }
    if (state.game.turn !== state.playerColor) return;

    const pm = state.premoves.shift();
    const legalPm = state.game.getLegalMovesFrom(pm.fromR, pm.fromC)
      .find(x => x.toR === pm.toR && x.toC === pm.toC);
    if (legalPm) {
      setTimeout(() => {
        if (state.game.turn === state.playerColor && !state.game.getStatus().over) {
          handlePlayMove(pm.fromR, pm.fromC, pm.toR, pm.toC, legalPm.promo ? (pm.promo || 'q') : null);
        }
      }, 65);
    } else {
      // Illegal premove clears the whole queue just like Chess.com
      state.premoves = [];
      renderBoard();
    }
  }

  // Click handling on board (with Chess.com Premove support during AI & Online opponent turn!)
  function handleSquareClick(r, c) {
    if (state.arrowMode) return;
    if (state.view === 'play' && state.reviewIdx !== null) return;
    if (state.clockOver) return;
    if (state.game.getStatus().over) return;

    if (isWaitingForOpponentTurn()) {
      const vBoard = getVirtualPremoveBoard();
      const pc = vBoard[r]?.[c];
      if (state.selected) {
        if (state.selected.r === r && state.selected.c === c) {
          state.selected = null;
          clearPremoves();
        } else {
          queuePremove(state.selected.r, state.selected.c, r, c, 'q');
        }
        return;
      }
      if (pc && pc.color === state.playerColor) {
        state.selected = { r, c };
        state.legalTargets = [];
        renderBoard();
      } else {
        clearPremoves();
      }
      return;
    }

    if (state.aiThinking) return;
    if (state.view === 'play' && state.gameMode === 'ai' && state.game.turn !== state.playerColor) return;
    if (state.view === 'play' && state.gameMode === 'online' && (!state.onlineConnected || state.game.turn !== state.playerColor)) return;
    if (state.view === 'lessons' && state.lessonDoneStep) return;
    if (state.view === 'puzzles' && state.puzzleDoneCurrent) return;
    if (state.view === 'placement' && (!state.placementActive || state.placementAnswered)) return;

    const clickedPiece = state.game.board[r][c];

    if (state.selected) {
      const targetMoves = state.legalTargets.filter(m => m.toR === r && m.toC === c);
      if (targetMoves.length > 0) {
        if (targetMoves[0].promo) {
          openPromotionModal(state.selected.r, state.selected.c, r, c, targetMoves[0].color);
          return;
        }
        executeUserMove(state.selected.r, state.selected.c, r, c, null);
        return;
      }
    }

    if (clickedPiece && clickedPiece.color === state.game.turn) {
      state.selected = { r, c };
      state.legalTargets = state.game.getLegalMovesFrom(r, c);
    } else {
      state.selected = null;
      state.legalTargets = [];
    }
    renderBoard();
  }

  function openPromotionModal(fromR, fromC, toR, toC, color) {
    state.pendingPromo = { fromR, fromC, toR, toC };
    const box = $('promoChoices');
    box.innerHTML = '';
    const opts = [
      { t: 'q', n: 'وزير' },
      { t: 'r', n: 'قلعة' },
      { t: 'b', n: 'فيل' },
      { t: 'n', n: 'حصان' }
    ];
    for (const o of opts) {
      const btn = document.createElement('button');
      btn.className = 'promo-btn';
      btn.innerHTML = `${getPieceSvg(o.t, color)}<span>${o.n}</span>`;
      btn.addEventListener('click', () => {
        $('promotionModal').classList.add('hidden');
        const pp = state.pendingPromo;
        state.pendingPromo = null;
        executeUserMove(pp.fromR, pp.fromC, pp.toR, pp.toC, o.t);
      });
      box.appendChild(btn);
    }
    $('promotionModal').classList.remove('hidden');
  }

  function executeUserMove(fromR, fromC, toR, toC, promo) {
    state.selected = null;
    state.legalTargets = [];

    // Clear manual arrows when user makes a real move
    state.userArrows = [];
    state.userHighlights = {};
    state.arrowPreview = null;

    if (state.view === 'play') {
      // Allow "What-If" free move check during game end or normal play
      handlePlayMove(fromR, fromC, toR, toC, promo);
    } else if (state.view === 'lessons' || state.view === 'openings' || state.view === 'traps') {
      handleLessonMove(fromR, fromC, toR, toC, promo);
    } else if (state.view === 'puzzles') {
      handlePuzzleMove(fromR, fromC, toR, toC, promo);
    } else if (state.view === 'placement') {
      handlePlacementMove(fromR, fromC, toR, toC, promo);
    }
  }

  // ========= CHESS CLOCK =========
  function stopClock() {
    if (state.clockTimer) {
      clearInterval(state.clockTimer);
      state.clockTimer = null;
    }
  }

  function formatClock(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${String(rem).padStart(2, '0')}`;
  }

  function updateClockUI() {
    const topEl = $('topClock');
    const botEl = $('bottomClock');
    if (!topEl || !botEl) return;
    const show = state.view === 'play' && state.timeControl !== '0';
    topEl.classList.toggle('hidden', !show);
    botEl.classList.toggle('hidden', !show);
    if (!show) return;

    const topIsWhite = state.flipped;
    const topTime = topIsWhite ? state.clockW : state.clockB;
    const botTime = topIsWhite ? state.clockB : state.clockW;
    topEl.textContent = formatClock(topTime);
    botEl.textContent = formatClock(botTime);

    const turnW = state.game.turn === 'w';
    const running = !state.clockOver && !state.game.getStatus().over && state.reviewIdx === null;
    topEl.classList.toggle('active-clock', running && (topIsWhite === turnW));
    botEl.classList.toggle('active-clock', running && (topIsWhite !== turnW));
    topEl.classList.toggle('low-time', topTime <= 20 && topTime > 0);
    botEl.classList.toggle('low-time', botTime <= 20 && botTime > 0);
  }

  function startClockTick() {
    stopClock();
    if (state.timeControl === '0' || state.view !== 'play') return;
    state.clockTimer = setInterval(() => {
      if (state.view !== 'play' || state.clockOver || state.game.getStatus().over || state.moveRecords.length === 0) {
        updateClockUI();
        return;
      }
      if (state.game.turn === 'w') state.clockW -= 0.1;
      else state.clockB -= 0.1;

      if (state.clockW <= 0 || state.clockB <= 0) {
        state.clockW = Math.max(0, state.clockW);
        state.clockB = Math.max(0, state.clockB);
        state.clockOver = true;
        stopClock();
        const winnerColor = state.clockW <= 0 ? 'b' : 'w';
        const winner = winnerColor === 'w' ? 'الأبيض' : 'الأسود';
        // FIDE Article 6.9: Timeout against opponent without mating material is a DRAW!
        if (!state.game.hasMatingMaterial(winnerColor)) {
          showBanner(`🤝 انتهى الوقت، لكن لا يملك ${winner} قطعاً كافية للمات — تعادل (قاعدة FIDE)!`, '#f59e0b');
          playSound('book');
        } else {
          showBanner(`⏰ انتهى الوقت! فاز ${winner}!`, '#ef4444');
          playSound('blunder');
        }
      }
      updateClockUI();
    }, 100);
  }

  // ========= PLAY MODE =========
  function startNewGame() {
    stopClock();
    state.game = new ChessGame(START_FEN);
    state.gameMode = $('gameModeSelect') ? $('gameModeSelect').value : 'ai';
    state.timeControl = $('timeControlSelect') ? $('timeControlSelect').value : '0';
    state.clockOver = false;
    state.onlineGameEnded = false;
    state.pendingOnlineReq = '';
    if ($('onlineReqBox')) $('onlineReqBox').classList.add('hidden');
    if (state.timeControl !== '0') {
      const [base, inc] = state.timeControl.split('+').map(Number);
      state.clockW = base;
      state.clockB = base;
      state.clockInc = inc || 0;
    } else {
      state.clockW = 0; state.clockB = 0; state.clockInc = 0;
    }
    state.playerColor = (state.gameMode === 'pvp' || state.gameMode === 'analysis')
      ? 'w'
      : (state.gameMode === 'online' && state.onlineConnected ? state.playerColor : $('playerColorSelect').value);
    state.aiLevel = parseInt($('aiLevelSelect').value, 10);
    state.flipped = (state.gameMode === 'ai' || state.gameMode === 'online') && state.playerColor === 'b';
    if ($('aiLevelField')) $('aiLevelField').classList.toggle('hidden', state.gameMode !== 'ai');
    if ($('playerColorField')) $('playerColorField').classList.toggle('hidden', state.gameMode === 'pvp' || state.gameMode === 'analysis');
    if ($('onlinePanelCard')) $('onlinePanelCard').classList.toggle('hidden', state.gameMode !== 'online');
    if (state.gameMode === 'analysis') {
      state.timeControl = '0';
      if ($('timeControlSelect')) $('timeControlSelect').value = '0';
      state.engineEnabled = true;
    }

    state.selected = null;
    state.legalTargets = [];
    state.lastMove = null;
    state.lastAnalysis = null;
    state.aiThinking = false;
    state.premoves = [];
    state.moveRecords = [];
    state.reviewIdx = null;
    state.playerCounts = { brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, book: 0, tricky: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0 };
    if ($('endGameReviewCard')) $('endGameReviewCard').classList.add('hidden');
    updateBotSpeech('start');
    state.playerAccList = [];
    state.arrows = [];
    state.userArrows = [];
    state.userHighlights = {};
    state.badgeOverlay = null;
    hideBanner();

    $('coachClassBadge').className = 'class-badge neutral';
    $('coachClassBadge').textContent = 'ابدأ اللعب';
    $('coachMoveLine').textContent = state.gameMode === 'pvp'
      ? 'وضع لاعبين على نفس الجهاز! الأبيض يبدأ أولاً، والمدرب سيحلل نقلاتكم.'
      : (state.gameMode === 'analysis'
          ? '🔬 وضع التحليل الحر! حرّك الأبيض والأسود بحرية مع Stockfish 10 لدراسة أي فكرة.'
          : 'اختر قطعة لتحركها، وسأحلل كل نقلة فوراً وأخبرك نوعها وسببها!');
    $('coachExplanation').textContent = 'نصيحة البداية: افتح ببيدق الوسط (e4 أو d4)، ثم طوّر الحصانين والفيلين، ثم بيّت الملك لحمايته.';
    $('coachBestBox').classList.add('hidden');
    $('gameStatusTag').textContent = 'المباراة جارية';
    if ($('reviewStatusText')) $('reviewStatusText').textContent = '';

    updateStatsUI();
    updateOpeningBadge();
    applyAssistantVisibility();
    renderMoveHistory();
    renderEvalGraph();
    if (window.__renderReviewPage) window.__renderReviewPage();
    renderBoard();
    updateEnginePanel();
    updateClockUI();
    startClockTick();

    if (state.gameMode === 'ai' && state.playerColor === 'b') {
      triggerAIMove();
    }
  }

  function handlePlayMove(fromR, fromC, toR, toC, promo) {
    const gameBefore = state.game.clone();
    const prevHistoryKey = state.game.history.map(h => h.move.uci).join(' ');

    const move = state.game.makeMove(fromR, fromC, toR, toC, promo || 'q');
    if (!move) return;

    const gameAfter = state.game.clone();
    state.lastMove = move;
    state.arrows = [];
    state.badgeOverlay = null;
    state.reviewIdx = null;
    if ($('reviewStatusText')) $('reviewStatusText').textContent = '';

    // 1) Instant visual + sound feedback (zero input lag!)
    animatePieceSlide(move);
    if (state.timeControl !== '0' && state.clockInc > 0) {
      if (move.color === 'w') state.clockW += state.clockInc;
      else state.clockB += state.clockInc;
    }
    if (move.isCheck) playSound('check');
    else if (move.castle) playSound('castle');
    else if (move.captured) playSound('capture');
    else playSound('move');

    const recIdx = state.moveRecords.length;
    state.moveRecords.push({
      move,
      analysis: null,
      color: move.color,
      fenAfter: gameAfter.fen(),
      evalWhite: evaluateBoard(gameAfter)
    });

    updateOpeningBadge();
    renderMoveHistory();
    renderBoard();
    updateClockUI();

    const gameOverNow = checkGameEnd();
    if (gameOverNow) stopClock();

    // 2) Run analysis asynchronously on next frame so the move feels instantaneous
    // Fair Play: never calculate/show move classification, coach commentary, or arrows in live Online games!
    if (isOnlineFairPlayLocked()) {
      if (gameOverNow) applyAssistantVisibility();
    } else {
      setTimeout(() => {
        if (state.moveRecords[recIdx]?.move !== move) return;
        const analysis = classifyMove(gameBefore, move, gameAfter, prevHistoryKey);
        state.lastAnalysis = analysis;
        state.moveRecords[recIdx].analysis = analysis;
        state.moveRecords[recIdx].evalWhite = analysis.evalAfterWhite;

        state.playerCounts[analysis.cls.key]++;
        const moveAcc = analysis.cls.key === 'book' ? 100 : accuracyFromCpLoss(analysis.cpLoss);
        state.playerAccList.push(moveAcc);

        if (!isOnlineFairPlayLocked() && (state.showMoveEval || state.showBrilliantOnly)) {
          const isBrilliant = analysis.cls.key === 'brilliant';
          const showThisMove = state.showMoveEval || isBrilliant;
          if (showThisMove) {
            state.badgeOverlay = {
              sq: move.to,
              key: move.isCheckmate ? 'checkmate' : analysis.cls.key,
              symbol: move.isCheckmate ? '#' : analysis.cls.symbol,
              color: move.isCheckmate ? '#e11d48' : analysis.cls.color
            };
          } else {
            state.badgeOverlay = null;
          }
          if (move.isCheckmate) {
            playSound('checkmate');
          } else if (move.promo) {
            playSound('promotion');
          } else if (showThisMove && (analysis.cls.key === 'blunder' || analysis.cls.key === 'mistake' || analysis.cls.key === 'miss')) {
            state.arrows.push({ from: move.from, to: move.to, color: analysis.cls.color });
            if (analysis.bestMove) {
              state.arrows.push({ from: rcToSq(analysis.bestMove.fromR, analysis.bestMove.fromC), to: rcToSq(analysis.bestMove.toR, analysis.bestMove.toC), color: '#22c55e' });
            }
            playSound(analysis.cls.key);
          } else if (isBrilliant || (showThisMove && analysis.cls.key === 'great')) {
            state.arrows.push({ from: move.from, to: move.to, color: analysis.cls.color });
            playSound(analysis.cls.key);
            addXp(isBrilliant ? 20 : 10);
            if (isBrilliant) updateBotSpeech('brilliant');
          } else if (showThisMove && analysis.cls.key === 'tricky') {
            state.arrows.push({ from: move.from, to: move.to, color: '#a855f7' });
            if (analysis.trapInfo && analysis.trapInfo.trapUci && analysis.trapInfo.trapUci.length >= 4) {
              state.arrows.push({ from: analysis.trapInfo.trapUci.slice(0, 2), to: analysis.trapInfo.trapUci.slice(2, 4), color: '#c084fc' });
            }
            playSound('tricky');
            addXp(12);
            updateBotSpeech('tricky');
          } else if (showThisMove) {
            playSound(analysis.cls.key);
            if (analysis.cls.key === 'blunder') updateBotSpeech('blunder');
            else if (analysis.cls.key === 'miss') updateBotSpeech('miss');
            else if (move.isCheck) updateBotSpeech('check');
            else if (move.captured) updateBotSpeech('capture');
            else if (BOT_SPEECH_LINES[analysis.cls.key]) updateBotSpeech(analysis.cls.key);
          } else if (analysis.cls.key === 'great') {
            addXp(10);
          }
          if (showThisMove) updateCoachCard(move, analysis);
        }

        updateStatsUI();
        renderMoveHistory();
        renderEvalGraph();
        renderArrows();
        renderBadgeOverlay();
        updateEvalBar(analysis.evalAfterWhite);

        if (gameOverNow) return;

        if (state.gameMode === 'ai') {
          triggerAIMove();
        } else {
          setTimeout(() => updateEnginePanel(), 20);
        }
      }, 16);
    }

    // Send move instantly to friend in Online mode
    if (state.gameMode === 'online' && state.onlineConnected && state.onlineConn) {
      try {
        state.onlineConn.send({ type: 'move', fromR, fromC, toR, toC, promo: promo || 'q' });
      } catch (_) {}
    }
  }

  function updateCoachCard(move, analysis) {
    const badge = $('coachClassBadge');
    badge.className = `class-badge ${analysis.cls.key}`;
    badge.textContent = `${analysis.cls.symbol} ${analysis.cls.labelAr}`;

    const styledExplanation = getCoachCommentary(state.coachId, analysis.cls.key, analysis.explanationAr);
    const pName = PIECE_NAME_AR[move.piece];
    $('coachMoveLine').textContent = `نقلتك: ${move.san} (${pName} إلى ${move.to}) — التصنيف: ${analysis.cls.labelAr}`;
    $('coachExplanation').textContent = styledExplanation;
    const spokenText = state.voiceLang === 'en'
      ? getCoachSpeechEn(state.coachId, analysis.cls.key, analysis.bestSan, move)
      : styledExplanation;
    if (state.voiceLang === 'en' && !state.voiceName) {
      const clipKey = move.isCheckmate ? 'checkmate' : analysis.cls.key;
      playOfflineClip(state.coachId, clipKey, spokenText, false);
    } else {
      speakCoach(spokenText, false, state.voiceLang);
    }

    const showBest = analysis.bestMove &&
      analysis.bestMove.uci !== move.uci &&
      ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(analysis.cls.key);
    if (showBest) {
      $('coachBestMoveText').textContent = analysis.bestSan || '';
      $('coachBestBox').classList.remove('hidden');
    } else {
      $('coachBestBox').classList.add('hidden');
    }
  }

  function triggerAIMove() {
    if (state.game.getStatus().over) return;
    state.aiThinking = true;
    $('gameStatusTag').textContent = 'المدرب يفكر...';

    setTimeout(() => {
      const gameBeforeAI = state.game.clone();
      const prevHistAI = state.game.history.map(h => h.move.uci).join(' ');
      const finishAIMove = (chosenMove) => {
        state.aiThinking = false;
        if (!chosenMove) {
          checkGameEnd();
          return;
        }
        const executed = state.game.makeMoveObj(chosenMove);
        const gameAfterAI = state.game.clone();
        animatePieceSlide(executed);

        if (state.timeControl !== '0' && state.clockInc > 0) {
          if (executed.color === 'w') state.clockW += state.clockInc;
          else state.clockB += state.clockInc;
        }
        state.lastMove = executed;
        const evalW = evaluateBoard(state.game);
        const aiRecIdx = state.moveRecords.length;
        state.moveRecords.push({
          move: executed,
          analysis: null,
          color: executed.color,
          fenAfter: gameAfterAI.fen(),
          evalWhite: evalW
        });
        if (executed.isCheck) playSound('check');
        else if (executed.castle) playSound('castle');
        else if (executed.captured) playSound('capture');
        else playSound('move');

        $('gameStatusTag').textContent = 'دورك الآن';
        updateOpeningBadge();
        renderMoveHistory();
        renderEvalGraph();
        renderBoard();
        if (state.showThreats) renderThreats(false);
        updateClockUI();
        const overNow = checkGameEnd();
        if (overNow) stopClock();

        setTimeout(() => {
          if (state.moveRecords[aiRecIdx]?.move !== executed) return;
          const aiAnalysis = classifyMove(gameBeforeAI, executed, gameAfterAI, prevHistAI);
          state.moveRecords[aiRecIdx].analysis = aiAnalysis;
          state.moveRecords[aiRecIdx].evalWhite = aiAnalysis.evalAfterWhite;

          if (state.lastMove === executed && !isOnlineFairPlayLocked() && (state.showMoveEval || state.showBrilliantOnly)) {
            const isAiBrilliant = aiAnalysis.cls.key === 'brilliant';
            const showAiMove = state.showMoveEval || isAiBrilliant;
            if (showAiMove) {
              state.badgeOverlay = {
                sq: executed.to,
                key: aiAnalysis.cls.key,
                symbol: aiAnalysis.cls.symbol,
                color: aiAnalysis.cls.color
              };
              if (aiAnalysis.cls.key === 'blunder' || aiAnalysis.cls.key === 'mistake' || aiAnalysis.cls.key === 'miss') {
                state.arrows = [{ from: executed.from, to: executed.to, color: aiAnalysis.cls.color }];
                if (aiAnalysis.bestMove) {
                  state.arrows.push({ from: rcToSq(aiAnalysis.bestMove.fromR, aiAnalysis.bestMove.fromC), to: rcToSq(aiAnalysis.bestMove.toR, aiAnalysis.bestMove.toC), color: '#22c55e' });
                }
              }
              $('gameStatusTag').textContent = `الخصم: ${aiAnalysis.cls.symbol} ${aiAnalysis.cls.labelAr}`;
            } else {
              state.badgeOverlay = null;
            }
            renderBadgeOverlay();
            renderArrows();
          }
          if (executed.isCheckmate) playSound('checkmate');
          else if ((state.showMoveEval && ['great', 'tricky', 'blunder', 'mistake', 'miss'].includes(aiAnalysis.cls.key)) || aiAnalysis.cls.key === 'brilliant') {
            playSound(aiAnalysis.cls.key);
          }
          updateStatsUI();
          renderMoveHistory();
          renderEvalGraph();
          updateEvalBar(aiAnalysis.evalAfterWhite);
          if (!overNow) setTimeout(() => {
            updateEnginePanel();
            if (state.showBrilliantOnly && state.game.turn === state.playerColor) {
              highlightAvailableBrilliantMove(false);
            }
          }, 25);
        }, 20);

        if (!overNow) {
          tryExecuteQueuedPremove();
        }
      };

      // Use real Stockfish 10 when selected & available, otherwise fall back cleanly to built-in JS engine!
      if (state.engineKind === 'stockfish' && window.StockfishBridge && window.StockfishBridge.isAvailable()) {
        const fenNow = state.game.fen();
        window.StockfishBridge.getBestMove(fenNow, state.aiRating || 800, (bestUci) => {
          if (bestUci && bestUci.length >= 4) {
            const f = sqToRc(bestUci.slice(0, 2)), t = sqToRc(bestUci.slice(2, 4));
            const legal = state.game.getLegalMovesFrom(f.r, f.c)
              .find(x => x.toR === t.r && x.toC === t.c && (!x.promo || x.promo === (bestUci[4] || 'q')));
            if (legal) { finishAIMove(legal); return; }
          }
          finishAIMove(chooseAIMove(state.game, state.aiRating || 800));
        });
      } else {
        finishAIMove(chooseAIMove(state.game, state.aiRating || 800));
      }
    }, 440);
  }

  function checkGameEnd() {
    const st = state.game.getStatus();
    if (!st.over) {
      // Live FIDE draw warnings before the game ends!
      if (state.view === 'play') {
        if (st.repetitions === 2) {
          showBanner('⚠️ تحذير: تكرر نفس الموقف مرتين (2/3) — إذا تكرر مرة ثالثة تُحسب تعادل!', '#f59e0b', 3500);
        } else if (st.halfmove >= 80) {
          const movesNoPawn = Math.floor(st.halfmove / 2);
          showBanner(`⏳ قاعدة الـ 50 نقلة بدون أكل أو حركة بيدق: ${movesNoPawn}/50`, '#f59e0b', 3500);
        }
      }
      return false;
    }
    $('gameStatusTag').textContent = 'انتهت المباراة';
    if (state.gameMode === 'online') state.onlineGameEnded = true;
    let resultLabel = 'تعادل';
    if (st.type === 'checkmate') {
      const userWon = st.winner === state.playerColor;
      resultLabel = userWon ? 'فوز' : 'خسارة';
      showBanner(userWon ? '🏆 مبروك! كش مات — أنت الفائز!' : '😔 كش مات! حاول مرة أخرى وتعلّم من أخطائك.', userWon ? '#22c55e' : '#ef4444', 0);
      if (userWon) { playSound('brilliant'); addXp(40); }
    } else if (st.type === 'stalemate') {
      resultLabel = 'تعادل (خنق الملك)';
      showBanner('🤝 تعادل — خنق الملك (Stalemate)! لا توجد نقلة قانونية بدون كش.', '#f59e0b');
    } else if (st.type === 'repetition') {
      resultLabel = 'تعادل (تكرار 3 مرات)';
      showBanner('🤝 تعادل — تكرار نفس الموقف 3 مرات (Threefold Repetition)!', '#f59e0b');
    } else if (st.type === 'fifty' || st.type === 'seventyfive') {
      resultLabel = 'تعادل (50 نقلة)';
      showBanner('🤝 تعادل — قاعدة الـ 50 نقلة بدون أكل قطعة أو حركة بيدق!', '#f59e0b');
    } else if (st.type === 'insufficient') {
      resultLabel = 'تعادل (نقص قطع)';
      showBanner('🤝 تعادل — عدم كفاية القطع لتنفيذ كش مات (Insufficient Material)!', '#f59e0b');
    } else {
      showBanner('🤝 انتهت المباراة بالتعادل!', '#f59e0b');
    }
    archiveCurrentGame(resultLabel);
    if (state.gameMode === 'ai') {
      const resKey = st.type === 'checkmate' ? (st.winner === state.playerColor ? 'win' : 'loss') : 'draw';
      updateModeElo(resKey, state.aiRating);
      updateBotSpeech(resKey === 'loss' ? 'lose' : resKey);
    }
    if ($('endGameReviewCard')) {
      $('endGameReviewCard').classList.remove('hidden');
      if ($('endGameMiniStats')) {
        const c = state.playerCounts;
        $('endGameMiniStats').innerHTML = `
          <span style="color:#14b8a6">!! ${c.brilliant || 0}</span>
          <span style="color:#3b82f6">! ${c.great || 0}</span>
          <span style="color:#a855f7">🪤 ${c.tricky || 0}</span>
          <span style="color:#f43f5e">✕ ${c.miss || 0}</span>
          <span style="color:#ef4444">?? ${c.blunder || 0}</span>
        `;
      }
    }
    updateRetryMistakesUI();
    applyAssistantVisibility();
    updateEnginePanel();
    setTimeout(() => {
      if (state.view === 'play' && state.game.getStatus().over && state.moveRecords.length > 0) {
        openSummaryModal();
      }
    }, 650);
    return true;
  }

  // ========= SLIDING ANIMATION, DAILY GOAL, ARCHIVE, RETRY MISTAKES =========
  function animatePieceSlide(move) {
    if (!state.moveAnim) return;
    try {
      const container = document.querySelector('.board-container');
      if (!container || !move) return;
      const vr1 = state.flipped ? 7 - move.fromR : move.fromR;
      const vc1 = state.flipped ? 7 - move.fromC : move.fromC;
      const vr2 = state.flipped ? 7 - move.toR : move.toR;
      const vc2 = state.flipped ? 7 - move.toC : move.toC;
      const ov = document.createElement('div');
      ov.className = 'slide-piece-overlay';
      ov.style.left = `${vc1 * 12.5}%`;
      ov.style.top = `${vr1 * 12.5}%`;
      ov.innerHTML = getPieceSvg(move.piece, move.color);
      container.appendChild(ov);
      requestAnimationFrame(() => {
        ov.style.transform = `translate(${(vc2 - vc1) * 100}%, ${(vr2 - vr1) * 100}%)`;
      });
      setTimeout(() => ov.remove(), 180);
    } catch (_) {}
  }

  function recordDailyProgress() {
    const today = getTodayKey();
    if (state.dailyDate !== today) {
      state.dailyDate = today;
      state.dailyDone = 0;
      state.streak = (state.streak || 0) + 1;
    }
    state.dailyDone = (state.dailyDone || 0) + 1;
    updateDailyGoalUI();
    saveProgress();
  }

  function updateDailyGoalUI() {
    const el = $('dailyGoalText');
    if (el) el.textContent = `${state.dailyDone}/3 • ${state.streak}d`;
  }

  function archiveCurrentGame(resultLabel) {
    if (!state.moveRecords.length) return;
    const avg = state.playerAccList.length
      ? Math.round(state.playerAccList.reduce((a, b) => a + b, 0) / state.playerAccList.length)
      : 0;
    const archive = loadArchive();
    archive.unshift({
      id: 'g_' + Date.now(),
      date: new Date().toLocaleDateString('ar-EG'),
      result: resultLabel,
      accuracy: avg,
      opening: state.openingName || 'مباراة حرة',
      moves: state.moveRecords.length,
      records: state.moveRecords.map(r => ({
        move: r.move,
        color: r.color,
        fenAfter: r.fenAfter,
        evalWhite: r.evalWhite,
        analysis: r.analysis ? {
          cls: r.analysis.cls,
          cpLoss: r.analysis.cpLoss,
          evalAfterWhite: r.analysis.evalAfterWhite,
          bestMove: r.analysis.bestMove,
          bestSan: r.analysis.bestSan,
          explanationAr: r.analysis.explanationAr
        } : null
      }))
    });
    saveArchive(archive);
  }

  function renderArchiveModal() {
    const list = $('archiveList');
    if (!list) return;
    const archive = loadArchive();
    if (!archive.length) {
      list.innerHTML = '<div class="empty-hint">لا توجد مباريات محفوظة بعد. العب مباراة وستُحفظ هنا تلقائياً!</div>';
      return;
    }
    list.innerHTML = '';
    archive.forEach(g => {
      const row = document.createElement('div');
      row.className = 'mod-item';
      row.innerHTML = `
        <div>
          <div class="item-title">${g.result} — ${g.opening} (${g.accuracy}%)</div>
          <div class="item-sub">${g.date} • ${g.moves} نقلة</div>
        </div>
        <button class="btn-tiny">مراجعة</button>
      `;
      row.querySelector('button').addEventListener('click', () => {
        $('archiveModal').classList.add('hidden');
        switchView('play');
        stopClock();
        state.moveRecords = g.records || [];
        state.game = new ChessGame(state.moveRecords[state.moveRecords.length - 1]?.fenAfter || START_FEN);
        renderEvalGraph();
        jumpToReview(0);
        updateRetryMistakesUI();
      });
      list.appendChild(row);
    });
  }

  function updateRetryMistakesUI() {
    const mistakes = state.moveRecords
      .map((r, i) => ({ r, i }))
      .filter(x => x.r.analysis && ['blunder', 'mistake'].includes(x.r.analysis.cls.key));
    state.retryMistakesList = mistakes.map(x => x.i);
    const row = $('retryMistakesRow');
    const btn = $('btnRetryMistakes');
    if (row && btn) {
      row.classList.toggle('hidden', mistakes.length === 0);
      btn.textContent = `🔧 صحح غلطاتك في المباراة (${mistakes.length})`;
    }
  }

  function startRetryMistakes() {
    if (!state.retryMistakesList.length) return;
    const idx = state.retryMistakesList[state.retryMistakesPos % state.retryMistakesList.length];
    state.retryMistakesPos++;
    jumpToReview(idx);
    showBanner('🔧 شوف السهم الأخضر — دي كانت النقلة الصح بدل الغلطة!', '#f97316');
  }

  function performSingleUndo(count = 1) {
    for (let i = 0; i < count; i++) {
      if (state.game.history.length === 0) break;
      state.game.undoMove();
      const rec = state.moveRecords.pop();
      if (rec && rec.analysis && rec.color === state.playerColor) {
        const k = rec.analysis.cls.key;
        if (state.playerCounts[k] > 0) state.playerCounts[k]--;
        state.playerAccList.pop();
      }
    }
    state.selected = null;
    state.legalTargets = [];
    state.arrows = [];
    state.badgeOverlay = null;
    state.premoves = [];
    state.lastMove = state.game.history.length ? state.game.history[state.game.history.length - 1].move : null;
    hideBanner();
    updateStatsUI();
    updateOpeningBadge();
    renderMoveHistory();
    renderEvalGraph();
    if (window.__renderReviewPage) window.__renderReviewPage();
    renderBoard();
    updateEnginePanel();
  }

  function undoLastTurn() {
    if (state.view !== 'play' || state.aiThinking) return;
    if (state.game.history.length === 0) return;

    // Online mode: Undo requires opponent's approval!
    if (state.gameMode === 'online' && state.onlineConnected && state.onlineConn && !state.onlineGameEnded) {
      state.onlineConn.send({ type: 'takeback_req' });
      showBanner('⏳ تم إرسال طلب التراجع لصاحبك... في انتظار موافقته.', '#f59e0b');
      return;
    }

    // Undo 1 single move (half-move / ply) at a time like Chess.com — without forcing a full turn back!
    performSingleUndo(1);
    state.lastMove = state.game.history.length ? state.game.history[state.game.history.length - 1].move : null;
    state.reviewIdx = null;
    state.arrows = [];
    state.badgeOverlay = null;
    hideBanner();
    $('coachBestBox').classList.add('hidden');
    $('coachClassBadge').className = 'class-badge neutral';
    $('coachClassBadge').textContent = 'تم التراجع (نقلة)';
    $('coachMoveLine').textContent = (state.gameMode === 'ai' && state.game.turn !== state.playerColor)
      ? 'تم التراجع عن نقلة واحدة — اضغط تراجع مرة أخرى للرجوع لنقلتك.'
      : 'تم التراجع عن نقلة واحدة — جرّب نقلة أفضل الآن!';
    updateStatsUI();
    renderMoveHistory();
    renderArrows();
    renderBadgeOverlay();
    renderBoard();
    updateEnginePanel();
  }

  // ========= THREAT DETECTOR (Where is the threat coming from?) =========
  function scanThreats(game, targetColor) {
    const enemy = opp(targetColor);
    const enemyLabel = enemy === 'w' ? 'الأبيض' : 'الأسود';
    const threats = [];

    // 1) Check threats against the King
    const kingRc = game.findKing(targetColor);
    if (kingRc) {
      const kAtts = game.getAttackers(kingRc.r, kingRc.c, enemy);
      kAtts.forEach(a => {
        threats.push({
          severity: 100,
          from: rcToSq(a.r, a.c),
          to: rcToSq(kingRc.r, kingRc.c),
          color: '#ef4444',
          text: `🚨 كش! ${PIECE_NAME_AR[a.piece.type]} ${enemyLabel} في ${rcToSq(a.r, a.c)} يهاجم ملكك في ${rcToSq(kingRc.r, kingRc.c)}!`
        });
      });
    }

    // 2) Enemy immediate Checkmate-in-1 threat (if it were enemy's turn)
    if (!game.inCheck(targetColor)) {
      try {
        const tmp = game.clone();
        tmp.turn = enemy;
        const enemyMoves = tmp.generateLegalMoves(enemy);
        for (const em of enemyMoves) {
          const st = tmp._applyRaw(em);
          const isMate = tmp.inCheck(targetColor) && tmp.generateLegalMoves(targetColor).length === 0;
          tmp._undoRaw(st);
          if (isMate) {
            threats.push({
              severity: 95,
              from: rcToSq(em.fromR, em.fromC),
              to: rcToSq(em.toR, em.toC),
              color: '#dc2626',
              text: `☠️ تهديد كش مات في نقلة! احذر من ${PIECE_NAME_AR[em.piece]} ${enemyLabel} من ${rcToSq(em.fromR, em.fromC)} إلى ${rcToSq(em.toR, em.toC)}!`
            });
            break;
          }
        }
      } catch (_) {}
    }

    // 3) Undefended pieces & higher-value pieces attacked by lower-value pieces
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = game.board[r][c];
        if (!p || p.color !== targetColor || p.type === 'k') continue;
        const atts = game.getAttackers(r, c, enemy);
        if (!atts.length) continue;
        const defs = game.getAttackers(r, c, targetColor);
        const sq = rcToSq(r, c);
        const sortedAtts = [...atts].sort((a, b) => PIECE_VALUE[a.piece.type] - PIECE_VALUE[b.piece.type]);
        const bestAtt = sortedAtts[0];
        const attSq = rcToSq(bestAtt.r, bestAtt.c);
        const myVal = PIECE_VALUE[p.type];
        const attVal = PIECE_VALUE[bestAtt.piece.type];

        if (defs.length === 0 && myVal >= 100) {
          threats.push({
            severity: 60 + myVal / 100,
            from: attSq,
            to: sq,
            color: '#f97316',
            text: `⚠️ ${PIECE_NAME_AR[bestAtt.piece.type]} ${enemyLabel} في ${attSq} يهدد ${PIECE_NAME_AR[p.type]} في ${sq} (بدون أي حماية!).`
          });
        } else if (attVal < myVal - 40) {
          threats.push({
            severity: 45 + (myVal - attVal) / 100,
            from: attSq,
            to: sq,
            color: '#f59e0b',
            text: `⚡ ${PIECE_NAME_AR[bestAtt.piece.type]} ${enemyLabel} في ${attSq} يهاجم ${PIECE_NAME_AR[p.type]} في ${sq} (قطعة أعلى قيمة!).`
          });
        }
      }
    }

    threats.sort((a, b) => b.severity - a.severity);
    return threats;
  }

  function renderThreats(forceShow = false) {
    if (isOnlineFairPlayLocked()) return;
    const box = $('threatBox');
    const list = $('threatList');
    const btn = $('btnThreats');
    if (!box || !list) return;

    if (forceShow) state.showThreats = true;
    if (btn) btn.classList.toggle('threat-on', state.showThreats);

    if (!state.showThreats) {
      box.classList.add('hidden');
      return;
    }

    const activeGame = getDisplayGame();
    const targetColor = activeGame.turn;
    const threats = scanThreats(activeGame, targetColor);

    list.innerHTML = '';
    if (threats.length === 0) {
      box.classList.remove('hidden');
      box.classList.add('safe');
      const li = document.createElement('li');
      li.textContent = '✅ لا توجد تهديدات مباشرة على قطعك الآن — موقفك آمن!';
      list.appendChild(li);
    } else {
      box.classList.remove('hidden');
      box.classList.remove('safe');
      threats.slice(0, 5).forEach(t => {
        const li = document.createElement('li');
        li.textContent = t.text;
        list.appendChild(li);
      });
      // Draw threat arrows on the board!
      state.arrows = threats.slice(0, 4).map(t => ({ from: t.from, to: t.to, color: t.color }));
    }
    renderArrows();
  }

  function hideThreats() {
    state.showThreats = false;
    const box = $('threatBox');
    const btn = $('btnThreats');
    if (box) box.classList.add('hidden');
    if (btn) btn.classList.remove('threat-on');
    state.arrows = [];
    renderArrows();
  }

  function formatEvalScore(cpWhite) {
    if (Math.abs(cpWhite) >= MATE_SCORE - 200) return cpWhite > 0 ? '+M' : '-M';
    const pawns = cpWhite / 100;
    return (pawns > 0 ? '+' : '') + pawns.toFixed(1);
  }

  function updateEnginePanel() {
    const linesEl = $('engineLines');
    const badgeEl = $('engineEvalBadge');
    const toggleBtn = $('btnToggleEngine');
    if (!linesEl || !badgeEl) return;

    if (isOnlineFairPlayLocked()) {
      linesEl.innerHTML = '<div class="empty-hint">🛡️ المحرك مقفول أثناء اللعب أونلاين.</div>';
      badgeEl.textContent = '—';
      badgeEl.className = 'engine-eval-badge';
      return;
    }

    if (toggleBtn) toggleBtn.textContent = state.engineEnabled ? 'إيقاف' : 'تشغيل';
    if (!canShowEnginePanel()) {
      linesEl.innerHTML = '<div class="empty-hint">المحرك متوقف مؤقتاً. اضغط «تشغيل» لإظهار أقوى النقلات.</div>';
      badgeEl.textContent = '—';
      badgeEl.className = 'engine-eval-badge';
      return;
    }

    const activeGame = getDisplayGame();
    if (activeGame.getStatus().over) {
      const st = activeGame.getStatus();
      badgeEl.textContent = st.type === 'checkmate' ? (st.winner === 'w' ? '+M' : '-M') : '0.0';
      badgeEl.className = 'engine-eval-badge';
      linesEl.innerHTML = '<div class="empty-hint">انتهت المباراة.</div>';
      return;
    }

    const renderScoredLines = (scoredList, sourceLabel) => {
      if (!scoredList.length) {
        linesEl.innerHTML = '<div class="empty-hint">لا توجد نقلات قانونية.</div>';
        return;
      }
      const topWhiteCp = activeGame.turn === 'w' ? scoredList[0].score : -scoredList[0].score;
      badgeEl.textContent = `${formatEvalScore(topWhiteCp)} (${sourceLabel})`;
      badgeEl.className = 'engine-eval-badge ' + (topWhiteCp >= 40 ? 'pos' : topWhiteCp <= -40 ? 'neg' : '');

      linesEl.innerHTML = '';
      scoredList.slice(0, 3).forEach((entry, idx) => {
        const tmp = activeGame.clone();
        const mv = tmp.makeMove(entry.move.fromR, entry.move.fromC, entry.move.toR, entry.move.toC, entry.move.promo || 'q');
        const san = mv ? mv.san : entry.uci;
        const whiteCp = activeGame.turn === 'w' ? entry.score : -entry.score;
        const scText = formatEvalScore(whiteCp);
        const scCls = whiteCp >= 35 ? '' : whiteCp <= -35 ? 'neg' : 'even';

        const row = document.createElement('div');
        row.className = 'engine-line';
        row.title = 'اضغط لرسم سهم هذه النقلة على الرقعة';
        row.innerHTML = `
          <div class="engine-line-left">
            <span class="engine-rank">${idx + 1}</span>
            <span class="engine-san">${san}</span>
            <span class="engine-piece">${PIECE_NAME_AR[entry.move.piece]}</span>
          </div>
          <span class="engine-score ${scCls}">${scText}</span>
        `;
        row.addEventListener('click', () => {
          const from = rcToSq(entry.move.fromR, entry.move.fromC);
          const to = rcToSq(entry.move.toR, entry.move.toC);
          state.arrows = [{ from, to, color: idx === 0 ? '#22c55e' : '#3b82f6' }];
          renderArrows();
        });
        linesEl.appendChild(row);
      });
    };

    // Primary Engine: real Stockfish 10 (MultiPV 3) when selected & available!
    if (state.engineKind === 'stockfish' && window.StockfishBridge && window.StockfishBridge.isAvailable()) {
      const fenKey = activeGame.fen();
      const sfDepth = (state.engineDepth || 2) >= 3 ? 11 : 8;
      linesEl.innerHTML = '<div class="empty-hint">جارٍ التحليل بـ Stockfish 10...</div>';
      window.StockfishBridge.analyzeTopLines(fenKey, sfDepth, 3, (pvList) => {
        if (getDisplayGame().fen() !== fenKey || !canShowEnginePanel()) return;
        if (pvList && pvList.length > 0) {
          const mapped = [];
          for (const item of pvList) {
            if (!item.uci || item.uci.length < 4) continue;
            const f = sqToRc(item.uci.slice(0, 2)), t = sqToRc(item.uci.slice(2, 4));
            const legal = activeGame.getLegalMovesFrom(f.r, f.c)
              .find(x => x.toR === t.r && x.toC === t.c && (!x.promo || x.promo === (item.uci[4] || 'q')));
            if (legal) {
              mapped.push({ move: legal, uci: item.uci, score: item.scoreFromMover });
            }
          }
          if (mapped.length > 0) {
            renderScoredLines(mapped, 'SF10');
            updateEvalBar(activeGame.turn === 'w' ? mapped[0].score : -mapped[0].score);
            return;
          }
        }
        // Fallback if Worker failed
        const fallback = analyzePosition(activeGame, state.engineDepth || 2);
        renderScoredLines(fallback, 'محلي');
      });
      return;
    }

    const scored = analyzePosition(activeGame, state.engineDepth || 2);
    renderScoredLines(scored, 'محلي');
  }

  // ========= OPENING DETECTOR, PGN EXPORT & FEN IMPORT =========
  function updateOpeningBadge() {
    const el = $('openingBadge');
    if (!el) return;
    const ucis = state.moveRecords.map(r => r.move.uci);
    let found = '';
    for (let len = ucis.length; len >= 1; len--) {
      const key = ucis.slice(0, len).join(' ');
      if (OPENING_BOOK && OPENING_BOOK[key] && OPENING_BOOK[key].name) {
        found = OPENING_BOOK[key].name;
        break;
      }
    }
    state.openingName = found;
    if (found) {
      el.textContent = `📖 الافتتاح: ${found}`;
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
    }
  }

  function buildPgnString() {
    const parts = [];
    for (let i = 0; i < state.moveRecords.length; i += 2) {
      const num = Math.floor(i / 2) + 1;
      const w = state.moveRecords[i]?.move?.san || '';
      const b = state.moveRecords[i + 1]?.move?.san || '';
      parts.push(`${num}. ${w}${b ? ' ' + b : ''}`);
    }
    const header = `[Event "Chess Academy Offline"]\n[Site "D:\\chess-academy"]\n[Date "${new Date().toISOString().slice(0, 10)}"]\n\n`;
    return header + (parts.join(' ') || '*');
  }

  function importPgnDialog() {
    const raw = prompt('الصق نص المباراة بصيغة PGN (من Chess.com أو Lichess) لتحليلها ومراجعتها بالكامل:');
    if (!raw || !raw.trim()) return;
    try {
      // Strip headers [ ... ], comments { ... }, variations, move numbers, and results
      let clean = raw
        .replace(/\[[^\]]*\]/g, ' ')
        .replace(/\{[^}]*\}/g, ' ')
        .replace(/;[^\n]*/g, ' ')
        .replace(/\d+\.(\.\.)?/g, ' ')
        .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ')
        .replace(/[!?]+/g, '')
        .trim();
      const tokens = clean.split(/\s+/).filter(Boolean);
      if (!tokens.length) { alert('لم يتم العثور على نقلات صالحة داخل الـ PGN.'); return; }

      const tmp = new ChessGame(START_FEN);
      const recs = [];
      for (const tok of tokens) {
        const normTok = tok.replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O').replace(/[+#]+$/, '');
        const legals = tmp.generateLegalMoves();
        let matched = null;
        for (const lm of legals) {
          const san = tmp._computeSan(lm, legals).replace(/[+#]+$/, '');
          if (san === normTok) { matched = lm; break; }
        }
        if (!matched) {
          alert(`تعذّر قراءة النقلة: "${tok}". تأكد من صحة نص PGN.`);
          return;
        }
        const mv = tmp.makeMoveObj(matched, legals);
        recs.push({
          move: mv,
          analysis: null,
          color: mv.color,
          fenAfter: tmp.fen(),
          evalWhite: evaluateBoard(tmp)
        });
      }

      stopClock();
      state.gameMode = 'pvp';
      if ($('gameModeSelect')) $('gameModeSelect').value = 'pvp';
      state.game = tmp;
      state.moveRecords = recs;
      state.onlineGameEnded = true;
      state.reviewIdx = 0;
      state.selected = null;
      state.legalTargets = [];
      state.arrows = [];
      state.badgeOverlay = null;
      updateOpeningBadge();
      applyAssistantVisibility();
      openSummaryModal();
      showBanner(`📥 تم استيراد وتحليل ${recs.length} نقلة من PGN!`, '#22c55e');
    } catch (_) {
      alert('حدث خطأ أثناء قراءة نص PGN.');
    }
  }

  function copyPgn() {
    const pgn = buildPgnString();
    const done = () => showBanner('📋 تم نسخ المباراة بصيغة PGN!', '#22c55e');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(pgn).then(done).catch(() => prompt('انسخ نص PGN التالي:', pgn));
    } else {
      prompt('انسخ نص PGN التالي:', pgn);
    }
    setTimeout(() => { if (!state.game.getStatus().over) hideBanner(); }, 2200);
  }

  function loadCustomFen() {
    const sample = state.game.fen();
    const input = prompt('الصق كود الموقف (FEN) هنا لتحليله أو اللعب منه:', sample);
    if (!input || !input.trim()) return;
    try {
      const test = new ChessGame(input.trim());
      if (!test.findKing('w') || !test.findKing('b')) {
        alert('كود FEN غير صحيح (يجب أن يحتوي على ملك أبيض وملك أسود).');
        return;
      }
      stopClock();
      state.game = test;
      state.playerColor = test.turn;
      state.moveRecords = [];
      state.reviewIdx = null;
      state.selected = null;
      state.legalTargets = [];
      state.lastMove = null;
      state.arrows = [];
      state.userArrows = [];
      state.userHighlights = {};
      state.badgeOverlay = null;
      hideBanner();
      $('coachClassBadge').className = 'class-badge neutral';
      $('coachClassBadge').textContent = 'موقف مخصص';
      $('coachMoveLine').textContent = `تم تحميل موقف FEN — الدور على ${test.turn === 'w' ? 'الأبيض' : 'الأسود'}`;
      $('coachExplanation').textContent = 'استخدم لوحة المحرك أو زر 🚨 التهديدات لتحليل هذا الموقف.';
      updateOpeningBadge();
      renderMoveHistory();
      renderEvalGraph();
      renderBoard();
      updateEnginePanel();
      if (state.showThreats) renderThreats(false);
    } catch (_) {
      alert('تعذّر قراءة كود FEN. تأكد من صحته.');
    }
  }

  function applyBoardTheme(theme) {
    state.boardTheme = theme || 'green';
    const customTheme = userMods.find(m => m.type === 'theme' && m.enabled !== false && m.id === state.boardTheme);
    if (customTheme) {
      document.body.setAttribute('data-theme', 'custom');
      document.body.style.setProperty('--sq-light', customTheme.light);
      document.body.style.setProperty('--sq-dark', customTheme.dark);
    } else {
      document.body.setAttribute('data-theme', state.boardTheme);
      document.body.style.removeProperty('--sq-light');
      document.body.style.removeProperty('--sq-dark');
    }
    const sel = $('boardThemeSelect');
    if (sel) sel.value = state.boardTheme;
    saveProgress();
  }

  function showHint() {
    if (isOnlineFairPlayLocked()) return;
    if (state.view === 'lessons') { showLessonHint(); return; }
    if (state.view === 'puzzles') { showPuzzleHint(); return; }
    if (state.view !== 'play' || state.game.getStatus().over || state.aiThinking) return;

    const scored = analyzePosition(state.game, 2);
    if (!scored.length) return;
    const best = scored[0];
    const tmp = state.game.clone();
    const bm = tmp.makeMove(best.move.fromR, best.move.fromC, best.move.toR, best.move.toC, best.move.promo || 'q');
    state.arrows = [{ from: rcToSq(best.move.fromR, best.move.fromC), to: rcToSq(best.move.toR, best.move.toC), color: '#22c55e' }];
    $('coachExplanation').textContent = `💡 تلميح: أقوى نقلة الآن هي ${bm ? bm.san : best.uci} (بالسهم الأخضر على الرقعة).`;
    renderArrows();
  }

  function updateStatsUI() {
    for (const k of Object.keys(state.playerCounts)) {
      $(`cnt-${k}`).textContent = state.playerCounts[k];
    }
    if (state.playerAccList.length > 0) {
      const avg = state.playerAccList.reduce((a, b) => a + b, 0) / state.playerAccList.length;
      $('accuracyPill').textContent = `${avg.toFixed(0)}% دقة`;
    } else {
      $('accuracyPill').textContent = '—';
    }
    $('moveCountText').textContent = `${state.moveRecords.length} نقلة`;
  }

  // ========= GAME REVIEW & EVAL GRAPH =========
  function jumpToReview(idx) {
    if (state.view !== 'play') return;
    if (idx === null || idx >= state.moveRecords.length) {
      state.reviewIdx = null;
      const last = state.moveRecords[state.moveRecords.length - 1];
      state.lastMove = last ? last.move : null;
      state.arrows = [];
      state.badgeOverlay = last && last.analysis
        ? { sq: last.move.to, symbol: last.analysis.cls.symbol, color: last.analysis.cls.color }
        : null;
      if ($('reviewStatusText')) $('reviewStatusText').textContent = '';
    } else {
      state.reviewIdx = Math.max(-1, idx);
      state.selected = null;
      state.legalTargets = [];
      state.arrows = [];
      if (state.reviewIdx < 0) {
        state.lastMove = null;
        state.badgeOverlay = null;
        if ($('reviewStatusText')) $('reviewStatusText').textContent = 'وضع المراجعة: البداية';
      } else {
        const rec = state.moveRecords[state.reviewIdx];
        state.lastMove = rec.move;
        if (rec.analysis) {
          state.badgeOverlay = {
            sq: rec.move.to,
            key: rec.move.isCheckmate ? 'checkmate' : rec.analysis.cls.key,
            symbol: rec.move.isCheckmate ? '#' : rec.analysis.cls.symbol,
            color: rec.move.isCheckmate ? '#e11d48' : rec.analysis.cls.color
          };
          if (rec.analysis.cls.key === 'blunder' || rec.analysis.cls.key === 'mistake' || rec.analysis.cls.key === 'miss') {
            state.arrows.push({ from: rec.move.from, to: rec.move.to, color: rec.analysis.cls.color });
            if (rec.analysis.bestMove) {
              state.arrows.push({ from: rcToSq(rec.analysis.bestMove.fromR, rec.analysis.bestMove.fromC), to: rcToSq(rec.analysis.bestMove.toR, rec.analysis.bestMove.toC), color: '#22c55e' });
            }
          } else if (rec.analysis.cls.key === 'brilliant' || rec.analysis.cls.key === 'tricky') {
            state.arrows.push({ from: rec.move.from, to: rec.move.to, color: rec.analysis.cls.color });
          }
          $('coachClassBadge').className = `class-badge ${rec.analysis.cls.key}`;
          $('coachClassBadge').textContent = `${rec.analysis.cls.symbol} ${rec.analysis.cls.labelAr}`;
          $('coachMoveLine').textContent = `مراجعة نقلة #${state.reviewIdx + 1}: ${rec.move.san}`;
          $('coachExplanation').textContent = rec.analysis.explanationAr;
          if ($('grbProgressTag')) $('grbProgressTag').textContent = `${state.reviewIdx + 1} / ${state.moveRecords.length}`;
        } else {
          state.badgeOverlay = null;
          $('coachClassBadge').className = 'class-badge neutral';
          $('coachClassBadge').textContent = 'نقلة المدرب';
          $('coachMoveLine').textContent = `مراجعة نقلة #${state.reviewIdx + 1}: ${rec.move.san}`;
        }
        if ($('reviewStatusText')) $('reviewStatusText').textContent = `مراجعة ${state.reviewIdx + 1}/${state.moveRecords.length}`;
        updateEvalBar(rec.evalWhite);
      }
    }
    renderMoveHistory();
    renderEvalGraph();
    if (window.__renderReviewPage) window.__renderReviewPage();
    renderBoard();
    updateEnginePanel();
    updateClockUI();
  }

  function renderEvalGraph() {
    const svg = $('evalGraphSvg');
    if (!svg) return;
    const w = 360, h = 76, mid = h / 2;
    if (state.moveRecords.length === 0) {
      svg.innerHTML = `<line x1="0" y1="${mid}" x2="${w}" y2="${mid}" stroke="#334155" stroke-width="1.5" stroke-dasharray="4 3"/>`;
      return;
    }
    const pts = [{ idx: -1, y: mid }];
    const n = state.moveRecords.length;
    state.moveRecords.forEach((rec, i) => {
      const cp = rec.evalWhite !== undefined ? rec.evalWhite : 0;
      const pawns = Math.max(-8, Math.min(8, cp / 100));
      const y = mid - (pawns / 8) * (mid - 6);
      pts.push({ idx: i, y, cls: rec.analysis ? rec.analysis.cls : null });
    });
    const xAt = (k) => (k / Math.max(1, n)) * w;
    let dLine = '';
    let dFill = `M 0 ${mid}`;
    pts.forEach((pt, k) => {
      const x = xAt(k);
      dLine += (k === 0 ? 'M' : 'L') + ` ${x.toFixed(1)} ${pt.y.toFixed(1)} `;
      dFill += ` L ${x.toFixed(1)} ${pt.y.toFixed(1)}`;
    });
    dFill += ` L ${w} ${mid} Z`;

    let dots = '';
    pts.forEach((pt, k) => {
      if (pt.idx < 0) return;
      const x = xAt(k);
      const isCur = state.reviewIdx === pt.idx;
      const color = isCur ? '#f59e0b' : (pt.cls && (pt.cls.key === 'blunder' || pt.cls.key === 'mistake' || pt.cls.key === 'brilliant') ? pt.cls.color : '');
      if (color) {
        dots += `<circle class="graph-pt" data-idx="${pt.idx}" cx="${x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${isCur ? 4.8 : 3.4}" fill="${color}" stroke="#0f1419" stroke-width="1" style="cursor:pointer"/>`;
      }
    });

    svg.innerHTML = `
      <line x1="0" y1="${mid}" x2="${w}" y2="${mid}" stroke="#334155" stroke-width="1" stroke-dasharray="4 3"/>
      <path d="${dFill}" fill="rgba(248,250,252,0.22)"/>
      <path d="${dLine}" fill="none" stroke="#f8fafc" stroke-width="2" stroke-linejoin="round"/>
      ${dots}
    `;
    svg.onclick = (e) => {
      const rect = svg.getBoundingClientRect();
      const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / (rect.width || 1)));
      const targetIdx = Math.round(relX * n) - 1;
      jumpToReview(targetIdx >= n - 1 ? null : targetIdx);
    };
  }

  function renderMoveHistory() {
    const list = $('movesList');
    if (state.moveRecords.length === 0) {
      list.innerHTML = '<div class="empty-hint">لا توجد نقلات بعد.</div>';
      return;
    }
    let html = '';
    for (let i = 0; i < state.moveRecords.length; i += 2) {
      const num = Math.floor(i / 2) + 1;
      const w = state.moveRecords[i];
      const b = state.moveRecords[i + 1];
      const cell = (rec, idx) => {
        if (!rec) return '<div class="move-cell"></div>';
        const sym = (rec.analysis && !isOnlineFairPlayLocked() && (state.showMoveEval || (state.showBrilliantOnly && rec.analysis.cls.key === 'brilliant')))
          ? `<span class="move-sym" style="background:${rec.analysis.cls.color};color:#fff">${rec.analysis.cls.symbol}</span>`
          : '';
        const activeCls = state.reviewIdx === idx ? 'active-review' : '';
        return `<div class="move-cell clickable-move ${activeCls}" data-idx="${idx}"><span>${rec.move.san}</span>${sym}</div>`;
      };
      html += `<div class="move-row"><div class="move-num">${num}.</div>${cell(w, i)}${cell(b, i + 1)}</div>`;
    }
    const prevScroll = list.scrollTop;
    list.innerHTML = html;
    list.querySelectorAll('.clickable-move').forEach(el => {
      el.addEventListener('click', () => {
        const idx = parseInt(el.dataset.idx, 10);
        jumpToReview(idx === state.moveRecords.length - 1 ? null : idx);
      });
    });
    if (state.reviewIdx === null) {
      list.scrollTop = list.scrollHeight;
    } else {
      list.scrollTop = prevScroll;
      const activeEl = list.querySelector('.active-review');
      if (activeEl) {
        const top = activeEl.offsetTop - list.offsetTop;
        const bottom = top + activeEl.offsetHeight;
        if (top < list.scrollTop) list.scrollTop = Math.max(0, top - 8);
        else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 8;
      }
    }
    if ($('moveCountText')) $('moveCountText').textContent = `${state.moveRecords.length} نقلة`;
  }

  function ensureFullGameAnalysis() {
    // Re-analyze any missing moves (e.g., moves played during Online fair-play lock)
    let tmp = new ChessGame(START_FEN);
    const histUcis = [];
    for (let i = 0; i < state.moveRecords.length; i++) {
      const rec = state.moveRecords[i];
      const before = tmp.clone();
      const prevKey = histUcis.join(' ');
      const mv = tmp.makeMove(rec.move.fromR, rec.move.fromC, rec.move.toR, rec.move.toC, rec.move.promo || 'q');
      if (!mv) break;
      histUcis.push(mv.uci);
      const after = tmp.clone();
      if (!rec.analysis) {
        const an = classifyMove(before, mv, after, prevKey);
        rec.analysis = an;
        rec.evalWhite = an.evalAfterWhite;
      }
      if (!rec.threatSummary) {
        const threats = scanThreats(after, mv.color);
        rec.threatSummary = threats.length ? threats[0].text : '';
      }
    }
    // Recompute player counts & accuracy accurately
    const counts = { brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, book: 0, tricky: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0 };
    const accs = [];
    state.moveRecords.forEach(rec => {
      if (rec.color === state.playerColor && rec.analysis) {
        counts[rec.analysis.cls.key]++;
        accs.push(rec.analysis.cls.key === 'book' ? 100 : accuracyFromCpLoss(rec.analysis.cpLoss));
      }
    });
    state.playerCounts = counts;
    state.playerAccList = accs;
    updateStatsUI();
    updateRetryMistakesUI();
    renderMoveHistory();
    renderEvalGraph();
    if (window.__renderReviewPage) window.__renderReviewPage();
  }

  function openSummaryModal() {
    if (isOnlineFairPlayLocked()) {
      alert('المراجعة والتحليل متاحان بعد انتهاء المباراة الأونلاين فقط (لعب عادل).');
      return;
    }
    if (state.moveRecords.length > 0) {
      ensureFullGameAnalysis();
    }
    const avg = state.playerAccList.length
      ? (state.playerAccList.reduce((a, b) => a + b, 0) / state.playerAccList.length).toFixed(1)
      : '0.0';
    let advice = 'واصل اللعب والتدريب على الألغاز اليومية لتحسين رؤيتك التكتيكية!';
    if (state.playerCounts.blunder >= 2) {
      advice = 'أكبر نقطة تحسين الآن: تقليل البلندرات! قبل كل نقلة افحص القطع غير المحمية وتهديدات الخصم.';
    } else if (Number(avg) >= 82) {
      advice = 'أداء ممتاز جداً! جرّب رفع مستوى المدرب درجة أعلى لتحدي نفسك.';
    }

    let reviewRows = '';
    if (state.moveRecords.length > 0) {
      reviewRows = state.moveRecords.map((rec, i) => {
        const num = Math.floor(i / 2) + 1;
        const sideLbl = rec.color === 'w' ? `${num}.` : `${num}...`;
        const an = rec.analysis;
        const clsKey = an ? an.cls.key : 'good';
        const isBad = clsKey === 'blunder' || clsKey === 'mistake' || clsKey === 'miss' || clsKey === 'inaccuracy';
        const isSpecial = clsKey === 'brilliant' || clsKey === 'great';
        const badgeHtml = an
          ? `<span class="class-badge ${clsKey}">${an.cls.symbol} ${an.cls.labelAr}</span>`
          : `<span class="class-badge neutral">—</span>`;
        const who = rec.color === state.playerColor ? 'أنت' : 'الخصم';
        const bestInfo = (isBad && an && an.bestSan && an.bestSan !== rec.move.san)
          ? ` — الأفضل: <span class="mono-pill">${an.bestSan}</span>`
          : '';
        const threatHtml = rec.threatSummary
          ? `<div class="review-threat">${rec.threatSummary}</div>`
          : '';
        return `
          <div class="review-item ${isBad ? 'is-bad' : ''} ${isSpecial ? 'is-good-special' : ''}" data-revidx="${i}" title="اضغط للانتقال لهذه النقلة على الرقعة">
            <div class="review-item-top">
              <div><span class="review-move-san">${sideLbl} ${rec.move.san}</span> <span class="muted">(${who})</span></div>
              ${badgeHtml}
            </div>
            <div class="review-detail">${an ? an.explanationAr : ''}${bestInfo}</div>
            ${threatHtml}
          </div>
        `;
      }).join('');
    } else {
      reviewRows = '<div class="empty-hint">لا توجد نقلات للمراجعة بعد.</div>';
    }

    $('summaryContent').innerHTML = `
      <div class="summary-hero">
        <div>
          <div style="font-size:13px;color:var(--muted)">متوسط دقتك في المباراة</div>
          <div style="font-size:12.5px;margin-top:4px">${advice}</div>
        </div>
        <div class="summary-acc">${avg}%</div>
      </div>
      <div class="badges-grid">
        <div class="stat-chip brilliant"><span>!! بريلينت</span><b>${state.playerCounts.brilliant}</b></div>
        <div class="stat-chip great"><span>! رائعة</span><b>${state.playerCounts.great}</b></div>
        <div class="stat-chip best"><span>★ أفضل</span><b>${state.playerCounts.best}</b></div>
        <div class="stat-chip excellent"><span>✓ ممتازة</span><b>${state.playerCounts.excellent}</b></div>
        <div class="stat-chip good"><span>○ جيدة</span><b>${state.playerCounts.good}</b></div>
        <div class="stat-chip book"><span>📖 نظرية</span><b>${state.playerCounts.book}</b></div>
        <div class="stat-chip tricky"><span>🪤 فخ</span><b>${state.playerCounts.tricky || 0}</b></div>
        <div class="stat-chip inaccuracy"><span>?! غير دقيقة</span><b>${state.playerCounts.inaccuracy}</b></div>
        <div class="stat-chip mistake"><span>? خطأ</span><b>${state.playerCounts.mistake}</b></div>
        <div class="stat-chip miss"><span>✕ ميس</span><b>${state.playerCounts.miss}</b></div>
        <div class="stat-chip blunder"><span>?? بلندر</span><b>${state.playerCounts.blunder}</b></div>
      </div>
      <h4 style="margin:12px 0 4px;font-size:13.5px;">📋 مراجعة كل نقلة + الغلطة + التهديد (اضغط للانتقال للرقعة):</h4>
      <div class="review-moves-wrap">${reviewRows}</div>
    `;
    $('summaryContent').querySelectorAll('.review-item').forEach(el => {
      el.addEventListener('click', () => {
        const idx = parseInt(el.dataset.revidx, 10);
        $('summaryModal').classList.add('hidden');
        jumpToReview(idx);
      });
    });
    $('summaryModal').classList.remove('hidden');
  }

  // ========= LESSONS / OPENINGS / TRAPS (HANDS-ON BY DOING) =========
  function getLessonCategory(les) {
    if (les.id.startsWith('op-')) return 'openings';
    if (les.id.startsWith('trap-')) return 'traps';
    return 'lessons';
  }

  function getLessonsByCat(cat) {
    return LESSONS
      .map((les, idx) => ({ les, idx }))
      .filter(item => getLessonCategory(item.les) === cat);
  }

  function getLessonUI(cat) {
    if (cat === 'openings') {
      return {
        listId: 'openingsList',
        progId: 'openingsProgressTag',
        titleId: 'openingActiveTitle',
        badgeId: 'openingStepBadge',
        textId: 'openingInstructionText',
        fbId: 'openingFeedbackBox'
      };
    }
    if (cat === 'traps') {
      return {
        listId: 'trapsList',
        progId: 'trapsProgressTag',
        titleId: 'trapActiveTitle',
        badgeId: 'trapStepBadge',
        textId: 'trapInstructionText',
        fbId: 'trapFeedbackBox'
      };
    }
    return {
      listId: 'lessonsList',
      progId: 'lessonsProgressTag',
      titleId: 'lessonActiveTitle',
      badgeId: 'lessonStepBadge',
      textId: 'lessonInstructionText',
      fbId: 'lessonFeedbackBox'
    };
  }

  function renderCategoryList(cat) {
    const ui = getLessonUI(cat);
    const box = $(ui.listId);
    if (!box) return;
    box.innerHTML = '';
    const items = getLessonsByCat(cat);
    const doneCount = items.filter(it => state.completedLessons.includes(it.les.id)).length;
    if ($(ui.progId)) $(ui.progId).textContent = `${doneCount} / ${items.length}`;

    items.forEach(({ les, idx }) => {
      const done = state.completedLessons.includes(les.id);
      const btn = document.createElement('button');
      btn.className = `list-item ${idx === state.activeLessonIdx ? 'active' : ''} ${done ? 'done' : ''}`;
      btn.innerHTML = `
        <div>
          <div class="item-title">${les.title}</div>
          <div class="item-sub">${les.sub}</div>
        </div>
        <span>${done ? '✅' : '▶️'}</span>
      `;
      btn.addEventListener('click', () => loadLesson(idx, 0));
      box.appendChild(btn);
    });
  }

  function renderLessonsList() {
    renderCategoryList('lessons');
    renderCategoryList('openings');
    renderCategoryList('traps');
  }

  function loadLesson(idx, stepIdx) {
    if (lessonAutoTimer) { clearTimeout(lessonAutoTimer); lessonAutoTimer = null; }
    state.activeLessonIdx = idx;
    state.activeLessonStep = stepIdx;
    state.lessonDoneStep = false;
    const les = LESSONS[idx];
    const cat = getLessonCategory(les);
    const ui = getLessonUI(cat);
    const step = les.steps[stepIdx];

    if (les.startFen) {
      // Continuous move-1-to-finish sequence (supports White & Black)!
      const tmp = new ChessGame(les.startFen);
      let lastMv = null;
      if (les.openingOppMove) {
        const of = sqToRc(les.openingOppMove.slice(0, 2)), ot = sqToRc(les.openingOppMove.slice(2, 4));
        lastMv = tmp.makeMove(of.r, of.c, ot.r, ot.c, les.openingOppMove[4] || 'q');
      }
      for (let i = 0; i < stepIdx; i++) {
        const s = les.steps[i];
        const m1 = s.expected[0];
        if (m1) {
          const f = sqToRc(m1.slice(0, 2)), t = sqToRc(m1.slice(2, 4));
          lastMv = tmp.makeMove(f.r, f.c, t.r, t.c, m1[4] || 'q');
        }
        if (s.reply) {
          const rf = sqToRc(s.reply.slice(0, 2)), rt = sqToRc(s.reply.slice(2, 4));
          lastMv = tmp.makeMove(rf.r, rf.c, rt.r, rt.c, s.reply[4] || 'q');
        }
      }
      state.game = tmp;
      state.lastMove = lastMv;
    } else {
      state.game = new ChessGame(step.fen);
      state.lastMove = null;
    }

    state.flipped = les.playAs ? les.playAs === 'b' : state.game.turn === 'b';
    state.selected = null;
    state.legalTargets = [];
    state.arrows = [];
    // In Learn mode for Openings & Traps, immediately show the arrow for the next move!
    if ((cat === 'openings' || cat === 'traps') && !state.lessonQuizMode && step.expected && step.expected[0]) {
      const exp = step.expected[0];
      state.arrows = [{ from: exp.slice(0, 2), to: exp.slice(2, 4), color: '#22c55e' }];
    }
    state.badgeOverlay = null;
    hideBanner();

    if ($(ui.titleId)) $(ui.titleId).textContent = les.title;
    if ($(ui.badgeId)) {
      $(ui.badgeId).className = 'class-badge ' + (cat === 'traps' ? 'blunder' : cat === 'openings' ? 'book' : 'neutral');
      $(ui.badgeId).textContent = `نقلة ${stepIdx + 1} / ${les.steps.length}`;
    }
    if ($(ui.textId)) {
      $(ui.textId).textContent = state.lessonQuizMode
        ? `🧠 وضع اختبار الحفظ! العب النقلة ${stepIdx + 1} من الذاكرة (بدون شرح).`
        : step.prompt;
    }
    if ($(ui.fbId)) $(ui.fbId).classList.add('hidden');
    renderLessonsList();
    renderBoard();
  }

  let lessonAutoTimer = null;
  function handleLessonMove(fromR, fromC, toR, toC, promo) {
    const les = LESSONS[state.activeLessonIdx];
    const cat = getLessonCategory(les);
    const ui = getLessonUI(cat);
    const step = les.steps[state.activeLessonStep];
    const uciFull = rcToSq(fromR, fromC) + rcToSq(toR, toC) + (promo || '');
    const uciBase = rcToSq(fromR, fromC) + rcToSq(toR, toC);

    const ok = step.expected.includes(uciFull) || step.expected.includes(uciBase);
    const move = state.game.makeMove(fromR, fromC, toR, toC, promo || 'q');
    if (!move) return;

    const fb = $(ui.fbId);
    if (ok) {
      state.lessonDoneStep = true;
      state.lastMove = move;
      state.arrows = [];
      state.badgeOverlay = {
        sq: move.to,
        symbol: (cat === 'traps' && (move.isCheckmate || move.captured || state.activeLessonStep >= 4)) ? '!!' : '★',
        color: (cat === 'traps' && (move.isCheckmate || move.captured || state.activeLessonStep >= 4)) ? '#14b8a6' : '#22c55e'
      };
      if (fb) {
        fb.className = 'lesson-feedback ok';
        fb.textContent = `✅ ${step.success}`;
        fb.classList.remove('hidden');
      }
      if (move.castle) playSound('castle');
      else if (move.isCheckmate) playSound('brilliant');
      else if (move.captured) playSound('capture');
      else playSound('move');

      const isLast = state.activeLessonStep === les.steps.length - 1;
      if (isLast && !state.completedLessons.includes(les.id)) {
        state.completedLessons.push(les.id);
        addXp(cat === 'traps' ? 60 : 40);
        renderLessonsList();
      }
      if (isLast && cat === 'traps' && state.voiceLang === 'en') {
        playOfflineClip(state.coachId, move.isCheckmate ? 'checkmate' : 'brilliant', '', false);
      }
      renderBoard();

      // Continuous live opponent reply for full Move-1 Openings & Traps!
      if (lessonAutoTimer) clearTimeout(lessonAutoTimer);
      if (les.startFen && step.reply && !isLast) {
        const curLesIdx = state.activeLessonIdx;
        const nextStep = state.activeLessonStep + 1;
        const replyUci = step.reply;
        lessonAutoTimer = setTimeout(() => {
          if (state.activeLessonIdx !== curLesIdx || state.activeLessonStep !== nextStep - 1) return;
          const rf = sqToRc(replyUci.slice(0, 2)), rt = sqToRc(replyUci.slice(2, 4));
          const rm = state.game.makeMove(rf.r, rf.c, rt.r, rt.c, replyUci[4] || 'q');
          if (rm) {
            state.lastMove = rm;
            state.badgeOverlay = null;
            if (rm.captured) playSound('capture');
            else playSound('move');
          }
          state.activeLessonStep = nextStep;
          state.lessonDoneStep = false;
          const ns = les.steps[nextStep];
          if ($(ui.badgeId)) $(ui.badgeId).textContent = `نقلة ${nextStep + 1} / ${les.steps.length}`;
          if ($(ui.textId)) {
            $(ui.textId).textContent = state.lessonQuizMode
              ? `🧠 وضع اختبار الحفظ! العب النقلة ${nextStep + 1} من الذاكرة.`
              : ns.prompt;
          }
          // Auto-show green arrow for the next move when NOT in Quiz mode
          state.arrows = [];
          if ((cat === 'openings' || cat === 'traps') && !state.lessonQuizMode && ns.expected && ns.expected[0]) {
            const nExp = ns.expected[0];
            state.arrows = [{ from: nExp.slice(0, 2), to: nExp.slice(2, 4), color: '#22c55e' }];
          }
          renderBoard();
        }, 680);
      }
    } else {
      playSound('err');
      state.game.undoMove();
      if (fb) {
        fb.className = 'lesson-feedback err';
        fb.textContent = `❌ مش دي النقلة! ${step.hint}`;
        fb.classList.remove('hidden');
      }
      renderBoard();
    }
  }

  function showLessonHint() {
    const les = LESSONS[state.activeLessonIdx];
    const cat = getLessonCategory(les);
    const ui = getLessonUI(cat);
    const step = les.steps[state.activeLessonStep];
    const exp = step.expected[0];
    state.arrows = [{ from: exp.slice(0, 2), to: exp.slice(2, 4), color: '#22c55e' }];
    const fb = $(ui.fbId);
    if (fb) {
      fb.className = 'lesson-feedback info';
      fb.textContent = `💡 تلميح: ${step.hint}`;
      fb.classList.remove('hidden');
    }
    renderArrows();
  }

  // ========= PUZZLES MODE =========
  function getFilteredPuzzles() {
    if (state.puzzleFilter === 'all') return PUZZLES;
    return PUZZLES.filter(p => String(p.diff) === state.puzzleFilter);
  }

  function renderPuzzlesList() {
    const box = $('puzzlesList');
    box.innerHTML = '';
    $('puzzlesSolvedTag').textContent = `${state.solvedPuzzles.length} / ${PUZZLES.length}`;
    const list = getFilteredPuzzles();
    list.forEach((p, idx) => {
      const done = state.solvedPuzzles.includes(p.id);
      const btn = document.createElement('button');
      btn.className = `list-item ${PUZZLES[state.activePuzzleIdx]?.id === p.id ? 'active' : ''} ${done ? 'done' : ''}`;
      btn.innerHTML = `
        <div>
          <div class="item-title">${p.title}</div>
          <div class="item-sub">المستوى: ${p.diffLabel}</div>
        </div>
        <span>${done ? '✅' : '🧩'}</span>
      `;
      btn.addEventListener('click', () => {
        const realIdx = PUZZLES.findIndex(x => x.id === p.id);
        loadPuzzle(realIdx);
      });
      box.appendChild(btn);
    });
  }

  let puzzleAutoTimer = null;
  function loadPuzzle(idx) {
    if (puzzleAutoTimer) { clearTimeout(puzzleAutoTimer); puzzleAutoTimer = null; }
    state.activePuzzleIdx = idx;
    state.puzzleDoneCurrent = false;
    state.puzzleStep = 0;
    const p = PUZZLES[idx];
    state.game = new ChessGame(p.fen);
    state.flipped = state.game.turn === 'b';
    state.selected = null;
    state.legalTargets = [];
    state.lastMove = null;
    state.arrows = [];
    state.badgeOverlay = null;
    hideBanner();

    $('puzzleActiveTitle').textContent = p.title;
    $('puzzleDiffBadge').className = 'class-badge ' + (p.diff === 'brilliant' ? 'brilliant' : p.diff === 1 ? 'best' : p.diff === 2 ? 'great' : 'brilliant');
    $('puzzleDiffBadge').textContent = p.diffLabel;
    $('puzzlePromptText').textContent = p.prompt;
    $('puzzleFeedbackBox').classList.add('hidden');
    renderPuzzlesList();
    renderBoard();
  }

  function handlePuzzleMove(fromR, fromC, toR, toC, promo) {
    const p = PUZZLES[state.activePuzzleIdx];
    const uciFull = rcToSq(fromR, fromC) + rcToSq(toR, toC) + (promo || '');
    const uciBase = rcToSq(fromR, fromC) + rcToSq(toR, toC);
    const curStepObj = (state.puzzleStep === 1 && p.followup) ? p.followup : p;
    const ok = curStepObj.expected.includes(uciFull) || curStepObj.expected.includes(uciBase);

    const move = state.game.makeMove(fromR, fromC, toR, toC, promo || 'q');
    if (!move) return;
    const fb = $('puzzleFeedbackBox');

    if (ok) {
      state.lastMove = move;
      state.arrows = [];
      animatePieceSlide(move);

      // If this puzzle has a continuation (auto opponent reply + followup checkmate), play it through!
      if (state.puzzleStep === 0 && p.reply && p.followup) {
        state.badgeOverlay = { sq: move.to, symbol: '!!', color: '#14b8a6' };
        fb.className = 'lesson-feedback ok';
        fb.textContent = '🔥 نقلة عبقرية! شاهد رد الخصم وأكمل الضربة القاضية!';
        fb.classList.remove('hidden');
        playSound('brilliant');
        renderBoard();

        const curIdx = state.activePuzzleIdx;
        puzzleAutoTimer = setTimeout(() => {
          if (state.activePuzzleIdx !== curIdx || state.view !== 'puzzles') return;
          const rf = sqToRc(p.reply.slice(0, 2)), rt = sqToRc(p.reply.slice(2, 4));
          const rm = state.game.makeMove(rf.r, rf.c, rt.r, rt.c, p.reply[4] || 'q');
          if (rm) {
            animatePieceSlide(rm);
            state.lastMove = rm;
            state.badgeOverlay = null;
            playSound(rm.captured ? 'capture' : 'move');
          }
          state.puzzleStep = 1;
          $('puzzlePromptText').textContent = p.followup.prompt;
          renderBoard();
        }, 620);
        return;
      }

      state.puzzleDoneCurrent = true;
      state.badgeOverlay = { sq: move.to, symbol: move.isCheckmate ? '★' : '!!', color: move.isCheckmate ? '#22c55e' : '#14b8a6' };
      fb.className = 'lesson-feedback ok';
      fb.textContent = `🎉 إجابة صحيحة! ${p.explain}`;
      fb.classList.remove('hidden');
      playSound(move.isCheckmate ? 'checkmate' : 'brilliant');
      if (!state.solvedPuzzles.includes(p.id)) {
        state.solvedPuzzles.push(p.id);
        addXp(p.diff === 'brilliant' ? 60 : 25 * (Number(p.diff) || 2));
        recordDailyProgress();
      }
      if (p.diff === 'brilliant' && state.voiceLang === 'en') {
        playOfflineClip(state.coachId, move.isCheckmate ? 'checkmate' : 'brilliant', 'OH MY GOODNESS! What a brilliant sacrifice!', false);
      }
      renderPuzzlesList();
      renderBoard();
      if (window.__rushHook) window.__rushHook.onSolve();
    } else {
      playSound('err');
      state.game.undoMove();
      fb.className = 'lesson-feedback err';
      fb.textContent = `❌ ليست الأفضل! حاول مرة أخرى أو اضغط «تلميح».`;
      fb.classList.remove('hidden');
      renderBoard();
      if (window.__rushHook) window.__rushHook.onMistake();
    }
  }

  function showPuzzleHint() {
    const p = PUZZLES[state.activePuzzleIdx];
    const curStepObj = (state.puzzleStep === 1 && p.followup) ? p.followup : p;
    const exp = curStepObj.expected[0];
    state.arrows = [{ from: exp.slice(0, 2), to: exp.slice(2, 4), color: '#22c55e' }];
    const fb = $('puzzleFeedbackBox');
    fb.className = 'lesson-feedback info';
    fb.textContent = `💡 تلميح: ${curStepObj.hint}`;
    fb.classList.remove('hidden');
    renderArrows();
  }

  function playFenAgainstBot(fenStr, label) {
    try {
      const test = new ChessGame(fenStr);
      if (!test.findKing('w') || !test.findKing('b')) {
        alert('كود FEN غير صالح.');
        return;
      }
      stopClock();
      state.gameMode = 'ai';
      if ($('gameModeSelect')) $('gameModeSelect').value = 'ai';
      switchView('play');
      state.game = test;
      state.playerColor = test.turn;
      state.flipped = test.turn === 'b';
      state.moveRecords = [];
      state.reviewIdx = null;
      state.selected = null;
      state.legalTargets = [];
      state.arrows = [];
      state.badgeOverlay = null;
      state.onlineGameEnded = false;
      updateOpeningBadge();
      applyAssistantVisibility();
      renderMoveHistory();
      renderEvalGraph();
      renderBoard();
      updateEnginePanel();
      showBanner(`🤖 تلعب «${label}» ضد البوت (Elo ${state.aiRating})!`, '#22c55e');
    } catch (_) {
      alert('تعذّر تشغيل هذا الموقف ضد البوت.');
    }
  }

  // ========= PLACEMENT QUIZ =========
  function startPlacement() {
    state.placementActive = true;
    state.placementIdx = 0;
    state.placementScore = 0;
    state.placementAnswered = false;
    $('btnStartPlacement').classList.add('hidden');
    $('btnNextPlacement').classList.remove('hidden');
    loadPlacementQuestion(0);
  }

  function loadPlacementQuestion(idx) {
    state.placementIdx = idx;
    state.placementAnswered = false;
    const q = PLACEMENT[idx];
    state.game = new ChessGame(q.fen);
    state.flipped = false;
    state.selected = null;
    state.legalTargets = [];
    state.lastMove = null;
    state.arrows = [];
    state.badgeOverlay = null;
    hideBanner();

    $('placementStepTag').textContent = `${idx + 1} / ${PLACEMENT.length}`;
    $('placementText').textContent = q.prompt;
    $('placementFeedbackBox').classList.add('hidden');
    renderBoard();
  }

  function handlePlacementMove(fromR, fromC, toR, toC, promo) {
    const q = PLACEMENT[state.placementIdx];
    const uciFull = rcToSq(fromR, fromC) + rcToSq(toR, toC) + (promo || '');
    const uciBase = rcToSq(fromR, fromC) + rcToSq(toR, toC);
    const ok = q.expected.includes(uciFull) || q.expected.includes(uciBase);

    const move = state.game.makeMove(fromR, fromC, toR, toC, promo || 'q');
    if (!move) return;
    state.placementAnswered = true;
    state.lastMove = move;
    const fb = $('placementFeedbackBox');

    if (ok) {
      state.placementScore += q.weight;
      state.badgeOverlay = { sq: move.to, symbol: '★', color: '#22c55e' };
      fb.className = 'lesson-feedback ok';
      fb.textContent = `✅ ممتاز! ${q.explain}`;
      playSound('success');
    } else {
      state.badgeOverlay = { sq: move.to, symbol: '?', color: '#f97316' };
      fb.className = 'lesson-feedback err';
      fb.textContent = `ℹ️ إجابة غير موفقة. الحل: ${q.explain}`;
      playSound('err');
    }
    fb.classList.remove('hidden');
    renderBoard();
  }

  function finishPlacement() {
    state.placementActive = false;
    $('btnStartPlacement').classList.remove('hidden');
    $('btnStartPlacement').textContent = '🔄 أعد الاختبار';
    $('btnNextPlacement').classList.add('hidden');

    const s = state.placementScore;
    let lvl = 1, label = 'مبتدئ من الصفر';
    if (s >= 6) { lvl = 3; label = 'متوسط'; }
    else if (s >= 3) { lvl = 2; label = 'مبتدئ'; }
    setPlayerLevel(lvl, label);
    addXp(50);

    $('placementStepTag').textContent = 'اكتمل ✅';
    $('placementText').textContent = `نتيجتك: ${s} / 7 نقاط — مستواك المقترح هو «${label}»! تم ضبط مستوى المدرب تلقائياً لك. يمكنك الآن البدء من قسم «العب مع المدرب» أو «تعلّم من الصفر».`;
    showBanner(`🎯 تم تحديد مستواك: ${label}`, '#22c55e');
  }

  // ========= VIEW SWITCHING =========
  function switchView(view) {
    state.view = view;
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === view));
    document.querySelectorAll('.panel-view').forEach(p => p.classList.toggle('active', p.id === `view-${view}`));
    hideBanner();
    state.selected = null;
    state.legalTargets = [];
    state.arrows = [];
    state.badgeOverlay = null;

    if (view === 'play') {
      startNewGame();
    } else if (view === 'lessons') {
      const items = getLessonsByCat('lessons');
      if (items.length) loadLesson(items[0].idx, 0);
    } else if (view === 'openings') {
      const items = getLessonsByCat('openings');
      if (items.length) loadLesson(items[0].idx, 0);
    } else if (view === 'traps') {
      const items = getLessonsByCat('traps');
      if (items.length) loadLesson(items[0].idx, 0);
    } else if (view === 'puzzles') {
      loadPuzzle(state.activePuzzleIdx);
    } else if (view === 'placement') {
      state.game = new ChessGame(START_FEN);
      renderBoard();
    } else if (view === 'mods') {
      renderModsList();
      renderBoard();
    }
  }

  // Wire Event Listeners
  function init() {
    $('playerXpText').textContent = state.xp;
    $('playerLevelText').textContent = state.playerLevelLabel;
    $('soundToggleBtn').textContent = state.soundOn ? '🔊' : '🔇';

    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    // Audio Control Mixer Popover Wiring
    function updateAudioUI() {
      const mPct = Math.round(state.masterVolume * 100);
      const sPct = Math.round(state.sfxVolume * 100);
      const vPct = Math.round(state.voiceVolume * 100);
      if ($('masterVolRange')) $('masterVolRange').value = mPct;
      if ($('masterVolVal')) $('masterVolVal').textContent = `${mPct}%`;
      if ($('sfxVolRange')) $('sfxVolRange').value = sPct;
      if ($('sfxVolVal')) $('sfxVolVal').textContent = `${sPct}%`;
      if ($('voiceVolRange')) $('voiceVolRange').value = vPct;
      if ($('voiceVolVal')) $('voiceVolVal').textContent = `${vPct}%`;
      const isMutedAll = (!state.soundOn && !state.voiceOn) || mPct === 0;
      $('soundToggleBtn').textContent = isMutedAll ? '🔇' : '🔊';
      if ($('btnToggleSfxMute')) {
        $('btnToggleSfxMute').textContent = state.soundOn ? '🔊 أصوات القطع' : '🔇 أصوات القطع';
      }
    }
    updateAudioUI();

    $('soundToggleBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      if ($('audioPopover')) $('audioPopover').classList.toggle('hidden');
    });
    if ($('btnCloseAudioPop')) {
      $('btnCloseAudioPop').addEventListener('click', () => $('audioPopover').classList.add('hidden'));
    }
    document.addEventListener('click', (e) => {
      const pop = $('audioPopover');
      const wrap = document.querySelector('.audio-menu-wrap');
      if (pop && !pop.classList.contains('hidden') && wrap && !wrap.contains(e.target)) {
        pop.classList.add('hidden');
      }
    });
    if ($('masterVolRange')) $('masterVolRange').addEventListener('input', (e) => {
      state.masterVolume = Number(e.target.value) / 100;
      if (currentCoachAudio) currentCoachAudio.volume = getEffectiveVoiceVol();
      saveProgress(); updateAudioUI();
    });
    if ($('sfxVolRange')) $('sfxVolRange').addEventListener('input', (e) => {
      state.sfxVolume = Number(e.target.value) / 100;
      saveProgress(); updateAudioUI();
    });
    if ($('voiceVolRange')) $('voiceVolRange').addEventListener('input', (e) => {
      state.voiceVolume = Number(e.target.value) / 100;
      if (currentCoachAudio) currentCoachAudio.volume = getEffectiveVoiceVol();
      saveProgress(); updateAudioUI();
    });
    if ($('btnToggleSfxMute')) $('btnToggleSfxMute').addEventListener('click', () => {
      state.soundOn = !state.soundOn;
      saveProgress(); updateAudioUI();
    });
    if ($('btnTestSfx')) $('btnTestSfx').addEventListener('click', () => {
      playSound('move');
      setTimeout(() => playSound('capture'), 220);
    });

    // Talking Coach Picker & Voice Controls
    updateCoachHeaderUI();
    document.querySelectorAll('.coach-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        state.coachId = chip.dataset.coach;
        const coach = COACHES[state.coachId] || COACHES.levy;
        state.voiceLang = 'en';
        state.voiceName = '';
        saveProgress();
        updateCoachHeaderUI();
        $('coachExplanation').textContent = coach.intro;
        playOfflineClip(state.coachId, 'intro', coach.introEn || coach.intro, state.voiceOn);
      });
    });

    $('btnToggleVoice').addEventListener('click', () => {
      state.voiceOn = !state.voiceOn;
      if (!state.voiceOn) stopCoachAudio();
      saveProgress();
      updateCoachHeaderUI();
    });

    $('btnReplayVoice').addEventListener('click', () => {
      const coach = COACHES[state.coachId] || COACHES.levy;
      playOfflineClip(state.coachId, state.lastClipKey || 'intro', state.lastSpokenText || coach.introEn, true);
    });

    $('btnUndo').addEventListener('click', undoLastTurn);
    if ($('boardBanner')) $('boardBanner').addEventListener('click', hideBanner);
    if ($('fullscreenToggleBtn')) {
      $('fullscreenToggleBtn').addEventListener('click', () => {
        if (window.chrome && window.chrome.webview) {
          window.chrome.webview.postMessage('toggle-fullscreen');
        } else if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => {});
        } else {
          document.exitFullscreen?.().catch(() => {});
        }
      });
    }
    if ($('btnThreats')) $('btnThreats').addEventListener('click', () => {
      if (state.showThreats) hideThreats();
      else renderThreats(true);
    });
    if ($('btnCloseThreats')) $('btnCloseThreats').addEventListener('click', hideThreats);
    if ($('btnToggleEngine')) $('btnToggleEngine').addEventListener('click', () => {
      state.engineEnabled = !state.engineEnabled;
      updateEnginePanel();
    });

    // Individual Assistant Show/Hide Toggles
    const bindAssistToggle = (id, key) => {
      const btn = $(id);
      if (!btn) return;
      btn.addEventListener('click', () => {
        state[key] = !state[key];
        saveProgress();
        applyAssistantVisibility();
        renderBadgeOverlay();
        renderMoveHistory();
        if (key === 'showBrilliantOnly' && state.showBrilliantOnly) {
          highlightAvailableBrilliantMove(true);
        } else if (key === 'showMoveEval' && !state.showMoveEval && !state.showBrilliantOnly) {
          stopCoachAudio();
          state.arrows = [];
          renderArrows();
        }
        if (key === 'showEnginePanel') updateEnginePanel();
      });
    };
    bindAssistToggle('togMoveEval', 'showMoveEval');
    bindAssistToggle('togBrilliantOnly', 'showBrilliantOnly');
    bindAssistToggle('togEnginePanel', 'showEnginePanel');
    bindAssistToggle('togEvalBar', 'showEvalBar');
    bindAssistToggle('togEvalGraph', 'showEvalGraph');
    applyAssistantVisibility();

    // Chess.com-style Assistance Presets
    const presetRow = $('assistPresetRow');
    if (presetRow) {
      presetRow.querySelectorAll('.filter-chip').forEach(btn => {
        btn.addEventListener('click', () => {
          const p = btn.dataset.preset;
          presetRow.querySelectorAll('.filter-chip').forEach(b => b.classList.toggle('active', b === btn));
          if (p === 'challenge') {
            state.showMoveEval = false; state.showBrilliantOnly = false;
            state.showEnginePanel = false; state.showEvalBar = false; state.showEvalGraph = false;
          } else if (p === 'friendly') {
            state.showMoveEval = true; state.showBrilliantOnly = false;
            state.showEnginePanel = false; state.showEvalBar = true; state.showEvalGraph = true;
          } else {
            state.showMoveEval = true; state.showBrilliantOnly = false;
            state.showEnginePanel = true; state.showEvalBar = true; state.showEvalGraph = true;
          }
          saveProgress();
          applyAssistantVisibility();
          renderBadgeOverlay();
          renderMoveHistory();
          updateEnginePanel();
        });
      });
    }

    // Unified Settings & Player Profile Modal
    const openSettings = () => {
      if ($('profileNameInput')) $('profileNameInput').value = state.playerName || '';
      if ($('profileAvatarInput')) $('profileAvatarInput').value = state.playerAvatar || '👤';
      if ($('profileFlagSelect')) $('profileFlagSelect').value = state.playerFlag || '🇪🇬';
      updateProfileUI();
      if ($('settingsModal')) $('settingsModal').classList.remove('hidden');
    };
    const closeSettings = () => $('settingsModal')?.classList.add('hidden');
    if ($('btnOpenSettings')) $('btnOpenSettings').addEventListener('click', openSettings);
    if ($('sidebarProfileBtn')) $('sidebarProfileBtn').addEventListener('click', openSettings);
    if ($('closeSettingsBtn')) $('closeSettingsBtn').addEventListener('click', closeSettings);
    if ($('btnSettingsClose2')) $('btnSettingsClose2').addEventListener('click', closeSettings);
    if ($('btnSettingsFullscreen')) $('btnSettingsFullscreen').addEventListener('click', () => $('fullscreenToggleBtn')?.click());
    if ($('btnSaveProfile')) $('btnSaveProfile').addEventListener('click', () => {
      state.playerName = ($('profileNameInput')?.value || '').trim() || 'أنت';
      state.playerAvatar = ($('profileAvatarInput')?.value || '').trim() || '👤';
      state.playerFlag = $('profileFlagSelect')?.value || '🇪🇬';
      saveProgress();
      updatePlayerBars();
      closeSettings();
    });

    // Clean Side-Panel Sub-Tabs switcher (Game / Bots / Analysis / Online)
    const setSideSubTab = (tab) => {
      const vp = $('view-play');
      if (vp) vp.setAttribute('data-active-sptab', tab);
      document.querySelectorAll('#sideSubTabs .side-subtab').forEach(b => {
        b.classList.toggle('active', b.dataset.sptab === tab);
      });
      if (tab === 'online' && $('gameModeSelect') && $('gameModeSelect').value !== 'online') {
        $('onlinePanelCard')?.classList.remove('hidden');
      }
      if (tab === 'analysis') updateEnginePanel();
    };
    document.querySelectorAll('#sideSubTabs .side-subtab').forEach(btn => {
      btn.addEventListener('click', () => setSideSubTab(btn.dataset.sptab));
    });
    setSideSubTab('game');

    // Bottom Quick Action Bar & End-of-game Review Card
    if ($('btnQaResign')) $('btnQaResign').addEventListener('click', () => {
      if (state.gameMode === 'online' && state.onlineConnected) {
        $('btnOnlineResign')?.click();
      } else if (!state.game.getStatus().over && state.moveRecords.length > 0) {
        updateBotSpeech('lose', 'استسلمت! لا تقلق، راجع المباراة وشوف أين كانت الفرص.');
        $('endGameReviewCard')?.classList.remove('hidden');
        openSummaryModal();
      }
    });
    if ($('btnQaUndo')) $('btnQaUndo').addEventListener('click', () => $('btnUndo')?.click());
    if ($('btnQaHint')) $('btnQaHint').addEventListener('click', () => $('btnHint')?.click());
    if ($('btnQaPgn')) $('btnQaPgn').addEventListener('click', () => $('btnCopyPgn')?.click());
    if ($('btnQaSettings')) $('btnQaSettings').addEventListener('click', openSettings);
    if ($('btnEndGameReview')) $('btnEndGameReview').addEventListener('click', openSummaryModal);
    if ($('btnEndNewBot')) $('btnEndNewBot').addEventListener('click', () => {
      $('botRosterCard')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    if ($('btnEndRematch')) $('btnEndRematch').addEventListener('click', startNewGame);
    updateProfileUI();
    updateBotSpeech('start');
    if ($('engineSelect')) {
      $('engineSelect').value = state.engineKind || 'stockfish';
      $('engineSelect').addEventListener('change', (e) => {
        state.engineKind = e.target.value;
        saveProgress();
        updateEnginePanel();
      });
    }
    if ($('engineDepthSelect')) $('engineDepthSelect').addEventListener('change', (e) => {
      state.engineDepth = parseInt(e.target.value, 10) || 2;
      updateEnginePanel();
    });
    if ($('btnArchive')) $('btnArchive').addEventListener('click', () => {
      renderArchiveModal();
      $('archiveModal').classList.remove('hidden');
    });
    if ($('closeArchiveBtn')) $('closeArchiveBtn').addEventListener('click', () => $('archiveModal').classList.add('hidden'));
    if ($('closeArchiveBtn2')) $('closeArchiveBtn2').addEventListener('click', () => $('archiveModal').classList.add('hidden'));
    if ($('clearArchiveBtn')) $('clearArchiveBtn').addEventListener('click', () => {
      saveArchive([]);
      renderArchiveModal();
    });
    if ($('btnRetryMistakes')) $('btnRetryMistakes').addEventListener('click', startRetryMistakes);
    if ($('summaryRetryMistakesBtn')) $('summaryRetryMistakesBtn').addEventListener('click', () => {
      $('summaryModal').classList.add('hidden');
      startRetryMistakes();
    });
    if ($('pieceStyleSelect')) {
      $('pieceStyleSelect').value = state.pieceStyle;
      document.body.setAttribute('data-pieces', state.pieceStyle);
      $('pieceStyleSelect').addEventListener('change', (e) => {
        state.pieceStyle = e.target.value;
        document.body.setAttribute('data-pieces', state.pieceStyle);
        saveProgress();
        renderBoard();
      });
    }
    updateDailyGoalUI();
    $('btnHint').addEventListener('click', showHint);
    $('btnFlip').addEventListener('click', () => { state.flipped = !state.flipped; renderBoard(); });
    $('btnNewGame').addEventListener('click', startNewGame);
    $('btnShowSummary').addEventListener('click', openSummaryModal);
    if ($('btnCopyPgn')) $('btnCopyPgn').addEventListener('click', copyPgn);
    if ($('btnImportPgn')) $('btnImportPgn').addEventListener('click', importPgnDialog);
    if ($('btnLoadFen')) $('btnLoadFen').addEventListener('click', loadCustomFen);

    // Board Theme Picker
    applyBoardTheme(state.boardTheme);
    if ($('boardThemeSelect')) {
      $('boardThemeSelect').addEventListener('change', (e) => applyBoardTheme(e.target.value));
    }

    // Keyboard Shortcuts (ignored while typing inside inputs/selects)
    window.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      const k = e.key.toLowerCase();
      if (e.key === 'F11') {
        e.preventDefault();
        if (window.chrome && window.chrome.webview) {
          window.chrome.webview.postMessage('toggle-fullscreen');
        } else if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => {});
        } else {
          document.exitFullscreen?.().catch(() => {});
        }
        return;
      }
      if (e.key === 'Escape') {
        clearPremoves();
        state.selected = null; state.legalTargets = []; renderBoard();
      } else if (e.key === 'ArrowLeft') {
        if (state.view === 'play' && state.moveRecords.length > 0) {
          const cur = state.reviewIdx === null ? state.moveRecords.length - 1 : state.reviewIdx;
          jumpToReview(Math.max(-1, cur - 1));
        }
      } else if (e.key === 'ArrowRight') {
        if (state.view === 'play' && state.reviewIdx !== null) {
          const next = state.reviewIdx + 1;
          jumpToReview(next >= state.moveRecords.length - 1 ? null : next);
        }
      } else if (e.key === 'Home') {
        if (state.view === 'play' && state.moveRecords.length > 0) jumpToReview(-1);
      } else if (e.key === 'End') {
        if (state.view === 'play') jumpToReview(null);
      } else if (k === 'f') {
        state.flipped = !state.flipped; renderBoard();
      } else if (k === 'h') {
        showHint();
      } else if (k === 't') {
        if (state.showThreats) hideThreats(); else renderThreats(true);
      } else if (k === 'u') {
        undoLastTurn();
      }
    });
    $('closeSummaryBtn').addEventListener('click', () => $('summaryModal').classList.add('hidden'));
    $('summaryCloseBtn2').addEventListener('click', () => $('summaryModal').classList.add('hidden'));
    $('summaryNewGameBtn').addEventListener('click', () => { $('summaryModal').classList.add('hidden'); startNewGame(); });
    $('btnRetryLastMove').addEventListener('click', undoLastTurn);

    if ($('gameModeSelect')) $('gameModeSelect').addEventListener('change', startNewGame);
    if ($('timeControlSelect')) $('timeControlSelect').addEventListener('change', startNewGame);
    // Bot Rating Slider (100 - 3500 Elo) & Presets
    const setBotRating = (val, keepBot = false) => {
      const clamped = Math.max(100, Math.min(3500, Math.round(Number(val) / 50) * 50));
      state.aiRating = clamped;
      if (!keepBot) state.selectedBotId = '';
      if ($('aiRatingRange')) $('aiRatingRange').value = String(clamped);
      if ($('aiRatingVal')) $('aiRatingVal').textContent = String(clamped);
      document.querySelectorAll('.elo-btn').forEach(b => {
        b.classList.toggle('active', Number(b.dataset.elo) === clamped);
      });
      saveProgress();
      renderBotRoster();
      updatePlayerBars();
    };
    setBotRating(state.aiRating || 800, !!state.selectedBotId);
    renderBotRoster();
    if ($('aiRatingRange')) $('aiRatingRange').addEventListener('input', (e) => setBotRating(e.target.value, false));
    document.querySelectorAll('.elo-btn').forEach(btn => {
      btn.addEventListener('click', () => setBotRating(btn.dataset.elo, false));
    });

    $('aiLevelSelect').addEventListener('change', () => {
      state.aiLevel = parseInt($('aiLevelSelect').value, 10);
      updatePlayerBars();
    });
    $('playerColorSelect').addEventListener('change', startNewGame);

    // Game Review navigation buttons
    if ($('btnRevFirst')) $('btnRevFirst').addEventListener('click', () => jumpToReview(-1));
    if ($('btnRevPrev')) $('btnRevPrev').addEventListener('click', () => {
      if (state.moveRecords.length === 0) return;
      const cur = state.reviewIdx === null ? state.moveRecords.length - 1 : state.reviewIdx;
      jumpToReview(Math.max(-1, cur - 1));
    });
    if ($('btnRevNext')) $('btnRevNext').addEventListener('click', () => {
      if (state.reviewIdx === null) return;
      const next = state.reviewIdx + 1;
      jumpToReview(next >= state.moveRecords.length - 1 ? null : next);
    });
    if ($('btnRevLast')) $('btnRevLast').addEventListener('click', () => jumpToReview(null));

    // Drag & Drop Pieces (left mouse button when not in arrow mode — supports Premove!)
    const boardElDrag = $('chessBoard');
    boardElDrag.addEventListener('mousedown', e => {
      if (e.button === 2 && state.premoves.length) {
        // Right-click cancels queued premoves just like Chess.com
        clearPremoves();
      }
      if (e.button !== 0 || state.arrowMode) return;
      if (state.clockOver) return;
      if (state.view === 'play' && state.reviewIdx !== null) return;
      if (state.game.getStatus().over) return;

      const sqEl = e.target.closest('.square');
      if (!sqEl) return;
      const r = parseInt(sqEl.dataset.r, 10);
      const c = parseInt(sqEl.dataset.c, 10);
      const piece = state.game.board[r][c];

      const premoveDrag = isWaitingForOpponentTurn();
      if (premoveDrag) {
        const vBoard = getVirtualPremoveBoard();
        const vpc = vBoard[r]?.[c];
        if (!vpc || vpc.color !== state.playerColor) return;
        state.dragState = { fromR: r, fromC: c, startX: e.clientX, startY: e.clientY, moved: false, ghostEl: null, legal: [], isPremove: true, pieceObj: vpc };
        return;
      }
      if (!piece) return;

      if (state.aiThinking) return;
      if (state.view === 'play' && state.gameMode === 'ai' && state.game.turn !== state.playerColor) return;
      if (state.view === 'play' && state.gameMode === 'online' && (!state.onlineConnected || state.game.turn !== state.playerColor)) return;
      if (piece.color !== state.game.turn) return;

      const legal = state.game.getLegalMovesFrom(r, c);
      if (!legal.length) return;
      state.dragState = { fromR: r, fromC: c, startX: e.clientX, startY: e.clientY, moved: false, ghostEl: null, legal, isPremove: false };
    });

    window.addEventListener('mousemove', e => {
      const ds = state.dragState;
      if (!ds) return;
      if (!ds.moved && Math.hypot(e.clientX - ds.startX, e.clientY - ds.startY) > 6) {
        ds.moved = true;
        state.selected = { r: ds.fromR, c: ds.fromC };
        state.legalTargets = ds.isPremove ? [] : ds.legal;
        renderBoard();
        const p = ds.pieceObj || state.game.board[ds.fromR][ds.fromC];
        if (p) {
          const ghost = document.createElement('div');
          ghost.className = 'drag-ghost';
          ghost.innerHTML = getPieceSvg(p.type, p.color);
          document.body.appendChild(ghost);
          ds.ghostEl = ghost;
        }
      }
      if (ds.ghostEl) {
        ds.ghostEl.style.left = `${e.clientX}px`;
        ds.ghostEl.style.top = `${e.clientY}px`;
        document.querySelectorAll('.square.drag-over').forEach(sq => sq.classList.remove('drag-over'));
        const hoverEl = document.elementFromPoint(e.clientX, e.clientY);
        const hoverSq = hoverEl ? hoverEl.closest('.square') : null;
        if (hoverSq) hoverSq.classList.add('drag-over');
      }
    });

    window.addEventListener('mouseup', e => {
      const ds = state.dragState;
      if (!ds) return;
      state.dragState = null;
      document.querySelectorAll('.square.drag-over').forEach(sq => sq.classList.remove('drag-over'));
      if (ds.ghostEl) {
        ds.ghostEl.remove();
        ds.ghostEl = null;
      }
      if (!ds.moved) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const sqEl = el ? el.closest('.square') : null;
      if (!sqEl) {
        state.selected = null; state.legalTargets = []; renderBoard(); return;
      }
      const tr = parseInt(sqEl.dataset.r, 10);
      const tc = parseInt(sqEl.dataset.c, 10);
      if (ds.isPremove) {
        queuePremove(ds.fromR, ds.fromC, tr, tc, 'q');
        return;
      }
      const matching = ds.legal.filter(m => m.toR === tr && m.toC === tc);
      if (matching.length > 0) {
        if (matching[0].promo) {
          openPromotionModal(ds.fromR, ds.fromC, tr, tc, matching[0].color);
        } else {
          executeUserMove(ds.fromR, ds.fromC, tr, tc, null);
        }
      } else {
        state.selected = null; state.legalTargets = []; renderBoard();
      }
    });

    // ========= ONLINE PLAY WITH FRIENDS (PeerJS WebRTC) =========
    function setOnlineStatus(txt, connected = false) {
      state.onlineConnected = connected;
      if ($('onlineStatusTag')) $('onlineStatusTag').textContent = txt;
      if ($('btnLeaveRoom')) $('btnLeaveRoom').classList.toggle('hidden', !state.onlinePeer && !state.onlineConn);
    }

    function extractRoomCode(raw) {
      const s = String(raw || '').trim();
      const match = s.match(/room=([A-Za-z0-9_-]+)/i);
      if (match) return match[1].toUpperCase();
      return s.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase();
    }

    function makeInviteLink(code) {
      const host = (window.location.hostname || '').toLowerCase();
      const isLocal = !host || host === 'chess.academy' || host === 'localhost' || host === '127.0.0.1' || window.location.protocol === 'file:';
      const base = isLocal
        ? 'https://eng-mohammednasr.github.io/chess-academy/'
        : window.location.href.split('#')[0];
      return `${base}#room=${code}`;
    }

    function getPeerConfig() {
      return {
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:global.stun.twilio.com:3478' }
          ]
        }
      };
    }

    function copyTextSafe(val, okMsg) {
      const done = () => showBanner(okMsg, '#22c55e', 2000);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(val).then(done).catch(() => {
          try {
            const ta = document.createElement('textarea');
            ta.value = val;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
            done();
          } catch (_) {}
        });
      } else {
        try {
          const ta = document.createElement('textarea');
          ta.value = val;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
          done();
        } catch (_) {}
      }
    }

    function destroyOnline() {
      try { if (state.onlineConn) state.onlineConn.close(); } catch (_) {}
      try { if (state.onlinePeer) state.onlinePeer.destroy(); } catch (_) {}
      state.onlineConn = null;
      state.onlinePeer = null;
      state.onlineConnected = false;
      state.onlineRoomCode = '';
      state.onlineRole = '';
      if ($('onlineRoomInfo')) $('onlineRoomInfo').classList.add('hidden');
      setOnlineStatus('غير متصل', false);
    }

    function endOnlineGame(bannerText, color, resultLabel) {
      state.onlineGameEnded = true;
      state.premoves = [];
      stopClock();
      if ($('onlineReqBox')) $('onlineReqBox').classList.add('hidden');
      showBanner(bannerText, color);
      archiveCurrentGame(resultLabel);
      applyAssistantVisibility();
      updateEnginePanel();
      setTimeout(() => {
        if (state.view === 'play' && state.moveRecords.length > 0) openSummaryModal();
      }, 650);
    }

    function handleOnlineData(data) {
      if (!data || typeof data !== 'object') return;
      if (data.type === 'init') {
        state.playerColor = data.guestColor || 'b';
        state.timeControl = data.timeControl || '0';
        if ($('timeControlSelect')) $('timeControlSelect').value = state.timeControl;
        startNewGame();
        showBanner('✅ تم الاتصال بصاحبك! ابدأوا اللعب!', '#22c55e');
        setTimeout(() => { if (!state.game.getStatus().over && !state.onlineGameEnded) hideBanner(); }, 2200);
      } else if (data.type === 'move') {
        const move = state.game.makeMove(data.fromR, data.fromC, data.toR, data.toC, data.promo || 'q');
        if (move) {
          animatePieceSlide(move);
          state.lastMove = move;
          state.moveRecords.push({
            move,
            analysis: null,
            color: move.color,
            fenAfter: state.game.fen(),
            evalWhite: evaluateBoard(state.game)
          });
          if (move.isCheckmate) playSound('checkmate');
          else if (move.isCheck) playSound('check');
          else if (move.castle) playSound('castle');
          else if (move.captured) playSound('capture');
          else playSound('move');
          updateOpeningBadge();
          renderMoveHistory();
          renderEvalGraph();
          renderBoard();
          if (state.showThreats) renderThreats(false);
          updateClockUI();
          if (!checkGameEnd()) {
            tryExecuteQueuedPremove();
            setTimeout(() => updateEnginePanel(), 30);
          } else {
            stopClock();
          }
        }
      } else if (data.type === 'resign') {
        playSound('checkmate');
        endOnlineGame('🏆 صاحبك استسلم — أنت الفائز!', '#22c55e', 'فوز (استسلام)');
      } else if (data.type === 'takeback_req') {
        state.pendingOnlineReq = 'takeback';
        if ($('onlineReqText')) $('onlineReqText').textContent = '↩️ صاحبك يطلب التراجع عن آخر نقلة!';
        if ($('onlineReqBox')) $('onlineReqBox').classList.remove('hidden');
      } else if (data.type === 'takeback_acc') {
        performSingleUndo(1);
        showBanner('✅ صاحبك وافق — تم التراجع عندكم انتو الاتنين!', '#22c55e');
        setTimeout(() => hideBanner(), 2000);
      } else if (data.type === 'takeback_dec') {
        showBanner('✖ صاحبك رفض طلب التراجع.', '#f97316');
        setTimeout(() => hideBanner(), 2000);
      } else if (data.type === 'draw_req') {
        state.pendingOnlineReq = 'draw';
        if ($('onlineReqText')) $('onlineReqText').textContent = '🤝 صاحبك يعرض التعادل (Draw)!';
        if ($('onlineReqBox')) $('onlineReqBox').classList.remove('hidden');
      } else if (data.type === 'draw_acc') {
        playSound('book');
        endOnlineGame('🤝 انتهت المباراة بالتعادل بالاتفاق!', '#f59e0b', 'تعادل');
      } else if (data.type === 'draw_dec') {
        showBanner('✖ صاحبك رفض عرض التعادل.', '#f97316');
        setTimeout(() => hideBanner(), 2000);
      } else if (data.type === 'chat' && data.text) {
        appendChatMsg(data.text, false);
      } else if (data.type === 'rematch') {
        startNewGame();
        showBanner('🔄 بدأت مباراة جديدة!', '#22c55e');
        setTimeout(() => hideBanner(), 1800);
      }
    }

    function appendChatMsg(text, isMe) {
      const log = $('onlineChatLog');
      if (!log) return;
      const div = document.createElement('div');
      div.className = 'chat-msg ' + (isMe ? 'me' : 'them');
      div.textContent = (isMe ? 'أنت: ' : 'صاحبك: ') + text;
      log.appendChild(div);
      log.scrollTop = log.scrollHeight;
    }

    function sendOnlineChat(rawText) {
      const txt = String(rawText || '').trim().slice(0, 140);
      if (!txt || !state.onlineConnected || !state.onlineConn) return;
      state.onlineConn.send({ type: 'chat', text: txt });
      appendChatMsg(txt, true);
    }

    if ($('btnSendChat')) $('btnSendChat').addEventListener('click', () => {
      const inp = $('onlineChatInput');
      if (!inp) return;
      sendOnlineChat(inp.value);
      inp.value = '';
    });
    if ($('onlineChatInput')) $('onlineChatInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        sendOnlineChat(e.target.value);
        e.target.value = '';
      }
    });
    document.querySelectorAll('.quick-chat-btn').forEach(btn => {
      btn.addEventListener('click', () => sendOnlineChat(btn.dataset.msg));
    });

    function wireOnlineConn(conn, isHost) {
      state.onlineConn = conn;
      conn.on('open', () => {
        state.gameMode = 'online';
        if ($('gameModeSelect')) $('gameModeSelect').value = 'online';
        setOnlineStatus('متصل ✅', true);
        if ($('onlineMatchControls')) $('onlineMatchControls').classList.remove('hidden');
        if ($('onlineChatWrap')) $('onlineChatWrap').classList.remove('hidden');
        if (isHost) {
          const hostColor = $('playerColorSelect').value || 'w';
          state.playerColor = hostColor;
          const guestColor = hostColor === 'w' ? 'b' : 'w';
          conn.send({ type: 'init', guestColor, timeControl: $('timeControlSelect').value || '0' });
          startNewGame();
          showBanner('✅ صاحبك انضم للغرفة! ابدأوا اللعب!', '#22c55e', 3000);
        }
        applyAssistantVisibility();
      });
      conn.on('data', handleOnlineData);
      conn.on('error', (err) => {
        setOnlineStatus('خطأ اتصال', false);
        showBanner('⚠️ خطأ في الاتصال بصاحبك: ' + (err.type || err.message || ''), '#ef4444', 3500);
      });
      conn.on('close', () => {
        setOnlineStatus('انقطع الاتصال', false);
        if ($('onlineMatchControls')) $('onlineMatchControls').classList.add('hidden');
        showBanner('⚠️ انقطع اتصال صاحبك.', '#f97316', 3500);
      });
    }

    if ($('btnOnlineTakeback')) $('btnOnlineTakeback').addEventListener('click', () => {
      if (!state.onlineConnected || !state.onlineConn || state.onlineGameEnded) return;
      if (state.game.history.length === 0) return;
      state.onlineConn.send({ type: 'takeback_req' });
      showBanner('⏳ تم إرسال طلب التراجع لصاحبك...', '#f59e0b');
    });
    if ($('btnOnlineDraw')) $('btnOnlineDraw').addEventListener('click', () => {
      if (!state.onlineConnected || !state.onlineConn || state.onlineGameEnded) return;
      state.onlineConn.send({ type: 'draw_req' });
      showBanner('⏳ تم إرسال عرض التعادل لصاحبك...', '#f59e0b');
    });
    if ($('btnOnlineResign')) $('btnOnlineResign').addEventListener('click', () => {
      if (!state.onlineConnected || !state.onlineConn || state.onlineGameEnded) return;
      if (!confirm('متأكد إنك عاوز تستسلم وتنهي المباراة؟')) return;
      state.onlineConn.send({ type: 'resign' });
      playSound('blunder');
      endOnlineGame('🏳️ استسلمت — فاز صاحبك.', '#ef4444', 'خسارة (استسلام)');
    });
    if ($('btnOnlineRematch')) $('btnOnlineRematch').addEventListener('click', () => {
      if (!state.onlineConnected || !state.onlineConn) return;
      state.onlineConn.send({ type: 'rematch' });
      startNewGame();
      showBanner('🔄 بدأت مباراة جديدة!', '#22c55e');
      setTimeout(() => hideBanner(), 1800);
    });
    if ($('btnReqAccept')) $('btnReqAccept').addEventListener('click', () => {
      if ($('onlineReqBox')) $('onlineReqBox').classList.add('hidden');
      const req = state.pendingOnlineReq;
      state.pendingOnlineReq = '';
      if (!state.onlineConn) return;
      if (req === 'takeback') {
        state.onlineConn.send({ type: 'takeback_acc' });
        performSingleUndo(1);
        showBanner('✅ وافقت — تم التراجع عندكم انتو الاتنين!', '#22c55e');
        setTimeout(() => hideBanner(), 2000);
      } else if (req === 'draw') {
        state.onlineConn.send({ type: 'draw_acc' });
        endOnlineGame('🤝 انتهت المباراة بالتعادل بالاتفاق!', '#f59e0b', 'تعادل');
      }
    });
    if ($('btnReqDecline')) $('btnReqDecline').addEventListener('click', () => {
      if ($('onlineReqBox')) $('onlineReqBox').classList.add('hidden');
      const req = state.pendingOnlineReq;
      state.pendingOnlineReq = '';
      if (!state.onlineConn) return;
      state.onlineConn.send({ type: req === 'takeback' ? 'takeback_dec' : 'draw_dec' });
    });

    function createOnlineRoom() {
      if (typeof window.Peer === 'undefined') {
        alert('مكتبة PeerJS غير محملة. تأكد من وجود vendor/peerjs.min.js.');
        return;
      }
      destroyOnline();
      state.gameMode = 'online';
      if ($('gameModeSelect')) $('gameModeSelect').value = 'online';
      setSideSubTab('online');
      const code = 'CH' + Math.random().toString(36).slice(2, 7).toUpperCase();
      state.onlineRoomCode = code;
      state.onlineRole = 'host';
      setOnlineStatus('جاري إنشاء الغرفة...', false);

      const peer = new window.Peer('chessacad-' + code, getPeerConfig());
      state.onlinePeer = peer;
      peer.on('open', () => {
        setOnlineStatus('في انتظار صاحبك...', false);
        if ($('onlineRoomCodeOut')) $('onlineRoomCodeOut').value = code;
        if ($('onlineLinkOut')) $('onlineLinkOut').value = makeInviteLink(code);
        if ($('onlineRoomInfo')) $('onlineRoomInfo').classList.remove('hidden');
        showBanner('🔗 تم إنشاء الغرفة! انسخ اللينك وابعته لصاحبك.', '#22c55e', 3000);
      });
      peer.on('connection', conn => wireOnlineConn(conn, true));
      peer.on('disconnected', () => {
        try { peer.reconnect(); } catch (_) {}
      });
      peer.on('error', err => {
        setOnlineStatus('خطأ في الاتصال', false);
        showBanner('⚠️ تأكد من وجود إنترنت عند اللعب أونلاين: ' + (err.type || err.message), '#ef4444', 4500);
      });
    }

    function joinOnlineRoom(rawCode) {
      if (typeof window.Peer === 'undefined') {
        alert('مكتبة PeerJS غير محملة.');
        return;
      }
      const code = extractRoomCode(rawCode);
      if (!code) { showBanner('⚠️ أدخل كود غرفة أو لينك صحيح.', '#f59e0b', 3000); return; }
      destroyOnline();
      state.gameMode = 'online';
      if ($('gameModeSelect')) $('gameModeSelect').value = 'online';
      setSideSubTab('online');
      state.onlineRoomCode = code;
      state.onlineRole = 'guest';
      setOnlineStatus('جاري الاتصال بالغرفة...', false);

      const peer = new window.Peer(getPeerConfig());
      state.onlinePeer = peer;
      peer.on('open', () => {
        const conn = peer.connect('chessacad-' + code, { reliable: true });
        wireOnlineConn(conn, false);
      });
      peer.on('error', err => {
        setOnlineStatus('تعذر الاتصال', false);
        showBanner('⚠️ لم يتم العثور على الغرفة أو لا يوجد إنترنت: ' + (err.type || err.message), '#ef4444', 4500);
      });
    }

    if ($('btnCreateRoom')) $('btnCreateRoom').addEventListener('click', createOnlineRoom);
    if ($('btnLeaveRoom')) $('btnLeaveRoom').addEventListener('click', destroyOnline);
    if ($('btnJoinRoom')) $('btnJoinRoom').addEventListener('click', () => {
      joinOnlineRoom($('onlineJoinInput').value);
    });
    if ($('btnCopyRoomCode')) $('btnCopyRoomCode').addEventListener('click', () => {
      copyTextSafe($('onlineRoomCodeOut').value, '📋 تم نسخ كود الغرفة!');
    });
    if ($('btnCopyRoomLink')) $('btnCopyRoomLink').addEventListener('click', () => {
      copyTextSafe($('onlineLinkOut').value, '🔗 تم نسخ لينك الدعوة!');
    });

    // Auto-join if opened with #room=XXXX link
    const hashMatch = window.location.hash.match(/room=([A-Za-z0-9_-]+)/i);
    if (hashMatch) {
      state.gameMode = 'online';
      if ($('gameModeSelect')) $('gameModeSelect').value = 'online';
      setSideSubTab('online');
      if ($('onlinePanelCard')) $('onlinePanelCard').classList.remove('hidden');
      if ($('onlineJoinInput')) $('onlineJoinInput').value = hashMatch[1].toUpperCase();
      setTimeout(() => joinOnlineRoom(hashMatch[1]), 600);
    }

    $('btnLessonHint').addEventListener('click', showLessonHint);
    const advanceCategoryNext = (cat) => {
      const les = LESSONS[state.activeLessonIdx];
      if (state.activeLessonStep + 1 < les.steps.length) {
        loadLesson(state.activeLessonIdx, state.activeLessonStep + 1);
      } else {
        const items = getLessonsByCat(cat);
        const pos = items.findIndex(it => it.idx === state.activeLessonIdx);
        if (pos >= 0 && pos + 1 < items.length) {
          loadLesson(items[pos + 1].idx, 0);
        } else {
          showBanner('🏆 أحسنت! أنهيت كل تدريبات هذا القسم!', '#22c55e');
        }
      }
    };

    $('btnLessonNext').addEventListener('click', () => advanceCategoryNext('lessons'));
    const toggleQuizMode = (btnId) => {
      state.lessonQuizMode = !state.lessonQuizMode;
      ['btnOpeningQuiz', 'btnTrapQuiz'].forEach(id => {
        if ($(id)) $(id).classList.toggle('active', !!state.lessonQuizMode);
        if ($(id)) $(id).textContent = state.lessonQuizMode ? '🧠 اختبار: شغال' : '🧠 اختبار حفظ';
      });
      loadLesson(state.activeLessonIdx, 0);
    };
    if ($('btnOpeningQuiz')) $('btnOpeningQuiz').addEventListener('click', () => toggleQuizMode('btnOpeningQuiz'));
    if ($('btnTrapQuiz')) $('btnTrapQuiz').addEventListener('click', () => toggleQuizMode('btnTrapQuiz'));
    if ($('btnOpeningHint')) $('btnOpeningHint').addEventListener('click', showLessonHint);
    if ($('btnOpeningRestart')) $('btnOpeningRestart').addEventListener('click', () => loadLesson(state.activeLessonIdx, 0));
    if ($('btnOpeningNext')) $('btnOpeningNext').addEventListener('click', () => advanceCategoryNext('openings'));

    if ($('btnTrapHint')) $('btnTrapHint').addEventListener('click', showLessonHint);
    if ($('btnTrapRestart')) $('btnTrapRestart').addEventListener('click', () => loadLesson(state.activeLessonIdx, 0));
    if ($('btnTrapNext')) $('btnTrapNext').addEventListener('click', () => advanceCategoryNext('traps'));

    document.querySelectorAll('.filter-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        state.puzzleFilter = chip.dataset.filter;
        renderPuzzlesList();
      });
    });

    $('btnPuzzleHint').addEventListener('click', showPuzzleHint);
    if ($('btnPuzzlePlayBot')) $('btnPuzzlePlayBot').addEventListener('click', () => {
      const p = PUZZLES[state.activePuzzleIdx];
      if (p) playFenAgainstBot(p.fen, p.title);
    });
    if ($('btnOpeningPlayBot')) $('btnOpeningPlayBot').addEventListener('click', () => {
      const title = ($('openingActiveTitle')?.textContent || 'موقف افتتاحي').trim();
      playFenAgainstBot(state.game.fen(), title);
    });
    if ($('btnTrapPlayBot')) $('btnTrapPlayBot').addEventListener('click', () => {
      const title = ($('trapActiveTitle')?.textContent || 'موقف فخ').trim();
      playFenAgainstBot(state.game.fen(), title);
    });
    const renderReviewPage = () => {
      const list = $('rpMovesList');
      if (!list) return;
      const total = state.moveRecords.length;
      const avg = state.playerAccList.length
        ? (state.playerAccList.reduce((a, b) => a + b, 0) / state.playerAccList.length).toFixed(1) + '%'
        : '—';
      if ($('rpAccuracy')) $('rpAccuracy').textContent = avg;
      if ($('rpMiniCounts')) {
        const c = state.playerCounts;
        const items = [
          ['brilliant', '!!', '#14b8a6'],
          ['great', '!', '#3b82f6'],
          ['best', '★', '#22c55e'],
          ['excellent', '✓', '#84cc16'],
          ['book', '📖', '#d97706'],
          ['tricky', '🪤', '#a855f7'],
          ['inaccuracy', '?!', '#facc15'],
          ['mistake', '?', '#f97316'],
          ['miss', '✕', '#f43f5e'],
          ['blunder', '??', '#ef4444']
        ];
        $('rpMiniCounts').innerHTML = items
          .filter(([k]) => (c[k] || 0) > 0)
          .map(([k, sym, col]) => `<span class="rp-mini-pill" style="color:${col};border-color:${col}55">${sym} ${c[k]}</span>`)
          .join('');
      }
      const curIdx = state.reviewIdx === null ? total - 1 : state.reviewIdx;
      if ($('rpProgressText')) $('rpProgressText').textContent = total ? `${Math.max(0, curIdx + 1)} / ${total}` : '0 / 0';
      const curRec = curIdx >= 0 ? state.moveRecords[curIdx] : null;
      if (curRec && curRec.analysis) {
        const num = Math.floor(curIdx / 2) + 1;
        const side = curRec.color === 'w' ? `${num}.` : `${num}...`;
        const an = curRec.analysis;
        const isMate = curRec.move.isCheckmate;
        if ($('rpCurMove')) $('rpCurMove').textContent = `${side} ${curRec.move.san} (${curRec.color === state.playerColor ? 'أنت' : 'الخصم'})`;
        if ($('rpCurBadge')) {
          $('rpCurBadge').className = `class-badge ${isMate ? 'blunder' : an.cls.key}`;
          $('rpCurBadge').style.background = isMate ? '#e11d48' : '';
          $('rpCurBadge').textContent = isMate ? '# كش مات' : `${an.cls.symbol} ${an.cls.labelAr}`;
        }
        if ($('rpCurExplain')) $('rpCurExplain').textContent = an.explanationAr || '';
        const showBest = an.bestSan && an.bestSan !== curRec.move.san && ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(an.cls.key);
        if ($('rpCurBest')) $('rpCurBest').classList.toggle('hidden', !showBest);
        if (showBest && $('rpCurBestSan')) $('rpCurBestSan').textContent = an.bestSan;
      }

      const prevScroll = list.scrollTop;
      let html = '';
      for (let i = 0; i < total; i += 2) {
        const num = Math.floor(i / 2) + 1;
        const mkCell = (idx) => {
          const rec = state.moveRecords[idx];
          if (!rec) return '<div></div>';
          const an = rec.analysis;
          const isMate = rec.move.isCheckmate;
          const tagSym = isMate ? '# مات' : (an ? `${an.cls.symbol} ${an.cls.labelAr}` : '—');
          const tagCol = isMate ? '#e11d48' : (an ? an.cls.color : '#475569');
          const active = curIdx === idx ? 'active' : '';
          return `<div class="rp-move-cell ${active}" data-rpidx="${idx}"><span>${rec.move.san}</span><span class="rp-tag" style="background:${tagCol}">${tagSym}</span></div>`;
        };
        html += `<div class="rp-move-row"><div class="rp-move-num">${num}.</div>${mkCell(i)}${mkCell(i + 1)}</div>`;
      }
      list.innerHTML = html || '<div class="empty-hint">لا توجد نقلات للمراجعة.</div>';
      list.scrollTop = prevScroll;
      list.querySelectorAll('.rp-move-cell').forEach(el => {
        el.addEventListener('click', () => {
          const idx = parseInt(el.dataset.rpidx, 10);
          jumpToReview(idx);
          renderReviewPage();
        });
      });
      const activeEl = list.querySelector('.rp-move-cell.active');
      if (activeEl) {
        const top = activeEl.offsetTop - list.offsetTop;
        const bot = top + activeEl.offsetHeight;
        if (top < list.scrollTop) list.scrollTop = Math.max(0, top - 8);
        else if (bot > list.scrollTop + list.clientHeight) list.scrollTop = bot - list.clientHeight + 8;
      }
    };

    window.__renderReviewPage = renderReviewPage;

    const startInteractiveGameReview = () => {
      if (!state.moveRecords.length) return;
      if (state.gameMode === 'online') state.onlineGameEnded = true;
      ensureFullGameAnalysis();
      $('summaryModal')?.classList.add('hidden');
      $('view-play')?.classList.remove('active');
      $('view-review')?.classList.add('active');
      applyAssistantVisibility();
      const keySet = new Set(['brilliant', 'great', 'tricky', 'miss', 'mistake', 'blunder']);
      const firstKey = state.moveRecords.findIndex(r => r.analysis && keySet.has(r.analysis.cls.key));
      jumpToReview(firstKey >= 0 ? firstKey : 0);
      renderReviewPage();
    };

    const closeReviewPage = () => {
      $('view-review')?.classList.remove('active');
      $('view-play')?.classList.add('active');
      $('gameReviewBar')?.classList.add('hidden');
      jumpToReview(null);
    };

    if ($('btnCloseReviewPage')) $('btnCloseReviewPage').addEventListener('click', closeReviewPage);
    if ($('btnRpFirst')) $('btnRpFirst').addEventListener('click', () => { jumpToReview(0); renderReviewPage(); });
    if ($('btnRpLast')) $('btnRpLast').addEventListener('click', () => { jumpToReview(state.moveRecords.length - 1); renderReviewPage(); });
    if ($('btnRpPrev')) $('btnRpPrev').addEventListener('click', () => {
      const cur = state.reviewIdx === null ? state.moveRecords.length - 1 : state.reviewIdx;
      jumpToReview(Math.max(0, cur - 1));
      renderReviewPage();
    });
    if ($('btnRpNext')) $('btnRpNext').addEventListener('click', () => {
      const cur = state.reviewIdx === null ? -1 : state.reviewIdx;
      jumpToReview(Math.min(state.moveRecords.length - 1, cur + 1));
      renderReviewPage();
    });
    if ($('btnRpKey')) $('btnRpKey').addEventListener('click', () => {
      const keySet = new Set(['brilliant', 'great', 'tricky', 'miss', 'mistake', 'blunder']);
      const start = state.reviewIdx === null ? 0 : state.reviewIdx + 1;
      let nextIdx = -1;
      for (let i = start; i < state.moveRecords.length; i++) {
        if (state.moveRecords[i].analysis && keySet.has(state.moveRecords[i].analysis.cls.key)) { nextIdx = i; break; }
      }
      if (nextIdx < 0) nextIdx = state.moveRecords.findIndex(r => r.analysis && keySet.has(r.analysis.cls.key));
      if (nextIdx >= 0) { jumpToReview(nextIdx); renderReviewPage(); }
    });

    if ($('summaryStartWalkthroughBtn')) $('summaryStartWalkthroughBtn').addEventListener('click', startInteractiveGameReview);
    if ($('btnGrbPrev')) $('btnGrbPrev').addEventListener('click', () => {
      if (!state.moveRecords.length) return;
      const cur = state.reviewIdx === null ? state.moveRecords.length - 1 : state.reviewIdx;
      jumpToReview(Math.max(0, cur - 1));
    });
    if ($('btnGrbNext')) $('btnGrbNext').addEventListener('click', () => {
      if (!state.moveRecords.length) return;
      const cur = state.reviewIdx === null ? -1 : state.reviewIdx;
      jumpToReview(Math.min(state.moveRecords.length - 1, cur + 1));
    });
    if ($('btnGrbKey')) $('btnGrbKey').addEventListener('click', () => {
      const keySet = new Set(['brilliant', 'great', 'tricky', 'miss', 'mistake', 'blunder']);
      const start = state.reviewIdx === null ? 0 : state.reviewIdx + 1;
      let nextIdx = -1;
      for (let i = start; i < state.moveRecords.length; i++) {
        if (state.moveRecords[i].analysis && keySet.has(state.moveRecords[i].analysis.cls.key)) { nextIdx = i; break; }
      }
      if (nextIdx < 0) {
        nextIdx = state.moveRecords.findIndex(r => r.analysis && keySet.has(r.analysis.cls.key));
      }
      if (nextIdx >= 0) jumpToReview(nextIdx);
      else showBanner('ℹ️ لا توجد لحظات حاسمة أخرى — كل نقلاتك مستقرة!', '#81b64c', 2500);
    });
    if ($('btnGrbExit')) $('btnGrbExit').addEventListener('click', () => {
      $('gameReviewBar')?.classList.add('hidden');
      jumpToReview(null);
    });

    // Chess.com-style Arrow Keys to step through Game Review (Left/Right)
    document.addEventListener('keydown', (e) => {
      if (state.view !== 'play' || !state.moveRecords.length) return;
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (!$('view-review')?.classList.contains('active') && $('gameReviewBar')?.classList.contains('hidden') && state.reviewIdx === null) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const cur = state.reviewIdx === null ? -1 : state.reviewIdx;
        jumpToReview(Math.min(state.moveRecords.length - 1, cur + 1));
        renderReviewPage();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const cur = state.reviewIdx === null ? state.moveRecords.length - 1 : state.reviewIdx;
        jumpToReview(Math.max(0, cur - 1));
        renderReviewPage();
      }
    });

    if ($('summaryDeepReviewBtn')) $('summaryDeepReviewBtn').addEventListener('click', () => {
      if (!state.moveRecords.length) return;
      if (!window.StockfishBridge || !window.StockfishBridge.isAvailable()) {
        startInteractiveGameReview();
        return;
      }
      const btn = $('summaryDeepReviewBtn');
      const total = state.moveRecords.length;
      btn.disabled = true;
      let idx = 0;
      const finish = () => {
        btn.disabled = false;
        btn.textContent = '🧠 مراجعة Stockfish';
        updateStatsUI();
        renderMoveHistory();
        renderEvalGraph();
        startInteractiveGameReview();
      };
      const step = () => {
        if (idx >= total) { finish(); return; }
        btn.textContent = `⏳ جاري التحليل (${idx + 1}/${total})...`;
        const rec = state.moveRecords[idx];
        const fen = rec.fenAfter;
        const curIdx = idx;
        idx++;
        if (rec.move && rec.move.isCheckmate) {
          rec.evalWhite = rec.color === 'w' ? MATE_SCORE : -MATE_SCORE;
          setTimeout(step, 5);
          return;
        }
        let settled = false;
        const proceed = (pvList) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (pvList && pvList[0]) {
            rec.evalWhite = pvList[0].scoreWhite;
            if (curIdx > 0 && state.moveRecords[curIdx - 1] && typeof state.moveRecords[curIdx - 1].evalWhite === 'number') {
              const prevW = state.moveRecords[curIdx - 1].evalWhite;
              const delta = rec.color === 'w' ? (prevW - rec.evalWhite) : (rec.evalWhite - prevW);
              if (rec.analysis) {
                rec.analysis.evalAfterWhite = rec.evalWhite;
                rec.analysis.cpLoss = Math.max(0, Math.round(delta));
              }
            }
          }
          setTimeout(step, 10);
        };
        const timer = setTimeout(() => proceed(null), 1800);
        window.StockfishBridge.analyzeTopLines(fen, 8, 1, proceed);
      };
      step();
    });
    if ($('btnPlayModVsBot')) $('btnPlayModVsBot').addEventListener('click', () => {
      const fen = ($('mpFen') && $('mpFen').value.trim()) || state.game.fen();
      const title = ($('mpTitle') && $('mpTitle').value.trim()) || 'موقفك المخصص';
      playFenAgainstBot(fen, title);
    });
    if ($('btnToggleCoords')) {
      document.body.classList.toggle('hide-coords', !state.showCoords);
      $('btnToggleCoords').classList.toggle('active-opt', state.showCoords);
      $('btnToggleCoords').addEventListener('click', () => {
        state.showCoords = !state.showCoords;
        document.body.classList.toggle('hide-coords', !state.showCoords);
        $('btnToggleCoords').classList.toggle('active-opt', state.showCoords);
        saveProgress();
      });
    }
    if ($('btnToggleAnim')) {
      $('btnToggleAnim').classList.toggle('active-opt', state.moveAnim);
      $('btnToggleAnim').addEventListener('click', () => {
        state.moveAnim = !state.moveAnim;
        $('btnToggleAnim').classList.toggle('active-opt', state.moveAnim);
        saveProgress();
      });
    }
    $('btnPuzzleNext').addEventListener('click', () => {
      const next = (state.activePuzzleIdx + 1) % PUZZLES.length;
      loadPuzzle(next);
    });

    // ========= PUZZLE RUSH (3 LIVES, 03:00 TIMER) =========
    const rush = { active: false, score: 0, lives: 3, secs: 180, timer: null, queue: [] };
    function updateRushUI() {
      if ($('rushStats')) $('rushStats').classList.toggle('hidden', !rush.active);
      if ($('btnStartRush')) $('btnStartRush').classList.toggle('hidden', rush.active);
      if ($('rushScoreText')) $('rushScoreText').textContent = `✅ ${rush.score}`;
      if ($('rushLivesText')) $('rushLivesText').textContent = '❤️'.repeat(Math.max(0, rush.lives)) + '🖤'.repeat(Math.max(0, 3 - rush.lives));
      const mm = Math.floor(Math.max(0, rush.secs) / 60);
      const ss = String(Math.max(0, rush.secs) % 60).padStart(2, '0');
      if ($('rushTimerText')) $('rushTimerText').textContent = `⏱ ${String(mm).padStart(2, '0')}:${ss}`;
    }
    function stopRush(showMsg = false) {
      rush.active = false;
      if (rush.timer) { clearInterval(rush.timer); rush.timer = null; }
      updateRushUI();
      if (showMsg) {
        showBanner(`⚡ انتهى Puzzle Rush! نتيجتك: ${rush.score} لغز صحيح!`, '#f59e0b');
        addXp(rush.score * 15);
      }
    }
    function startRush() {
      rush.active = true;
      rush.score = 0;
      rush.lives = 3;
      rush.secs = 180;
      rush.queue = PUZZLES.map((_, i) => i).sort(() => Math.random() - 0.5);
      updateRushUI();
      if (rush.queue.length) loadPuzzle(rush.queue.shift());
      if (rush.timer) clearInterval(rush.timer);
      rush.timer = setInterval(() => {
        rush.secs--;
        updateRushUI();
        if (rush.secs <= 0) stopRush(true);
      }, 1000);
    }
    window.__rushHook = {
      onSolve: () => {
        if (!rush.active) return;
        rush.score++;
        updateRushUI();
        setTimeout(() => {
          if (!rush.active) return;
          if (!rush.queue.length) rush.queue = PUZZLES.map((_, i) => i).sort(() => Math.random() - 0.5);
          loadPuzzle(rush.queue.shift());
        }, 700);
      },
      onMistake: () => {
        if (!rush.active) return;
        rush.lives--;
        updateRushUI();
        if (rush.lives <= 0) stopRush(true);
      }
    };
    if ($('btnStartRush')) $('btnStartRush').addEventListener('click', startRush);
    if ($('btnStopRush')) $('btnStopRush').addEventListener('click', () => stopRush(false));

    // ========= ACHIEVEMENTS =========
    function renderAchievements() {
      const grid = $('achievementsGrid');
      const tag = $('achProgressTag');
      if (!grid) return;
      const doneTraps = LESSONS.filter(l => l.id.startsWith('trap-') && state.completedLessons.includes(l.id)).length;
      const doneOps = LESSONS.filter(l => l.id.startsWith('op-') && state.completedLessons.includes(l.id)).length;
      const totalTraps = LESSONS.filter(l => l.id.startsWith('trap-')).length;
      const totalOps = LESSONS.filter(l => l.id.startsWith('op-')).length;
      const list = [
        { icon: '🧩', title: 'أول لغز', sub: 'حل لغز واحد', ok: state.solvedPuzzles.length >= 1 },
        { icon: '🔥', title: 'قناص التكتيك', sub: 'حل 5 ألغاز', ok: state.solvedPuzzles.length >= 5 },
        { icon: '!!', title: 'عقل بريلينت', sub: 'احصل على نقلة !!', ok: (state.playerCounts?.brilliant || 0) >= 1 || state.solvedPuzzles.some(id => String(id).startsWith('b')) },
        { icon: '📖', title: 'بطل الافتتاحيات', sub: `أتمم ${Math.min(3, totalOps)} افتتاحيات`, ok: doneOps >= Math.min(3, totalOps) },
        { icon: '🪤', title: 'صائد الفخاخ', sub: `أتمم ${Math.min(3, totalTraps)} فخاخ`, ok: doneTraps >= Math.min(3, totalTraps) },
        { icon: '⭐', title: 'نجم الأكاديمية', sub: 'اجمع 300 XP', ok: state.xp >= 300 }
      ];
      const unlocked = list.filter(x => x.ok).length;
      if (tag) tag.textContent = `${unlocked} / ${list.length}`;
      grid.innerHTML = list.map(a => `
        <div class="ach-badge ${a.ok ? 'unlocked' : ''}">
          <div class="ach-icon">${a.icon}</div>
          <div>
            <div class="ach-title">${a.title}</div>
            <div class="ach-sub">${a.sub}</div>
          </div>
        </div>
      `).join('');
    }
    window.__renderAchievements = renderAchievements;
    renderAchievements();

    $('btnStartPlacement').addEventListener('click', startPlacement);
    $('btnNextPlacement').addEventListener('click', () => {
      if (state.placementIdx + 1 < PLACEMENT.length) {
        loadPlacementQuestion(state.placementIdx + 1);
      } else {
        finishPlacement();
      }
    });

    // Manual Arrows Toolbar
    const boardContainer = document.querySelector('.board-container');
    $('btnArrowMode').addEventListener('click', () => {
      state.arrowMode = !state.arrowMode;
      $('btnArrowMode').classList.toggle('active-mode', state.arrowMode);
      boardContainer.classList.toggle('arrow-mode', state.arrowMode);
      if (state.arrowMode) {
        state.selected = null;
        state.legalTargets = [];
        renderBoard();
      }
    });

    document.querySelectorAll('.arrow-colors .color-dot').forEach(dot => {
      dot.addEventListener('click', () => {
        document.querySelectorAll('.arrow-colors .color-dot').forEach(d => d.classList.remove('active'));
        dot.classList.add('active');
        state.arrowColor = dot.dataset.color;
      });
    });

    $('btnClearArrows').addEventListener('click', clearUserDrawings);

    // Disable browser context menu on the chess board so right-click draws arrows
    boardContainer.addEventListener('contextmenu', e => e.preventDefault());

    boardContainer.addEventListener('mousedown', e => {
      const isRight = e.button === 2;
      const isLeftArrow = e.button === 0 && state.arrowMode;
      if (!isRight && !isLeftArrow) return;
      const sq = getSquareFromPointerEvent(e);
      if (!sq) return;
      e.preventDefault();
      state.arrowDragFrom = sq;
      state.arrowPreview = null;
    });

    window.addEventListener('mousemove', e => {
      if (!state.arrowDragFrom) return;
      const sq = getSquareFromPointerEvent(e);
      if (!sq || sq === state.arrowDragFrom) {
        if (state.arrowPreview) { state.arrowPreview = null; renderArrows(); }
        return;
      }
      state.arrowPreview = { from: state.arrowDragFrom, to: sq, color: resolveArrowColor(e) };
      renderArrows();
    });

    window.addEventListener('mouseup', e => {
      if (!state.arrowDragFrom) return;
      const fromSq = state.arrowDragFrom;
      const toSq = getSquareFromPointerEvent(e);
      const color = resolveArrowColor(e);
      state.arrowDragFrom = null;
      state.arrowPreview = null;

      if (toSq && toSq !== fromSq) {
        toggleUserArrow(fromSq, toSq, color);
      } else if (toSq && toSq === fromSq) {
        toggleUserHighlight(toSq, color);
      } else {
        renderArrows();
      }
    });

    // Mods Manager & Creator Wiring
    document.querySelectorAll('[data-modtab]').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('[data-modtab]').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        const target = tab.dataset.modtab;
        ['puzzle', 'coach', 'theme'].forEach(k => {
          const el = $(`modForm-${k}`);
          if (el) el.classList.toggle('hidden', k !== target);
        });
      });
    });

    if ($('btnUseCurrentFen')) $('btnUseCurrentFen').addEventListener('click', () => {
      $('mpFen').value = state.game.fen();
    });

    if ($('btnSavePuzzleMod')) $('btnSavePuzzleMod').addEventListener('click', () => {
      const title = $('mpTitle').value.trim();
      const fen = $('mpFen').value.trim();
      const exp = $('mpExpected').value.trim().toLowerCase();
      if (!title || !fen || !exp) { alert('أكمل اسم اللغز + كود FEN + النقلة الصحيحة.'); return; }
      try {
        const test = new ChessGame(fen);
        const legals = test.generateLegalMoves().map(m => rcToSq(m.fromR, m.fromC) + rcToSq(m.toR, m.toC) + (m.promo || ''));
        if (!legals.includes(exp) && !legals.some(l => l.startsWith(exp))) {
          alert(`النقلة "${exp}" غير قانونية في هذا الموقف! تأكد من الإحداثيات مثل e1e8.`);
          return;
        }
      } catch (_) { alert('كود FEN غير صحيح.'); return; }
      userMods.push({
        id: 'mod_p_' + Date.now(),
        type: 'puzzle',
        enabled: true,
        title,
        fen,
        expected: [exp],
        prompt: $('mpPrompt').value.trim() || 'جد أفضل نقلة في هذا الموقف!',
        hint: $('mpHint').value.trim() || '',
        explain: 'رائع! حللت لغزك المخصص بنجاح!'
      });
      saveMods(userMods);
      applyAllMods();
      $('mpTitle').value = ''; $('mpExpected').value = ''; $('mpPrompt').value = ''; $('mpHint').value = '';
      alert('✅ تم إضافة اللغز كمود! ستجده الآن داخل تبويب «ألغاز تكتيكية».');
    });

    if ($('btnSaveCoachMod')) $('btnSaveCoachMod').addEventListener('click', () => {
      const name = $('mcName').value.trim();
      if (!name) { alert('اكتب اسم الكوتش أولاً.'); return; }
      const id = 'mod_c_' + Date.now();
      userMods.push({
        id,
        type: 'coach',
        enabled: true,
        name,
        icon: $('mcIcon').value.trim() || '😎',
        introEn: $('mcIntroEn').value.trim() || `Hey! ${name} is here!`,
        brilliantEn: $('mcBrilliantEn').value.trim() || 'INCREDIBLE MOVE!',
        blunderEn: $('mcBlunderEn').value.trim() || 'OH NO! Huge blunder!',
        blunderAr: $('mcBlunderAr').value.trim() || 'بلندر كبير! راجع قطعك غير المحمية.'
      });
      saveMods(userMods);
      applyAllMods();
      $('mcName').value = ''; $('mcIntroEn').value = ''; $('mcBrilliantEn').value = ''; $('mcBlunderEn').value = ''; $('mcBlunderAr').value = '';
      alert('✅ تم إضافة الكوتش! ستجده الآن في قائمة الكوتشز داخل تبويب «العب مع المدرب».');
    });

    if ($('btnSaveThemeMod')) $('btnSaveThemeMod').addEventListener('click', () => {
      const name = $('mtName').value.trim();
      if (!name) { alert('اكتب اسم الثيم أولاً.'); return; }
      const id = 'mod_t_' + Date.now();
      userMods.push({
        id,
        type: 'theme',
        enabled: true,
        name,
        light: $('mtLight').value,
        dark: $('mtDark').value
      });
      saveMods(userMods);
      applyAllMods();
      applyBoardTheme(id);
      $('mtName').value = '';
      alert('✅ تم إنشاء وتفعيل ثيم الرقعة الجديد!');
    });

    if ($('btnExportMods')) $('btnExportMods').addEventListener('click', exportModsJson);
    if ($('btnImportMod')) $('btnImportMod').addEventListener('click', () => $('modFileInput').click());
    if ($('modFileInput')) $('modFileInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(String(reader.result));
          const arr = Array.isArray(data) ? data : [data];
          let added = 0;
          arr.forEach(item => {
            if (item && ['puzzle', 'coach', 'theme'].includes(item.type)) {
              userMods.push({ ...item, id: item.id || ('mod_' + Date.now() + '_' + added), enabled: true });
              added++;
            }
          });
          saveMods(userMods);
          applyAllMods();
          alert(`✅ تم استيراد ${added} مود بنجاح!`);
        } catch (_) {
          alert('ملف المود غير صالح (يجب أن يكون بصيغة JSON صحيحة).');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    applyAllMods();
    applyBoardTheme(state.boardTheme);
    renderLessonsList();
    renderPuzzlesList();
    startNewGame();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
