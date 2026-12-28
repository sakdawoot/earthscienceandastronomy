// supabase/functions/get-exam-questions/index.ts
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

interface ScenarioGroupSummary {
  group_id: string;
  title: string;
  question_ids: string[];
  count: number;
}

interface ScenarioBucketEntry {
  id: string;
  order: number;
  origIdx: number;
  row: Record<string, unknown>;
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

// สุ่มลำดับดัชนี [0..n-1] แบบคงที่ต่อคน/ต่อข้อ ด้วย HMAC-SHA256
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
  // ป้องกันกรณีสุ่มได้ลำดับเดิมเป๊ะ ๆ
  if (perm.every((v, idx) => v === idx)) {
    [perm[0], perm[1]] = [perm[1], perm[0]];
  }
  return perm;
}

function normGrade(val: unknown): string {
  return String(val ?? '').trim().replace(/\s+/g, '').toLowerCase();
}

function normRoom(val: unknown): string {
  return String(val ?? '').trim().replace(/\s+/g, '').toUpperCase();
}

function parseQuestionDataObj(q: Record<string, unknown>): Record<string, unknown> {
  if (!q || q.question_data == null) return {};
  if (typeof q.question_data === 'object' && !Array.isArray(q.question_data)) {
    return { ...(q.question_data as Record<string, unknown>) };
  }
  if (typeof q.question_data === 'string' && q.question_data.trim()) {
    try {
      const parsed = JSON.parse(q.question_data);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...parsed } : {};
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
  // ป้องกันข้อสอบเชิงสถานการณ์ (เช่น "ปรนัยเชิงสถานการณ์จริง") ถูกจับผิดเป็นถูก/ผิด
  const isScenarioType = raw.includes('สถานการณ์') || low.includes('scenario');

  if (raw.includes('เรียง') || low.includes('order') || low.includes('sequenc') || Array.isArray(qd.order_items)) {
    return 'ORDERING';
  }
  if (raw.includes('จับคู่') || low.includes('match') || Array.isArray(qd.match_left) || Array.isArray(qd.pairs)) {
    return 'MATCHING';
  }
  if (
    !isScenarioType &&
    (raw.includes('ถูก') || raw.includes('จริง') || low.includes('true') || low.includes('t/f') || low === 'tf' || low.includes('boolean'))
  ) {
    return 'TRUE_FALSE';
  }
  const noCDE = !String(q?.choice_c || '').trim() && !String(q?.choice_d || '').trim() && !String(q?.choice_e || '').trim();
  const cA = String(q?.choice_a || '').trim().toLowerCase();
  const cB = String(q?.choice_b || '').trim().toLowerCase();
  if (!isScenarioType && noCDE && ((cA === 'ถูก' && cB === 'ผิด') || (cA === 'true' && cB === 'false') || (cA === 'จริง' && cB === 'เท็จ'))) {
    return 'TRUE_FALSE';
  }
  return 'MCQ';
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

function extractMatchingParts(q: Record<string, unknown>) {
  const qd = parseQuestionDataObj(q);
  let instruction = String(qd.instruction || '').trim();
  let leftTexts = Array.isArray(qd.match_left) ? qd.match_left.map((x) => String(x || '').trim()).filter(Boolean) : [];
  let rightTexts = Array.isArray(qd.match_right) ? qd.match_right.map((x) => String(x || '').trim()).filter(Boolean) : [];
  let rightImgs: string[] = [];
  let hasRightImgs = false;

  if (!leftTexts.length && Array.isArray(qd.pairs) && qd.pairs.length) {
    qd.pairs.forEach((p: Record<string, unknown>) => {
      leftTexts.push(String(p.left ?? p.prompt ?? '').trim());
      rightTexts.push(String(p.right ?? p.match ?? '').trim());
    });
  }

  if (!leftTexts.length || !rightTexts.length) {
    const rawChoices = [
      { text: String(q.choice_a || '').trim(), img: String(q.choice_a_img || '').trim() },
      { text: String(q.choice_b || '').trim(), img: String(q.choice_b_img || '').trim() },
      { text: String(q.choice_c || '').trim(), img: String(q.choice_c_img || '').trim() },
      { text: String(q.choice_d || '').trim(), img: String(q.choice_d_img || '').trim() },
      { text: String(q.choice_e || '').trim(), img: String(q.choice_e_img || '').trim() },
    ].filter((c) => c.text || c.img);

    const pairSplits = rawChoices.map((c) => splitPairOutsideMath(c.text));
    if (rawChoices.length >= 2 && pairSplits.every(Boolean)) {
      leftTexts = pairSplits.map((p) => p![0]);
      rightTexts = pairSplits.map((p) => p![1]);
    } else {
      const lines = String(q.question_text || '').split('\n').map((l) => l.trim()).filter(Boolean);
      const numbered = lines.filter((l) => /^\d+[\.\)]\s*/.test(l));
      if (!instruction) {
        instruction = lines.filter((l) => !/^\d+[\.\)]\s*/.test(l)).join('\n');
      }
      if (!leftTexts.length && numbered.length) {
        leftTexts = numbered.map((l) => l.replace(/^\d+[\.\)]\s*/, '').trim());
      }
      if (!rightTexts.length && rawChoices.length) {
        rightTexts = rawChoices.map((c) => c.text);
        rightImgs = rawChoices.map((c) => c.img);
        hasRightImgs = rightImgs.some(Boolean);
      }
    }
  }

  return { instruction, leftTexts, rightTexts, rightImgs, hasRightImgs };
}

