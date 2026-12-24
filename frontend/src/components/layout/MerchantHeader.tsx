import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, Popover, Switch } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useAuth } from '../../auth/contexto';
import { comerciosApi, resolverImagen, type Comercio } from '../../comercios/api';
import { notificacionesApi, type Notificacion } from '../../api';

const TABS = [
  { id: 'pedidos', label: 'Pedidos', href: '/panel/pedidos', icon: 'pedidos' },
  { id: 'productos', label: 'Mis ofertas', href: '/panel/productos', icon: 'ofertas' },
  { id: 'mi-local', label: 'Mi local', href: '/panel/mi-local', icon: 'local' },
  { id: 'horarios', label: 'Horarios', href: '/panel/horarios', icon: 'horarios' },
  { id: 'reputacion', label: 'Métricas y reputación', href: '/panel/reputacion', icon: 'metricas' },
] as const;

type TabIcon = (typeof TABS)[number]['icon'];

function IconoTab({ name }: { name: TabIcon }) {
  const common = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (name) {
    case 'pedidos':
      return <svg {...common}><path d="M6 7V6a4 4 0 0 1 8 0v1" /><path d="M4 7h12l-1 13H5L4 7Z" /></svg>;
    case 'ofertas':
      return <svg {...common}><path d="M20 13 11 22l-8-8 9-9 6 1 2 7Z" /><circle cx="14.5" cy="9.5" r="1" fill="currentColor" stroke="none" /></svg>;
    case 'local':
      return <svg {...common}><path d="M12 21s7-5.4 7-11.2A7 7 0 1 0 5 9.8C5 15.6 12 21 12 21Z" /><circle cx="12" cy="10" r="2.7" /></svg>;
    case 'horarios':
      return <svg {...common}><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></svg>;
    case 'metricas':
      return <svg {...common}><path d="M4 19h16M7 16V9m5 7V5m5 11v-7" /></svg>;
  }
}

function formatearFechaNotif(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
}

