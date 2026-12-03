import { useEffect, useRef, useState } from 'react'

const ADMIN_PASSCODE = 'admin99'
const PLAYER_EXIT_PASSCODE = 'succs13'

function ShieldLockIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2.5 4.5 5.8v5.7c0 5 3.2 9.4 7.5 10.5 4.3-1.1 7.5-5.5 7.5-10.5V5.8L12 2.5Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <rect x="9" y="11" width="6" height="5" rx="1" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10.2 11V9.5a1.8 1.8 0 1 1 3.6 0V11" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  )
}

/**
 * Dual-purpose password gate:
 * - mode="login": accepts `admin99` (Admin View) or `succs13` (Player View)
 * - mode="unlock": accepts `succs13` to exit Player View lockscreen
 */
function AdminLockGate({
  mode = 'login', // 'login' | 'unlock'
  onLoginAdmin,
  onLoginPlayer,
  onUnlockPlayer,
  onCancel,
}) {
  const [passInput, setPassInput] = useState('')
  const [error, setError] = useState('')
  const [isShaking, setIsShaking] = useState(false)
  const inputRef = useRef(null)

  const isUnlockMode = mode === 'unlock'

  useEffect(() => {
    inputRef.current?.focus()
  }, [mode])

  const triggerShake = () => {
    setIsShaking(false)
    requestAnimationFrame(() => {
      setIsShaking(true)
    })
  }

  const handleSubmit = (event) => {
    event.preventDefault()

    if (isUnlockMode) {
      if (passInput === PLAYER_EXIT_PASSCODE) {
        setError('')
        setPassInput('')
        onUnlockPlayer?.()
        return
      }
      setError('退出密码错误，请重试。')
      triggerShake()
      inputRef.current?.focus()
      return
    }

    if (passInput === ADMIN_PASSCODE) {
      const secret = passInput
      setError('')
      setPassInput('')
      onLoginAdmin?.(secret)
      return
    }

    if (passInput === PLAYER_EXIT_PASSCODE) {
      const secret = passInput
      setError('')
      setPassInput('')
      onLoginPlayer?.(secret)
      return
    }

    setError('密码错误，请重试。')
    triggerShake()
    inputRef.current?.focus()
  }

  return (
    <div className={isUnlockMode ? 'admin-modal-backdrop' : 'admin-setup-wrap'}>
      <section
        className={`gate-card admin-card ${error ? 'has-error' : ''} ${isShaking ? 'shake' : ''}`}
        role={isUnlockMode ? 'dialog' : 'region'}
        aria-modal={isUnlockMode ? 'true' : undefined}
        aria-label={isUnlockMode ? '退出玩家锁定画面' : '系统登录验证'}
        onAnimationEnd={() => setIsShaking(false)}
      >
        <span className="corner corner-tl" aria-hidden="true" />
        <span className="corner corner-tr" aria-hidden="true" />
        <span className="corner corner-bl" aria-hidden="true" />
        <span className="corner corner-br" aria-hidden="true" />

        <div className="admin-icon-badge" aria-hidden="true">
          <ShieldLockIcon />
        </div>

        <h1 className="admin-title">
          {isUnlockMode ? '退出玩家锁定' : '系统访问验证'}
        </h1>
        <p className="admin-subtitle">
          {isUnlockMode
            ? '请输入玩家退出密码以解除锁定画面。'
            : '请输入密码以进入管理员视图或玩家视图。'}
        </p>

        <form className="gate-form" onSubmit={handleSubmit} noValidate>
          <div className="input-row">
            <input
              ref={inputRef}
              type="password"
              className={`password-input admin-password-input ${error ? 'input-error' : ''}`}
              value={passInput}
              onChange={(e) => setPassInput(e.target.value)}
              placeholder="请输入密码..."
              autoFocus
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-label="访问密码"
            />
          </div>

          <button type="submit" className="submit-btn">
            {isUnlockMode ? '确认退出' : '进入系统'}
          </button>

          {isUnlockMode && onCancel && (
            <button type="button" className="admin-cancel-btn" onClick={onCancel}>
              返回锁定画面
            </button>
          )}

          {error && (
            <p className="minimal-error" role="alert">
              {error}
            </p>
          )}
        </form>
      </section>
    </div>
  )
}

export default AdminLockGate
