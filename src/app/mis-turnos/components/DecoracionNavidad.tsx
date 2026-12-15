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

// ─── Adornos con imágenes (ilustraciones con fondo transparente) ─────────────

const RUTA = '/assets/images/navidad';

/** Imagen de adorno: no se puede tocar ni la leen los lectores de pantalla */
export function Adorno({
  nombre,
  className = '',
  style,
}: {
  nombre: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`${RUTA}/${nombre}.webp`}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`pointer-events-none select-none absolute max-w-none ${className}`}
      style={style}
    />
  );
}

/**
 * Esquina de arriba a la derecha: rama de pino con lucecitas, guirnalda de luces
 * y esferas roja y dorada colgando.
 */
export function EsquinaNavidad({ className = '' }: { className?: string }) {
  return (
    <span
      className={`pointer-events-none absolute top-0 right-0 w-[240px] h-[150px] lg:w-[320px] lg:h-[190px] ${className}`}
      aria-hidden="true"
    >
      <Adorno
        nombre="luces"
        className="-top-2 right-[120px] w-[200px] lg:right-[170px] lg:w-[260px] rotate-[3deg]"
      />
      <Adorno
        nombre="rama-luces"
        className="-top-[38px] -right-[58px] w-[220px] lg:-top-[50px] lg:w-[300px] rotate-[-22deg]"
      />
      <Adorno
        nombre="esfera-roja"
        className="top-[30px] right-[92px] w-[36px] lg:top-[40px] lg:right-[130px] lg:w-[44px]"
      />
      <Adorno
        nombre="esfera-dorada"
        className="top-[14px] -right-[4px] w-[34px] lg:top-[70px] lg:right-[16px] lg:w-[44px]"
      />
    </span>
  );
}

/** Ofertín con gorro navideño, saludando al final de la página */
export function OfertinNavidad({ className = '' }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`${RUTA}/ofertin.webp`}
      alt="Ofertín te desea felices fiestas"
      draggable={false}
      className={`select-none ${className}`}
    />
  );
}

/** Nieve al pie de la pantalla con una rama de pino (y un regalo en el ingreso) */
export function EscenaNieve({
  className = '',
  regalo = false,
}: {
  className?: string;
  regalo?: boolean;
}) {
  return (
    <div
      className={`pointer-events-none relative overflow-hidden w-full ${regalo ? 'h-[160px]' : 'h-[70px]'} ${className}`}
      aria-hidden="true"
    >
      {regalo ? (
        <>
          <Adorno
            nombre="rama-esquina"
            className="bottom-2 -left-6 w-[110px]"
            style={{ transform: 'scaleX(-1) rotate(-8deg)' }}
          />
          <Adorno nombre="regalo-dorado" className="bottom-3 left-8 w-[104px]" />
          <Adorno nombre="rama-esquina" className="bottom-0 left-[118px] w-[92px] rotate-[6deg]" />
          <Adorno nombre="ofertin" className="bottom-1 right-2 w-[118px]" />
          <Adorno nombre="copo-2" className="bottom-[70px] right-[32%] w-[34px] opacity-90" />
        </>
      ) : (
        <Adorno
          nombre="rama-esquina"
          className="-bottom-6 -left-5 w-[84px] lg:w-[110px]"
          style={{ transform: 'scaleX(-1)' }}
        />
      )}
      <svg
        className={`absolute bottom-0 inset-x-0 w-full ${regalo ? 'h-12' : 'h-9'}`}
        viewBox="0 0 400 64"
        preserveAspectRatio="none"
      >
        <path d="M0 30 C 70 10, 140 26, 210 18 S 330 0, 400 16 L400 64 L0 64 Z" fill="#dbe7f6" />
        <path d="M0 40 C 90 20, 170 44, 250 28 S 360 20, 400 32 L400 64 L0 64 Z" fill="#ffffff" />
      </svg>
    </div>
  );
}

// ─── Gorro del Viejito Pascuero ──────────────────────────────────────────────

/** Gorro rojo con borde blanco esponjoso, para poner sobre el logo */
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

// ─── Cuenta regresiva ────────────────────────────────────────────────────────

/** Días que faltan para Navidad o Año Nuevo, en una tarjeta de noche con adornos */
export function CuentaNavidad({ dia }: { dia: number }) {
  let titulo: string;
  let texto: string;
  if (dia < 24) {
    const n = 25 - dia;
    titulo = `Faltan ${n} días`;
    texto = 'para Navidad';
  } else if (dia === 24) {
    titulo = '¡Mañana es Navidad!';
    texto = 'Que lo pases muy lindo';
  } else if (dia === 25) {
    titulo = '¡Feliz Navidad!';
    texto = 'Te deseamos un día lleno de cariño';
  } else if (dia < 31) {
    const n = 32 - dia;
    titulo = `Faltan ${n} días`;
    texto = 'para Año Nuevo';
  } else {
    titulo = '¡Feliz Año Nuevo!';
    texto = 'Gracias por este año de trabajo';
  }
  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0a1d5c] via-[#13388f] to-[#1d55b9] text-white px-5 py-4 min-h-[92px] shadow-[0_12px_30px_-12px_rgba(10,29,92,0.6)]">
      <Bokeh copos={[{ x: '58%', y: '60%', tam: 14, op: 0.5 }]} />
      <Adorno nombre="luces" className="-top-4 right-[70px] w-[170px] opacity-90" />
      <Adorno nombre="rama-esquina" className="-bottom-8 -right-4 w-[96px] rotate-[-14deg]" />
      <Adorno nombre="esfera-roja" className="top-0 right-[78px] w-[26px]" />
      <Adorno nombre="esfera-dorada" className="-top-1 right-[44px] w-[24px]" />
      <div className="relative pt-1 pr-40">
        <p className="text-[20px] font-extrabold leading-tight">{titulo}</p>
        <p className="text-[14px] text-blue-100">{texto}</p>
      </div>
    </div>
  );
}