function extractOrderingItems(q: Record<string, unknown>): Array<{ text: string; img: string }> {
  const qd = parseQuestionDataObj(q);
  if (Array.isArray(qd.order_items) && qd.order_items.length) {
    return qd.order_items
      .map((x: unknown) =>
        typeof x === 'object' && x !== null
          ? { text: String((x as Record<string, unknown>).text || '').trim(), img: String((x as Record<string, unknown>).img || '').trim() }
          : { text: String(x || '').trim(), img: '' }
      )
      .filter((it) => it.text || it.img);
  }

  const fallbackChoices = [
    { text: String(q.choice_a || '').trim(), img: String(q.choice_a_img || '').trim() },
    { text: String(q.choice_b || '').trim(), img: String(q.choice_b_img || '').trim() },
    { text: String(q.choice_c || '').trim(), img: String(q.choice_c_img || '').trim() },
    { text: String(q.choice_d || '').trim(), img: String(q.choice_d_img || '').trim() },
    { text: String(q.choice_e || '').trim(), img: String(q.choice_e_img || '').trim() },
  ].filter((c) => c.text || c.img);

  if (fallbackChoices.length >= 2) return fallbackChoices;

  const lines = String(q.question_text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  return lines
    .slice(1)
    .map((l) => ({ text: l.replace(/^[ก-ทA-Za-z0-9]+[\.\)]\s*/, '').trim(), img: '' }))
    .filter((it) => it.text);
}

