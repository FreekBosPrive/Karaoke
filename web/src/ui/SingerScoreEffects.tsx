import { useEffect, useRef } from 'react'
import type { SingerScoreStyle } from '../theme/types'
import { scoreProfiles } from './singer-score-profiles'

const padding = 18
const fullTurn = Math.PI * 2

function randomSeed(seed: number) {
  const value = Math.sin(seed * 12.9898) * 43758.5453
  return value - Math.floor(value)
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
    noise += amplitude * (2 * noise2D(position * frequency, time * frequency * .3) - 1)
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

export function ElectricRim({ colors }: { colors: string[] }) {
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
      context.strokeStyle = colors[2]
      context.lineWidth = 2.8
      context.shadowColor = colors[3]
      context.shadowBlur = 9
      context.stroke()
      context.shadowBlur = 0
      context.strokeStyle = colors[0]
      context.lineWidth = 1
      context.stroke()
    }

    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [colors])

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

function drawSnowflake(context: CanvasRenderingContext2D, size: number) {
  context.beginPath()
  for (let arm = 0; arm < 6; arm++) {
    const angle = arm * Math.PI / 3
    const horizontal = Math.cos(angle)
    const vertical = Math.sin(angle)
    context.moveTo(0, 0)
    context.lineTo(horizontal * size, vertical * size)
    for (const direction of [-1, 1]) {
      context.moveTo(horizontal * size * .72, vertical * size * .72)
      context.lineTo((horizontal * .46 - vertical * direction * .22) * size, (vertical * .46 + horizontal * direction * .22) * size)
    }
  }
  context.stroke()
}

export function SparkBurst({ scoreStyle }: { scoreStyle: SingerScoreStyle }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const center = canvas?.parentElement?.getBoundingClientRect()
    const context = canvas?.getContext('2d')
    if (!canvas || !center || !context) return

    const reach = Math.min(540, window.innerWidth * .62)
    const left = Math.min(reach, center.left)
    const top = Math.min(reach, center.top)
    const width = Math.ceil(left + Math.min(reach, window.innerWidth - center.left))
    const height = Math.ceil(top + Math.min(reach, window.innerHeight - center.top))
    Object.assign(canvas.style, { width: `${width}px`, height: `${height}px`, left: `${-left}px`, top: `${-top}px` })
    canvas.width = width
    canvas.height = height

    const { colors } = scoreProfiles[scoreStyle]
    const pixel = scoreStyle === 'pixel'
    const streaks = pixel ? [] : colors.map(makeStreak)
    const shells = pixel ? [{ count: 100, delay: 0, offset: 0, rise: 0 }] : [
      { count: 96, delay: 0, offset: 0, rise: 0 },
      { count: 48, delay: 145, offset: -.29, rise: 10 },
      { count: 48, delay: 285, offset: .33, rise: 22 },
    ]
    const sparks = shells.flatMap(shell => Array.from({ length: shell.count }, (_, index) => {
      const angle = fullTurn * (index + Math.random()) / shell.count
      return {
        horizontal: Math.cos(angle),
        vertical: Math.sin(angle),
        radius: (.25 + Math.random() * .75) * reach * (shell.delay ? .66 : .9),
        length: 12 + Math.random() * 86,
        width: .65 + Math.random() * 2.35,
        duration: 640 + Math.random() * 900,
        color: colors[index % colors.length],
        sprite: streaks[index % colors.length],
        confetti: pixel || index % 3 === 0,
        delay: shell.delay,
        originX: left + shell.offset * reach,
        originY: top - shell.rise,
      }
    }))

    const started = performance.now()
    let frame = 0
    const draw = (timestamp: number) => {
      const elapsed = timestamp - started
      context.resetTransform()
      context.clearRect(0, 0, width, height)
      if (elapsed >= 1850) return
      for (const spark of sparks) {
        const age = elapsed - spark.delay
        const progress = age / spark.duration
        if (progress <= 0 || progress >= 1) continue
        const eased = progress * (2 - progress)
        const distance = eased * spark.radius
        const trail = Math.min(distance, spark.length * (1 - .7 * eased))
        const tipX = spark.originX + distance * spark.horizontal
        const tipY = spark.originY + age * age / (spark.confetti ? 9500 : 14000) + distance * spark.vertical * .8
        context.globalAlpha = Math.pow(1 - progress, .7)
        if (spark.confetti) {
          const angle = pixel ? 0 : age * .009
          const size = 2 + spark.width * 1.7
          context.setTransform(Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), tipX, tipY)
          context.fillStyle = spark.color
          if (scoreStyle === 'whiteout') {
            context.strokeStyle = spark.color
            context.lineWidth = 1.3
            drawSnowflake(context, size)
          } else {
            context.fillRect(-size / 2, -size / 2, size, pixel ? size : size * .62)
          }
        } else {
          context.setTransform(spark.horizontal, spark.vertical * .8, -spark.vertical, spark.horizontal, tipX, tipY)
          context.drawImage(spark.sprite, -trail, -2.5 * spark.width, trail + 2, 5 * spark.width)
        }
      }
      frame = requestAnimationFrame(draw)
    }

    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [scoreStyle])

  return <canvas className="singer-impact-sparks" ref={canvasRef} />
}

