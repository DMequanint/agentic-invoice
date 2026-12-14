export type MetricLabels = Record<string, string | number | undefined>;

const MAX_SERIES_PER_METRIC = 200;
const MAX_LABEL_VALUE_LENGTH = 120;
const MAX_HISTOGRAM_SAMPLES = 2048;

export interface HistogramSnapshot {
  count: number;
  sum: number;
  max: number;
  p50: number | null;
  p95: number | null;
  p99: number | null;
}

export interface MetricsSnapshot {
  generatedAt: string;
  counters: Record<string, number>;
  gauges: Record<string, number>;
  histograms: Record<string, HistogramSnapshot>;
  droppedSeries: number;
}

interface Labeled<T> {
  labels: MetricLabels;
  value: T;
}

interface HistogramSeries {
  count: number;
  sum: number;
  max: number;
  samples: number[];
}

function sanitizeLabelValue(value: string | number): string {
  return String(value)
    .replace(/[\r\n\t]/g, " ")
    .slice(0, MAX_LABEL_VALUE_LENGTH);
}

export function seriesKey(labels: MetricLabels): string {
  return Object.entries(labels)
    .filter((entry): entry is [string, string | number] => entry[1] !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([name, value]) => `${name}="${sanitizeLabelValue(value)}"`)
    .join(",");
}

function metricKey(name: string, labels: MetricLabels): string {
  const key = seriesKey(labels);
  return key ? `${name}{${key}}` : name;
}

function escapeLabelValue(value: string | number): string {
  return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
}

function formatLabels(labels: MetricLabels): string {
  const entries = Object.entries(labels)
    .filter((entry): entry is [string, string | number] => entry[1] !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  if (entries.length === 0) return "";
  return `{${entries.map(([name, value]) => `${name}="${escapeLabelValue(value)}"`).join(",")}}`;
}

function percentile(sorted: number[], fraction: number): number | null {
  if (sorted.length === 0) return null;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[index] ?? null;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export class MetricsRegistry {
  private readonly counters = new Map<string, Map<string, Labeled<number>>>();
  private readonly gauges = new Map<string, Map<string, Labeled<number>>>();
  private readonly histograms = new Map<string, Map<string, Labeled<HistogramSeries>>>();
  private droppedSeries = 0;

  private lookup<T>(
    store: Map<string, Map<string, Labeled<T>>>,
    name: string,
    labels: MetricLabels,
    create: () => T,
  ): Labeled<T> | null {
    let byKey = store.get(name);
    if (!byKey) {
      byKey = new Map<string, Labeled<T>>();
      store.set(name, byKey);
    }
    const key = seriesKey(labels);
    const existing = byKey.get(key);
    if (existing) return existing;
    if (byKey.size >= MAX_SERIES_PER_METRIC) {
      this.droppedSeries += 1;
      return null;
    }
    const entry: Labeled<T> = { labels: { ...labels }, value: create() };
    byKey.set(key, entry);
    return entry;
  }

  increment(name: string, labels: MetricLabels = {}, amount = 1): void {
    const entry = this.lookup(this.counters, name, labels, () => 0);
    if (entry) entry.value += amount;
  }

  gauge(name: string, value: number, labels: MetricLabels = {}): void {
    const entry = this.lookup(this.gauges, name, labels, () => 0);
    if (entry) entry.value = value;
  }

  observe(name: string, value: number, labels: MetricLabels = {}): void {
    const entry = this.lookup(this.histograms, name, labels, () => ({
      count: 0,
      sum: 0,
      max: 0,
      samples: [] as number[],
    }));
    if (!entry) return;
    const target = entry.value;
    target.count += 1;
    target.sum += value;
    target.max = Math.max(target.max, value);
    if (target.samples.length < MAX_HISTOGRAM_SAMPLES) {
      target.samples.push(value);
    } else {
      target.samples[Math.floor(Math.random() * MAX_HISTOGRAM_SAMPLES)] = value;
    }
  }

  snapshot(): MetricsSnapshot {
    const counters: Record<string, number> = {};
    for (const [name, byKey] of this.counters) {
      for (const { labels, value } of byKey.values()) counters[metricKey(name, labels)] = value;
    }
    const gauges: Record<string, number> = {};
    for (const [name, byKey] of this.gauges) {
      for (const { labels, value } of byKey.values()) gauges[metricKey(name, labels)] = value;
    }
    const histograms: Record<string, HistogramSnapshot> = {};
    for (const [name, byKey] of this.histograms) {
      for (const { labels, value } of byKey.values()) {
        const sorted = [...value.samples].sort((left, right) => left - right);
        histograms[metricKey(name, labels)] = {
          count: value.count,
          sum: round(value.sum),
          max: round(value.max),
          p50: percentile(sorted, 0.5),
          p95: percentile(sorted, 0.95),
          p99: percentile(sorted, 0.99),
        };
      }
    }
    return {
      generatedAt: new Date().toISOString(),
      counters,
      gauges,
      histograms,
      droppedSeries: this.droppedSeries,
    };
  }

  renderPrometheus(): string {
    const lines: string[] = [];
    for (const [name, byKey] of this.counters) {
      lines.push(`# TYPE ${name} counter`);
      for (const { labels, value } of byKey.values()) {
        lines.push(`${name}${formatLabels(labels)} ${value}`);
      }
    }
    for (const [name, byKey] of this.gauges) {
      lines.push(`# TYPE ${name} gauge`);
      for (const { labels, value } of byKey.values()) {
        lines.push(`${name}${formatLabels(labels)} ${value}`);
      }
    }
    for (const [name, byKey] of this.histograms) {
      lines.push(`# TYPE ${name} summary`);
      for (const { labels, value } of byKey.values()) {
        const sorted = [...value.samples].sort((left, right) => left - right);
        for (const quantile of [0.5, 0.95, 0.99]) {
          const sample = percentile(sorted, quantile) ?? 0;
          lines.push(`${name}${formatLabels({ ...labels, quantile: String(quantile) })} ${sample}`);
        }
        lines.push(`${name}_count${formatLabels(labels)} ${value.count}`);
        lines.push(`${name}_sum${formatLabels(labels)} ${value.sum}`);
      }
    }
    return `${lines.join("\n")}\n`;
  }

  reset(): void {
    this.counters.clear();
    this.gauges.clear();
    this.histograms.clear();
    this.droppedSeries = 0;
  }
}

export const metrics = new MetricsRegistry();
