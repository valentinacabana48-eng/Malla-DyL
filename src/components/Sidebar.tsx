'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createPortal } from 'react-dom';
import AppLogo from '@/components/ui/AppLogo';
import {
  LayoutDashboard,
  CalendarDays,
  Users,
  Settings,
  ChevronLeft,
  ChevronRight,
  Eye,
  CalendarCheck,
  ShieldCheck,
  Monitor,
  Smartphone,
  Inbox,
  CalendarClock,
  Download,
  LogOut,
  HandCoins,
  Calculator,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { setVista, useVistaActual } from '@/lib/vista';
import { routePerm } from '@/lib/permisos';
import { usePendingRequests } from '@/hooks/usePendingRequests';
import { useInstallPrompt, useIosInstallable } from '@/lib/pwa';
import IosInstallModal from './IosInstallModal';
import CalculadoraHoras from './CalculadoraHoras';

const navItems: {
  label: string;
  icon: React.ElementType;
  href: string;
  adminOnly?: boolean;
  globalAdminOnly?: boolean;
}[] = [
  { label: 'Dashboard', icon: LayoutDashboard, href: '/' },
  { label: 'Malla', icon: CalendarDays, href: '/malla-de-turnos' },
  { label: 'Cumplimiento', icon: ShieldCheck, href: '/cumplimiento' },
  { label: 'Personal', icon: Users, href: '/personal' },
  { label: 'Asistencia', icon: CalendarCheck, href: '/asistencia' },
  { label: 'Solicitudes', icon: Inbox, href: '/solicitudes' },
  { label: 'Vista previa', icon: Eye, href: '/vista-previa' },
  { label: 'Extras', icon: HandCoins, href: '/extras' },
  { label: 'Ajustes', icon: Settings, href: '/ajustes', adminOnly: true },
];

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

export default function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const pathname = usePathname();
  const { isAdmin, isGlobalAdmin, canManageSucursal, can, signOut, user } = useAuth();
  const installApp = useInstallPrompt();
  const iosInstallable = useIosInstallable();
  const [showIosInstall, setShowIosInstall] = useState(false);
  const [showCalculadora, setShowCalculadora] = useState(false);
  const canInstall = !!installApp || iosInstallable;
  const vista = useVistaActual();
  const pendingRequests = usePendingRequests();
  const visibleItems = navItems.filter(
    (item) =>
      (!item.adminOnly ||
        (isAdmin && canManageSucursal) ||
        // Con el permiso de turnos entra a Ajustes, solo a crear los turnos de su sucursal
        (item.href === '/ajustes' && can('turnos_sucursal'))) &&
      (!item.globalAdminOnly || isGlobalAdmin) &&
      (() => {
        const perm = routePerm(item.href);
        return !perm || can(perm);
      })()
  );

  return (
    <aside
      className="flex flex-col h-full overflow-y-auto lg:overflow-visible transition-all duration-300 ease-in-out"
      style={{
        width: collapsed ? 64 : 240,
        minHeight: '100%',
        background: 'linear-gradient(180deg, #0a1e3d 0%, #0f2744 40%, #112d52 100%)',
        borderRight: '1px solid rgba(255,255,255,0.06)',
      }}
    >
      {/* Logo */}
      <div className="flex items-center gap-3 px-4 py-5 border-b border-white/[0.07]">
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 overflow-hidden"
          style={{
            background:
              'linear-gradient(135deg, rgba(29,91,212,0.6) 0%, rgba(96,165,250,0.3) 100%)',
            border: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          <AppLogo size={32} variant="mayorista" />
        </div>
        {!collapsed && (
          <div>
            <span className="font-extrabold text-sm tracking-widest text-white whitespace-nowrap uppercase">
              DyL Gestor
            </span>
            <p className="text-[10px] text-white/40 tracking-wider mt-0.5">Gestión de turnos</p>
          </div>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 py-5 px-2.5 flex flex-col gap-0.5">
        {visibleItems.map((item) => {
          const isActive =
            pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
          const Icon = item.icon;
          return (
            <Link
              key={`nav-${item.href}`}
              href={item.href}
              title={collapsed ? item.label : undefined}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-150 group relative ${
                isActive ? 'sidebar-nav-active' : 'sidebar-nav-hover text-white/55 hover:text-white'
              }`}
            >
              <Icon size={18} className={`shrink-0 ${isActive ? 'text-blue-300' : ''}`} />
              {!collapsed && (
                <span
                  className={`text-sm whitespace-nowrap ${isActive ? 'font-semibold text-white' : 'font-medium'}`}
                >
                  {item.label}
                </span>
              )}
              {item.href === '/solicitudes' && pendingRequests > 0 && (
                <span
                  className={`min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center ${
                    collapsed
                      ? 'absolute top-1 right-1 min-w-[16px] h-4 px-1 text-[10px]'
                      : 'ml-auto'
                  }`}
                >
                  {pendingRequests}
                </span>
              )}
              {collapsed && (
                <div className="absolute left-full ml-3 px-2.5 py-1.5 bg-gray-900/95 text-white text-xs rounded-lg opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-50 transition-opacity duration-150 shadow-lg border border-white/10">
                  {item.label}
                </div>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Cambiar entre la vista celular y la de computador (solo en teléfonos y tablets) */}
      {vista.ofrecer && (
        <div className="px-2.5 pb-3">
          <button
            type="button"
            onClick={() => setVista(vista.actual === 'movil' ? 'escritorio' : 'movil')}
            title={collapsed ? 'Cambiar vista' : undefined}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl sidebar-nav-hover text-white/70 hover:text-white border border-white/[0.1]"
          >
            {vista.actual === 'movil' ? (
              <Monitor size={18} className="shrink-0" />
            ) : (
              <Smartphone size={18} className="shrink-0" />
            )}
            {!collapsed && (
              <span className="text-sm font-medium whitespace-nowrap">
                {vista.actual === 'movil' ? 'Ver versión computador' : 'Ver versión celular'}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Celular: lo que en el computador está en la barra de arriba */}
      <div className="lg:hidden px-2.5 pb-3 flex flex-col gap-0.5">
        <Link
          href="/mis-turnos"
          className="flex items-center gap-3 px-3 py-2.5 rounded-xl sidebar-nav-hover text-white/70 hover:text-white"
        >
          <CalendarClock size={18} className="shrink-0" />
          <span className="text-sm font-medium">Ir a Mis turnos</span>
        </Link>
        <button
          type="button"
          onClick={() => setShowCalculadora(true)}
          className="flex items-center gap-3 px-3 py-2.5 rounded-xl sidebar-nav-hover text-white/70 hover:text-white"
        >
          <Calculator size={18} className="shrink-0" />
          <span className="text-sm font-medium">Calculadora de horas</span>
        </button>
        {canInstall && (
          <button
            type="button"
            onClick={installApp ?? (() => setShowIosInstall(true))}
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl sidebar-nav-hover text-white/70 hover:text-white"
          >
            <Download size={18} className="shrink-0" />
            <span className="text-sm font-medium">Instalar app</span>
          </button>
        )}
        <button
          type="button"
          onClick={signOut}
          className="flex items-center gap-3 px-3 py-2.5 rounded-xl sidebar-nav-hover text-white/70 hover:text-red-300 text-left"
        >
          <LogOut size={18} className="shrink-0" />
          <span className="flex flex-col min-w-0">
            <span className="text-sm font-medium">Cerrar sesión</span>
            {user?.email && (
              <span className="text-[11px] text-white/40 truncate">{user.email}</span>
            )}
          </span>
        </button>
      </div>
      {/* Fuera del menú: dentro del menú deslizable el aviso quedaría del ancho del menú */}
      {showIosInstall &&
        createPortal(<IosInstallModal onClose={() => setShowIosInstall(false)} />, document.body)}
      {showCalculadora &&
        createPortal(<CalculadoraHoras onClose={() => setShowCalculadora(false)} />, document.body)}

      {/* Bottom */}
      <div className="px-2.5 pb-5 flex flex-col gap-3 border-t border-white/[0.07] pt-4">
        {!collapsed && (
          <div className="flex items-center justify-center py-1">
            <span className="text-white/25 text-[10px] tracking-widest uppercase text-center">
              © 2026 VCG — Todos los derechos reservados
            </span>
          </div>
        )}
        <button
          onClick={onToggle}
          className="flex items-center justify-center w-8 h-8 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] text-white/60 hover:text-white transition-all duration-150 mx-auto border border-white/[0.08]"
          aria-label={collapsed ? 'Expandir menú' : 'Colapsar menú'}
        >
          {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>
      </div>
    </aside>
  );
}