const cloudTints = {
  afterburn: [18, -10, -27],
  neon: [25, -30, 48],
  whiteout: [-18, 12, 27],
}

function makeCloud(seed: number, tint: number[]) {
  const texture = document.createElement('canvas')
  const size = 96
  texture.width = texture.height = size
  const context = texture.getContext('2d')
  if (!context) return texture

  const image = context.createImageData(size, size)
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const horizontal = column / size
      const vertical = row / size
      const contour = noise2D(horizontal * 7 + seed, vertical * 7) * .55
        + noise2D(horizontal * 15, vertical * 15 + seed) * .29
        + noise2D(horizontal * 29 + seed, vertical * 29) * .16
      const edge = Math.max(0, 1 - ((horizontal - .5) * 2) ** 2 - ((vertical - .5) * 2) ** 2)
      const shade = 110 + 100 * contour
      const offset = (row * size + column) * 4
      for (let channel = 0; channel < 3; channel++) image.data[offset + channel] = shade + tint[channel]
      image.data[offset + 3] = 224 * Math.max(0, contour - .12) * edge ** 2
    }
  }
  context.putImageData(image, 0, 0)
  return texture
}

export function LeadAtmosphere({ scoreStyle }: { scoreStyle: Exclude<SingerScoreStyle, 'pixel'> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    const fill = canvas?.parentElement?.querySelector<HTMLElement>('.singer-score-fill')
    if (!canvas || !context || !fill) return

    const clouds = Array.from({ length: 5 }, (_, index) => makeCloud(9 + index * 5, cloudTints[scoreStyle]))
    const snow = scoreStyle === 'whiteout' ? Array.from({ length: 32 }, () => ({
      origin: Math.random(), drift: 8 + Math.random() * 18, fall: 26 + Math.random() * 45,
      offset: Math.random(), size: .7 + Math.random() * 2.2,
    })) : []
    const puffs: { origin: number; start: number; life: number; drift: number; size: number; texture: HTMLCanvasElement }[] = []
    let frame = 0
    let width = 0
    let height = 0
    let lastDraw = 0
    let lastPuff = -Infinity
    const resize = () => {
      width = canvas.clientWidth
      height = canvas.clientHeight
      const ratio = Math.min(1.5, window.devicePixelRatio || 1)
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()

    const draw = (timestamp: number) => {
      frame = requestAnimationFrame(draw)
      if (timestamp - lastDraw < 30) return
      lastDraw = timestamp
      context.clearRect(0, 0, width, height)
      const seconds = timestamp / 1000
      if (seconds - lastPuff > .085) {
        lastPuff = seconds
        const fillWidth = fill.clientWidth
        puffs.push({ origin: 36 + Math.random() * fillWidth, start: seconds, life: 1.8 + Math.random() * 1.6,
          drift: -24 + Math.random() * 48, size: 60 + Math.random() * 58,
          texture: clouds[Math.floor(Math.random() * clouds.length)] })
      }
      for (let index = puffs.length - 1; index >= 0; index--) {
        const puff = puffs[index]
        const age = seconds - puff.start
        const progress = age / puff.life
        if (progress >= 1) {
          puffs.splice(index, 1)
          continue
        }
        const size = puff.size * (.75 + progress * .65)
        const vertical = scoreStyle === 'afterburn' ? 77 - age * 24 : 70 + age * 14
        context.globalAlpha = Math.min(1, progress * 8) * (1 - progress) * .95
        context.drawImage(puff.texture, puff.origin + age * puff.drift - size / 2, vertical - size / 2, size, size)
      }
      context.globalAlpha = .68
      context.fillStyle = '#e9fcff'
      context.strokeStyle = '#e9fcff'
      context.lineWidth = .7
      for (const flake of snow) {
        const vertical = (seconds * flake.fall + flake.offset * height) % Math.max(1, height)
        const horizontal = flake.origin * width + Math.sin(seconds + flake.offset * 10) * flake.drift
        context.save()
        context.translate(horizontal, vertical)
        if (flake.size > 2) drawSnowflake(context, flake.size)
        else context.fillRect(0, 0, flake.size, flake.size)
        context.restore()
      }
    }
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [scoreStyle])

  return <canvas className="singer-lead-atmosphere" aria-hidden="true" ref={canvasRef} />
}
