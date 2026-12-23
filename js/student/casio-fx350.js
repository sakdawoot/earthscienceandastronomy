// #region JS: 14. CASIO fx-350MS Controller
/* ==================== เครื่องคิดเลขวิทยาศาสตร์ CASIO fx-350MS (ใช้งานได้จริงทุกปุ่ม 100%) ==================== */
const FX350 = {
  tokens: [],
  cursor: 0,
  shift: false,
  alpha: false,
  hyp: false,
  stoPending: false,
  rclPending: false,
  overwriteMode: false,
  angleMode: 'DEG',    // DEG | RAD | GRA
  fmtMode: 'NORM',     // NORM | FIX | SCI
  fixDigits: 4,
  sciDigits: 5,
  menu: null,          // null | 'ANGLE' | 'FMT' | 'FIX_N' | 'SCI_N' | 'CLR' | 'DRG'
  ans: 0,
  lastVal: 0,
  lastResultKind: 'DEC', // DEC | MIX | IMP | DMS | ENG | PAIR
  lastPairText: '',
  engOffset: 0,
  showingResult: false,
  headerNote: '',
  history: [],
  histIdx: -1,
  mem: { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, X: 0, Y: 0, M: 0 }
};

function initFx350Calculator() {
  initFx350Draggable();
  fx350Render();
}

function initFx350Draggable() {
  const panel = document.getElementById('floatingCalc');
  const handle = document.getElementById('fx350DragHandle');
  if (!panel || !handle) return;

  let dragging = false;
  let startX = 0, startY = 0, origLeft = 0, origTop = 0;

  const onStart = (cx, cy) => {
    markCalcInteraction();
    const rect = panel.getBoundingClientRect();
    dragging = true;
    IS_DRAGGING_CALC = true;
    startX = cx;
    startY = cy;
    origLeft = rect.left;
    origTop = rect.top;
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    panel.style.left = origLeft + 'px';
    panel.style.top = origTop + 'px';
  };

  const onMove = (cx, cy) => {
    if (!dragging) return;
    markCalcInteraction();
    const maxX = Math.max(4, window.innerWidth - panel.offsetWidth - 4);
    const maxY = Math.max(4, window.innerHeight - panel.offsetHeight - 4);
    panel.style.left = Math.min(maxX, Math.max(4, origLeft + (cx - startX))) + 'px';
    panel.style.top = Math.min(maxY, Math.max(4, origTop + (cy - startY))) + 'px';
  };

  const onEnd = () => {
    if (dragging) {
      dragging = false;
      IS_DRAGGING_CALC = false;
      markCalcInteraction();
    }
  };

  handle.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    onStart(e.clientX, e.clientY);
  });
  window.addEventListener('mousemove', (e) => onMove(e.clientX, e.clientY));
  window.addEventListener('mouseup', onEnd);

  handle.addEventListener('touchstart', (e) => {
    if (e.target.closest('button') || !e.touches.length) return;
    onStart(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (!dragging || !e.touches.length) return;
    onMove(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });
  window.addEventListener('touchend', onEnd);
  window.addEventListener('touchcancel', onEnd);
}

function toggleCalculator() {
  markCalcInteraction();
  const panel = document.getElementById('floatingCalc');
  panel.classList.toggle('hidden');
  if (!panel.classList.contains('hidden')) {
    fx350Render();
  }
}

function fx350ToggleMinimize() {
  markCalcInteraction();
  document.getElementById('floatingCalc').classList.toggle('minimized');
}

function fx350ClearModes() {
  FX350.shift = false;
  FX350.alpha = false;
  FX350.hyp = false;
  FX350.stoPending = false;
  FX350.rclPending = false;
}

function fx350ToggleShift() {
  markCalcInteraction();
  FX350.shift = !FX350.shift;
  if (FX350.shift) {
    FX350.alpha = false;
    FX350.stoPending = false;
    FX350.rclPending = false;
  }
  fx350Render();
}

function fx350ToggleAlpha() {
  markCalcInteraction();
  FX350.alpha = !FX350.alpha;
  if (FX350.alpha) {
    FX350.shift = false;
    FX350.stoPending = false;
    FX350.rclPending = false;
  }
  fx350Render();
}

function fx350ModeKey() {
  markCalcInteraction();
  if (FX350.shift) {
    fx350ClearModes();
    FX350.menu = 'CLR';
    fx350Render();
    return;
  }
  fx350ClearModes();
  if (FX350.menu === null) FX350.menu = 'ANGLE';
  else if (FX350.menu === 'ANGLE') FX350.menu = 'FMT';
  else FX350.menu = null;
  fx350Render();
}

function fx350HandleMenuDigit(d) {
  const m = FX350.menu;
  if (m === 'ANGLE') {
    if (d === '1') FX350.angleMode = 'DEG';
    else if (d === '2') FX350.angleMode = 'RAD';
    else if (d === '3') FX350.angleMode = 'GRA';
    else return;
    FX350.menu = null;
    fx350Render();
    return;
  }
  if (m === 'FMT') {
    if (d === '1') { FX350.menu = 'FIX_N'; fx350Render(); return; }
    if (d === '2') { FX350.menu = 'SCI_N'; fx350Render(); return; }
    if (d === '3') { FX350.fmtMode = 'NORM'; FX350.menu = null; fx350Render(); return; }
    return;
  }
  if (m === 'FIX_N') {
    if (/^[0-9]$/.test(d)) {
      FX350.fmtMode = 'FIX';
      FX350.fixDigits = Number(d);
      FX350.menu = null;
      fx350Render();
    }
    return;
  }
  if (m === 'SCI_N') {
    if (/^[0-9]$/.test(d)) {
      FX350.fmtMode = 'SCI';
      FX350.sciDigits = Number(d) === 0 ? 10 : Number(d);
      FX350.menu = null;
      fx350Render();
    }
    return;
  }
  if (m === 'CLR') {
    if (d === '1') {
      FX350.mem = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, X: 0, Y: 0, M: 0 };
      FX350.menu = null;
      FX350.showingResult = true;
      FX350.headerNote = 'Mem clear';
      FX350.tokens = [];
      FX350.cursor = 0;
      FX350.lastVal = 0;
      FX350.lastResultKind = 'DEC';
    } else if (d === '2') {
      FX350.angleMode = 'DEG';
      FX350.fmtMode = 'NORM';
      FX350.menu = null;
      FX350.showingResult = true;
      FX350.headerNote = 'Mode clear';
      FX350.tokens = [];
      FX350.cursor = 0;
      FX350.lastVal = 0;
      FX350.lastResultKind = 'DEC';
    } else if (d === '3') {
      FX350.mem = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, X: 0, Y: 0, M: 0 };
      FX350.angleMode = 'DEG';
      FX350.fmtMode = 'NORM';
      FX350.ans = 0;
      FX350.history = [];
      FX350.histIdx = -1;
      FX350.menu = null;
      FX350.showingResult = true;
      FX350.headerNote = 'Reset All';
      FX350.tokens = [];
      FX350.cursor = 0;
      FX350.lastVal = 0;
      FX350.lastResultKind = 'DEC';
    }
    fx350Render();
    return;
  }
  if (m === 'DRG') {
    FX350.menu = null;
    if (d === '1') fx350Insert(['°deg']);
    else if (d === '2') fx350Insert(['ʳ']);
    else if (d === '3') fx350Insert(['ᵍ']);
    else fx350Render();
  }
}

