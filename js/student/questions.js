// #region JS: 07. Question Types Engine (4 Types)
/* ==================== ตัวจัดการข้อสอบครบทั้ง 4 รูปแบบ (ปรนัย / ถูก-ผิด / จับคู่ / เรียงลำดับเหตุการณ์) ==================== */
const THAI_RIGHT_LABELS = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ', 'ช', 'ซ', 'ฌ', 'ญ', 'ฎ', 'ฏ', 'ฐ', 'ฑ', 'ฒ', 'ณ', 'ด', 'ต', 'ถ', 'ท'];
let ACTIVE_MATCH_LEFT = {};
let ORDER_DRAG_SRC = null;

function parseQuestionDataObj(q) {
  if (!q || q.question_data == null) return {};
  if (typeof q.question_data === 'object') return q.question_data;
  if (typeof q.question_data === 'string' && q.question_data.trim()) {
    try {
      const parsed = JSON.parse(q.question_data);
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (_) {
      return {};
    }
  }
  return {};
}

function normalizeTFAnswerCanonical(val) {
  const s = String(val == null ? '' : val).trim().toLowerCase();
  if (!s) return '';
  if (['ผิด', 'false', 'f', '2', 'ข', 'ข.', 'b', '0', 'เท็จ', 'ไม่ถูกต้อง', 'ไม่ใช่'].includes(s)) return 'ผิด';
  if (['ถูก', 'true', 't', '1', 'ก', 'ก.', 'a', 'จริง', 'ถูกต้อง', 'ใช่'].includes(s)) return 'ถูก';
  return '';
}

function detectQuestionKind(q) {
  const raw = String(q?.question_type || '').trim();
  const low = raw.toLowerCase();
  const qd = parseQuestionDataObj(q);

  if (raw.includes('เรียง') || low.includes('order') || low.includes('sequenc') || Array.isArray(qd.order_items)) {
    return 'ORDERING';
  }
  if (raw.includes('จับคู่') || low.includes('match') || Array.isArray(qd.match_left) || Array.isArray(qd.pairs)) {
    return 'MATCHING';
  }
  if (raw.includes('ถูก') || raw.includes('จริง') || low.includes('true') || low.includes('t/f') || low === 'tf' || low.includes('boolean')) {
    return 'TRUE_FALSE';
  }
  const noCDE = !String(q?.choice_c || '').trim() && !String(q?.choice_d || '').trim() && !String(q?.choice_e || '').trim();
  const cA = String(q?.choice_a || '').trim().toLowerCase();
  const cB = String(q?.choice_b || '').trim().toLowerCase();
  if (noCDE && ((cA === 'ถูก' && cB === 'ผิด') || (cA === 'true' && cB === 'false') || (cA === 'จริง' && cB === 'เท็จ'))) {
    return 'TRUE_FALSE';
  }
  return 'MCQ';
}

function getQuestionTypeMeta(kind, q) {
  if (kind === 'TRUE_FALSE') return { label: 'ถูก / ผิด', cls: 'qtype-badge-tf', icon: 'bi-check2-square' };
  if (kind === 'MATCHING') return { label: 'จับคู่', cls: 'qtype-badge-match', icon: 'bi-diagram-2' };
  if (kind === 'ORDERING') return { label: 'เรียงลำดับเหตุการณ์', cls: 'qtype-badge-order', icon: 'bi-list-ol' };
  const qTypeStr = String(q?.question_type || '').trim();
  if (qTypeStr.includes('สถานการณ์') || Boolean(getStudentScenarioData(q))) {
    return {
      label: qTypeStr || 'ปรนัยเชิงสถานการณ์',
      cls: 'qtype-badge-scenario',
      icon: 'bi-journal-richtext'
    };
  }
  return { label: qTypeStr || 'ปรนัย', cls: 'qtype-badge-mcq', icon: 'bi-ui-radios' };
}

// ดึงข้อมูลสถานการณ์ประกอบคำถามจาก question_data (คืนค่า null หากไม่ใช่ข้อสอบสถานการณ์)
function getStudentScenarioData(q) {
  if (!q) return null;
  const qd = parseQuestionDataObj(q);
  const nested = (qd.scenario && typeof qd.scenario === 'object') ? qd.scenario : {};
  const groupId = String(
    qd.scenario_group_id ?? nested.group_id ?? nested.id ?? qd.scenario_id ?? qd.group_id ?? ''
  ).trim();
  const title = String(qd.scenario_title ?? nested.title ?? '').trim();
  const text = String(qd.scenario_text ?? nested.text ?? nested.content ?? '').trim();
  const img = String(qd.scenario_img ?? nested.img ?? nested.image ?? '').trim();
  const rawOrder = qd.scenario_order ?? nested.order;
  const order = (rawOrder !== undefined && rawOrder !== null && rawOrder !== '' && Number.isFinite(Number(rawOrder)))
    ? Number(rawOrder)
    : Number.MAX_SAFE_INTEGER;

  if (!groupId && !title && !text && !img) return null;
  return { groupId, title, text, img, order };
}

// สุ่มลำดับข้อสอบโดยจับข้อที่มี scenario_group_id เดียวกันรวมเป็นก้อนเดียวกัน และเรียงข้อในก้อนตาม scenario_order
function getScenarioGroupKey(q) {
  const sc = getStudentScenarioData(q);
  if (!sc) return '';
  if (sc.groupId) return `GID::${sc.groupId}`;
  // Fallback กรณีข้อสอบเก่าไม่ได้ระบุ scenario_group_id แต่ชื่อและเนื้อหาสถานการณ์ตรงกัน
  const fallback = `${sc.title || ''}||${sc.text || ''}`.replace(/\s+/g, ' ').trim();
  return fallback ? `TXT::${fallback}` : '';
}

function buildExamUnits(questions) {
  const units = [];
  const seenGroupIdx = new Map();

  (questions || []).forEach((q, flatIdx) => {
    const gKey = getScenarioGroupKey(q);
    if (gKey) {
      if (seenGroupIdx.has(gKey)) {
        const u = units[seenGroupIdx.get(gKey)];
        u.indices.push(flatIdx);
        u.questions.push(q);
      } else {
        seenGroupIdx.set(gKey, units.length);
        units.push({
          type: 'SCENARIO',
          groupKey: gKey,
          scenario: getStudentScenarioData(q),
          indices: [flatIdx],
          questions: [q]
        });
      }
    } else {
      units.push({
        type: 'SINGLE',
        groupKey: '',
        scenario: null,
        indices: [flatIdx],
        questions: [q]
      });
    }
  });

  // เรียงข้อย่อยในสถานการณ์เดียวกันตาม scenario_order และรวมข้อความ/รูปที่สมบูรณ์ที่สุดในกลุ่ม
  units.forEach((u) => {
    if (u.type !== 'SCENARIO') return;
    const paired = u.questions.map((q, k) => ({
      q,
      idx: u.indices[k],
      ord: getStudentScenarioData(q)?.order ?? (k + 1)
    }));
    paired.sort((a, b) => a.ord - b.ord || a.idx - b.idx);
    u.questions = paired.map((p) => p.q);
    u.indices = paired.map((p) => p.idx);

    const metas = u.questions.map((q) => getStudentScenarioData(q)).filter(Boolean);
    u.scenario = {
      groupId: metas.find((m) => m.groupId)?.groupId || '',
      title: metas.find((m) => m.title)?.title || 'สถานการณ์ฐานสมรรถนะ',
      text: metas.find((m) => m.text)?.text || '',
      img: metas.find((m) => m.img)?.img || '',
      competency: metas.find((m) => m.competency)?.competency || '',
      order: 1
    };
  });

  return units;
}

function findUnitIndexByQuestionIndex(units, qIdx) {
  if (!Array.isArray(units) || !units.length) return 0;
  const found = units.findIndex((u) => u.indices.includes(qIdx));
  return found >= 0 ? found : 0;
}

function orderQuestionsPreserveScenarios(list) {
  // รวมข้อย่อยกลุ่มเดียวกันไว้ติดกันตามลำดับการปรากฏครั้งแรกของกลุ่มนั้น
  return buildExamUnits(list).flatMap((u) => u.questions);
}

function shuffleQuestionsPreserveScenarios(list) {
  // สุ่มเฉพาะระดับ "ก้อน/หน้า" (Unit) เท่านั้น ไม่แยกข้อย่อยในสถานการณ์ออกจากกัน
  return shuffleArray(buildExamUnits(list)).flatMap((u) => u.questions);
}

function normalizeMatchLabel(raw, maxLen) {
  const cap = Math.max(1, Math.min(THAI_RIGHT_LABELS.length, maxLen || THAI_RIGHT_LABELS.length));
  const s = String(raw == null ? '' : raw).trim().replace(/\.$/, '');
  if (!s) return '';
  const tIdx = THAI_RIGHT_LABELS.indexOf(s);
  if (tIdx >= 0 && tIdx < cap) return THAI_RIGHT_LABELS[tIdx];
  const up = s.toUpperCase();
  if (/^[A-T]$/.test(up)) {
    const eIdx = up.charCodeAt(0) - 65;
    if (eIdx >= 0 && eIdx < cap) return THAI_RIGHT_LABELS[eIdx];
  }
  if (/^\d+$/.test(s)) {
    const nIdx = parseInt(s, 10) - 1;
    if (nIdx >= 0 && nIdx < cap) return THAI_RIGHT_LABELS[nIdx];
  }
  return '';
}

function formatMatchingAnswerString(mapObj, leftItems) {
  if (!mapObj || !Array.isArray(leftItems)) return '';
  return leftItems
    .map(l => mapObj[l.key] ? `${l.key}-${mapObj[l.key]}` : '')
    .filter(Boolean)
    .join(', ');
}

function formatOrderAnswerString(orderArr) {
  return (orderArr || [])
    .map(num => THAI_RIGHT_LABELS[Math.max(0, Math.min(THAI_RIGHT_LABELS.length - 1, Number(num) - 1))])
    .join(' → ');
}

function splitPairOutsideMath(str) {
  const s = String(str || '').trim();
  if (!s) return null;
  const delims = ['|||', '::', '->', '=>', '↔', '⇔', '|', ' = '];
  for (const d of delims) {
    let inMath = false;
    for (let i = 0; i <= s.length - d.length; i++) {
      if (s[i] === '$') inMath = !inMath;
      if (!inMath && s.slice(i, i + d.length) === d) {
        const left = s.slice(0, i).trim();
        const right = s.slice(i + d.length).trim();
        if (left && right) return [left, right];
      }
    }
  }
  return null;
}

function parseMatchingCorrectMap(rawAns, leftCount, rightCount) {
  const map = {};
  if (!rawAns) return map;
  if (Array.isArray(rawAns)) {
    rawAns.forEach((val, idx) => {
      const lbl = normalizeMatchLabel(val, rightCount);
      if (lbl) map[String(idx + 1)] = lbl;
    });
    return map;
  }
  if (typeof rawAns === 'object') {
    Object.entries(rawAns).forEach(([k, v]) => {
      const numKey = String(k).replace(/[^\d]/g, '') || String(k).trim();
      const lbl = normalizeMatchLabel(v, rightCount);
      if (numKey && lbl) map[numKey] = lbl;
    });
    return map;
  }
  const str = String(rawAns).trim();
  if (str.startsWith('{') || str.startsWith('[')) {
    try { return parseMatchingCorrectMap(JSON.parse(str), leftCount, rightCount); } catch (_) { }
  }
  const parts = str.split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
  parts.forEach((p, idx) => {
    const m = p.match(/^(\d+)\s*[-:=→>]\s*(.+)$/);
    if (m) {
      const lbl = normalizeMatchLabel(m[2], rightCount);
      if (lbl) map[m[1]] = lbl;
    } else {
      const lbl = normalizeMatchLabel(p, rightCount);
      if (lbl && idx < leftCount) map[String(idx + 1)] = lbl;
    }
  });
  return map;
}

function parseOrderSequence(rawOrder, itemCount) {
  const n = Math.max(1, itemCount || 0);
  let tokens = [];
  if (Array.isArray(rawOrder)) {
    tokens = rawOrder;
  } else if (typeof rawOrder === 'string' && rawOrder.trim()) {
    const s = rawOrder.trim();
    if (s.startsWith('[')) {
      try {
        const arr = JSON.parse(s);
        if (Array.isArray(arr)) tokens = arr;
      } catch (_) { }
    }
    if (!tokens.length) {
      tokens = s.split(/[→⇒\->,;\s|]+/).filter(Boolean);
      if (tokens.length === 1 && tokens[0].length === n) {
        tokens = tokens[0].split('');
      }
    }
  }

  const parsed = [];
  const seen = new Set();
  tokens.forEach(tok => {
    const s = String(tok == null ? '' : tok).trim().replace(/\.$/, '');
    let num = null;
    if (/^\d+$/.test(s)) {
      num = parseInt(s, 10);
    } else {
      const tIdx = THAI_RIGHT_LABELS.indexOf(s);
      if (tIdx >= 0) num = tIdx + 1;
      else if (/^[A-Ta-t]$/.test(s)) num = s.toUpperCase().charCodeAt(0) - 64;
    }
    if (num != null && num >= 1 && num <= n && !seen.has(num)) {
      seen.add(num);
      parsed.push(num);
    }
  });
  return parsed;
}

function prepareQuestionItem(q, savedChoiceOrder, shuffleChoices) {
  const kind = detectQuestionKind(q);
  const qd = parseQuestionDataObj(q);

  // 1. ข้อสอบถูก-ผิด
  if (kind === 'TRUE_FALSE') {
    const tfChoices = [
      { origKey: 'ถูก', canonical: 'ถูก', text: String(q.choice_a || '').trim() || 'ถูก', img: q.choice_a_img || '' },
      { origKey: 'ผิด', canonical: 'ผิด', text: String(q.choice_b || '').trim() || 'ผิด', img: q.choice_b_img || '' }
    ];
    return {
      ...q,
      qKind: 'TRUE_FALSE',
      stemText: q.question_text || '',
      tfChoices,
      canonicalCorrect: normalizeTFAnswerCanonical(q.correct_answer) || 'ถูก',
      choiceOrderKeys: ['ถูก', 'ผิด']
    };
  }

  // 2. ข้อสอบจับคู่
  if (kind === 'MATCHING') {
    let instruction = String(qd.instruction || '').trim();
    let leftTexts = Array.isArray(qd.match_left) ? qd.match_left.map(x => String(x || '').trim()).filter(Boolean) : [];
    let rightTexts = Array.isArray(qd.match_right) ? qd.match_right.map(x => String(x || '').trim()).filter(Boolean) : [];
    let rightImgs = [];
    let correctMap = {};
    let forceShuffleRight = Boolean(shuffleChoices);

    if (!leftTexts.length && Array.isArray(qd.pairs) && qd.pairs.length) {
      qd.pairs.forEach((p, idx) => {
        leftTexts.push(String(p.left ?? p.prompt ?? '').trim());
        rightTexts.push(String(p.right ?? p.match ?? '').trim());
        correctMap[String(idx + 1)] = THAI_RIGHT_LABELS[idx];
      });
      forceShuffleRight = true;
    }

    if (!leftTexts.length || !rightTexts.length) {
      const rawChoices = [
        { text: q.choice_a, img: q.choice_a_img },
        { text: q.choice_b, img: q.choice_b_img },
        { text: q.choice_c, img: q.choice_c_img },
        { text: q.choice_d, img: q.choice_d_img },
        { text: q.choice_e, img: q.choice_e_img }
      ].filter(c => String(c.text || '').trim() || c.img);

      const pairSplits = rawChoices.map(c => splitPairOutsideMath(c.text));
      if (rawChoices.length >= 2 && pairSplits.every(Boolean)) {
        leftTexts = pairSplits.map(p => p[0]);
        rightTexts = pairSplits.map(p => p[1]);
        leftTexts.forEach((_, idx) => { correctMap[String(idx + 1)] = THAI_RIGHT_LABELS[idx]; });
        forceShuffleRight = true;
      } else {
        const lines = String(q.question_text || '').split('\n').map(l => l.trim()).filter(Boolean);
        const numbered = lines.filter(l => /^\d+[\.\)]\s*/.test(l));
        if (!instruction) {
          instruction = lines.filter(l => !/^\d+[\.\)]\s*/.test(l)).join('\n') || 'จงจับคู่ข้อความฝั่งซ้ายกับตัวเลือกฝั่งขวาให้สัมพันธ์กัน';
        }
        if (!leftTexts.length && numbered.length) {
          leftTexts = numbered.map(l => l.replace(/^\d+[\.\)]\s*/, '').trim());
        }
        if (!rightTexts.length && rawChoices.length) {
          rightTexts = rawChoices.map(c => String(c.text || '').trim());
          rightImgs = rawChoices.map(c => c.img || '');
        }
      }
    }

    if (!instruction) {
      instruction = String(q.question_text || '').split('\n')[0].trim() || 'จงจับคู่ข้อความฝั่งซ้ายกับตัวเลือกฝั่งขวาให้สัมพันธ์กัน';
    }

    const leftItems = leftTexts.map((text, idx) => ({ key: String(idx + 1), text }));
    const rightItems = rightTexts.map((text, idx) => ({
      origLabel: THAI_RIGHT_LABELS[idx] || String(idx + 1),
      origIdx: idx,
      text,
      img: rightImgs[idx] || ''
    }));

    if (!Object.keys(correctMap).length) {
      if (Array.isArray(qd.match_answers) && qd.match_answers.length) {
        correctMap = parseMatchingCorrectMap(qd.match_answers, leftItems.length, rightItems.length);
      } else {
        correctMap = parseMatchingCorrectMap(q.correct_answer, leftItems.length, rightItems.length);
      }
    }
    if (!Object.keys(correctMap).length) {
      leftItems.forEach((l, idx) => {
        if (rightItems[idx]) correctMap[l.key] = rightItems[idx].origLabel;
      });
    }

    let orderedRight = rightItems.slice();
    if (Array.isArray(savedChoiceOrder) && savedChoiceOrder.length === rightItems.length) {
      const mapped = savedChoiceOrder.map(lbl => rightItems.find(r => r.origLabel === lbl)).filter(Boolean);
      if (mapped.length === rightItems.length) orderedRight = mapped;
    } else if (forceShuffleRight && orderedRight.length > 1) {
      orderedRight = shuffleArray(orderedRight);
    }

    const displayRightOptions = orderedRight.map((r, idx) => ({
      ...r,
      displayLabel: THAI_RIGHT_LABELS[idx] || String(idx + 1)
    }));

    return {
      ...q,
      qKind: 'MATCHING',
      stemText: instruction,
      matchData: { instruction, leftItems, rightItems, displayRightOptions, correctMap },
      choiceOrderKeys: displayRightOptions.map(r => r.origLabel)
    };
  }

  // 3. ข้อสอบเรียงลำดับเหตุการณ์
  if (kind === 'ORDERING') {
    let instruction = String(qd.instruction || '').trim();
    const direction = String(qd.order_direction || 'จากก่อนไปหลัง (เก่า → ใหม่)').trim();
    let rawItems = Array.isArray(qd.order_items)
      ? qd.order_items.map((x, idx) => ({
        origNum: idx + 1,
        origLabel: THAI_RIGHT_LABELS[idx] || String(idx + 1),
        text: typeof x === 'object' ? String(x.text || '').trim() : String(x || '').trim(),
        img: typeof x === 'object' ? (x.img || '') : ''
      })).filter(it => it.text || it.img)
      : [];

    if (!rawItems.length) {
      const fallbackChoices = [
        { text: q.choice_a, img: q.choice_a_img },
        { text: q.choice_b, img: q.choice_b_img },
        { text: q.choice_c, img: q.choice_c_img },
        { text: q.choice_d, img: q.choice_d_img },
        { text: q.choice_e, img: q.choice_e_img }
      ].filter(c => String(c.text || '').trim() || c.img);

      if (fallbackChoices.length >= 2) {
        rawItems = fallbackChoices.map((c, idx) => ({
          origNum: idx + 1,
          origLabel: THAI_RIGHT_LABELS[idx] || String(idx + 1),
          text: String(c.text || '').trim(),
          img: c.img || ''
        }));
      } else {
        const lines = String(q.question_text || '').split('\n').map(l => l.trim()).filter(Boolean);
        rawItems = lines.slice(1).map((l, idx) => ({
          origNum: idx + 1,
          origLabel: THAI_RIGHT_LABELS[idx] || String(idx + 1),
          text: l.replace(/^[ก-ทA-Za-z0-9]+[\.\)]\s*/, '').trim(),
          img: ''
        })).filter(it => it.text);
      }
    }

    if (!instruction) {
      instruction = String(q.question_text || '').split('\n')[0].trim() || 'จงเรียงลำดับเหตุการณ์หรือขั้นตอนต่อไปนี้ให้ถูกต้อง';
    }

    let correctOrder = parseOrderSequence(
      Array.isArray(qd.correct_order) && qd.correct_order.length ? qd.correct_order : q.correct_answer,
      rawItems.length
    );
    if (correctOrder.length !== rawItems.length) {
      correctOrder = rawItems.map(it => it.origNum);
    }

    let initialOrder = rawItems.map(it => it.origNum);
    if (Array.isArray(savedChoiceOrder) && savedChoiceOrder.length === rawItems.length) {
      const valid = savedChoiceOrder.map(Number).filter(n => n >= 1 && n <= rawItems.length);
      if (valid.length === rawItems.length) initialOrder = valid;
    } else if (rawItems.length > 1) {
      let attempts = 0;
      do {
        initialOrder = shuffleArray(initialOrder);
        attempts++;
      } while (attempts < 6 && initialOrder.every((v, i) => v === correctOrder[i]));
      if (initialOrder.every((v, i) => v === correctOrder[i])) {
        [initialOrder[0], initialOrder[1]] = [initialOrder[1], initialOrder[0]];
      }
    }

    return {
      ...q,
      qKind: 'ORDERING',
      stemText: instruction,
      orderData: { instruction, direction, items: rawItems, initialOrder, correctOrder },
      choiceOrderKeys: initialOrder
    };
  }

  // 4. ข้อสอบปรนัย (4 หรือ 5 ตัวเลือก)
  const rawChoices = [
    { origKey: '1', text: q.choice_a, img: q.choice_a_img },
    { origKey: '2', text: q.choice_b, img: q.choice_b_img },
    { origKey: '3', text: q.choice_c, img: q.choice_c_img },
    { origKey: '4', text: q.choice_d, img: q.choice_d_img }
  ];
  if (q.question_type === 'ปรนัย 5 ตัวเลือก' || q.choice_e || q.choice_e_img) {
    rawChoices.push({ origKey: '5', text: q.choice_e, img: q.choice_e_img });
  }

  let finalChoices = rawChoices;
  if (Array.isArray(savedChoiceOrder) && savedChoiceOrder.length) {
    const restored = savedChoiceOrder.map(k => rawChoices.find(c => c.origKey === String(k))).filter(Boolean);
    if (restored.length === rawChoices.length) finalChoices = restored;
  } else if (shuffleChoices) {
    finalChoices = shuffleArray(rawChoices);
  }

  return {
    ...q,
    qKind: 'MCQ',
    stemText: q.question_text || '',
    displayChoices: finalChoices,
    choiceOrderKeys: finalChoices.map(c => c.origKey)
  };
}

