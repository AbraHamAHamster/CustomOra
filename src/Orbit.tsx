import { memo, useEffect, useRef } from 'react'

// Split each orbital path at its tangent points to pass behind the coin.
function Trails({ front = false }: { front?: boolean }) {
  const name = front ? 'near' : 'far'
  const shape = (x: number, y: number) =>
    'M' + -x + ' 0 A ' + x + ' ' + y + ' 0 0 ' + (front ? 0 : 1) + ' ' + x + ' 0'
  return (
    <svg className="trails" viewBox="0 0 1020 680" fill="none">
      <defs>
        <linearGradient id={name + '-band'}>
          <stop stopColor="#ff500b" stopOpacity=".1" />
          <stop offset=".12" stopColor="#ff6915" stopOpacity=".82" />
          <stop offset=".32" stopColor="#ffb34c" />
          <stop offset=".56" stopColor="#ff6e18" />
          <stop offset=".74" stopColor="#ffc48f" />
          <stop offset=".88" stopColor="#ff7f26" />
          <stop offset="1" stopColor="#ed4713" stopOpacity=".22" />
        </linearGradient>
        <radialGradient id={name + '-spark'}>
          <stop stopColor="white" />
          <stop offset=".067" stopColor="#fff1c9" stopOpacity=".96" />
          <stop offset=".21" stopColor="#ff9a50" stopOpacity=".8" />
          <stop offset=".55" stopColor="#ff5b0b" stopOpacity=".25" />
          <stop offset="1" stopColor="#f40" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g transform="translate(515 336) rotate(-23)" stroke={'url(#' + name + '-band)'}>
        <path d={shape(484, 216)} opacity=".23" strokeWidth=".8" />
        <path d={shape(468, 204)} opacity=".4" strokeWidth=".6" strokeDasharray="2 5" />
        <path d={shape(413, 156)} opacity=".38" strokeWidth=".8" />
        <path d={shape(355, 133)} opacity=".18" strokeWidth=".9" />
        <path d={shape(384, 167)} opacity=".48" strokeWidth="1" />
        <path d={shape(436, 181)} opacity=".65" strokeWidth="1" />
        <path d={shape(426, 175)} opacity=".82" strokeWidth="1.65" className="hot-path" />
        <path
          d={shape(426, 175)}
          stroke="#ffe7b9"
          strokeWidth="2"
          pathLength={100}
          strokeLinecap="round"
          strokeDasharray="5 95"
          className={'light-run ' + name}
        />
        {Array.from({ length: 125 }, (_, i) => {
          const a = Math.PI * random(451 + i)
          const offset = (random(i + 50) - 0.5) * 54
          const x = Math.cos(a) * (425 + offset)
          const y = Math.sin(a) * (174 + offset * 0.48) * (front ? 1 : -1)
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={random(i + 32) * 1.2 + 0.25}
              fill="#ff893a"
              stroke="none"
              opacity={random(271 + i) * 0.8 + 0.1}
            />
          )
        })}
        {(front ? [0.88, 0.26] : [0.18, 0.7]).map((turn, i) => {
          const angle = Math.PI * turn
          const x = Math.cos(angle) * (i ? 484 : 426)
          const y = Math.sin(angle) * (i ? 216 : 175) * (front ? 1 : -1)
          return (
            <g key={turn} transform={'translate(' + x + ' ' + y + ')'} stroke="none">
              <circle r={i ? 22 : 37} className="twinkle" fill={'url(#' + name + '-spark)'} />
              <circle r={i ? 2.2 : 3.25} fill="#fff7de" />
            </g>
          )
        })}
      </g>
    </svg>
  )
}

function random(i: number) {
  const r = Math.sin(i * 437.8871) * 10253.43
  return r - Math.floor(r)
}

