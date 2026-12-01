import { useEffect, useRef } from 'react'

const MATRIX_GLYPHS =
  '0123456789ABCDEF{}[]<>/\\|=+*#?;:_%$@!アイウエオカキクケコサシスセソタチツテト'

const CODE_TOKENS = {
  red: ['12月26日', '已锁定', '信号中断', '等待密钥', '核心封锁', '圣诞消失', '错误代码', '待验证'],
  green: ['12月25日', '已恢复', '圣诞重启', '信号同步', '核心激活', '已解锁', '时间线修复', '验证通过'],
}

const PALETTES = {
  red: {
    baseBg: '#050204',
    fade: 'rgba(6, 2, 4, 0.11)',
    lead: '#ffe6e9',
    glow: 'rgba(255, 43, 64, 0.85)',
    primary: '#ff2b40',
    secondary: '#b31224',
    deep: 'rgba(130, 14, 28, 0.55)',
    streak: 'rgba(255, 65, 84, 0.22)',
    sweep: 'rgba(255, 43, 64, 0.09)',
  },
  green: {
    baseBg: '#020604',
    fade: 'rgba(2, 8, 5, 0.11)',
    lead: '#e6fff0',
    glow: 'rgba(34, 238, 119, 0.85)',
    primary: '#22ee77',
    secondary: '#129448',
    deep: 'rgba(14, 105, 52, 0.55)',
    streak: 'rgba(56, 245, 136, 0.24)',
    sweep: 'rgba(34, 238, 119, 0.1)',
  },
}

function randomGlyph() {
  return MATRIX_GLYPHS[Math.floor(Math.random() * MATRIX_GLYPHS.length)]
}

/**
 * Multi-layered HTML5 canvas coding matrix backdrop with depth streams,
 * fast tracer columns, drifting code packets, and a sweeping scan beam.
 * Shifts smoothly between red (locked) and green (unlocked) themes.
 */
