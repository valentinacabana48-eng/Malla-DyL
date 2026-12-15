'use client';
import React, { useEffect, useState } from 'react';
import { temaDelMes, type Tema } from '@/lib/temaMes';

/** Tema del mes, leído en el navegador (en el servidor no hay tema) */
export function useTema(): Tema {
  const [tema, setTema] = useState<Tema>(null);
  useEffect(() => setTema(temaDelMes()), []);
  return tema;
}

// Número "al azar" pero siempre igual, para que la nieve no salte en cada dibujo
function azar(n: number) {
  const x = Math.sin(n * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

const ESTILOS = `
@keyframes dyl-nieve { from { transform: translate3d(0,-14px,0) rotate(0deg); } to { transform: translate3d(var(--deriva),var(--caida),0) rotate(120deg); } }
@keyframes dyl-vaiven { 0%,100% { transform: rotate(-3deg); } 50% { transform: rotate(3deg); } }
@media (prefers-reduced-motion: reduce) { .dyl-copo, .dyl-esfera { animation: none !important; } }
`;

/** Copo de nieve fino de seis puntas */
function Copo({ tam }: { tam: number }) {
  return (
    <svg viewBox="-10 -10 20 20" width={tam} height={tam}>
      <g stroke="#fff" strokeWidth="1.3" strokeLinecap="round">
        {[0, 60, 120].map((g) => (
          <line key={g} x1="0" y1="-9" x2="0" y2="9" transform={`rotate(${g})`} />
        ))}
        {[0, 60, 120, 180, 240, 300].map((g) => (
          <path key={g} d="M-2.6 -6.2 L0 -4 L2.6 -6.2" fill="none" transform={`rotate(${g})`} />
        ))}
      </g>
    </svg>
  );
}

/** Copos de nieve cayendo, pocos y suaves (no se pueden tocar: pasan por detrás de los clics) */
export function Nieve({ cantidad = 14, caida = '260px' }: { cantidad?: number; caida?: string }) {
  return (
    <span className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <style>{ESTILOS}</style>
      {Array.from({ length: cantidad }, (_, i) => (
        <span
          key={i}
          className="dyl-copo absolute"
          style={
            {
              left: `${Math.round(azar(i + 7) * 100)}%`,
              top: `${Math.round(azar(i + 3) * 80) - 10}%`,
              opacity: 0.25 + azar(i + 11) * 0.35,
              '--caida': caida,
              '--deriva': `${Math.round((azar(i + 5) - 0.5) * 40)}px`,
              animation: `dyl-nieve ${10 + azar(i + 13) * 8}s linear ${-azar(i + 17) * 14}s infinite`,
            } as React.CSSProperties
          }
        >
          <Copo tam={7 + Math.round(azar(i + 1) * 7)} />
        </span>
      ))}
    </span>
  );
}

/** Esferas colgando de hilos finos, en la esquina derecha del encabezado */
export function Esferas({ className = '' }: { className?: string }) {
  const esferas = [
    { x: 18, largo: 34, r: 9, color: '#dc2626', brillo: '#fca5a5' },
    { x: 46, largo: 58, r: 11, color: '#f5c542', brillo: '#fef3c7' },
    { x: 74, largo: 24, r: 7, color: '#ffffff', brillo: '#ffffff' },
  ];
  return (
    <svg viewBox="0 0 92 80" className={className} aria-hidden="true">
      <style>{ESTILOS}</style>
      {esferas.map((e, i) => (
        <g
          key={i}
          className="dyl-esfera"
          style={{
            transformOrigin: `${e.x}px 0px`,
            animation: `dyl-vaiven ${4 + i}s ease-in-out ${i * 0.6}s infinite`,
          }}
        >
          <line
            x1={e.x}
            y1="0"
            x2={e.x}
            y2={e.largo}
            stroke="rgba(255,255,255,0.55)"
            strokeWidth="0.8"
          />
          <rect x={e.x - 2.5} y={e.largo - 1} width="5" height="3.5" rx="1" fill="#e5c26b" />
          <circle cx={e.x} cy={e.largo + e.r + 2} r={e.r} fill={e.color} />
          <circle
            cx={e.x - e.r * 0.35}
            cy={e.largo + e.r * 0.65 + 2}
            r={e.r * 0.28}
            fill={e.brillo}
            opacity="0.7"
          />
        </g>
      ))}
    </svg>
  );
}

/** Ramita de acebo, para acompañar el saludo */
export function Acebo({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 24" className={className} aria-hidden="true">
      <path d="M15 13 C 10 6, 4 8, 1 5 C 3 9, 2 12, 4 14 C 7 13, 11 15, 15 13 Z" fill="#22c55e" />
      <path
        d="M17 13 C 22 6, 28 8, 31 5 C 29 9, 30 12, 28 14 C 25 13, 21 15, 17 13 Z"
        fill="#16a34a"
      />
      <circle cx="13.5" cy="16" r="3" fill="#dc2626" />
      <circle cx="18.5" cy="16" r="3" fill="#ef4444" />
      <circle cx="16" cy="19.5" r="3" fill="#dc2626" />
    </svg>
  );
}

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
