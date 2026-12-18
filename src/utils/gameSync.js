import { isSupabaseConfigured, supabase } from './supabase'

const CHANNEL_NAME = 'the-lost-christmas-sync'
const REALTIME_CHANNEL = 'tlc-game-sync'
const STORAGE_KEY = 'tlc_sync_event'

const LOCAL_ORIGIN_ID = `TAB-${Math.random().toString(36).slice(2, 9)}`
const globalSeenIds = new Set()

let activeRealtimeChannel = null
let activeRealtimeSubscribed = false
let lastPlayerUpsertAt = 0
let queuedPlayerUpsertTimer = null

function mapPlayerRowToSnapshot(row) {
  if (!row) return null
  return {
    playerId: row.player_id,
    joinedAt: Number(row.joined_at) || Date.now(),
    stageView: row.stage_view || 'stage1',
    correctKeys: row.correct_keys || {},
    wrongLitId: row.wrong_lit_id || null,
    stage1Status: row.stage1_status || null,
    password: row.password || '',
    attempts: Number(row.attempts) || 0,
    stage2Error: row.stage2_error || '',
    playerLockPhase: row.player_lock_phase || 'locked',
    isBadActive: Boolean(row.is_bad_active),
    lastSeenAt: row.last_seen_at ? new Date(row.last_seen_at).getTime() : Date.now(),
  }
}

/**
 * Fetches all active players from Supabase Postgres (used on Admin login/reconnect).
 */
export async function fetchAllPlayers() {
  if (!isSupabaseConfigured || !supabase) return []
  try {
    const { data, error } = await supabase
      .from('players')
      .select('*')
      .order('joined_at', { ascending: true })
    if (error || !data) return []
    return data.map(mapPlayerRowToSnapshot).filter(Boolean)
  } catch {
    return []
  }
}

/**
 * Fetches a single player's persisted state from Supabase Postgres (used on Player refresh/reconnect).
 */
export async function fetchPlayerState(playerId) {
  if (!isSupabaseConfigured || !supabase || !playerId) return null
  try {
    const { data, error } = await supabase
      .from('players')
      .select('*')
      .eq('player_id', playerId)
      .maybeSingle()
    if (error || !data) return null
    return mapPlayerRowToSnapshot(data)
  } catch {
    return null
  }
}

/**
 * Persists a player state snapshot via authorized RPC (throttled for rapid typing).
 */
function persistPlayerStateRpc(playerSecret, snapshot, immediate = false) {
  if (!isSupabaseConfigured || !supabase || !playerSecret || !snapshot?.playerId) return

  const execute = () => {
    lastPlayerUpsertAt = Date.now()
    supabase
      .rpc('player_upsert_state', {
        p_player_secret: playerSecret,
        p_state: snapshot,
      })
      .then(() => {})
      .catch(() => {})
  }

  if (immediate || Date.now() - lastPlayerUpsertAt >= 350) {
    if (queuedPlayerUpsertTimer) {
      window.clearTimeout(queuedPlayerUpsertTimer)
      queuedPlayerUpsertTimer = null
    }
    execute()
    return
  }

  if (queuedPlayerUpsertTimer) {
    window.clearTimeout(queuedPlayerUpsertTimer)
  }
  queuedPlayerUpsertTimer = window.setTimeout(() => {
    queuedPlayerUpsertTimer = null
    execute()
  }, 350)
}

/**
 * Publishes a sync event across Supabase Realtime (Broadcast + authorized Postgres RPC),
 * plus local BroadcastChannel/localStorage for instant same-browser tabs.
 */
export function publishSyncMessage(type, payload = {}, options = {}) {
  const message = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    type,
    targetPlayerId: options.targetPlayerId ?? 'all',
    senderId: options.senderId ?? null,
    originClientId: LOCAL_ORIGIN_ID,
    payload,
  }

  // 1) Instant same-browser tab sync
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(CHANNEL_NAME)
      channel.postMessage(message)
      channel.close()
    }
  } catch {
    // Ignore BroadcastChannel errors.
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(message))
  } catch {
    // Ignore localStorage errors.
  }

  // 2) Cross-device Supabase Realtime Broadcast + authorized Postgres persistence
  if (isSupabaseConfigured && supabase) {
    if (activeRealtimeChannel && activeRealtimeSubscribed) {
      activeRealtimeChannel
        .send({
          type: 'broadcast',
          event: 'sync_event',
          payload: message,
        })
        .catch(() => {})
    }

    const authSecret = options.authSecret
    if (type === 'PLAYER_STATE' && authSecret) {
      persistPlayerStateRpc(authSecret, payload, Boolean(options.immediate))
    } else if (type === 'PLAYER_LEAVE' && authSecret && payload?.playerId) {
      supabase
        .rpc('player_disconnect', {
          p_player_secret: authSecret,
          p_player_id: payload.playerId,
        })
        .then(() => {})
        .catch(() => {})
    } else if (
      authSecret &&
      (type === 'KEYHOLE_ACTION' ||
        type === 'SET_STAGE' ||
        type === 'TRIGGER_BAD' ||
        type === 'TRIGGER_MISTLETOE' ||
        type === 'SYNC_CODING_INPUT' ||
        type === 'SYNC_CODING_SUBMIT' ||
        type === 'SET_LOCK_STATE' ||
        type === 'ADMIN_PING')
    ) {
      supabase
        .rpc('admin_dispatch_event', {
          p_admin_secret: authSecret,
          p_event_id: message.id,
          p_type: type,
          p_target_player_id: message.targetPlayerId,
          p_sender_id: message.senderId,
          p_origin_client_id: LOCAL_ORIGIN_ID,
          p_payload: payload,
        })
        .then(() => {})
        .catch(() => {})
    }
  }

  return message.id
}

