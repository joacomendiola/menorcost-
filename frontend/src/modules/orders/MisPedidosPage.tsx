import { Loader, Select, TextInput } from '@mantine/core';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ApiError,
  notificacionesApi,
  pedidosApi,
  type Notificacion,
  type PedidoResumen,
} from '../../api';
import { useAuth } from '../../auth/contexto';
import { EncabezadoCliente } from '../../comercios/EncabezadoCliente';
import { checkoutApi } from './checkoutApi';
import { metaEstadoPedido } from './estadosPedido';
import { redirigirFueraDeLaApp } from './redireccion';
import './mis-pedidos.css';

const moneda = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function mensajeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'No pudimos cargar tus pedidos.';
}

function detalleItems(pedido: PedidoResumen): string {
  return pedido.items.map((item) => `${item.cantidad}x ${item.titulo}`).join(', ');
}

function formatearFecha(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function dentroDePeriodo(iso: string, periodo: string): boolean {
  if (periodo === 'todos') return true;
  const d = new Date(iso).getTime();
  if (Number.isNaN(d)) return true;
  const dias = periodo === '90' ? 90 : 30;
  return Date.now() - d <= dias * 24 * 60 * 60 * 1000;
}

function esCancelado(estado: string) {
  return estado === 'CANCELADO' || estado === 'CANCELADO_POR_FALTA_RETIRO';
}

function codigoDesdeNotificacion(n: Notificacion): string | null {
  const m = n.mensaje.match(/\b([A-Z0-9]{6,})\b/);
  return m?.[1] ?? null;
}

type TabId = 'todas' | 'pendientes' | 'entregados' | 'cancelados';

export function MisPedidosPage() {
  const { token, cargando: cargandoSesion } = useAuth();
  const navigate = useNavigate();

  const [pedidos, setPedidos] = useState<PedidoResumen[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [avisos, setAvisos] = useState<Notificacion[]>([]);
  const [reintentando, setReintentando] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>('todas');
  const [busqueda, setBusqueda] = useState('');
  const [periodo, setPeriodo] = useState<string>('todos');

  const cargar = useCallback(async () => {
    if (!token) return;
    try {
      const data = await pedidosApi.listar(token);
      setPedidos(data);
      setError('');
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setCargando(false);
    }
  }, [token]);

  const cargarAvisos = useCallback(async () => {
    if (!token) return;
    try {
      const data = await notificacionesApi.listar(token);
      setAvisos(data.filter((n) => !n.leida && n.tipo.startsWith('PEDIDO_')));
    } catch {
      // El aviso es secundario: si falla, la lista de pedidos igual se muestra.
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const cargarTodo = async () => { await cargar(); await cargarAvisos(); };
    void cargarTodo();
    // Al volver a la pestaña se revalida: el comercio pudo entregar el pedido
    // mientras la pantalla estaba abierta.
    const alVolver = () => { void cargarTodo(); };
    window.addEventListener('focus', alVolver);
    return () => window.removeEventListener('focus', alVolver);
  }, [token, cargar, cargarAvisos]);

  async function descartarAviso(aviso: Notificacion) {
    if (!token) return;
    setAvisos((actuales) => actuales.filter((item) => item.id !== aviso.id));
    try {
      await notificacionesApi.marcarLeida(token, aviso.id);
    } catch {
      // Si falla, el aviso se vuelve a mostrar en la próxima visita.
    }
    // Se revalida en vez de confiar solo en el estado optimista.
    await Promise.all([cargar(), cargarAvisos()]);
  }

  async function reintentarPago(pedido: PedidoResumen) {
    if (!token) return;
    setReintentando(pedido.idPedido);
    try {
      const checkout = await checkoutApi.reintentar(token, pedido.idPedido);
      if (checkout.urlRedireccion) { redirigirFueraDeLaApp(checkout.urlRedireccion); return; }
      navigate(`/checkout/resultado?idPedido=${encodeURIComponent(checkout.idPedido)}`);
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setReintentando(null);
    }
  }

  const pendientes = useMemo(() => pedidos.filter((p) => p.estado === 'PENDIENTE_DE_RETIRO' || p.estado === 'PENDIENTE_PAGO'), [pedidos]);
  const entregados = useMemo(() => pedidos.filter((p) => p.estado === 'ENTREGADO'), [pedidos]);
  const cancelados = useMemo(() => pedidos.filter((p) => esCancelado(p.estado)), [pedidos]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return pedidos.filter((p) => {
      if (!dentroDePeriodo(p.fechaPedido, periodo)) return false;
      if (tab === 'pendientes' && !(p.estado === 'PENDIENTE_DE_RETIRO' || p.estado === 'PENDIENTE_PAGO')) return false;
      if (tab === 'entregados' && p.estado !== 'ENTREGADO') return false;
      if (tab === 'cancelados' && !esCancelado(p.estado)) return false;
      if (q) {
        const nombre = (p.comercio?.nombre ?? '').toLowerCase();
        const codigo = p.codigoAlfanumerico.toLowerCase();
        if (!nombre.includes(q) && !codigo.includes(q)) return false;
      }
      return true;
    });
  }, [pedidos, tab, busqueda, periodo]);

  if (!cargandoSesion && !token) {
    return (
      <>
        <EncabezadoCliente compacto direccionLabel="Mi dirección" seccionActiva="reservas" selectorDireccion />
        <main className="mr-page"><div className="mr-wrap"><div className="mr-empty"><h2>Iniciá sesión</h2><p className="muted">Necesitás una sesión activa para ver tus pedidos.</p></div></div></main>
      </>
    );
  }

  return (
    <>
      <EncabezadoCliente compacto direccionLabel="Mi dirección" seccionActiva="reservas" selectorDireccion />
      <main className="mr-page">
        <div className="mr-wrap">
          <button type="button" className="mr-back" onClick={() => navigate('/inicio')}>← Volver al inicio</button>
          <div className="mr-head">
            <h1>Mis pedidos</h1>
            <p>Historial de tus reservas y compras en comercios.</p>
          </div>

          <div className="mr-toolbar">
            <div className="mr-tabs" role="tablist" aria-label="Estado de pedidos">
              {([
                ['todas', `Todas (${pedidos.length})`],
                ['pendientes', `Pendientes de retiro (${pendientes.length})`],
                ['entregados', `Entregados (${entregados.length})`],
                ['cancelados', `Cancelados (${cancelados.length})`],
              ] as [TabId, string][]).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} className={`mr-tab${tab === id ? ' is-active' : ''}`} onClick={() => setTab(id)}>{label}</button>
              ))}
            </div>
            <div className="mr-filters">
              <TextInput className="mr-search" placeholder="Buscar por local o ID de pedido..." aria-label="Buscar por local o ID de pedido" value={busqueda} onChange={(e) => setBusqueda(e.currentTarget.value)} />
              <Select className="mr-period" aria-label="Período" value={periodo} onChange={(v) => setPeriodo(v ?? '30')} data={[{ value: '30', label: 'Últimos 30 días' }, { value: '90', label: 'Últimos 3 meses' }, { value: 'todos', label: 'Todos' }]} />
            </div>
          </div>

          {avisos.length > 0 && (
            <section className="mr-notices" aria-label="Avisos de pedidos">
              {avisos.map((aviso) => {
                const codigo = codigoDesdeNotificacion(aviso);
                return (
                  <article key={aviso.id} className="mr-notice" role="status">
                    <div>
                      <p className="mr-notice__title">{aviso.titulo}</p>
                      <p className="mr-notice__msg">{aviso.mensaje}</p>
                    </div>
                    <div className="mr-notice__actions">
                      {codigo && <button type="button" className="mr-btn-primary" onClick={() => navigate(`/pedido/${codigo}`)}>Calificar pedido</button>}
                      <button type="button" className="mr-btn-secondary" onClick={() => void descartarAviso(aviso)}>Entendido</button>
                    </div>
                  </article>
                );
              })}
            </section>
          )}

          {cargando ? (
            <div className="tienda-cargando" style={{ marginTop: 32 }}><Loader color="brand" /></div>
          ) : error ? (
            <section className="mr-empty"><p role="alert">{error}</p></section>
          ) : pedidos.length === 0 ? (
            <section className="mr-empty"><h2>Todavía no tenés pedidos</h2><p className="muted">Cuando compres en un comercio, tus pedidos van a aparecer acá.</p></section>
          ) : filtrados.length === 0 ? (
            <section className="mr-empty"><h2>No hay pedidos para este filtro</h2><p className="muted">Probá cambiando la búsqueda o el período.</p></section>
          ) : (
            <section className="mr-list">
              {filtrados.map((pedido) => {
                const estado = metaEstadoPedido(pedido.estado);
                const badgeClass = pedido.estado === 'PENDIENTE_DE_RETIRO' ? 'mr-badge mr-badge--pending'
                  : pedido.estado === 'PENDIENTE_PAGO' ? 'mr-badge mr-badge--pay'
                  : pedido.estado === 'ENTREGADO' ? 'mr-badge mr-badge--ok'
                  : 'mr-badge mr-badge--bad';
                const franja = pedido.franjaHorario ? `Retiro: ${pedido.franjaHorario.inicio} - ${pedido.franjaHorario.fin} hs` : 'Retiro a coordinar';
                const resumenItems = detalleItems(pedido);
                return (
                  <article key={pedido.idPedido} className="mr-card">
                    <div className="mr-card__top">
                      <div>
                        <p className="mr-card__commerce"><strong>{pedido.comercio?.nombre ?? 'Comercio'}</strong> <span className="mr-card__meta">· <span className="mr-card__code">#{pedido.codigoAlfanumerico}</span> · {formatearFecha(pedido.fechaPedido)}</span></p>
                        <p className="mr-card__pickup">{franja}</p>
                        <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0,0,0,0)' }}>Retiro {pedido.franjaHorario ? `${pedido.franjaHorario.inicio} – ${pedido.franjaHorario.fin}` : 'a coordinar'} · {moneda.format(Number(pedido.total))} · {resumenItems}</span>
                      </div>
                      <span className={badgeClass}>{estado.label}</span>
                    </div>
                    <div className="mr-card__bottom">
                      <p className="mr-card__items">{resumenItems || 'Sin ítems'}</p>
                      <p className="mr-card__total">Total: <strong>{moneda.format(Number(pedido.total))}</strong></p>
                      <div className="mr-card__actions">
                        {pedido.estado === 'PENDIENTE_PAGO' ? (
                          <button type="button" className="mr-btn-primary" disabled={reintentando === pedido.idPedido} onClick={() => void reintentarPago(pedido)}>
                            {reintentando === pedido.idPedido ? 'Reintentando…' : 'Reintentar pago'}
                          </button>
                        ) : pedido.estado === 'PENDIENTE_DE_RETIRO' ? (
                          <>
                            <button type="button" className="mr-btn-primary" onClick={() => navigate(`/pedido/${pedido.codigoAlfanumerico}`)}>Ver código QR</button>
                            <button type="button" className="mr-btn-secondary" onClick={() => navigate(`/pedido/${pedido.codigoAlfanumerico}`)}>Ver detalle</button>
                          </>
                        ) : pedido.estado === 'ENTREGADO' ? (
                          <>
                            <button type="button" className="mr-btn-secondary" onClick={() => navigate(`/pedido/${pedido.codigoAlfanumerico}#calificar`)}>Calificar</button>
                            <button type="button" className="mr-btn-secondary" onClick={() => navigate(`/pedido/${pedido.codigoAlfanumerico}`)}>Ver detalle</button>
                          </>
                        ) : (
                          <button type="button" className="mr-btn-secondary" onClick={() => navigate(`/pedido/${pedido.codigoAlfanumerico}`)}>Ver detalle</button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
          )}
        </div>
      </main>
    </>
  );
}
