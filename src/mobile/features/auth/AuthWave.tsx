import { useEffect, useRef } from 'react'

const colors = ['#86aafa', '#9688eb', '#86baff']

// Rasterize each mesh once. Only the layer transforms animate.
function WaveLayer({ layer }: { layer: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, 1080, 900)
    ctx.fillStyle = colors[layer]
    for (let row = 0; row < 52; row++) {
      const v = row / 51
      const radius = 1.1 + 0.85 * Math.sin(v * Math.PI)
      ctx.globalAlpha = (0.15 + 0.58 * Math.sin(v * Math.PI) ** 2) * (1 - layer * 0.18)
      ctx.beginPath()
      for (let column = 0; column < 136; column++) {
        const x = column * 8 + 4 * Math.sin(v * 4)
        const u = (x - 60) / 960
        const y =
          layer * 208 -
          70 +
          v * 214 +
          86 * Math.sin(5.3 * u + layer * 2.7 + v * 1.7) +
          39 * Math.cos(8 * u - 3 * v + layer)
        ctx.moveTo(x + radius, y)
        ctx.arc(x, y, radius, 0, Math.PI * 2)
      }
      ctx.fill()
    }
  }, [layer])
  return <canvas ref={ref} width="1080" height="900" />
}

export function AuthWave() {
  return (
    <div className="auth-wave" aria-hidden="true">
      {colors.map((color, layer) => (
        <WaveLayer key={color} layer={layer} />
      ))}
    </div>
  )
}