function fx350Insert(toks, continueFromAns) {
  FX350.menu = null;
  if (FX350.showingResult) {
    FX350.showingResult = false;
    FX350.headerNote = '';
    if (continueFromAns) {
      FX350.tokens = ['Ans'];
      FX350.cursor = 1;
    } else {
      FX350.tokens = [];
      FX350.cursor = 0;
    }
  }
  if (FX350.overwriteMode && FX350.cursor < FX350.tokens.length) {
    FX350.tokens.splice(FX350.cursor, 1, ...toks);
  } else {
    FX350.tokens.splice(FX350.cursor, 0, ...toks);
  }
  FX350.cursor += toks.length;
  fx350ClearModes();
  fx350Render();
}

function fx350NumKey(ch) {
  markCalcInteraction();
  if (FX350.menu) {
    fx350HandleMenuDigit(ch);
    return;
  }
  if (FX350.shift) {
    if (ch === '0') {
      fx350ClearModes();
      const base = FX350.showingResult ? FX350.lastVal : FX350.ans;
      let rounded = base;
      if (FX350.fmtMode === 'FIX') rounded = Number(base.toFixed(FX350.fixDigits));
      else if (FX350.fmtMode === 'SCI') rounded = Number(base.toPrecision(FX350.sciDigits));
      else rounded = Number(base.toPrecision(10));
      FX350.ans = rounded;
      FX350.lastVal = rounded;
      FX350.lastResultKind = 'DEC';
      FX350.showingResult = true;
      FX350.headerNote = 'Rnd(Ans)';
      FX350.tokens = [];
      FX350.cursor = 0;
      fx350Render();
      return;
    }
    if (ch === '.') {
      const rStr = Math.random().toFixed(3);
      fx350Insert(rStr.split(''));
      return;
    }
    fx350ClearModes();
  }
  fx350Insert([ch]);
}

function fx350OpKey(op) {
  markCalcInteraction();
  if (FX350.menu) { FX350.menu = null; }
  fx350Insert([op], true);
}

function fx350DelKey() {
  markCalcInteraction();
  if (FX350.menu) {
    FX350.menu = null;
    fx350Render();
    return;
  }
  if (FX350.shift) {
    FX350.shift = false;
    FX350.overwriteMode = !FX350.overwriteMode;
    fx350Render();
    return;
  }
  fx350ClearModes();
  if (FX350.showingResult) {
    if (FX350.history.length > 0) {
      FX350.tokens = FX350.history[FX350.history.length - 1].tokens.slice();
      FX350.cursor = FX350.tokens.length;
      FX350.showingResult = false;
      FX350.headerNote = '';
    } else {
      return;
    }
  }
  if (FX350.cursor > 0 && FX350.tokens.length > 0) {
    FX350.tokens.splice(FX350.cursor - 1, 1);
    FX350.cursor -= 1;
  }
  fx350Render();
}

function fx350AC(allowOff) {
  markCalcInteraction();
  if (allowOff && FX350.shift) {
    fx350ClearModes();
    FX350.menu = null;
    document.getElementById('floatingCalc').classList.add('hidden');
    return;
  }
  FX350.tokens = [];
  FX350.cursor = 0;
  FX350.menu = null;
  FX350.showingResult = false;
  FX350.headerNote = '';
  FX350.lastVal = 0;
  FX350.lastResultKind = 'DEC';
  FX350.engOffset = 0;
  FX350.overwriteMode = false;
  fx350ClearModes();
  fx350Render();
}