function parseStudentMatchAnswer(rawAns, q) {
  const rightLen = q?.matchData?.rightItems?.length || THAI_RIGHT_LABELS.length;
  const leftLen = q?.matchData?.leftItems?.length || 0;
  return parseMatchingCorrectMap(rawAns, leftLen, rightLen);
}

function parseStudentOrderAnswer(rawAns, q) {
  const n = q?.orderData?.items?.length || 0;
  if (!rawAns || !n) return [];
  const arr = parseOrderSequence(rawAns, n);
  return arr.length === n ? arr : [];
}

function isQuestionAnswered(q, rawAns) {
  if (!q || rawAns == null) return false;
  if (q.qKind === 'TRUE_FALSE') return Boolean(normalizeTFAnswerCanonical(rawAns));
  if (q.qKind === 'MATCHING') {
    const leftItems = q.matchData?.leftItems || [];
    if (!leftItems.length) return false;
    const map = parseStudentMatchAnswer(rawAns, q);
    return leftItems.every(l => Boolean(map[l.key]));
  }
  if (q.qKind === 'ORDERING') {
    return parseStudentOrderAnswer(rawAns, q).length === (q.orderData?.items?.length || 0);
  }
  return Boolean(String(rawAns).trim());
}

function isQuestionPartial(q, rawAns) {
  if (!q || q.qKind !== 'MATCHING' || !rawAns) return false;
  const leftItems = q.matchData?.leftItems || [];
  const map = parseStudentMatchAnswer(rawAns, q);
  const filled = leftItems.filter(l => Boolean(map[l.key])).length;
  return filled > 0 && filled < leftItems.length;
}

function gradeQuestion(q, rawAns) {
  if (!q || rawAns == null) return false;
  if (q.qKind === 'TRUE_FALSE') {
    const st = normalizeTFAnswerCanonical(rawAns);
    return Boolean(st && st === q.canonicalCorrect);
  }
  if (q.qKind === 'MATCHING') {
    const md = q.matchData;
    if (!md || !md.leftItems.length) return false;
    const stMap = parseStudentMatchAnswer(rawAns, q);
    return md.leftItems.every(l => stMap[l.key] && stMap[l.key] === md.correctMap[l.key]);
  }
  if (q.qKind === 'ORDERING') {
    const od = q.orderData;
    if (!od || !od.items.length) return false;
    const stOrder = parseStudentOrderAnswer(rawAns, q);
    return stOrder.length === od.correctOrder.length && stOrder.every((n, i) => n === od.correctOrder[i]);
  }
  const studentAns = normalizeChoiceAnswer(rawAns);
  const correctAns = normalizeChoiceAnswer(q.correct_answer);
  return Boolean(studentAns && studentAns === correctAns);
}

