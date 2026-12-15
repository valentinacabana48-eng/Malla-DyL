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
@keyframes dyl-brillo { 0%,100% { opacity: 1; } 50% { opacity: .55; } }
@keyframes dyl-titila { 0%,100% { opacity: .9; transform: scale(1); } 50% { opacity: .3; transform: scale(.7); } }
@media (prefers-reduced-motion: reduce) { .dyl-anim { animation: none !important; } }
`;

function Estilos() {
  return <style>{ESTILOS}</style>;
}

// ─── Copos ───────────────────────────────────────────────────────────────────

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

// ─── Fondo de noche para toda la pantalla ────────────────────────────────────

/**
 * Cielo de noche que pasa de azul oscuro a nieve clara, con estrellas que titilan,
 * copos grandes quietos y nieve cayendo. Va fijo detrás de todo y no se puede tocar.
 */
export function FondoNavidad() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <Estilos />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,#071640_0%,#0d2a6e_30%,#1d4ea6_62%,#5f8fd6_84%,#c9dcf3_100%)]" />
      {/* Brillos suaves */}
      <span className="absolute -top-20 left-[10%] w-72 h-72 rounded-full bg-sky-400/15 blur-3xl" />
      <span className="absolute top-[30%] -right-16 w-80 h-80 rounded-full bg-indigo-400/15 blur-3xl" />
      {/* Estrellitas */}
      {Array.from({ length: 34 }, (_, i) => {
        const tam = 1.5 + azar(i + 40) * 2.5;
        return (
          <span
            key={`e${i}`}
            className="dyl-anim absolute rounded-full bg-white"
            style={{
              left: `${azar(i + 41) * 100}%`,
              top: `${azar(i + 42) * 60}%`,
              width: tam,
              height: tam,
              boxShadow: '0 0 6px 1px rgba(255,255,255,.7)',
              animation: `dyl-titila ${2.5 + azar(i + 43) * 3}s ease-in-out ${-azar(i + 44) * 4}s infinite`,
            }}
          />
        );
      })}
      {/* Copos grandes quietos */}
      {Array.from({ length: 6 }, (_, i) => (
        <span
          key={`c${i}`}
          className="absolute"
          style={{
            left: `${i % 2 ? 88 + azar(i + 60) * 9 : 1 + azar(i + 60) * 9}%`,
            top: `${8 + azar(i + 61) * 70}%`,
            opacity: 0.45 + azar(i + 62) * 0.35,
            transform: `rotate(${azar(i + 63) * 60}deg)`,
          }}
        >
          <Copo tam={18 + Math.round(azar(i + 64) * 16)} />
        </span>
      ))}
      <Nieve cantidad={46} caida="110vh" />
    </div>
  );
}

/** Nieve cayendo: puntitos blancos de distintos tamaños */
export function Nieve({ cantidad = 30, caida = '260px' }: { cantidad?: number; caida?: string }) {
  return (
    <span className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <Estilos />
      {Array.from({ length: cantidad }, (_, i) => {
        const tam = 2 + Math.round(azar(i + 1) * 5);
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
                opacity: 0.5 + azar(i + 11) * 0.45,
                filter: tam > 5 ? 'blur(0.6px)' : undefined,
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

// ─── Luces cálidas colgando ──────────────────────────────────────────────────

/** Guirnalda de luces amarillas cálidas colgando arriba de la pantalla */
export function LucesCalidas({
  luces = 12,
  className = '',
}: {
  luces?: number;
  className?: string;
}) {
  return (
    <span
      className={`pointer-events-none absolute top-0 inset-x-0 h-11 ${className}`}
      aria-hidden="true"
    >
      <Estilos />
      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 100 44"
        preserveAspectRatio="none"
      >
        <path
          d={Array.from({ length: luces }, (_, i) => {
            const x0 = (i / luces) * 100;
            const x1 = ((i + 1) / luces) * 100;
            return `${i === 0 ? 'M0 2' : ''} Q${(x0 + x1) / 2} 30 ${x1} 2`;
          }).join(' ')}
          fill="none"
          stroke="#2b3a24"
          strokeWidth="1.4"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {Array.from({ length: luces }, (_, i) => (
        <span
          key={i}
          className="absolute"
          style={{ left: `calc(${((i + 0.5) / luces) * 100}% - 6px)`, top: 13 }}
        >
          <span className="block mx-auto w-[6px] h-[5px] rounded-[1px] bg-[#3f4a35]" />
          <span
            className="dyl-anim block w-3 h-[15px] rounded-[50%_50%_50%_50%/40%_40%_60%_60%]"
            style={{
              background:
                'radial-gradient(circle at 50% 40%, #fffbe6 0%, #ffe58a 35%, #f9b933 100%)',
              boxShadow: '0 0 10px 4px rgba(255,214,102,.65), 0 0 22px 8px rgba(255,190,60,.3)',
              animation: `dyl-brillo ${1.8 + (i % 3) * 0.6}s ease-in-out ${(i % 5) * 0.3}s infinite`,
            }}
          />
        </span>
      ))}
    </span>
  );
}

// ─── Rama de pino con esferas ────────────────────────────────────────────────

const VERDES = ['#0f5132', '#14633d', '#1b7a4b', '#0c4229'];

function agujas(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  n: number,
  largo: number,
  sem: number
) {
  const out: React.ReactNode[] = [];
  const ang = Math.atan2(y1 - y0, x1 - x0);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    const l = largo * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.15)));
    for (const lado of [-1, 1]) {
      const a = ang + lado * (0.75 + azar(sem + i * 2 + lado) * 0.35);
      out.push(
        <line
          key={`${sem}-${i}-${lado}`}
          x1={x}
          y1={y}
          x2={x + Math.cos(a) * l}
          y2={y + Math.sin(a) * l}
          stroke={VERDES[Math.floor(azar(sem + i * 3 + lado) * 4)]}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      );
    }
  }
  return out;
}

function EsferaSvg({
  x,
  y,
  r,
  tipo,
}: {
  x: number;
  y: number;
  r: number;
  tipo: 'roja' | 'dorada';
}) {
  return (
    <g>
      <line x1={x} y1={y - r - 10} x2={x} y2={y - r} stroke="#d9b45a" strokeWidth="0.8" />
      <rect x={x - r * 0.28} y={y - r - 3} width={r * 0.56} height="4" rx="1" fill="#c9a24a" />
      <circle cx={x} cy={y} r={r} fill={`url(#dyl-esf-${tipo})`} />
      <ellipse
        cx={x - r * 0.38}
        cy={y - r * 0.4}
        rx={r * 0.26}
        ry={r * 0.16}
        fill="#fff"
        opacity="0.75"
        transform={`rotate(-35 ${x - r * 0.38} ${y - r * 0.4})`}
      />
    </g>
  );
}