async function sanitizeAndShuffleQuestionForStudent(
  q: Record<string, unknown>,
  sessionId: string,
  studentId: string,
  shuffleSecret: string
) {
  const clean: Record<string, unknown> = { ...q };

  // ลบคอลัมน์เฉลยและคำอธิบายทั้งหมด
  delete clean.correct_answer;
  delete clean.explanation;
  delete clean.solution_text;
  delete clean.answer_key;

  const kind = detectQuestionKind(q);
  const qd = parseQuestionDataObj(q);
  delete qd.correct_answer;
  delete qd.correct_order;
  delete qd.match_answers;
  delete qd.explanation;
  delete qd.solution_text;
  delete qd.competency; // ซ่อนป้ายสมรรถนะระหว่างทำข้อสอบ (หน้าเฉลย mode: 'review' ยังได้ครบ)

  const qId = String(q.question_id || '');

  if (kind === 'MATCHING') {
    const { instruction, leftTexts, rightTexts, rightImgs, hasRightImgs } = extractMatchingParts(q);
    if (leftTexts.length > 0 && rightTexts.length > 1) {
      const perm = await deterministicPermutation(
        rightTexts.length,
        `${sessionId}:${studentId}:${qId}:MATCHING`,
        shuffleSecret
      );
      const shuffledRight = perm.map((origIdx) => rightTexts[origIdx]);
      const shuffledImgs = perm.map((origIdx) => rightImgs[origIdx] || '');

      delete qd.pairs;
      if (instruction) qd.instruction = instruction;

      if (hasRightImgs) {
        // คงรูปฝั่งขวาผ่าน choice_a..e + choice_a_img..e_img ตามลำดับที่สลับแล้ว
        delete qd.match_right;
        qd.match_left = leftTexts;
        const keys = ['choice_a', 'choice_b', 'choice_c', 'choice_d', 'choice_e'];
        keys.forEach((k, idx) => {
          clean[k] = shuffledRight[idx] ?? null;
          clean[`${k}_img`] = shuffledImgs[idx] || null;
        });
      } else {
        qd.match_left = leftTexts;
        qd.match_right = shuffledRight;
        // ลบ choice_a..e เพื่อไม่ให้หลุดคู่เดิมในกรณีโจทย์เก็บแบบ pair delimiter
        ['choice_a', 'choice_b', 'choice_c', 'choice_d', 'choice_e'].forEach((k) => {
          clean[k] = null;
          clean[`${k}_img`] = null;
        });
      }
    }
    clean.question_data = qd;
    return clean;
  }

  if (kind === 'ORDERING') {
    const items = extractOrderingItems(q);
    if (items.length > 1) {
      const perm = await deterministicPermutation(
        items.length,
        `${sessionId}:${studentId}:${qId}:ORDERING`,
        shuffleSecret
      );
      const shuffledItems = perm.map((origIdx) =>
        items[origIdx].img ? items[origIdx] : items[origIdx].text
      );
      if (!qd.instruction) {
        qd.instruction =
          String(q.question_text || '').split('\n')[0].trim() ||
          'จงเรียงลำดับเหตุการณ์หรือขั้นตอนต่อไปนี้ให้ถูกต้อง';
      }
      qd.order_items = shuffledItems;
      // ลบ choice_a..e และบรรทัดรายการใน question_text เพื่อไม่ให้เห็นลำดับต้นฉบับ
      clean.question_text = qd.instruction;
      ['choice_a', 'choice_b', 'choice_c', 'choice_d', 'choice_e'].forEach((k) => {
        clean[k] = null;
        clean[`${k}_img`] = null;
      });
    }
    clean.question_data = qd;
    return clean;
  }

  if (Object.keys(qd).length > 0) {
    clean.question_data = qd;
  } else if ('question_data' in clean) {
    clean.question_data = {};
  }
  return clean;
}