function triggerAnswerAutoSave() {
  ANSWER_REV++;
  HAS_UNSAVED_ANSWERS = true;
  saveExamProgressLocal();
  const ind = document.getElementById('autoSaveIndicator');
  if (ind) {
    ind.innerHTML = navigator.onLine === false
      ? '<i class="bi bi-hdd text-warning"></i> บันทึกในเครื่องแล้ว (ออฟไลน์)'
      : '<i class="bi bi-cloud-arrow-up text-primary"></i> กำลังซิงก์คำตอบ...';
  }
  scheduleCloudSync();
}

// #endregion

// #region JS: 08. Exam Launcher, Multi-Tab & Timers
async function confirmAndLaunchExam() {
  if (!PENDING_SESSION) return;
  const se = PENDING_SESSION;
  const errEl = document.getElementById('startRuleErr');
  errEl.textContent = '';

  const chk = document.getElementById('chkAcceptRules');
  if (!chk || !chk.checked) {
    errEl.textContent = 'กรุณาติ๊กยอมรับมาตรการตรวจสอบการทุจริตและกติกาการสอบก่อนเริ่มทำข้อสอบ';
    return;
  }

  const btn = document.getElementById('btnConfirmStartExam');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>กำลังเตรียมข้อสอบ...';
  if (!isMobileOrTouchDevice()) {
    requestBrowserFullscreen();
  }

  try {
    const requiresCode = Boolean(se.requires_access_code ?? se.access_code);
    const typedAccessCode = requiresCode ? document.getElementById('inputAccessCode').value.trim() : '';

    const qPayload = await callEdgeFn('get-exam-questions', {
      session_id: se.session_id,
      student_id: CURRENT_STUDENT.student_id,
      student_auth_token: STUDENT_AUTH_TOKEN,
      access_code: typedAccessCode,
      mode: 'exam'
    });

    const qData = qPayload.questions || [];
    const qMap = new Map(qData.map(q => [q.question_id, q]));
    const qIds = Array.isArray(qPayload.question_ids) && qPayload.question_ids.length
      ? qPayload.question_ids
      : (Array.isArray(se.question_ids) && se.question_ids.length ? se.question_ids : qData.map(q => q.question_id));
    let orderedQs = qIds.map(id => qMap.get(id)).filter(Boolean);
    if (!orderedQs.length) throw new Error('ไม่พบข้อมูลข้อสอบในชุดสอบนี้');

    // ตรวจสอบข้อมูลค้างทำจาก LocalStorage และจากฐานข้อมูล Supabase
    const localKey = `EXAM_PROGRESS_${se.session_id}_${CURRENT_STUDENT.student_id}`;
    let savedProgress = null;
    try {
      const raw = localStorage.getItem(localKey);
      if (raw) savedProgress = JSON.parse(raw);
    } catch (_) { }

    // ดึงสถานะ InProgress ล่าสุดจากเซิร์ฟเวอร์โดยตรง (ป้องกันข้อมูลเก่าค้างในหน่วยความจำ)

    const serverNowMs = qPayload.server_now ? new Date(qPayload.server_now).getTime() : 0;
    const rawClockOffset = (Number.isFinite(serverNowMs) && serverNowMs > 0) ? (serverNowMs - Date.now()) : 0;
    const serverClockOffsetMs = Math.abs(rawClockOffset) <= 30 * 24 * 60 * 60 * 1000 ? rawClockOffset : 0;

    const existingInProg = qPayload.submission || null;
    const serverStartedMs = (existingInProg && existingInProg.started_at)
      ? new Date(existingInProg.started_at).getTime() : 0;

    // หากเพิ่งสร้างรอบสอบใหม่บนเซิร์ฟเวอร์ หรือเวลาเริ่มสอบในเครื่องไม่ตรงกับเซิร์ฟเวอร์ ให้ล้างแคชเก่าทิ้งทันที
    const isStaleLocalCache = Boolean(qPayload.is_new_attempt) || !existingInProg
      || (savedProgress && savedProgress.startedAtMs && serverStartedMs && Math.abs(savedProgress.startedAtMs - serverStartedMs) > 10000);

    if (isStaleLocalCache) {
      savedProgress = null;
      try { localStorage.removeItem(localKey); } catch (_) { }
      try { localStorage.removeItem(`ASTRO_SEC_QUEUE_${se.session_id}_${CURRENT_STUDENT.student_id}`); } catch (_) { }
      try {
        const rawQ = localStorage.getItem('SEC_EVENT_QUEUE_V1');
        if (rawQ) {
          const filteredQ = JSON.parse(rawQ).filter(item =>
            !(String(item.session_id) === String(se.session_id) && String(item.student_id) === String(CURRENT_STUDENT.student_id))
          );
          localStorage.setItem('SEC_EVENT_QUEUE_V1', JSON.stringify(filteredQ));
        }
      } catch (_) { }
    }

    if (savedProgress && Array.isArray(savedProgress.questionOrder) && savedProgress.questionOrder.length === orderedQs.length) {
      orderedQs = savedProgress.questionOrder.map(id => qMap.get(id)).filter(Boolean);
      // จัดกลุ่มซ้ำเสมอเผื่อแคชเก่าเคยแยกข้อย่อยสถานการณ์ออกจากกัน
      orderedQs = orderQuestionsPreserveScenarios(orderedQs);
    } else if (se.shuffle_questions) {
      orderedQs = shuffleQuestionsPreserveScenarios(orderedQs);
    } else {
      orderedQs = orderQuestionsPreserveScenarios(orderedQs);
    }

    const preparedQuestions = orderedQs.map(q => {
      const savedOrder = (savedProgress && savedProgress.choiceOrders) ? savedProgress.choiceOrders[q.question_id] : null;
      return prepareQuestionItem(q, savedOrder, Boolean(se.shuffle_choices));
    });

    const examUnits = buildExamUnits(preparedQuestions);
    const restoredQIdx = (savedProgress && Number.isInteger(savedProgress.currentIndex) && savedProgress.currentIndex >= 0 && savedProgress.currentIndex < preparedQuestions.length)
      ? savedProgress.currentIndex : 0;
    const restoredUnitIdx = findUnitIndexByQuestionIndex(examUnits, restoredQIdx);

    const choiceOrders = {};
    preparedQuestions.forEach(q => {
      choiceOrders[q.question_id] = q.choiceOrderKeys || [];
    });

    // ใช้เวลาเริ่มสอบจากเซิร์ฟเวอร์เป็นหลัก และรองรับทั้ง time_limit_min และ end_at
    const validServerStartedMs = Number.isFinite(serverStartedMs) && serverStartedMs > 0 ? serverStartedMs : 0;
    const localStartedMs = (savedProgress && Number.isFinite(savedProgress.startedAtMs) && savedProgress.startedAtMs > 0)
      ? savedProgress.startedAtMs : 0;
    const startedAtMs = validServerStartedMs || localStartedMs || (Date.now() + serverClockOffsetMs);

    const rawLimitMin = Number(se.time_limit_min ?? se.time_limit ?? se.duration_min ?? 0);
    const timeLimitSec = (Number.isFinite(rawLimitMin) && rawLimitMin > 0) ? Math.round(rawLimitMin * 60) : 0;
    const limitEndMs = timeLimitSec > 0 ? startedAtMs + (timeLimitSec * 1000) : 0;
    const rawSessionEndMs = se.end_at ? new Date(se.end_at).getTime() : 0;
    const sessionEndMs = (Number.isFinite(rawSessionEndMs) && rawSessionEndMs > 0) ? rawSessionEndMs : 0;

    let endAtMs = 0;
    if (limitEndMs > 0 && sessionEndMs > 0) {
      endAtMs = Math.min(limitEndMs, sessionEndMs);
    } else {
      endAtMs = limitEndMs || sessionEndMs || 0;
    }

    // ผสานคำตอบระหว่างฐานข้อมูลและเครื่องท้องถิ่น
    const serverAnswers = (existingInProg && existingInProg.answers && typeof existingInProg.answers === 'object') ? existingInProg.answers : {};
    const localAnswers = (savedProgress && savedProgress.answers && typeof savedProgress.answers === 'object') ? savedProgress.answers : {};
    const mergedAnswers = { ...serverAnswers, ...localAnswers };

    // กู้คืนประวัติการแจ้งเตือนเฉพาะของรอบสอบปัจจุบันเท่านั้น
    const serverLogs = (existingInProg && Array.isArray(existingInProg.cheat_logs)) ? existingInProg.cheat_logs : [];
    const localLogs = (savedProgress && Array.isArray(savedProgress.cheatLogs)) ? savedProgress.cheatLogs : [];
    const restoredCheatLogs = serverLogs.length >= localLogs.length ? serverLogs.slice() : localLogs.slice();

    const hasLocalDiff = Object.keys(localAnswers).some(k => JSON.stringify(localAnswers[k]) !== JSON.stringify(serverAnswers[k]));
    ANSWER_REV = hasLocalDiff ? 1 : 0;
    SYNCED_ANSWER_REV = 0;
    HAS_UNSAVED_ANSWERS = hasLocalDiff;
    PALETTE_FILTER = 'ALL';
    ACTIVE_MATCH_LEFT = {};
    LAST_VIOLATION_MS = 0;
    LAST_VIOLATION_BY_CODE = {};

    EXAM_STATE = {
      session: se,
      questions: preparedQuestions,
      units: examUnits,
      currentIndex: restoredQIdx,
      currentUnitIndex: restoredUnitIdx,
      currentIndex: (savedProgress && Number.isInteger(savedProgress.currentIndex) && savedProgress.currentIndex < preparedQuestions.length)
        ? savedProgress.currentIndex : 0,
      answers: mergedAnswers,
      flagged: new Set((savedProgress && savedProgress.flagged) ? savedProgress.flagged : []),
      cheatLogs: restoredCheatLogs,
      startedAtMs,
      endAtMs,
      serverClockOffsetMs,
      examLaunchedAtMs: Date.now(),
      rulesAcceptedAt: (savedProgress && savedProgress.rulesAcceptedAt) ? savedProgress.rulesAcceptedAt : new Date().toISOString(),
      localKey,
      choiceOrders,
      isSubmitting: false,
      isConfirmingSubmit: false,
      isViewingRules: false,
      didEnterFullscreen: Boolean(document.fullscreenElement || document.webkitFullscreenElement),
      initialWidth: window.innerWidth,
      initialHeight: window.innerHeight,
      maxKnownWidth: window.innerWidth,
      maxKnownHeight: window.innerHeight,
      lastWidth: window.innerWidth,
      lastHeight: window.innerHeight,
      lastIsLandscape: window.innerWidth > window.innerHeight,
      reportedMultiScreen: false,
      fullscreenSupported: !isMobileOrTouchDevice() && Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled)
    };

    bootstrap.Modal.getOrCreateInstance(document.getElementById('startRulesModal')).hide();
    launchExamWorkspace();
  } catch (err) {
    errEl.textContent = err.message || 'ไม่สามารถเริ่มการสอบได้';
  } finally {
    btn.disabled = !document.getElementById('chkAcceptRules').checked;
    btn.innerHTML = '<i class="bi bi-play-fill me-1"></i> ยอมรับกติกาและเริ่มทำข้อสอบ';
  }
}

