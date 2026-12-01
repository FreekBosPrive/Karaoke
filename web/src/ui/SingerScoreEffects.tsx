import { useEffect, useRef } from 'react'

const padding = 18
const fullTurn = Math.PI * 2

function randomSeed(seed: number) {
  return (Math.sin(seed * 12.9898) * 43758.5453) % 1
}

function noise2D(horizontal: number, vertical: number) {
  const column = Math.floor(horizontal)
  const row = Math.floor(vertical)
  const fractionX = horizontal - column
  const fractionY = vertical - row
  const blendX = fractionX * fractionX * (3 - 2 * fractionX)
  const blendY = fractionY * fractionY * (3 - 2 * fractionY)
  const seed = column + row * 57
  return (
    (randomSeed(seed) * (1 - blendX) + randomSeed(seed + 1) * blendX) * (1 - blendY) +
    (randomSeed(seed + 57) * (1 - blendX) + randomSeed(seed + 58) * blendX) * blendY
  )
}

function octavedNoise(position: number, time: number) {
  let noise = 0
  let frequency = 1
  let amplitude = 1
  for (let octave = 0; octave < 5; octave++) {
    noise += amplitude * noise2D(position * frequency, time * frequency * .3)
    frequency *= 1.6
    amplitude *= .58
  }
  return noise
}

function pillPoint(distance: number, straight: number, radius: number) {
  const arc = Math.PI * radius
  if (distance < straight) return { x: radius + distance, y: 0, normalX: 0, normalY: -1 }
  if (distance < straight + arc) {
    const angle = (distance - straight) / radius - Math.PI / 2
    return { x: radius + straight + radius * Math.cos(angle), y: radius + radius * Math.sin(angle), normalX: Math.cos(angle), normalY: Math.sin(angle) }
  }
  if (distance < 2 * straight + arc) {
    return { x: radius + 2 * straight + arc - distance, y: 2 * radius, normalX: 0, normalY: 1 }
  }
  const angle = (distance - 2 * straight - arc) / radius + Math.PI / 2
  return { x: radius + radius * Math.cos(angle), y: radius + radius * Math.sin(angle), normalX: Math.cos(angle), normalY: Math.sin(angle) }
}

export function ElectricRim() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    const fill = canvas?.parentElement
    if (!canvas || !context || !fill) return

    let frame = 0
    let lastDraw = 0
    const draw = (timestamp: number) => {
      frame = requestAnimationFrame(draw)
      if (timestamp - lastDraw < 30) return
      lastDraw = timestamp
      const { clientWidth: width, clientHeight: height } = fill
      if (height === 0 || width < height) return
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5)
      const pixelWidth = Math.ceil((width + 2 * padding) * ratio)
      const pixelHeight = Math.ceil((height + 2 * padding) * ratio)
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      context.clearRect(0, 0, width + 2 * padding, height + 2 * padding)

      const radius = height / 2
      const straight = width - height
      const perimeter = 2 * straight + fullTurn * radius
      const samples = Math.min(290, Math.ceil(perimeter / 4))
      context.lineJoin = 'round'
      context.beginPath()
      for (let index = 0; index < samples; index++) {
        const progress = index / samples
        const point = pillPoint(progress * perimeter, straight, radius)
        const seam = Math.min(1, progress * 24, (1 - progress) * 24)
        const jitter = 10 * seam * octavedNoise(progress * 23, timestamp / 460)
        const x = padding + point.x + point.normalX * jitter
        const y = padding + point.y + point.normalY * jitter
        if (index === 0) context.moveTo(x, y)
        else context.lineTo(x, y)
      }
      context.closePath()
      context.strokeStyle = '#ff8019'
      context.lineWidth = 2.8
      context.shadowColor = '#ff5d0c'
      context.shadowBlur = 9
      context.stroke()
      context.shadowBlur = 0
      context.strokeStyle = '#fff2a1'
      context.lineWidth = 1
      context.stroke()
    }

    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [])

  return <canvas className="singer-electric-rim" ref={canvasRef} />
}

function makeStreak(color: string) {
  const sprite = document.createElement('canvas')
  sprite.width = 96
  sprite.height = 16
  const context = sprite.getContext('2d')
  if (!context) return sprite
  const halo = context.createRadialGradient(73, 8, 0, 73, 8, 23)
  halo.addColorStop(0, color)
  halo.addColorStop(1, `${color}00`)
  context.save()
  context.scale(1, .32)
  context.translate(0, 17)
  context.fillStyle = halo
  context.fillRect(0, -16, 96, 48)
  context.restore()

  const core = context.createLinearGradient(0, 0, 93, 0)
  core.addColorStop(0, `${color}00`)
  core.addColorStop(.55, color)
  core.addColorStop(.87, '#fff4bd')
  core.addColorStop(1, color)
  context.fillStyle = core
  context.beginPath()
  context.moveTo(0, 8)
  context.quadraticCurveTo(93, 2, 93, 8)
  context.quadraticCurveTo(93, 14, 0, 8)
  context.fill()
  return sprite
}

export function SparkBurst() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const center = canvas?.parentElement?.getBoundingClientRect()
    const context = canvas?.getContext('2d')
    if (!canvas || !center || !context) return

    const reach = Math.min(400, window.innerWidth * .4)
    const left = Math.min(reach, center.left)
    const top = Math.min(reach, center.top)
    const width = Math.ceil(left + Math.min(reach, window.innerWidth - center.left))
    const height = Math.ceil(top + Math.min(reach, window.innerHeight - center.top))
    Object.assign(canvas.style, { width: `${width}px`, height: `${height}px`, left: `${-left}px`, top: `${-top}px` })
    canvas.width = width
    canvas.height = height

    const streaks = ['#ff4b0d', '#ff841b', '#ffc243', '#ffe169'].map(makeStreak)
    const sparks = Array.from({ length: 106 }, (_, index) => {
      const angle = fullTurn * (index + Math.random()) / 106
      return {
        horizontal: Math.cos(angle),
        vertical: Math.sin(angle),
        radius: (.25 + Math.random() * .75) * reach,
        length: 12 + Math.random() * 86,
        width: .65 + Math.random() * 2.35,
        duration: 355 + Math.random() * 665,
        sprite: streaks[index % streaks.length],
      }
    })

    const started = performance.now()
    let frame = 0
    const draw = (timestamp: number) => {
      const elapsed = timestamp - started
      context.resetTransform()
      context.clearRect(0, 0, width, height)
      if (elapsed >= 1020) return
      for (const spark of sparks) {
        const progress = Math.max(0, elapsed / spark.duration)
        if (progress >= 1) continue
        const eased = progress * (2 - progress)
        const distance = eased * spark.radius
        const trail = Math.min(distance, spark.length * (1 - .7 * eased))
        const originY = top + elapsed * elapsed / 16500
        const tipX = left + distance * spark.horizontal
        const tipY = originY + distance * spark.vertical * .8
        context.globalAlpha = Math.pow(1 - progress, .7)
        context.setTransform(spark.horizontal, spark.vertical * .8, -spark.vertical, spark.horizontal, tipX, tipY)
        context.drawImage(spark.sprite, -trail, -2.5 * spark.width, trail + 2, 5 * spark.width)
      }
      frame = requestAnimationFrame(draw)
    }

    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [])

  return <canvas className="singer-impact-sparks" ref={canvasRef} />
}
