import { Avatar, Button, Menu, Popover, TextInput } from '@mantine/core';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { direccionesApi, pedidosApi } from '../api';
import { useAuth } from '../auth/contexto';
import { Logo } from '../components/Logo';
import {
  DireccionReferenciaModal,
  type SeleccionDireccionReferencia,
} from './DireccionReferenciaModal';
import { textoDireccionReferencia } from './direccionReferencia';

export interface CategoriaHeader {
  id: string;
  nombre: string;
}

interface EncabezadoClienteProps {
  busqueda?: string;
  direccionLabel: string;
  placeholder?: string;
  disabledBuscar?: boolean;
  onCambioBusqueda?: (valor: string) => void;
  onBuscar?: (event: FormEvent<HTMLFormElement>) => void;
  onAbrirDirecciones?: () => void;
  selectorDireccion?: boolean;
  reservasCount?: number;
  canastasCount?: number;
  notificacionesCount?: number;
  categorias?: CategoriaHeader[];
  categoriaActivaId?: string;
  onSeleccionarCategoria?: (id: string) => void;
  compacto?: boolean;
  seccionActiva?: 'reservas' | 'canastas';
}

const ICONOS_CATEGORIA: Record<string, string> = {
  lacteos: '🥛',
  panaderia: '🥖',
  almacen: '🏪',
  fiambreria: '🥩',
  bebidas: '🥤',
  golosinas: '🍬',
  limpieza: '🧼',
};

function iconoCategoria(nombre: string): string {
  const key = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  for (const [k, icono] of Object.entries(ICONOS_CATEGORIA)) {
    if (key.includes(k)) return icono;
  }
  return '🏷️';
}

function iniciales(nombre?: string): string {
  if (!nombre) return 'C';
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  const primera = partes[0]?.[0] ?? 'C';
  const segunda = partes[1]?.[0] ?? partes[0]?.[1] ?? '';
  return (primera + segunda).toUpperCase();
}

