export function animateStellarator(scene: HTMLDivElement, coils: SVGGElement, flakes: SVGGElement) {
  const tau = 2 * Math.PI
  const coilCount = 20
  let yaw = 0
  let pitchSin = .5
  let pitchCos = Math.sqrt(.75)
  const svg = (parent: SVGElement, name: string, attributes: Record<string, string | number>) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', name)
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value))
    parent.append(node)
    return node
  }
  const path = (points: number[][], close = false) => points.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ') + (close ? 'Z' : '')
  const sample = (count: number, from: number, to: number, project: (angle: number) => number[]) => Array.from({ length: count + 1 }, (_, index) => project(from + (to - from) * index / count))
  const project = (angle: number, radial = 0, lift = 0, tangent = 0) => {
    const radius = 158 + 12 * Math.cos(5 * angle) + radial
    const view = angle + yaw
    const horizontal = Math.cos(view) * radius - Math.sin(view) * tangent
    const depth = Math.sin(view) * radius + Math.cos(view) * tangent
    const height = lift + 14 * Math.sin(5 * angle)
    const scale = 1200 / (1200 - depth * pitchCos - height * pitchSin)
    return [279 + horizontal * scale, 134 + (depth * pitchSin - height * pitchCos) * scale]
  }
  const setPath = (node: SVGElement, shape: string) => node.setAttribute('d', shape)
  const setPoint = (node: SVGElement, [cx, cy]: number[]) => {
    node.setAttribute('cx', String(cx))
    node.setAttribute('cy', String(cy))
  }
  const makeSection = (start: number) => {
    const behind = svg(coils, 'g', {})
    const orbit = svg(coils, 'g', {})
    const ahead = svg(coils, 'g', {})
    const aura = svg(orbit, 'g', { class: 'plasma-aura', filter: 'url(#stellarator-plasma-bloom)' })
    const core = svg(orbit, 'g', { class: 'plasma-core' })
    const addStroke = (parent: SVGElement, stroke: string, width: number, opacity = 1) => svg(parent, 'path', { stroke, 'stroke-width': width, opacity })
    const outline = svg(orbit, 'path', { stroke: '#25133e', 'stroke-width': 39 })
    orbit.insertBefore(outline, aura)
    const body = svg(orbit, 'path', { stroke: '#6924b1', 'stroke-width': 34 })
    orbit.insertBefore(body, core)
    const addCurrent = (stroke: string, width: number, dash: string, cycle: number, speed: number, phase = 0) => svg(orbit, 'path', {
      stroke, 'stroke-width': width, 'stroke-dasharray': dash, pathLength: 50,
      class: 'plasma-current', style: `--flow-start:${phase - (start === 0 ? 0 : 50)}px;--flow-repeat:${cycle}px;--flow-speed:${speed}s`,
    })
    const filament = addCurrent('#c7a8ff', 4, '2 3 1 19', 25, 1.15, -7)
    const pulse = svg(orbit, 'path', { stroke: '#fff2ff', 'stroke-width': 18, pathLength: 50, class: 'lap', style: start === 0 ? '' : '--lap-start:150px;--lap-end:50px' })
    const tracks = [outline, body, addStroke(aura, '#b33aff', 52), addStroke(core, 'url(#stellarator-plasma)', 27),
      addStroke(core, '#f2b7ff', 12, .84), addStroke(core, '#fff0ff', 5, .85),
      addCurrent('#f183ff', 18, '9 11', 20, 1.45), addCurrent('#ffe8ff', 8, '5 15', 20, 1.45, -3), pulse]
    orbit.append(filament, pulse)
    const bolts = Array.from({ length: 5 }, (_, index) => ({
      node: svg(orbit, 'path', { stroke: index % 2 ? '#ddbdff' : '#fff0ff', 'stroke-width': index % 2 ? 2 : 2.8, class: 'lightning' }),
      points: [] as number[][][], activeUntil: 0,
    }))
    const update = () => {
      const from = start - yaw
      const to = from + Math.PI
      const line = path(sample(60, from, to, project))
      for (const track of tracks) setPath(track, line)
      setPath(filament, path(sample(60, from, to, angle => project(angle, 0, 8 * Math.cos(5 * angle)))))
      for (const bolt of bolts) {
        if (bolt.activeUntil > performance.now()) drawBolt(bolt)
      }
    }
    return { behind, ahead, pulse, bolts, update }
  }
  const makeCoil = (angle: number, index: number) => {
    const wire = (phi: number, extra = 0) => {
      const radius = 41 + extra + 5 * Math.cos(2 * phi + 5 * angle)
      return project(angle, radius * Math.sin(phi), radius * Math.cos(phi), 16 * Math.sin(phi + 5 * angle) + 4 * Math.sin(2 * phi))
    }
    const halves = [false, true].map(near => {
      const group = svg(coils, 'g', {})
      const border = svg(group, 'path', { stroke: '#122a3b', 'stroke-width': 19 })
      const metal = svg(group, 'path', { stroke: 'url(#stellarator-metal)', 'stroke-width': 13 })
      const caps = [0, tau].map(() => svg(group, 'path', { fill: 'url(#stellarator-snow)' }))
      const lamps = index % 2 === 0 ? [svg(group, 'circle', { r: 4.8, fill: '#ffd082', opacity: .24 }), svg(group, 'circle', { r: 2.2, fill: '#ffe8b9' })] : []
      const update = () => {
        const facing = Math.atan2(Math.sin(angle + yaw) * pitchCos, pitchSin) + (near ? 0 : Math.PI)
        const from = facing - Math.PI / 2
        const to = facing + Math.PI / 2
        const shell = path(sample(18, from, to, wire))
        setPath(border, shell)
        setPath(metal, shell)
        for (const [capIndex, shift] of [0, tau].entries()) {
          const snowFrom = Math.max(-.89, from - shift)
          const snowTo = Math.min(.84, to - shift)
          if (snowFrom >= snowTo) { setPath(caps[capIndex], ''); continue }
          const crown = sample(10, snowFrom, snowTo, phi => wire(phi, 8 + 2.4 * Math.cos(5 * phi + index)))
          const inner = sample(10, snowTo, snowFrom, phi => wire(phi, -4 + 2.7 * Math.sin(7 * phi + index)))
          setPath(caps[capIndex], path([...crown, ...inner], true))
        }
        for (const lamp of lamps) {
          lamp.style.display = [.95, .95 + tau].some(value => value >= from && value < to) ? '' : 'none'
          setPoint(lamp, wire(.95))
        }
      }
      return { group, update }
    })
    const powder = index % 4 === 0 ? Array.from({ length: 3 }, (_, piece) => [
      svg(flakes, 'circle', { r: 1.7 + piece * .4, class: 'powder', style: `--drift:${piece * 8 - 7}px;animation-delay:${index * -.2 - piece * .11}s` }),
      svg(flakes, 'circle', { r: 2 + piece * .45, class: 'powder burst', style: `--drift:${piece * 11 - 10}px` }),
    ]) : []
    const update = () => {
      halves.forEach(half => half.update())
      if (!powder.length) return
      const [cx, cy] = wire(.61, 9)
      powder.forEach(([flake, burst], piece) => {
        setPoint(flake, [cx + piece * 3, cy])
        setPoint(burst, [cx - piece * 5, cy + 3])
      })
    }
    return { angle, index, halves, update }
  }
  const back = makeSection(Math.PI)
  const front = makeSection(0)
  const magnets = Array.from({ length: coilCount }, (_, index) => makeCoil(tau * (index + .35) / coilCount, index))
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const drawBolt = (bolt: { node: SVGElement; points: number[][][] }) => setPath(bolt.node, bolt.points.map(points => path(points.map(point => project(point[0], point[1], point[2])))).join(' '))
  let layering = ''
  let frame = 0
  let lastFrame: number | undefined
  let elapsed = 0
  const render = () => {
    const turn = elapsed / 22000 * tau
    yaw = turn % tau
    const pitch = .65 + .27 * Math.sin(turn)
    pitchSin = Math.sin(pitch)
    pitchCos = Math.cos(pitch)
    const ordered = magnets.map(magnet => ({ magnet, depth: Math.sin(magnet.angle + yaw) })).sort((left, right) => left.depth - right.depth)
    const order = ordered.map(({ magnet, depth }) => `${magnet.index}:${depth >= 0}`).join(',')
    if (order !== layering) {
      for (const { magnet, depth } of ordered) {
        const section = depth >= 0 ? front : back
        section.behind.append(magnet.halves[0].group)
        section.ahead.append(magnet.halves[1].group)
      }
      layering = order
    }
    back.update()
    front.update()
    magnets.forEach(magnet => magnet.update())
  }
  const rotate = (now: number) => {
    if (lastFrame === undefined || now - lastFrame >= 32) {
      if (lastFrame !== undefined) elapsed += Math.min(now - lastFrame, 100)
      lastFrame = now
      render()
    }
    frame = requestAnimationFrame(rotate)
  }
  const syncRotation = () => {
    cancelAnimationFrame(frame)
    lastFrame = undefined
    if (motion.matches) { elapsed = 0; render() }
    else if (!document.hidden) frame = requestAnimationFrame(rotate)
  }
  let lightningTimer: ReturnType<typeof setTimeout> | undefined
  const random = (min: number, max: number) => min + (max - min) * Math.random()
  const spark = (onBack: boolean) => {
    if (document.hidden || motion.matches) return
    const group = (onBack ? back : front).bolts
    const now = performance.now()
    const bolt = group.find(candidate => candidate.activeUntil <= now)
    if (!bolt) return
    const offset = onBack ? Math.PI : 0
    const span = random(.42, 1.05)
    const start = offset - yaw + random(.14, Math.PI - span - .14)
    const end = start + span
    const strand = sample(12, start, end, angle => [angle, random(-9, 9), random(-15, 15)])
    const forks = [4, 8].map((origin, branch) => {
      const root = strand[origin]
      const direction = branch ? -1 : 1
      return [root, ...Array.from({ length: 5 }, (_, index) => {
        const fraction = (index + 1) / 5
        return [root[0] + span * .28 * fraction, root[1] + direction * 14 * fraction + random(-5, 5),
          root[2] + direction * 24 * fraction + random(-5, 5)]
      })]
    })
    const duration = random(210, 360)
    for (const animation of bolt.node.getAnimations()) animation.cancel()
    bolt.points = [strand, ...forks]
    bolt.activeUntil = now + duration
    drawBolt(bolt)
    bolt.node.animate([
      { opacity: 0, offset: 0 }, { opacity: .95, offset: .12 }, { opacity: .35, offset: .56 }, { opacity: 0, offset: 1 },
    ], { duration, easing: 'ease-out' })
  }
  const sparkBurst = () => {
    const onBack = Math.random() < .43
    spark(onBack)
    if (scene.classList.contains('charged') || Math.random() < .55) spark(!onBack)
  }
  const scheduleLightning = () => {
    clearTimeout(lightningTimer)
    if (document.hidden || motion.matches) return
    lightningTimer = setTimeout(() => {
      sparkBurst()
      scheduleLightning()
    }, scene.classList.contains('charged') ? random(100, 175) : random(190, 420))
  }
  let chargeTimer: ReturnType<typeof setTimeout> | undefined
  const clearCharge = () => scene.classList.remove('charged')
  const syncMotion = () => {
    scene.classList.toggle('is-paused', document.hidden)
    if (document.hidden || motion.matches) {
      clearTimeout(chargeTimer)
      clearCharge()
      for (const { node } of [...back.bolts, ...front.bolts]) {
        for (const animation of node.getAnimations()) animation.cancel()
      }
    }
    syncRotation()
    scheduleLightning()
  }
  render()
  syncMotion()
  document.addEventListener('visibilitychange', syncMotion)
  motion.addEventListener('change', syncMotion)
  return {
    charge() {
      if (document.hidden || motion.matches) return
      clearTimeout(chargeTimer)
      clearCharge()
      scene.getBoundingClientRect()
      scene.classList.add('charged')
      sparkBurst()
      scheduleLightning()
      chargeTimer = setTimeout(clearCharge, 1560)
    },
    dispose() {
      document.removeEventListener('visibilitychange', syncMotion)
      motion.removeEventListener('change', syncMotion)
      cancelAnimationFrame(frame)
      clearTimeout(lightningTimer)
      clearTimeout(chargeTimer)
      clearCharge()
      for (const { node } of [...back.bolts, ...front.bolts]) {
        for (const animation of node.getAnimations()) animation.cancel()
      }
      coils.replaceChildren()
      flakes.replaceChildren()
    },
  }
}
