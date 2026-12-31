import { memo, useState } from "react";
import Artwork from "../../assets/images/login-artwork.svg";
import "./LoginArt.css";

const CYAN = "#1BB4E9";
const MAGENTA = "#E8399A";
const YELLOW = "#FFE600";
const INK = "#091127";

// Three parallel lanes, 22 units apart, that end on the order card.
const LANES = [CYAN, MAGENTA, YELLOW].map((color, index) => {
  const d = index * 22;
  const [outer, inner] = [370 - d, 130 - d];
  return {
    color,
    path: `M${1070 - d} -900V480A${outer} ${outer} 0 0 1 700 ${850 - d}H600A${outer} ${outer} 0 0 1 ${230 + d} 480V310A${inner} ${inner} 0 0 1 360 ${180 + d}H396A${inner} ${inner} 0 0 1 ${526 - d} 310V320`,
  };
});

// `stop` is where the area sits along the ticket route, as a percentage of its length (see LoginArt.css).
const AREAS = [
  { x: 1048, y: 300, color: CYAN, stop: 15.73, icon: "M6 3h9l4 4v14H6zM9 12h6M9 16h6" },
  { x: 946, y: 726, color: MAGENTA, stop: 35.54, icon: "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" },
  { x: 650, y: 828, color: YELLOW, stop: 49.67, icon: "M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM9.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0" },
  { x: 354, y: 726, color: CYAN, stop: 63.79, icon: "M2 20h20M4 20V9l5 3V9l5 3V5h6v15" },
  { x: 252, y: 380, color: MAGENTA, stop: 80.11, icon: "M1 4h14v12H1zM15 9h4l4 4v3h-8M4 18.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M17 18.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0" },
];
const STOPS = [0, ...AREAS.map((area) => area.stop), 98];
const DELIVERED = AREAS.length + 1;

const ORDER_STATUS = ["Nueva orden", "En diseño", "En caja", "En producción", "En entrega", "Entregada"];
const TRACKING_STATUS = ["Recibido", "En diseño", "En pago", "En producción", "En entrega", "Entregado"];
const TRACKING_STEPS = ["Recibido", "Diseño", "Pago", "Producción", "Entrega"];

const lit = (isOn, className = "") => `login-art-lit ${className}${isOn ? " is-on" : ""}`;
const statusIndex = (step) => Math.max(step - 1, 0);

const Rings = ({ x, y, radii, width }) => (
  <>
    <circle cx={x} cy={y} r={radii[0]} fill="none" stroke={CYAN} strokeWidth={width} />
    <circle cx={x} cy={y} r={radii[1]} fill="none" stroke={MAGENTA} strokeWidth={width} />
    <circle cx={x} cy={y} r={radii[2]} fill={YELLOW} />
  </>
);

const AreaBadge = ({ x, y, icon, fill, iconColor }) => (
  <>
    <circle cx={x} cy={y} r="42" fill={fill} stroke={INK} strokeWidth="8" />
    <path d={icon} transform={`translate(${x - 20} ${y - 20}) scale(1.667)`} fill="none" stroke={iconColor} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
  </>
);

const OrderCard = ({ step }) => (
  <g transform="translate(-96 -60)">
    <rect x="410" y="340" width="380" height="352" rx="30" fill="#14204A" transform="rotate(-6 600 516)" />
    <rect x="410" y="340" width="380" height="352" rx="30" fill="#22315F" transform="rotate(3 600 516)" />
    <rect x="410" y="336" width="380" height="356" rx="30" fill="#FFFFFF" />
    <rect x="556" y="324" width="88" height="24" rx="12" fill="#B9C2D6" />
    <text x="434" y="382" fill="#4A5577" fontSize="18" fontWeight="600">Orden NP-2481</text>
    <text key={statusIndex(step)} className="login-art-status" x="434" y="418" fill={INK} fontSize="32">{ORDER_STATUS[statusIndex(step)]}</text>
    <clipPath id="login-art-photo"><rect x="434" y="436" width="332" height="166" rx="16" /></clipPath>
    <g clipPath="url(#login-art-photo)">
      <image href={Artwork} x="434" y="436" width="332" height="166" />
      <rect className={`login-art-cover${step >= 2 ? " is-open" : ""}`} x="434" y="436" width="332" height="166" fill="#E6EAF2" />
    </g>
    <text x="434" y="634" fill={INK} fontSize="19" fontWeight="700">Vinil de vitrina</text>
    <text x="766" y="634" textAnchor="end" fill="#4A5577" fontSize="17" fontWeight="500">Entrega 23 dic</text>
    {AREAS.map(({ color }, index) => (
      <g key={index} fill={color}>
        <rect x={434 + index * 68} y="652" width="60" height="12" rx="6" fill="#DDE2EC" />
        <rect className={lit(step > index)} x={434 + index * 68} y="652" width="60" height="12" rx="6" />
      </g>
    ))}
    <g className={lit(step === DELIVERED, "login-art-pop")}>
      <circle cx="736" cy="392" r="34" fill="#FFFFFF" />
      <Rings x={736} y={392} radii={[27, 20, 14]} width={5} />
      <path d="M729 392l5 5 9-10" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  </g>
);