const Stars = memo(function Stars() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = canvas.current!
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.setTransform(2, 0, 0, 2, 0, 0)
    ctx.clearRect(0, 0, 1020, 680)
    for (let i = 0; i < 1800; i++) {
      const x = random(19 + i) * 1020,
        y = random(3860 + i) * 680
      const density = Math.max(0, 1 - Math.abs(650 - y - x * 0.59) / 240)
      const size = Math.pow(random(i + 89), 5)
      ctx.fillStyle =
        'rgba(255,' +
        (103 + Math.floor(107 * size)) +
        ',96,' +
        (0.12 + 0.8 * random(86 + i)) * (0.26 + density * 0.68) +
        ')'
      ctx.beginPath()
      ctx.arc(x, y, 0.22 + size * 1.25, 0, Math.PI * 2)
      ctx.fill()
    }
    for (let i = 0; i < 160; i++) {
      const x = random(i + 458) * 1020
      const y = 648 - x * 0.57 + 150 * (random(i + 489) - 0.5)
      ctx.lineWidth = random(i + 65) * 1.6 + 0.3
      ctx.strokeStyle = 'rgba(255,122,44,' + random(i + 16) * 0.65 + ')'
      ctx.beginPath()
      const length = random(i + 78) ** 2 * 10
      ctx.moveTo(x, y)
      ctx.lineTo(x + length, y - length * 0.55)
      ctx.stroke()
    }
  }, [])
  return <canvas className="stardust" ref={canvas} width={2040} height={1360} />
})

export const Orbit = memo(function Orbit() {
  const scene = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = scene.current!
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const pointer = (e: PointerEvent) => {
      if (media.matches || e.pointerType !== 'mouse') return
      el.style.setProperty('--dx', (e.clientX / window.innerWidth - 0.5) * 18 + 'px')
      el.style.setProperty('--dy', (e.clientY / window.innerHeight - 0.5) * 14 + 'px')
    }
    window.addEventListener('pointermove', pointer, { passive: true })
    return () => window.removeEventListener('pointermove', pointer)
  }, [])
  return (
    <div className="orbit" ref={scene} aria-hidden="true">
      <Stars />
      <Trails />
      <div className="token-plane">
        <img
          fetchPriority="high"
          width="1120"
          height="1120"
          alt=""
          src="/customora-token.webp"
          draggable={false}
        />
      </div>
      <Trails front />
    </div>
  )
})

// Contour lines behind each launchpad choice
export const Contours = memo(function Contours({ ray }: { ray: boolean }) {
  return (
    <svg
      className="contours"
      aria-hidden="true"
      viewBox="0 0 470 210"
      preserveAspectRatio="none"
      fill="none"
    >
      <defs>
        <linearGradient id={ray ? 'blue-lines' : 'red-lines'} x1="0" y1="0.75" x2="1" y2="0.5">
          <stop stopColor={ray ? '#6c39ff' : '#8f413f'} stopOpacity="0" />
          <stop offset=".45" stopColor={ray ? '#8864ff' : '#ff583c'} />
          <stop offset="1" stopColor={ray ? '#3ebdff' : '#ffab4e'} />
        </linearGradient>
      </defs>
      <g stroke={ray ? 'url(#blue-lines)' : 'url(#red-lines)'} strokeWidth=".9">
        {Array.from({ length: 53 }, (_, i) => {
          const t = i / 52
          const y1 = 185 + t * 86
          const path = ray
            ? 'M-15 ' +
              y1 +
              ' C170 ' +
              (85 + t * 162) +
              ' 200 ' +
              (310 - t * 135) +
              ' 320 ' +
              (130 + 75 * t) +
              ' S425 ' +
              (40 + 270 * t) +
              ' 508 ' +
              (60 + 95 * t)
            : 'M-10 ' +
              y1 +
              ' C120 ' +
              (243 - t * 180) +
              ' 200 ' +
              (55 + t * 274) +
              ' 319 ' +
              (131 + t * 58) +
              ' S396 ' +
              (15 + t * 192) +
              ' 520 ' +
              (39 + t * 92)
          return <path d={path} key={i} opacity={0.8 - 0.48 * t} />
        })}
      </g>
    </svg>
  )
})
