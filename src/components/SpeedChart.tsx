import React, { useMemo, useState } from 'react';
import { SpeedSample } from '../types';

interface SpeedChartProps {
  samples: SpeedSample[];
  crashThresholdKmh: number;
}

export const SpeedChart: React.FC<SpeedChartProps> = ({ samples, crashThresholdKmh }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 640;
  const height = 148;
  const padL = 38;
  const padR = 14;
  const padT = 14;
  const padB = 24;

  const { speedPath, limitPath, areaPath, maxY, points } = useMemo(() => {
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const safeSamples = samples.length > 0 ? samples : [{ t: Date.now(), speedKmh: 0, limitKmh: 50 }];
    const peak = Math.max(
      100,
      crashThresholdKmh + 20,
      ...safeSamples.map((s) => Math.max(s.speedKmh, s.limitKmh ?? 0))
    );
    const maxVal = Math.ceil(peak / 20) * 20;

    const toX = (i: number) =>
      safeSamples.length <= 1 ? padL : padL + (i / (safeSamples.length - 1)) * plotW;
    const toY = (val: number) => padT + plotH - (val / maxVal) * plotH;

    const pts = safeSamples.map((s, i) => ({
      x: toX(i),
      y: toY(s.speedKmh),
      limitY: s.limitKmh !== null ? toY(s.limitKmh) : null,
      speedKmh: s.speedKmh,
      limitKmh: s.limitKmh,
      t: s.t,
    }));

    const sPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const aPath =
      pts.length > 1
        ? `${sPath} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
        : '';

    let lPath = '';
    let drawing = false;
    for (const p of pts) {
      if (p.limitY !== null) {
        lPath += `${drawing ? 'L' : 'M'} ${p.x.toFixed(1)} ${p.limitY.toFixed(1)} `;
        drawing = true;
      } else {
        drawing = false;
      }
    }

    return { speedPath: sPath, limitPath: lPath.trim(), areaPath: aPath, maxY: maxVal, points: pts };
  }, [samples, crashThresholdKmh]);

  const yTicks = [0, Math.round(maxY / 2), maxY];
  const thresholdY = padT + (height - padT - padB) - (crashThresholdKmh / maxY) * (height - padT - padB);
  const activePt = hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null;

  return (
    <div className="relative w-full h-full flex flex-col">
      <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5">
        <span className="font-medium text-slate-300">Speed vs Zone Limit (km/h)</span>
        <div className="flex items-center gap-3 font-mono">
          <span className="text-cyan-400">― Speed</span>
          <span className="text-amber-400">┄ Zone Limit</span>
          <span className="text-rose-400">┄ Crash Threshold {crashThresholdKmh}</span>
        </div>
      </div>

      <div className="relative flex-1 min-h-[128px]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full cursor-crosshair select-none"
          preserveAspectRatio="none"
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            if (points.length < 2) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * width;
            const clamped = Math.max(padL, Math.min(width - padR, relX));
            const ratio = (clamped - padL) / (width - padL - padR);
            const idx = Math.round(ratio * (points.length - 1));
            setHoverIdx(Math.max(0, Math.min(points.length - 1, idx)));
          }}
        >
          <defs>
            <linearGradient id="rbSpeedFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#06B6D4" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {yTicks.map((tick) => {
            const y = padT + (height - padT - padB) - (tick / maxY) * (height - padT - padB);
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="#1E293B"
                  strokeWidth="1"
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 text-[10px] font-mono"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {crashThresholdKmh <= maxY && (
            <line
              x1={padL}
              y1={thresholdY}
              x2={width - padR}
              y2={thresholdY}
              stroke="#EF4444"
              strokeOpacity="0.55"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
          )}

          {areaPath && <path d={areaPath} fill="url(#rbSpeedFill)" />}
          {limitPath && (
            <path
              d={limitPath}
              fill="none"
              stroke="#F59E0B"
              strokeWidth="1.75"
              strokeDasharray="5 4"
            />
          )}
          <path d={speedPath} fill="none" stroke="#06B6D4" strokeWidth="2.25" />

          {activePt && (
            <g>
              <line
                x1={activePt.x}
                y1={padT}
                x2={activePt.x}
                y2={height - padB}
                stroke="#475569"
                strokeWidth="1"
              />
              <circle cx={activePt.x} cy={activePt.y} r="4" fill="#06B6D4" stroke="#070B12" strokeWidth="2" />
            </g>
          )}

          <text x={padL} y={height - 6} className="fill-slate-500 text-[10px] font-mono">
            -60s
          </text>
          <text x={width - padR} y={height - 6} textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
            Now
          </text>
        </svg>

        {activePt && (
          <div className="pointer-events-none absolute top-1 right-2 bg-[#070B12]/95 border border-[#1E293B] rounded px-2.5 py-1 text-[11px] font-mono text-slate-200 flex items-center gap-2.5">
            <span>{activePt.speedKmh.toFixed(1)} km/h</span>
            {activePt.limitKmh !== null && (
              <span className={activePt.speedKmh > activePt.limitKmh ? 'text-amber-400' : 'text-slate-400'}>
                Limit {activePt.limitKmh}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