/** Rama de pino con esferas rojas y doradas, para una esquina de arriba */
export function RamaPino({
  className = '',
  espejo = false,
}: {
  className?: string;
  espejo?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 200 150"
      className={className}
      style={espejo ? { transform: 'scaleX(-1)' } : undefined}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="dyl-esf-roja" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#ff8a80" />
          <stop offset="45%" stopColor="#e3262b" />
          <stop offset="100%" stopColor="#8e0f14" />
        </radialGradient>
        <radialGradient id="dyl-esf-dorada" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#fff4c2" />
          <stop offset="45%" stopColor="#e9b949" />
          <stop offset="100%" stopColor="#9a6a12" />
        </radialGradient>
      </defs>
      <path d="M200 6 Q 140 20 60 8" stroke="#5b3a1e" strokeWidth="3" fill="none" />
      <path d="M200 30 Q 150 50 90 78" stroke="#5b3a1e" strokeWidth="3" fill="none" />
      {agujas(200, 6, 60, 8, 22, 22, 1)}
      {agujas(200, 30, 90, 78, 18, 24, 50)}
      {agujas(170, 14, 120, 40, 9, 16, 90)}
      <EsferaSvg x={112} y={58} r={15} tipo="roja" />
      <EsferaSvg x={150} y={86} r={18} tipo="dorada" />
      <EsferaSvg x={78} y={36} r={10} tipo="dorada" />
      <circle cx="170" cy="40" r="4" fill="#d61f26" />
      <circle cx="176" cy="44" r="4" fill="#b5141b" />
      <circle cx="168" cy="47" r="3.5" fill="#e3262b" />
    </svg>
  );
}

// ─── Gorro del Viejito Pascuero ──────────────────────────────────────────────

/** Gorro rojo con borde blanco esponjoso, para la esquina de la tarjeta de Hoy */
export function GorroPascuero({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 124 104" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="dyl-gorro" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f04747" />
          <stop offset="100%" stopColor="#a3111a" />
        </linearGradient>
        <radialGradient id="dyl-piel" cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#d9e2ee" />
        </radialGradient>
      </defs>
      {/* Punta que cae hacia la derecha */}
      <path
        d="M14 80 C 16 42, 42 12, 76 12 C 98 12, 112 30, 114 58 L 102 60 C 100 46, 94 38, 86 36 C 92 50, 96 64, 98 80 Z"
        fill="url(#dyl-gorro)"
      />
      <path
        d="M40 30 C 52 22, 66 20, 76 22"
        stroke="#ffffff"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.25"
        fill="none"
      />
      {/* Borde esponjoso */}
      <rect x="6" y="72" width="100" height="22" rx="11" fill="url(#dyl-piel)" />
      <g fill="#ffffff" opacity="0.9">
        {[16, 30, 44, 58, 72, 86, 98].map((x, i) => (
          <circle key={x} cx={x} cy={i % 2 ? 76 : 89} r="5" />
        ))}
      </g>
      {/* Pompón */}
      <circle cx="110" cy="66" r="12" fill="url(#dyl-piel)" />
      <circle cx="106" cy="62" r="4" fill="#ffffff" />
    </svg>
  );
}

