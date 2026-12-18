let audioContext = null
let isInterruptPlaying = false
let activeInterruptKey = null
let interruptFinishedCallback = null

const INTERRUPT_SOUND_URLS = {
  bad: '/Bad.mp3',
  mistletoe: '/mistletoe_audio.mp3',
}

const interruptAudioElements = {}

const SLOT_SOUND_URLS = {
  core: '/Core_audio.mp3',
  bell: '/Bell_audio.mp3',
  energy: '/Energy_audio.mp3',
  santa: '/Santa_audio.mp3',
}

const activeSlotAudioElements = new Set()

function getAudioContext() {
  if (typeof window === 'undefined') return null
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) return null
  if (!audioContext) {
    audioContext = new AudioCtx()
  }
  return audioContext
}

function getInterruptAudioElement(key) {
  if (typeof window === 'undefined') return null
  const url = INTERRUPT_SOUND_URLS[key]
  if (!url) return null

  if (!interruptAudioElements[key]) {
    const el = new Audio(url)
    el.preload = 'auto'
    el.volume = 0.95

    const handleComplete = () => {
      if (!isInterruptPlaying || activeInterruptKey !== key) return
      isInterruptPlaying = false
      activeInterruptKey = null
      const cb = interruptFinishedCallback
      interruptFinishedCallback = null
      if (typeof cb === 'function') {
        cb()
      }
    }

    el.addEventListener('ended', handleComplete)
    el.addEventListener('error', handleComplete)
    interruptAudioElements[key] = el
  }

  return interruptAudioElements[key]
}

function createLoopElement(url, volume) {
  let element = null
  let wanted = false

  const getElement = () => {
    if (typeof window === 'undefined') return null
    if (!element) {
      element = new Audio(url)
      element.loop = true
      element.preload = 'auto'
      element.volume = volume

      // Guard against unexpected pause or end while loop is supposed to be active.
      element.addEventListener('pause', () => {
        if (wanted && !isInterruptPlaying && !document.hidden && element) {
          element.play().catch(() => {})
        }
      })
      element.addEventListener('ended', () => {
        if (wanted && !isInterruptPlaying && element) {
          element.currentTime = 0
          element.play().catch(() => {})
        }
      })
    }
    return element
  }

  const preload = () => {
    const el = getElement()
    if (el && el.readyState === 0) {
      el.load()
    }
  }

  const start = () => {
    if (isInterruptPlaying) return
    wanted = true
    const el = getElement()
    if (!el) return
    el.muted = false
    el.loop = true
    el.volume = volume
    if (el.paused) {
      const p = el.play()
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (!wanted || isInterruptPlaying) {
            el.muted = true
            el.volume = 0
            el.pause()
            el.currentTime = 0
          }
        }).catch(() => {})
      }
    }
  }

  const prime = () => {
    const el = getElement()
    if (!el || wanted || !el.paused) return
    try {
      el.muted = true
      const p = el.play()
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (!wanted) {
            el.pause()
            el.currentTime = 0
          }
          el.muted = false
        }).catch(() => {
          el.muted = false
        })
      } else {
        el.pause()
        el.currentTime = 0
        el.muted = false
      }
    } catch {
      el.muted = false
    }
  }

  const stop = () => {
    wanted = false
    if (!element) return
    try {
      element.muted = true
      element.volume = 0
      element.pause()
      element.currentTime = 0
    } catch {
      // Ignore pause errors.
    }
  }

  return { preload, start, prime, stop }
}

const loopTrack1 = createLoopElement('/Loop_audio1.mp3', 0.48)
const loopTrack2 = createLoopElement('/Loop_audio2.mp3', 0.48)
const victoryTrack = createLoopElement('/Victory_audio.mp3', 0.85)

/**
 * Preloads all audio assets so they are ready to play immediately on interaction.
 */
export function preloadAllAudio() {
  loopTrack1.preload()
  loopTrack2.preload()
  victoryTrack.preload()
  Object.keys(INTERRUPT_SOUND_URLS).forEach((key) => {
    const el = getInterruptAudioElement(key)
    if (el && el.readyState === 0) {
      el.load()
    }
  })
}

/**
 * Primes Victory_audio.mp3 inside a user gesture so it can start reliably after Stage 2→3 loading.
 */
export function primeVictoryAudio() {
  victoryTrack.prime()
}

/**
 * Starts both Loop_audio1.mp3 and Loop_audio2.mp3 synchronously so they play and overlap together.
 */
export function startBackgroundLoops() {
  if (isInterruptPlaying) return
  loopTrack1.start()
  loopTrack2.start()
}

/**
 * Stops both Loop_audio1.mp3 and Loop_audio2.mp3 immediately.
 */
export function stopBackgroundLoops() {
  loopTrack1.stop()
  loopTrack2.stop()
}

/**
 * Stops all active slot sound effects (Core/Bell/Energy/Santa).
 */
