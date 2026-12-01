const CHANNEL_NAME = 'the-lost-christmas-sync'
const STORAGE_KEY = 'tlc_sync_event'

/**
 * Publishes a sync message (admin command or player state heartbeat) across
 * same-origin tabs/windows using BroadcastChannel with localStorage fallback.
 */
export function publishSyncMessage(type, payload = {}, options = {}) {
  const message = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    type,
    targetPlayerId: options.targetPlayerId ?? 'all',
    senderId: options.senderId ?? null,
    payload,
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

  return message.id
}

/**
 * Subscribes to sync messages originating from other tabs/windows.
 */
export function subscribeSyncMessages(minTimestamp, onMessage) {
  const seenIds = new Set()

  const handleMessage = (raw) => {
    if (!raw || !raw.id || !raw.type) return
    if (raw.timestamp < minTimestamp) return
    if (seenIds.has(raw.id)) return
    seenIds.add(raw.id)
    if (seenIds.size > 400) {
      const first = seenIds.values().next().value
      seenIds.delete(first)
    }
    onMessage(raw)
  }

  let channel = null
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME)
      channel.onmessage = (event) => {
        handleMessage(event.data)
      }
    }
  } catch {
    channel = null
  }

  const handleStorage = (event) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return
    try {
      const parsed = JSON.parse(event.newValue)
      handleMessage(parsed)
    } catch {
      // Ignore malformed storage payload.
    }
  }

  window.addEventListener('storage', handleStorage)

  return () => {
    window.removeEventListener('storage', handleStorage)
    if (channel) {
      try {
        channel.close()
      } catch {
        // Ignore close errors.
      }
    }
  }
}
