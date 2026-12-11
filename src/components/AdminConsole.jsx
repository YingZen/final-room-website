import { useState } from 'react'
import { KEYHOLE_SLOTS } from '../constants/keyholes'
import KeyholeRow from './KeyholeRow'

const STAGE_LABELS = {
  stage1: '第 1 阶段 • 钥匙孔',
  'loading-to-2': '加载中 → 第 2 阶段',
  stage2: '第 2 阶段 • 输入编码',
  'loading-to-3': '加载中 → 第 3 阶段',
  stage3: '第 3 阶段 • 已恢复圣诞节',
}

const KEY_HINTS = {
  core: { ok: 'C', bad: '1' },
  bell: { ok: 'B', bad: '2' },
  energy: { ok: 'E', bad: '3' },
  santa: { ok: 'S', bad: '4' },
}

function getAudioLabel(player) {
  if (player.isBadActive) return 'Bad.mp3 播放中'
  if (player.stageView === 'stage3') return 'Victory_audio.mp3'
  return 'Loop 1 + Loop 2'
}

/**
 * Full unrestricted Admin Control Console showing all connected players individually
 * with real-time mirrored stage, keyhole, live typing, and audio state.
 */
function AdminConsole({
  players,
  cloudSyncStatus,
  selectedTarget,
  onSelectTarget,
  stageView,
  correctKeys,
  wrongLitId,
  stage1Status,
  password,
  attempts,
  maxAttempts = 3,
  stage2Error,
  adminAudioMuted,
  onToggleAdminAudio,
  onTriggerKeyhole,
  onSetStage,
  onTriggerBad,
  onSyncCodingInput,
  onSubmitCoding,
  onSetPlayerLock,
}) {
  const [remoteCoding, setRemoteCoding] = useState('')

  const selectedIndex = players.findIndex((p) => p.playerId === selectedTarget)
  const selectedPlayer = selectedIndex >= 0 ? players[selectedIndex] : null
  // When in "all" mode and players are online, mirror the first active player so Admin always stays in sync.
  const mirroredPlayer = selectedPlayer || (players.length > 0 ? players[0] : null)

  const activeStageView = mirroredPlayer ? mirroredPlayer.stageView : stageView
  const activeCorrectKeys = mirroredPlayer ? mirroredPlayer.correctKeys : correctKeys
  const activeWrongLitId = mirroredPlayer ? mirroredPlayer.wrongLitId : wrongLitId
  const activeStage1Status = mirroredPlayer ? mirroredPlayer.stage1Status : stage1Status
  const activePlayerPassword = mirroredPlayer ? mirroredPlayer.password || '' : password
  const activeAttempts = mirroredPlayer ? mirroredPlayer.attempts : attempts
  const activeStage2Error = mirroredPlayer ? mirroredPlayer.stage2Error : stage2Error

  const targetLabel = selectedPlayer
    ? `玩家 ${selectedIndex + 1} (${selectedPlayer.playerId})`
    : '全部玩家（广播）'

  const handleRemoteInputChange = (e) => {
    const val = e.target.value
    setRemoteCoding(val)
    onSyncCodingInput(val)
  }

  const handleCodingFormSubmit = (event) => {
    event.preventDefault()
    const codeToSend = remoteCoding.trim() ? remoteCoding : activePlayerPassword
    if (!codeToSend.trim()) return
    onSubmitCoding(codeToSend)
    setRemoteCoding('')
  }

  return (
    <main className="gate-card wide admin-console-card">
      <span className="corner corner-tl" aria-hidden="true" />
      <span className="corner corner-tr" aria-hidden="true" />
      <span className="corner corner-bl" aria-hidden="true" />
      <span className="corner corner-br" aria-hidden="true" />

      <div className="admin-console-header">
        <div>
          <span className="admin-role-badge">
            管理员控制台 •{' '}
            {cloudSyncStatus === 'connected'
              ? 'Supabase Realtime 已连接'
              : cloudSyncStatus === 'local-only'
                ? '仅本地模式（未配置环境变量）'
                : 'Supabase Realtime 连接中...'}
          </span>
          <h1 className="admin-console-title">中控管理面板</h1>
        </div>
        <button
          type="button"
          className={`admin-mute-btn ${adminAudioMuted ? 'is-muted' : ''}`}
          onClick={onToggleAdminAudio}
        >
          {adminAudioMuted ? '本机声音：已静音' : '本机声音：开启'}
        </button>
      </div>

      {/* Individual Players Roster */}
      <section className="admin-section">
        <div className="admin-section-head">
          <h2>在线玩家列表（{players.length}）</h2>
          <div className="admin-target-row">
            <span className="admin-target-badge">当前控制：{targetLabel}</span>
            <button
              type="button"
              className={`admin-mini-btn ${selectedTarget === 'all' ? 'is-selected' : ''}`}
              onClick={() => onSelectTarget('all')}
            >
              全部玩家
            </button>
          </div>
        </div>

        {players.length === 0 ? (
          <p className="admin-empty-players">
            暂无在线玩家。请在任意浏览器标签页或设备打开本网站并输入 <code>succs13</code> 进入玩家视图，系统将自动发现并完全同步。
          </p>
        ) : (
          <div className="player-roster-grid">
            {players.map((player, index) => {
              const isSelected = selectedTarget === player.playerId
              const isLocked = player.playerLockPhase === 'locked'
              const doneKeysCount = KEYHOLE_SLOTS.filter(
                (slot) => Boolean(player.correctKeys?.[slot.id]),
              ).length

              return (
                <div
                  key={player.playerId}
                  className={`player-card ${isSelected ? 'is-selected' : ''}`}
                >
                  <button
                    type="button"
                    className="player-card-select"
                    onClick={() => onSelectTarget(player.playerId)}
                  >
                    <div className="player-card-top">
                      <span className="player-card-name">
                        玩家 {index + 1} <small>({player.playerId})</small>
                      </span>
                      <span className={`player-lock-tag ${isLocked ? 'is-locked' : 'is-unlocked'}`}>
                        {isLocked ? '锁定中' : '已解锁'}
                      </span>
                    </div>

                    <div className="player-card-stage">
                      {STAGE_LABELS[player.stageView] || player.stageView}
                    </div>

                    <div className="player-card-audio">{getAudioLabel(player)}</div>

                    <div className="player-card-metrics">
                      <span className="player-mini-dots">
                        {KEYHOLE_SLOTS.map((slot) => (
                          <span
                            key={slot.id}
                            className={`mini-dot ${
                              player.correctKeys?.[slot.id] ? 'is-done' : ''
                            }`}
                            title={slot.label}
                          >
                            {slot.label[0]}
                          </span>
                        ))}
                        <small>{doneKeysCount}/4</small>
                      </span>
                      <span className="player-attempts">尝试：{player.attempts}/{maxAttempts}</span>
                    </div>
                  </button>

                  <div className="player-card-quick-actions">
                    <button
                      type="button"
                      className="admin-mini-btn"
                      onClick={() => onSetStage('stage1', player.playerId)}
                    >
                      重置第1阶段
                    </button>
                    <button
                      type="button"
                      className="admin-mini-btn is-danger"
                      onClick={() => onTriggerBad(player.playerId)}
                    >
                      Bad
                    </button>
                    <button
                      type="button"
                      className="admin-mini-btn"
                      onClick={() =>
                        onSetPlayerLock(player.playerId, isLocked ? 'unlocked' : 'locked')
                      }
                    >
                      {isLocked ? '解锁' : '重锁'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      <div className="admin-status-strip">
        <span>
          当前同步画面：
          {selectedPlayer
            ? `玩家 ${selectedIndex + 1}`
            : players.length > 0
              ? '玩家 1（自动镜像）'
              : '全局视图'}{' '}
          • {STAGE_LABELS[activeStageView] || activeStageView}
        </span>
        <span>
          日期：
          {activeStageView === 'loading-to-3' || activeStageView === 'stage3'
            ? '12月25日'
            : '12月26日'}
        </span>
      </div>

      <section className="admin-section">
        <div className="admin-section-head">
          <h2>第 1 阶段控制 → {targetLabel}（键盘 C/B/E/S 与 1/2/3/4）</h2>
          {activeStage1Status && (
            <span
              className={`stage1-feedback ${
                activeStage1Status.type === 'wrong' ? 'is-wrong' : 'is-correct'
              }`}
            >
              {activeStage1Status.text}
            </span>
          )}
        </div>

        <KeyholeRow correctLit={activeCorrectKeys} wrongLitId={activeWrongLitId} />

        <div className="admin-keyhole-controls">
          {KEYHOLE_SLOTS.map((slot) => {
            const keys = KEY_HINTS[slot.id]
            const isLit = Boolean(activeCorrectKeys?.[slot.id])
            return (
              <div key={slot.id} className="admin-keyhole-group">
                <span className="admin-slot-name">{slot.label}</span>
                <button
                  type="button"
                  className={`admin-ctrl-btn is-green ${isLit ? 'is-active' : ''}`}
                  onClick={() => onTriggerKeyhole(slot.id, true)}
                >
                  [{keys.ok}] 正确
                </button>
                <button
                  type="button"
                  className="admin-ctrl-btn is-red"
                  onClick={() => onTriggerKeyhole(slot.id, false)}
                >
                  [{keys.bad}] 错误
                </button>
              </div>
            )
          })}
        </div>
      </section>

      <section className="admin-section">
        <div className="admin-section-head">
          <h2>阶段跳转控制 → {targetLabel}</h2>
        </div>
        <div className="admin-stage-grid">
          <button
            type="button"
            className="admin-action-btn"
            onClick={() => onSetStage('stage1')}
          >
            重置至第 1 阶段
          </button>
          <button
            type="button"
            className="admin-action-btn"
            onClick={() => onSetStage('loading-to-2')}
          >
            加载 → 第 2 阶段
          </button>
          <button
            type="button"
            className="admin-action-btn"
            onClick={() => onSetStage('stage2')}
          >
            直接进入第 2 阶段
          </button>
          <button
            type="button"
            className="admin-action-btn is-victory"
            onClick={() => onSetStage('loading-to-3')}
          >
            加载 → 第 3 阶段
          </button>
          <button
            type="button"
            className="admin-action-btn is-victory"
            onClick={() => onSetStage('stage3')}
          >
            直接进入第 3 阶段
          </button>
          <button
            type="button"
            className="admin-action-btn is-danger"
            onClick={() => onTriggerBad()}
          >
            触发 Bad.mp3
          </button>
        </div>
      </section>

      <section className="admin-section">
        <div className="admin-section-head">
          <h2>第 2 阶段编码同步 → {targetLabel}</h2>
          <span className="admin-meta-text">
            玩家实时输入：<code>{activePlayerPassword || '（空）'}</code> • 尝试：{activeAttempts}/{maxAttempts}
          </span>
        </div>
        <form className="admin-coding-form" onSubmit={handleCodingFormSubmit}>
          <input
            type="text"
            className="password-input admin-remote-input"
            value={remoteCoding}
            onChange={handleRemoteInputChange}
            placeholder="实时输入或远程发送编码到玩家端..."
            autoComplete="off"
          />
          <button type="submit" className="admin-action-btn is-primary">
            提交编码
          </button>
        </form>
        <div className="admin-preset-row">
          <button
            type="button"
            className="admin-mini-btn"
            onClick={() => onSubmitCoding('milkandcookies')}
          >
            一键通过（milkandcookies）
          </button>
          <button
            type="button"
            className="admin-mini-btn is-danger"
            onClick={() => onSubmitCoding('bad')}
          >
            发送关键词 bad
          </button>
        </div>
        {activeStage2Error && <p className="minimal-error">{activeStage2Error}</p>}
      </section>
    </main>
  )
}

export default AdminConsole