export function stopAllSlotSounds() {
  activeSlotAudioElements.forEach((sound) => {
    try {
      sound.muted = true
      sound.pause()
      sound.currentTime = 0
    } catch {
      // Ignore stop errors.
    }
  })
  activeSlotAudioElements.clear()
}

/**
 * Stops both background loops and any other audio, then starts Victory_audio.mp3 in a loop.
 */
export function startVictoryAudio() {
  if (isInterruptPlaying) return
  stopBackgroundLoops()
  stopAllSlotSounds()
  victoryTrack.start()
}

/**
 * Stops Victory_audio.mp3.
 */
export function stopVictoryAudio() {
  victoryTrack.stop()
}

function stopActiveInterruptElements() {
  Object.values(interruptAudioElements).forEach((el) => {
    try {
      if (!el.paused || el.currentTime > 0) {
        el.pause()
        el.currentTime = 0
      }
    } catch {
      // Ignore pause errors.
    }
  })
}

export function isInterruptKeyPlaying(key) {
  return isInterruptPlaying && activeInterruptKey === key
}

/**
 * Immediately stops all looping audio and plays a keyword interrupt track;
 * invokes onFinished when the track finishes playing.
 */
export function playInterruptAudio(key, onFinished) {
  stopActiveInterruptElements()
  isInterruptPlaying = true
  activeInterruptKey = key
  interruptFinishedCallback = onFinished || null

  stopBackgroundLoops()
  stopVictoryAudio()
  stopAllSlotSounds()

  const el = getInterruptAudioElement(key)
  if (!el) {
    isInterruptPlaying = false
    activeInterruptKey = null
    interruptFinishedCallback = null
    if (typeof onFinished === 'function') onFinished()
    return
  }

  try {
    el.pause()
    el.currentTime = 0
    el.muted = false
    el.volume = 0.95
    const p = el.play()
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        if (activeInterruptKey !== key) return
        isInterruptPlaying = false
        activeInterruptKey = null
        const cb = interruptFinishedCallback
        interruptFinishedCallback = null
        if (typeof cb === 'function') cb()
      })
    }
  } catch {
    isInterruptPlaying = false
    activeInterruptKey = null
    interruptFinishedCallback = null
    if (typeof onFinished === 'function') onFinished()
  }
}

/**
 * Immediately stops all looping audio and plays /Bad.mp3; invokes onFinished when done.
 */
export function playBadAudio(onFinished) {
  playInterruptAudio('bad', onFinished)
}

/**
 * Immediately stops all looping audio and plays /mistletoe_audio.mp3; invokes onFinished when done.
 */
export function playMistletoeAudio(onFinished) {
  playInterruptAudio('mistletoe', onFinished)
}

/**
 * Plays the keyhole-specific correct audio (Core_audio.mp3, Bell_audio.mp3,
 * Energy_audio.mp3, or Santa_audio.mp3) concurrently with background loops.
 */
export function playSlotCorrectSound(slotId) {
  if (isInterruptPlaying) return
  const url = SLOT_SOUND_URLS[slotId]
  if (!url) return

  try {
    const sound = new Audio(url)
    sound.volume = 0.9
    activeSlotAudioElements.add(sound)
    const cleanup = () => {
      activeSlotAudioElements.delete(sound)
    }
    sound.addEventListener('ended', cleanup, { once: true })
    sound.addEventListener('error', cleanup, { once: true })
    sound.play().catch(cleanup)
  } catch {
    // Ignore playback errors.
  }
}

/**
 * Synthesizes a clear descending error buzzer when a wrong key (1, 2, 3, 4) is pressed.
 */
export function playWrongKeySound() {
  if (isInterruptPlaying) return
  const ctx = getAudioContext()
  if (!ctx) return

  const triggerBuzz = () => {
    try {
      const now = ctx.currentTime

      const oscPrimary = ctx.createOscillator()
      const oscSub = ctx.createOscillator()
      const filter = ctx.createBiquadFilter()
      const gain = ctx.createGain()

      oscPrimary.type = 'sawtooth'
      oscPrimary.frequency.setValueAtTime(215, now)
      oscPrimary.frequency.exponentialRampToValueAtTime(125, now + 0.28)

      oscSub.type = 'square'
      oscSub.frequency.setValueAtTime(155, now)
      oscSub.frequency.exponentialRampToValueAtTime(92, now + 0.28)

      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(950, now)
      filter.frequency.exponentialRampToValueAtTime(340, now + 0.28)

      gain.gain.setValueAtTime(0.001, now)
      gain.gain.linearRampToValueAtTime(0.24, now + 0.02)
      gain.gain.setValueAtTime(0.2, now + 0.16)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34)

      oscPrimary.connect(filter)
      oscSub.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)

      oscPrimary.start(now)
      oscSub.start(now)
      oscPrimary.stop(now + 0.35)
      oscSub.stop(now + 0.35)
    } catch {
      // Ignore Web Audio errors.
    }
  }

  if (ctx.state === 'running') {
    triggerBuzz()
  } else {
    ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running') {
          triggerBuzz()
        }
      })
      .catch(() => {})
  }
}
