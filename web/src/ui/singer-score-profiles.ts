import type { SingerScoreStyle } from '../theme/types'

type Profile = { paths: string[]; colors: string[]; columns: number }

export const scoreProfiles: Record<SingerScoreStyle, Profile> = {
  afterburn: {
    paths: [
      'M1 80C-2 64 16 54 12 38C23 41 22 51 24 48C31 42 39 19 29 2C56 9 44 38 55 38C61 37 63 26 60 22C83 40 56 60 71 59C77 59 81 53 81 49C91 65 84 78 78 81Z',
      'M9 81C9 68 23 66 23 56C26 62 25 64 29 64C39 60 44 43 41 32C59 48 48 64 59 67C64 68 74 61 74 61C77 72 73 79 69 81Z',
      'M24 81C25 73 38 73 42 62C49 70 46 72 49 73C54 75 58 71 61 70C62 77 60 81 58 81Z'
    ],
    colors: ['#fff8cb', '#ffe755', '#ffab35', '#ff5b29', '#ff345e'],
    columns: 12
  },
  pixel: {
    paths: [
      'M0 81V63H9V45H18V54H27V36H36V18H45V0H54V27H63V45H72V36H81V63H90V81Z',
      'M9 81V63H18V72H27V54H36V45H45V27H54V54H63V63H72V54H81V81Z',
      'M27 81V72H36V63H45V54H54V72H63V81Z'
    ],
    colors: ['#fff9b8', '#ffdc23', '#ff7b32', '#ff493b', '#68edff'],
    columns: 16
  },
  neon: {
    paths: [
      'M0 81C19 72 22 50 14 29C36 33 37 53 43 51C50 45 61 19 52 3C77 15 68 43 65 54C71 51 77 41 80 37C92 54 78 71 90 81Z',
      'M10 81C30 71 45 55 53 26C61 47 51 66 64 66C69 66 73 59 75 55L79 81Z',
      'M29 81C47 73 48 65 52 56C60 66 56 74 66 81Z'
    ],
    colors: ['#ffedf9', '#f0abfc', '#fa4dff', '#818cf8', '#34d399'],
    columns: 12
  },
  whiteout: {
    paths: [
      'M0 81C14 71 17 42 39 13C38 38 25 61 41 61C53 61 62 37 76 8C77 37 60 59 74 67L90 81Z',
      'M10 81C33 76 43 60 62 47C56 60 56 69 67 72L79 81Z',
      'M20 81C36 78 49 69 56 65C52 72 56 78 66 81Z'
    ],
    colors: ['#f5fff8', '#dcf7ec', '#5fb030', '#a8ef73', '#ffc96b'],
    columns: 15
  },
}