function fx350Replay(dir) {
  markCalcInteraction();
  if (FX350.menu) {
    FX350.menu = null;
    fx350Render();
    return;
  }
  if (dir === 'LEFT') {
    if (FX350.showingResult && FX350.history.length > 0) {
      FX350.tokens = FX350.history[FX350.history.length - 1].tokens.slice();
      FX350.cursor = FX350.tokens.length;
      FX350.showingResult = false;
      FX350.headerNote = '';
    } else if (FX350.cursor > 0) {
      FX350.cursor -= 1;
    }
  } else if (dir === 'RIGHT') {
    if (FX350.showingResult && FX350.history.length > 0) {
      FX350.tokens = FX350.history[FX350.history.length - 1].tokens.slice();
      FX350.cursor = 0;
      FX350.showingResult = false;
      FX350.headerNote = '';
    } else if (FX350.cursor < FX350.tokens.length) {
      FX350.cursor += 1;
    }
  } else if (dir === 'UP') {
    if (FX350.history.length > 0) {
      if (FX350.histIdx < 0) FX350.histIdx = FX350.history.length - 1;
      else if (FX350.histIdx > 0) FX350.histIdx -= 1;
      const h = FX350.history[FX350.histIdx];
      FX350.tokens = h.tokens.slice();
      FX350.cursor = FX350.tokens.length;
      FX350.showingResult = false;
      FX350.headerNote = '';
      FX350.lastVal = h.val;
      FX350.lastResultKind = h.kind;
      FX350.lastPairText = h.pairText || '';
    }
  } else if (dir === 'DOWN') {
    if (FX350.history.length > 0 && FX350.histIdx >= 0) {
      if (FX350.histIdx < FX350.history.length - 1) {
        FX350.histIdx += 1;
        const h = FX350.history[FX350.histIdx];
        FX350.tokens = h.tokens.slice();
        FX350.cursor = FX350.tokens.length;
        FX350.showingResult = false;
        FX350.headerNote = '';
        FX350.lastVal = h.val;
        FX350.lastResultKind = h.kind;
        FX350.lastPairText = h.pairText || '';
      } else {
        FX350.histIdx = -1;
        fx350AC(false);
        return;
      }
    }
  }
  fx350Render();
}

function fx350VarOperation(varName) {
  if (FX350.stoPending) {
    FX350.stoPending = false;
    let val = FX350.lastVal;
    let label = 'Ans';
    if (!FX350.showingResult && FX350.tokens.length > 0) {
      try {
        const ev = fx350EvaluateTokens(FX350.tokens);
        val = ev.val;
        label = fx350TokensToPlain(FX350.tokens);
      } catch (err) {
        fx350ShowError(err.message);
        return true;
      }
    }
    FX350.mem[varName] = val;
    FX350.ans = val;
    FX350.lastVal = val;
    FX350.lastResultKind = 'DEC';
    FX350.showingResult = true;
    FX350.headerNote = `${label}→${varName}`;
    FX350.tokens = [];
    FX350.cursor = 0;
    fx350ClearModes();
    fx350Render();
    return true;
  }
  if (FX350.rclPending) {
    FX350.rclPending = false;
    const val = FX350.mem[varName] || 0;
    FX350.ans = val;
    FX350.lastVal = val;
    FX350.lastResultKind = 'DEC';
    FX350.showingResult = true;
    FX350.headerNote = `${varName}=`;
    FX350.tokens = [];
    FX350.cursor = 0;
    fx350ClearModes();
    fx350Render();
    return true;
  }
  return false;
}

