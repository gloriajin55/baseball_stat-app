import React, { useState } from 'react';
import { useI18n } from '../lib/i18n';

export interface ChartDataPoint {
  label: string;
  value: number;
  sublabel?: string;
}

interface TrendChartProps {
  title: string;
  unit?: string;
  data: ChartDataPoint[];
  color?: string;
  decimals?: number;
  emptyText?: string;
}

export function TrendLineChart({
  title,
  unit = '',
  data,
  color = '#16a34a',
  decimals = 3,
  emptyText,
}: TrendChartProps) {
  const { tr } = useI18n();
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const resolvedEmptyText = emptyText ?? tr('표시할 경기 데이터가 아직 없습니다.', 'No data available yet.');

  if (!data || data.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h4>
        <div className="h-44 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
          {resolvedEmptyText}
        </div>
      </div>
    );
  }

  const width = 520;
  const height = 180;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const vals = data.map((d) => d.value);
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const span = rawMax - rawMin || (rawMax === 0 ? 1 : rawMax * 0.2);
  const minV = Math.max(0, rawMin - span * 0.15);
  const maxV = rawMax + span * 0.15;

  const coords = data.map((d, i) => {
    const x = data.length === 1 ? padL + plotW / 2 : padL + (i / (data.length - 1)) * plotW;
    const ratio = maxV === minV ? 0.5 : (d.value - minV) / (maxV - minV);
    const y = padT + plotH - ratio * plotH;
    return { x, y, ...d };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const areaPath =
    coords.length > 1
      ? `M ${coords[0].x},${padT + plotH} L ${coords.map((c) => `${c.x},${c.y}`).join(' L ')} L ${
          coords[coords.length - 1].x
        },${padT + plotH} Z`
      : '';

  const activePoint = activeIdx !== null ? coords[activeIdx] : coords[coords.length - 1];

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
      <div className="flex items-baseline justify-between gap-4 mb-3">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h4>
        <div className="text-right">
          <span className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {activePoint.value.toFixed(decimals)}
            {unit}
          </span>
          <span className="ml-2 text-xs text-slate-500 dark:text-slate-400 truncate max-w-[160px] inline-block align-bottom">
            {activePoint.label}
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-44 overflow-visible">
        {[0, 0.5, 1].map((t, idx) => {
          const y = padT + plotH * (1 - t);
          const v = minV + (maxV - minV) * t;
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums"
              >
                {v.toFixed(decimals)}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill={color} fillOpacity={0.1} />}
        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke={color}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}

        {coords.map((c, idx) => {
          const isSelected = activeIdx === idx || (activeIdx === null && idx === coords.length - 1);
          return (
            <g
              key={idx}
              className="cursor-pointer"
              onMouseEnter={() => setActiveIdx(idx)}
              onClick={() => setActiveIdx(idx)}
            >
              <circle cx={c.x} cy={c.y} r={12} fill="transparent" />
              <circle
                cx={c.x}
                cy={c.y}
                r={isSelected ? 5 : 3.5}
                fill={isSelected ? color : '#ffffff'}
                stroke={color}
                strokeWidth={2}
              />
              {(coords.length <= 8 || idx === 0 || idx === coords.length - 1 || idx % 2 === 0) && (
                <text
                  x={c.x}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                >
                  {c.label.slice(0, 10)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function BarComparisonChart({
  title,
  data,
  color = '#0f766e',
  decimals = 0,
  emptyText,
}: TrendChartProps) {
  const { tr } = useI18n();
  const resolvedEmptyText = emptyText ?? tr('표시할 데이터가 아직 없습니다.', 'No data available yet.');
  if (!data || data.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h4>
        <div className="h-44 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
          {resolvedEmptyText}
        </div>
      </div>
    );
  }

  const maxVal = Math.max(...data.map((d) => d.value), 1);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">{title}</h4>
      <div className="flex items-end gap-3 h-40 pt-4">
        {data.map((d, i) => {
          const pct = Math.max(4, Math.round((d.value / maxVal) * 100));
          return (
            <div key={i} className="flex-1 flex flex-col items-center justify-end h-full min-w-0">
              <span className="text-xs font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300 mb-1">
                {d.value.toFixed(decimals)}
              </span>
              <div className="w-full max-w-[40px] flex-1 flex items-end">
                <div
                  className="w-full rounded-t-md transition-all"
                  style={{ height: `${pct}%`, backgroundColor: color }}
                />
              </div>
              <span className="mt-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate w-full text-center">
                {d.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
