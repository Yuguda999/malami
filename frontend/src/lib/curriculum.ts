// Small curated topic-adjacency seed for the demo subject (WAEC Physics). This is NOT a
// full curriculum graph — just enough for the "Koyi na gaba" (learn next) nudge to feel
// concrete in a live demo. Extending to more subjects/topics is future work.
const NEXT_TOPIC: Record<string, string> = {
  "newton's laws": 'Karfin motsi (Momentum)',
  momentum: 'Kuzari (Energy)',
  energy: 'Aiki (Work)',
  work: 'Ikon aiki (Power)',
  power: 'Karfin nauyi (Gravity)',
  gravity: "Dokokin Newton (Newton's Laws)",
  photosynthesis: 'Numfashi na salula (Cellular respiration)',
}

function normalize(topic: string): string {
  return topic.trim().toLowerCase()
}

export function nextTopicFor(topic: string): string | null {
  const key = normalize(topic)
  for (const [k, v] of Object.entries(NEXT_TOPIC)) {
    if (key.includes(k)) return v
  }
  return null
}
