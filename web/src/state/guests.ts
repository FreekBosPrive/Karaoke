import type { Fighter } from './battle'

type Guest = { id: string; name: string; fighter: Fighter }

export const guests: readonly Guest[] = [
  { id: 'abraham-taherivand', name: 'Abraham Taherivand', fighter: 'male' },
  { id: 'albrecht-herrmann', name: 'Albrecht Herrmann', fighter: 'male' },
  { id: 'antonio-joao-coelho', name: 'Antonio Joao Coelho', fighter: 'male' },
  { id: 'bhushan-kad', name: 'Bhushan Kad', fighter: 'male' },
  { id: 'christopher-soika', name: 'Christopher Soika', fighter: 'male' },
  { id: 'dana-douqa', name: 'Dana Douqa', fighter: 'female' },
  { id: 'david-pfefferle', name: 'David Pfefferlé', fighter: 'male' },
  { id: 'dominik-reichenspurner', name: 'Dominik Reichenspurner', fighter: 'male' },
  { id: 'egor-vezhlev', name: 'Egor Vezhlev', fighter: 'male' },
  { id: 'elizabeth-paine', name: 'Elizabeth Paine', fighter: 'female' },
  { id: 'eoin-hodge', name: 'Eoin Hodge', fighter: 'male' },
  { id: 'etienne-herrmann', name: 'Etienne Herrmann', fighter: 'male' },
  { id: 'fares-elattab', name: 'Fares Elattab', fighter: 'male' },
  { id: 'filippo-levi', name: 'Filippo Levi', fighter: 'male' },
  { id: 'frank-sauerhofer-rodrigo', name: 'Frank Sauerhöfer Rodrigo', fighter: 'male' },
  { id: 'freek-bos', name: 'Freek Bos', fighter: 'male' },
  { id: 'giuliana-catena', name: 'Giuliana Catena', fighter: 'female' },
  { id: 'heinrich-torlage', name: 'Heinrich Torlage', fighter: 'male' },
  { id: 'ivan-cudin', name: 'Ivan Cudin', fighter: 'male' },
  { id: 'jacobo-zegri', name: 'Jacobo Zegri', fighter: 'male' },
  { id: 'jan-coenen', name: 'Jan Coenen', fighter: 'male' },
  { id: 'kevin-revel', name: 'Kevin Revel', fighter: 'male' },
  { id: 'liang-gao', name: 'Liang Gao', fighter: 'male' },
  { id: 'lisa-manassero', name: 'Lisa Manassero', fighter: 'female' },
  { id: 'loredana-vasiloiu', name: 'Loredana Vasiloiu', fighter: 'female' },
  { id: 'maria-alonso', name: 'Maria Alonso', fighter: 'female' },
  { id: 'matteo-moscheni', name: 'Matteo Moscheni', fighter: 'male' },
  { id: 'miguel-de-brito-costa', name: 'Miguel de Brito Costa', fighter: 'male' },
  { id: 'neil-mitchell', name: 'Neil Mitchell', fighter: 'male' },
  { id: 'paul-staniec', name: 'Paul Staniec', fighter: 'male' },
  { id: 'richard-kembleton', name: 'Richard Kembleton', fighter: 'male' },
  { id: 'samuel-lazerson', name: 'Samuel Lazerson', fighter: 'male' },
  { id: 'santosh-kumar-appawar', name: 'Santosh Kumar Appawar', fighter: 'male' },
  { id: 'shin-hasegawa', name: 'Shin Hasegawa', fighter: 'male' },
  { id: 'stefania-cirone', name: 'Stefania Cirone', fighter: 'female' },
  { id: 'tim-gansczyk', name: 'Tim Gansczyk', fighter: 'male' },
  { id: 'tom-reynolds', name: 'Tom Reynolds', fighter: 'male' },
  { id: 'uwe-bau', name: 'Uwe Bau', fighter: 'male' },
  { id: 'xavier-arino', name: 'Xavier Ariño', fighter: 'male' },
]

export function getGuest(id: string | null | undefined) {
  return guests.find(guest => guest.id === id)
}