function fx350SciKey(code) {
  markCalcInteraction();
  if (FX350.menu) FX350.menu = null;

  const S = FX350.shift;
  const A = FX350.alpha;
  const H = FX350.hyp;

  const varKeyMap = {
    NEG: 'A', DMS: 'B', HYP: 'C', SIN: 'D', COS: 'E', TAN: 'F',
    RPAREN: 'X', COMMA: 'Y', MPLUS: 'M'
  };

  if ((FX350.stoPending || FX350.rclPending) && varKeyMap[code]) {
    fx350VarOperation(varKeyMap[code]);
    return;
  }
  if (A && varKeyMap[code]) {
    fx350Insert([varKeyMap[code]]);
    return;
  }
  if (A && code === 'LN') {
    fx350Insert(['e']);
    return;
  }

  FX350.stoPending = false;
  FX350.rclPending = false;

  switch (code) {
    case 'INV':
      fx350Insert([S ? '!' : '⁻¹'], true);
      break;
    case 'NCR':
      fx350Insert([S ? 'nPr' : 'nCr'], true);
      break;
    case 'POL':
      fx350Insert([S ? 'Rec(' : 'Pol(']);
      break;
    case 'CUBE':
      if (S) fx350Insert(['³√(']);
      else fx350Insert(['³'], true);
      break;
    case 'ABC':
      if (FX350.showingResult) {
        fx350ClearModes();
        if (S) {
          FX350.lastResultKind = (FX350.lastResultKind === 'IMP') ? 'MIX' : 'IMP';
        } else {
          FX350.lastResultKind = (FX350.lastResultKind === 'MIX' || FX350.lastResultKind === 'IMP') ? 'DEC' : 'MIX';
        }
        fx350Render();
      } else {
        fx350Insert(['⌟']);
      }
      break;
    case 'SQRT':
      fx350Insert(['√(']);
      break;
    case 'SQR':
      fx350Insert(['²'], true);
      break;
    case 'POW':
      fx350Insert([S ? 'ˣ√' : '^'], true);
      break;
    case 'LOG':
      fx350Insert([S ? '10^(' : 'log(']);
      break;
    case 'LN':
      fx350Insert([S ? 'e^(' : 'ln(']);
      break;
    case 'NEG':
      fx350Insert(['-']);
      break;
    case 'DMS':
      if (FX350.showingResult) {
        fx350ClearModes();
        if (S) FX350.lastResultKind = 'DEC';
        else FX350.lastResultKind = (FX350.lastResultKind === 'DMS') ? 'DEC' : 'DMS';
        fx350Render();
      } else {
        fx350Insert(['°dms']);
      }
      break;
    case 'HYP':
      FX350.hyp = !FX350.hyp;
      FX350.shift = false;
      FX350.alpha = false;
      fx350Render();
      break;
    case 'SIN':
      fx350Insert([H ? (S ? 'sinh⁻¹(' : 'sinh(') : (S ? 'sin⁻¹(' : 'sin(')]);
      break;
    case 'COS':
      fx350Insert([H ? (S ? 'cosh⁻¹(' : 'cosh(') : (S ? 'cos⁻¹(' : 'cos(')]);
      break;
    case 'TAN':
      fx350Insert([H ? (S ? 'tanh⁻¹(' : 'tanh(') : (S ? 'tan⁻¹(' : 'tan(')]);
      break;
    case 'RCL':
      FX350.alpha = false;
      FX350.hyp = false;
      if (S) {
        FX350.shift = false;
        FX350.stoPending = true;
        FX350.rclPending = false;
      } else {
        FX350.rclPending = true;
        FX350.stoPending = false;
      }
      fx350Render();
      break;
    case 'ENG':
      fx350ClearModes();
      if (FX350.showingResult) {
        if (FX350.lastResultKind !== 'ENG') {
          FX350.lastResultKind = 'ENG';
          FX350.engOffset = S ? -1 : 0;
        } else {
          FX350.engOffset += (S ? -1 : 1);
        }
        fx350Render();
      }
      break;
    case 'LPAREN':
      fx350Insert(['(']);
      break;
    case 'RPAREN':
      fx350Insert([')']);
      break;
    case 'COMMA':
      fx350Insert([',']);
      break;
    case 'MPLUS': {
      let val = FX350.lastVal;
      let label = 'Ans';
      if (!FX350.showingResult && FX350.tokens.length > 0) {
        try {
          const ev = fx350EvaluateTokens(FX350.tokens);
          val = ev.val;
          label = fx350TokensToPlain(FX350.tokens);
        } catch (err) {
          fx350ShowError(err.message);
          return;
        }
      }
      FX350.mem.M += (S ? -val : val);
      FX350.ans = val;
      FX350.lastVal = val;
      FX350.lastResultKind = 'DEC';
      FX350.showingResult = true;
      FX350.headerNote = `${label} ${S ? 'M-' : 'M+'}`;
      FX350.tokens = [];
      FX350.cursor = 0;
      fx350ClearModes();
      fx350Render();
      break;
    }
    case 'EXP':
      if (S) fx350Insert(['π']);
      else fx350Insert(['EXP']);
      break;
    case 'ANS':
      if (S) {
        fx350ClearModes();
        FX350.menu = 'DRG';
        fx350Render();
      } else {
        fx350Insert(['Ans']);
      }
      break;
  }
}

function fx350EqualKey() {
  markCalcInteraction();
  if (FX350.menu) {
    FX350.menu = null;
    fx350Render();
    return;
  }
  if (FX350.shift) {
    fx350Insert(['%'], true);
    return;
  }
  fx350ClearModes();

  if (FX350.showingResult || FX350.tokens.length === 0) {
    fx350Render();
    return;
  }

  try {
    const ev = fx350EvaluateTokens(FX350.tokens);
    const val = ev.val;
    FX350.ans = val;
    FX350.lastVal = val;
    FX350.engOffset = 0;
    if (ev.pairText) {
      FX350.lastResultKind = 'PAIR';
      FX350.lastPairText = ev.pairText;
    } else if (ev.usedDMS) {
      FX350.lastResultKind = 'DMS';
    } else if (ev.usedFrac && fx350ValToFrac(val, false)) {
      FX350.lastResultKind = 'MIX';
    } else {
      FX350.lastResultKind = 'DEC';
    }

    FX350.history.push({
      tokens: FX350.tokens.slice(),
      val: FX350.lastVal,
      kind: FX350.lastResultKind,
      pairText: FX350.lastPairText
    });
    if (FX350.history.length > 30) FX350.history.shift();
    FX350.histIdx = -1;

    FX350.headerNote = fx350TokensToPlain(FX350.tokens);
    FX350.showingResult = true;
    FX350.tokens = [];
    FX350.cursor = 0;
    fx350Render();
  } catch (err) {
    fx350ShowError(err && err.message ? err.message : 'Syntax ERROR');
  }
}

function fx350ShowError(msg) {
  fx350ClearModes();
  const l1 = document.getElementById('fxLine1');
  const l2 = document.getElementById('fxLine2');
  l1.textContent = FX350.tokens.length ? fx350TokensToPlain(FX350.tokens) : (FX350.headerNote || '');
  l2.className = 'fx350-line2';
  l2.textContent = (msg === 'Math ERROR') ? 'Math ERROR' : 'Syntax ERROR';
}

