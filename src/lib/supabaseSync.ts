import { ArcheryEvent, ScoreEntry, ScoreLog } from '../types';
import { getSupabaseClient, isSupabaseClientConfigured } from './supabaseClient';

export interface SupabaseSyncResult {
  synced: boolean;
  reason?: string;
}

/**
 * Normalizes sessionId consistently so qualification ends share a stable key.
 */
function normalizeSessionId(sessionId?: string | number): string {
  if (sessionId === undefined || sessionId === null) return 'QUAL';
  const raw = String(sessionId).trim();
  if (!raw || raw === '1' || raw === '2') return 'QUAL';
  return raw;
}

/**
 * Upserts end scores directly to Supabase PostgreSQL when client credentials are configured,
 * or forwards via authenticated backend API when server credentials are configured.
 */
export async function syncScoresToSupabase(
  eventId: string,
  scores: ScoreEntry[],
  authHeaders: Record<string, string> = {},
  scorerInfo?: { accessCode?: string; name?: string }
): Promise<SupabaseSyncResult> {
  if (!eventId || !Array.isArray(scores) || scores.length === 0) {
    return { synced: false, reason: 'empty' };
  }

  const rows = scores
    .filter(s => s && s.archerId)
    .map(s => {
      const sessionId = normalizeSessionId(s.sessionId);
      const endIndex = Number(s.endIndex ?? 0);
      const arrows = Array.isArray(s.arrows) ? s.arrows : [];
      const xCount = arrows.filter(a => a === 'X').length;
      const tenCount = arrows.filter(a => a === 10 || a === 'X').length;
      return {
        id: `${eventId}__${s.archerId}__${sessionId}__${endIndex}`,
        event_id: eventId,
        archer_id: s.archerId,
        session_id: sessionId,
        end_index: endIndex,
        arrows,
        total: Number(s.total || 0),
        x_count: xCount,
        ten_count: tenCount,
        updated_by: scorerInfo?.name || 'scorer',
        updated_at: new Date().toISOString()
      };
    });

  if (rows.length === 0) return { synced: false, reason: 'no_valid_rows' };

  const client = getSupabaseClient();
  if (client && isSupabaseClientConfigured()) {
    try {
      const { error } = await client
        .from('end_scores')
        .upsert(rows, { onConflict: 'event_id,archer_id,session_id,end_index' });
      if (!error) {
        return { synced: true };
      }
      console.warn('[Supabase] Direct score upsert fallback to API:', error.message);
    } catch (err: any) {
      console.warn('[Supabase] Direct client exception:', err?.message || err);
    }
  }

  try {
    const res = await fetch('/api/supabase/sync-scores', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      },
      body: JSON.stringify({
        eventId,
        rows,
        scorerAccessCode: scorerInfo?.accessCode
      })
    });
    if (res.ok) {
      const body = await res.json();
      return { synced: Boolean(body?.synced), reason: body?.reason };
    }
    return { synced: false, reason: `http_${res.status}` };
  } catch (err: any) {
    return { synced: false, reason: err?.message || 'network_error' };
  }
}

export async function syncScoreLogsToSupabase(
  eventId: string,
  logs: ScoreLog[],
  authHeaders: Record<string, string> = {},
  scorerInfo?: { accessCode?: string }
): Promise<SupabaseSyncResult> {
  if (!eventId || !Array.isArray(logs) || logs.length === 0) {
    return { synced: false, reason: 'empty' };
  }

  const rows = logs
    .filter(l => l && l.archerId)
    .map(l => ({
      id: l.id || `${eventId}__${l.archerId}__${l.timestamp || Date.now()}`,
      event_id: eventId,
      archer_id: l.archerId,
      actor_name: l.operatorName || 'Scorer',
      actor_role: l.adminId ? 'ADMIN' : 'SCORER',
      action: 'SCORE_EDIT',
      reason: l.reason || '',
      payload: l,
      created_at: l.timestamp ? new Date(l.timestamp).toISOString() : new Date().toISOString()
    }));

  const client = getSupabaseClient();
  if (client && isSupabaseClientConfigured()) {
    try {
      const { error } = await client
        .from('audit_logs')
        .upsert(rows, { onConflict: 'id' });
      if (!error) return { synced: true };
    } catch {
      // fall through to API
    }
  }

  try {
    const res = await fetch('/api/supabase/sync-logs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      },
      body: JSON.stringify({
        eventId,
        rows,
        scorerAccessCode: scorerInfo?.accessCode
      })
    });
    if (res.ok) {
      const body = await res.json();
      return { synced: Boolean(body?.synced), reason: body?.reason };
    }
    return { synced: false, reason: `http_${res.status}` };
  } catch (err: any) {
    return { synced: false, reason: err?.message || 'network_error' };
  }
}

export async function syncEventSnapshotToSupabase(
  event: ArcheryEvent,
  authHeaders: Record<string, string> = {}
): Promise<SupabaseSyncResult> {
  if (!event?.id) return { synced: false, reason: 'missing_id' };

  try {
    const res = await fetch('/api/supabase/sync-event', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      },
      body: JSON.stringify({ event })
    });
    if (res.ok) {
      const body = await res.json();
      return { synced: Boolean(body?.synced), reason: body?.reason };
    }
    return { synced: false, reason: `http_${res.status}` };
  } catch (err: any) {
    return { synced: false, reason: err?.message || 'network_error' };
  }
}
