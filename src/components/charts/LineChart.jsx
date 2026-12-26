// Lines over the time. The mouse, the finger or the arrows of the keyboard show the numbers of a point.
// - labels: the name of each point. series: [{ name, tone, values, isDashed }], with null where there is nothing.
// - band: { low, high }, the space where it may end. ticks: [{ at, label }], the names under the chart.
// - format, formatScale: how a number is written in the box and in the scale.
import { useEffect, useRef, useState } from "react";
import { formatThousands, getScale } from "../../utils/businessSummaryView";
import "./charts.css";

const HEIGHT = 236;
const TOP = 16;
const BOTTOM = 30;
const SCALE = 52;
const START = SCALE + 10;
const END = 12;
const ROOM_FOR_A_NAME = 52;

export default function LineChart({ label, labels, series, band, ticks, format, formatScale = formatThousands }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(600);
  const [at, setAt] = useState(null);
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const last = labels.length - 1;
  const lines = getScale(Math.max(...series.flatMap((line) => line.values), ...(band?.high || [])), 4);
  const top = lines.at(-1);
  const x = (index) => START + (index / Math.max(1, last)) * (width - START - END);
  const y = (value) => TOP + (1 - value / top) * (HEIGHT - TOP - BOTTOM);
  const pointAt = (value, index) => `${x(index).toFixed(1)} ${y(value).toFixed(1)}`;
  const draw = (values) => values.reduce((path, value, index) => (value === null ? path : `${path}${path && values[index - 1] !== null ? "L" : "M"}${pointAt(value, index)}`), "");
  const keep = (index) => Math.max(0, Math.min(last, index));
  const look = (event) => {
    const { left } = event.currentTarget.getBoundingClientRect();
    setAt(keep(Math.round(((event.clientX - left - START) / (width - START - END)) * last)));
  };
  const onKeyDown = (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setAt((current) => keep((current ?? (step > 0 ? -1 : last + 1)) + step));
  };
  // On a phone only half of the names fit.
  const names = ticks.length > 4 && width / ticks.length < ROOM_FOR_A_NAME ? ticks.filter((_, index) => (ticks.length - 1 - index) % 2 === 0) : ticks;
  const shown = at === null ? [] : series.filter((line) => line.values[at] !== null && line.values[at] !== undefined);
  const inBand = band ? band.high.flatMap((value, index) => (value === null ? [] : [index])) : [];
  return (
    <div ref={ref} className="cg-line" tabIndex={0} role="img" aria-label={label} onPointerMove={look} onPointerDown={look} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={onKeyDown}>
      <svg width={width} height={HEIGHT} aria-hidden="true">
        {lines.map((line) => (
          <g key={line}>
            <line x1={SCALE} x2={width} y1={y(line)} y2={y(line)} />
            <text x={0} y={y(line) + 4}>{formatScale(line)}</text>
          </g>
        ))}
        {names.map((tick) => <text key={tick.at} x={x(tick.at)} y={HEIGHT - 6} textAnchor={tick.at === 0 ? "start" : tick.at === last ? "end" : "middle"}>{tick.label}</text>)}
        {inBand.length > 1 && <path className="cg-line__band" d={`M${[...inBand.map((index) => pointAt(band.high[index], index)), ...inBand.reverse().map((index) => pointAt(band.low[index], index))].join("L")}Z`} />}
        {at !== null && <line x1={x(at)} x2={x(at)} y1={TOP} y2={HEIGHT - BOTTOM} className="cg-line__at" />}
        {series.map((line) => <path key={line.name} data-cg-tone={line.tone} className={line.isDashed ? "is-dashed" : undefined} d={draw(line.values)} />)}
        {shown.map((line) => <circle key={line.name} data-cg-tone={line.tone} cx={x(at)} cy={y(line.values[at])} r={5} />)}
      </svg>
      {shown.length > 0 && (
        <span className="cg-tip cg-tip--shown" role="status" style={x(at) > width * 0.6 ? { right: width - x(at) + 12 } : { left: x(at) + 12 }}>
          <b>{labels[at]}</b>
          {shown.map((line) => <span key={line.name}><i data-cg-tone={line.tone} />{line.name} {format(line.values[at])}</span>)}
          {band && band.high[at] !== null && band.high[at] !== band.low[at] && <span>Entre {format(band.low[at])} y {format(band.high[at])}</span>}
        </span>
      )}
    </div>
  );
}