// จัดการข้อสอบแบบสถานการณ์: จัดกลุ่มตาม scenario_group_id, เรียงตาม scenario_order,
// เติม scenario_title/text/img ให้ครบทุกข้อย่อยในกลุ่ม และซ่อน competency ในโหมด exam
function normalizeAndGroupScenarios(
  qRows: Array<Record<string, unknown>>,
  qIds: string[],
  options: { stripCompetency: boolean }
): {
  questions: Array<Record<string, unknown>>;
  questionIds: string[];
  scenarioGroups: ScenarioGroupSummary[];
} {
  const rowMap = new Map<string, Record<string, unknown>>();
  for (const row of qRows) {
    const id = String(row.question_id ?? '').trim();
    if (!id) continue;
    const cloned: Record<string, unknown> = { ...row };
    const qd = parseQuestionDataObj(row);
    if (options.stripCompetency) delete qd.competency;
    if (Object.keys(qd).length > 0) {
      cloned.question_data = qd;
    } else if (options.stripCompetency && 'question_data' in cloned) {
      cloned.question_data = {};
    }
    rowMap.set(id, cloned);
  }

  const seenIds = new Set<string>();
  const orderedTokens: string[] = [];
  const buckets = new Map<string, ScenarioBucketEntry[]>();
  const markerPrefix = '__SCN_GROUP__:';

  qIds.forEach((rawId, origIdx) => {
    const id = String(rawId ?? '').trim();
    if (!id || seenIds.has(id)) return;
    const row = rowMap.get(id);
    if (!row) return;
    seenIds.add(id);

    const qd = parseQuestionDataObj(row);
    const groupId = String(qd.scenario_group_id ?? '').trim();

    if (groupId) {
      if (!buckets.has(groupId)) {
        buckets.set(groupId, []);
        orderedTokens.push(`${markerPrefix}${groupId}`);
      }
      const parsedOrder = Number(qd.scenario_order);
      const order = Number.isFinite(parsedOrder) && parsedOrder > 0 ? parsedOrder : origIdx + 1;
      buckets.get(groupId)!.push({ id, order, origIdx, row });
    } else {
      orderedTokens.push(id);
    }
  });

  const finalIds: string[] = [];
  const scenarioGroups: ScenarioGroupSummary[] = [];

  for (const token of orderedTokens) {
    if (token.startsWith(markerPrefix)) {
      const groupId = token.slice(markerPrefix.length);
      const group = buckets.get(groupId) || [];
      group.sort((a, b) => a.order - b.order || a.origIdx - b.origIdx);

      // ดึงข้อมูลร่วม (ชื่อ/เนื้อหา/รูปสถานการณ์) จากข้อย่อยที่มีข้อมูลข้อแรกในกลุ่ม
      let masterTitle = '';
      let masterText = '';
      let masterImg = '';
      for (const entry of group) {
        const qd = parseQuestionDataObj(entry.row);
        if (!masterTitle) masterTitle = String(qd.scenario_title ?? '').trim();
        if (!masterText) masterText = String(qd.scenario_text ?? '').trim();
        if (!masterImg) masterImg = String(qd.scenario_img ?? '').trim();
      }

      const groupQIds: string[] = [];
      group.forEach((entry, idx) => {
        const qd = parseQuestionDataObj(entry.row);
        qd.scenario_group_id = groupId;
        qd.scenario_order = idx + 1;
        qd.scenario_total = group.length;

        if (!String(qd.scenario_title ?? '').trim() && masterTitle) qd.scenario_title = masterTitle;
        if (!String(qd.scenario_text ?? '').trim() && masterText) qd.scenario_text = masterText;
        if (!String(qd.scenario_img ?? '').trim() && masterImg) qd.scenario_img = masterImg;

        if (options.stripCompetency) delete qd.competency;
        entry.row.question_data = qd;

        groupQIds.push(entry.id);
        finalIds.push(entry.id);
      });

      scenarioGroups.push({
        group_id: groupId,
        title: masterTitle,
        question_ids: groupQIds,
        count: groupQIds.length,
      });
    } else {
      finalIds.push(token);
    }
  }

  const orderedQuestions = finalIds
    .map((id) => rowMap.get(id))
    .filter((row): row is Record<string, unknown> => Boolean(row));

  return {
    questions: orderedQuestions,
    questionIds: finalIds,
    scenarioGroups,
  };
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

    // 1. ยืนยันตัวตนนักเรียนจาก student_auth_token + เช็กว่าเซสชันยังไม่ถูกปลดล็อก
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

    const sessionId = String(body.session_id ?? '').trim();
    const accessCode = String(body.access_code ?? '').trim();
    const mode = body.mode === 'review' ? 'review' : 'exam';

    if (!sessionId) {
      return jsonResponse({ ok: false, error: 'กรุณาระบุ session_id' }, 400);
    }

    // 2. ตรวจสอบข้อมูลนักเรียน รอบสอบ และประวัติการส่ง
    const [stRes, seRes, subRes] = await Promise.all([
      adminClient.from('students').select('*').eq('student_id', studentId).maybeSingle(),
      adminClient.from('exam_sessions').select('*').eq('session_id', sessionId).maybeSingle(),
      adminClient.from('submissions').select('*').eq('session_id', sessionId).eq('student_id', studentId),
    ]);

    if (stRes.error || !stRes.data) {
      return jsonResponse({ ok: false, error: 'ไม่พบข้อมูลนักเรียนในระบบ' }, 404);
    }
    if (stRes.data.status === 'Suspended') {
      return jsonResponse({ ok: false, error: 'บัญชีนักเรียนถูกระงับสิทธิ์เข้าสอบชั่วคราว' }, 403);
    }
    if (seRes.error || !seRes.data) {
      return jsonResponse({ ok: false, error: 'ไม่พบรอบการสอบที่ระบุ' }, 404);
    }

    const st = stRes.data;
    const se = seRes.data;
    const mySubs = subRes.data || [];
    const qIds: string[] = Array.isArray(se.question_ids) ? se.question_ids : [];

    // ตรวจสิทธิ์ระดับชั้นและห้องเรียน
    if (se.grade_level && normGrade(se.grade_level) !== normGrade(st.grade_level)) {
      return jsonResponse({ ok: false, error: 'รอบการสอบนี้ไม่ได้เปิดสำหรับระดับชั้นของคุณ' }, 403);
    }
    const targetRooms = String(se.target_rooms ?? 'ALL').split(',').map(normRoom).filter(Boolean);
    if (targetRooms.length && !targetRooms.includes('ALL') && !targetRooms.includes(normRoom(st.room))) {
      return jsonResponse({ ok: false, error: 'รอบการสอบนี้ไม่ได้เปิดสำหรับห้องเรียนของคุณ' }, 403);
    }
    if (!qIds.length) {
      return jsonResponse({ ok: false, error: 'ไม่พบรายการข้อสอบในชุดสอบนี้' }, 400);
    }

    const isCompletedStatus = (status: unknown) => {
      const s = String(status || '');
      return s.startsWith('Submitted') || s.toLowerCase().includes('cheat');
    };

    // 3. โหมด review (ดูเฉลยหลังสอบ)
    if (mode === 'review') {
      const submittedSub = mySubs.find((s) => isCompletedStatus(s.status));
      if (!submittedSub) {
        return jsonResponse({ ok: false, error: 'ยังไม่พบประวัติการส่งข้อสอบ ไม่สามารถดูเฉลยได้' }, 403);
      }
      if (se.show_answers !== true) {
        return jsonResponse({ ok: false, error: 'ครูผู้สอนยังไม่เปิดอนุญาตให้ดูเฉลยละเอียดสำหรับรอบสอบนี้' }, 403);
      }

      const { data: qFull, error: qFullErr } = await adminClient
        .from('questions')
        .select('*')
        .in('question_id', qIds);
      if (qFullErr) throw qFullErr;

      const groupedReview = normalizeAndGroupScenarios(
        (qFull || []) as Array<Record<string, unknown>>,
        qIds,
        { stripCompetency: false }
      );

      return jsonResponse({
        ok: true,
        questions: groupedReview.questions,
        question_ids: groupedReview.questionIds,
        scenario_groups: groupedReview.scenarioGroups,
      });
    }

    // 4. โหมด exam (เข้าทำข้อสอบ / ทำต่อจากเดิม)
    if (se.status && se.status !== 'Active' && se.status !== 'Open') {
      return jsonResponse({ ok: false, error: 'รอบการสอบนี้ยังไม่เปิดหรือปิดรับคำตอบแล้ว' }, 403);
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const startMs = se.start_at ? new Date(se.start_at).getTime() : 0;
    const endMs = se.end_at ? new Date(se.end_at).getTime() : 0;
    if (startMs && Number.isFinite(startMs) && nowMs < startMs) {
      return jsonResponse({ ok: false, error: 'ยังไม่ถึงเวลาเปิดสอบ' }, 403);
    }

    let inProgSub = mySubs.find((s) => s.status === 'InProgress') || null;
    if (endMs && Number.isFinite(endMs) && nowMs > endMs && !inProgSub) {
      return jsonResponse({ ok: false, error: 'หมดเวลาเข้าทำข้อสอบสำหรับรอบนี้แล้ว' }, 403);
    }

    // แก้จาก if (expectedCode && ...) เป็นเพิ่ม !inProgSub && เพื่อให้นักเรียนที่เริ่มสอบไปแล้วกดกลับเข้าต่อได้ทันที
    const expectedCode = String(se.access_code ?? '').trim();
    if (!inProgSub && expectedCode && !timingSafeEqualStr(accessCode, expectedCode)) {
      return jsonResponse({ ok: false, error: 'รหัสเข้าสอบ (Access Code) ไม่ถูกต้อง' }, 403);
    }

    const maxAttempts = Math.max(1, Number(se.max_attempts) || 1);
    const completedCount = mySubs.filter((s) => isCompletedStatus(s.status)).length;
    if (!inProgSub && completedCount >= maxAttempts) {
      return jsonResponse({ ok: false, error: `คุณส่งข้อสอบครบสิทธิ์แล้ว (${completedCount}/${maxAttempts} ครั้ง)` }, 403);
    }

    // สร้างแถว InProgress ฝั่งเซิร์ฟเวอร์ (หน้าเว็บไม่ต้อง insert เองอีก)
    let isNewAttempt = false;
    if (!inProgSub) {
      const { data: createdSub, error: insErr } = await adminClient
        .from('submissions')
        .insert({
          session_id: sessionId,
          student_id: studentId,
          status: 'InProgress',
          started_at: nowIso,
          answers: {},
          cheat_count: 0,
        })
        .select('*')
        .maybeSingle();

      if (insErr) throw insErr;
      inProgSub = createdSub;
      isNewAttempt = true;
    }

    const { data: qData, error: qErr } = await adminClient
      .from('questions')
      .select('*')
      .in('question_id', qIds);
    if (qErr) throw qErr;

    const sanitizedQuestions = await Promise.all(
      (qData || []).map((q) =>
        sanitizeAndShuffleQuestionForStudent(q as Record<string, unknown>, sessionId, studentId, shuffleSecret)
      )
    );

    const groupedExam = normalizeAndGroupScenarios(
      sanitizedQuestions,
      qIds,
      { stripCompetency: true }
    );

    // บันทึกการรีเฟรช/ออกจากหน้าสอบแล้วกลับเข้ามาทำต่อ (1 ครั้งต่อการกลับเข้า กันดับเบิลคลิกใน 10 วินาที)
    if (!isNewAttempt && inProgSub) {
      const dedupeSinceIso = new Date(nowMs - 10_000).toISOString();
      const { count: recentReenter } = await adminClient
        .from('exam_security_events')
        .select('event_id', { count: 'exact', head: true })
        .eq('session_id', sessionId)
        .eq('student_id', studentId)
        .eq('event_code', 'EXAM_REENTERED_AFTER_EXIT')
        .gte('server_received_at', dedupeSinceIso);

      if (!recentReenter) {
        const startedMs = inProgSub.started_at ? new Date(inProgSub.started_at).getTime() : 0;
        const maxPossibleSec = startedMs ? Math.max(0, Math.round((nowMs - startedMs) / 1000)) : 86400;

        let awaySec: number | null = null;
        const rawExit = body.client_exit_at;
        if (rawExit !== undefined && rawExit !== null && rawExit !== '') {
          const parsedExitMs = typeof rawExit === 'number' ? rawExit : new Date(String(rawExit)).getTime();
          if (Number.isFinite(parsedExitMs) && parsedExitMs > 0 && parsedExitMs <= nowMs) {
            const diffSec = Math.round((nowMs - parsedExitMs) / 1000);
            if (diffSec >= 2 && diffSec <= maxPossibleSec) {
              awaySec = diffSec;
            }
          }
        }

        const reasonLabel = awaySec !== null
          ? `รีเฟรชหรือออกจากหน้าสอบแล้วกลับเข้ามาทำต่อ (หายไปประมาณ ${awaySec} วินาที)`
          : 'รีเฟรชหรือออกจากหน้าสอบแล้วกลับเข้ามาทำต่อ';

        await adminClient.from('exam_security_events').insert({
          event_id: crypto.randomUUID(),
          session_id: sessionId,
          student_id: studentId,
          event_code: 'EXAM_REENTERED_AFTER_EXIT',
          event_time: nowIso,
          device_info: String(req.headers.get('user-agent') || 'Unknown').slice(0, 300),
          visibility_state: 'visible',
          evidence: {
            reason_label: reasonLabel,
            away_sec: awaySec,
            started_at: inProgSub.started_at || null,
            reentered_at: nowIso,
            server_detected: true,
          },
          server_received_at: nowIso,
        });
      }
    }

    return jsonResponse({
      ok: true,
      questions: groupedExam.questions,
      question_ids: groupedExam.questionIds,
      scenario_groups: groupedExam.scenarioGroups,
      submission: inProgSub,
      is_new_attempt: isNewAttempt,
      server_now: nowIso,
    });
  } catch (err) {
    console.error('get-exam-questions error:', err);
    return jsonResponse({ ok: false, error: 'เกิดข้อผิดพลาดในการโหลดข้อสอบ' }, 500);
  }
});