/**
 * Subscribes to live sync messages from Supabase Realtime (Broadcast + Postgres Changes),
 * BroadcastChannel, and localStorage with ID deduplication.
 */
export function subscribeSyncMessages({
  onMessage,
  onConnect,
  onStatusChange,
}) {
  const subscribedAt = Date.now()

  const handleMessage = (raw, isStorageReplay = false) => {
    if (!raw || !raw.id || !raw.type) return
    if (raw.originClientId === LOCAL_ORIGIN_ID) return
    if (isStorageReplay && raw.timestamp < subscribedAt - 500) return
    if (globalSeenIds.has(raw.id)) return

    globalSeenIds.add(raw.id)
    if (globalSeenIds.size > 1000) {
      const first = globalSeenIds.values().next().value
      globalSeenIds.delete(first)
    }
    onMessage(raw)
  }

  let channel = null
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME)
      channel.onmessage = (event) => {
        handleMessage(event.data, false)
      }
    }
  } catch {
    channel = null
  }

  const handleStorage = (event) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return
    try {
      const parsed = JSON.parse(event.newValue)
      handleMessage(parsed, true)
    } catch {
      // Ignore malformed storage payload.
    }
  }
  window.addEventListener('storage', handleStorage)

  let realtimeChannel = null
  if (isSupabaseConfigured && supabase) {
    onStatusChange?.('connecting')
    realtimeChannel = supabase
      .channel(REALTIME_CHANNEL, {
        config: {
          broadcast: { self: false },
        },
      })
      .on('broadcast', { event: 'sync_event' }, ({ payload }) => {
        handleMessage(payload, false)
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'players' },
        (change) => {
          if (change.eventType === 'DELETE' && change.old?.player_id) {
            handleMessage(
              {
                id: `pg-del-${change.old.player_id}-${Date.now()}`,
                timestamp: Date.now(),
                type: 'PLAYER_LEAVE',
                senderId: change.old.player_id,
                originClientId: 'PG_CHANGE',
                payload: { playerId: change.old.player_id },
              },
              false,
            )
            return
          }

          if (change.new?.player_id) {
            const snapshot = mapPlayerRowToSnapshot(change.new)
            handleMessage(
              {
                id: `pg-row-${snapshot.playerId}-${change.new.updated_at || Date.now()}`,
                timestamp: Date.now(),
                type: 'PLAYER_STATE',
                senderId: snapshot.playerId,
                originClientId: 'PG_CHANGE',
                payload: snapshot,
              },
              false,
            )
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'game_events' },
        ({ new: row }) => {
          if (!row) return
          handleMessage(
            {
              id: row.id,
              timestamp: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
              type: row.type,
              targetPlayerId: row.target_player_id || 'all',
              senderId: row.sender_id || null,
              originClientId: row.origin_client_id || null,
              payload: row.payload || {},
            },
            false,
          )
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          activeRealtimeSubscribed = true
          onStatusChange?.('connected')
          onConnect?.()
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          activeRealtimeSubscribed = false
          onStatusChange?.('reconnecting')
        }
      })

    activeRealtimeChannel = realtimeChannel
  } else {
    onStatusChange?.('local-only')
  }

  return () => {
    window.removeEventListener('storage', handleStorage)
    if (channel) {
      try {
        channel.close()
      } catch {
        // Ignore close errors.
      }
    }
    if (realtimeChannel && supabase) {
      if (activeRealtimeChannel === realtimeChannel) {
        activeRealtimeChannel = null
        activeRealtimeSubscribed = false
      }
      supabase.removeChannel(realtimeChannel).catch(() => {})
    }
  }
}
