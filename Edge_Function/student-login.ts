// supabase/functions/student-login/index.ts
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SESSION_LOCK_TTL_SEC = 30;
const AUTH_TOKEN_TTL_SEC = 12 * 60 * 60; // อายุโทเค็น 12 ชั่วโมง
const MAX_ANSWERS_JSON_BYTES = 250_000;

interface StudentTokenPayload {
  sid: string; // student_id
  jti: string; // session_token ที่บันทึกใน student_active_sessions
  iat: number; // epoch seconds
  exp: number; // epoch seconds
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
  for (let i = 0; i < len; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

async function hmacSignBase64Url(data: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return toBase64Url(new Uint8Array(sig));
}

async function createStudentAuthToken(studentId: string, sessionToken: string, secret: string): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: StudentTokenPayload = {
    sid: studentId,
    jti: sessionToken,
    iat: nowSec,
    exp: nowSec + AUTH_TOKEN_TTL_SEC,
  };
  const headerB64 = toBase64Url(new TextEncoder().encode(JSON.stringify({ alg: 'HS256', typ: 'STJ' })));
  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const signingInput = `${headerB64}.${payloadB64}`;
  const sigB64 = await hmacSignBase64Url(signingInput, secret);
  return `${signingInput}.${sigB64}`;
}

async function verifyStudentAuthToken(token: string, secret: string): Promise<StudentTokenPayload | null> {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  const expectedSig = await hmacSignBase64Url(`${headerB64}.${payloadB64}`, secret);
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

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function verifyStudentPassword(inputPass: string, dbPassRaw: unknown, dbStudentIdRaw: unknown): Promise<boolean> {
  const pass = String(inputPass ?? '').trim();
  const dbPass = String(dbPassRaw ?? '').trim();
  const dbStudentId = String(dbStudentIdRaw ?? '').trim();

  // รองรับรหัสผ่านแบบแฮชในอนาคต: sha256:<hex>
  if (dbPass.toLowerCase().startsWith('sha256:')) {
    if (!pass) return false;
    const expectedHex = dbPass.slice(7).trim().toLowerCase();
    const gotHex = await sha256Hex(pass);
    return timingSafeEqualStr(gotHex, expectedHex);
  }

  // ถ้าระบบตั้งรหัสผ่านแยกต่างหาก ต้องกรอกให้ตรงเท่านั้น (ปิดบั๊กเดิมที่พิมพ์รหัสนักเรียนแทนได้)
  if (dbPass && dbPass !== dbStudentId) {
    return Boolean(pass) && timingSafeEqualStr(pass, dbPass);
  }

  // กรณียังไม่ได้ตั้งรหัสผ่านแยก (คงความเข้ากันได้เดิม: เว้นว่างหรือกรอกรหัสนักเรียนได้)
  if (!pass) return true;
  return timingSafeEqualStr(pass, dbStudentId);
}

function sanitizeStudentProfile(row: Record<string, unknown>) {
  // ไม่ส่งคอลัมน์รหัสผ่านกลับไปหน้าเว็บเด็ดขาด
  const { password: _p, password_hash: _ph, pass_hash: _ps, ...safe } = row;
  return safe;
}

function normGrade(val: unknown): string {
  return String(val ?? '').trim().replace(/\s+/g, '').toLowerCase();
}

function normRoom(val: unknown): string {
  return String(val ?? '').trim().replace(/\s+/g, '').toUpperCase();
}

function countQuestionIds(raw: unknown): number {
  if (Array.isArray(raw)) return raw.length;
  if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      return 0;
    }
  }
  return 0;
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
  const signingSecret = Deno.env.get('STUDENT_SESSION_SECRET') || Deno.env.get('EXAM_SHUFFLE_SECRET') || '';