export function EncabezadoCliente({
  busqueda = '',
  direccionLabel,
  placeholder = '¿Qué buscás hoy? Productos, ofertas o comercios...',
  disabledBuscar = false,
  onCambioBusqueda,
  onBuscar,
  onAbrirDirecciones,
  selectorDireccion = false,
  reservasCount,
  canastasCount = 0,
  notificacionesCount = 0,
  categorias = [],
  categoriaActivaId = '',
  onSeleccionarCategoria,
  compacto = false,
  seccionActiva,
}: EncabezadoClienteProps) {
  const { usuario, token, cerrarSesion } = useAuth();
  const navigate = useNavigate();
  const [reservasCargadas, setReservasCargadas] = useState(0);
  const reservasPendientes = reservasCount ?? reservasCargadas;
  const [modalDirecciones, setModalDirecciones] = useState(false);
  const [direccionLocal, setDireccionLocal] = useState<string | null>(null);
  const [notificacionesAbiertas, setNotificacionesAbiertas] = useState(false);

  useEffect(() => {
    if (typeof reservasCount === 'number' || !token || usuario?.rol !== 'CLIENTE') return;
    let activo = true;
    void pedidosApi
      .listar(token)
      .then((pedidos) => {
        if (!activo) return;
        setReservasCargadas(pedidos.filter((p) => p.estado === 'PENDIENTE_DE_RETIRO').length);
      })
      .catch(() => undefined);
    return () => {
      activo = false;
    };
  }, [token, usuario?.rol, reservasCount]);

  useEffect(() => {
    if (!selectorDireccion || !token || usuario?.rol !== 'CLIENTE') return;
    let activo = true;

    void direccionesApi
      .listar(token)
      .then((direcciones) => {
        if (!activo) return;
        const elegida =
          direcciones.find((direccion) => direccion.esPredeterminada) ??
          direcciones[0];
        if (elegida) setDireccionLocal(textoDireccionReferencia(elegida));
      })
      .catch(() => undefined);

    return () => {
      activo = false;
    };
  }, [selectorDireccion, token, usuario?.rol]);

  function actualizarDireccion(seleccion: SeleccionDireccionReferencia) {
    if (seleccion.ubicacionActual) {
      setDireccionLocal('Mi ubicación actual');
      return;
    }
    if (seleccion.direccion) {
      setDireccionLocal(textoDireccionReferencia(seleccion.direccion));
    }
  }

  return (
    <header className="inicio-cliente-header">
      <div className="inicio-cliente__top">
        <Link to="/inicio" className="inicio-cliente__brand" aria-label="Ir al inicio de Menorcost">
          <Logo />
        </Link>

        <button
          type="button"
          className="inicio-cliente__direccion"
          onClick={() => {
            if (onAbrirDirecciones) onAbrirDirecciones();
            else if (selectorDireccion) setModalDirecciones(true);
            else navigate('/perfil');
          }}
          aria-label="Cambiar dirección de referencia"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 21s7-5.4 7-11.2A7 7 0 1 0 5 9.8C5 15.6 12 21 12 21Z" stroke="currentColor" strokeWidth="1.8" />
            <circle cx="12" cy="10" r="2.7" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          <span className="inicio-cliente__direccion-text">
            <span className="inicio-cliente__direccion-label">Mi dirección:</span>
            <strong>{direccionLocal ?? direccionLabel}</strong>
          </span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="inicio-cliente__direccion-caret">
            <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        <div className="inicio-cliente__top-spacer" />

        <nav className="inicio-cliente__actions" aria-label="Acciones de cliente">
          <Link className={`inicio-cliente__action-link${seccionActiva === 'reservas' ? ' is-active' : ''}`} to="/mis-pedidos">
            <span className="inicio-cliente__action-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M3 7h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" stroke="currentColor" strokeWidth="1.8"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18" stroke="currentColor" strokeWidth="1.8"/></svg>
              {reservasPendientes > 0 && <span className="inicio-cliente__badge inicio-cliente__badge--white">{reservasPendientes}</span>}
            </span>
            <span className="inicio-cliente__action-text">Mis Reservas</span>
          </Link>

          <Link className={`inicio-cliente__action-link${seccionActiva === 'canastas' ? ' is-active' : ''}`} to="/canastas">
            <span className="inicio-cliente__action-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M6 7V6a4 4 0 0 1 8 0v1" stroke="currentColor" strokeWidth="1.8"/><path d="M4 7h12l-1 13H5L4 7Z" stroke="currentColor" strokeWidth="1.8"/></svg>
              {canastasCount > 0 && <span className="inicio-cliente__badge inicio-cliente__badge--orange">{canastasCount}</span>}
            </span>
            <span className="inicio-cliente__action-text">Mis Canastas</span>
          </Link>

          <Popover
            opened={notificacionesAbiertas}
            onChange={setNotificacionesAbiertas}
            position="bottom-end"
            width={260}
            shadow="md"
            withArrow
          >
            <Popover.Target>
              <button
                type="button"
                className="inicio-cliente__action-link inicio-cliente__action-link--icon"
                aria-label={notificacionesCount > 0 ? `Notificaciones, ${notificacionesCount} sin leer` : 'Notificaciones'}
                aria-expanded={notificacionesAbiertas}
                onClick={() => setNotificacionesAbiertas((actual) => !actual)}
              >
                <span className="inicio-cliente__action-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5m6 0a3 3 0 1 1-6 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  {notificacionesCount > 0 && <span className="inicio-cliente__badge inicio-cliente__badge--red">{notificacionesCount}</span>}
                </span>
              </button>
            </Popover.Target>
            <Popover.Dropdown>
              <section
                className="inicio-cliente__notifications"
                aria-label="Bandeja de notificaciones"
              >
                <strong>Notificaciones</strong>
                {notificacionesCount === 0 ? (
                  <p>Bandeja vacía</p>
                ) : (
                  <p>
                    Tenés {notificacionesCount}{' '}
                    {notificacionesCount === 1 ? 'notificación sin leer' : 'notificaciones sin leer'}.
                  </p>
                )}
              </section>
            </Popover.Dropdown>
          </Popover>

          <Menu position="bottom-end" width={200} shadow="md">
            <Menu.Target>
              <button type="button" className="inicio-cliente__user" aria-label="Abrir menú de usuario">
                <Avatar radius="xl" size={34} color="blue" className="inicio-cliente__user-avatar">
                  {iniciales(usuario?.nombre)}
                </Avatar>
                <span className="inicio-cliente__user-text">
                  <span className="inicio-cliente__user-name">{usuario?.nombre ?? 'Mi perfil'}</span>
                  <span className="inicio-cliente__user-role">Cliente</span>
                </span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item onClick={() => navigate('/perfil')}>Mi perfil</Menu.Item>
              <Menu.Item onClick={() => navigate('/mis-pedidos')}>Mis reservas</Menu.Item>
              <Menu.Item color="red" onClick={() => { cerrarSesion(); navigate('/login'); }}>Cerrar sesión</Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </nav>
      </div>

      {!compacto && (
      <div className="inicio-cliente__subbar">
        <div className="inicio-cliente__subbar-inner">
          <form className="inicio-cliente__search-row" onSubmit={(e) => { e.preventDefault(); onBuscar?.(e); }}>
            <TextInput
              aria-label={placeholder}
              placeholder={placeholder}
              value={busqueda}
              onChange={(event) => onCambioBusqueda?.(event.currentTarget.value)}
              className="inicio-cliente__search-input"
              leftSection={
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.8" />
                  <path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              }
            />
            <Button type="button" variant="default" className="inicio-cliente__filters-btn" onClick={() => navigate(busqueda.trim() ? `/buscar?q=${encodeURIComponent(busqueda.trim())}` : '/buscar')}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M4 6h16M7 12h10M10 18h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              <span>Filtros avanzados (Descuento, Distancia, Abierto)</span>
            </Button>
            <button type="submit" className="inicio-cliente__search-submit" disabled={disabledBuscar} aria-label="Buscar">
              Buscar
            </button>
          </form>

          <div className="inicio-cliente__categories" aria-label="Categorías">
            <button
              type="button"
              className={`inicio-cliente__category-pill ${!categoriaActivaId ? 'is-active' : ''}`}
              onClick={() => onSeleccionarCategoria?.('')}
            >
              Todas las ofertas
            </button>
            {categorias.map((cat) => (
              <button
                type="button"
                key={cat.id}
                className={`inicio-cliente__category-pill ${categoriaActivaId === cat.id ? 'is-active' : ''}`}
                onClick={() => onSeleccionarCategoria?.(cat.id)}
              >
                <span aria-hidden="true">{iconoCategoria(cat.nombre)}</span>
                {cat.nombre}
              </button>
            ))}
          </div>
        </div>
      </div>
      )}

      {selectorDireccion && (
        <DireccionReferenciaModal
          opened={modalDirecciones}
          onClose={() => setModalDirecciones(false)}
          onConfirmar={actualizarDireccion}
        />
      )}
    </header>
  );
}
