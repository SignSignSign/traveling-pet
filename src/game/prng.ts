export function mulberry32(seed: number) {
  let value = seed >>> 0
  return () => {
    value += 0x6d2b79f5
    let t = value
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function range(random: () => number, min: number, max: number) {
  return min + (max - min) * random()
}

export function pick<T>(random: () => number, values: readonly T[]) {
  return values[Math.floor(random() * values.length) % values.length]
}