function CodingMatrix({ theme = 'red' }) {
  const canvasRef = useRef(null)
  const themeRef = useRef(theme)

  useEffect(() => {
    themeRef.current = theme
  }, [theme])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined

    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined

    let animationId = 0
    let lastTick = 0
    let width = window.innerWidth
    let height = window.innerHeight

    let deepDrops = []
    let mainColumns = []
    let fastTracers = []
    let horizontalPackets = []
    let sweepY = 0

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const buildColumns = () => {
      const deepSize = 11
      const deepCount = Math.max(1, Math.floor(width / deepSize))
      deepDrops = Array.from({ length: deepCount }, (_, i) => ({
        x: i * deepSize,
        y: Math.random() * height,
        speed: 1.8 + Math.random() * 2.2,
      }))

      const mainSize = 15
      const mainCount = Math.max(1, Math.floor(width / mainSize))
      mainColumns = Array.from({ length: mainCount }, (_, i) => ({
        x: i * mainSize,
        y: ((i * 23) % Math.max(200, height)) - Math.random() * height * 0.5,
        speed: 5 + Math.random() * 7.5,
        stepAccum: 0,
      }))

      const tracerCount = Math.max(4, Math.floor(width / 130))
      fastTracers = Array.from({ length: tracerCount }, () => ({
        x: Math.floor(Math.random() * Math.max(1, Math.floor(width / 18))) * 18,
        y: -Math.random() * height,
        speed: 14 + Math.random() * 12,
      }))

      const packetCount = Math.max(3, Math.floor(height / 210))
      horizontalPackets = Array.from({ length: packetCount }, (_, idx) => ({
        x: Math.random() * width,
        y: 60 + idx * (height / packetCount),
        speed: (idx % 2 === 0 ? 1 : -1) * (1.8 + Math.random() * 2.4),
        tokenIndex: idx,
      }))
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = window.innerWidth
      height = window.innerHeight

      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      buildColumns()

      const palette = PALETTES[themeRef.current] || PALETTES.red
      ctx.fillStyle = palette.baseBg
      ctx.fillRect(0, 0, width, height)
    }

    const drawFrame = (timestamp) => {
      const activeTheme = themeRef.current
      const palette = PALETTES[activeTheme] || PALETTES.red
      const tokens = CODE_TOKENS[activeTheme] || CODE_TOKENS.red

      if (reducedMotion || timestamp - lastTick >= 33) {
        lastTick = timestamp

        ctx.fillStyle = palette.fade
        ctx.fillRect(0, 0, width, height)

        // Sweeping horizontal scanner beam
        if (!reducedMotion) {
          sweepY = (sweepY + 2.4) % (height + 120)
          const sweepGrad = ctx.createLinearGradient(0, sweepY - 60, 0, sweepY + 12)
          sweepGrad.addColorStop(0, 'transparent')
          sweepGrad.addColorStop(0.85, palette.sweep)
          sweepGrad.addColorStop(1, 'transparent')
          ctx.fillStyle = sweepGrad
          ctx.fillRect(0, sweepY - 60, width, 72)
        }

        // Layer 1: Deep dense background code rain
        ctx.font = '500 11px "IBM Plex Mono", ui-monospace, monospace'
        ctx.textBaseline = 'top'
        ctx.fillStyle = palette.deep
        for (let i = 0; i < deepDrops.length; i += 1) {
          const drop = deepDrops[i]
          ctx.fillText(randomGlyph(), drop.x, drop.y)
          if (!reducedMotion) {
            drop.y += drop.speed
            if (drop.y > height && Math.random() > 0.94) {
              drop.y = -14
            }
          }
        }

        // Layer 2: Drifting horizontal code tokens
        ctx.font = '600 12px "IBM Plex Mono", "Noto Sans SC", "Microsoft YaHei", monospace'
        ctx.fillStyle = palette.streak
        for (let i = 0; i < horizontalPackets.length; i += 1) {
          const packet = horizontalPackets[i]
          const label = `// ${tokens[packet.tokenIndex % tokens.length]} [0x${((i * 173 + 42) % 255)
            .toString(16)
            .toUpperCase()
            .padStart(2, '0')}]`
          ctx.fillText(label, packet.x, packet.y)
          if (!reducedMotion) {
            packet.x += packet.speed
            if (packet.speed > 0 && packet.x > width + 40) {
              packet.x = -180
              packet.tokenIndex += 1
            } else if (packet.speed < 0 && packet.x < -180) {
              packet.x = width + 40
              packet.tokenIndex += 1
            }
          }
        }

        // Layer 3: Main matrix columns with glowing leading glyphs
        ctx.font = '600 15px "IBM Plex Mono", ui-monospace, monospace'
        for (let i = 0; i < mainColumns.length; i += 1) {
          const col = mainColumns[i]
          const roll = Math.random()

          if (roll > 0.86) {
            ctx.save()
            ctx.shadowColor = palette.glow
            ctx.shadowBlur = 10
            ctx.fillStyle = palette.lead
            ctx.fillText(randomGlyph(), col.x, col.y)
            ctx.restore()
          } else {
            ctx.fillStyle = roll > 0.35 ? palette.primary : palette.secondary
            ctx.fillText(randomGlyph(), col.x, col.y)
          }

          if (!reducedMotion) {
            col.y += col.speed
            if (col.y > height + 20 && Math.random() > 0.955) {
              col.y = -Math.random() * 140
              col.speed = 5 + Math.random() * 7.5
            }
          }
        }

        // Layer 4: High-speed bright tracer streams
        ctx.font = '700 17px "IBM Plex Mono", ui-monospace, monospace'
        for (let i = 0; i < fastTracers.length; i += 1) {
          const tracer = fastTracers[i]
          ctx.save()
          ctx.shadowColor = palette.glow
          ctx.shadowBlur = 14
          ctx.fillStyle = palette.lead
          ctx.fillText(randomGlyph(), tracer.x, tracer.y)
          ctx.restore()

          if (!reducedMotion) {
            tracer.y += tracer.speed
            if (tracer.y > height + 60 && Math.random() > 0.92) {
              tracer.y = -Math.random() * 220
              tracer.x = Math.floor(Math.random() * Math.max(1, Math.floor(width / 18))) * 18
            }
          }
        }
      }

      if (!reducedMotion) {
        animationId = window.requestAnimationFrame(drawFrame)
      }
    }

    resize()
    if (reducedMotion) {
      drawFrame(0)
    } else {
      animationId = window.requestAnimationFrame(drawFrame)
    }

    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      if (animationId) {
        window.cancelAnimationFrame(animationId)
      }
    }
  }, [])

  // Flush the canvas subtly when transitioning between red and green.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = theme === 'green' ? 'rgba(2, 10, 5, 0.72)' : 'rgba(8, 2, 4, 0.72)'
    ctx.fillRect(0, 0, window.innerWidth, window.innerHeight)
  }, [theme])

  return <canvas ref={canvasRef} className="matrix-canvas" aria-hidden="true" />
}

export default CodingMatrix
