const LOADER_CONTENT = {
  2: {
    badge: '阶段切换 • 1 → 2',
    title: '正在加载编码终端…',
    detail: '四个钥匙孔已全部激活，正在进入第 2 阶段。',
    tone: 'red',
  },
  3: {
    badge: '阶段切换 • 2 → 3',
    title: '正在恢复圣诞节…',
    detail: '编码验证通过，正在进入第 3 阶段并修复 12月25日 时间线。',
    tone: 'green',
  },
}

/**
 * Inter-stage loading card whose message adapts to the target stage (2 or 3).
 */
function StageLoader({ targetStage }) {
  const copy = LOADER_CONTENT[targetStage] || LOADER_CONTENT[2]

  return (
    <main
      className={`gate-card loader-card ${copy.tone === 'green' ? 'loader-green' : 'loader-red'}`}
      aria-live="polite"
    >
      <span className="corner corner-tl" aria-hidden="true" />
      <span className="corner corner-tr" aria-hidden="true" />
      <span className="corner corner-bl" aria-hidden="true" />
      <span className="corner corner-br" aria-hidden="true" />

      <div className="loader-ring-wrap" aria-hidden="true">
        <div className="loader-ring" />
        <div className="loader-ring-inner" />
      </div>

      <span className="loader-badge">{copy.badge}</span>
      <h1 className="loader-title">{copy.title}</h1>
      <p className="loader-detail">{copy.detail}</p>

      <div className="loader-bar-track" aria-hidden="true">
        <div className="loader-bar-fill" />
      </div>
    </main>
  )
}

export default StageLoader