// #endregion

// #region JS: 15. CASIO LCD Renderer
/* ==================== แปลงโทเค็นเป็นข้อความและแสดงผลบนหน้าจอ LCD ==================== */
function fx350TokenToHTML(tok) {
  if (tok === 'EXP') return '<span class="fx350-small-e">E</span>';
  if (tok === '°dms' || tok === '°deg') return '°';
  if (tok === 'nCr') return 'C';
  if (tok === 'nPr') return 'P';
  return esc(tok);
}

function fx350TokensToPlain(toks) {
  return toks.map(t => {
    if (t === 'EXP') return 'E';
    if (t === '°dms' || t === '°deg') return '°';
    if (t === 'nCr') return 'C';
    if (t === 'nPr') return 'P';
    return t;
  }).join('');
}

function fx350Render() {
  document.getElementById('fxIndS').classList.toggle('on', FX350.shift);
  document.getElementById('fxIndA').classList.toggle('on', FX350.alpha);
  document.getElementById('fxIndM').classList.toggle('on', Math.abs(FX350.mem.M) > 1e-15);
  document.getElementById('fxIndSTO').classList.toggle('on', FX350.stoPending);
  document.getElementById('fxIndRCL').classList.toggle('on', FX350.rclPending);
  document.getElementById('fxIndHYP').classList.toggle('on', FX350.hyp);
  document.getElementById('fxIndOVR').classList.toggle('on', FX350.overwriteMode);
  document.getElementById('fxIndAngle').textContent = FX350.angleMode;
  document.getElementById('fxIndFmt').textContent =
    FX350.fmtMode === 'FIX' ? `FIX${FX350.fixDigits}` :
      FX350.fmtMode === 'SCI' ? `SCI${FX350.sciDigits}` : 'NORM';

  document.getElementById('fxBtnShift').classList.toggle('active', FX350.shift);
  document.getElementById('fxBtnAlpha').classList.toggle('active', FX350.alpha);

  const l1 = document.getElementById('fxLine1');
  const l2 = document.getElementById('fxLine2');

  if (FX350.menu) {
    l2.className = 'fx350-line2 menu-line';
    if (FX350.menu === 'ANGLE') {
      l1.textContent = 'Deg   Rad   Gra';
      l2.textContent = ' 1     2     3';
    } else if (FX350.menu === 'FMT') {
      l1.textContent = 'Fix   Sci   Norm';
      l2.textContent = ' 1     2     3';
    } else if (FX350.menu === 'FIX_N') {
      l1.textContent = 'Fix 0~9?';
      l2.textContent = 'กดเลข 0 - 9';
    } else if (FX350.menu === 'SCI_N') {
      l1.textContent = 'Sci 0~9?';
      l2.textContent = 'กดเลข 0 - 9';
    } else if (FX350.menu === 'CLR') {
      l1.textContent = 'Mcl   Mode  All';
      l2.textContent = ' 1     2     3';
    } else if (FX350.menu === 'DRG') {
      l1.textContent = ' D     R     G';
      l2.textContent = ' 1     2     3';
    }
    return;
  }

  if (FX350.showingResult) {
    l1.textContent = FX350.headerNote || '';
  } else {
    let html = '';
    for (let i = 0; i < FX350.tokens.length; i++) {
      if (i === FX350.cursor) {
        if (FX350.overwriteMode) {
          html += `<span class="fx350-cursor-ovr">${fx350TokenToHTML(FX350.tokens[i])}</span>`;
          continue;
        } else {
          html += '<span class="fx350-cursor"></span>';
        }
      }
      html += fx350TokenToHTML(FX350.tokens[i]);
    }
    if (FX350.cursor >= FX350.tokens.length) {
      html += '<span class="fx350-cursor"></span>';
    }
    l1.innerHTML = html;
    l1.scrollLeft = l1.scrollWidth;
  }

  if (FX350.lastResultKind === 'PAIR' && FX350.showingResult) {
    l2.className = 'fx350-line2 pair-line';
    l2.textContent = FX350.lastPairText;
  } else {
    l2.className = 'fx350-line2';
    l2.innerHTML = fx350FormatResultHTML(FX350.lastVal);
  }
}

// #endregion

// #region JS: 16. CASIO Number Formatter
/* ==================== จัดรูปแบบผลลัพธ์ (ทศนิยม, เศษส่วน, DMS, ENG, FIX, SCI) ==================== */
function fx350ValToFrac(val, improper) {
  if (!Number.isFinite(val) || Math.abs(val) > 1e7) return null;
  if (Math.abs(val - Math.round(val)) < 1e-11) return String(Math.round(val));
  const sign = val < 0 ? '-' : '';
  const x = Math.abs(val);
  let bestN = 1, bestD = 1, bestErr = Math.abs(x - 1);
  for (let d = 2; d <= 2000; d++) {
    const n = Math.round(x * d);
    const err = Math.abs(x - n / d);
    if (err < bestErr) {
      bestErr = err;
      bestN = n;
      bestD = d;
      if (err < 1e-10) break;
    }
  }
  if (bestErr < 1e-8 && bestD > 1) {
    if (!improper && bestN > bestD) {
      const w = Math.floor(bestN / bestD);
      const r = bestN % bestD;
      return `${sign}${w}⌟${r}⌟${bestD}`;
    }
    return `${sign}${bestN}⌟${bestD}`;
  }
  return null;
}

