const BROKER_URLS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
]

const MQTT_TOPIC = 'tlc-final-room/yingzen-1225/sync/v1'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function encodeVarInt(value) {
  const bytes = []
  let x = value
  do {
    let encodedByte = x % 128
    x = Math.floor(x / 128)
    if (x > 0) {
      encodedByte |= 128
    }
    bytes.push(encodedByte)
  } while (x > 0)
  return bytes
}

function encodeUtf8String(str) {
  const strBytes = encoder.encode(str)
  return [(strBytes.length >> 8) & 0xff, strBytes.length & 0xff, ...strBytes]
}

function buildConnectPacket(clientId) {
  const variableHeader = [
    0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, // "MQTT"
    0x04, // Protocol Level 4 (MQTT 3.1.1)
    0x02, // Clean Session
    0x00, 0x1e, // Keep Alive = 30s
  ]
  const payload = encodeUtf8String(clientId)
  const remaining = encodeVarInt(variableHeader.length + payload.length)
  return new Uint8Array([0x10, ...remaining, ...variableHeader, ...payload])
}

function buildSubscribePacket(packetId, topic) {
  const variableHeader = [(packetId >> 8) & 0xff, packetId & 0xff]
  const payload = [...encodeUtf8String(topic), 0x00] // QoS 0
  const remaining = encodeVarInt(variableHeader.length + payload.length)
  return new Uint8Array([0x82, ...remaining, ...variableHeader, ...payload])
}

function buildPublishPacket(topic, messageText) {
  const topicBytes = encodeUtf8String(topic)
  const msgBytes = encoder.encode(messageText)
  const remaining = encodeVarInt(topicBytes.length + msgBytes.length)
  const packet = new Uint8Array(1 + remaining.length + topicBytes.length + msgBytes.length)
  packet[0] = 0x30
  packet.set(remaining, 1)
  packet.set(topicBytes, 1 + remaining.length)
  packet.set(msgBytes, 1 + remaining.length + topicBytes.length)
  return packet
}

function buildPingReqPacket() {
  return new Uint8Array([0xc0, 0x00])
}

function appendBytes(existing, chunk) {
  const merged = new Uint8Array(existing.length + chunk.length)
  merged.set(existing, 0)
  merged.set(chunk, existing.length)
  return merged
}

/**
 * Lightweight zero-dependency MQTT 3.1.1 over WebSocket client enabling real-time
 * cross-device synchronization (e.g. mobile phone ↔ laptop) even on static hosting.
 */
export function createMqttSyncClient({ onMessage, onConnect, onStatusChange }) {
  let ws = null
  let brokerIndex = 0
  let closed = false
  let connected = false
  let packetId = 1
  let rxBuffer = new Uint8Array(0)
  let pingTimer = null
  let reconnectTimer = null
  const pendingOutbox = []

  const setStatus = (status) => {
    onStatusChange?.(status)
  }

  const cleanupSocket = () => {
    connected = false
    if (pingTimer) {
      window.clearInterval(pingTimer)
      pingTimer = null
    }
    if (ws) {
      ws.onopen = null
      ws.onmessage = null
      ws.onerror = null
      ws.onclose = null
      try {
        ws.close()
      } catch {
        // Ignore close errors.
      }
      ws = null
    }
  }

  const processPackets = () => {
    while (rxBuffer.length >= 2) {
      const headerByte = rxBuffer[0]
      let multiplier = 1
      let remainingLength = 0
      let offset = 1
      let encodedByte

      do {
        if (offset >= rxBuffer.length) return
        encodedByte = rxBuffer[offset]
        remainingLength += (encodedByte & 127) * multiplier
        multiplier *= 128
        offset += 1
      } while ((encodedByte & 128) !== 0 && offset < 5)

      const totalLength = offset + remainingLength
      if (rxBuffer.length < totalLength) return

      const body = rxBuffer.slice(offset, totalLength)
      rxBuffer = rxBuffer.slice(totalLength)

      const packetType = headerByte >> 4

      if (packetType === 2) {
        // CONNACK
        if (body.length >= 2 && body[1] === 0x00) {
          connected = true
          packetId = (packetId % 65000) + 1
          ws?.send(buildSubscribePacket(packetId, MQTT_TOPIC))
          setStatus('connected')
          onConnect?.()

          while (pendingOutbox.length > 0 && ws && ws.readyState === WebSocket.OPEN) {
            const msg = pendingOutbox.shift()
            ws.send(buildPublishPacket(MQTT_TOPIC, msg))
          }
        }
      } else if (packetType === 3 && body.length >= 2) {
        // PUBLISH
        const topicLen = (body[0] << 8) | body[1]
        let payloadStart = 2 + topicLen
        const qos = (headerByte >> 1) & 0x03
        if (qos > 0) payloadStart += 2

        if (payloadStart <= body.length) {
          const text = decoder.decode(body.slice(payloadStart))
          try {
            const parsed = JSON.parse(text)
            onMessage?.(parsed)
          } catch {
            // Ignore malformed JSON payloads.
          }
        }
      }
    }
  }

  const connect = () => {
    if (closed || typeof WebSocket === 'undefined') return
    cleanupSocket()
    rxBuffer = new Uint8Array(0)
    setStatus('connecting')

    const url = BROKER_URLS[brokerIndex % BROKER_URLS.length]
    const clientId = `tlc-${Math.random().toString(36).slice(2, 10)}`

    try {
      ws = new WebSocket(url, 'mqtt')
      ws.binaryType = 'arraybuffer'
    } catch {
      brokerIndex += 1
      reconnectTimer = window.setTimeout(connect, 2000)
      return
    }

    ws.onopen = () => {
      if (!ws || closed) return
      ws.send(buildConnectPacket(clientId))
      pingTimer = window.setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN && connected) {
          try {
            ws.send(buildPingReqPacket())
          } catch {
            // Ignore ping errors.
          }
        }
      }, 20000)
    }

    ws.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        rxBuffer = appendBytes(rxBuffer, new Uint8Array(event.data))
        processPackets()
      }
    }

    ws.onerror = () => {
      // Handled by onclose reconnect.
    }

    ws.onclose = () => {
      cleanupSocket()
      if (!closed) {
        setStatus('reconnecting')
        brokerIndex += 1
        reconnectTimer = window.setTimeout(connect, 1800)
      }
    }
  }

  connect()

  const publish = (message) => {
    const serialized = JSON.stringify(message)
    if (ws && ws.readyState === WebSocket.OPEN && connected) {
      try {
        ws.send(buildPublishPacket(MQTT_TOPIC, serialized))
        return true
      } catch {
        return false
      }
    }
    if (pendingOutbox.length < 25) {
      pendingOutbox.push(serialized)
    }
    return false
  }

  const destroy = () => {
    closed = true
    if (reconnectTimer) {
      window.clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    cleanupSocket()
  }

  return { publish, destroy }
}
