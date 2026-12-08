'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { Users, Clock, LogIn, LogOut, CalendarOff, Coffee, ChevronDown } from 'lucide-react';
import {
  useAppContext,
  addDaysISO,
  type Worker,
  type Shift,
  INICIO_TARDE_RESUMEN,
} from '@/context/AppContext';
import {
  grupoTurno,
  salidaMins,
  type GrupoTurno,
} from '@/app/malla-de-turnos/components/MallaSummary';
import { seVeEnMes, useMesSinPublicar } from '@/hooks/useMesSinPublicar';
import { tramoDe, estaALas, entraEnHora, saleEnHora, horasDelDia } from '@/lib/porHora';

// ─── Quién trabaja hoy y quién viene ─────────────────────────────────────────
// Lista con nombre y horario de la gente de la sucursal: hoy (quién está ahora, quién
// entra más tarde, quién ya salió y quién no viene) y los próximos días.

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const DIAS_CORTO = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
/** Cuántas personas se muestran por grupo antes de «Ver todas» */
const MAX_VISIBLES = 12;
const DIAS_ADELANTE = 7;

/** Fecha y minuto actual en Chile */
function ahoraChile(): { fecha: string; minuto: number } {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? '00';
  return {
    fecha: `${get('year')}-${get('month')}-${get('day')}`,
    minuto: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

/** "8:00" → "08:00" */
function hora(h: string): string {
  return h.padStart(5, '0');
}

function aMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function diaSemana(fecha: string): number {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}

interface Persona {
  worker: Worker;
  shift: Shift;
  colacion: string | null;
  grupo: GrupoTurno;
}

const GRUPO_INFO: Record<GrupoTurno, { label: string; tag: string; card: string; bar: string }> = {
  manana: {
    label: 'Mañana',
    tag: 'bg-sky-100 text-sky-800',
    card: 'bg-sky-50 border-sky-200 text-sky-800',
    bar: 'bg-sky-400',
  },
  largo: {
    label: 'Largo',
    tag: 'bg-green-100 text-green-800',
    card: 'bg-green-50 border-green-200 text-green-800',
    bar: 'bg-green-500',
  },
  tarde: {
    label: 'Tarde',
    tag: 'bg-orange-100 text-orange-800',
    card: 'bg-orange-50 border-orange-200 text-orange-800',
    bar: 'bg-orange-400',
  },
};

interface Ausente {
  worker: Worker;
  motivo: string;
}

export default function EquipoDelDia({
  workers,
  variasSucursales,
  cajas,
}: {
  /** Gente que se muestra (ya filtrada por sucursal, área y cargo) */
  workers: Worker[];
  /** Si hay más de una sucursal, se muestra la sucursal junto al nombre */
  variasSucursales: boolean;
  /** Cajas de la sucursal, solo mirando a las cajeras (para «cajas vacías»); null = no se muestra */
  cajas: number | null;
}) {
  const {
    scheduleData,
    specialDays,
    shifts,
    ensureMonths,
    getColacionHora,
    getAllNonWorkingTypes,
    getInicioTarde,
  } = useAppContext();

  // Se actualiza cada minuto para que «ahora» cambie solo
  const [ahora, setAhora] = useState(ahoraChile);
  useEffect(() => {
    const t = setInterval(() => setAhora(ahoraChile()), 60_000);
    return () => clearInterval(t);
  }, []);

  const fechas = useMemo(
    () => Array.from({ length: DIAS_ADELANTE }, (_, i) => addDaysISO(ahora.fecha, i)),
    [ahora.fecha]
  );
  const [elegida, setElegida] = useState(0);
  const fecha = fechas[elegida] ?? fechas[0];
  const esHoy = elegida === 0;
  const monthKey = fecha.slice(0, 7);
  const dayIndex = Number(fecha.slice(8, 10)) - 1;

  // Los días que vienen pueden caer en el mes siguiente
  const meses = useMemo(() => Array.from(new Set(fechas.map((f) => f.slice(0, 7)))), [fechas]);
  useEffect(() => {
    ensureMonths(meses);
  }, [meses, ensureMonths]);
  const sinPublicar = useMesSinPublicar(monthKey);

  const tipos = useMemo(() => getAllNonWorkingTypes(), [getAllNonWorkingTypes]);

  const dia = useMemo(() => {
    const sched = scheduleData[monthKey] || {};
    const special = specialDays[monthKey] || {};
    const trabajan: Persona[] = [];
    const ausentes: Ausente[] = [];
    workers.forEach((w) => {
      if (!seVeEnMes(sinPublicar, w)) return;
      const esp = special[w.id]?.[dayIndex];
      const code = sched[w.id]?.[dayIndex];
      if (esp) {
        const t = tipos.find((x) => x.code === esp);
        ausentes.push({ worker: w, motivo: t?.label || esp });
        return;
      }
      if (code === 'DESC') {
        ausentes.push({ worker: w, motivo: 'Descanso' });
        return;
      }
      // Sin turno ni día especial: todavía no está en la malla, no se muestra
      if (!code) return;
      const shift = shifts[code];
      if (!shift) return;
      trabajan.push({
        worker: w,
        shift,
        colacion: getColacionHora(w, fecha, code)?.hora ?? null,
        grupo: 'manana',
      });
    });
    // Mañana, largo (se queda hasta el cierre de su sucursal ese día) o tarde
    const ultimaPorSucursal: Record<string, number> = {};
    trabajan.forEach((p) => {
      const sal = salidaMins(p.shift.start, p.shift.end);
      if (sal !== null)
        ultimaPorSucursal[p.worker.sucursal] = Math.max(
          ultimaPorSucursal[p.worker.sucursal] ?? 0,
          sal
        );
    });
    trabajan.forEach((p) => {
      p.grupo = grupoTurno(
        aMinutos(p.shift.start),
        salidaMins(p.shift.start, p.shift.end),
        getInicioTarde(p.worker.sucursal, INICIO_TARDE_RESUMEN),
        true,
        ultimaPorSucursal[p.worker.sucursal] ?? null
      );
    });
    const porHora = (a: Persona, b: Persona) =>
      a.shift.start.localeCompare(b.shift.start) ||
      a.shift.end.localeCompare(b.shift.end) ||
      a.worker.name.localeCompare(b.worker.name);
    trabajan.sort(porHora);
    ausentes.sort(
      (a, b) => a.motivo.localeCompare(b.motivo) || a.worker.name.localeCompare(b.worker.name)
    );
    return { trabajan, ausentes };
  }, [
    workers,
    scheduleData,
    specialDays,
    shifts,
    monthKey,
    dayIndex,
    fecha,
    tipos,
    getColacionHora,
    getInicioTarde,
    sinPublicar,
  ]);

  // Tocar un cuadro (mañana, largo, tarde) deja en la lista solo a esa gente
  const [filtro, setFiltro] = useState<GrupoTurno | null>(null);
  const trabajanVista = useMemo(
    () => (filtro ? dia.trabajan.filter((p) => p.grupo === filtro) : dia.trabajan),
    [filtro, dia.trabajan]
  );

  const grupos = useMemo(() => {
    if (!esHoy) return null;
    const enTurno: Persona[] = [];
    const entran: Persona[] = [];
    const salieron: Persona[] = [];
    trabajanVista.forEach((p) => {
      const ini = aMinutos(p.shift.start);
      const fin = aMinutos(p.shift.end);
      if (ahora.minuto < ini) entran.push(p);
      else if (ahora.minuto >= fin) salieron.push(p);
      else enTurno.push(p);
    });
    // Los que están ahora, ordenados por quién sale primero
    enTurno.sort(
      (a, b) => a.shift.end.localeCompare(b.shift.end) || a.worker.name.localeCompare(b.worker.name)
    );
    return { enTurno, entran, salieron };
  }, [esHoy, trabajanVista, ahora.minuto]);

  const [d0, m0] = [diaSemana(fecha), Number(fecha.slice(5, 7)) - 1];
  const tituloDia = esHoy
    ? `Hoy, ${DIAS[d0].toLowerCase()} ${Number(fecha.slice(8, 10))} de ${MESES[m0]}`
    : `${elegida === 1 ? 'Mañana, ' : ''}${elegida === 1 ? DIAS[d0].toLowerCase() : DIAS[d0]} ${Number(fecha.slice(8, 10))} de ${MESES[m0]}`;

  const horaAhora = `${String(Math.floor(ahora.minuto / 60)).padStart(2, '0')}:${String(ahora.minuto % 60).padStart(2, '0')}`;

  return (
    <div
      className="bg-card rounded-2xl border border-border p-4 lg:p-6 mb-6"
      style={{ boxShadow: 'var(--shadow-card)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-secondary/10 flex items-center justify-center">
            <Users size={14} className="text-secondary" />
          </div>
          <h2 className="text-sm font-bold text-foreground uppercase tracking-wider">
            Quién trabaja
          </h2>
        </div>
        <p className="text-sm font-semibold text-foreground">{tituloDia}</p>
      </div>

      {/* Días: hoy, mañana y la semana */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 mb-5 -mx-1 px-1">
        {fechas.map((f, i) => {
          const activo = i === elegida;
          return (
            <button
              key={f}
              type="button"
              onClick={() => setElegida(i)}
              className={`shrink-0 rounded-xl border px-3 py-1.5 text-center transition-colors ${
                activo
                  ? 'bg-secondary text-white border-secondary'
                  : 'bg-card text-foreground border-border hover:border-secondary/40'
              }`}
            >
              <span className="block text-xs font-bold leading-tight">
                {i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : DIAS_CORTO[diaSemana(f)]}
              </span>
              <span
                className={`block text-[11px] leading-tight ${activo ? 'text-white/80' : 'text-muted-foreground'}`}
              >
                {Number(f.slice(8, 10))} {MESES[Number(f.slice(5, 7)) - 1].slice(0, 3)}
              </span>
            </button>
          );
        })}
      </div>

      {workers.length > 0 && dia.trabajan.length > 0 && (
        <>
          <ResumenGrupos personas={dia.trabajan} filtro={filtro} onFiltro={setFiltro} />
          <LineaDelDia personas={dia.trabajan} ahora={esHoy ? ahora.minuto : null} cajas={cajas} />
          {filtro && (
            <div className="flex flex-wrap items-center gap-2 mb-4 rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm">
              <span className="text-foreground">
                Mostrando solo turno <b>{GRUPO_INFO[filtro].label.toLowerCase()}</b>
              </span>
              <button
                type="button"
                onClick={() => setFiltro(null)}
                className="ml-auto rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-semibold text-secondary hover:border-secondary/40"
              >
                Ver todas
              </button>
            </div>
          )}
        </>
      )}

      {workers.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-6">
          No hay personas para mostrar con estos filtros.
        </p>
      ) : grupos ? (
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-2">
            <Cifra
              valor={grupos.enTurno.length}
              texto={`Trabajando ahora (${horaAhora})`}
              color="green"
            />
            <Cifra valor={grupos.entran.length} texto="Entran más tarde" color="blue" />
            <Cifra valor={dia.ausentes.length} texto="No vienen hoy" color="slate" />
          </div>
          <Grupo
            titulo="Trabajando ahora"
            icono={<span className="w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse" />}
            vacio="Nadie está en turno en este momento."
            personas={grupos.enTurno}
            detalle={(p) => `Sale ${hora(p.shift.end)}`}
            detalleClass="text-green-700"
            variasSucursales={variasSucursales}
          />
          {grupos.entran.length > 0 && (
            <Grupo
              titulo="Entran más tarde"
              icono={<LogIn size={14} className="text-blue-600" />}
              personas={grupos.entran}
              detalle={(p) => `Entra ${hora(p.shift.start)}`}
              detalleClass="text-blue-700"
              variasSucursales={variasSucursales}
            />
          )}
          {grupos.salieron.length > 0 && (
            <Grupo
              key={filtro ?? 'todas'}
              titulo="Ya salieron"
              icono={<LogOut size={14} className="text-slate-400" />}
              personas={grupos.salieron}
              detalle={(p) => `Salió ${hora(p.shift.end)}`}
              detalleClass="text-slate-500"
              variasSucursales={variasSucursales}
              cerrado={!filtro}
            />
          )}
          <Ausentes
            ausentes={dia.ausentes}
            titulo="No vienen hoy"
            variasSucursales={variasSucursales}
          />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-2">
            <Cifra valor={trabajanVista.length} texto="Trabajan" color="blue" />
            <Cifra valor={dia.ausentes.length} texto="No vienen" color="slate" />
          </div>
          <Grupo
            titulo="Trabajan"
            icono={<Clock size={14} className="text-blue-600" />}
            vacio="No hay turnos asignados para este día."
            personas={trabajanVista}
            detalle={(p) => `Entra ${hora(p.shift.start)}`}
            detalleClass="text-blue-700"
            variasSucursales={variasSucursales}
          />
          <Ausentes
            ausentes={dia.ausentes}
            titulo="No vienen"
            variasSucursales={variasSucursales}
          />
        </div>
      )}
    </div>
  );
}

function Cifra({
  valor,
  texto,
  color,
}: {
  valor: number;
  texto: string;
  color: 'green' | 'blue' | 'slate';
}) {
  const cls = {
    green: 'bg-green-50 border-green-200 text-green-700',
    blue: 'bg-blue-50 border-blue-200 text-blue-700',
    slate: 'bg-slate-50 border-slate-200 text-slate-600',
  }[color];
  return (
    <div className={`rounded-xl border px-3 py-2.5 ${cls}`}>
      <p className="text-2xl font-extrabold leading-none">{valor}</p>
      <p className="text-[11px] lg:text-xs font-semibold mt-1 leading-tight">{texto}</p>
    </div>
  );
}

function Grupo({
  titulo,
  icono,
  personas,
  detalle,
  detalleClass,
  vacio,
  variasSucursales,
  cerrado = false,
}: {
  titulo: string;
  icono: React.ReactNode;
  personas: Persona[];
  detalle: (p: Persona) => string;
  detalleClass: string;
  vacio?: string;
  variasSucursales: boolean;
  cerrado?: boolean;
}) {
  const [abierto, setAbierto] = useState(!cerrado);
  const [todas, setTodas] = useState(false);
  const visibles = todas ? personas : personas.slice(0, MAX_VISIBLES);
  return (
    <div>
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        className="w-full flex items-center gap-2 mb-2 text-left"
      >
        {icono}
        <span className="text-xs font-bold text-foreground uppercase tracking-wider">
          {titulo} ({personas.length})
        </span>
        <ChevronDown
          size={14}
          className={`ml-auto text-muted-foreground transition-transform ${abierto ? '' : '-rotate-90'}`}
        />
      </button>
      {abierto &&
        (personas.length === 0 ? (
          <p className="text-sm text-muted-foreground px-1">{vacio}</p>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {visibles.map((p) => (
                <div
                  key={p.worker.id}
                  className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2"
                >
                  <div className="w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 bg-secondary/10 text-secondary">
                    {p.worker.initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground leading-tight flex items-center gap-1.5 min-w-0">
                      <span className="truncate">{p.worker.name}</span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-px text-[10px] font-bold ${GRUPO_INFO[p.grupo].tag}`}
                      >
                        {GRUPO_INFO[p.grupo].label}
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-1.5">
                      <span className="font-semibold text-foreground font-tabular">
                        {hora(p.shift.start)} – {hora(p.shift.end)}
                      </span>
                      <span>· {p.worker.cargo}</span>
                      {variasSucursales && <span>· {p.worker.sucursal}</span>}
                      {p.colacion && (
                        <span className="inline-flex items-center gap-0.5">
                          · <Coffee size={11} /> {p.colacion}
                        </span>
                      )}
                    </p>
                  </div>
                  <span className={`text-xs font-bold shrink-0 font-tabular ${detalleClass}`}>
                    {detalle(p)}
                  </span>
                </div>
              ))}
            </div>
            {personas.length > MAX_VISIBLES && (
              <button
                type="button"
                onClick={() => setTodas((v) => !v)}
                className="mt-2 text-xs font-semibold text-secondary hover:underline"
              >
                {todas ? 'Ver menos' : `Ver las ${personas.length}`}
              </button>
            )}
          </>
        ))}
    </div>
  );
}

function Ausentes({
  ausentes,
  titulo,
  variasSucursales,
}: {
  ausentes: Ausente[];
  titulo: string;
  variasSucursales: boolean;
}) {
  const [abierto, setAbierto] = useState(true);
  if (ausentes.length === 0) return null;
  return (
    <div>
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        className="w-full flex items-center gap-2 mb-2 text-left"
      >
        <CalendarOff size={14} className="text-slate-500" />
        <span className="text-xs font-bold text-foreground uppercase tracking-wider">
          {titulo} ({ausentes.length})
        </span>
        <ChevronDown
          size={14}
          className={`ml-auto text-muted-foreground transition-transform ${abierto ? '' : '-rotate-90'}`}
        />
      </button>
      {abierto && (
        <div className="flex flex-wrap gap-1.5">
          {ausentes.map((a) => (
            <span
              key={a.worker.id}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs"
            >
              <span className="font-semibold text-foreground">{a.worker.name}</span>
              {variasSucursales && (
                <span className="text-muted-foreground">({a.worker.sucursal})</span>
              )}
              <span className="text-muted-foreground">· {a.motivo}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Cuántas son de mañana, de turno largo y de tarde */
function ResumenGrupos({
  personas,
  filtro,
  onFiltro,
}: {
  personas: Persona[];
  filtro: GrupoTurno | null;
  onFiltro: (g: GrupoTurno | null) => void;
}) {
  const orden: GrupoTurno[] = ['manana', 'largo', 'tarde'];
  const textos: Record<GrupoTurno, string> = {
    manana: 'De mañana',
    largo: 'Turno largo',
    tarde: 'De tarde',
  };
  return (
    <div className="grid grid-cols-3 gap-2 mb-4">
      {orden.map((g) => {
        const lista = personas.filter((p) => p.grupo === g);
        const entradas = lista.map((p) => hora(p.shift.start)).sort();
        const rango =
          entradas.length === 0
            ? ''
            : entradas[0] === entradas[entradas.length - 1]
              ? `Entran ${entradas[0]}`
              : `Entran ${entradas[0]} a ${entradas[entradas.length - 1]}`;
        return (
          <button
            key={g}
            type="button"
            onClick={() => onFiltro(filtro === g ? null : g)}
            aria-pressed={filtro === g}
            className={`text-left flex flex-col justify-start rounded-xl border px-3 py-2.5 transition-all ${GRUPO_INFO[g].card} ${
              filtro === g
                ? 'ring-2 ring-offset-1 ring-current'
                : filtro
                  ? 'opacity-50 hover:opacity-80'
                  : 'hover:shadow-sm'
            }`}
          >
            <p className="text-2xl font-extrabold leading-none">{lista.length}</p>
            <p className="text-xs font-bold mt-1 leading-tight">{textos[g]}</p>
            {rango && <p className="text-[11px] opacity-80 leading-tight mt-0.5">{rango}</p>}
            <p className="text-[10px] font-semibold opacity-70 mt-1">
              {filtro === g ? 'Toca para ver todas' : 'Toca para ver quiénes'}
            </p>
          </button>
        );
      })}
    </div>
  );
}

/** Línea del día: cuántas personas hay en cada hora */
function LineaDelDia({
  personas,
  ahora,
  cajas,
}: {
  personas: Persona[];
  ahora: number | null;
  cajas: number | null;
}) {
  // Misma regla que el resumen del día (src/lib/porHora.ts)
  const tramos = personas.map((p) => ({ ...tramoDe(p.shift.start, p.shift.end), grupo: p.grupo }));
  const horas = horasDelDia(tramos);
  const desde = horas[0] ?? 0;
  const hasta = (horas[horas.length - 1] ?? 0) + 1;
  const filas = horas.map((h) => {
    const enHora = tramos.filter((t) => estaALas(t, h));
    const porGrupo = { manana: 0, largo: 0, tarde: 0 } as Record<GrupoTurno, number>;
    enHora.forEach((t) => porGrupo[t.grupo]++);
    return {
      h,
      total: enHora.length,
      porGrupo,
      entran: tramos.filter((t) => entraEnHora(t, h)).length,
      salen: tramos.filter((t) => saleEnHora(t, h)).length,
    };
  });
  const max = Math.max(1, ...filas.map((f) => f.total));
  const horaActual = ahora !== null ? Math.floor(ahora / 60) : null;
  const orden: GrupoTurno[] = ['tarde', 'largo', 'manana'];
  // Dónde va el día: de 0 (primera entrada) a 1 (último cierre)
  const total = Math.max(1, (hasta - desde) * 60);
  const avance = ahora !== null ? (ahora - desde * 60) / total : null;
  const enRango = avance !== null && avance >= 0 && avance <= 1;
  const horaTxt =
    ahora !== null
      ? `${String(Math.floor(ahora / 60)).padStart(2, '0')}:${String(ahora % 60).padStart(2, '0')}`
      : '';
  const ultimaSalida = Math.max(...tramos.map((t) => t.fin));
  const primeraEntrada = Math.min(...tramos.map((t) => t.ini));
  const faltan = ahora !== null ? ultimaSalida - ahora : 0;
  const faltanTxt =
    faltan >= 60
      ? `${Math.floor(faltan / 60)} h ${faltan % 60 > 0 ? `${faltan % 60} min ` : ''}`
      : `${faltan} min `;
  return (
    <div className="rounded-xl border border-border p-3 lg:p-4 mb-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div>
          <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
            Cuántas hay a cada hora
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            El número es cuántas están trabajando a esa hora en punto
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          {(['manana', 'largo', 'tarde'] as GrupoTurno[]).map((g) => (
            <span key={g} className="flex items-center gap-1">
              <span className={`w-2.5 h-2.5 rounded-sm ${GRUPO_INFO[g].bar}`} />
              {GRUPO_INFO[g].label}
            </span>
          ))}
          <span className="text-green-600 font-semibold">+ entran</span>
          <span className="text-red-500 font-semibold">− salen</span>
          {cajas !== null && <span className="text-orange-500 font-semibold">cajas vacías</span>}
        </div>
      </div>
      <div className="relative pt-5">
        {enRango && (
          // Línea de «ahora»: se mueve sola cada minuto
          <div
            className="absolute top-0 z-10 pointer-events-none flex flex-col items-center"
            style={{
              left: `${avance! * 100}%`,
              transform: 'translateX(-50%)',
              bottom: cajas !== null ? 60 : 46,
            }}
          >
            <span className="rounded-full bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 leading-none shadow-sm whitespace-nowrap">
              Ahora {horaTxt}
            </span>
            <span className="flex-1 w-0.5 bg-red-500" />
          </div>
        )}
        <div
          className="grid gap-0.5 lg:gap-1"
          style={{ gridTemplateColumns: `repeat(${filas.length}, minmax(0, 1fr))` }}
        >
          {filas.map((f) => {
            const esAhora = f.h === horaActual;
            const pasada = horaActual !== null && f.h < horaActual;
            return (
              <div
                key={f.h}
                className={`flex flex-col items-center rounded-md pt-1 ${esAhora ? 'bg-red-50' : ''} ${pasada ? 'opacity-40' : ''}`}
                title={`${String(f.h).padStart(2, '0')}:00: ${f.total} personas`}
              >
                <span
                  className={`text-xs font-bold font-tabular ${esAhora ? 'relative z-20 rounded bg-red-500 px-1 text-white' : 'text-foreground'}`}
                >
                  {f.total}
                </span>
                <div className="w-full h-20 lg:h-24 flex items-end justify-center px-0.5">
                  <div
                    className="w-full max-w-[26px] flex flex-col rounded-t-md overflow-hidden"
                    style={{ height: `${Math.max(3, (f.total / max) * 100)}%` }}
                  >
                    {orden.map((g) =>
                      f.porGrupo[g] > 0 ? (
                        <div
                          key={g}
                          className={GRUPO_INFO[g].bar}
                          style={{ flexGrow: f.porGrupo[g] }}
                        />
                      ) : null
                    )}
                  </div>
                </div>
                <span
                  className={`mt-1 text-[10px] lg:text-[11px] font-semibold font-tabular ${esAhora ? 'text-red-600' : 'text-muted-foreground'}`}
                >
                  {String(f.h % 24).padStart(2, '0')}
                </span>
                <span className="text-[10px] leading-tight font-semibold text-green-600 h-3.5 font-tabular">
                  {f.entran > 0 ? `+${f.entran}` : ''}
                </span>
                <span className="text-[10px] leading-tight font-semibold text-red-500 h-3.5 font-tabular">
                  {f.salen > 0 ? `−${f.salen}` : ''}
                </span>
                {cajas !== null && (
                  <span
                    className={`text-[10px] leading-tight font-semibold h-3.5 font-tabular ${cajas - f.total > 5 ? 'text-orange-500' : 'text-slate-400'}`}
                  >
                    {Math.max(0, cajas - f.total)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {ahora !== null && (
        // Barra de avance del día
        <div className="mt-3">
          <div className="h-2.5 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-red-500"
              style={{ width: `${Math.min(1, Math.max(0, avance ?? 0)) * 100}%` }}
            />
          </div>
          <p className="mt-1.5 text-xs font-semibold text-foreground">
            {ahora !== null && ahora < primeraEntrada
              ? `Son las ${horaTxt}: todavía no entra nadie`
              : ahora !== null && ahora >= ultimaSalida
                ? `Son las ${horaTxt}: ya terminaron todos los turnos de hoy`
                : `Son las ${horaTxt} · faltan ${faltanTxt}para que salga la última persona`}
          </p>
        </div>
      )}
    </div>
  );
}
