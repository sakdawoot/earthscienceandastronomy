// supabase/functions/submit-exam/index.ts
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const THAI_RIGHT_LABELS = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ', 'ช', 'ซ', 'ฌ', 'ญ', 'ฎ', 'ฏ', 'ฐ', 'ฑ', 'ฒ', 'ณ', 'ด', 'ต', 'ถ', 'ท'];

interface StudentTokenPayload {
  sid: string;
  jti: string;
  iat: number;
  exp: number;
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(input: string): Uint8Array {
  const padLen = (4 - (input.length % 4)) % 4;
  const b64 = (input + '='.repeat(padLen)).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const len = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < len; i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0;
}

async function hmacBytes(data: string, secret: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return new Uint8Array(sig);
}

async function verifyStudentAuthToken(token: string, secret: string): Promise<StudentTokenPayload | null> {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  const expectedSig = toBase64Url(await hmacBytes(`${headerB64}.${payloadB64}`, secret));
  if (!timingSafeEqualStr(sigB64, expectedSig)) return null;

  try {
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadB64))) as StudentTokenPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload?.sid || !payload?.jti || typeof payload.exp !== 'number') return null;
    if (payload.exp <= nowSec) return null;
    return payload;
  } catch {
    return null;
  }
}

async function deterministicPermutation(n: number, seed: string, secret: string): Promise<number[]> {
  const perm = Array.from({ length: n }, (_, i) => i);
  if (n <= 1) return perm;

  for (let i = n - 1; i > 0; i--) {
    const digest = await hmacBytes(`${seed}:step:${i}`, secret);
    const rand32 =
      ((digest[0] << 24) | (digest[1] << 16) | (digest[2] << 8) | digest[3]) >>> 0;
    const j = rand32 % (i + 1);
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  if (perm.every((v, idx) => v === idx)) {
    [perm[0], perm[1]] = [perm[1], perm[0]];
  }
  return perm;
}

function parseQuestionDataObj(q: Record<string, unknown>): Record<string, unknown> {
  if (!q || q.question_data == null) return {};
  if (typeof q.question_data === 'object' && !Array.isArray(q.question_data)) {
    return q.question_data as Record<string, unknown>;
  }
  if (typeof q.question_data === 'string' && q.question_data.trim()) {
    try {
      const parsed = JSON.parse(q.question_data);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function detectQuestionKind(q: Record<string, unknown>): 'MCQ' | 'TRUE_FALSE' | 'MATCHING' | 'ORDERING' {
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

function normalizeChoiceAnswer(val: unknown): string {
  const s = String(val == null ? '' : val).trim().replace(/\.$/, '').toLowerCase();
  if (!s) return '';
  if (['1', 'ก', 'a', 'choice_a'].includes(s)) return '1';
  if (['2', 'ข', 'b', 'choice_b'].includes(s)) return '2';
  if (['3', 'ค', 'c', 'choice_c'].includes(s)) return '3';
  if (['4', 'ง', 'd', 'choice_d'].includes(s)) return '4';
  if (['5', 'จ', 'e', 'choice_e'].includes(s)) return '5';
  return s;
}

function normalizeTFAnswerCanonical(val: unknown): string {
  const s = String(val == null ? '' : val).trim().toLowerCase();
  if (!s) return '';
  if (['ผิด', 'false', 'f', '2', 'ข', 'ข.', 'b', '0', 'เท็จ', 'ไม่ถูกต้อง', 'ไม่ใช่'].includes(s)) return 'ผิด';
  if (['ถูก', 'true', 't', '1', 'ก', 'ก.', 'a', 'จริง', 'ถูกต้อง', 'ใช่'].includes(s)) return 'ถูก';
  return '';
}

function normalizeMatchLabel(raw: unknown, maxLen: number): string {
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

function splitPairOutsideMath(str: unknown): [string, string] | null {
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

function parseMatchingCorrectMap(rawAns: unknown, leftCount: number, rightCount: number): Record<string, string> {
  const map: Record<string, string> = {};
  if (!rawAns) return map;
  if (Array.isArray(rawAns)) {
    rawAns.forEach((val, idx) => {
      const lbl = normalizeMatchLabel(val, rightCount);
      if (lbl) map[String(idx + 1)] = lbl;
    });
    return map;
  }
  if (typeof rawAns === 'object') {
    Object.entries(rawAns as Record<string, unknown>).forEach(([k, v]) => {
      const numKey = String(k).replace(/[^\d]/g, '') || String(k).trim();
      const lbl = normalizeMatchLabel(v, rightCount);
      if (numKey && lbl) map[numKey] = lbl;
    });
    return map;
  }
  const str = String(rawAns).trim();
  if (str.startsWith('{') || str.startsWith('[')) {
    try {
      return parseMatchingCorrectMap(JSON.parse(str), leftCount, rightCount);
    } catch { /* ignore */ }
  }
  const parts = str.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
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

function parseOrderSequence(rawOrder: unknown, itemCount: number): number[] {
  const n = Math.max(1, itemCount || 0);
  let tokens: unknown[] = [];
  if (Array.isArray(rawOrder)) {
    tokens = rawOrder;
  } else if (typeof rawOrder === 'string' && rawOrder.trim()) {
    const s = rawOrder.trim();
    if (s.startsWith('[')) {
      try {
        const arr = JSON.parse(s);
        if (Array.isArray(arr)) tokens = arr;
      } catch { /* ignore */ }
    }
    if (!tokens.length) {
      tokens = s.split(/[→⇒\->,;\s|]+/).filter(Boolean);
      if (tokens.length === 1 && String(tokens[0]).length === n) {
        tokens = String(tokens[0]).split('');
      }
    }
  }

  const parsed: number[] = [];
  const seen = new Set<number>();
  tokens.forEach((tok) => {
    const s = String(tok == null ? '' : tok).trim().replace(/\.$/, '');
    let num: number | null = null;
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

function extractMatchingCounts(q: Record<string, unknown>): { leftTexts: string[]; rightTexts: string[]; correctMap: Record<string, string> } {
  const qd = parseQuestionDataObj(q);
  let leftTexts = Array.isArray(qd.match_left) ? qd.match_left.map((x) => String(x || '').trim()).filter(Boolean) : [];
  let rightTexts = Array.isArray(qd.match_right) ? qd.match_right.map((x) => String(x || '').trim()).filter(Boolean) : [];
  let correctMap: Record<string, string> = {};

  if (!leftTexts.length && Array.isArray(qd.pairs) && qd.pairs.length) {
    qd.pairs.forEach((p: Record<string, unknown>, idx: number) => {
      leftTexts.push(String(p.left ?? p.prompt ?? '').trim());
      rightTexts.push(String(p.right ?? p.match ?? '').trim());
      correctMap[String(idx + 1)] = THAI_RIGHT_LABELS[idx];
    });
  }

  if (!leftTexts.length || !rightTexts.length) {
    const rawChoices = [q.choice_a, q.choice_b, q.choice_c, q.choice_d, q.choice_e]
      .map((t) => String(t || '').trim())
      .filter(Boolean);
    const pairSplits = rawChoices.map((t) => splitPairOutsideMath(t));
    if (rawChoices.length >= 2 && pairSplits.every(Boolean)) {
      leftTexts = pairSplits.map((p) => p![0]);
      rightTexts = pairSplits.map((p) => p![1]);
      leftTexts.forEach((_, idx) => {
        correctMap[String(idx + 1)] = THAI_RIGHT_LABELS[idx];
      });
    } else {
      const lines = String(q.question_text || '').split('\n').map((l) => l.trim()).filter(Boolean);
      const numbered = lines.filter((l) => /^\d+[\.\)]\s*/.test(l));
      if (!leftTexts.length && numbered.length) {
        leftTexts = numbered.map((l) => l.replace(/^\d+[\.\)]\s*/, '').trim());
      }
      if (!rightTexts.length && rawChoices.length) {
        rightTexts = rawChoices;
      }
    }
  }

  if (!Object.keys(correctMap).length) {
    if (Array.isArray(qd.match_answers) && qd.match_answers.length) {
      correctMap = parseMatchingCorrectMap(qd.match_answers, leftTexts.length, rightTexts.length);
    } else {
      correctMap = parseMatchingCorrectMap(q.correct_answer, leftTexts.length, rightTexts.length);
    }
  }
  if (!Object.keys(correctMap).length) {
    leftTexts.forEach((_, idx) => {
      if (rightTexts[idx]) correctMap[String(idx + 1)] = THAI_RIGHT_LABELS[idx];
    });
  }

  return { leftTexts, rightTexts, correctMap };
}

function getOrderingItemCount(q: Record<string, unknown>): number {
  const qd = parseQuestionDataObj(q);
  if (Array.isArray(qd.order_items) && qd.order_items.length) {
    return qd.order_items.filter((x: unknown) =>
      typeof x === 'object' && x !== null
        ? Boolean(String((x as Record<string, unknown>).text || '').trim() || String((x as Record<string, unknown>).img || '').trim())
        : Boolean(String(x || '').trim())
    ).length;
  }
  const rawChoices = [q.choice_a, q.choice_b, q.choice_c, q.choice_d, q.choice_e]
    .map((t) => String(t || '').trim())
    .filter(Boolean);
  if (rawChoices.length >= 2) return rawChoices.length;
  return Math.max(0, String(q.question_text || '').split('\n').map((l) => l.trim()).filter(Boolean).length - 1);
}

// แปลงคำตอบจากลำดับที่ถูกสุ่ม (HMAC) กลับเป็นลำดับต้นฉบับก่อนตรวจและบันทึก
async function unshuffleStudentAnswer(
  q: Record<string, unknown>,
  rawAns: unknown,
  sessionId: string,
  studentId: string,
  shuffleSecret: string
): Promise<unknown> {
  if (rawAns == null || rawAns === '') return rawAns;
  const kind = detectQuestionKind(q);
  const qId = String(q.question_id || '');

  if (kind === 'MATCHING') {
    const { leftTexts, rightTexts } = extractMatchingCounts(q);
    if (leftTexts.length > 0 && rightTexts.length > 1) {
      const perm = await deterministicPermutation(
        rightTexts.length,
        `${sessionId}:${studentId}:${qId}:MATCHING`,
        shuffleSecret
      );
      const shuffledMap = parseMatchingCorrectMap(rawAns, leftTexts.length, rightTexts.length);
      const canonicalPairs: string[] = [];
      for (let i = 1; i <= leftTexts.length; i++) {
        const key = String(i);
        const shufLbl = shuffledMap[key];
        if (!shufLbl) continue;
        const shufIdx = THAI_RIGHT_LABELS.indexOf(shufLbl);
        if (shufIdx >= 0 && shufIdx < perm.length) {
          const origLabel = THAI_RIGHT_LABELS[perm[shufIdx]];
          if (origLabel) canonicalPairs.push(`${key}-${origLabel}`);
        }
      }
      return canonicalPairs.join(', ');
    }
    return rawAns;
  }

  if (kind === 'ORDERING') {
    const itemCount = getOrderingItemCount(q);
    if (itemCount > 1) {
      const perm = await deterministicPermutation(
        itemCount,
        `${sessionId}:${studentId}:${qId}:ORDERING`,
        shuffleSecret
      );
      const shufSeq = parseOrderSequence(rawAns, itemCount);
      if (shufSeq.length) {
        const origSeq = shufSeq
          .map((shufNum) => perm[shufNum - 1] + 1)
          .filter((n) => Number.isFinite(n) && n >= 1 && n <= itemCount);
        return origSeq
          .map((num) => THAI_RIGHT_LABELS[Math.max(0, Math.min(THAI_RIGHT_LABELS.length - 1, num - 1))])
          .join(' → ');
      }
    }
    return rawAns;
  }

  return rawAns;
}

function gradeQuestionServer(q: Record<string, unknown>, canonicalAns: unknown): boolean {
  if (!q || canonicalAns == null) return false;
  const kind = detectQuestionKind(q);
  const qd = parseQuestionDataObj(q);

  if (kind === 'TRUE_FALSE') {
    const st = normalizeTFAnswerCanonical(canonicalAns);
    const cor = normalizeTFAnswerCanonical(q.correct_answer) || 'ถูก';
    return Boolean(st && st === cor);
  }

  if (kind === 'MATCHING') {
    const { leftTexts, rightTexts, correctMap } = extractMatchingCounts(q);
    if (!leftTexts.length) return false;
    const stMap = parseMatchingCorrectMap(canonicalAns, leftTexts.length, rightTexts.length);
    return leftTexts.every((_, idx) => {
      const k = String(idx + 1);
      return Boolean(stMap[k] && stMap[k] === correctMap[k]);
    });
  }

  if (kind === 'ORDERING') {
    const itemCount = getOrderingItemCount(q);
    if (!itemCount) return false;
    let correctOrder = parseOrderSequence(
      Array.isArray(qd.correct_order) && qd.correct_order.length ? qd.correct_order : q.correct_answer,
      itemCount
    );
    if (correctOrder.length !== itemCount) {
      correctOrder = Array.from({ length: itemCount }, (_, i) => i + 1);
    }
    const stOrder = parseOrderSequence(canonicalAns, itemCount);
    return stOrder.length === correctOrder.length && stOrder.every((n, i) => n === correctOrder[i]);
  }

  // MCQ
  const studentAns = normalizeChoiceAnswer(canonicalAns);
  const correctAns = normalizeChoiceAnswer(q.correct_answer);
  return Boolean(studentAns && studentAns === correctAns);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const shuffleSecret = Deno.env.get('EXAM_SHUFFLE_SECRET') ?? '';
  const authSecret = Deno.env.get('STUDENT_SESSION_SECRET') || shuffleSecret;

  if (!supabaseUrl || !serviceRoleKey || shuffleSecret.length < 16 || authSecret.length < 16) {
    return jsonResponse({ ok: false, error: 'Server configuration missing (SECRET >= 16 chars)' }, 500);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const body = await req.json();

    // 1. ยืนยันตัวตนนักเรียนจาก student_auth_token + เช็กเซสชันออนไลน์
    const rawAuthToken = String(body.student_auth_token ?? '').trim();
    const auth = await verifyStudentAuthToken(rawAuthToken, authSecret);
    if (!auth) {
      return jsonResponse({ ok: false, code: 'UNAUTHORIZED', error: 'เซสชันหมดอายุหรือไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่' }, 401);
    }

    const { data: activeRow, error: actErr } = await adminClient
      .from('student_active_sessions')
      .select('session_token')
      .eq('student_id', auth.sid)
      .maybeSingle();

    if (actErr || !activeRow || activeRow.session_token !== auth.jti) {
      return jsonResponse(
        { ok: false, code: 'SESSION_REVOKED', error: 'เซสชันของคุณถูกปลดล็อกหรือออกจากระบบแล้ว กรุณาเข้าสู่ระบบใหม่' },
        401
      );
    }

    const studentId = auth.sid;
    const bodyStudentId = String(body.student_id ?? '').trim();
    if (bodyStudentId && bodyStudentId !== studentId) {
      return jsonResponse({ ok: false, error: 'รหัสนักเรียนไม่ตรงกับโทเค็นที่เข้าสู่ระบบ' }, 403);
    }

    const sessionId = String(body.session_id || '').trim();
    const rawAnswers = (body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers)) ? body.answers : {};
    const isTimeoutClient = Boolean(body.is_timeout);
    const isCheatAutoClient = Boolean(body.is_cheat_auto_submit);

    if (!sessionId) {
      return jsonResponse({ ok: false, error: 'Missing session_id' }, 400);
    }

    const [seRes, subRes] = await Promise.all([
      adminClient.from('exam_sessions').select('*').eq('session_id', sessionId).maybeSingle(),
      adminClient.from('submissions').select('*').eq('session_id', sessionId).eq('student_id', studentId),
    ]);

    if (seRes.error || !seRes.data) {
      return jsonResponse({ ok: false, error: 'ไม่พบรอบการสอบ' }, 404);
    }

    const se = seRes.data;
    const showScore = se.show_score !== false;
    const mySubs = subRes.data || [];
    const inProg = mySubs.find((s) => s.status === 'InProgress') || null;

    // หากไม่มีแถว InProgress ให้ตรวจว่าเพิ่งส่งซ้ำไปแล้วหรือไม่ (ห้ามสร้างใหม่โดยไม่ผ่าน get-exam-questions)
    if (!inProg) {
      const completedSubs = mySubs
        .filter((s) => String(s.status || '').startsWith('Submitted') || String(s.status || '').toLowerCase().includes('cheat'))
        .sort((a, b) => new Date(b.submitted_at || 0).getTime() - new Date(a.submitted_at || 0).getTime());

      if (completedSubs.length > 0) {
        const latest = completedSubs[0];
        return jsonResponse({
          ok: true,
          already_submitted: true,
          status: latest.status,
          show_score: showScore,
          score: showScore ? Number(latest.score || 0) : null,
          max_score: showScore ? Number(latest.max_score || 0) : null,
          percent: showScore ? Number(latest.percent || 0) : null,
        });
      }

      return jsonResponse(
        { ok: false, error: 'ไม่พบการเริ่มทำข้อสอบบนเซิร์ฟเวอร์ กรุณาเข้าทำข้อสอบผ่านหน้าหลักให้ถูกต้อง' },
        403
      );
    }

    const qIds: string[] = Array.isArray(se.question_ids) ? se.question_ids : [];
    const { data: qData, error: qErr } = await adminClient
      .from('questions')
      .select('*')
      .in('question_id', qIds);
    if (qErr) throw qErr;

    const qMap = new Map((qData || []).map((q) => [q.question_id, q]));
    const orderedQs = qIds.map((id) => qMap.get(id)).filter(Boolean) as Record<string, unknown>[];

    // แปลงคำตอบกลับเป็นลำดับต้นฉบับ (unshuffle) + ตรวจคะแนนทีละข้อฝั่งเซิร์ฟเวอร์
    const canonicalAnswers: Record<string, unknown> = {};
    let score = 0;
    const maxScore = orderedQs.length;

    for (const q of orderedQs) {
      const qId = String(q.question_id);
      const rawAns = (rawAnswers as Record<string, unknown>)[qId];
      if (rawAns !== undefined && rawAns !== null && rawAns !== '') {
        const canonical = await unshuffleStudentAnswer(q, rawAns, sessionId, studentId, shuffleSecret);
        canonicalAnswers[qId] = canonical;
        if (gradeQuestionServer(q, canonical)) {
          score += 1;
        }
      }
    }
    const percent = maxScore > 0 ? +((score / maxScore) * 100).toFixed(2) : 0;

    // คำนวณเวลาทำข้อสอบจริงจากเวลาเริ่มสอบบนเซิร์ฟเวอร์
    const serverNow = new Date();
    const startedAtIso = inProg.started_at || serverNow.toISOString();
    const durationSec = Math.max(1, Math.round((serverNow.getTime() - new Date(startedAtIso).getTime()) / 1000));

    // นับเหตุการณ์ผิดกฎเฉพาะของรอบสอบปัจจุบัน (ตัดเหตุการณ์ก่อนครูล้างสิทธิ์ออก)
    const { data: resetRows } = await adminClient
      .from('exam_security_events')
      .select('server_received_at, event_time')
      .eq('session_id', sessionId)
      .eq('student_id', studentId)
      .eq('event_code', 'ATTEMPT_RESET_BY_TEACHER')
      .order('server_received_at', { ascending: false })
      .limit(1);

    const lastResetMs = resetRows && resetRows.length > 0
      ? new Date(resetRows[0].server_received_at || resetRows[0].event_time || 0).getTime()
      : 0;
    const attemptStartMs = new Date(startedAtIso).getTime() - 5000;
    const cutoffIso = new Date(Math.max(lastResetMs, attemptStartMs)).toISOString();

    const { count: dbSecCount } = await adminClient
      .from('exam_security_events')
      .select('event_id', { count: 'exact', head: true })
      .eq('session_id', sessionId)
      .eq('student_id', studentId)
      .neq('event_code', 'ATTEMPT_RESET_BY_TEACHER')
      .gte('server_received_at', cutoffIso);

    const subCheatCount = Number(inProg.cheat_count || 0);
    const finalCheatCount = Math.max(dbSecCount || 0, subCheatCount);

    const timeLimitSec = (Number(se.time_limit_min) || 0) * 60;
    const isServerTimeout = timeLimitSec > 0 && durationSec > timeLimitSec + 20;

    let statusStr = 'Submitted';
    if (isCheatAutoClient || finalCheatCount >= 5) {
      statusStr = 'SubmittedFlagged';
    } else if (isTimeoutClient || isServerTimeout) {
      statusStr = 'SubmittedAuto';
    }

    const { error: updErr } = await adminClient
      .from('submissions')
      .update({
        status: statusStr,
        submitted_at: serverNow.toISOString(),
        duration_sec: durationSec,
        answers: canonicalAnswers,
        score,
        max_score: maxScore,
        percent,
        cheat_count: finalCheatCount,
      })
      .eq('session_id', sessionId)
      .eq('student_id', studentId)
      .eq('status', 'InProgress');

    if (updErr) throw updErr;

    return jsonResponse({
      ok: true,
      status: statusStr,
      show_score: showScore,
      score: showScore ? score : null,
      max_score: showScore ? maxScore : null,
      percent: showScore ? percent : null,
    });
  } catch (err) {
    console.error('submit-exam error:', err);
    return jsonResponse({ ok: false, error: 'เกิดข้อผิดพลาดในการตรวจและบันทึกคะแนน' }, 500);
  }
});