function launchExamWorkspace() {
  document.getElementById('studentPortalView').classList.add('hidden');
  document.getElementById('studentExamView').classList.remove('hidden');
  document.body.classList.add('exam-locked');

  document.getElementById('examActiveTitle').textContent = EXAM_STATE.session.title;
  document.getElementById('offlineBanner').classList.toggle('hidden', navigator.onLine !== false);

  updateProctorBadge();
  renderDynamicWatermark();
  setPaletteFilter('ALL');
  renderCurrentQuestion();
  saveExamProgressLocal();

  // หากประวัติการเตือนเดิมครบกำหนดแล้ว ให้บังคับส่งทันที
  if (EXAM_STATE.cheatLogs.length >= MAX_CHEAT_STRIKES) {
    updateTimerDisplay();
    submitExam(false, true);
    return;
  }

  // ตรวจสอบโหมดเต็มหน้าจอ (เฉพาะคอมพิวเตอร์) โดยไม่ตัดแต้มพลาดตอนเริ่มต้น
  const isFsNow = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  if (EXAM_STATE.fullscreenSupported && !isFsNow) {
    requestBrowserFullscreen().finally(() => {
      setTimeout(() => {
        if (!isExamActive()) return;
        const fsCheck = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
        if (fsCheck) {
          EXAM_STATE.didEnterFullscreen = true;
          updateViewportBaseline();
        }
      }, 400);
    });
  } else {
    if (isFsNow) EXAM_STATE.didEnterFullscreen = true;
    updateViewportBaseline();
  }

  // เปิดช่องทางตรวจจับการเปิดหน้าข้อสอบซ้อนหลายแท็บ (Multi-Tab Guard) ครั้งเดียว
  setupMultiTabGuard();

  // เปิดระบบเฝ้าระวังการแทรก DOM จากส่วนขยาย AI / แปลภาษา (MutationObserver) ครั้งเดียว
  startExamDomGuard();

  // ขยับลายน้ำทุก 15 วินาทีป้องกันการตัดต่อหรือถ่ายภาพหน้าจอ
  if (WATERMARK_INTERVAL) clearInterval(WATERMARK_INTERVAL);
  WATERMARK_INTERVAL = setInterval(renderDynamicWatermark, 15000);

  // ซิงก์คำตอบขึ้น Supabase อัตโนมัติทุก 60 วินาที (เฉพาะเมื่อมีการเปลี่ยนคำตอบจริง)
  if (CLOUD_SYNC_INTERVAL) clearInterval(CLOUD_SYNC_INTERVAL);
  if (HAS_UNSAVED_ANSWERS && navigator.onLine !== false) scheduleCloudSync();
  CLOUD_SYNC_INTERVAL = setInterval(() => {
    if (HAS_UNSAVED_ANSWERS && isExamActive() && navigator.onLine !== false) {
      syncProgressToCloud();
    }
  }, 60000);

  // เริ่มจับเวลาถอยหลังทุก 1 วินาที (การตรวจ Anti-Cheat ทำงานผ่าน proctorV6 ชุดเดียวใน proctor.js)
  if (TIMER_INTERVAL) clearInterval(TIMER_INTERVAL);
  updateTimerDisplay();
  TIMER_INTERVAL = setInterval(() => {
    updateTimerDisplay();
  }, 1000);
  if (typeof syncPdfViewerForActiveExam === 'function') syncPdfViewerForActiveExam();
}

function setupMultiTabGuard() {
  closeMultiTabGuard();
  if (!EXAM_STATE || !CURRENT_STUDENT || typeof BroadcastChannel === 'undefined') return;
  try {
    const chName = `ASTRO_EXAM_GUARD_${EXAM_STATE.session.session_id}_${CURRENT_STUDENT.student_id}`;
    EXAM_TAB_CHANNEL = new BroadcastChannel(chName);
    EXAM_TAB_CHANNEL.onmessage = (ev) => {
      if (!ev.data || ev.data.sender === EXAM_TAB_ID || !isExamActive()) return;
      if (ev.data.type === 'TAB_OPENED') {
        EXAM_TAB_CHANNEL.postMessage({ type: 'TAB_CONFLICT', sender: EXAM_TAB_ID });
        recordCheatViolation('MULTI_TAB', 'ตรวจพบการเปิดหน้าข้อสอบซ้ำหลายแท็บพร้อมกันบนอุปกรณ์เดียวกัน');
      } else if (ev.data.type === 'TAB_CONFLICT') {
        recordCheatViolation('MULTI_TAB', 'ตรวจพบการเปิดหน้าข้อสอบซ้ำซ้อนจากแท็บอื่นในอุปกรณ์เดียวกัน');
      }
    };
    EXAM_TAB_CHANNEL.postMessage({ type: 'TAB_OPENED', sender: EXAM_TAB_ID });
  } catch (_) { }
}

function closeMultiTabGuard() {
  if (EXAM_TAB_CHANNEL) {
    try { EXAM_TAB_CHANNEL.close(); } catch (_) { }
    EXAM_TAB_CHANNEL = null;
  }
}

function stopExamTimers() {
  if (TIMER_INTERVAL) { clearInterval(TIMER_INTERVAL); TIMER_INTERVAL = null; }
  if (WATERMARK_INTERVAL) { clearInterval(WATERMARK_INTERVAL); WATERMARK_INTERVAL = null; }
  if (CLOUD_SYNC_INTERVAL) { clearInterval(CLOUD_SYNC_INTERVAL); CLOUD_SYNC_INTERVAL = null; }
  if (CLOUD_SYNC_DEBOUNCE) { clearTimeout(CLOUD_SYNC_DEBOUNCE); CLOUD_SYNC_DEBOUNCE = null; }
  closeMultiTabGuard();
  stopExamDomGuard();

  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => { });
  } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
    try { document.webkitExitFullscreen(); } catch (_) { }
  }
}

// #endregion

// #region JS: 11. Exam Renderer, Controls, Palette & Timer
/* ==================== การแสดงผลโจทย์และการเลือกตอบ ==================== */
function adjustExamFontSize(delta) {
  EXAM_FONT_SCALE = Math.max(-2, Math.min(3, EXAM_FONT_SCALE + delta));
  const stemPx = 17.5 + (EXAM_FONT_SCALE * 1.5);
  const choicePx = 16 + (EXAM_FONT_SCALE * 1.25);
  document.documentElement.style.setProperty('--exam-stem-size', `${stemPx}px`);
  document.documentElement.style.setProperty('--exam-choice-size', `${choicePx}px`);
}

function saveExamProgressLocal() {
  if (!EXAM_STATE) return;
  const payload = {
    questionOrder: EXAM_STATE.questions.map(q => q.question_id),
    choiceOrders: EXAM_STATE.choiceOrders,
    currentIndex: EXAM_STATE.currentIndex,
    currentUnitIndex: EXAM_STATE.currentUnitIndex,
    answers: EXAM_STATE.answers,
    flagged: Array.from(EXAM_STATE.flagged),
    cheatLogs: EXAM_STATE.cheatLogs,
    startedAtMs: EXAM_STATE.startedAtMs,
    rulesAcceptedAt: EXAM_STATE.rulesAcceptedAt
  };
  try { localStorage.setItem(EXAM_STATE.localKey, JSON.stringify(payload)); } catch (_) { }
}

function updateExamProgressUI() {
  if (!EXAM_STATE) return;
  const total = EXAM_STATE.questions.length;
  const answeredCount = EXAM_STATE.questions.filter(q => isQuestionAnswered(q, EXAM_STATE.answers[q.question_id])).length;
  const pct = total > 0 ? Math.round((answeredCount / total) * 100) : 0;

  const progressEl = document.getElementById('examProgressFill');
  if (progressEl) progressEl.style.width = `${pct}%`;
  const palText = document.getElementById('paletteProgressText');
  if (palText) palText.textContent = `ทำแล้ว ${answeredCount}/${total}`;
  const unEl = document.getElementById('pCountUnanswered');
  if (unEl) unEl.textContent = total - answeredCount;
  const flEl = document.getElementById('pCountFlagged');
  if (flEl) flEl.textContent = EXAM_STATE.flagged.size;
}

function renderChoicesByKindHTML(q) {
  if (q.qKind === 'TRUE_FALSE') return renderTrueFalseHTML(q);
  if (q.qKind === 'MATCHING') return renderMatchingHTML(q);
  if (q.qKind === 'ORDERING') return renderOrderingHTML(q);
  return renderMcqHTML(q);
}

function toggleScenarioCollapse() {
  const wrap = document.getElementById('scenarioBodyWrap');
  const btn = document.getElementById('btnToggleScenario');
  if (!wrap || !btn) return;
  const willHide = !wrap.classList.contains('d-none');
  wrap.classList.toggle('d-none', willHide);
  btn.innerHTML = willHide
    ? '<i class="bi bi-chevron-down me-1"></i>แสดงเนื้อหาสถานการณ์'
    : '<i class="bi bi-chevron-up me-1"></i>ย่อสถานการณ์';
}

function renderCurrentQuestion() {
  if (!EXAM_STATE) return;
  if (!Array.isArray(EXAM_STATE.units) || !EXAM_STATE.units.length) {
    EXAM_STATE.units = buildExamUnits(EXAM_STATE.questions);
  }
  const uIdx = Math.max(0, Math.min(EXAM_STATE.units.length - 1, EXAM_STATE.currentUnitIndex || 0));
  EXAM_STATE.currentUnitIndex = uIdx;
  const unit = EXAM_STATE.units[uIdx];
  const totalQ = EXAM_STATE.questions.length;
  const totalUnits = EXAM_STATE.units.length;

  updateExamProgressUI();

  const numBadge = document.getElementById('qNumberBadge');
  const codeBadge = document.getElementById('qCodeBadge');
  const typeBadge = document.getElementById('qTypeBadge');
  const flagBtn = document.getElementById('btnFlagQuestion');
  const scnArea = document.getElementById('qScenarioArea');
  const stemArea = document.getElementById('qStemArea');
  const imgArea = document.getElementById('qImageArea');
  const choicesArea = document.getElementById('qChoicesArea');

  if (unit.type === 'SCENARIO') {
    const firstNo = unit.indices[0] + 1;
    const lastNo = unit.indices[unit.indices.length - 1] + 1;
    const rangeLabel = firstNo === lastNo ? `ข้อที่ ${firstNo}` : `ข้อที่ ${firstNo}–${lastNo}`;
    const sc = unit.scenario || {};
    const unitAnswered = unit.questions.filter(sq => isQuestionAnswered(sq, EXAM_STATE.answers[sq.question_id])).length;
    const codes = Array.from(new Set(unit.questions.map(sq => sq.standard_code).filter(Boolean)));

    numBadge.textContent = `สถานการณ์: ${rangeLabel} (รวม ${totalQ} ข้อ)`;
    codeBadge.textContent = codes.length ? codes.join(', ') : 'โลก ดาราศาสตร์ฯ';
    if (typeBadge) {
      typeBadge.className = 'qtype-badge qtype-badge-scenario';
      typeBadge.innerHTML = `<i class="bi bi-layers-fill"></i> ปรนัยเชิงสถานการณ์ · ${unit.questions.length} ข้อย่อย`;
    }
    // ซ่อนปุ่มทบทวนด้านบนเพราะแต่ละข้อย่อยมีปุ่มทบทวนแยกของตัวเอง
    if (flagBtn) flagBtn.classList.add('d-none');

    const scnImgHtml = (sc.img && /^https?:|^data:/i.test(sc.img))
      ? `<div class="mt-2 text-center"><img src="${esc(sc.img)}" class="img-fluid rounded-3 border bg-white p-1" style="max-height:280px;"></div>`
      : '';

    scnArea.className = 'scenario-stage-box scenario-sticky-card mb-3';
    scnArea.innerHTML = `
      <div class="scenario-stage-header">
        <span><i class="bi bi-layers-fill me-1"></i>${esc(sc.title || 'สถานการณ์ฐานสมรรถนะ')}</span>
        <div class="d-flex align-items-center gap-2 flex-wrap">
          <span class="badge bg-info-subtle text-info-emphasis border border-info-subtle" id="scenarioUnitProgressBadge">ตอบแล้ว ${unitAnswered}/${unit.questions.length}</span>
          <button type="button" class="btn btn-sm btn-outline-primary py-0 px-2 rounded-2" id="btnToggleScenario" onclick="toggleScenarioCollapse()">
            <i class="bi bi-chevron-up me-1"></i>ย่อสถานการณ์
          </button>
        </div>
      </div>
      <div id="scenarioBodyWrap">
        ${sc.text ? `<div class="scenario-stage-body">${formatMathText(sc.text)}</div>` : ''}
        ${scnImgHtml}
      </div>
    `;
    scnArea.classList.remove('d-none');

    stemArea.innerHTML = '';
    stemArea.classList.add('d-none');
    imgArea.innerHTML = '';
    imgArea.classList.add('d-none');

    // แสดงทุกข้อย่อยของสถานการณ์เดียวกันบนหน้านี้ทั้งหมด
    choicesArea.innerHTML = unit.questions.map((sq, k) => {
      const qIdx = unit.indices[k];
      const isAns = isQuestionAnswered(sq, EXAM_STATE.answers[sq.question_id]);
      const isFlg = EXAM_STATE.flagged.has(sq.question_id);
      return `
        <section class="scenario-subq-card ${isAns ? 'is-answered' : ''}" data-q-card="${esc(sq.question_id)}">
          <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
            <div class="d-flex align-items-center gap-2 flex-wrap">
              <span class="badge bg-primary px-2 py-1 rounded-2">ข้อที่ ${qIdx + 1}</span>
              <span class="small text-muted">(${k + 1}/${unit.questions.length} ในสถานการณ์นี้)</span>
              ${sq.standard_code ? `<span class="badge bg-light text-secondary border">${esc(sq.standard_code)}</span>` : ''}
              <span class="badge ${isAns ? 'bg-success-subtle text-success border border-success-subtle' : 'bg-light text-muted border'}" data-q-status="${esc(sq.question_id)}">
                ${isAns ? '<i class="bi bi-check-circle-fill me-1"></i>ตอบแล้ว' : 'ยังไม่ตอบ'}
              </span>
            </div>
            <button type="button" class="btn btn-sm ${isFlg ? 'btn-warning text-dark fw-bold' : 'btn-outline-warning text-dark'} rounded-3 py-1 px-2"
              data-flag-btn="${esc(sq.question_id)}" onclick="toggleFlagQuestionById('${esc(sq.question_id)}')">
              <i class="bi ${isFlg ? 'bi-bookmark-fill' : 'bi-bookmark'}"></i> ${isFlg ? 'ทบทวนแล้ว' : 'ทบทวน'}
            </button>
          </div>
          <div class="scenario-subq-stem">${formatMathText(sq.stemText || sq.question_text)}</div>
          ${sq.question_img ? `<div class="mb-2 text-center"><img src="${esc(sq.question_img)}" class="img-fluid rounded-3 border" style="max-height:240px;"></div>` : ''}
          <div class="scenario-subq-choices">${renderChoicesByKindHTML(sq)}</div>
        </section>
      `;
    }).join('');
  } else {
    const qIdx = unit.indices[0];
    const q = unit.questions[0];
    EXAM_STATE.currentIndex = qIdx;

    numBadge.textContent = `ข้อที่ ${qIdx + 1} / ${totalQ}`;
    codeBadge.textContent = q.standard_code || 'โลก ดาราศาสตร์ฯ';
    const typeMeta = getQuestionTypeMeta(q.qKind, q);
    if (typeBadge) {
      typeBadge.className = `qtype-badge ${typeMeta.cls}`;
      typeBadge.innerHTML = `<i class="bi ${typeMeta.icon}"></i> ${esc(typeMeta.label)}`;
    }
    if (flagBtn) {
      const isFlagged = EXAM_STATE.flagged.has(q.question_id);
      flagBtn.classList.remove('d-none');
      flagBtn.className = `btn btn-sm ${isFlagged ? 'btn-warning text-dark fw-bold' : 'btn-outline-warning text-dark'} rounded-3`;
      flagBtn.innerHTML = `<i class="bi ${isFlagged ? 'bi-bookmark-fill' : 'bi-bookmark'}"></i> ${isFlagged ? 'ทำเครื่องหมายแล้ว' : 'ทำเครื่องหมายทบทวน'}`;
    }

    scnArea.innerHTML = '';
    scnArea.className = 'scenario-stage-box d-none mb-3';
    stemArea.classList.remove('d-none');
    stemArea.innerHTML = formatMathText(q.stemText || q.question_text);
    imgArea.classList.remove('d-none');
    imgArea.innerHTML = q.question_img
      ? `<img src="${esc(q.question_img)}" class="img-fluid rounded-3 border" style="max-height:260px;">`
      : '';
    choicesArea.innerHTML = renderChoicesByKindHTML(q);
  }

  // ปุ่มนำทางเลื่อนทีละหน้า (ข้ามทั้งกลุ่มสถานการณ์ในการกดครั้งเดียว)
  const prevUnit = EXAM_STATE.units[uIdx - 1];
  const nextUnit = EXAM_STATE.units[uIdx + 1];
  const btnPrev = document.getElementById('btnPrevQ');
  const btnNext = document.getElementById('btnNextQ');
  btnPrev.disabled = uIdx === 0;
  btnPrev.innerHTML = `<i class="bi bi-arrow-left me-1"></i> ${prevUnit && prevUnit.type === 'SCENARIO' ? 'สถานการณ์ก่อนหน้า' : 'ข้อก่อนหน้า'}`;
  if (uIdx === totalUnits - 1) {
    btnNext.innerHTML = '<i class="bi bi-check2-circle me-1"></i> ไปหน้าส่งข้อสอบ';
  } else {
    btnNext.innerHTML = `${nextUnit && nextUnit.type === 'SCENARIO' ? 'สถานการณ์ถัดไป' : 'ข้อถัดไป'} <i class="bi bi-arrow-right ms-1"></i>`;
  }

  typesetMath([document.getElementById('questionStageCard')]);
}