// ─── Escena de abajo: nieve, regalos y mono de nieve ─────────────────────────

function Regalos({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 170 110" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="dyl-caja-roja" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#d0202a" />
          <stop offset="100%" stopColor="#8f0f17" />
        </linearGradient>
        <linearGradient id="dyl-caja-dorada" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#f3cf6b" />
          <stop offset="100%" stopColor="#b98623" />
        </linearGradient>
      </defs>
      <rect x="8" y="44" width="82" height="62" rx="3" fill="url(#dyl-caja-roja)" />
      <rect x="4" y="36" width="90" height="14" rx="3" fill="#e2323a" />
      <rect x="42" y="36" width="14" height="70" fill="#f0c75a" />
      <rect x="8" y="64" width="82" height="10" fill="#f0c75a" opacity="0.9" />
      <path d="M49 36 C 30 10, 14 22, 30 34 Z" fill="#f3cf6b" stroke="#b98623" strokeWidth="1" />
      <path d="M49 36 C 68 10, 84 22, 68 34 Z" fill="#f3cf6b" stroke="#b98623" strokeWidth="1" />
      <circle cx="49" cy="35" r="5" fill="#d9a838" />
      <rect x="96" y="66" width="56" height="40" rx="3" fill="url(#dyl-caja-dorada)" />
      <rect x="93" y="60" width="62" height="10" rx="2" fill="#f7d77e" />
      <rect x="119" y="60" width="10" height="46" fill="#d0202a" />
      <path d="M124 60 C 110 42, 100 52, 112 58 Z" fill="#e2323a" />
      <path d="M124 60 C 138 42, 148 52, 136 58 Z" fill="#e2323a" />
      <circle cx="124" cy="59" r="3.5" fill="#a5121a" />
    </svg>
  );
}

function MonoDeNieve({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 110 150" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="dyl-nieve-cuerpo" cx="38%" cy="32%" r="75%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#cddbee" />
        </radialGradient>
      </defs>
      <path
        d="M22 86 L2 70 M10 77 L4 82"
        stroke="#5b3a1e"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M88 86 L108 68 M100 75 L106 80"
        stroke="#5b3a1e"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="55" cy="116" r="34" fill="url(#dyl-nieve-cuerpo)" />
      <circle cx="55" cy="74" r="24" fill="url(#dyl-nieve-cuerpo)" />
      <circle cx="55" cy="40" r="19" fill="url(#dyl-nieve-cuerpo)" />
      <circle cx="55" cy="80" r="2.6" fill="#1f2937" />
      <circle cx="55" cy="90" r="2.6" fill="#1f2937" />
      <circle cx="55" cy="108" r="3" fill="#1f2937" />
      <circle cx="48" cy="36" r="2.4" fill="#111827" />
      <circle cx="62" cy="36" r="2.4" fill="#111827" />
      <path d="M55 40 L73 44 L55 45 Z" fill="#f97316" />
      <circle cx="44" cy="45" r="3" fill="#fca5a5" opacity="0.6" />
      <circle cx="66" cy="45" r="3" fill="#fca5a5" opacity="0.6" />
      <path
        d="M47 49 Q 55 54 63 49"
        stroke="#111827"
        strokeWidth="1.6"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M34 54 Q 55 64 76 54 L76 62 Q 55 72 34 62 Z" fill="#d61f26" />
      <path
        d="M41 57 L43 65 M50 59 L51 67 M60 59 L60 67 M69 57 L68 65"
        stroke="#fff"
        strokeWidth="2"
      />
      <path d="M64 61 L72 86 L62 86 L58 63 Z" fill="#b5141b" />
      <path d="M63 71 L69 71 M65 79 L71 79" stroke="#fff" strokeWidth="2" />
      <rect x="34" y="20" width="42" height="6" rx="3" fill="#111827" />
      <rect x="40" y="0" width="30" height="22" rx="3" fill="#1f2937" />
      <rect x="40" y="14" width="30" height="5" fill="#d61f26" />
      <circle cx="66" cy="16" r="3" fill="#22c55e" />
    </svg>
  );
}

/** Montículos de nieve con regalos a la izquierda y mono de nieve a la derecha */
export function EscenaNieve({ className = '' }: { className?: string }) {
  return (
    <div
      className={`pointer-events-none relative h-[150px] w-full ${className}`}
      aria-hidden="true"
    >
      <Regalos className="absolute bottom-6 left-2 w-40" />
      <MonoDeNieve className="absolute bottom-5 right-3 w-[88px]" />
      <svg
        className="absolute bottom-0 inset-x-0 w-full h-16"
        viewBox="0 0 400 64"
        preserveAspectRatio="none"
      >
        <path d="M0 30 C 60 6, 120 24, 180 18 S 300 0, 400 22 L400 64 L0 64 Z" fill="#e6eef8" />
        <path d="M0 42 C 80 22, 160 44, 240 30 S 350 24, 400 36 L400 64 L0 64 Z" fill="#ffffff" />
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
