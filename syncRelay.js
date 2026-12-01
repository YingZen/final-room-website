/**
 * Creates a lightweight in-memory SSE + HTTP POST relay middleware for real-time
 * synchronization across tabs, browsers, and devices on the same server.
 */
export function createSyncMiddleware() {
  const clients = new Set()

  const broadcast = (message, excludeClientId = null) => {
    const payload = `data: ${JSON.stringify(message)}\n\n`
    for (const client of clients) {
      if (excludeClientId && client.clientId === excludeClientId) continue
      try {
        client.res.write(payload)
      } catch {
        clients.delete(client)
      }
    }
  }

  // Keep SSE connections alive cleanly.
  const keepAlive = setInterval(() => {
    for (const client of clients) {
      try {
        client.res.write(': ping\n\n')
      } catch {
        clients.delete(client)
      }
    }
  }, 15000)

  if (typeof keepAlive.unref === 'function') {
    keepAlive.unref()
  }

  return function syncMiddleware(req, res, next) {
    const url = req.url || ''

    if (req.method === 'GET' && url.startsWith('/api/sync/stream')) {
      const parsed = new URL(url, 'http://localhost')
      const clientId = parsed.searchParams.get('clientId') || ''
      const role = parsed.searchParams.get('role') || 'unknown'

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      })
      res.write(': connected\n\n')

      const clientRecord = { res, clientId, role }
      clients.add(clientRecord)

      req.on('close', () => {
        clients.delete(clientRecord)
        if (role === 'player' && clientId) {
          broadcast({
            id: `${Date.now()}-leave-${clientId}`,
            timestamp: Date.now(),
            type: 'PLAYER_LEAVE',
            senderId: clientId,
            originClientId: clientId,
            payload: { playerId: clientId },
          })
        }
      })
      return
    }

    if (req.method === 'POST' && url.startsWith('/api/sync/publish')) {
      let body = ''
      let aborted = false

      req.on('data', (chunk) => {
        if (aborted) return
        body += chunk
        if (body.length > 65536) {
          aborted = true
          res.writeHead(413, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false }))
        }
      })

      req.on('end', () => {
        if (aborted) return
        try {
          const message = JSON.parse(body || '{}')
          if (message && message.type) {
            const normalized = {
              ...message,
              timestamp: Date.now(),
            }
            broadcast(normalized, normalized.originClientId || null)
          }
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: true }))
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false }))
        }
      })
      return
    }

    next()
  }
}