function selectChoice(qId, value) {
  if (!EXAM_STATE) return;
  EXAM_STATE.answers[qId] = value;
  const qIdx = EXAM_STATE.questions.findIndex(q => q.question_id === qId);
  if (qIdx >= 0) EXAM_STATE.currentIndex = qIdx;
  triggerAnswerAutoSave();

  // อัปเดตสถานะ .selected เฉพาะภายในการ์ดของข้อย่อยนั้น เพื่อไม่ให้กระทบข้อย่อยอื่นในหน้าเดียวกัน
  const cardEl = Array.from(document.querySelectorAll('[data-q-card]'))
    .find(el => el.dataset.qCard === String(qId));
  const choiceScope = cardEl || document.getElementById('qChoicesArea');
  if (choiceScope) {
    choiceScope.querySelectorAll('[data-choice-key]').forEach((el) => {
      el.classList.toggle('selected', el.dataset.choiceKey === String(value));
    });
  }

  if (cardEl && qIdx >= 0) {
    const isAns = isQuestionAnswered(EXAM_STATE.questions[qIdx], value);
    cardEl.classList.toggle('is-answered', isAns);
    const statusEl = cardEl.querySelector('[data-q-status]');
    if (statusEl) {
      statusEl.className = `badge ${isAns ? 'bg-success-subtle text-success border border-success-subtle' : 'bg-light text-muted border'}`;
      statusEl.innerHTML = isAns ? '<i class="bi bi-check-circle-fill me-1"></i>ตอบแล้ว' : 'ยังไม่ตอบ';
    }
    const unit = EXAM_STATE.units[EXAM_STATE.currentUnitIndex];
    const unitBadge = document.getElementById('scenarioUnitProgressBadge');
    if (unit && unit.type === 'SCENARIO' && unitBadge) {
      const done = unit.questions.filter(sq => isQuestionAnswered(sq, EXAM_STATE.answers[sq.question_id])).length;
      unitBadge.textContent = `ตอบแล้ว ${done}/${unit.questions.length}`;
    }
  }

  updateExamProgressUI();
  renderExamPalette();
}

function toggleFlagQuestionById(qId) {
  if (!EXAM_STATE) return;
  if (EXAM_STATE.flagged.has(qId)) EXAM_STATE.flagged.delete(qId);
  else EXAM_STATE.flagged.add(qId);
  const qIdx = EXAM_STATE.questions.findIndex(q => q.question_id === qId);
  if (qIdx >= 0) EXAM_STATE.currentIndex = qIdx;
  saveExamProgressLocal();

  const unit = EXAM_STATE.units[EXAM_STATE.currentUnitIndex];
  if (unit && unit.type === 'SCENARIO') {
    const isFlg = EXAM_STATE.flagged.has(qId);
    const btn = Array.from(document.querySelectorAll('[data-flag-btn]'))
      .find(el => el.dataset.flagBtn === String(qId));
    if (btn) {
      btn.className = `btn btn-sm ${isFlg ? 'btn-warning text-dark fw-bold' : 'btn-outline-warning text-dark'} rounded-3 py-1 px-2`;
      btn.innerHTML = `<i class="bi ${isFlg ? 'bi-bookmark-fill' : 'bi-bookmark'}"></i> ${isFlg ? 'ทบทวนแล้ว' : 'ทบทวน'}`;
    }
  } else {
    renderCurrentQuestion();
  }
  renderExamPalette();
}

function toggleFlagCurrent() {
  if (!EXAM_STATE) return;
  const q = EXAM_STATE.questions[EXAM_STATE.currentIndex];
  if (q) toggleFlagQuestionById(q.question_id);
}