const TrackingPhone = ({ step }) => (
  <g className="login-art-phone" transform="translate(-127 -228.6) scale(1.3)">
    {step > 0 && <rect key={step} className="login-art-ripple" x="650" y="222" width="206" height="428" rx="36" fill="none" stroke={CYAN} strokeWidth="5" />}
    <rect x="650" y="222" width="206" height="428" rx="36" fill={INK} />
    <rect x="652" y="224" width="202" height="424" rx="34" fill="none" stroke="#5A668A" strokeWidth="4" />
    <rect x="660" y="232" width="186" height="408" rx="27" fill="#EEF0F6" />
    <rect x="729" y="239" width="48" height="8" rx="4" fill={INK} />
    <rect x="668" y="256" width="170" height="34" rx="17" fill="#FFFFFF" />
    <Rings x={686} y={273} radii={[11, 7.5, 4.5]} width={3} />
    <text x="704" y="278" fill={INK} fontSize="14" fontWeight="700">NeonPrint</text>
    <circle cx="822" cy="273" r="5" fill="#2FA85A" />
    <rect x="668" y="298" width="170" height="106" rx="20" fill="#10162F" />
    <text x="682" y="324" fill="#B9C0D9" fontSize="13" fontWeight="600">Tu pedido</text>
    <text key={`status-${statusIndex(step)}`} className="login-art-status" x="682" y="350" fill="#FFFFFF" fontSize="19">{TRACKING_STATUS[statusIndex(step)]}</text>
    <rect x="668" y="412" width="170" height="220" rx="20" fill="#FFFFFF" />
    <path d="M688 446V610" stroke="#DDE2EC" strokeWidth="3" />
    {TRACKING_STEPS.map((label, index) => {
      const y = 446 + index * 41;
      const isDone = step > index;
      return (
        <g key={label}>
          <rect x={682 + index * 29} y="374" width="25" height="8" rx="4" fill="#FFFFFF" fillOpacity=".16" />
          <rect className={lit(isDone)} x={682 + index * 29} y="374" width="25" height="8" rx="4" fill="#6AABF1" />
          <circle cx="688" cy={y} r="11" fill="#E6EAF2" />
          <g className={lit(isDone)}>
            {index > 0 && <path d={`M688 ${y - 30}V${y}`} stroke="#257DE0" strokeWidth="3" />}
            <circle cx="688" cy={y} r="11" fill="#257DE0" />
            <path d={`M683 ${y}l3.5 3.5 6.5-7`} fill="none" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </g>
          <text x="709" y={y + 5} fill={INK} fontSize="14" fontWeight="600">{label}</text>
        </g>
      );
    })}
  </g>
);

// The box is the drawing plus its margins, so it is always shown whole and clear of the panel's edges;
// only the lanes leave it, through the top.
const Layer = ({ className = "", children }) => (
  <svg className={`login-art-layer ${className}`} viewBox="180 0 940 940">{children}</svg>
);

const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;

/**
 * An order travels through the five areas while its card and the client's tracking follow.
 * There are no timers: when the ticket finishes one leg, `animationend` starts the next, so everything
 * stops with the tab. What repaints on every frame (light and ticket) lives in its own layer.
 * With reduced motion it is a still picture of the delivered order.
 */
function LoginArt() {
  const [isStill] = useState(prefersReducedMotion);
  const [step, setStep] = useState(isStill ? DELIVERED : 0);
  const nextStep = () => setStep((current) => (current === DELIVERED ? 0 : current + 1));

  return (
    <div className="login-art" role="img" aria-label="Una orden recorre Diseño, Control de facturación, Caja, Producción y Entrega, y el seguimiento del cliente se actualiza en un celular">
      <Layer>
        {LANES.map(({ color, path }) => <path key={color} className="login-art-lane" d={path} pathLength="1" stroke={color} />)}
      </Layer>
      {!isStill && (
        <Layer className="login-art-motion">
          {LANES.map(({ color, path }) => <path key={color} className="login-art-light" d={path} />)}
          <g
            key={step}
            className={`login-art-ticket${step === DELIVERED ? " is-resting" : ""}`}
            style={{ "--from": `${STOPS[step] ?? 98}%`, "--to": `${STOPS[step + 1] ?? 98}%` }}
            onAnimationEnd={nextStep}
          >
            <path d="M-23 -30H8L23 -15V24A6 6 0 0 1 17 30H-17A6 6 0 0 1 -23 24Z" fill="#FFFFFF" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
            <path d="M-10 -13H0" stroke={CYAN} />
            <path d="M-10 0H10" stroke={MAGENTA} />
            <path d="M-10 13H4" stroke={INK} />
          </g>
        </Layer>
      )}
      <Layer>
        {AREAS.map((area, index) => (
          <g key={area.icon}>
            <AreaBadge {...area} fill="#14204A" iconColor="#B9C2D6" />
            <g className={lit(step > index, "login-art-pop")}><AreaBadge {...area} fill={area.color} iconColor={INK} /></g>
          </g>
        ))}
        {[CYAN, MAGENTA, YELLOW].map((color, index) => <path key={color} d={`M690 ${444 + index * 14}H724`} stroke={color} strokeWidth="6" />)}
        <OrderCard step={step} />
        <TrackingPhone step={step} />
      </Layer>
    </div>
  );
}

export default memo(LoginArt);