function fx350FormatSciHTML(val, sigFigs) {
  if (val === 0) return '0';
  const digits = Math.max(0, Math.min(9, sigFigs - 1));
  const [m, e] = val.toExponential(digits).split('e');
  return `${m}×10<sup>${Number(e)}</sup>`;
}

function fx350FormatEngHTML(val, step) {
  if (!Number.isFinite(val) || val === 0) return '0';
  const baseExp = Math.floor(Math.log10(Math.abs(val)) / 3) * 3;
  const targetExp = baseExp - (step * 3);
  const mant = Number((val / Math.pow(10, targetExp)).toPrecision(10));
  return `${mant}×10<sup>${targetExp}</sup>`;
}

function fx350FormatResultHTML(val) {
  if (!Number.isFinite(val)) return 'Math ERROR';
  if (Math.abs(val) < 1e-13) val = 0;

  if (FX350.lastResultKind === 'DMS') {
    const sign = val < 0 ? '-' : '';
    const a = Math.abs(val);
    let deg = Math.floor(a);
    const minF = (a - deg) * 60;
    let min = Math.floor(minF);
    let sec = Number(((minF - min) * 60).toFixed(2));
    if (sec >= 60) { sec = 0; min += 1; }
    if (min >= 60) { min = 0; deg += 1; }
    return `${sign}${deg}°${min}'${sec}"`;
  }

  if (FX350.lastResultKind === 'MIX') {
    const f = fx350ValToFrac(val, false);
    if (f) return esc(f);
  }
  if (FX350.lastResultKind === 'IMP') {
    const f = fx350ValToFrac(val, true);
    if (f) return esc(f);
  }
  if (FX350.lastResultKind === 'ENG') {
    return fx350FormatEngHTML(val, FX350.engOffset);
  }

  if (FX350.fmtMode === 'FIX') {
    return val.toFixed(FX350.fixDigits);
  }
  if (FX350.fmtMode === 'SCI') {
    return fx350FormatSciHTML(val, FX350.sciDigits);
  }

  if (val === 0) return '0';
  if (Math.abs(val) >= 1e10 || Math.abs(val) < 1e-4) {
    const [m, e] = val.toExponential(6).split('e');
    return `${Number(m)}×10<sup>${Number(e)}</sup>`;
  }
  return String(Number(val.toPrecision(10)));
}

// #endregion

// #region JS: 17. CASIO Math Lexer & Parser
/* ==================== ตัวแยกวิเคราะห์และคำนวณทางคณิตศาสตร์ (Recursive-Descent Parser) ==================== */
function fx350ToRad(x) {
  if (FX350.angleMode === 'DEG') return (x * Math.PI) / 180;
  if (FX350.angleMode === 'GRA') return (x * Math.PI) / 200;
  return x;
}
function fx350FromRad(r) {
  if (FX350.angleMode === 'DEG') return (r * 180) / Math.PI;
  if (FX350.angleMode === 'GRA') return (r * 200) / Math.PI;
  return r;
}
function fx350ConvertAngleUnit(val, fromUnit) {
  let rad = val;
  if (fromUnit === '°deg') rad = (val * Math.PI) / 180;
  else if (fromUnit === 'ʳ') rad = val;
  else if (fromUnit === 'ᵍ') rad = (val * Math.PI) / 200;
  return fx350FromRad(rad);
}
function fx350Fact(n) {
  if (!Number.isInteger(n) || n < 0 || n > 170) throw new Error('Math ERROR');
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}
function fx350NPR(n, r) {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n) throw new Error('Math ERROR');
  let res = 1;
  for (let i = 0; i < r; i++) res *= (n - i);
  return res;
}
function fx350NCR(n, r) {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n) throw new Error('Math ERROR');
  const k = Math.min(r, n - r);
  let res = 1;
  for (let i = 1; i <= k; i++) res = (res * (n - k + i)) / i;
  return Math.round(res);
}

function fx350Lex(rawTokens) {
  const out = [];
  let i = 0;
  const isDigit = t => /^[0-9]$/.test(t);
  const funcSet = new Set([
    'sin(', 'cos(', 'tan(', 'sin⁻¹(', 'cos⁻¹(', 'tan⁻¹(',
    'sinh(', 'cosh(', 'tanh(', 'sinh⁻¹(', 'cosh⁻¹(', 'tanh⁻¹(',
    'log(', 'ln(', '10^(', 'e^(', '√(', '³√(', 'Pol(', 'Rec('
  ]);
  const varSet = new Set(['π', 'e', 'Ans', 'A', 'B', 'C', 'D', 'E', 'F', 'X', 'Y', 'M']);
  const postfixSet = new Set(['²', '³', '⁻¹', '!', '%', '°deg', 'ʳ', 'ᵍ']);

  while (i < rawTokens.length) {
    const t = rawTokens[i];

    if (isDigit(t) || t === '.' || t === 'EXP') {
      let numStr = '';
      let hasDot = false;
      if (t === 'EXP') {
        numStr = '1';
      } else {
        while (i < rawTokens.length && (isDigit(rawTokens[i]) || rawTokens[i] === '.')) {
          if (rawTokens[i] === '.') {
            if (hasDot) throw new Error('Syntax ERROR');
            hasDot = true;
          }
          numStr += rawTokens[i];
          i++;
        }
        if (numStr === '.') throw new Error('Syntax ERROR');
      }

      if (i < rawTokens.length && rawTokens[i] === 'EXP') {
        i++;
        let expSign = '';
        if (i < rawTokens.length && (rawTokens[i] === '-' || rawTokens[i] === '−' || rawTokens[i] === '+')) {
          expSign = (rawTokens[i] === '+') ? '+' : '-';
          i++;
        }
        let expDigits = '';
        while (i < rawTokens.length && isDigit(rawTokens[i])) {
          expDigits += rawTokens[i];
          i++;
        }
        if (!expDigits) throw new Error('Syntax ERROR');
        numStr += 'e' + expSign + expDigits;
      }
      const v = Number(numStr);
      if (!Number.isFinite(v)) throw new Error('Math ERROR');
      out.push({ type: 'NUM', val: v });
      continue;
    }

    if (funcSet.has(t)) { out.push({ type: 'FUNC', val: t }); i++; continue; }
    if (varSet.has(t)) { out.push({ type: 'VAR', val: t }); i++; continue; }
    if (postfixSet.has(t)) { out.push({ type: 'POST', val: t }); i++; continue; }
    if (t === '⌟' || t === '°dms' || t === '(' || t === ')' || t === ',' ||
      t === '+' || t === '−' || t === '-' || t === '×' || t === '÷' ||
      t === '^' || t === 'ˣ√' || t === 'nCr' || t === 'nPr') {
      out.push({ type: t, val: t });
      i++;
      continue;
    }
    throw new Error('Syntax ERROR');
  }
  return out;
}

