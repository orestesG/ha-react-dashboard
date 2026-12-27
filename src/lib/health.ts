/** One person's Bodymiscale profile. `prefix`: common part of its sensor ids (`<prefix>_weight`, `<prefix>_body_fat`…) */
export interface HealthProfile {
  name:   string
  prefix: string
}

export const HEALTH_METRICS = [
  { key: 'weight',               label: 'Peso',             unit: 'kg',   digits: 1 },
  { key: 'body_fat',             label: 'Grasa',            unit: '%',    digits: 1 },
  { key: 'muscle_mass',          label: 'Músculo',          unit: 'kg',   digits: 1 },
  { key: 'water',                label: 'Agua',             unit: '%',    digits: 1 },
  { key: 'lean_body_mass',       label: 'Masa magra',       unit: 'kg',   digits: 1 },
  { key: 'skeletal_muscle_mass', label: 'Músc. esquelético', unit: 'kg',  digits: 1 },
  { key: 'protein',              label: 'Proteína',         unit: '%',    digits: 1 },
  { key: 'bone_mass',            label: 'Hueso',            unit: 'kg',   digits: 1 },
  { key: 'visceral_fat',         label: 'Grasa visceral',   unit: '',     digits: 0 },
  { key: 'bmi',                  label: 'IMC',              unit: '',     digits: 1 },
  { key: 'basal_metabolism',     label: 'Metab. basal',     unit: 'kcal', digits: 0 },
  { key: 'metabolic_age',        label: 'Edad corporal',    unit: 'años', digits: 0 },
] as const

export type HealthMetric = (typeof HEALTH_METRICS)[number]['key']
export type WeighIn = { time: number } & Partial<Record<HealthMetric, number>>

export interface StatRow { start: number; mean?: number | null; min?: number | null; max?: number | null }

const HOUR = 3_600_000

/**
 * HA's hourly statistics → one entry per weigh-in. Between weigh-ins the sensors keep their value, so HA
 * repeats it every hour: repeats are dropped. The hour of a weigh-in averages the old and new values, so
 * its value is read from the next hour.
 */
export function toWeighIns(stats: Partial<Record<HealthMetric, StatRow[]>>): WeighIn[] {
  const rows = new Map<number, WeighIn>()
  for (const { key } of HEALTH_METRICS) {
    const list = stats[key] ?? []
    list.forEach((r, i) => {
      const next = list[i + 1]
      const mixed = r.min !== r.max && next?.start === r.start + HOUR
      const value = mixed ? next.mean : r.mean
      if (value == null) return
      const row = rows.get(r.start) ?? { time: r.start }
      row[key] = value
      rows.set(r.start, row)
    })
  }
  const sorted = [...rows.values()].filter((r) => r.weight !== undefined).sort((a, b) => a.time - b.time)
  // Same values more than a day apart are two weigh-ins, not a repeat
  return sorted.filter((r, i) => i === 0 || r.time - sorted[i - 1].time > 24 * HOUR || !sameValues(r, sorted[i - 1]))
}

export function sameValues(a: WeighIn, b: WeighIn): boolean {
  return HEALTH_METRICS.every(({ key }) => {
    const x = a[key], y = b[key]
    return x === y || (x !== undefined && y !== undefined && Math.abs(x - y) < 1e-6)
  })
}
