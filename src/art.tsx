import { useEffect, useRef, useId } from 'react'
import type { Shape } from './model'

export function Solana() {
  const id = useId()
  return (
    <svg viewBox="0 0 30 24" width="18" height="16" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="80%" y1="-5%" x2="20%" y2="105%">
          <stop stopColor="#00ffa3" />
          <stop offset="1" stopColor="#ac41ff" />
        </linearGradient>
      </defs>
      <path fill={'url(#' + id + ')'} d="M5 1h24l-5 5H0zM0 9.5h24l5 5H5zM5 18h24l-5 5H0z" />
    </svg>
  )
}

export function TinyGraph({ type }: { type: Shape }) {
  const path = {
    Gentle: 'M2 17 Q13 15 22 5',
    Balanced: 'M2 18 Q18 17 22 3',
    Steep: 'M2 18 C19 18 20 16 21 2',
    Custom: 'M2 18 C5 5 16 17 21 3',
  }[type]
  return (
    <svg
      viewBox="0 0 24 22"
      width="21"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d={path} />
      {type === 'Custom' ? (
        <>
          <circle cx="7" cy="11.5" r="2" fill="#1b191d" />
          <circle cx="17" cy="9" r="2" fill="#1b191d" />
        </>
      ) : (
        <path d={path + 'V19H2Z'} fill="currentColor" opacity=".1" stroke="none" />
      )}
    </svg>
  )
}

// A continuous field of strands. The two surfaces weave across the full masthead.
export function Waves() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = ref.current!
    const ctx = el.getContext('2d')!
    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0,
      last = -100,
      width = 0,
      height = 0,
      res = 1,
      mx = 0,
      my = 0,
      delta = 0
    const pointer = (e: PointerEvent) => {
      mx = e.clientX / window.innerWidth - 0.5
      my = e.clientY < 350 ? e.clientY / 350 - 0.5 : 0
    }
    const resize = () => {
      width = el.clientWidth
      height = el.clientHeight
      res = Math.min(devicePixelRatio, 2)
      el.width = width * res
      el.height = height * res
      ctx.setTransform(res, 0, 0, res, 0, 0)
      last = -100
    }
    function draw(now: number) {
      frame = requestAnimationFrame(draw)
      if (now - last < 46 || (reduce.matches && last >= 0) || scrollY > height + 90) return
      last = now
      const t = reduce.matches ? 0 : now * 0.00029
      delta += ((my + 0.4 * mx) * 14 - delta) * 0.06
      ctx.clearRect(0, 0, width, height)
      const start = Math.max(0, width / 2 - 460),
        span = width - start
      const x0 = width / 2 + Math.min(300, width * 0.25)
      const k = Math.min(1, width / 1150)
      for (let group = 0; group < 2; group++) {
        function yAt(x: number, u: number) {
          const r = (x - x0) / Math.max(k, 0.57)
          if (!group)
            return (
              86 +
              u * 10 +
              delta +
              52 * Math.sin((r + 395) / 130 + u * 1.5 + Math.sin(t) * 0.19) -
              15 * Math.cos(r / 79 - u * 1.7 + t * 0.32) +
              8 * Math.sin(r / 92 + 2 * u - t) -
              -r * 0.012
            )
          return (
            100 +
            delta +
            37 * Math.cos((r + 50) / 108 - u * 0.85 + Math.sin(t) * 0.18) +
            22 * Math.sin(r / 199 + u * 2.6 - t * 0.29) +
            u * 5
          )
        }
        const n = group ? 26 : 42
        for (let i = 0; i < n; i++) {
          const u = i / (n - 1)
          ctx.beginPath()
          for (let x = start; x <= width + 3; x += 3) ctx.lineTo(x, yAt(x, u))
          ctx.lineWidth = group ? 0.65 : 0.78
          ctx.strokeStyle = group
            ? 'rgba(242,114,52,' + (0.085 + 0.16 * (1 - u)) + ')'
            : 'rgba(255,141,75,' + (0.145 + 0.34 * Math.pow(1 - u, 3)) + ')'
          ctx.stroke()
        }
        for (let j = 0; j < 160; j++) {
          const v = (((Math.sin(j * 392.42 + 42) * 43758.5453) % 1) + 1) % 1
          const x = start + ((v * span + t * (group ? 5 : 9)) % span)
          const u = (j * 0.618) % 1
          const y = j % 4 === 1 ? yAt(x, u) : (j * 47.153) % height
          const radius = 0.38 + 0.9 * (0.5 + 0.5 * Math.sin(j * 238.1 + t * 2))
          ctx.fillStyle = 'rgba(255,173,97,' + (0.1 + 0.48 * u) + ')'
          ctx.beginPath()
          ctx.arc(x, y, radius, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
    const obs = new ResizeObserver(resize)
    obs.observe(el)
    resize()
    frame = requestAnimationFrame(draw)
    window.addEventListener('pointermove', pointer)
    return () => {
      obs.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', pointer)
    }
  }, [])
  return <canvas className="waves" ref={ref} aria-hidden="true" />
}
