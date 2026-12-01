import { createMqttSyncClient } from './mqttSync'

const CHANNEL_NAME = 'the-lost-christmas-sync'
const STORAGE_KEY = 'tlc_sync_event'

const LOCAL_ORIGIN_ID = `TAB-${Math.random().toString(36).slice(2, 9)}`

let activeMqttClient = null

/**
 * Publishes a sync message across all available transports:
 * 1) Cloud WSS MQTT broker (cross-device over the internet: phone ↔ laptop)
 * 2) Server SSE relay (/api/sync/publish when running Vite dev/preview)
 * 3) BroadcastChannel (same-browser tabs)
 * 4) localStorage fallback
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

  if (activeMqttClient) {
    activeMqttClient.publish(message)
  }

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

  try {
    if (typeof fetch === 'function') {
      fetch('/api/sync/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(message),
        keepalive: Boolean(options.keepalive),
      }).catch(() => {})
    }
  } catch {
    // Ignore network errors on static hosts without /api/sync.
  }

  return message.id
}

/**
 * Subscribes to live sync messages from Cloud WSS MQTT, SSE, BroadcastChannel, and localStorage.
 * Deduplicates across transports by message ID and ignores self-echoes.
 */
export function subscribeSyncMessages({
  role = 'unknown',
  clientId = '',
  onMessage,
  onConnect,
  onStatusChange,
}) {
  const seenIds = new Set()
  const subscribedAt = Date.now()

  const handleMessage = (raw, isStorageReplay = false) => {
    if (!raw || !raw.id || !raw.type) return
    if (raw.originClientId === LOCAL_ORIGIN_ID) return
    if (isStorageReplay && raw.timestamp < subscribedAt - 500) return
    if (seenIds.has(raw.id)) return

    seenIds.add(raw.id)
    if (seenIds.size > 600) {
      const first = seenIds.values().next().value
      seenIds.delete(first)
    }
    onMessage(raw)
  }

  const mqttClient = createMqttSyncClient({
    onMessage: (msg) => handleMessage(msg, false),
    onConnect,
    onStatusChange,
  })
  activeMqttClient = mqttClient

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

  let eventSource = null
  try {
    if (typeof EventSource !== 'undefined') {
      const params = new URLSearchParams({
        role,
        clientId: clientId || LOCAL_ORIGIN_ID,
      })
      eventSource = new EventSource(`/api/sync/stream?${params.toString()}`)
      eventSource.onmessage = (event) => {
        if (!event.data) return
        try {
          const parsed = JSON.parse(event.data)
          handleMessage(parsed, false)
        } catch {
          // Ignore malformed SSE message.
        }
      }
    }
  } catch {
    eventSource = null
  }

  return () => {
    window.removeEventListener('storage', handleStorage)
    if (activeMqttClient === mqttClient) {
      activeMqttClient = null
    }
    mqttClient.destroy()
    if (channel) {
      try {
        channel.close()
      } catch {
        // Ignore close errors.
      }
    }
    if (eventSource) {
      try {
        eventSource.close()
      } catch {
        // Ignore close errors.
      }
    }
  }
}