export function MerchantHeader() {
  const { usuario, token, cargando, cerrarSesion } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [comercio, setComercio] = useState<Comercio | null>(null);
  const [abierto, setAbierto] = useState<boolean | null>(null);
  const [cambiandoApertura, setCambiandoApertura] = useState(false);

  const [notifs, setNotifs] = useState<Notificacion[]>([]);
  const [notifsAbiertas, setNotifsAbiertas] = useState(false);
  const [cargandoNotifs, setCargandoNotifs] = useState(false);
  const [errorNotifs, setErrorNotifs] = useState<string | null>(null);

  useEffect(() => {
    if (!token || usuario?.rol !== 'COMERCIANTE') return;
    let activo = true;
    comerciosApi
      .mio(token)
      .then((c) => {
        if (!activo) return;
        setComercio(c);
        setAbierto(c?.abierto ?? null);
      })
      .catch(() => {
        if (activo) setAbierto(null);
      });
    return () => {
      activo = false;
    };
  }, [token, usuario?.rol]);

  async function cargarNotificaciones() {
    if (!token) return;
    setCargandoNotifs(true);
    setErrorNotifs(null);
    try {
      const data = await notificacionesApi.listar(token);
      setNotifs(data);
    } catch {
      setErrorNotifs('No se pudieron cargar las notificaciones.');
    } finally {
      setCargandoNotifs(false);
    }
  }

  useEffect(() => {
    if (!token || usuario?.rol !== 'COMERCIANTE') return;
    void cargarNotificaciones();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, usuario?.rol]);

  useEffect(() => {
    if (notifsAbiertas) void cargarNotificaciones();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notifsAbiertas]);

  async function marcarLeida(n: Notificacion) {
    if (!token || n.leida) return;
    try {
      const actualizada = await notificacionesApi.marcarLeida(token, n.id);
      setNotifs((prev) => prev.map((x) => (x.id === n.id ? actualizada : x)));
    } catch {
      // sin romper la UI; se puede reintentar
    }
  }

  async function alternarApertura(nuevo: boolean) {
    if (!token || cambiandoApertura) return;
    const anterior = abierto;
    setAbierto(nuevo);
    setCambiandoApertura(true);
    try {
      const resultado = await comerciosApi.cambiarApertura(token, nuevo);
      setAbierto(resultado.abierto);
      notifications.show({ message: resultado.abierto ? 'Tu comercio figura abierto.' : 'Tu comercio figura cerrado.' });
    } catch {
      setAbierto(anterior);
      notifications.show({ color: 'red', message: 'No pudimos cambiar el estado del local.' });
    } finally {
      setCambiandoApertura(false);
    }
  }

  if (cargando || !usuario) return null;

  const currentTab = TABS.find((tab) => location.pathname === tab.href || location.pathname.startsWith(tab.href + '/'))?.id ?? '';
  const noLeidas = notifs.filter((n) => !n.leida).length;
  const nombreComercio = comercio?.nombreFantasia?.trim() || usuario.nombre;
  const logo = resolverImagen(comercio?.logoUrl);
  const inicial = (nombreComercio || 'C').slice(0, 1).toUpperCase();
  const notifLabel = noLeidas > 0 ? `Notificaciones, ${noLeidas} sin leer` : 'Notificaciones';

  return (
    <header className="merchant-shell">
      <div className="merchant-topbar">
        <div className="merchant-topbar__inner">
          <Link to="/panel/pedidos" className="merchant-topbar__brand" aria-label="Ir al panel de pedidos">
            <img className="merchant-topbar__brand-image" src="/menorcost-header-logo.png" alt="Menorcost" />
          </Link>

          <div className="merchant-topbar__actions">
            <div className={`merchant-open-pill ${abierto ? 'is-open' : 'is-closed'}`}>
              <span className="merchant-open-pill__dot" aria-hidden="true" />
              <span className="merchant-open-pill__label">{abierto === null ? 'Local' : abierto ? 'Local abierto' : 'Local cerrado'}</span>
              <Switch
                checked={abierto ?? false}
                disabled={abierto === null || cambiandoApertura}
                onChange={(e) => void alternarApertura(e.currentTarget.checked)}
                size="sm"
                color="green"
                aria-label={abierto ? 'Cerrar local' : 'Abrir local'}
              />
            </div>

            <Popover opened={notifsAbiertas} onChange={setNotifsAbiertas} width={340} position="bottom-end" shadow="md">
              <Popover.Target>
                <button type="button" className="merchant-topbar__icon-btn" aria-label={notifLabel} onClick={() => setNotifsAbiertas((v) => !v)}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5m6 0a3 3 0 1 1-6 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  {noLeidas > 0 && <span className="merchant-topbar__notif-badge">{noLeidas}</span>}
                  <span className="merchant-topbar__icon-label">Notificaciones</span>
                </button>
              </Popover.Target>
              <Popover.Dropdown className="merchant-notifs">
                <div className="merchant-notifs__head">
                  <span>Notificaciones</span>
                </div>
                {cargandoNotifs ? (
                  <p className="merchant-notifs__empty">Cargando…</p>
                ) : errorNotifs ? (
                  <p className="merchant-notifs__empty">{errorNotifs}</p>
                ) : notifs.length === 0 ? (
                  <p className="merchant-notifs__empty">No tenés notificaciones.</p>
                ) : (
                  <ul className="merchant-notifs__list">
                    {notifs.map((n) => (
                      <li key={n.id}>
                        <button type="button" className={`merchant-notifs__item ${n.leida ? '' : 'is-unread'}`} onClick={() => void marcarLeida(n)}>
                          <span className="merchant-notifs__item-title">{n.titulo}</span>
                          <span className="merchant-notifs__item-msg">{n.mensaje}</span>
                          <span className="merchant-notifs__item-date">{formatearFechaNotif(n.createdAt)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Popover.Dropdown>
            </Popover>

            <Menu position="bottom-end" width={200} shadow="md">
              <Menu.Target>
                <button type="button" className="merchant-profile" aria-label="Abrir menú de perfil">
                  <span className="merchant-profile__avatar">
                    {logo ? <img src={logo} alt="" /> : <span>{inicial}</span>}
                  </span>
                  <span className="merchant-profile__text">
                    <span className="merchant-profile__name">{nombreComercio}</span>
                    <span className="merchant-profile__role">Comercio</span>
                  </span>
                  <svg className="merchant-profile__chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </button>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item onClick={() => navigate('/perfil')}>Mi perfil</Menu.Item>
                <Menu.Item
                  color="red"
                  onClick={() => {
                    cerrarSesion();
                    navigate('/login');
                  }}
                >
                  Cerrar sesión
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </div>
        </div>
      </div>

      <nav className="merchant-nav" aria-label="Secciones del comercio">
        <div className="merchant-nav__inner">
          {TABS.map((tab) => {
            const active = currentTab === tab.id;
            return (
              <Link key={tab.id} to={tab.href} className={`merchant-nav__tab ${active ? 'is-active' : ''}`} aria-current={active ? 'page' : undefined}>
                <IconoTab name={tab.icon} />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
