import { useEffect, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { HeartPulse } from "lucide-react";
import { useHAStore } from "../../store/ha-store";
import { ChipGroup } from "../controls/vacuum/ChipGroup";
import { HEALTH_METRICS, sameValues, toWeighIns } from "../../lib/health";
import type { HealthMetric, HealthProfile, StatRow, WeighIn } from "../../lib/health";

const RANGES = [
  { value: 30, label: "Mes" },
  { value: 90, label: "3 meses" },
  { value: 365, label: "Año" },
  { value: 0, label: "Todo" },
];
const TABLE_METRICS = HEALTH_METRICS.slice(0, 5);
const DAY = 86_400_000;

type Metric = (typeof HEALTH_METRICS)[number];

const fmt = (v: number | undefined, m: Metric) =>
  v === undefined ? "—" : v.toLocaleString("es-UY", { minimumFractionDigits: m.digits, maximumFractionDigits: m.digits });
const fmtDate = (t: number, opts: Intl.DateTimeFormatOptions) => new Date(t).toLocaleDateString("es-UY", opts);

/** Weigh-ins of one person from HA's long-term statistics, plus the latest one (not in the statistics until the hour ends) */
function useWeighIns(prefix: string) {
  const connection = useHAStore((s) => s.connection);
  const entities = useHAStore((s) => s.entities);
  const lastMeasured = entities[`${prefix}_last_measurement`]?.state;
  const [loaded, setLoaded] = useState<{ prefix: string; rows: WeighIn[]; error: boolean } | null>(null);

  useEffect(() => {
    if (!connection) return;
    let cancelled = false;
    connection
      .sendMessagePromise<Record<string, StatRow[]>>({
        type: "recorder/statistics_during_period",
        start_time: "2020-01-01T00:00:00Z",
        statistic_ids: HEALTH_METRICS.map((m) => `${prefix}_${m.key}`),
        period: "hour",
        types: ["mean", "min", "max"],
      })
      .then((res) => {
        const stats = Object.fromEntries(HEALTH_METRICS.map((m) => [m.key, res[`${prefix}_${m.key}`]]));
        if (!cancelled) setLoaded({ prefix, rows: toWeighIns(stats), error: false });
      })
      .catch(() => { if (!cancelled) setLoaded({ prefix, rows: [], error: true }); });
    return () => { cancelled = true; };
  }, [connection, prefix, lastMeasured]);

  const current = loaded?.prefix === prefix ? loaded : null;
  const rows = useMemo(() => {
    const stored = current?.rows ?? [];
    const time = Date.parse(lastMeasured ?? "");
    if (isNaN(time)) return stored;
    const live: WeighIn = { time };
    for (const { key } of HEALTH_METRICS) {
      const v = parseFloat(entities[`${prefix}_${key}`]?.state ?? "");
      if (!isNaN(v)) live[key] = v;
    }
    const last = stored[stored.length - 1];
    if (live.weight === undefined || (last && (time < last.time || sameValues(live, last)))) return stored;
    return [...stored, live];
  }, [current, lastMeasured, entities, prefix]);

  return { rows, loading: !current, error: current?.error ?? false };
}

export function HealthCard({ profiles }: { profiles: HealthProfile[] }) {
  const [prefix, setPrefix] = useState(profiles[0]?.prefix ?? "");
  const [metricKey, setMetricKey] = useState<HealthMetric>("weight");
  const [range, setRange] = useState(365);
  const [now] = useState(() => Date.now());
  const { rows, loading, error } = useWeighIns(prefix);

  const metric = HEALTH_METRICS.find((m) => m.key === metricKey)!;
  const visible = range ? rows.filter((r) => r.time >= now - range * DAY) : rows;
  const points = visible.filter((r) => r[metricKey] !== undefined);
  const last = rows[rows.length - 1];

  return (
    <div className="bg-bg-secondary rounded-2xl p-5 border border-border-main space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <HeartPulse size={20} className="text-accent-blue" />
          <h3 className="text-text-primary font-semibold">Salud</h3>
          {last && (
            <span className="text-xs text-text-secondary">
              Último pesaje: {fmtDate(last.time, { day: "2-digit", month: "short", year: "numeric" })}
            </span>
          )}
        </div>
        <ChipGroup options={profiles.map((p) => ({ value: p.prefix, label: p.name }))} value={prefix} onChange={(v) => v && setPrefix(v)} />
      </div>

      {loading ? (
        <div className="h-64 rounded-xl bg-bg-tertiary animate-pulse" />
      ) : error || !last ? (
        <p className="text-sm text-text-secondary py-8 text-center">
          {error ? "No se pudo leer el historial de Home Assistant." : "Todavía no hay pesajes."}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {HEALTH_METRICS.map((m) => {
              // Weight-only weigh-ins have no composition: show the last one that has it
              const known = rows.filter((r) => r[m.key] !== undefined);
              const value = known[known.length - 1]?.[m.key];
              const prev = known[known.length - 2]?.[m.key];
              const delta = value !== undefined && prev !== undefined ? value - prev : undefined;
              const active = m.key === metricKey;
              return (
                <button
                  key={m.key}
                  onClick={() => setMetricKey(m.key)}
                  aria-pressed={active}
                  className={`text-left rounded-xl p-3 border transition-colors ${active ? "bg-accent-blue/10 border-accent-blue" : "bg-bg-tertiary border-transparent"}`}
                >
                  <p className="text-xs text-text-secondary truncate">{m.label}</p>
                  <p className="text-lg font-semibold text-text-primary tabular-nums">
                    {fmt(value, m)} <span className="text-xs font-normal text-text-secondary">{m.unit}</span>
                  </p>
                  <p className="text-xs text-text-secondary tabular-nums">
                    {delta === undefined ? "—" : `${delta > 0 ? "+" : ""}${fmt(delta, m)} vs. anterior`}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-text-primary font-medium">
              {metric.label}{metric.unit && <span className="text-text-secondary font-normal"> ({metric.unit})</span>}
            </p>
            <ChipGroup options={RANGES} value={range} onChange={(v) => v !== undefined && setRange(v)} />
          </div>

          {points.length === 0 ? (
            <p className="text-sm text-text-secondary py-8 text-center">Sin pesajes en este período.</p>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--color-border)" />
                <XAxis
                  dataKey="time"
                  type="number"
                  scale="time"
                  domain={["dataMin", "dataMax"]}
                  tickFormatter={(t: number) => fmtDate(t, range ? { day: "numeric", month: "short" } : { month: "short", year: "2-digit" })}
                  tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={40}
                />
                <YAxis
                  domain={["auto", "auto"]}
                  allowDecimals={metric.digits > 0}
                  tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                />
                <Tooltip
                  contentStyle={{ background: "var(--color-bg-secondary)", border: "1px solid var(--color-border)", borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: "var(--color-text-secondary)" }}
                  itemStyle={{ color: "var(--color-text-primary)" }}
                  labelFormatter={(t) => fmtDate(Number(t), { day: "2-digit", month: "short", year: "numeric" })}
                  formatter={(v) => [`${fmt(Number(v), metric)} ${metric.unit}`, metric.label]}
                />
                <Line dataKey={metricKey} stroke="#3b82f6" strokeWidth={2} dot={{ r: 4, fill: "#3b82f6", strokeWidth: 0 }} activeDot={{ r: 6 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          )}

          <div className="max-h-72 overflow-auto [scrollbar-width:thin] [scrollbar-color:var(--color-text-secondary)_transparent] border-t border-border-main">
            <table className="w-full text-sm tabular-nums">
              <thead className="sticky top-0 bg-bg-secondary text-xs text-text-secondary">
                <tr>
                  <th className="text-left font-medium py-2 pr-3">Fecha</th>
                  {TABLE_METRICS.map((m) => <th key={m.key} className="text-right font-medium py-2 pl-3 whitespace-nowrap">{m.label} ({m.unit})</th>)}
                </tr>
              </thead>
              <tbody>
                {[...visible].reverse().map((r) => (
                  <tr key={r.time} className="border-t border-border-main text-text-primary">
                    <td className="py-2 pr-3 whitespace-nowrap">{fmtDate(r.time, { day: "2-digit", month: "short", year: "numeric" })}</td>
                    {TABLE_METRICS.map((m) => <td key={m.key} className="text-right py-2 pl-3">{fmt(r[m.key], m)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
