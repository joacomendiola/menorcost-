import { Loader, Modal, Select, TextInput, Textarea, Button } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  ApiError,
  notificacionesApi,
  pedidosApi,
  reportesApi,
  reputacionApi,
  type MotivoReporte,
  type Notificacion,
  type PedidoResumen,
  type PedidoTicket,
} from '../../api';
import { useAuth } from '../../auth/contexto';
import { EncabezadoCliente } from '../../comercios/EncabezadoCliente';
import { checkoutApi } from './checkoutApi';
import { ESTADOS_REPORTABLES_CLIENTE, motivosParaEstado } from './motivosReporte';
import { redirigirFueraDeLaApp } from './redireccion';
import './mis-pedidos.css';

const moneda = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const monedaEntera = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });

function mensajeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'No pudimos cargar tus pedidos.';
}

type TabId = 'todas' | 'pendientes' | 'entregados' | 'cancelados';
function esCancelado(estado: string) { return estado === 'CANCELADO' || estado === 'CANCELADO_POR_FALTA_RETIRO'; }
function etiquetaEstado(estado: string): { texto: string; clase: string } {
  switch (estado) {
    case 'PENDIENTE_DE_RETIRO': return { texto: '⏳ Pendiente de Retiro', clase: 'mr-badge mr-badge--pending' };
    case 'PENDIENTE_PAGO': return { texto: 'Pendiente de pago', clase: 'mr-badge mr-badge--pay' };
    case 'ENTREGADO': return { texto: '● Entregado', clase: 'mr-badge mr-badge--ok' };
    case 'CANCELADO':
    case 'CANCELADO_POR_FALTA_RETIRO': return { texto: '● Cancelado', clase: 'mr-badge mr-badge--bad' };
    default: return { texto: estado, clase: 'mr-badge' };
  }
}
function formatearFecha(iso: string): string {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function esHoy(iso: string): boolean {
  const d = new Date(iso); const hoy = new Date();
  return d.getFullYear() === hoy.getFullYear() && d.getMonth() === hoy.getMonth() && d.getDate() === hoy.getDate();
}
function dentroDePeriodo(iso: string, periodo: string): boolean {
  if (periodo === 'todos') return true;
  const d = new Date(iso).getTime(); if (Number.isNaN(d)) return true;
  const dias = periodo === '90' ? 90 : 30;
  return Date.now() - d <= dias * 86400000;
}

export function MisPedidosPage() {
  const { token, cargando: cargandoSesion } = useAuth();
  const navigate = useNavigate();
  const [pedidos, setPedidos] = useState<PedidoResumen[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [avisos, setAvisos] = useState<Notificacion[]>([]);
  const [tab, setTab] = useState<TabId>('pendientes');
  const [busqueda, setBusqueda] = useState('');
  const [periodo, setPeriodo] = useState<string>('30');
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [ticket, setTicket] = useState<PedidoTicket | null>(null);
  const [cargandoTicket, setCargandoTicket] = useState(false);
  const [errorTicket, setErrorTicket] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [modalCalificar, setModalCalificar] = useState(false);
  const [puntaje, setPuntaje] = useState(0);
  const [hover, setHover] = useState(0);
  const [comentario, setComentario] = useState('');
  const [enviandoCalificacion, setEnviandoCalificacion] = useState(false);
  const [modalReporte, setModalReporte] = useState(false);
  const [motivo, setMotivo] = useState<MotivoReporte | null>(null);
  const [descripcion, setDescripcion] = useState('');
  const [enviandoReporte, setEnviandoReporte] = useState(false);
  const [reintentandoPago, setReintentandoPago] = useState(false);

  const cargar = useCallback(async () => {
    if (!token) return;
    try { const data = await pedidosApi.listar(token); setPedidos(data); setError(''); }
    catch (err) { setError(mensajeError(err)); }
    finally { setCargando(false); }
  }, [token]);

  const cargarAvisos = useCallback(async () => {
    if (!token) return;
    try { const data = await notificacionesApi.listar(token); setAvisos(data.filter((n) => !n.leida && n.tipo.startsWith('PEDIDO_'))); }
    catch { /* secundario */ }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const cargarTodo = async () => { await cargar(); await cargarAvisos(); };
    void cargarTodo();
    const alVolver = () => { void cargarTodo(); };
    window.addEventListener('focus', alVolver);
    return () => window.removeEventListener('focus', alVolver);
  }, [token, cargar, cargarAvisos]);

  const pendientes = useMemo(() => pedidos.filter((p) => p.estado === 'PENDIENTE_DE_RETIRO'), [pedidos]);
  const entregados = useMemo(() => pedidos.filter((p) => p.estado === 'ENTREGADO'), [pedidos]);
  const cancelados = useMemo(() => pedidos.filter((p) => esCancelado(p.estado)), [pedidos]);

  useEffect(() => {
    if (!cargando && pedidos.length > 0 && tab === 'pendientes' && pendientes.length === 0) setTab('todas');
  }, [cargando, pedidos.length, pendientes.length, tab]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return pedidos.filter((p) => {
      if (!dentroDePeriodo(p.fechaPedido, periodo)) return false;
      if (tab === 'pendientes' && p.estado !== 'PENDIENTE_DE_RETIRO') return false;
      if (tab === 'entregados' && p.estado !== 'ENTREGADO') return false;
      if (tab === 'cancelados' && !esCancelado(p.estado)) return false;
      if (q) {
        const hay = `${p.codigoAlfanumerico} ${p.comercio?.nombre ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [pedidos, tab, busqueda, periodo]);

  const activosFiltrados = useMemo(() => filtrados.filter((p) => p.estado === 'PENDIENTE_DE_RETIRO' || p.estado === 'PENDIENTE_PAGO'), [filtrados]);
  const historialFiltrado = useMemo(() => filtrados.filter((p) => p.estado !== 'PENDIENTE_DE_RETIRO' && p.estado !== 'PENDIENTE_PAGO'), [filtrados]);

  useEffect(() => {
    if (filtrados.length === 0) { setSeleccionado(null); return; }
    if (!seleccionado || !filtrados.some((p) => p.codigoAlfanumerico === seleccionado)) {
      const primero = activosFiltrados[0] ?? filtrados[0];
      setSeleccionado(primero.codigoAlfanumerico);
    }
  }, [filtrados, activosFiltrados, seleccionado]);

  useEffect(() => {
    if (!token || !seleccionado) { setTicket(null); return; }
    let activo = true;
    setCargandoTicket(true); setErrorTicket('');
    void pedidosApi.obtenerPorCodigo(token, seleccionado)
      .then((data) => { if (activo) setTicket(data); })
      .catch((err) => { if (activo) { setErrorTicket(mensajeError(err)); setTicket(null); } })
      .finally(() => { if (activo) setCargandoTicket(false); });
    return () => { activo = false; };
  }, [token, seleccionado]);

  useEffect(() => {
    const codigoQR = ticket?.pagoEstado === 'PAGADO' ? ticket.codigoQR : undefined;
    if (!codigoQR) { setQrDataUrl(null); return; }
    let activo = true;
    QRCode.toDataURL(codigoQR, { width: 320, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0F172A', light: '#FFFFFF' } })
      .then((url) => { if (activo) setQrDataUrl(url); })
      .catch(() => { if (activo) setQrDataUrl(null); });
    return () => { activo = false; };
  }, [ticket?.codigoQR, ticket?.pagoEstado]);

  async function descartarAviso(aviso: Notificacion) {
    if (!token) return;
    setAvisos((actuales) => actuales.filter((item) => item.id !== aviso.id));
    try { await notificacionesApi.marcarLeida(token, aviso.id); } catch { /* noop */ }
    await Promise.all([cargar(), cargarAvisos()]);
  }

  async function reintentarPago(pedido: PedidoResumen | PedidoTicket) {
    if (!token) return;
    const id = pedido.idPedido;
    setReintentandoPago(true);
    try {
      const checkout = await checkoutApi.reintentar(token, id);
      if (checkout.urlRedireccion) { redirigirFueraDeLaApp(checkout.urlRedireccion); return; }
      navigate(`/checkout/resultado?idPedido=${encodeURIComponent(checkout.idPedido)}`);
    } catch (err) {
      notifications.show({ color: 'red', title: 'No se pudo reintentar el pago', message: mensajeError(err) });
    } finally { setReintentandoPago(false); }
  }

  async function enviarCalificacion(evento: FormEvent) {
    evento.preventDefault();
    if (!ticket || !token) return;
    if (puntaje < 1 || puntaje > 5) { notifications.show({ color: 'yellow', title: 'Falta la valoración', message: 'Debes seleccionar una valoración entre 1 y 5 estrellas' }); return; }
    setEnviandoCalificacion(true);
    try {
      const respuesta = await reputacionApi.calificar(token, { idPedido: ticket.idPedido, puntaje, comentario: comentario.trim() || undefined });
      setTicket((previo) => previo ? { ...previo, calificacion: { id: respuesta.calificacion.id_calificacion, puntaje: respuesta.calificacion.puntaje, comentario: respuesta.calificacion.comentario, fecha: respuesta.calificacion.fecha_creacion } } : previo);
      notifications.show({ color: 'green', title: '¡Gracias!', message: 'Calificación cargada exitosamente' });
      setModalCalificar(false); setPuntaje(0); setHover(0); setComentario('');
    } catch (err) { notifications.show({ color: 'red', title: 'No se pudo calificar', message: mensajeError(err) }); }
    finally { setEnviandoCalificacion(false); }
  }

  async function enviarReporte(evento: FormEvent) {
    evento.preventDefault();
    if (!ticket || !token) return;
    if (!motivo) { notifications.show({ color: 'yellow', title: 'Falta el motivo', message: 'Elegí un motivo para reportar el problema' }); return; }
    if (!motivosParaEstado('CLIENTE', ticket.estado).some((o) => o.value === motivo)) { notifications.show({ color: 'yellow', title: 'Motivo no válido', message: 'Elegí un motivo que corresponda al estado del pedido' }); return; }
    if (!descripcion.trim()) { notifications.show({ color: 'yellow', title: 'Falta la descripción', message: 'Por favor, especifica brevemente el problema ocurrido' }); return; }
    setEnviandoReporte(true);
    try {
      const reporte = await reportesApi.crear(token, { idPedido: ticket.idPedido, motivoCodigo: motivo, descripcion: descripcion.trim(), tipo_destino: 'COMERCIO' });
      setTicket((previo) => previo ? { ...previo, misReportes: [{ id: reporte.id_reporte, motivo: reporte.motivo, motivoCodigo: reporte.motivoCodigo ?? motivo, estado: reporte.estado_reporte, fecha: reporte.fecha_reporte }, ...previo.misReportes] } : previo);
      notifications.show(reporte.notificacionSoporte?.enviada === false
        ? { color: 'yellow', title: 'Reporte enviado; soporte no notificado', message: reporte.notificacionSoporte?.aviso ?? 'El reporte se guardó, pero no se pudo notificar al soporte.' }
        : { color: 'green', title: 'Reporte enviado', message: 'El reporte quedó en revisión (PENDIENTE_REVISION).' });
      setModalReporte(false); setMotivo(null); setDescripcion('');
    } catch (err) { notifications.show({ color: 'red', title: 'No se pudo enviar el reporte', message: mensajeError(err) }); }
    finally { setEnviandoReporte(false); }
  }

  if (!cargandoSesion && !token) {
    return (
      <>
        <EncabezadoCliente busqueda="" direccionLabel="Mi dirección" onCambioBusqueda={() => undefined} onBuscar={(e) => e.preventDefault()} />
        <main className="mr-page"><div className="mr-wrap"><div className="mr-empty"><h2>Iniciá sesión</h2><p>Necesitás una sesión activa para ver tus reservas.</p><Button onClick={() => navigate('/login')}>Ir a iniciar sesión</Button></div></div></main>
      </>
    );
  }

  const nombreTab = tab === 'pendientes' ? 'Pendientes' : tab === 'entregados' ? 'Entregados' : tab === 'cancelados' ? 'Cancelados' : 'Todas';
  const reporteAbierto = ticket?.misReportes.find((r) => ['PENDIENTE_REVISION', 'BAJO_INVESTIGACION'].includes(r.estado));
  const puedeReportar = !!ticket && ticket.estado !== 'PENDIENTE_PAGO' && ESTADOS_REPORTABLES_CLIENTE.includes(ticket.estado);
  const valorEstrellas = hover || puntaje;
  const mostrarQR = ticket?.pagoEstado === 'PAGADO' && (ticket.estado === 'PENDIENTE_DE_RETIRO' || ticket.estado === 'ENTREGADO');

  return (
    <>
      <EncabezadoCliente busqueda={busqueda} direccionLabel="Mi dirección" placeholder="Buscar por local o código..." onCambioBusqueda={setBusqueda} onBuscar={(e) => { e.preventDefault(); }} reservasCount={pendientes.length} />

      <main className="mr-page">
        <div className="mr-wrap">
          <button type="button" className="mr-back" onClick={() => navigate('/inicio')}>← Volver al inicio</button>
          <h1 className="mr-title">Mis Reservas y Retiros</h1>

          {avisos.length > 0 && (
            <div style={{ display: 'grid', gap: 10, marginTop: 16 }}>
              {avisos.map((aviso) => (
                <div key={aviso.id} className="mr-alert" role="status" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
                  <div><strong>{aviso.titulo}</strong><div>{aviso.mensaje}</div></div>
                  <button type="button" className="mr-action-btn" onClick={() => void descartarAviso(aviso)}>Entendido</button>
                </div>
              ))}
            </div>
          )}

          <div className="mr-toolbar">
            <div className="mr-tabs" role="tablist" aria-label="Filtro de reservas">
              <button type="button" role="tab" aria-selected={tab === 'todas'} className={`mr-tab ${tab === 'todas' ? 'is-active' : ''}`} onClick={() => setTab('todas')}>Todas <span className="mr-tab__count">({pedidos.length})</span></button>
              <button type="button" role="tab" aria-selected={tab === 'pendientes'} className={`mr-tab ${tab === 'pendientes' ? 'is-active' : ''}`} onClick={() => setTab('pendientes')}><span className="mr-tab__dot" aria-hidden="true" /> Pendientes de Retiro <span className="mr-tab__badge">{pendientes.length}</span></button>
              <button type="button" role="tab" aria-selected={tab === 'entregados'} className={`mr-tab ${tab === 'entregados' ? 'is-active' : ''}`} onClick={() => setTab('entregados')}>Entregados / Retirados <span className="mr-tab__count">({entregados.length})</span></button>
              <button type="button" role="tab" aria-selected={tab === 'cancelados'} className={`mr-tab ${tab === 'cancelados' ? 'is-active' : ''}`} onClick={() => setTab('cancelados')}>Cancelados <span className="mr-tab__count">({cancelados.length})</span></button>
            </div>
            <div className="mr-filters">
              <TextInput placeholder="Buscar por local o código..." value={busqueda} onChange={(e) => setBusqueda(e.currentTarget.value)} leftSection={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="7" stroke="#94A3B8" strokeWidth="1.8"/><path d="m20 20-3.5-3.5" stroke="#94A3B8" strokeWidth="1.8" strokeLinecap="round"/></svg>} />
              <Select value={periodo} onChange={(v) => setPeriodo(v ?? '30')} data={[{ value: '30', label: 'Últimos 30 días' }, { value: '90', label: 'Últimos 3 meses' }, { value: 'todos', label: 'Todos' }]} aria-label="Período" />
            </div>
          </div>

          {cargando ? (
            <div className="mr-loading"><Loader color="blue" /></div>
          ) : error ? (
            <div className="mr-empty" role="alert"><p>{error}</p></div>
          ) : pedidos.length === 0 ? (
            <div className="mr-empty"><h2>Todavía no tenés reservas</h2><p>Cuando compres en un comercio, tus reservas van a aparecer acá.</p><Button onClick={() => navigate('/inicio')}>Explorar ofertas</Button></div>
          ) : filtrados.length === 0 ? (
            <div className="mr-empty"><h2>No hay reservas en este filtro</h2><p>Probá con otro estado, período o búsqueda.</p></div>
          ) : (
            <div className="mr-layout">
              <section aria-label="Listado de reservas">
                <h2 className="mr-list-head">Tus Reservas ({nombreTab})</h2>

                {activosFiltrados.length > 0 && (
                  <div className="mr-group">
                    <p className="mr-group__title">Activas ({activosFiltrados.length})</p>
                    <div className="mr-cards">
                      {activosFiltrados.map((p) => {
                        const badge = etiquetaEstado(p.estado);
                        const seleccionadoActual = seleccionado === p.codigoAlfanumerico;
                        const fechaRetiro = p.franjaHorario ? (esHoy(p.fechaPedido) ? 'Retiro hoy' : `Retiro ${formatearFecha(p.fechaPedido)}`) : 'Retiro a coordinar';
                        return (
                          <button type="button" key={p.idPedido} className={`mr-card ${seleccionadoActual ? 'is-selected' : ''}`} onClick={() => setSeleccionado(p.codigoAlfanumerico)}>
                            <div className="mr-card__top">
                              <span className="mr-card__code">Pedido #{p.codigoAlfanumerico}</span>
                              <span className={badge.clase}>{badge.texto}</span>
                            </div>
                            <p className="mr-card__commerce">{p.comercio?.nombre ?? 'Comercio'}</p>
                            <p className="mr-card__meta">
                              {p.franjaHorario ? `${fechaRetiro}: ${p.franjaHorario.inicio} a ${p.franjaHorario.fin} hs` : fechaRetiro}
                              {' · '}{p.itemsCantidad} {p.itemsCantidad === 1 ? 'producto' : 'productos'} · {monedaEntera.format(Number(p.total))}
                            </p>
                            <div className={`mr-card__pill ${p.estado === 'PENDIENTE_PAGO' ? 'is-pay' : ''}`}>
                              {p.estado === 'PENDIENTE_PAGO' ? '⚠ Pendiente de pago' : '✓ Acreditado · Retiro con QR'}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {historialFiltrado.length > 0 && (
                  <div className="mr-group">
                    <p className="mr-group__title">Historial de Reservas ({historialFiltrado.length})</p>
                    <div className="mr-cards">
                      {historialFiltrado.map((p) => {
                        const badge = etiquetaEstado(p.estado);
                        const seleccionadoActual = seleccionado === p.codigoAlfanumerico;
                        return (
                          <button type="button" key={p.idPedido} className={`mr-card mr-card--compact ${seleccionadoActual ? 'is-selected' : ''}`} onClick={() => setSeleccionado(p.codigoAlfanumerico)}>
                            <div className="mr-card__top">
                              <span className="mr-card__code">Pedido #{p.codigoAlfanumerico}</span>
                              <span className={badge.clase}>{badge.texto}</span>
                            </div>
                            <p className="mr-card__commerce">{p.comercio?.nombre ?? 'Comercio'}</p>
                            <p className="mr-card__meta">{formatearFecha(p.fechaPedido)} · {monedaEntera.format(Number(p.total))}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>

              <section className="mr-detail" aria-label="Detalle de la reserva">
                <h2 className="mr-detail__head">Detalle de la Reserva</h2>

                {cargandoTicket ? (
                  <div className="mr-loading-box"><Loader color="blue" /></div>
                ) : errorTicket ? (
                  <div className="mr-loading-box" role="alert">{errorTicket}</div>
                ) : !ticket ? (
                  <div className="mr-loading-box">Seleccioná una reserva para ver el detalle.</div>
                ) : (
                  <>
                    <div className="mr-panel">
                      <div className="mr-banner">
                        <div className="mr-banner__status">
                          <span className={`mr-dot ${ticket.estado === 'ENTREGADO' ? 'is-ok' : esCancelado(ticket.estado) ? 'is-bad' : ''}`} aria-hidden="true" />
                          {etiquetaEstado(ticket.estado).texto.replace(/^. /, '')}
                          {ticket.franjaHorario ? ` · ${ticket.franjaHorario.inicio} a ${ticket.franjaHorario.fin} hs` : ''}
                        </div>
                      </div>
                      <div className="mr-merchant-row">
                        <div className="mr-merchant">
                          <div className="mr-merchant__logo" aria-hidden="true">
                            {(ticket.comercio?.nombre ?? 'C').slice(0, 1).toUpperCase()}
                          </div>
                          <div>
                            <p className="mr-merchant__name">{ticket.comercio?.nombre ?? 'Comercio'}</p>
                            <p className="mr-merchant__sub">Listo para retirar en mostrador</p>
                          </div>
                        </div>
                        {ticket.comercio?.idComercio && (
                          <button type="button" className="mr-merchant__link" onClick={() => navigate(`/comercios/${encodeURIComponent(ticket.comercio!.idComercio)}`)}>Ir al local ↗</button>
                        )}
                      </div>
                      <div className="mr-actions">
                        {ticket.estado === 'PENDIENTE_PAGO' && (
                          <button type="button" className="mr-action-btn" disabled={reintentandoPago} onClick={() => void reintentarPago(ticket)}>{reintentandoPago ? 'Reintentando…' : 'Reintentar pago'}</button>
                        )}
                        <button type="button" className="mr-action-btn" onClick={() => { if (ticket.calificacion) { notifications.show({ message: 'Ya calificaste este pedido.' }); } else if (ticket.estado !== 'ENTREGADO') { notifications.show({ message: 'Podés calificar cuando el pedido esté entregado.' }); } else { setPuntaje(0); setHover(0); setComentario(''); setModalCalificar(true); } }}>☆ Opinar</button>
                        <button type="button" className="mr-action-btn" onClick={() => { if (ticket.comercio?.idComercio) navigate(`/comercios/${encodeURIComponent(ticket.comercio.idComercio)}`); }}>◎ Cómo llegar</button>
                        <button type="button" className="mr-action-btn" onClick={() => { if (!puedeReportar) { notifications.show({ message: 'Este pedido no admite reporte en su estado actual.' }); return; } if (reporteAbierto) { notifications.show({ message: 'Ya tenés un reporte abierto para este pedido.' }); return; } setMotivo(null); setDescripcion(''); setModalReporte(true); }}>⚠ Reportar problema</button>
                      </div>
                    </div>

                    <div className="mr-detail-grid">
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                        <div className="mr-subcard">
                          <h3 className="mr-subcard__title">Código QR de Retiro Presencial</h3>
                          <div className="mr-qr-box">
                            {mostrarQR ? (qrDataUrl ? <img src={qrDataUrl} alt={`Código QR del pedido ${ticket.codigoAlfanumerico}`} /> : <div className="mr-qr-empty">Generando código QR…</div>) : (
                              <div className="mr-qr-empty">{ticket.estado === 'PENDIENTE_PAGO' ? 'El QR se habilita cuando Mercado Pago confirme el pago.' : 'QR no disponible para este estado.'}</div>
                            )}
                          </div>
                          <p className="mr-code">Código de Retiro: <strong>{ticket.codigoAlfanumerico}</strong></p>
                          <p className="mr-note">Mostrá este código QR o indicá el código alfanumérico en el mostrador del comercio para retirar tu pedido. No hay envíos a domicilio.</p>
                        </div>

                        <div className="mr-subcard">
                          <h3 className="mr-subcard__title">Detalles sobre la entrega y retiro</h3>
                          <div className="mr-kv">
                            <div className="mr-kv__row"><span className="mr-kv__label">Tipo de entrega</span><span className="mr-kv__value">Retiro en mostrador (Presencial con QR)</span></div>
                            <div className="mr-kv__row"><span className="mr-kv__label">Lugar de retiro</span><span className="mr-kv__value">{ticket.comercio?.nombre ?? '—'}</span></div>
                            <div className="mr-kv__row"><span className="mr-kv__label">Franja horaria para retirar</span><span className="mr-kv__value">{ticket.franjaHorario ? `${ticket.franjaHorario.inicio} a ${ticket.franjaHorario.fin} hs` : 'A coordinar'}</span></div>
                            <div className="mr-kv__row"><span className="mr-kv__label">Notas para el local</span><span className="mr-kv__value">Retiro por mostrador principal.</span></div>
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                        <div className="mr-subcard">
                          <h3 className="mr-subcard__title">Detalle de tu pago</h3>
                          <p className="mr-pay-sub">{ticket.pagoEstado === 'PAGADO' ? 'Pago acreditado vía Mercado Pago' : ticket.pagoEstado === 'PENDIENTE' ? 'Pago pendiente' : ticket.pagoEstado ? `Pago: ${ticket.pagoEstado.toLowerCase()}` : 'Estado de pago no disponible'}</p>
                          <div className="mr-pay-rows">
                            <div className="mr-pay-row"><span>Productos (Precio de lista)</span><strong>{moneda.format(Number(ticket.subtotal))}</strong></div>
                            {Number(ticket.tarifaServicio) > 0 && <div className="mr-pay-row"><span>Tarifa de servicio</span><strong>{moneda.format(Number(ticket.tarifaServicio))}</strong></div>}
                            <div className="mr-pay-row is-total"><span>Total abonado</span><strong>{moneda.format(Number(ticket.total))}</strong></div>
                          </div>
                          <div className="mr-pay-foot">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" stroke="#64748B" strokeWidth="1.8"/><path d="M3 9h18" stroke="#64748B" strokeWidth="1.8"/></svg>
                            <span>Mercado Pago</span>
                            <span className="mr-pay-foot__amount">{moneda.format(Number(ticket.total))}</span>
                          </div>
                        </div>

                        <div className="mr-subcard">
                          <h3 className="mr-subcard__title">Tu pedido</h3>
                          <div className="mr-items">
                            {ticket.items.map((item) => (
                              <div className="mr-item" key={item.id}>
                                {item.imagen ? <img className="mr-item__img" src={item.imagen} alt="" /> : <div className="mr-item__img mr-item__img--ph" aria-hidden="true">🛍️</div>}
                                <div className="mr-item__body">
                                  <p className="mr-item__title">{item.titulo}</p>
                                  <div className="mr-item__price"><strong>{moneda.format(Number(item.precioUnitario))}</strong></div>
                                </div>
                                <span className="mr-item__qty">{item.cantidad}x</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {ticket.calificacion && <div className="mr-subcard"><p className="mr-note" style={{ textAlign: 'left' }}>Tu calificación: {'★'.repeat(ticket.calificacion.puntaje)}{'☆'.repeat(5 - ticket.calificacion.puntaje)}{ticket.calificacion.comentario ? ` · \"${ticket.calificacion.comentario}\"` : ''}</p></div>}
                    {reporteAbierto && <div className="mr-subcard"><p className="mr-note" style={{ textAlign: 'left' }}>Reporte en revisión: {reporteAbierto.motivo} ({reporteAbierto.estado}).</p></div>}
                  </>
                )}
              </section>
            </div>
          )}
        </div>
      </main>

      <Modal opened={modalCalificar} onClose={() => setModalCalificar(false)} title="Calificá tu pedido" centered>
        <form onSubmit={enviarCalificacion}>
          <div className="mr-modal-stars" role="radiogroup" aria-label="Valoración del pedido">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={puntaje === n} aria-label={`${n} estrella${n > 1 ? 's' : ''}`} className={`mr-star${n <= valorEstrellas ? ' is-active' : ''}`} onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(0)} onFocus={() => setHover(n)} onBlur={() => setHover(0)} onClick={() => setPuntaje(n)}>★</button>
            ))}
          </div>
          <Textarea label="Comentario (opcional)" placeholder="Contale al comercio cómo fue tu experiencia" value={comentario} onChange={(e) => setComentario(e.currentTarget.value)} maxLength={250} autosize minRows={3} />
          <div className="mr-modal-actions"><Button variant="default" onClick={() => setModalCalificar(false)}>Cancelar</Button><Button type="submit" loading={enviandoCalificacion}>Enviar calificación</Button></div>
        </form>
      </Modal>

      <Modal opened={modalReporte} onClose={() => setModalReporte(false)} title="Reportar problema" centered>
        <form onSubmit={enviarReporte}>
          <Select label="Motivo" placeholder="Elegí un motivo" value={motivo} onChange={(v) => setMotivo((v as MotivoReporte) ?? null)} data={ticket ? motivosParaEstado('CLIENTE', ticket.estado).map((m) => ({ value: m.value, label: m.label })) : []} mb="sm" />
          <Textarea label="Descripción" placeholder="Contanos brevemente qué pasó" value={descripcion} onChange={(e) => setDescripcion(e.currentTarget.value)} minRows={3} autosize />
          <div className="mr-modal-actions"><Button variant="default" onClick={() => setModalReporte(false)}>Cancelar</Button><Button type="submit" color="red" loading={enviandoReporte}>Enviar reporte</Button></div>
        </form>
      </Modal>
    </>
  );
}
