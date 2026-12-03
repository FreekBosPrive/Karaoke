export type PartySong = { videoId: string; title: string; artist: string; popularityStars?: number }

export function PartySongPopularity({ stars }: { stars?: number }) {
  if (stars === undefined || !Number.isInteger(stars) || stars < 1 || stars > 5) return null
  const label = `Popularity: ${stars} out of 5 stars, based on ListenBrainz listeners`
  return <span role="img" aria-label={label} title={label} className="inline-block whitespace-nowrap text-xs tracking-wide align-middle text-amber-300">
    <span aria-hidden="true">{'★'.repeat(stars)}<span className="text-white/50">{'☆'.repeat(5 - stars)}</span></span>
  </span>
}
