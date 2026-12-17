import { memo, type Ref } from 'react'
import type { Appearance } from '../engine/config'

export function arrowPath({ shaft, headWidth, headLength }: Appearance) {
  const w = headWidth,
    s = shaft,
    h = 2 * headLength
  return `M0 -100 L${w} ${h - 100} H${s} V${100 - h} H${w} L0 100 L${-w} ${100 - h} H${-s} V${h - 100} H${-w} Z`
}

export const Arrow = memo(function Arrow({
  cfg,
  angle,
  arrowRef,
}: {
  cfg: Appearance
  angle: number
  arrowRef?: Ref<SVGSVGElement>
}) {
  return (
    <svg
      className="arrow"
      viewBox="-100 -100 200 200"
      ref={arrowRef}
      aria-hidden="true"
      style={{ width: `min(${cfg.length}cqw, ${cfg.length}cqh)`, transform: `rotate(${angle}deg)` }}
    >
      <path d={arrowPath(cfg)} fill={cfg.ink} />
    </svg>
  )
})
