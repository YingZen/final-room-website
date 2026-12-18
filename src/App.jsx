import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import AdminConsole from './components/AdminConsole'
import AdminLockGate from './components/AdminLockGate'
import CodingMatrix from './components/CodingMatrix'
import KeyholeRow from './components/KeyholeRow'
import StageLoader from './components/StageLoader'
import { KEYHOLE_SLOTS } from './constants/keyholes'
import {
  fetchAllPlayers,
  fetchPlayerState,
  publishSyncMessage,
  subscribeSyncMessages,
} from './utils/gameSync'
import {
  isInterruptKeyPlaying,
  playBadAudio,
  playMistletoeAudio,
  playSlotCorrectSound,
  playWrongKeySound,
  preloadAllAudio,
  primeVictoryAudio,
  startBackgroundLoops,
  startVictoryAudio,
  stopAllSlotSounds,
  stopBackgroundLoops,
  stopVictoryAudio,
} from './utils/soundEffects'

const MAX_STAGE2_ATTEMPTS = 3

const VALID_CODING_COMBINATIONS = new Set([
  'milkandcookies',
  'milkcookiesand',
  'andmilkcookies',
  'andcookiesmilk',
  'cookiesandmilk',
  'cookiesmilkand',
])

const KEY_TO_SLOT_ACTION = {
  c: { slotId: 'core', isCorrect: true },
  1: { slotId: 'core', isCorrect: false },
  b: { slotId: 'bell', isCorrect: true },
  2: { slotId: 'bell', isCorrect: false },
  e: { slotId: 'energy', isCorrect: true },
  3: { slotId: 'energy', isCorrect: false },
  s: { slotId: 'santa', isCorrect: true },
  4: { slotId: 'santa', isCorrect: false },
}

const SLOT_LABELS = Object.fromEntries(KEYHOLE_SLOTS.map((slot) => [slot.id, slot.label]))

// Deterministic celebratory sparks for Stage 3.
const CELEBRATION_SPARKS = Array.from({ length: 24 }, (_, index) => {
  const angle = (index / 24) * Math.PI * 2
  const distance = 90 + (index % 4) * 45
  const tx = `${Math.round(Math.cos(angle) * distance)}px`
  const ty = `${Math.round(Math.sin(angle) * distance)}px`
  const delay = `${((index % 6) * 0.06).toFixed(2)}s`
  const colors = ['#22ee77', '#facc15', '#38bdf8', '#f87171', '#fef08a']

  return {
    id: index,
    tx,
    ty,
    delay,
    size: 5 + (index % 4) * 2,
    color: colors[index % colors.length],
  }
})

function isValidCoding(value) {
  const normalized = value.toLowerCase().replace(/[^a-z0-9]/g, '')
  return VALID_CODING_COMBINATIONS.has(normalized)
}

function containsMistletoe(value) {
  const normalized = value.toLowerCase().replace(/[^a-z0-9]/g, '')
  return normalized.includes('mistletoe')
}

function requestFullscreenSafe() {
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement
        .requestFullscreen()
        .then(() => {
          navigator.keyboard?.lock?.().catch(() => { })
        })
        .catch(() => { })
    } else if (document.fullscreenElement) {
      navigator.keyboard?.lock?.().catch(() => { })
    }
  } catch {
    // Ignore fullscreen errors if unsupported.
  }
}

function exitFullscreenSafe() {
  try {
    navigator.keyboard?.unlock?.()
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => { })
    }
  } catch {
    // Ignore fullscreen exit errors.
  }
}

function LockIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4" y="11" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M8 11V7a4 4 0 1 1 8 0v4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  )
}

function EyeIcon({ visible }) {
  if (visible) {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M3 3l18 18M10.58 10.58a2 2 0 0 0 2.84 2.84M9.88 5.09A9.77 9.77 0 0 1 12 4.8c5.2 0 9.27 3.6 10.5 7.2a10.9 10.9 0 0 1-3.17 4.54M6.61 6.61A11.1 11.1 0 0 0 1.5 12c1.23 3.6 5.3 7.2 10.5 7.2 1.62 0 3.14-.35 4.5-.97"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }

  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M1.5 12C2.73 8.4 6.8 4.8 12 4.8s9.27 3.6 10.5 7.2c-1.23 3.6-5.3 7.2-10.5 7.2S2.73 15.6 1.5 12Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  )
}

