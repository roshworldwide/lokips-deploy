import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { formatAxis, formatDayShort, formatNumber } from "@/lib/format";

export function ChartFrame({
  children,
  className = "h-56",
}: {
  children: (size: { width: number; height: number }) => ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className={className}>
      {size.width > 10 && size.height > 10 ? children(size) : null}
    </div>
  );
}

interface TipRow {
  name?: string | number;
  value?: string | number | Array<string | number>;
  color?: string;
  dataKey?: string | number;
}

export function ChartTip({
  active,
  payload,
  label,
  formatValue,
}: {
  active?: boolean;
  payload?: TipRow[];
  label?: string | number;
  formatValue?: (value: number) => string;
}) {
  if (!active || !payload?.length) return null;
  const format = formatValue ?? ((value: number) => formatNumber(value));
  return (
    <div className="rounded-lg border border-line bg-card px-3 py-2 text-xs shadow-sm">
      <div className="mb-1 text-muted">{typeof label === "string" ? formatDayShort(label) : label}</div>
      {payload.map((row) => {
        const raw = Array.isArray(row.value) ? row.value[0] : row.value;
        const value = typeof raw === "number" ? raw : Number(raw);
        return (
          <div key={String(row.dataKey)} className="num flex items-center gap-2 text-ink">
            <span className="size-2 rounded-full" style={{ background: row.color ?? "var(--color-primary)" }} />
            <span>{row.name}</span>
            <span className="font-semibold">{Number.isFinite(value) ? format(value) : ""}</span>
          </div>
        );
      })}
    </div>
  );
}

export function Spark({ data }: { data: number[] }) {
  const points = data.map((value, index) => ({ i: index, v: value }));
  return (
    <ChartFrame className="h-9 w-full">
      {({ width, height }) => (
        <LineChart width={width} height={height} data={points}>
          <Line type="monotone" dataKey="v" stroke="var(--color-primary)" strokeWidth={1.5} dot={false} />
        </LineChart>
      )}
    </ChartFrame>
  );
}

function Legend({ items }: { items: { name: string; color: string; dashed?: boolean }[] }) {
  const seen = new Set<string>();
  const unique = items.filter((item) => {
    if (seen.has(item.name)) return false;
    seen.add(item.name);
    return true;
  });
  return (
    <ul className="mb-2 flex flex-wrap gap-x-3 gap-y-1">
      {unique.map((item) => (
        <li key={item.name} className="flex items-center gap-1.5 text-xs text-muted">
          <span
            className="inline-block h-2 w-4 rounded-sm"
            style={
              item.dashed
                ? { background: "transparent", borderTop: `2px dashed ${item.color}` }
                : { background: item.color }
            }
          />
          {item.name}
        </li>
      ))}
    </ul>
  );
}

export function TrendChart({
  data,
  lines,
  formatValue,
}: {
  data: Record<string, string | number>[];
  lines: { key: string; name: string; color: string; dashed?: boolean }[];
  formatValue?: (value: number) => string;
}) {
  return (
    <div>
      <Legend items={lines} />
      <ChartFrame>
        {({ width, height }) => (
          <LineChart width={width} height={height} data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="var(--color-line)" vertical={false} />
            <XAxis dataKey="t" tickFormatter={(value) => formatDayShort(String(value))} tick={{ fontSize: 11, fill: "var(--color-muted)" }} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis tickFormatter={(value) => formatAxis(Number(value))} tick={{ fontSize: 11, fill: "var(--color-muted)" }} axisLine={false} tickLine={false} width={48} />
            <Tooltip content={<ChartTip formatValue={formatValue} />} />
            {lines.map((line) => (
              <Line
                key={line.key}
                type="monotone"
                dataKey={line.key}
                name={line.name}
                stroke={line.color}
                strokeWidth={2}
                dot={false}
                strokeDasharray={line.dashed ? "4 4" : undefined}
              />
            ))}
          </LineChart>
        )}
      </ChartFrame>
    </div>
  );
}

export function Bars({
  data,
  bars,
  stacked = false,
  formatValue,
}: {
  data: Record<string, string | number>[];
  bars: { key: string; name: string; color: string; dashed?: boolean }[];
  stacked?: boolean;
  formatValue?: (value: number) => string;
}) {
  return (
    <div>
      <Legend items={bars} />
      <ChartFrame>
        {({ width, height }) => (
          <BarChart width={width} height={height} data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="var(--color-line)" vertical={false} />
            <XAxis dataKey="t" tickFormatter={(value) => formatDayShort(String(value))} tick={{ fontSize: 11, fill: "var(--color-muted)" }} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis tickFormatter={(value) => formatAxis(Number(value))} tick={{ fontSize: 11, fill: "var(--color-muted)" }} axisLine={false} tickLine={false} width={48} />
            <Tooltip content={<ChartTip formatValue={formatValue} />} />
            {bars.map((bar) => (
              <Bar key={bar.key} dataKey={bar.key} name={bar.name} fill={bar.color} stackId={stacked ? "stack" : undefined} radius={stacked ? 0 : [4, 4, 0, 0]} maxBarSize={28} />
            ))}
          </BarChart>
        )}
      </ChartFrame>
    </div>
  );
}

