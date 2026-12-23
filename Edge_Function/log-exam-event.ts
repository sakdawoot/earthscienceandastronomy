// supabase/functions/log-exam-event/index.ts
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

async function notifyTeacherWebhook(payload: Record<string, unknown>) {
  const webhookUrl = Deno.env.get('SECURITY_ALERT_WEBHOOK_URL');
  if (!webhookUrl) return;
  try {
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.error('Webhook notification failed:', err);
  }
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
  const authSecret = Deno.env.get('STUDENT_SESSION_SECRET') || Deno.env.get('EXAM_SHUFFLE_SECRET') || '';

  if (!supabaseUrl || !serviceRoleKey || authSecret.length < 16) {
    return jsonResponse({ ok: false, error: 'Server configuration missing' }, 500);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const body = await req.json();

    const eventId = typeof body.event_id === 'string' && UUID_REGEX.test(body.event_id)
      ? body.event_id
      : crypto.randomUUID();
    const sessionId = String(body.session_id || '').trim();
    const bodyStudentId = String(body.student_id || '').trim();
    const eventCode = String(body.event_code || '').trim().slice(0, 64);
    const deviceInfo = String(body.device_info || 'Unknown').trim().slice(0, 300);
    const visibilityState = String(body.visibility_state || 'unknown').trim().slice(0, 32);
    const screenWidth = Number.isFinite(Number(body.screen_width)) ? Math.round(Number(body.screen_width)) : null;
    const screenHeight = Number.isFinite(Number(body.screen_height)) ? Math.round(Number(body.screen_height)) : null;

    if (!sessionId || !eventCode) {
      return jsonResponse({ ok: false, error: 'Missing required fields: session_id, event_code' }, 400);
    }

    const isTeacherOnlyEvent =
      eventCode === 'ATTEMPT_RESET_BY_TEACHER' || eventCode.startsWith('TEACHER_');

    let verifiedStudentId = '';
    let verifiedTeacherEmail: string | null = null;

    if (isTeacherOnlyEvent) {
      // เส้นทางครู: ต้องยืนยัน JWT ของครู + ตรวจ Allowlist ใน public.teachers
      const authHeader = req.headers.get('authorization') || '';
      const jwt = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
      if (!jwt) {
        return jsonResponse({ ok: false, error: 'Teacher JWT required for privileged event' }, 403);
      }

      const { data: userRes, error: userErr } = await adminClient.auth.getUser(jwt);
      if (userErr || !userRes?.user) {
        return jsonResponse({ ok: false, error: 'Invalid teacher JWT' }, 403);
      }

      const metaRole = String(userRes.user.app_metadata?.role || '').toLowerCase();
      let isTeacher = metaRole === 'teacher' || metaRole === 'admin';
      if (!isTeacher) {
        const { data: tRow } = await adminClient
          .from('teachers')
          .select('user_id')
          .eq('user_id', userRes.user.id)
          .maybeSingle();
        isTeacher = Boolean(tRow);
      }

      if (!isTeacher) {
        return jsonResponse({ ok: false, error: 'Forbidden: teacher role required' }, 403);
      }

      if (!bodyStudentId) {
        return jsonResponse({ ok: false, error: 'Missing student_id for teacher reset event' }, 400);
      }
      verifiedStudentId = bodyStudentId;
      verifiedTeacherEmail = userRes.user.email ?? userRes.user.id;
    } else {
      // เส้นทางนักเรียน: ต้องมี student_auth_token ที่ถูกต้องและยังไม่ถูกปลดล็อก
      const rawAuthToken = String(body.student_auth_token ?? '').trim();
      const auth = await verifyStudentAuthToken(rawAuthToken, authSecret);
      if (!auth) {
        return jsonResponse({ ok: false, code: 'UNAUTHORIZED', error: 'Invalid or expired student_auth_token' }, 401);
      }

      const { data: activeRow, error: actErr } = await adminClient
        .from('student_active_sessions')
        .select('session_token')
        .eq('student_id', auth.sid)
        .maybeSingle();

      if (actErr || !activeRow || activeRow.session_token !== auth.jti) {
        return jsonResponse({ ok: false, code: 'SESSION_REVOKED', error: 'Student session revoked' }, 401);
      }

      if (bodyStudentId && bodyStudentId !== auth.sid) {
        return jsonResponse({ ok: false, error: 'student_id mismatch with auth token' }, 403);
      }
      verifiedStudentId = auth.sid;
    }

    const serverNow = new Date();
    const parsedClientTime = body.event_time ? new Date(body.event_time) : serverNow;
    const validClientTime = Number.isNaN(parsedClientTime.getTime()) ? serverNow : parsedClientTime;
    const timeDriftMs = serverNow.getTime() - validClientTime.getTime();

    const [stCheck, seCheck] = await Promise.all([
      adminClient.from('students').select('student_id, full_name, status').eq('student_id', verifiedStudentId).maybeSingle(),
      adminClient.from('exam_sessions').select('session_id, title').eq('session_id', sessionId).maybeSingle(),
    ]);

    if (stCheck.error || !stCheck.data || seCheck.error || !seCheck.data) {
      return jsonResponse({ ok: false, error: 'Invalid student_id or session_id' }, 422);
    }

    const clientEvidence = (body.evidence && typeof body.evidence === 'object' && !Array.isArray(body.evidence))
      ? body.evidence
      : {};

    const enrichedEvidence = {
      ...clientEvidence,
      server_meta: {
        ip_forwarded: req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || null,
        server_user_agent: req.headers.get('user-agent') || null,
        time_drift_ms: timeDriftMs,
        clock_tamper_suspected: !isTeacherOnlyEvent && Math.abs(timeDriftMs) > 60_000,
        student_name: stCheck.data.full_name,
        session_title: seCheck.data.title,
        verified_actor: isTeacherOnlyEvent ? `teacher:${verifiedTeacherEmail}` : `student:${verifiedStudentId}`,
      },
    };

    const { data: inserted, error: insertError } = await adminClient
      .from('exam_security_events')
      .upsert(
        {
          event_id: eventId,
          session_id: sessionId,
          student_id: verifiedStudentId,
          event_code: eventCode,
          event_time: validClientTime.toISOString(),
          device_info: deviceInfo,
          visibility_state: visibilityState,
          screen_width: screenWidth,
          screen_height: screenHeight,
          evidence: enrichedEvidence,
          server_received_at: serverNow.toISOString(),
        },
        { onConflict: 'event_id', ignoreDuplicates: true }
      )
      .select('event_id, server_received_at')
      .maybeSingle();

    if (insertError) {
      console.error('Insert exam_security_events failed:', insertError);
      return jsonResponse({ ok: false, error: 'Database insert failed', detail: insertError.message }, 500);
    }

    if (!isTeacherOnlyEvent && (eventCode === 'LOGGING_FAILURE_ALERT' || Math.abs(timeDriftMs) > 60_000)) {
      await notifyTeacherWebhook({
        type: eventCode,
        session_id: sessionId,
        student_id: verifiedStudentId,
        student_name: stCheck.data.full_name,
        time_drift_ms: timeDriftMs,
        server_received_at: serverNow.toISOString(),
      });
    }

    return jsonResponse({
      ok: true,
      event_id: eventId,
      server_received_at: inserted?.server_received_at || serverNow.toISOString(),
    });
  } catch (err) {
    console.error('Unhandled log-exam-event error:', err);
    return jsonResponse({ ok: false, error: 'Invalid request payload' }, 400);
  }
});