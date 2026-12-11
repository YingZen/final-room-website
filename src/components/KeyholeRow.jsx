import { KEYHOLE_SLOTS } from '../constants/keyholes'
import SymbolIcon from './SymbolIcon'

/**
 * Displays the four keyholes in order:
 * 星核 (snowflake/blue), 灵铃 (bell/green), 源力 (lightning/yellow), 圣诞 (star/red).
 * Lighting states:
 * - correctLit[id] -> bright noticeable green illumination
 * - wrongLitId === id -> bright noticeable red illumination + shake
 */
function KeyholeRow({ correctLit = {}, wrongLitId = null }) {
  return (
    <div
      className="keyhole-row"
      role="group"
      aria-label={`四个钥匙孔：${KEYHOLE_SLOTS.map((slot) => slot.label).join('、')}`}
    >
      {KEYHOLE_SLOTS.map((slot) => {
        const isCorrect = Boolean(correctLit[slot.id])
        const isWrong = wrongLitId === slot.id

        return (
          <div
            key={slot.id}
            className={`keyhole-slot ${slot.themeClass} ${
              isCorrect ? 'is-correct-lit' : ''
            } ${isWrong ? 'is-wrong-lit' : ''}`}
            aria-label={
              isCorrect
                ? `${slot.label} 钥匙孔，已激活`
                : isWrong
                  ? `${slot.label} 钥匙孔，错误输入`
                  : `${slot.label} 钥匙孔，等待激活`
            }
          >
            <div className="keyhole-plate">
              <div className="keyhole-silhouette" aria-hidden="true">
                <span className="keyhole-head" />
                <span className="keyhole-stem" />
              </div>
              <div className="keyhole-icon-badge">
                <SymbolIcon icon={slot.icon} />
              </div>
              {isCorrect && (
                <span className="inserted-ring" aria-hidden="true">
                  ✓
                </span>
              )}
            </div>
            <span className="keyhole-caption">{slot.label}</span>
          </div>
        )
      })}
    </div>
  )
}

export default KeyholeRow