function navigateQuestion(delta) {
  if (!EXAM_STATE) return;
  const units = EXAM_STATE.units || buildExamUnits(EXAM_STATE.questions);
  EXAM_STATE.units = units;
  const nextUnitIdx = (EXAM_STATE.currentUnitIndex || 0) + delta;
  if (nextUnitIdx >= units.length) {
    confirmSubmitExam();
    return;
  }
  if (nextUnitIdx >= 0 && nextUnitIdx < units.length) {
    EXAM_STATE.currentUnitIndex = nextUnitIdx;
    EXAM_STATE.currentIndex = units[nextUnitIdx].indices[0];
    saveExamProgressLocal();
    renderCurrentQuestion();
    renderExamPalette();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function jumpToQuestion(idx) {
  if (!EXAM_STATE) return;
  const units = EXAM_STATE.units || buildExamUnits(EXAM_STATE.questions);
  EXAM_STATE.units = units;
  const safeIdx = Math.max(0, Math.min(EXAM_STATE.questions.length - 1, idx));
  const targetUnitIdx = findUnitIndexByQuestionIndex(units, safeIdx);
  const unitChanged = targetUnitIdx !== EXAM_STATE.currentUnitIndex;

  EXAM_STATE.currentIndex = safeIdx;
  EXAM_STATE.currentUnitIndex = targetUnitIdx;
  saveExamProgressLocal();
  if (unitChanged) renderCurrentQuestion();
  renderExamPalette();

  const unit = units[targetUnitIdx];
  if (unit && unit.type === 'SCENARIO') {
    const targetQ = EXAM_STATE.questions[safeIdx];
    requestAnimationFrame(() => {
      const card = Array.from(document.querySelectorAll('[data-q-card]'))
        .find(el => el.dataset.qCard === String(targetQ.question_id));
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.classList.remove('subq-pulse');
        void card.offsetWidth;
        card.classList.add('subq-pulse');
      }
    });
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function renderExamPalette() {
  if (!EXAM_STATE) return;
  const units = EXAM_STATE.units || buildExamUnits(EXAM_STATE.questions);
  EXAM_STATE.units = units;
  updateExamProgressUI();

  let scnCounter = 0;
  const chunks = [];

  units.forEach((unit, uIdx) => {
    const isUnitCurrent = uIdx === EXAM_STATE.currentUnitIndex;

    const visibleIndices = unit.indices.filter((qIdx) => {
      const q = EXAM_STATE.questions[qIdx];
      const isAns = isQuestionAnswered(q, EXAM_STATE.answers[q.question_id]);
      const isFlg = EXAM_STATE.flagged.has(q.question_id);
      if (PALETTE_FILTER === 'UNANSWERED' && isAns) return false;
      if (PALETTE_FILTER === 'FLAGGED' && !isFlg) return false;
      return true;
    });

    if (unit.type === 'SCENARIO') {
      scnCounter++;
      if (!visibleIndices.length) return;
      const unitAnswered = unit.questions.filter(sq => isQuestionAnswered(sq, EXAM_STATE.answers[sq.question_id])).length;
      const btnsHtml = visibleIndices.map((qIdx) => {
        const q = EXAM_STATE.questions[qIdx];
        const rawAns = EXAM_STATE.answers[q.question_id];
        const isAns = isQuestionAnswered(q, rawAns);
        const isPart = !isAns && isQuestionPartial(q, rawAns);
        const isCur = isUnitCurrent && qIdx === EXAM_STATE.currentIndex;
        const isFlg = EXAM_STATE.flagged.has(q.question_id);
        return `<button type="button" data-q-idx="${qIdx}" class="q-nav-btn ${isAns ? 'answered' : (isPart ? 'partial' : '')} ${isCur ? 'current' : ''} ${isFlg ? 'flagged' : ''}" onclick="jumpToQuestion(${qIdx})">${qIdx + 1}</button>`;
      }).join('');

      chunks.push(`
        <div class="palette-scenario-group ${isUnitCurrent ? 'is-current-group' : ''}">
          <div class="palette-scenario-label" onclick="jumpToQuestion(${unit.indices[0]})" title="${esc(unit.scenario?.title || '')}">
            <span class="text-truncate"><i class="bi bi-layers-fill me-1"></i>สถานการณ์ ${scnCounter} (ข้อ ${unit.indices[0] + 1}–${unit.indices[unit.indices.length - 1] + 1})</span>
            <span class="badge ${unitAnswered === unit.questions.length ? 'bg-success-subtle text-success' : 'bg-info-subtle text-info-emphasis'}">${unitAnswered}/${unit.questions.length}</span>
          </div>
          <div class="palette-scenario-btns">${btnsHtml}</div>
        </div>
      `);
    } else {
      visibleIndices.forEach((qIdx) => {
        const q = EXAM_STATE.questions[qIdx];
        const rawAns = EXAM_STATE.answers[q.question_id];
        const isAns = isQuestionAnswered(q, rawAns);
        const isPart = !isAns && isQuestionPartial(q, rawAns);
        const isCur = isUnitCurrent;
        const isFlg = EXAM_STATE.flagged.has(q.question_id);
        chunks.push(`<button type="button" data-q-idx="${qIdx}" class="q-nav-btn ${isAns ? 'answered' : (isPart ? 'partial' : '')} ${isCur ? 'current' : ''} ${isFlg ? 'flagged' : ''}" onclick="jumpToQuestion(${qIdx})">${qIdx + 1}</button>`);
      });
    }
  });

  const grid = document.getElementById('questionPaletteGrid');
  if (!chunks.length) {
    grid.innerHTML = `<div class="small text-muted text-center py-2" style="grid-column:1 / -1;">
      ${PALETTE_FILTER === 'UNANSWERED' ? 'ตอบครบทุกข้อแล้ว' : 'ไม่มีข้อที่ทำเครื่องหมายทบทวน'}
    </div>`;
  } else {
    grid.innerHTML = chunks.join('');
  }
}

function renderMcqHTML(q) {
  const selectedOrigKey = normalizeChoiceAnswer(EXAM_STATE.answers[q.question_id]);
  return q.displayChoices.map((ch, cIdx) => {
    const isSelected = selectedOrigKey === ch.origKey;
    return `<div data-choice-key="${esc(ch.origKey)}" class="choice-card ${isSelected ? 'selected' : ''}" onclick="selectChoice('${esc(q.question_id)}', '${esc(ch.origKey)}')">
    <div class="choice-badge">${cIdx + 1}</div>
    <div class="flex-grow-1 pt-1">
      <div>${formatMathText(ch.text)}</div>
      ${ch.img ? `<img src="${esc(ch.img)}" class="img-fluid rounded-2 border mt-2" style="max-height:140px;">` : ''}
    </div>
  </div>`;
  }).join('');
}

function renderTrueFalseHTML(q) {
  const selected = normalizeTFAnswerCanonical(EXAM_STATE.answers[q.question_id]);
  return `<div class="tf-grid">
  ${q.tfChoices.map(ch => {
    const isTrue = ch.canonical === 'ถูก';
    const isSel = selected === ch.canonical;
    return `<div data-choice-key="${esc(ch.canonical)}" class="tf-card ${isTrue ? 'tf-true' : 'tf-false'} ${isSel ? 'selected' : ''}" onclick="selectChoice('${esc(q.question_id)}', '${esc(ch.canonical)}')">
      <span class="tf-icon"><i class="bi ${isTrue ? 'bi-check-lg' : 'bi-x-lg'}"></i></span>
      <div>
        <div>${formatMathText(ch.text)}</div>
        ${ch.img ? `<img src="${esc(ch.img)}" class="img-fluid rounded-2 border mt-2" style="max-height:120px;">` : ''}
      </div>
    </div>`;
  }).join('')}
</div>`;
}

function renderMatchingHTML(q) {
  const md = q.matchData;
  const ansMap = parseStudentMatchAnswer(EXAM_STATE.answers[q.question_id], q);
  const pairedCount = md.leftItems.filter(l => Boolean(ansMap[l.key])).length;

  let activeLeftKey = ACTIVE_MATCH_LEFT[q.question_id];
  if (!activeLeftKey || !md.leftItems.some(l => l.key === activeLeftKey)) {
    const firstEmpty = md.leftItems.find(l => !ansMap[l.key]);
    activeLeftKey = firstEmpty ? firstEmpty.key : (md.leftItems[0]?.key || '');
    ACTIVE_MATCH_LEFT[q.question_id] = activeLeftKey;
  }

  const usageByRightOrig = {};
  md.leftItems.forEach(l => {
    const chosenOrig = ansMap[l.key];
    if (chosenOrig) {
      if (!usageByRightOrig[chosenOrig]) usageByRightOrig[chosenOrig] = [];
      usageByRightOrig[chosenOrig].push(l.key);
    }
  });

  const leftHTML = md.leftItems.map(l => {
    const chosenOrig = ansMap[l.key] || '';
    const isActive = activeLeftKey === l.key;
    return `<div class="match-row ${chosenOrig ? 'matched' : ''} ${isActive ? 'active-target' : ''}" onclick="setActiveMatchLeft('${esc(q.question_id)}', '${esc(l.key)}')">
    <div class="match-left-header">
      <span class="match-num-badge">${esc(l.key)}</span>
      <div class="flex-grow-1">${formatMathText(l.text)}</div>
    </div>
    <div class="match-control-row" onclick="event.stopPropagation()">
      <select class="form-select form-select-sm match-select"
              onmousedown="markCalcInteraction()" onfocus="markCalcInteraction()"
              onchange="markCalcInteraction(); selectMatchPair('${esc(q.question_id)}', '${esc(l.key)}', this.value)">
        <option value="">-- เลือกคำตอบฝั่งขวา --</option>
        ${md.displayRightOptions.map(opt => {
      const shortTxt = opt.text.length > 70 ? opt.text.slice(0, 70) + '…' : opt.text;
      return `<option value="${esc(opt.origLabel)}" ${chosenOrig === opt.origLabel ? 'selected' : ''}>${esc(opt.displayLabel)}. ${esc(shortTxt)}</option>`;
    }).join('')}
      </select>
      ${chosenOrig ? `<button type="button" class="btn btn-sm btn-outline-secondary rounded-3" title="ล้างคู่นี้" onclick="clearMatchPair('${esc(q.question_id)}', '${esc(l.key)}')"><i class="bi bi-x-lg"></i></button>` : ''}
    </div>
  </div>`;
  }).join('');

  const rightBankHTML = md.displayRightOptions.map(opt => {
    const usedBy = usageByRightOrig[opt.origLabel] || [];
    return `<div class="match-bank-item ${usedBy.length ? 'used' : ''}" onclick="pickMatchRightOption('${esc(q.question_id)}', '${esc(opt.origLabel)}')" title="คลิกเพื่อจับคู่กับข้อ ${esc(activeLeftKey)}">
    <span class="match-letter-badge">${esc(opt.displayLabel)}</span>
    <div class="flex-grow-1">
      <div>${formatMathText(opt.text)}</div>
      ${opt.img ? `<img src="${esc(opt.img)}" class="img-fluid rounded-2 border mt-1" style="max-height:100px;">` : ''}
      ${usedBy.length ? `<div class="mt-1"><span class="badge bg-success bg-opacity-10 text-success border border-success border-opacity-25">จับคู่กับข้อ ${esc(usedBy.join(', '))}</span></div>` : ''}
    </div>
  </div>`;
  }).join('');

  return `
  <div class="matching-toolbar">
    <span><i class="bi bi-hand-index-thumb me-1"></i>เลือกคำตอบจากช่อง Dropdown หรือคลิกข้อฝั่งซ้าย (กำลังเลือกข้อ <strong>${esc(activeLeftKey)}</strong>) แล้วคลิกตัวเลือกฝั่งขวา</span>
    <div class="d-flex align-items-center gap-2">
      <span class="badge ${pairedCount === md.leftItems.length ? 'bg-success' : 'bg-warning text-dark'}">จับคู่แล้ว ${pairedCount}/${md.leftItems.length}</span>
      ${pairedCount > 0 ? `<button type="button" class="btn btn-sm btn-outline-danger py-0 px-2 rounded-3" onclick="clearAllMatches('${esc(q.question_id)}')">ล้างทั้งหมด</button>` : ''}
    </div>
  </div>
  <div class="matching-board">
    <div>${leftHTML}</div>
    <div class="match-bank-card">
      <div class="match-bank-title">
        <span><i class="bi bi-list-ul text-warning-emphasis me-1"></i>ตัวเลือกฝั่งขวา (${md.displayRightOptions.length} ตัวเลือก)</span>
      </div>
      ${rightBankHTML}
    </div>
  </div>
`;
}

function renderOrderingHTML(q) {
  const od = q.orderData;
  const savedOrder = parseStudentOrderAnswer(EXAM_STATE.answers[q.question_id], q);
  const isSaved = savedOrder.length === od.items.length;
  const currentOrder = isSaved ? savedOrder : od.initialOrder;
  const itemMap = new Map(od.items.map(it => [it.origNum, it]));
  const total = currentOrder.length;

  const listHTML = currentOrder.map((origNum, posIdx) => {
    const item = itemMap.get(origNum);
    if (!item) return '';
    return `<div class="order-item ${isSaved ? 'confirmed' : ''}"
               draggable="true"
               data-pos="${posIdx}"
               ondragstart="onOrderDragStart(event, '${esc(q.question_id)}', ${posIdx})"
               ondragover="onOrderDragOver(event)"
               ondragleave="onOrderDragLeave(event)"
               ondrop="onOrderDrop(event, '${esc(q.question_id)}', ${posIdx})"
               ondragend="onOrderDragEnd(event)">
    <span class="order-drag-handle" title="ลากเพื่อสลับตำแหน่ง"><i class="bi bi-grip-vertical"></i></span>
    <span class="order-rank-badge">${posIdx + 1}</span>
    <div class="flex-grow-1">
      <div>${formatMathText(item.text)}</div>
      ${item.img ? `<img src="${esc(item.img)}" class="img-fluid rounded-2 border mt-2" style="max-height:130px;">` : ''}
    </div>
    <div class="order-controls">
      <select class="form-select form-select-sm order-rank-select"
              title="ย้ายไปยังลำดับที่"
              onmousedown="markCalcInteraction()" onfocus="markCalcInteraction()"
              onchange="markCalcInteraction(); moveOrderItem('${esc(q.question_id)}', ${posIdx}, Number(this.value))">
        ${Array.from({ length: total }).map((_, idx) =>
      `<option value="${idx}" ${idx === posIdx ? 'selected' : ''}>ที่ ${idx + 1}</option>`
    ).join('')}
      </select>
      <button type="button" class="btn btn-sm btn-outline-secondary order-move-btn" ${posIdx === 0 ? 'disabled' : ''}
              title="เลื่อนขึ้น" onclick="moveOrderItem('${esc(q.question_id)}', ${posIdx}, ${posIdx - 1})">
        <i class="bi bi-arrow-up"></i>
      </button>
      <button type="button" class="btn btn-sm btn-outline-secondary order-move-btn" ${posIdx === total - 1 ? 'disabled' : ''}
              title="เลื่อนลง" onclick="moveOrderItem('${esc(q.question_id)}', ${posIdx}, ${posIdx + 1})">
        <i class="bi bi-arrow-down"></i>
      </button>
    </div>
  </div>`;
  }).join('');

  return `
  <div class="order-toolbar">
    <span><i class="bi bi-arrow-down-up me-1"></i><strong>ทิศทางการเรียง:</strong> ${esc(od.direction)}</span>
    <span class="small">ลากวาง / กดปุ่ม ▲▼ / เลือกลำดับ เพื่อจัดเรียงจาก <strong>1 → ${total}</strong></span>
  </div>
  <div class="order-list">${listHTML}</div>
  <div class="order-footer-bar ${isSaved ? 'is-saved' : ''}">
    <div class="small fw-semibold ${isSaved ? 'text-success' : 'text-secondary'}">
      ${isSaved
      ? '<i class="bi bi-check-circle-fill me-1"></i>บันทึกลำดับคำตอบของคุณแล้ว (สามารถปรับเปลี่ยนต่อได้จนกว่าจะส่งข้อสอบ)'
      : '<i class="bi bi-info-circle me-1"></i>ยังไม่ได้บันทึกลำดับข้อนี้ — เลื่อนสลับรายการ หรือกดปุ่ม "ยืนยันลำดับนี้" ด้านขวา'}
    </div>
    <div class="d-flex gap-2">
      ${!isSaved
      ? `<button type="button" class="btn btn-sm btn-success fw-semibold rounded-3 px-3" onclick="confirmCurrentOrder('${esc(q.question_id)}')"><i class="bi bi-check2 me-1"></i>ยืนยันลำดับนี้</button>`
      : `<button type="button" class="btn btn-sm btn-outline-secondary rounded-3" onclick="resetOrderItems('${esc(q.question_id)}')"><i class="bi bi-arrow-counterclockwise me-1"></i>เรียงใหม่</button>`}
    </div>
  </div>
`;
}

function setActiveMatchLeft(qId, leftKey) {
  ACTIVE_MATCH_LEFT[qId] = leftKey;
  renderCurrentQuestion();
}

function selectMatchPair(qId, leftKey, rightOrigLabel) {
  if (!EXAM_STATE) return;
  markCalcInteraction();
  const q = EXAM_STATE.questions.find(item => item.question_id === qId);
  if (!q || !q.matchData) return;

  const currentMap = parseStudentMatchAnswer(EXAM_STATE.answers[qId], q);
  if (rightOrigLabel) currentMap[leftKey] = rightOrigLabel;
  else delete currentMap[leftKey];

  const formatted = formatMatchingAnswerString(currentMap, q.matchData.leftItems);
  if (formatted) EXAM_STATE.answers[qId] = formatted;
  else delete EXAM_STATE.answers[qId];

  const nextUnpaired = q.matchData.leftItems.find(l => !currentMap[l.key]);
  if (nextUnpaired) ACTIVE_MATCH_LEFT[qId] = nextUnpaired.key;

  triggerAnswerAutoSave();
  renderCurrentQuestion();
  renderExamPalette();
}

function pickMatchRightOption(qId, rightOrigLabel) {
  if (!EXAM_STATE) return;
  const q = EXAM_STATE.questions.find(item => item.question_id === qId);
  if (!q || !q.matchData) return;
  const currentMap = parseStudentMatchAnswer(EXAM_STATE.answers[qId], q);
  let targetLeft = ACTIVE_MATCH_LEFT[qId];
  if (!targetLeft || !q.matchData.leftItems.some(l => l.key === targetLeft)) {
    const firstEmpty = q.matchData.leftItems.find(l => !currentMap[l.key]);
    targetLeft = firstEmpty ? firstEmpty.key : q.matchData.leftItems[0].key;
  }
  selectMatchPair(qId, targetLeft, rightOrigLabel);
}

function clearMatchPair(qId, leftKey) {
  selectMatchPair(qId, leftKey, '');
}

function clearAllMatches(qId) {
  if (!EXAM_STATE) return;
  delete EXAM_STATE.answers[qId];
  delete ACTIVE_MATCH_LEFT[qId];
  triggerAnswerAutoSave();
  renderCurrentQuestion();
  renderExamPalette();
}

function moveOrderItem(qId, fromIdx, toIdx) {
  if (!EXAM_STATE) return;
  markCalcInteraction();
  const q = EXAM_STATE.questions.find(item => item.question_id === qId);
  if (!q || !q.orderData) return;
  const existing = parseStudentOrderAnswer(EXAM_STATE.answers[qId], q);
  const arr = (existing.length === q.orderData.items.length ? existing : q.orderData.initialOrder).slice();
  if (fromIdx < 0 || fromIdx >= arr.length || toIdx < 0 || toIdx >= arr.length) return;
  const [moved] = arr.splice(fromIdx, 1);
  arr.splice(toIdx, 0, moved);
  EXAM_STATE.answers[qId] = formatOrderAnswerString(arr);
  triggerAnswerAutoSave();
  renderCurrentQuestion();
  renderExamPalette();
}

function confirmCurrentOrder(qId) {
  if (!EXAM_STATE) return;
  const q = EXAM_STATE.questions.find(item => item.question_id === qId);
  if (!q || !q.orderData) return;
  const existing = parseStudentOrderAnswer(EXAM_STATE.answers[qId], q);
  const arr = (existing.length === q.orderData.items.length ? existing : q.orderData.initialOrder).slice();
  EXAM_STATE.answers[qId] = formatOrderAnswerString(arr);
  triggerAnswerAutoSave();
  renderCurrentQuestion();
  renderExamPalette();
}

function resetOrderItems(qId) {
  if (!EXAM_STATE) return;
  delete EXAM_STATE.answers[qId];
  triggerAnswerAutoSave();
  renderCurrentQuestion();
  renderExamPalette();
}

function onOrderDragStart(e, qId, posIdx) {
  ORDER_DRAG_SRC = { qId, posIdx };
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(posIdx));
  }
  e.currentTarget.classList.add('dragging');
}

function onOrderDragOver(e) {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  e.currentTarget.classList.add('drag-over');
}

function onOrderDragLeave(e) {
  e.currentTarget.classList.remove('drag-over');
}

function onOrderDrop(e, qId, targetIdx) {
  e.preventDefault();
  e.currentTarget.classList.remove('drag-over');
  if (ORDER_DRAG_SRC && ORDER_DRAG_SRC.qId === qId && ORDER_DRAG_SRC.posIdx !== targetIdx) {
    moveOrderItem(qId, ORDER_DRAG_SRC.posIdx, targetIdx);
  }
  ORDER_DRAG_SRC = null;
}

function onOrderDragEnd(e) {
  e.currentTarget.classList.remove('dragging');
  document.querySelectorAll('.order-item.drag-over').forEach(el => el.classList.remove('drag-over'));
  ORDER_DRAG_SRC = null;
}

function setPaletteFilter(mode) {
  PALETTE_FILTER = mode;
  document.getElementById('pFilterAll').classList.toggle('active', mode === 'ALL');
  document.getElementById('pFilterUnanswered').classList.toggle('active', mode === 'UNANSWERED');
  document.getElementById('pFilterFlagged').classList.toggle('active', mode === 'FLAGGED');
  renderExamPalette();
}

function updateTimerDisplay() {
  if (!EXAM_STATE) return;
  const pill = document.getElementById('examTimerPill');
  const txt = document.getElementById('examTimerText');
  if (!pill || !txt) return;

  if (!EXAM_STATE.endAtMs || !Number.isFinite(EXAM_STATE.endAtMs)) {
    txt.textContent = 'ไม่จำกัดเวลา';
    pill.classList.remove('warning');
    return;
  }

  const nowServerMs = Date.now() + (EXAM_STATE.serverClockOffsetMs || 0);
  const remainSec = Math.max(0, Math.ceil((EXAM_STATE.endAtMs - nowServerMs) / 1000));
  const hrs = Math.floor(remainSec / 3600);
  const mins = Math.floor((remainSec % 3600) / 60);
  const secs = remainSec % 60;

  txt.textContent = hrs > 0
    ? `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  pill.classList.toggle('warning', remainSec <= 300);

  if (remainSec <= 0 && !EXAM_STATE.isSubmitting) {
    submitExam(true, false);
  }
}

// #endregion

// #region JS: 12. Submit Exam & Result Dialog
/* ==================== การส่งข้อสอบและตรวจให้คะแนน ==================== */
function confirmSubmitExam() {
  if (!EXAM_STATE || EXAM_STATE.isSubmitting) return;
  EXAM_STATE.isConfirmingSubmit = true;

  const total = EXAM_STATE.questions.length;
  const answered = EXAM_STATE.questions.filter(q => isQuestionAnswered(q, EXAM_STATE.answers[q.question_id])).length;
  const unanswered = total - answered;
  const flagged = EXAM_STATE.flagged.size;

  const iconEl = document.getElementById('confirmSubmitIcon');
  const headEl = document.getElementById('confirmSubmitHeading');
  const detailEl = document.getElementById('confirmSubmitDetail');
  const errEl = document.getElementById('confirmSubmitErr');
  const execBtn = document.getElementById('btnExecuteSubmit');
  const cancelBtn = document.getElementById('btnCancelConfirmSubmit');
  const closeBtn = document.getElementById('btnCloseConfirmSubmit');
  const jumpBtn = document.getElementById('btnJumpFirstUnanswered');

  document.getElementById('cfStatAnswered').textContent = answered;
  document.getElementById('cfStatUnanswered').textContent = unanswered;
  document.getElementById('cfStatFlagged').textContent = flagged;

  errEl.classList.add('hidden');
  errEl.textContent = '';
  execBtn.disabled = false;
  cancelBtn.disabled = false;
  closeBtn.disabled = false;
  execBtn.innerHTML = '<i class="bi bi-check2-circle me-1"></i> ยืนยันส่งข้อสอบ';
  jumpBtn.classList.toggle('hidden', unanswered === 0);

  if (unanswered > 0) {
    iconEl.innerHTML = '<i class="bi bi-exclamation-triangle-fill text-warning"></i>';
    headEl.textContent = `ยังเหลือข้อสอบที่ทำไม่ครบอีก ${unanswered} ข้อ`;
    detailEl.textContent = `คุณทำสมบูรณ์แล้ว ${answered} จากทั้งหมด ${total} ข้อ หากยืนยันส่งแล้วจะไม่สามารถกลับมาแก้ไขคำตอบได้อีก`;
  } else {
    iconEl.innerHTML = '<i class="bi bi-check-circle-fill text-success"></i>';
    headEl.textContent = `ทำข้อสอบครบทั้ง ${total} ข้อแล้ว`;
    detailEl.textContent = flagged > 0
      ? `ยังมีข้อที่ทำเครื่องหมายทบทวนไว้ ${flagged} ข้อ หากตรวจสอบเรียบร้อยแล้วสามารถกดยืนยันส่งข้อสอบได้เลย`
      : 'ตรวจสอบเรียบร้อยแล้วใช่หรือไม่? เมื่อกดยืนยันระบบจะบันทึกคำตอบและคำนวณคะแนนทันที';
  }

  bootstrap.Modal.getOrCreateInstance(document.getElementById('confirmSubmitModal')).show();
}

function jumpToFirstUnanswered() {
  if (!EXAM_STATE) return;
  const idx = EXAM_STATE.questions.findIndex(q => !isQuestionAnswered(q, EXAM_STATE.answers[q.question_id]));
  const modal = bootstrap.Modal.getInstance(document.getElementById('confirmSubmitModal'));
  if (modal) modal.hide();
  if (idx >= 0) {
    jumpToQuestion(idx);
  }
}

async function executeSubmitFromModal() {
  const execBtn = document.getElementById('btnExecuteSubmit');
  const cancelBtn = document.getElementById('btnCancelConfirmSubmit');
  const closeBtn = document.getElementById('btnCloseConfirmSubmit');
  const errEl = document.getElementById('confirmSubmitErr');

  execBtn.disabled = true;
  cancelBtn.disabled = true;
  closeBtn.disabled = true;
  errEl.classList.add('hidden');
  execBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>กำลังส่งกระดาษคำตอบ...';

  const ok = await submitExam(false, false);
  if (ok) {
    const modal = bootstrap.Modal.getInstance(document.getElementById('confirmSubmitModal'));
    if (modal) modal.hide();
  } else {
    execBtn.disabled = false;
    cancelBtn.disabled = false;
    closeBtn.disabled = false;
    execBtn.innerHTML = '<i class="bi bi-check2-circle me-1"></i> ลองส่งอีกครั้ง';
  }
}

function showSubmissionResultDialog({ isCheatAutoSubmit, isTimeout, showScore, score, maxScore, percent }) {
  const headerEl = document.getElementById('submitResultHeader');
  const bodyEl = document.getElementById('submitResultBody');

  if (isCheatAutoSubmit) {
    headerEl.className = 'modal-header bg-danger text-white border-0 rounded-top-4';
    headerEl.innerHTML = '<h5 class="modal-title fw-bold"><i class="bi bi-exclamation-octagon-fill me-2"></i>บังคับส่งข้อสอบอัตโนมัติ</h5>';
    bodyEl.innerHTML = `
    <p class="fw-semibold text-danger mb-2">ตรวจพบพฤติกรรมผิดกฎการสอบครบ ${MAX_CHEAT_STRIKES} ครั้ง</p>
    <p class="small text-muted mb-0">ระบบได้บันทึกกระดาษคำตอบและหลักฐานประวัติการแจ้งเตือนส่งไปยังครูผู้สอนเพื่อพิจารณาตามระเบียบการสอบแล้ว</p>
  `;
  } else if (isTimeout) {
    headerEl.className = 'modal-header bg-warning text-dark border-0 rounded-top-4';
    headerEl.innerHTML = '<h5 class="modal-title fw-bold"><i class="bi bi-alarm-fill me-2"></i>หมดเวลาทำข้อสอบ</h5>';
    bodyEl.innerHTML = showScore
      ? `<p class="text-muted mb-2">ระบบได้บันทึกกระดาษคำตอบของคุณโดยอัตโนมัติ</p>
       <div class="display-5 fw-bold text-primary my-2">${score} / ${maxScore}</div>
       <div class="fw-semibold text-secondary">คิดเป็นร้อยละ ${percent}%</div>`
      : `<p class="fw-semibold mb-0">ระบบได้ส่งกระดาษคำตอบของคุณเรียบร้อยแล้ว (รอครูผู้สอนประกาศผลคะแนน)</p>`;
  } else {
    headerEl.className = 'modal-header bg-success text-white border-0 rounded-top-4';
    headerEl.innerHTML = '<h5 class="modal-title fw-bold"><i class="bi bi-check-circle-fill me-2"></i>ส่งกระดาษคำตอบเรียบร้อยแล้ว</h5>';
    bodyEl.innerHTML = showScore
      ? `<p class="text-muted small mb-1">คะแนนที่คุณได้รับ</p>
       <div class="display-5 fw-bold text-success my-2">${score} / ${maxScore}</div>
       <div class="badge bg-success bg-opacity-10 text-success fs-6 px-3 py-2 rounded-pill">คิดเป็นร้อยละ ${percent}%</div>`
      : `<p class="fw-semibold mb-0">บันทึกกระดาษคำตอบเรียบร้อยแล้ว กรุณารอครูผู้สอนประกาศผลคะแนน</p>`;
  }

  bootstrap.Modal.getOrCreateInstance(document.getElementById('submitResultModal')).show();
}

async function submitExam(isTimeout, isCheatAutoSubmit) {
  if (!EXAM_STATE || EXAM_STATE.isSubmitting) return false;
  EXAM_STATE.isSubmitting = true;
  EXAM_STATE.isConfirmingSubmit = false;

  const st = EXAM_STATE;
  const se = st.session;

  try {
    // ดันคิวหลักฐานความปลอดภัยแบบจำกัดเวลาไม่เกิน 1.5 วินาที เพื่อไม่ให้ปุ่มส่งข้อสอบค้าง
    if (typeof flushSecurityEventQueue === 'function') {
      await Promise.race([
        flushSecurityEventQueue().catch(() => { }),
        new Promise(resolve => setTimeout(resolve, 1500))
      ]);
    }

    const result = await callEdgeFn('submit-exam', {
      session_id: se.session_id,
      student_id: CURRENT_STUDENT.student_id,
      student_auth_token: STUDENT_AUTH_TOKEN,
      answers: st.answers,
      is_timeout: Boolean(isTimeout),
      is_cheat_auto_submit: Boolean(isCheatAutoSubmit)
    }, { timeoutMs: 25000 });

    stopExamTimers();
    hideAllAppModals();
    if (typeof pdfViewerResetForExamEnd === 'function') pdfViewerResetForExamEnd(se.session_id);
    try { localStorage.removeItem(st.localKey); } catch (_) { }
    EXAM_STATE = null;
    HAS_UNSAVED_ANSWERS = false;
    ANSWER_REV = 0;
    SYNCED_ANSWER_REV = 0;
    showPortalView();

    showSubmissionResultDialog({
      isCheatAutoSubmit: isCheatAutoSubmit || result.status === 'SubmittedFlagged',
      isTimeout: isTimeout || result.status === 'SubmittedAuto',
      showScore: result.show_score !== false,
      score: result.score,
      maxScore: result.max_score,
      percent: result.percent
    });
    return true;
  } catch (err) {
    if (EXAM_STATE) EXAM_STATE.isSubmitting = false;
    const msg = err && err.name === 'AbortError'
      ? 'การเชื่อมต่อหมดเวลา (เกิน 25 วินาที) กรุณาลองกดส่งใหม่อีกครั้ง'
      : (err && err.message ? err.message : String(err));
    const errEl = document.getElementById('confirmSubmitErr');
    const cfModalEl = document.getElementById('confirmSubmitModal');
    const isCfOpen = Boolean(cfModalEl && cfModalEl.classList.contains('show'));
    if (errEl) {
      errEl.textContent = 'ไม่สามารถส่งข้อสอบได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่ (คำตอบของคุณยังปลอดภัยอยู่ในเครื่อง): ' + msg;
      errEl.classList.remove('hidden');
    }
    if (!isCfOpen) {
      alert('ไม่สามารถส่งข้อสอบได้ (คำตอบยังปลอดภัยอยู่ในเครื่อง): ' + msg);
    }
    return false;
  }
}

// #endregion

// #region JS: 13. Answer Review Modal
/* ==================== ดูเฉลยละเอียดหลังสอบ (เมื่อครูเปิดอนุญาต) ==================== */
async function openAnswerReview(sessionId) {
  const se = PORTAL_SESSIONS.find(s => s.session_id === sessionId);
  const sub = PORTAL_SUBMISSIONS.find(s => s.session_id === sessionId && String(s.status).startsWith('Submitted'));
  if (!se || !sub) return;

  document.getElementById('reviewModalTitle').textContent = `เฉลยละเอียด: ${se.title}`;
  const body = document.getElementById('reviewModalBody');
  body.innerHTML = '<div class="text-center py-4"><span class="spinner-border spinner-border-sm me-2"></span>กำลังโหลดเฉลย...</div>';
  bootstrap.Modal.getOrCreateInstance(document.getElementById('resultReviewModal')).show();

  let revPayload;
  try {
    revPayload = await callEdgeFn('get-exam-questions', {
      session_id: sessionId,
      student_id: CURRENT_STUDENT.student_id,
      student_auth_token: STUDENT_AUTH_TOKEN,
      mode: 'review'
    });
  } catch (err) {
    body.innerHTML = `<div class="alert alert-warning mb-0">${esc(err.message || 'ไม่สามารถโหลดเฉลยได้')}</div>`;
    return;
  }

  // จัดลำดับข้อสอบโดยคงกลุ่มสถานการณ์ไว้ด้วยกัน แล้วแบ่งเป็นหน่วยการแสดงผล
  const qData = revPayload.questions || [];
  const qMap = new Map((qData || []).map(q => [q.question_id, q]));
  const revOrder = Array.isArray(revPayload.question_ids) && revPayload.question_ids.length
    ? revPayload.question_ids
    : (Array.isArray(se.question_ids) && se.question_ids.length ? se.question_ids : qData.map(q => q.question_id));

  const rawOrdered = orderQuestionsPreserveScenarios(
    revOrder.map(id => qMap.get(id)).filter(Boolean).map(q => prepareQuestionItem(q, null, false))
  );
  const revUnits = buildExamUnits(rawOrdered);
  const ansObj = sub.answers || {};

  // ฟังก์ชันช่วยสร้าง HTML เฉลยรายข้อ
  const renderSingleReviewItem = (q, displayNo) => {
    const rawMyAns = ansObj[q.question_id];
    const isRight = gradeQuestion(q, rawMyAns);
    const meta = getQuestionTypeMeta(q.qKind, q);
    let detailHtml = '';

    if (q.qKind === 'TRUE_FALSE') {
      const myTF = normalizeTFAnswerCanonical(rawMyAns);
      detailHtml = `
        <div class="small mb-1">คำตอบของคุณ: <strong>${myTF ? esc(myTF) : 'ไม่ได้ตอบ'}</strong></div>
        <div class="small text-success fw-bold mb-1">เฉลยที่ถูกต้อง: ${esc(q.canonicalCorrect)}</div>`;
    } else if (q.qKind === 'MATCHING') {
      const md = q.matchData;
      const stMap = parseStudentMatchAnswer(rawMyAns, q);
      const rightByOrig = new Map(md.rightItems.map(r => [r.origLabel, r]));
      detailHtml = `<div class="table-responsive mt-2"><table class="table table-sm table-bordered bg-white mb-1 small">
        <thead class="table-light"><tr><th>รายการฝั่งซ้าย</th><th>คำตอบของคุณ</th><th>เฉลยที่ถูกต้อง</th></tr></thead>
        <tbody>
          ${md.leftItems.map(l => {
        const myLbl = stMap[l.key] || '';
        const corLbl = md.correctMap[l.key] || '';
        const pairOk = myLbl && myLbl === corLbl;
        const myItem = rightByOrig.get(myLbl);
        const corItem = rightByOrig.get(corLbl);
        return `<tr>
              <td><strong>${esc(l.key)}.</strong> ${formatMathText(l.text)}</td>
              <td class="${pairOk ? 'text-success fw-semibold' : 'text-danger'}">
                ${myItem ? `${esc(myLbl)}. ${formatMathText(myItem.text)}` : 'ไม่ได้จับคู่'}
                <i class="bi ${pairOk ? 'bi-check-circle-fill' : 'bi-x-circle-fill'} ms-1"></i>
              </td>
              <td class="text-success fw-semibold">${corItem ? `${esc(corLbl)}. ${formatMathText(corItem.text)}` : '-'}</td>
            </tr>`;
      }).join('')}
        </tbody>
      </table></div>`;
    } else if (q.qKind === 'ORDERING') {
      const od = q.orderData;
      const stOrder = parseStudentOrderAnswer(rawMyAns, q);
      const itemMap = new Map(od.items.map(it => [it.origNum, it]));
      detailHtml = `
        <div class="small text-muted mb-2"><i class="bi bi-arrow-down-up me-1"></i>ทิศทาง: ${esc(od.direction)}</div>
        <div class="row g-2 mt-1">
          <div class="col-md-6"><div class="bg-white border rounded-3 p-2 h-100">
            <div class="small fw-bold mb-1">ลำดับที่คุณเรียง</div>
            ${stOrder.length ? stOrder.map((num, pIdx) => {
        const it = itemMap.get(num);
        const posOk = od.correctOrder[pIdx] === num;
        return `<div class="small mb-1 ${posOk ? 'text-success' : 'text-danger'}"><strong>${pIdx + 1}.</strong> ${it ? formatMathText(it.text) : '-'} <i class="bi ${posOk ? 'bi-check-lg' : 'bi-x-lg'}"></i></div>`;
      }).join('') : '<div class="small text-muted">ไม่ได้ตอบ</div>'}
          </div></div>
          <div class="col-md-6"><div class="bg-white border border-success border-opacity-50 rounded-3 p-2 h-100">
            <div class="small fw-bold text-success mb-1">ลำดับที่ถูกต้อง</div>
            ${od.correctOrder.map((num, pIdx) => {
        const it = itemMap.get(num);
        return `<div class="small mb-1"><strong>${pIdx + 1}.</strong> ${it ? formatMathText(it.text) : '-'}</div>`;
      }).join('')}
          </div></div>
        </div>`;
    } else {
      const myAns = normalizeChoiceAnswer(rawMyAns);
      const corAns = normalizeChoiceAnswer(q.correct_answer);
      const choices = [q.choice_a, q.choice_b, q.choice_c, q.choice_d, q.choice_e];
      const choiceImgs = [q.choice_a_img, q.choice_b_img, q.choice_c_img, q.choice_d_img, q.choice_e_img];
      const myImg = myAns ? choiceImgs[Number(myAns) - 1] : '';
      const corImg = corAns ? choiceImgs[Number(corAns) - 1] : '';
      detailHtml = `
        <div class="small mb-1">
          คำตอบของคุณ: <strong>${myAns ? `${myAns}. ${formatMathText(choices[Number(myAns) - 1] || '')}` : 'ไม่ได้ตอบ'}</strong>
          ${myImg ? `<div class="mt-1"><img src="${esc(myImg)}" class="img-fluid rounded-2 border" style="max-height:110px;"></div>` : ''}
        </div>
        <div class="small text-success fw-bold mb-1">
          เฉลยที่ถูกต้อง: ${corAns}. ${formatMathText(choices[Number(corAns) - 1] || '')}
          ${corImg ? `<div class="mt-1"><img src="${esc(corImg)}" class="img-fluid rounded-2 border" style="max-height:110px;"></div>` : ''}
        </div>`;
    }

    return `<div class="border rounded-3 p-3 mb-2 ${isRight ? 'border-success bg-success bg-opacity-10' : 'border-danger bg-danger bg-opacity-10'}">
      <div class="d-flex justify-content-between align-items-center flex-wrap gap-1 mb-2">
        <div class="d-flex align-items-center gap-2">
          <span class="fw-bold">ข้อที่ ${displayNo}</span>
          <span class="qtype-badge ${meta.cls}" style="padding:0.15rem 0.5rem;font-size:11.5px;">${esc(meta.label)}</span>
        </div>
        <span class="badge ${isRight ? 'bg-success' : 'bg-danger'}">${isRight ? 'ตอบถูก' : 'ตอบผิด'}</span>
      </div>
      <div class="mb-2">${formatMathText(q.stemText || q.question_text)}</div>
      ${q.question_img ? `<div class="mb-2"><img src="${esc(q.question_img)}" class="img-fluid rounded-2 border" style="max-height:200px;"></div>` : ''}
      ${detailHtml}
      ${q.solution_text ? `<div class="small bg-white p-2 rounded-2 border mt-2"><strong>คำอธิบาย:</strong> ${formatMathText(q.solution_text)}</div>` : ''}
    </div>`;
  };

  // เรนเดอร์ผลคะแนนรวมและเฉลยแต่ละหน่วย
  body.innerHTML = `<div class="alert alert-primary border-0 rounded-3 mb-3">
    คะแนนที่ได้: <strong>${sub.score} / ${sub.max_score}</strong> คะแนน (${sub.percent}%)
  </div>` + revUnits.map((u) => {
    if (u.type === 'SCENARIO') {
      const sc = u.scenario || {};
      const firstNo = u.indices[0] + 1;
      const lastNo = u.indices[u.indices.length - 1] + 1;
      return `<div class="scenario-stage-box mb-3">
        <div class="scenario-stage-header">
          <span><i class="bi bi-layers-fill me-1"></i>${esc(sc.title || 'สถานการณ์ฐานสมรรถนะ')} (ข้อที่ ${firstNo}–${lastNo})</span>
          ${sc.competency ? `<span class="badge bg-white text-info-emphasis border">${esc(sc.competency)}</span>` : ''}
        </div>
        ${sc.text ? `<div class="scenario-stage-body small mb-2">${formatMathText(sc.text)}</div>` : ''}
        ${(sc.img && /^https?:|^data:/i.test(sc.img)) ? `<div class="mb-2 text-center"><img src="${esc(sc.img)}" class="img-fluid rounded-2 border bg-white p-1" style="max-height:200px;"></div>` : ''}
        ${u.questions.map((sq, k) => renderSingleReviewItem(sq, u.indices[k] + 1)).join('')}
      </div>`;
    }
    return renderSingleReviewItem(u.questions[0], u.indices[0] + 1);
  }).join('');

  typesetMath([body]);
}

// #endregion
