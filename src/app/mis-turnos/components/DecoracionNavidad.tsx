'use client';
import React, { useEffect, useState } from 'react';
import { temaDelMes, type Tema } from '@/lib/temaMes';

/** Tema del mes, leído en el navegador (en el servidor no hay tema) */
export function useTema(): Tema {
  const [tema, setTema] = useState<Tema>(null);
  useEffect(() => setTema(temaDelMes()), []);
  return tema;
}

// Número "al azar" pero siempre igual, para que nada salte en cada dibujo
function azar(n: number) {
  const x = Math.sin(n * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

const ESTILOS = `
@keyframes dyl-nieve { from { transform: translate3d(0,-20px,0); } to { transform: translate3d(var(--deriva),var(--caida),0); } }
@keyframes dyl-brillo { 0%,100% { opacity: 1; } 50% { opacity: .6; } }
@keyframes dyl-titila { 0%,100% { opacity: .9; transform: scale(1); } 50% { opacity: .3; transform: scale(.7); } }
@media (prefers-reduced-motion: reduce) { .dyl-anim { animation: none !important; } }
`;

function Estilos() {
  return <style>{ESTILOS}</style>;
}

// ─── Copos y nieve ───────────────────────────────────────────────────────────

/** Copo de nieve de seis puntas con ramitas */
export function Copo({ tam = 24, className = '' }: { tam?: number; className?: string }) {
  return (
    <svg viewBox="-12 -12 24 24" width={tam} height={tam} className={className} aria-hidden="true">
      <g stroke="#fff" strokeWidth="1.2" strokeLinecap="round" fill="none">
        {[0, 60, 120, 180, 240, 300].map((g) => (
          <g key={g} transform={`rotate(${g})`}>
            <line x1="0" y1="0" x2="0" y2="-11" />
            <path d="M-3 -7.5 L0 -5 L3 -7.5" />
            <path d="M-2 -10.2 L0 -8.6 L2 -10.2" />
          </g>
        ))}
        <circle r="1.6" fill="#fff" stroke="none" />
      </g>
    </svg>
  );
}

/** Nieve cayendo: puntitos blancos de distintos tamaños (no se pueden tocar) */
export function Nieve({ cantidad = 30, caida = '260px' }: { cantidad?: number; caida?: string }) {
  return (
    <span className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <Estilos />
      {Array.from({ length: cantidad }, (_, i) => {
        const tam = 2 + Math.round(azar(i + 1) * 4);
        return (
          <span
            key={i}
            className="dyl-anim absolute rounded-full bg-white"
            style={
              {
                left: `${Math.round(azar(i + 7) * 100)}%`,
                top: `${Math.round(azar(i + 3) * 100) - 20}%`,
                width: tam,
                height: tam,
                opacity: 0.45 + azar(i + 11) * 0.45,
                '--caida': caida,
                '--deriva': `${Math.round((azar(i + 5) - 0.5) * 60)}px`,
                animation: `dyl-nieve ${9 + azar(i + 13) * 10}s linear ${-azar(i + 17) * 18}s infinite`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </span>
  );
}

/** Luces desenfocadas, puntitos que brillan y copos: el cielo de noche */
function Bokeh({ copos }: { copos: { x: string; y: string; tam: number; op: number }[] }) {
  return (
    <>
      {Array.from({ length: 12 }, (_, i) => {
        const tam = 28 + azar(i + 80) * 64;
        return (
          <span
            key={`b${i}`}
            className="absolute rounded-full"
            style={{
              left: `${azar(i + 81) * 100}%`,
              top: `${azar(i + 82) * 90}%`,
              width: tam,
              height: tam,
              background:
                i % 3 === 0
                  ? 'rgba(147,197,253,.20)'
                  : i % 3 === 1
                    ? 'rgba(255,255,255,.10)'
                    : 'rgba(129,140,248,.16)',
              filter: 'blur(5px)',
            }}
          />
        );
      })}
      {Array.from({ length: 22 }, (_, i) => (
        <span
          key={`p${i}`}
          className="dyl-anim absolute rounded-full bg-white"
          style={{
            left: `${azar(i + 90) * 100}%`,
            top: `${azar(i + 91) * 95}%`,
            width: 2.5,
            height: 2.5,
            boxShadow: '0 0 6px 2px rgba(255,255,255,.75)',
            animation: `dyl-titila ${2.5 + azar(i + 92) * 3}s ease-in-out ${-azar(i + 93) * 4}s infinite`,
          }}
        />
      ))}
      {copos.map((c, i) => (
        <span key={`c${i}`} className="absolute" style={{ left: c.x, top: c.y, opacity: c.op }}>
          <Copo tam={c.tam} />
        </span>
      ))}
    </>
  );
}

/** Cielo de noche para el encabezado de la página */
export function CieloNoche() {
  return (
    <span className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <Estilos />
      <span className="absolute inset-0 bg-[linear-gradient(165deg,#0a1d5c_0%,#13388f_50%,#1d55b9_100%)]" />
      <Bokeh copos={[{ x: '90%', y: '62%', tam: 24, op: 0.85 }]} />
      <Nieve cantidad={18} />
    </span>
  );
}

/** Cielo de noche para toda la pantalla de ingreso (fijo detrás de todo) */
export function FondoNavidad() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <Estilos />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,#0a1d5c_0%,#143a92_45%,#2459bd_80%,#3f74cf_100%)]" />
      <Bokeh
        copos={[
          { x: '6%', y: '6%', tam: 34, op: 0.85 },
          { x: '72%', y: '5%', tam: 28, op: 0.7 },
          { x: '3%', y: '26%', tam: 30, op: 0.75 },
          { x: '88%', y: '22%', tam: 34, op: 0.85 },
          { x: '74%', y: '86%', tam: 30, op: 0.7 },
        ]}
      />
      <Nieve cantidad={34} caida="110vh" />
    </div>
  );
}

// ─── Rama de pino con luces y esferas (esquina de arriba a la derecha) ───────

const VERDES = ['#0d4a2c', '#14633d', '#1b7a4b', '#0a3d24', '#21894f'];

function agujas(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  n: number,
  largo: number,
  sem: number,
  grosor = 1.7
) {
  const out: React.ReactNode[] = [];
  const ang = Math.atan2(y1 - y0, x1 - x0);
  // Sombra verde oscura que rellena la rama
  out.push(
    <line
      key={`${sem}-sombra`}
      x1={x0}
      y1={y0}
      x2={x1}
      y2={y1}
      stroke="#0a3a21"
      strokeWidth={largo * 0.9}
      strokeLinecap="round"
      opacity="0.55"
    />
  );
  const total = n * 2;
  for (let i = 0; i < total; i++) {
    const t = i / (total - 1);
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    const l = largo * (1 - 0.5 * t) * (0.75 + azar(sem + i * 7) * 0.35);
    for (const lado of [-1, 1]) {
      for (const k of [0, 1]) {
        const a = ang + lado * (0.45 + k * 0.4 + azar(sem + i * 5 + lado + k) * 0.25);
        const f = k ? 0.8 : 1;
        out.push(
          <line
            key={`${sem}-${i}-${lado}-${k}`}
            x1={x}
            y1={y}
            x2={x + Math.cos(a) * l * f}
            y2={y + Math.sin(a) * l * f}
            stroke={VERDES[Math.floor(azar(sem + i * 3 + lado * 2 + k) * VERDES.length)]}
            strokeWidth={grosor}
            strokeLinecap="round"
          />
        );
      }
    }
  }
  return out;
}

function Esfera({ x, y, r, tipo }: { x: number; y: number; r: number; tipo: 'roja' | 'dorada' }) {
  return (
    <g>
      <line x1={x} y1={y - r - 16} x2={x} y2={y - r} stroke="#e7c770" strokeWidth="0.9" />
      <rect x={x - r * 0.3} y={y - r - 4} width={r * 0.6} height="5" rx="1.2" fill="#caa34c" />
      <circle cx={x} cy={y} r={r} fill={`url(#dyl-esf-${tipo})`} />
      <ellipse
        cx={x - r * 0.38}
        cy={y - r * 0.42}
        rx={r * 0.28}
        ry={r * 0.17}
        fill="#fff"
        opacity="0.8"
        transform={`rotate(-35 ${x - r * 0.38} ${y - r * 0.42})`}
      />
    </g>
  );
}

/** Rama de pino que entra por la esquina, con luces cálidas y esferas roja y dorada */
export function RamaConLuces({ className = '' }: { className?: string }) {
  // Ampolletas sobre el cable que cuelga de izquierda a derecha
  const cable = (t: number) => {
    const x = 4 + t * 214;
    const y = 8 + Math.sin(Math.PI * t * 1.6) * 26 + t * 18;
    return { x, y };
  };
  const ampolletas = [0.1, 0.26, 0.42, 0.58, 0.74, 0.9].map(cable);
  return (
    <svg viewBox="0 0 220 170" className={className} aria-hidden="true">
      <Estilos />
      <defs>
        <radialGradient id="dyl-esf-roja" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#ff9a8f" />
          <stop offset="45%" stopColor="#e3262b" />
          <stop offset="100%" stopColor="#860c12" />
        </radialGradient>
        <radialGradient id="dyl-esf-dorada" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#fff6cf" />
          <stop offset="45%" stopColor="#e6b545" />
          <stop offset="100%" stopColor="#8f6110" />
        </radialGradient>
        <radialGradient id="dyl-halo">
          <stop offset="0%" stopColor="#ffe9a8" stopOpacity="0.95" />
          <stop offset="45%" stopColor="#ffd36b" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#ffc24a" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* Ramas */}
      <path d="M222 2 Q 170 30 108 46" stroke="#4a2f17" strokeWidth="3" fill="none" />
      <path d="M222 40 Q 190 70 168 112" stroke="#4a2f17" strokeWidth="3" fill="none" />
      <path d="M222 70 Q 205 100 204 150" stroke="#4a2f17" strokeWidth="2.5" fill="none" />
      {agujas(222, 2, 108, 46, 22, 24, 1)}
      {agujas(222, 40, 168, 112, 16, 24, 40)}
      {agujas(222, 70, 204, 150, 12, 20, 70)}
      {agujas(200, 14, 150, 4, 9, 14, 100)}
      {/* Cable y ampolletas */}
      <path
        d={`M${ampolletas.map((p) => `${p.x} ${p.y}`).join(' L')}`}
        stroke="#2a2a1e"
        strokeWidth="1.2"
        fill="none"
        strokeLinejoin="round"
      />
      {ampolletas.map((p, i) => (
        <g
          key={i}
          className="dyl-anim"
          style={{
            animation: `dyl-brillo ${1.8 + (i % 3) * 0.6}s ease-in-out ${i * 0.3}s infinite`,
          }}
        >
          <circle cx={p.x} cy={p.y + 9} r="16" fill="url(#dyl-halo)" />
          <rect x={p.x - 2.5} y={p.y} width="5" height="4" rx="1" fill="#3b3b2a" />
          <ellipse cx={p.x} cy={p.y + 9} rx="4.6" ry="6" fill="#fff3c4" />
        </g>
      ))}
      {/* Esferas */}
      <Esfera x={112} y={66} r={15} tipo="roja" />
      <Esfera x={208} y={146} r={19} tipo="dorada" />
      {/* Bayas */}
      <circle cx="184" cy="54" r="4" fill="#d61f26" />
      <circle cx="190" cy="58" r="3.6" fill="#b5141b" />
    </svg>
  );
}

// ─── Ramita, regalo y nieve de abajo ─────────────────────────────────────────

/** Ramita de pino con bayas rojas */
export function Ramita({
  className = '',
  espejo = false,
}: {
  className?: string;
  espejo?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 140 100"
      className={className}
      style={espejo ? { transform: 'scaleX(-1)' } : undefined}
      aria-hidden="true"
    >
      {agujas(4, 96, 134, 30, 16, 26, 300, 3.2)}
      {agujas(30, 86, 70, 18, 11, 22, 340, 3.2)}
      {agujas(10, 94, 104, 84, 9, 18, 370, 3)}
      <circle cx="60" cy="70" r="7" fill="#d61f26" />
      <circle cx="70" cy="77" r="6.4" fill="#b5141b" />
      <circle cx="57" cy="80" r="6" fill="#e3262b" />
      <circle cx="58" cy="67.5" r="2" fill="#fff" opacity="0.6" />
      <circle cx="100" cy="50" r="5.5" fill="#d61f26" />
      <circle cx="107" cy="56" r="5" fill="#b5141b" />
    </svg>
  );
}

function RegaloKraft({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 124" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="dyl-kraft" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ecd0a8" />
          <stop offset="100%" stopColor="#b8895a" />
        </linearGradient>
        <linearGradient id="dyl-cinta" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#e3262b" />
          <stop offset="100%" stopColor="#a5121a" />
        </linearGradient>
      </defs>
      <rect x="12" y="56" width="92" height="66" rx="3" fill="url(#dyl-kraft)" />
      <rect x="6" y="44" width="104" height="18" rx="3" fill="#f2dab6" />
      <rect x="51" y="44" width="14" height="78" fill="url(#dyl-cinta)" />
      <path d="M58 44 C 30 4, 6 24, 32 42 Z" fill="#e3262b" stroke="#9c1018" strokeWidth="1.2" />
      <path d="M58 44 C 86 4, 110 24, 84 42 Z" fill="#e3262b" stroke="#9c1018" strokeWidth="1.2" />
      <path d="M40 22 C 46 30, 52 36, 56 42" stroke="#ff8a80" strokeWidth="1.4" fill="none" />
      <path d="M58 46 L44 70 L50 70 Z M58 46 L72 70 L66 70 Z" fill="#b5141b" />
      <circle cx="58" cy="43" r="6.5" fill="#c41b22" />
    </svg>
  );
}

/** Nieve de abajo con ramitas; en la pantalla de ingreso, también un regalo */
export function EscenaNieve({
  className = '',
  regalo = false,
}: {
  className?: string;
  regalo?: boolean;
}) {
  return (
    <div
      className={`pointer-events-none relative w-full ${regalo ? 'h-[120px]' : 'h-[64px]'} ${className}`}
      aria-hidden="true"
    >
      {regalo ? (
        <>
          <Ramita className="absolute bottom-10 -left-5 w-24" />
          <RegaloKraft className="absolute bottom-3 left-2 w-24" />
          <Ramita espejo className="absolute bottom-3 left-20 w-24" />
          <Ramita espejo className="absolute bottom-2 -right-4 w-28" />
        </>
      ) : (
        <Ramita className="absolute -bottom-1 -left-3 w-24" />
      )}
      <svg
        className={`absolute bottom-0 inset-x-0 w-full ${regalo ? 'h-16' : 'h-9'}`}
        viewBox="0 0 400 64"
        preserveAspectRatio="none"
      >
        <path d="M0 30 C 70 10, 140 26, 210 18 S 330 0, 400 16 L400 64 L0 64 Z" fill="#dbe7f6" />
        <path d="M0 40 C 90 20, 170 44, 250 28 S 360 20, 400 32 L400 64 L0 64 Z" fill="#ffffff" />
      </svg>
    </div>
  );
}

// ─── Calendario ──────────────────────────────────────────────────────────────

/** Días de diciembre que llevan una estrellita dorada en el calendario */
export function adornoDia(dia: number): boolean {
  return dia === 24 || dia === 25;
}

/** Estrellita dorada para el calendario */
export function Estrella({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden="true">
      <path
        d="M10 1.5 L12.4 7.2 L18.5 7.6 L13.8 11.5 L15.3 17.5 L10 14.2 L4.7 17.5 L6.2 11.5 L1.5 7.6 L7.6 7.2 Z"
        fill="#f5c542"
        stroke="#fff"
        strokeWidth="1.2"
      />
    </svg>
  );
}