  if (!supabaseUrl || !serviceRoleKey || signingSecret.length < 16) {
    return jsonResponse(
      { ok: false, error: 'Server configuration missing (SUPABASE_URL / SERVICE_ROLE / SECRET >= 16 chars)' },
      500
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ ok: false, error: 'รูปแบบข้อมูล JSON ไม่ถูกต้อง' }, 400);
  }

  const action = String(body.action ?? 'login').trim().toLowerCase();

  // ==================== 1) LOGIN ====================
  if (action === 'login') {
    const studentId = String(body.student_id ?? '').trim();
    const password = String(body.password ?? '');
    const clientDeviceToken = String(body.client_session_token ?? '').trim();
    const deviceInfo = String(body.device_info ?? 'Browser').slice(0, 180);

    if (!studentId) {
      return jsonResponse({ ok: false, error: 'กรุณากรอกรหัสนักเรียน' }, 400);
    }

    const { data: student, error: stErr } = await supabase
      .from('students')
      .select('*')
      .eq('student_id', studentId)
      .maybeSingle();

    if (stErr) {
      console.error('students query error:', stErr.message);
      return jsonResponse({ ok: false, error: 'เชื่อมต่อฐานข้อมูลไม่สำเร็จ กรุณาลองใหม่' }, 500);
    }

    // ตรวจรหัสผ่านก่อนเช็กสถานะ เพื่อป้องกันการเดาสถานะรหัสนักเรียน
    if (!student || !(await verifyStudentPassword(password, student.password, student.student_id))) {
      return jsonResponse({ ok: false, error: 'รหัสนักเรียนหรือรหัสผ่านไม่ถูกต้อง' }, 401);
    }

    if (String(student.status ?? '') === 'Suspended') {
      return jsonResponse(
        { ok: false, error: 'รหัสนักเรียนนี้ถูกระงับสิทธิ์เข้าสอบชั่วคราว กรุณาติดต่อครูผู้สอน' },
        403
      );
    }

    const stIdStr = String(student.student_id);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const { data: existing, error: chkErr } = await supabase
      .from('student_active_sessions')
      .select('student_id, session_token, device_info, created_at, last_seen_at')
      .eq('student_id', stIdStr)
      .maybeSingle();

    if (chkErr) {
      console.error('active session check error:', chkErr.message);
      return jsonResponse({ ok: false, error: 'ตรวจสอบสถานะอุปกรณ์ออนไลน์ไม่สำเร็จ' }, 500);
    }

    if (existing && existing.session_token && existing.session_token !== clientDeviceToken) {
      const lastMs = existing.last_seen_at ? new Date(existing.last_seen_at).getTime() : 0;
      const ageSec = (lastMs && Number.isFinite(lastMs)) ? Math.floor((nowMs - lastMs) / 1000) : 99999;
      if (ageSec >= -300 && ageSec <= SESSION_LOCK_TTL_SEC) {
        return jsonResponse(
          {
            ok: false,
            code: 'SESSION_LOCKED',
            error: `รหัสนักเรียนนี้กำลังใช้งานอยู่บนเครื่องอื่น (${existing.device_info || 'อุปกรณ์อื่น'}) กรุณาออกจากระบบเครื่องเดิม หรือแจ้งครูกดปุ่ม "ปลดล็อกเครื่อง"`,
          },
          409
        );
      }
    }

    // ออก session_token ใหม่ฝั่งเซิร์ฟเวอร์ทุกครั้งที่ล็อกอิน
    const newSessionToken = crypto.randomUUID();
    const { error: upErr } = await supabase
      .from('student_active_sessions')
      .upsert(
        {
          student_id: stIdStr,
          session_token: newSessionToken,
          device_info: deviceInfo,
          created_at: (existing && existing.session_token === clientDeviceToken && existing.created_at)
            ? existing.created_at
            : nowIso,
          last_seen_at: nowIso,
        },
        { onConflict: 'student_id' }
      );

    if (upErr) {
      console.error('active session upsert error:', upErr.message);
      return jsonResponse({ ok: false, error: 'บันทึกสถานะอุปกรณ์ออนไลน์ไม่สำเร็จ' }, 500);
    }

    const authToken = await createStudentAuthToken(stIdStr, newSessionToken, signingSecret);

    return jsonResponse({
      ok: true,
      student: sanitizeStudentProfile(student as Record<string, unknown>),
      student_auth_token: authToken,
      session_token: newSessionToken,
      server_now: nowIso,
    });
  }

  // ==================== ตรวจโทเค็นสำหรับ action ถัดไปทั้งหมด ====================
  const rawAuthToken = String(body.student_auth_token ?? '').trim();
  const auth = await verifyStudentAuthToken(rawAuthToken, signingSecret);
  if (!auth) {
    return jsonResponse(
      { ok: false, code: 'UNAUTHORIZED', error: 'เซสชันหมดอายุหรือไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่' },
      401
    );
  }

  const deviceInfo = String(body.device_info ?? 'Browser').slice(0, 180);
  const nowIso = new Date().toISOString();

  // ==================== 2) LOGOUT ====================
  if (action === 'logout') {
    await supabase
      .from('student_active_sessions')
      .delete()
      .eq('student_id', auth.sid)
      .eq('session_token', auth.jti);
    return jsonResponse({ ok: true });
  }

  // ตรวจว่าเซสชันนี้ยังไม่ถูกครูปลดล็อกหรือเครื่องอื่นเข้าแทน
  const { data: activeRow, error: actErr } = await supabase
    .from('student_active_sessions')
    .select('session_token')
    .eq('student_id', auth.sid)
    .maybeSingle();

  if (actErr) {
    return jsonResponse({ ok: false, error: 'ตรวจสอบสถานะเซสชันไม่สำเร็จ' }, 500);
  }
  if (!activeRow || activeRow.session_token !== auth.jti) {
    return jsonResponse(
      {
        ok: false,
        code: 'SESSION_REVOKED',
        error: 'เซสชันของคุณถูกปลดล็อกหรือออกจากระบบโดยครูผู้สอน กรุณาเข้าสู่ระบบใหม่อีกครั้ง',
      },
      401
    );
  }

  // ==================== 3) RESTORE ====================
  if (action === 'restore') {
    const { data: student, error: stErr } = await supabase
      .from('students')
      .select('*')
      .eq('student_id', auth.sid)
      .maybeSingle();

    if (stErr || !student || String(student.status ?? '') === 'Suspended') {
      return jsonResponse({ ok: false, code: 'UNAUTHORIZED', error: 'บัญชีไม่สามารถใช้งานได้ กรุณาเข้าสู่ระบบใหม่' }, 401);
    }

    await supabase
      .from('student_active_sessions')
      .update({ last_seen_at: nowIso, device_info: deviceInfo })
      .eq('student_id', auth.sid)
      .eq('session_token', auth.jti);

    return jsonResponse({
      ok: true,
      student: sanitizeStudentProfile(student as Record<string, unknown>),
      session_token: auth.jti,
      server_now: nowIso,
    });
  }

  // ==================== 4) HEARTBEAT ====================
  if (action === 'heartbeat') {
    const { error: hbErr } = await supabase
      .from('student_active_sessions')
      .update({ last_seen_at: nowIso, device_info: deviceInfo })
      .eq('student_id', auth.sid)
      .eq('session_token', auth.jti);

    if (hbErr) {
      return jsonResponse({ ok: false, error: 'อัปเดตสถานะออนไลน์ไม่สำเร็จ' }, 500);
    }
    return jsonResponse({ ok: true, server_now: nowIso });
  }

  // ==================== 5) PORTAL (ซ่อน access_code, question_ids และคะแนนที่ยังไม่ประกาศ) ====================
  if (action === 'portal') {
    const [stRes, seRes, suRes] = await Promise.all([
      supabase.from('students').select('student_id, grade_level, room, status').eq('student_id', auth.sid).maybeSingle(),
      supabase.from('exam_sessions').select('*').in('status', ['Open', 'Active', 'Closed']).order('created_at', { ascending: false }),
      supabase.from('submissions').select('*').eq('student_id', auth.sid),
    ]);

    if (stRes.error || !stRes.data || String(stRes.data.status ?? '') === 'Suspended') {
      return jsonResponse({ ok: false, code: 'UNAUTHORIZED', error: 'บัญชีไม่สามารถเข้าถึงรายการสอบได้' }, 403);
    }
    if (seRes.error) return jsonResponse({ ok: false, error: 'โหลดรอบการสอบไม่สำเร็จ' }, 500);
    if (suRes.error) return jsonResponse({ ok: false, error: 'โหลดประวัติการสอบไม่สำเร็จ' }, 500);

    const stGrade = normGrade(stRes.data.grade_level);
    const stRoom = normRoom(stRes.data.room);
    const allSessions = seRes.data || [];
    const sessionPolicyMap = new Map<string, { show_score: boolean; show_answers: boolean }>();

    const filteredSessions = allSessions
      .filter((se: Record<string, unknown>) => {
        if (se.grade_level && normGrade(se.grade_level) !== stGrade) return false;
        const rooms = String(se.target_rooms ?? 'ALL').split(',').map(normRoom).filter(Boolean);
        return !rooms.length || rooms.includes('ALL') || rooms.includes(stRoom);
      })
      .map((se: Record<string, unknown>) => {
        const sid = String(se.session_id);
        sessionPolicyMap.set(sid, {
          show_score: se.show_score !== false,
          show_answers: se.show_answers === true,
        });
        return {
          session_id: se.session_id,
          title: se.title,
          course_type: se.course_type,
          grade_level: se.grade_level,
          target_rooms: se.target_rooms,
          question_count: countQuestionIds(se.question_ids),
          time_limit_min: se.time_limit_min,
          start_at: se.start_at,
          end_at: se.end_at,
          requires_access_code: Boolean(String(se.access_code ?? '').trim()),
          max_attempts: se.max_attempts,
          shuffle_questions: se.shuffle_questions,
          shuffle_choices: se.shuffle_choices,
          show_score: se.show_score,
          show_answers: se.show_answers,
          // --- เพิ่มเฉพาะ 4 บรรทัดนี้ (บังคับแปลงชนิดข้อมูลให้ TypeScript ชัดเจน) ---
          pdf_mode: String(se.pdf_mode || 'none'),
          max_pdf_files: Number(se.max_pdf_files) || 0,
          max_pdf_size_mb: Number(se.max_pdf_size_mb) || 20,
          teacher_pdfs: Array.isArray(se.teacher_pdfs) ? se.teacher_pdfs : [],
          // -------------------------------------------------------------------
          status: se.status,
          created_at: se.created_at,
        };
      });

    const sanitizedSubs = (suRes.data || []).map((sub: Record<string, unknown>) => {
      const pol = sessionPolicyMap.get(String(sub.session_id)) || { show_score: true, show_answers: false };
      const isInProgress = String(sub.status) === 'InProgress';
      const showScore = pol.show_score;
      return {
        session_id: sub.session_id,
        student_id: sub.student_id,
        status: sub.status,
        started_at: sub.started_at,
        submitted_at: sub.submitted_at,
        duration_sec: sub.duration_sec,
        score: (isInProgress || showScore) ? sub.score : null,
        max_score: (isInProgress || showScore) ? sub.max_score : null,
        percent: (isInProgress || showScore) ? sub.percent : null,
        cheat_count: Number(sub.cheat_count) || 0,
        // ส่ง answers เฉพาะตอนทำต่อ (InProgress) หรือเมื่อครูเปิดดูเฉลยแล้ว
        answers: (isInProgress || pol.show_answers) ? (sub.answers || {}) : {},
      };
    });

    return jsonResponse({
      ok: true,
      sessions: filteredSessions,
      submissions: sanitizedSubs,
      server_now: nowIso,
    });
  }

  // ==================== 6) SAVE_ANSWERS (บันทึกคำตอบเฉพาะขณะ InProgress) ====================
  if (action === 'save_answers') {
    const sessionId = String(body.session_id ?? '').trim();
    const answers = body.answers;
    if (!sessionId || !answers || typeof answers !== 'object' || Array.isArray(answers)) {
      return jsonResponse({ ok: false, error: 'ข้อมูลคำตอบไม่ถูกต้อง' }, 400);
    }
    if (JSON.stringify(answers).length > MAX_ANSWERS_JSON_BYTES) {
      return jsonResponse({ ok: false, error: 'ขนาดข้อมูลคำตอบเกินขีดจำกัด' }, 413);
    }

    const { data: updated, error: saveErr } = await supabase
      .from('submissions')
      .update({ answers })
      .eq('session_id', sessionId)
      .eq('student_id', auth.sid)
      .eq('status', 'InProgress')
      .select('session_id');

    if (saveErr) {
      return jsonResponse({ ok: false, error: 'บันทึกคำตอบไม่สำเร็จ' }, 500);
    }
    return jsonResponse({
      ok: true,
      updated: Array.isArray(updated) && updated.length > 0,
      server_now: nowIso,
    });
  }

  return jsonResponse({ ok: false, error: `ไม่รู้จัก action: ${action}` }, 400);
});