function fx350EvaluateTokens(rawTokens) {
  const items = fx350Lex(rawTokens);
  if (!items.length) return { val: 0, usedFrac: false, usedDMS: false, pairText: '' };

  let pos = 0;
  let usedFrac = false;
  let usedDMS = false;
  let pairText = '';

  const peek = () => items[pos] || null;
  const consume = () => items[pos++];

  const isImplicitFactorStart = (tok) => {
    if (!tok) return false;
    return tok.type === 'NUM' || tok.type === 'VAR' || tok.type === 'FUNC' || tok.type === '(';
  };

  function parseAddSub() {
    let left = parseMulDiv();
    while (peek() && (peek().type === '+' || peek().type === '−' || peek().type === '-')) {
      const op = consume().type;
      const right = parseMulDiv();
      left = (op === '+') ? (left + right) : (left - right);
    }
    return left;
  }

  function parseMulDiv() {
    let left = parseCombPerm();
    while (peek() && (peek().type === '×' || peek().type === '÷')) {
      const op = consume().type;
      const right = parseCombPerm();
      if (op === '÷') {
        if (Math.abs(right) === 0) throw new Error('Math ERROR');
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseCombPerm() {
    let left = parseUnary();
    while (peek() && (peek().type === 'nCr' || peek().type === 'nPr')) {
      const op = consume().type;
      const right = parseUnary();
      left = (op === 'nCr') ? fx350NCR(left, right) : fx350NPR(left, right);
    }
    return left;
  }

  function parseUnary() {
    if (peek() && (peek().type === '-' || peek().type === '−' || peek().type === '+')) {
      const op = consume().type;
      const v = parseUnary();
      return (op === '+') ? v : -v;
    }
    return parseImplicitMul();
  }

  function parseImplicitMul() {
    let left = parsePow();
    while (isImplicitFactorStart(peek())) {
      left = left * parsePow();
    }
    return left;
  }

  function parsePowRight() {
    if (peek() && (peek().type === '-' || peek().type === '−' || peek().type === '+')) {
      const op = consume().type;
      const v = parsePowRight();
      return (op === '+') ? v : -v;
    }
    return parsePow();
  }

  function parsePow() {
    let left = parsePostfix();
    if (peek() && (peek().type === '^' || peek().type === 'ˣ√')) {
      const op = consume().type;
      const right = parsePowRight();
      if (op === '^') {
        const res = Math.pow(left, right);
        if (!Number.isFinite(res)) throw new Error('Math ERROR');
        left = res;
      } else {
        if (left === 0) throw new Error('Math ERROR');
        if (right < 0) {
          if (Number.isInteger(left) && Math.abs(left % 2) === 1) {
            left = -Math.pow(-right, 1 / left);
          } else {
            throw new Error('Math ERROR');
          }
        } else {
          left = Math.pow(right, 1 / left);
        }
      }
    }
    return left;
  }

  function parsePostfix() {
    let val = parseAtom();
    while (peek() && peek().type === 'POST') {
      const op = consume().val;
      if (op === '²') val = val * val;
      else if (op === '³') val = val * val * val;
      else if (op === '⁻¹') {
        if (val === 0) throw new Error('Math ERROR');
        val = 1 / val;
      } else if (op === '!') val = fx350Fact(val);
      else if (op === '%') val = val / 100;
      else if (op === '°deg' || op === 'ʳ' || op === 'ᵍ') {
        val = fx350ConvertAngleUnit(val, op);
      }
    }
    return val;
  }

  function parseAtom() {
    const tok = peek();
    if (!tok) throw new Error('Syntax ERROR');

    if (tok.type === 'NUM') {
      consume();
      let val = tok.val;

      if (peek() && peek().type === '⌟') {
        usedFrac = true;
        consume();
        const t2 = peek();
        if (!t2 || t2.type !== 'NUM') throw new Error('Syntax ERROR');
        consume();
        const n2 = t2.val;
        if (peek() && peek().type === '⌟') {
          consume();
          const t3 = peek();
          if (!t3 || t3.type !== 'NUM') throw new Error('Syntax ERROR');
          consume();
          const n3 = t3.val;
          if (peek() && peek().type === '⌟') throw new Error('Syntax ERROR');
          if (n3 === 0) throw new Error('Math ERROR');
          val = val + (n2 / n3);
        } else {
          if (n2 === 0) throw new Error('Math ERROR');
          val = val / n2;
        }
        return val;
      }

      if (peek() && peek().type === '°dms') {
        usedDMS = true;
        consume();
        let deg = val, min = 0, sec = 0;
        if (peek() && peek().type === 'NUM') {
          min = consume().val;
          if (peek() && peek().type === '°dms') consume();
          if (peek() && peek().type === 'NUM') {
            sec = consume().val;
            if (peek() && peek().type === '°dms') consume();
          }
        }
        return deg + (min / 60) + (sec / 3600);
      }

      return val;
    }

    if (tok.type === 'VAR') {
      consume();
      if (tok.val === 'π') return Math.PI;
      if (tok.val === 'e') return Math.E;
      if (tok.val === 'Ans') return FX350.ans;
      return FX350.mem[tok.val] || 0;
    }

    if (tok.type === '(') {
      consume();
      const v = parseAddSub();
      if (peek() && peek().type === ')') consume();
      return v;
    }

    if (tok.type === 'FUNC') {
      const fn = consume().val;

      if (fn === 'Pol(' || fn === 'Rec(') {
        const a = parseAddSub();
        if (!peek() || peek().type !== ',') throw new Error('Syntax ERROR');
        consume();
        const b = parseAddSub();
        if (peek() && peek().type === ')') consume();

        if (fn === 'Pol(') {
          const r = Math.hypot(a, b);
          const theta = fx350FromRad(Math.atan2(b, a));
          FX350.mem.E = r;
          FX350.mem.F = theta;
          const rDisp = Number(r.toPrecision(6));
          const tDisp = Number((Math.abs(theta) < 1e-12 ? 0 : theta).toPrecision(6));
          pairText = `r=${rDisp}  θ=${tDisp}`;
          return r;
        } else {
          const rad = fx350ToRad(b);
          let x = a * Math.cos(rad);
          let y = a * Math.sin(rad);
          if (Math.abs(x) < 1e-13) x = 0;
          if (Math.abs(y) < 1e-13) y = 0;
          FX350.mem.E = x;
          FX350.mem.F = y;
          pairText = `x=${Number(x.toPrecision(6))}  y=${Number(y.toPrecision(6))}`;
          return x;
        }
      }

      const arg = parseAddSub();
      if (peek() && peek().type === ')') consume();

      switch (fn) {
        case 'sin(': {
          if (FX350.angleMode === 'DEG' && Math.abs(arg % 180) < 1e-12) return 0;
          const v = Math.sin(fx350ToRad(arg));
          return Math.abs(v) < 1e-13 ? 0 : v;
        }
        case 'cos(': {
          if (FX350.angleMode === 'DEG' && Math.abs((Math.abs(arg) - 90) % 180) < 1e-12) return 0;
          const v = Math.cos(fx350ToRad(arg));
          return Math.abs(v) < 1e-13 ? 0 : v;
        }
        case 'tan(': {
          if (FX350.angleMode === 'DEG' && Math.abs((Math.abs(arg) - 90) % 180) < 1e-12) throw new Error('Math ERROR');
          const c = Math.cos(fx350ToRad(arg));
          if (Math.abs(c) < 1e-14) throw new Error('Math ERROR');
          const v = Math.sin(fx350ToRad(arg)) / c;
          return Math.abs(v) < 1e-13 ? 0 : v;
        }
        case 'sin⁻¹(':
          if (arg < -1 || arg > 1) throw new Error('Math ERROR');
          return fx350FromRad(Math.asin(arg));
        case 'cos⁻¹(':
          if (arg < -1 || arg > 1) throw new Error('Math ERROR');
          return fx350FromRad(Math.acos(arg));
        case 'tan⁻¹(':
          return fx350FromRad(Math.atan(arg));
        case 'sinh(': return Math.sinh(arg);
        case 'cosh(': return Math.cosh(arg);
        case 'tanh(': return Math.tanh(arg);
        case 'sinh⁻¹(': return Math.asinh(arg);
        case 'cosh⁻¹(':
          if (arg < 1) throw new Error('Math ERROR');
          return Math.acosh(arg);
        case 'tanh⁻¹(':
          if (arg <= -1 || arg >= 1) throw new Error('Math ERROR');
          return Math.atanh(arg);
        case 'log(':
          if (arg <= 0) throw new Error('Math ERROR');
          return Math.log10(arg);
        case 'ln(':
          if (arg <= 0) throw new Error('Math ERROR');
          return Math.log(arg);
        case '10^(': return Math.pow(10, arg);
        case 'e^(': return Math.exp(arg);
        case '√(':
          if (arg < 0) throw new Error('Math ERROR');
          return Math.sqrt(arg);
        case '³√(': return Math.cbrt(arg);
        default: throw new Error('Syntax ERROR');
      }
    }

    throw new Error('Syntax ERROR');
  }

  const finalVal = parseAddSub();
  if (pos < items.length) throw new Error('Syntax ERROR');
  if (!Number.isFinite(finalVal)) throw new Error('Math ERROR');

  return {
    val: Math.abs(finalVal) < 1e-13 ? 0 : Number(finalVal.toPrecision(12)),
    usedFrac,
    usedDMS,
    pairText
  };
}
// #endregion
