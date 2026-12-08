export const audiencePrompts = [
  'Give the singer some love! ❤️',
  'Let them hear your applause! 👏',
  'This stage runs on your cheers!',
  'Make some noise for our star! ✨',
  'Show the singer you’re listening!',
  'A little love goes a long way! ❤️',
  'The singer needs your superpowers!',
  'Wake up those cheering fingers! 👆',
  'Let’s give this performance a boost!',
  'Bring the energy, bring the cheers! 🔥',
  'Don’t be shy — cheer them on!',
  'Your applause is their encore fuel!',
  'Someone on stage deserves some love!',
  'Turn those taps into a standing ovation! 👏',
  'The spotlight is brighter with your support!',
  'Cheer like nobody’s watching! 🎉',
  'Let’s make this singer feel like a superstar!',
  'A few cheers can make their night! ✨',
  'Ready, set, show some love!',
  'Give this performance a little magic!',
  'Every star needs a cheering crowd! 🌟',
  'Put your hands together — or your thumbs to work!',
  'Send some good vibes to the stage!',
  'This crowd can get louder than that! 🔥',
]

export const audienceQuietMs = 25_000
export const audiencePromptMs = 7_000

type Timer = ReturnType<typeof setTimeout>
type Clock = { setTimeout: (callback: () => void, delay: number) => Timer; clearTimeout: (timer: Timer) => void }

export function createAudiencePromptTimer(onChange: (text: string | null) => void, clock: Clock = globalThis, random = Math.random) {
  let timer: Timer
  let remaining: string[] = []
  let previous: string | undefined
  let stopped = false

  const next = () => {
    if (!remaining.length) {
      remaining = [...audiencePrompts]
      for (let index = remaining.length - 1; index > 0; index--) {
        const swap = Math.floor(random() * (index + 1))
        ;[remaining[index], remaining[swap]] = [remaining[swap], remaining[index]]
      }
      if (remaining[remaining.length - 1] === previous) [remaining[0], remaining[remaining.length - 1]] = [remaining[remaining.length - 1], remaining[0]]
    }
    previous = remaining.pop()!
    return previous
  }

  const wait = () => {
    timer = clock.setTimeout(() => {
      if (stopped) return
      onChange(next())
      timer = clock.setTimeout(() => {
        if (stopped) return
        onChange(null)
        wait()
      }, audiencePromptMs)
    }, audienceQuietMs)
  }

  wait()
  return {
    activity() {
      if (stopped) return
      clock.clearTimeout(timer)
      onChange(null)
      wait()
    },
    stop() {
      stopped = true
      clock.clearTimeout(timer)
    },
  }
}