function App() {
  // Always starts at login whenever the site is opened or refreshed.
  const [sessionRole, setSessionRole] = useState('login') // 'login' | 'admin' | 'player'
  const [playerId] = useState(() => {
    try {
      const existing = window.sessionStorage.getItem('tlc_player_id')
      if (existing) return existing
      const created = `P-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
      window.sessionStorage.setItem('tlc_player_id', created)
      return created
    } catch {
      return `P-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
    }
  })
  const [playerJoinedAt, setPlayerJoinedAt] = useState(0)
  const [playerLockPhase, setPlayerLockPhase] = useState('locked') // 'locked' | 'unlocked'
  const [showUnlockModal, setShowUnlockModal] = useState(false)
  const [adminAudioMuted, setAdminAudioMuted] = useState(false)
  const authSecretRef = useRef('')

  // Admin player roster & selected control target ('all' or specific playerId)
  const [playersById, setPlayersById] = useState({})
  const [selectedTarget, setSelectedTarget] = useState('all')
  const [cloudSyncStatus, setCloudSyncStatus] = useState('connecting')

  const [stageView, setStageView] = useState('stage1')
  const [correctKeys, setCorrectKeys] = useState({})
  const [wrongLitId, setWrongLitId] = useState(null)
  const [stage1Status, setStage1Status] = useState(null)

  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [attempts, setAttempts] = useState(0)
  const [stage2Error, setStage2Error] = useState('')
  const [isShaking, setIsShaking] = useState(false)
  const [isBadActive, setIsBadActive] = useState(false)

  const inputRef = useRef(null)
  const wrongTimerRef = useRef(null)
  const stageTimerRef = useRef(null)
  const badBufferRef = useRef('')
  const mistletoeBufferRef = useRef('')
  const mistletoeTypedRef = useRef(false)
  const attemptsRef = useRef(0)
  const stageViewRef = useRef('stage1')
  const latestAudioStateRef = useRef({ stageView, sessionRole, adminAudioMuted })

  useEffect(() => {
    latestAudioStateRef.current = { stageView, sessionRole, adminAudioMuted }
    stageViewRef.current = stageView
  }, [stageView, sessionRole, adminAudioMuted])

  useEffect(() => {
    attemptsRef.current = attempts
  }, [attempts])

  const players = useMemo(
    () => Object.values(playersById).sort((a, b) => a.joinedAt - b.joinedAt),
    [playersById],
  )

  const activeSelectedTarget = useMemo(() => {
    if (selectedTarget === 'all') return 'all'
    return playersById[selectedTarget] ? selectedTarget : 'all'
  }, [selectedTarget, playersById])

  const shouldPlayLocalAudio = useCallback((role, isAdminMuted) => {
    if (role === 'login') return false
    if (role === 'admin' && isAdminMuted) return false
    return true
  }, [])

  const syncAudioForStage = useCallback(
    (view, role, isAdminMuted) => {
      preloadAllAudio()
      if (!shouldPlayLocalAudio(role, isAdminMuted)) {
        stopVictoryAudio()
        stopBackgroundLoops()
        stopAllSlotSounds()
        return
      }
      if (view === 'stage3') {
        stopBackgroundLoops()
        startVictoryAudio()
      } else {
        stopVictoryAudio()
        startBackgroundLoops()
      }
    },
    [shouldPlayLocalAudio],
  )

  const triggerInterruptAudio = useCallback(
    (playFn, trackBadState) => {
      const { sessionRole: currentRole, adminAudioMuted: muted } = latestAudioStateRef.current
      if (!shouldPlayLocalAudio(currentRole, muted)) return

      setIsBadActive(trackBadState)
      playFn(() => {
        if (trackBadState) {
          setIsBadActive(false)
        }
        const latest = latestAudioStateRef.current
        syncAudioForStage(latest.stageView, latest.sessionRole, latest.adminAudioMuted)
      })
    },
    [shouldPlayLocalAudio, syncAudioForStage],
  )

  const triggerBadSequence = useCallback(() => {
    triggerInterruptAudio(playBadAudio, true)
  }, [triggerInterruptAudio])

  const triggerMistletoeSequence = useCallback(() => {
    triggerInterruptAudio(playMistletoeAudio, false)
  }, [triggerInterruptAudio])

  const triggerShake = useCallback(() => {
    setIsShaking(false)
    requestAnimationFrame(() => {
      setIsShaking(true)
    })
  }, [])

  const applyKeyholeAction = useCallback(
    (slotId, isCorrect) => {
      const slotName = SLOT_LABELS[slotId]
      if (!slotName) return

      const { sessionRole: role, adminAudioMuted: muted } = latestAudioStateRef.current
      const canPlay = shouldPlayLocalAudio(role, muted)

      if (isCorrect) {
        if (canPlay) playSlotCorrectSound(slotId)
        setWrongLitId((prev) => (prev === slotId ? null : prev))

        setCorrectKeys((prev) => {
          if (prev[slotId]) {
            setStage1Status({ type: 'correct', text: `${slotName} 已点亮` })
            return prev
          }

          const next = { ...prev, [slotId]: true }
          const nextCount = KEYHOLE_SLOTS.filter((slot) => Boolean(next[slot.id])).length
          setStage1Status({ type: 'correct', text: `${slotName} 正确 (${nextCount}/4)` })

          if (nextCount === KEYHOLE_SLOTS.length) {
            if (stageTimerRef.current) window.clearTimeout(stageTimerRef.current)
            stageTimerRef.current = window.setTimeout(() => {
              setStageView('loading-to-2')
            }, 900)
          }

          return next
        })
      } else {
        if (canPlay) playWrongKeySound()
        setWrongLitId(null)
        requestAnimationFrame(() => {
          setWrongLitId(slotId)
        })
        if (wrongTimerRef.current) window.clearTimeout(wrongTimerRef.current)
        wrongTimerRef.current = window.setTimeout(() => {
          setWrongLitId(null)
        }, 780)
        setStage1Status({ type: 'wrong', text: `${slotName} 错误` })
        triggerShake()
      }
    },
    [shouldPlayLocalAudio, triggerShake],
  )

  const applySetStage = useCallback(
    (targetView) => {
      if (stageTimerRef.current) window.clearTimeout(stageTimerRef.current)
      if (wrongTimerRef.current) window.clearTimeout(wrongTimerRef.current)

      if (targetView === 'stage1') {
        attemptsRef.current = 0
        mistletoeTypedRef.current = false
        setCorrectKeys({})
        setWrongLitId(null)
        setStage1Status(null)
        setPassword('')
        setStage2Error('')
        setAttempts(0)
      }

      if (targetView === 'stage2') {
        attemptsRef.current = 0
        mistletoeTypedRef.current = false
        setPassword('')
        setStage2Error('')
        setAttempts(0)
      }

      if (targetView === 'stage3') {
        const { sessionRole: role, adminAudioMuted: muted } = latestAudioStateRef.current
        if (shouldPlayLocalAudio(role, muted)) {
          startVictoryAudio()
        }
      }

      stageViewRef.current = targetView
      setStageView(targetView)
    },
    [shouldPlayLocalAudio],
  )

  const applyCodingSubmission = useCallback(
    (rawCode) => {
      if (stageViewRef.current !== 'stage2') return
      if (attemptsRef.current >= MAX_STAGE2_ATTEMPTS) return

      const candidate = rawCode.trim()
      if (!candidate) {
        setStage2Error('请输入编码。')
        triggerShake()
        inputRef.current?.focus()
        return
      }

      if (isValidCoding(candidate)) {
        if (
          shouldPlayLocalAudio(
            latestAudioStateRef.current.sessionRole,
            latestAudioStateRef.current.adminAudioMuted,
          )
        ) {
          primeVictoryAudio()
        }
        attemptsRef.current = 0
        mistletoeTypedRef.current = false
        setPassword('')
        setStage2Error('')
        setAttempts(0)
        stageViewRef.current = 'loading-to-3'
        setStageView('loading-to-3')
        return
      }

      const nextAttempts = attemptsRef.current + 1
      attemptsRef.current = nextAttempts
      mistletoeTypedRef.current = false
      setPassword('')
      setAttempts(nextAttempts)

      if (containsMistletoe(candidate)) {
        if (!isInterruptKeyPlaying('mistletoe')) {
          triggerMistletoeSequence()
        }
      } else if (/\bbad\b/i.test(candidate)) {
        triggerBadSequence()
      }

      if (nextAttempts >= MAX_STAGE2_ATTEMPTS) {
        setStage2Error(`编码错误已达 ${MAX_STAGE2_ATTEMPTS} 次，正在返回第 1 阶段...`)
        triggerShake()
        if (stageTimerRef.current) window.clearTimeout(stageTimerRef.current)
        stageTimerRef.current = window.setTimeout(() => {
          applySetStage('stage1')
        }, 1200)
        return
      }

      setStage2Error(`编码错误，请重试（剩余 ${MAX_STAGE2_ATTEMPTS - nextAttempts} 次）。`)
      triggerShake()
      inputRef.current?.focus()
    },
    [
      applySetStage,
      shouldPlayLocalAudio,
      triggerBadSequence,
      triggerMistletoeSequence,
      triggerShake,
    ],
  )

  const correctCount = KEYHOLE_SLOTS.filter((slot) => Boolean(correctKeys[slot.id])).length
  const effectiveAdminStage = useMemo(() => {
    if (sessionRole !== 'admin') return stageView
    const targetPlayer =
      activeSelectedTarget === 'all' ? players[0] : playersById[activeSelectedTarget]
    return targetPlayer ? targetPlayer.stageView : stageView
  }, [sessionRole, stageView, activeSelectedTarget, players, playersById])

  const isGreenTheme =
    sessionRole !== 'login' &&
    (effectiveAdminStage === 'loading-to-3' || effectiveAdminStage === 'stage3')
  const currentDateLabel = isGreenTheme ? '12月25日' : '12月26日'
  const isPlayerLocked = sessionRole === 'player' && playerLockPhase === 'locked'

  const playerStateSnapshot = useMemo(
    () => ({
      playerId,
      joinedAt: playerJoinedAt,
      stageView,
      correctKeys,
      wrongLitId,
      stage1Status,
      password,
      attempts,
      stage2Error,
      playerLockPhase,
      isBadActive,
    }),
    [
      playerId,
      playerJoinedAt,
      stageView,
      correctKeys,
      wrongLitId,
      stage1Status,
      password,
      attempts,
      stage2Error,
      playerLockPhase,
      isBadActive,
    ],
  )

  const latestSnapshotRef = useRef(playerStateSnapshot)
  useEffect(() => {
    latestSnapshotRef.current = playerStateSnapshot
  }, [playerStateSnapshot])

  // Keep stage-appropriate audio active for active roles.
  useEffect(() => {
    syncAudioForStage(stageView, sessionRole, adminAudioMuted)

    if (sessionRole === 'login') return undefined

    const handleInteraction = () => {
      syncAudioForStage(stageView, sessionRole, adminAudioMuted)
    }

    const handleVisibility = () => {
      if (!document.hidden) {
        syncAudioForStage(stageView, sessionRole, adminAudioMuted)
      }
    }

    window.addEventListener('pointerdown', handleInteraction, { passive: true })
    window.addEventListener('mousedown', handleInteraction, { passive: true })
    window.addEventListener('click', handleInteraction, { passive: true })
    window.addEventListener('keydown', handleInteraction)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      window.removeEventListener('pointerdown', handleInteraction)
      window.removeEventListener('mousedown', handleInteraction)
      window.removeEventListener('click', handleInteraction)
      window.removeEventListener('keydown', handleInteraction)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [stageView, sessionRole, adminAudioMuted, syncAudioForStage])

  // Player View lockscreen enforcement: block ALL keyboard input in Stage 1, and block shortcuts/functions everywhere.
  useEffect(() => {
    if (!isPlayerLocked) return undefined

    const blockedNavigationKeys = new Set([
      'Tab',
      'ContextMenu',
      'BrowserBack',
      'BrowserForward',
      'BrowserRefresh',
      'BrowserStop',
      'BrowserSearch',
      'BrowserFavorites',
      'BrowserHome',
      'Home',
      'End',
      'PageUp',
      'PageDown',
      'Insert',
      'PrintScreen',
      'Help',
    ])

    const handleGlobalKeys = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setShowUnlockModal(true)
        return
      }

      // In Player View Stage 1, block ALL keyboard input (typing, shortcuts, and function keys).
      if (!showUnlockModal && stageView === 'stage1') {
        event.preventDefault()
        event.stopPropagation()
        return
      }

      const isFunctionKey = /^F\d{1,2}$/.test(event.key)
      const hasModifier = event.ctrlKey || event.metaKey || event.altKey

      if (hasModifier || isFunctionKey || blockedNavigationKeys.has(event.key)) {
        event.preventDefault()
        event.stopPropagation()
      }
    }

    const handleFullscreenChange = () => {
      if (document.fullscreenElement) {
        navigator.keyboard?.lock?.().catch(() => { })
      } else {
        navigator.keyboard?.unlock?.()
        setShowUnlockModal(true)
      }
    }

    const handleBeforeUnload = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('keydown', handleGlobalKeys, { capture: true })
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => {
      window.removeEventListener('keydown', handleGlobalKeys, { capture: true })
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [isPlayerLocked, showUnlockModal, stageView])

  const updateStage2Password = useCallback(
    (nextValue) => {
      setPassword(nextValue)

      if (containsMistletoe(nextValue)) {
        if (!mistletoeTypedRef.current) {
          mistletoeTypedRef.current = true
          triggerMistletoeSequence()
        }
      } else {
        mistletoeTypedRef.current = false
      }
    },
    [triggerMistletoeSequence],
  )

  const playerHandlersRef = useRef({
    applyKeyholeAction,
    applySetStage,
    triggerBadSequence,
    triggerMistletoeSequence,
    applyCodingSubmission,
    updateStage2Password,
  })
  useEffect(() => {
    playerHandlersRef.current = {
      applyKeyholeAction,
      applySetStage,
      triggerBadSequence,
      triggerMistletoeSequence,
      applyCodingSubmission,
      updateStage2Password,
    }
  }, [
    applyKeyholeAction,
    applySetStage,
    triggerBadSequence,
    triggerMistletoeSequence,
    applyCodingSubmission,
    updateStage2Password,
  ])

  // Player View: restore persisted state once on login/reconnect, broadcast state, and handle Admin commands.
  useEffect(() => {
    if (sessionRole !== 'player') return undefined

    let active = true

    fetchPlayerState(playerId).then((saved) => {
      if (!active || !saved) return
      const restoredStage = saved.stageView || 'stage1'
      const restoredAttempts = saved.attempts || 0
      stageViewRef.current = restoredStage
      attemptsRef.current = restoredAttempts
      setPlayerJoinedAt(saved.joinedAt || Date.now())
      setStageView(restoredStage)
      setCorrectKeys(saved.correctKeys || {})
      setWrongLitId(saved.wrongLitId || null)
      setStage1Status(saved.stage1Status || null)
      setPassword('')
      setAttempts(restoredAttempts)
      setStage2Error(saved.stage2Error || '')
      if (saved.playerLockPhase === 'unlocked') {
        setPlayerLockPhase('unlocked')
        exitFullscreenSafe()
      }
    })

    publishSyncMessage('PLAYER_STATE', latestSnapshotRef.current, {
      senderId: playerId,
      authSecret: authSecretRef.current,
      immediate: true,
    })

    const heartbeat = window.setInterval(() => {
      publishSyncMessage('PLAYER_STATE', latestSnapshotRef.current, {
        senderId: playerId,
        authSecret: authSecretRef.current,
        immediate: true,
      })
    }, 2000)

    const handlePageHide = () => {
      publishSyncMessage(
        'PLAYER_LEAVE',
        { playerId },
        { senderId: playerId, authSecret: authSecretRef.current, keepalive: true },
      )
    }

    const unsubscribe = subscribeSyncMessages({
      onConnect: () => {
        publishSyncMessage('PLAYER_STATE', latestSnapshotRef.current, {
          senderId: playerId,
          authSecret: authSecretRef.current,
          immediate: true,
        })
      },
      onMessage: (event) => {
        if (event.type === 'ADMIN_PING') {
          publishSyncMessage('PLAYER_STATE', latestSnapshotRef.current, {
            senderId: playerId,
            authSecret: authSecretRef.current,
            immediate: true,
          })
          return
        }

        const isForMe =
          !event.targetPlayerId ||
          event.targetPlayerId === 'all' ||
          event.targetPlayerId === playerId

        if (!isForMe) return

        const handlers = playerHandlersRef.current
        if (event.type === 'KEYHOLE_ACTION') {
          handlers.applyKeyholeAction(event.payload.slotId, event.payload.isCorrect)
        } else if (event.type === 'SET_STAGE') {
          handlers.applySetStage(event.payload.targetView)
        } else if (event.type === 'TRIGGER_BAD') {
          handlers.triggerBadSequence()
        } else if (event.type === 'TRIGGER_MISTLETOE') {
          handlers.triggerMistletoeSequence()
        } else if (event.type === 'SYNC_CODING_INPUT') {
          handlers.updateStage2Password(event.payload.value ?? '')
        } else if (event.type === 'SYNC_CODING_SUBMIT') {
          handlers.applyCodingSubmission(event.payload.code)
        } else if (event.type === 'SET_LOCK_STATE') {
          if (event.payload.lockPhase === 'unlocked') {
            setShowUnlockModal(false)
            setPlayerLockPhase('unlocked')
            exitFullscreenSafe()
          } else {
            setShowUnlockModal(false)
            setPlayerLockPhase('locked')
            requestFullscreenSafe()
          }
        }
      },
    })

    window.addEventListener('pagehide', handlePageHide)
    return () => {
      active = false
      window.removeEventListener('pagehide', handlePageHide)
      window.clearInterval(heartbeat)
      unsubscribe()
    }
  }, [sessionRole, playerId])

  // Publish updated Player state immediately whenever non-typing state changes (throttle typing).
  const prevPasswordRef = useRef(password)
  useEffect(() => {
    if (sessionRole !== 'player') return
    const onlyTypingChanged = prevPasswordRef.current !== password
    prevPasswordRef.current = password
    publishSyncMessage('PLAYER_STATE', playerStateSnapshot, {
      senderId: playerId,
      authSecret: authSecretRef.current,
      immediate: !onlyTypingChanged,
    })
  }, [sessionRole, playerId, playerStateSnapshot, password])

  // Admin View: hydrate existing players from Supabase, subscribe Realtime, and prune stale entries.
  useEffect(() => {
    if (sessionRole !== 'admin') return undefined

    let active = true

    fetchAllPlayers().then((rows) => {
      if (!active || rows.length === 0) return
      setPlayersById((prev) => {
        const next = { ...prev }
        rows.forEach((p) => {
          next[p.playerId] = p
        })
        return next
      })
    })

    publishSyncMessage('ADMIN_PING', {}, { authSecret: authSecretRef.current })

    const pingInterval = window.setInterval(() => {
      publishSyncMessage('ADMIN_PING', {}, { authSecret: authSecretRef.current })
    }, 2500)

    const pruneInterval = window.setInterval(() => {
      const cutoff = Date.now() - 9000
      setPlayersById((prev) => {
        let changed = false
        const next = {}
        Object.entries(prev).forEach(([id, info]) => {
          if (info.lastSeenAt >= cutoff) {
            next[id] = info
          } else {
            changed = true
          }
        })
        return changed ? next : prev
      })
    }, 2500)

    const unsubscribe = subscribeSyncMessages({
      onStatusChange: setCloudSyncStatus,
      onConnect: () => {
        publishSyncMessage('ADMIN_PING', {}, { authSecret: authSecretRef.current })
      },
      onMessage: (event) => {
        if (event.type === 'PLAYER_STATE' && event.payload?.playerId) {
          const p = event.payload
          setPlayersById((prev) => ({
            ...prev,
            [p.playerId]: {
              ...p,
              lastSeenAt: Date.now(),
            },
          }))
        } else if (event.type === 'PLAYER_LEAVE' && event.payload?.playerId) {
          const leavingId = event.payload.playerId
          setPlayersById((prev) => {
            if (!prev[leavingId]) return prev
            const next = { ...prev }
            delete next[leavingId]
            return next
          })
        }
      },
    })

    return () => {
      active = false
      window.clearInterval(pingInterval)
      window.clearInterval(pruneInterval)
      unsubscribe()
    }
  }, [sessionRole])

  // Global keyboard sequence detector for "bad" and "mistletoe" (outside inputs).
  useEffect(() => {
    if (sessionRole === 'login' || showUnlockModal) return undefined
    if (sessionRole === 'player' && stageView === 'stage1') return undefined

    const dispatchKeywordInterrupt = (syncType, triggerLocal) => {
      if (sessionRole === 'admin') {
        if (activeSelectedTarget === 'all') {
          triggerLocal()
        }
        publishSyncMessage(
          syncType,
          {},
          { targetPlayerId: activeSelectedTarget, authSecret: authSecretRef.current },
        )
      } else {
        triggerLocal()
      }
    }

    const handleKeywordSequence = (event) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      const targetTag = event.target?.tagName
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA') {
        badBufferRef.current = ''
        mistletoeBufferRef.current = ''
        return
      }

      if (event.key.length !== 1) return
      const lowerKey = event.key.toLowerCase()
      const nextBadBuffer = (badBufferRef.current + lowerKey).slice(-3)
      badBufferRef.current = nextBadBuffer
      if (nextBadBuffer === 'bad') {
        badBufferRef.current = ''
        dispatchKeywordInterrupt('TRIGGER_BAD', triggerBadSequence)
      }

      if (/[a-z0-9]/.test(lowerKey)) {
        const nextMistletoeBuffer = (mistletoeBufferRef.current + lowerKey).slice(-9)
        mistletoeBufferRef.current = nextMistletoeBuffer
        if (nextMistletoeBuffer === 'mistletoe') {
          mistletoeBufferRef.current = ''
          dispatchKeywordInterrupt('TRIGGER_MISTLETOE', triggerMistletoeSequence)
        }
      }
    }

    window.addEventListener('keydown', handleKeywordSequence)
    return () => window.removeEventListener('keydown', handleKeywordSequence)
  }, [
    sessionRole,
    showUnlockModal,
    stageView,
    activeSelectedTarget,
    triggerBadSequence,
    triggerMistletoeSequence,
  ])

  // Admin View Stage 1 keyboard shortcuts (c/b/e/s for correct, 1/2/3/4 for wrong).
  useEffect(() => {
    if (sessionRole !== 'admin') return undefined
    if (effectiveAdminStage !== 'stage1') return undefined

    const handleAdminKeys = (event) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      const targetTag = event.target?.tagName
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA') return

      const pressed = event.key.toLowerCase()
      const action = KEY_TO_SLOT_ACTION[pressed]
      if (!action) return

      if (activeSelectedTarget === 'all' && players.length === 0) {
        applyKeyholeAction(action.slotId, action.isCorrect)
      } else if (!adminAudioMuted) {
        if (action.isCorrect) {
          playSlotCorrectSound(action.slotId)
        } else {
          playWrongKeySound()
        }
      }

      publishSyncMessage('KEYHOLE_ACTION', action, {
        targetPlayerId: activeSelectedTarget,
        authSecret: authSecretRef.current,
      })
    }

    window.addEventListener('keydown', handleAdminKeys)
    return () => window.removeEventListener('keydown', handleAdminKeys)
  }, [
    sessionRole,
    effectiveAdminStage,
    activeSelectedTarget,
    players.length,
    adminAudioMuted,
    applyKeyholeAction,
  ])

  // Update browser tab title by role and stage: 消失的圣诞节 only appears in Stage 1.
  useEffect(() => {
    if (sessionRole === 'login') {
      document.title = '系统登录 | 12月26日'
    } else if (sessionRole === 'admin') {
      document.title = '管理员控制台 | 12月26日'
    } else if (stageView === 'stage1') {
      document.title = '消失的圣诞节 | 12月26日'
    } else if (stageView === 'loading-to-2' || stageView === 'stage2') {
      document.title = '编码终端 | 12月26日'
    } else {
      document.title = '圣诞节已恢复 | 12月25日'
    }
  }, [sessionRole, stageView])

  // Focus Stage 2 input upon entry (when unlock modal isn't covering it).
  useEffect(() => {
    if (sessionRole === 'player' && !showUnlockModal && stageView === 'stage2') {
      inputRef.current?.focus()
    }
  }, [sessionRole, showUnlockModal, stageView])

  // Handle inter-stage loading transitions.
  useEffect(() => {
    if (sessionRole === 'login') return undefined

    if (stageView === 'loading-to-2') {
      const timer = window.setTimeout(() => {
        attemptsRef.current = 0
        mistletoeTypedRef.current = false
        setAttempts(0)
        setStage2Error('')
        setPassword('')
        stageViewRef.current = 'stage2'
        setStageView('stage2')
      }, 2100)
      return () => window.clearTimeout(timer)
    }
    if (stageView === 'loading-to-3') {
      const timer = window.setTimeout(() => {
        if (shouldPlayLocalAudio(sessionRole, adminAudioMuted)) {
          startVictoryAudio()
        }
        stageViewRef.current = 'stage3'
        setStageView('stage3')
      }, 2200)
      return () => window.clearTimeout(timer)
    }
    return undefined
  }, [sessionRole, stageView, adminAudioMuted, shouldPlayLocalAudio])

  // Cleanup active timers on unmount.
  useEffect(() => {
    return () => {
      if (wrongTimerRef.current) window.clearTimeout(wrongTimerRef.current)
      if (stageTimerRef.current) window.clearTimeout(stageTimerRef.current)
    }
  }, [])

  const handleLoginAdmin = (secret) => {
    authSecretRef.current = secret || 'admin99'
    exitFullscreenSafe()
    setSessionRole('admin')
    syncAudioForStage(stageView, 'admin', adminAudioMuted)
  }

  const handleLoginPlayer = (secret) => {
    authSecretRef.current = secret || 'succs13'
    requestFullscreenSafe()
    setPlayerJoinedAt(Date.now())
    setPlayerLockPhase('locked')
    setShowUnlockModal(false)
    setSessionRole('player')
    syncAudioForStage(stageView, 'player', adminAudioMuted)
  }

  const handleUnlockPlayer = () => {
    authSecretRef.current = ''
    setShowUnlockModal(false)
    setPlayerLockPhase('unlocked')
    exitFullscreenSafe()
  }

  const handleCancelUnlock = () => {
    setShowUnlockModal(false)
    requestFullscreenSafe()
  }

  const handleAdminTriggerKeyhole = (slotId, isCorrect, overrideTarget) => {
    const target = overrideTarget ?? activeSelectedTarget
    if (target === 'all' && players.length === 0) {
      applyKeyholeAction(slotId, isCorrect)
    } else if (!adminAudioMuted) {
      if (isCorrect) {
        playSlotCorrectSound(slotId)
      } else {
        playWrongKeySound()
      }
    }
    publishSyncMessage(
      'KEYHOLE_ACTION',
      { slotId, isCorrect },
      { targetPlayerId: target, authSecret: authSecretRef.current },
    )
  }

  const handleAdminSetStage = (targetView, overrideTarget) => {
    const target = overrideTarget ?? activeSelectedTarget
    if (target === 'all') {
      applySetStage(targetView)
    }
    publishSyncMessage(
      'SET_STAGE',
      { targetView },
      { targetPlayerId: target, authSecret: authSecretRef.current },
    )
  }

  const handleAdminTriggerBad = (overrideTarget) => {
    const target = overrideTarget ?? activeSelectedTarget
    if (target === 'all') {
      triggerBadSequence()
    }
    publishSyncMessage(
      'TRIGGER_BAD',
      {},
      { targetPlayerId: target, authSecret: authSecretRef.current },
    )
  }

  const handleAdminSyncCodingInput = (value, overrideTarget) => {
    const target = overrideTarget ?? activeSelectedTarget
    if (target === 'all') {
      updateStage2Password(value)
    }
    publishSyncMessage(
      'SYNC_CODING_INPUT',
      { value },
      { targetPlayerId: target, authSecret: authSecretRef.current },
    )
  }

  const handleAdminSubmitCoding = (code, overrideTarget) => {
    const target = overrideTarget ?? activeSelectedTarget
    if (target === 'all') {
      applyCodingSubmission(code)
    }
    publishSyncMessage(
      'SYNC_CODING_SUBMIT',
      { code },
      { targetPlayerId: target, authSecret: authSecretRef.current },
    )
  }

  const handleAdminSetPlayerLock = (targetPlayerId, lockPhase) => {
    publishSyncMessage(
      'SET_LOCK_STATE',
      { lockPhase },
      { targetPlayerId, authSecret: authSecretRef.current },
    )
  }

  const handleSubmitStage2 = (event) => {
    event.preventDefault()
    if (showUnlockModal) return
    syncAudioForStage(stageView, sessionRole, adminAudioMuted)
    applyCodingSubmission(password)
  }

  return (
    <div
      className={`scene ${isGreenTheme ? 'scene-unlocked' : 'scene-locked'} ${isPlayerLocked ? 'is-session-locked' : ''
        }`}
      onContextMenu={(e) => {
        if (isPlayerLocked) e.preventDefault()
      }}
      onDragStart={(e) => {
        if (isPlayerLocked) e.preventDefault()
      }}
    >
      <CodingMatrix theme={isGreenTheme ? 'green' : 'red'} />
      <div className="vignette" aria-hidden="true" />
      <div className="scanlines" aria-hidden="true" />

      {sessionRole === 'player' && playerLockPhase === 'unlocked' && (
        <div className="admin-unlocked-banner" role="status">
          已解锁 — 刷新网页即可重新开始
        </div>
      )}

      <div className={`status-pill ${isGreenTheme ? 'unlocked' : ''}`} role="status">
        <span className={`status-dot ${isGreenTheme ? 'unlocked' : ''}`} aria-hidden="true" />
        <span>
          {sessionRole === 'login'
            ? '系统登录'
            : sessionRole === 'admin'
              ? `管理员模式 • 在线玩家 ${players.length}`
              : currentDateLabel}
        </span>
      </div>

      {sessionRole === 'login' && (
        <AdminLockGate
          mode="login"
          onLoginAdmin={handleLoginAdmin}
          onLoginPlayer={handleLoginPlayer}
        />
      )}

      {sessionRole === 'admin' && (
        <AdminConsole
          players={players}
          cloudSyncStatus={cloudSyncStatus}
          selectedTarget={activeSelectedTarget}
          onSelectTarget={setSelectedTarget}
          stageView={stageView}
          correctKeys={correctKeys}
          wrongLitId={wrongLitId}
          stage1Status={stage1Status}
          password={password}
          attempts={attempts}
          maxAttempts={MAX_STAGE2_ATTEMPTS}
          stage2Error={stage2Error}
          adminAudioMuted={adminAudioMuted}
          onToggleAdminAudio={() => setAdminAudioMuted((prev) => !prev)}
          onTriggerKeyhole={handleAdminTriggerKeyhole}
          onSetStage={handleAdminSetStage}
          onTriggerBad={handleAdminTriggerBad}
          onSyncCodingInput={handleAdminSyncCodingInput}
          onSubmitCoding={handleAdminSubmitCoding}
          onSetPlayerLock={handleAdminSetPlayerLock}
        />
      )}

      {sessionRole === 'player' && stageView === 'stage1' && (
        <main
          className={`gate-card ${stage1Status?.type === 'wrong' ? 'has-error' : ''} ${isShaking ? 'shake' : ''
            }`}
          onAnimationEnd={() => setIsShaking(false)}
        >
          <span className="corner corner-tl" aria-hidden="true" />
          <span className="corner corner-tr" aria-hidden="true" />
          <span className="corner corner-bl" aria-hidden="true" />
          <span className="corner corner-br" aria-hidden="true" />

          <h1 className="title">
            消失的<em>圣诞节</em>
          </h1>

          <KeyholeRow correctLit={correctKeys} wrongLitId={wrongLitId} />

          <div className="stage1-status-bar">
            <span className="stage-progress">第 1 阶段 • {correctCount}/4</span>
            {stage1Status && (
              <span
                className={`stage1-feedback ${stage1Status.type === 'wrong' ? 'is-wrong' : 'is-correct'
                  }`}
                role="status"
              >
                {stage1Status.text}
              </span>
            )}
          </div>
        </main>
      )}

      {sessionRole === 'player' &&
        (stageView === 'loading-to-2' || stageView === 'loading-to-3') && (
          <StageLoader targetStage={stageView === 'loading-to-2' ? 2 : 3} />
        )}

      {sessionRole === 'player' && stageView === 'stage2' && (
        <main
          className={`gate-card stage2-card ${stage2Error ? 'has-error' : ''} ${isShaking ? 'shake' : ''
            }`}
          onAnimationEnd={() => setIsShaking(false)}
        >
          <span className="corner corner-tl" aria-hidden="true" />
          <span className="corner corner-tr" aria-hidden="true" />
          <span className="corner corner-bl" aria-hidden="true" />
          <span className="corner corner-br" aria-hidden="true" />

          <form className="gate-form" onSubmit={handleSubmitStage2} autoComplete="off" noValidate>
            <div className="field-label">
              <label htmlFor="passcode-input">输入编码</label>
              <span className="attempt-badge">
                尝试：{attempts}/{MAX_STAGE2_ATTEMPTS}
              </span>
            </div>

            <div className="input-row">
              <span className="input-icon">
                <LockIcon />
              </span>
              <input
                ref={inputRef}
                id="passcode-input"
                name="stage2_puzzle_code"
                className={`password-input ${stage2Error ? 'input-error' : ''}`}
                type={showPassword ? 'text' : 'password'}
                value={password}
                disabled={attempts >= MAX_STAGE2_ATTEMPTS}
                onChange={(e) => updateStage2Password(e.target.value)}
                placeholder="输入编码..."
                autoFocus
                autoComplete="new-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                data-form-type="other"
                aria-invalid={Boolean(stage2Error)}
              />
              <button
                type="button"
                className="toggle-visibility"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? '隐藏编码' : '显示编码'}
              >
                <EyeIcon visible={showPassword} />
              </button>
            </div>

            <button
              type="submit"
              className="submit-btn"
              disabled={attempts >= MAX_STAGE2_ATTEMPTS}
            >
              提交编码
            </button>

            {stage2Error && (
              <p className="minimal-error" role="alert">
                {stage2Error}
              </p>
            )}
          </form>
        </main>
      )}

      {sessionRole === 'player' && stageView === 'stage3' && (
        <main className="gate-card wide unlocked-card victory-card">
          <div className="victory-aura" aria-hidden="true" />
          <div className="sparks-burst" aria-hidden="true">
            {CELEBRATION_SPARKS.map((spark) => (
              <span
                key={spark.id}
                className="celebration-spark"
                style={{
                  '--tx': spark.tx,
                  '--ty': spark.ty,
                  '--delay': spark.delay,
                  width: `${spark.size}px`,
                  height: `${spark.size}px`,
                  backgroundColor: spark.color,
                  boxShadow: `0 0 12px ${spark.color}`,
                }}
              />
            ))}
          </div>

          <span className="corner corner-tl" aria-hidden="true" />
          <span className="corner corner-tr" aria-hidden="true" />
          <span className="corner corner-bl" aria-hidden="true" />
          <span className="corner corner-br" aria-hidden="true" />

          <div className="date-transition" aria-label="日期已从12月26日恢复至12月25日">
            <span className="date-old">12月26日</span>
            <span className="date-arrow" aria-hidden="true">→</span>
            <span className="date-restored">12月25日</span>
          </div>

          <div className="victory-banner">
            <h1 className="victory-headline">你已成功恢复圣诞节</h1>
          </div>

          <div className="unlocked-actions">
            <span className="clearance-meta">12月25日</span>
          </div>
        </main>
      )}

      {isPlayerLocked && showUnlockModal && (
        <AdminLockGate
          mode="unlock"
          onUnlockPlayer={handleUnlockPlayer}
          onCancel={handleCancelUnlock}
        />
      )}
    </div>
  )
}

export default App
