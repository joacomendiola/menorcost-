import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button, Modal, Popover, Select, Text, Textarea, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { ApiError, pedidosApi, reportesApi } from '../../api';
import type {
  EntregaValidada,
  MotivoReporte,
  PedidoComercio,
  PedidoReportableComerciante,
} from '../../api';
import { useAuth } from '../../auth/contexto';
import { Badge } from '../../components/ui/Badge';
import { metaEstadoPago, metaEstadoPedido } from '../orders/estadosPedido';
import { motivosParaEstado } from '../orders/motivosReporte';
import { EscanerQR } from './EscanerQR';

const money = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 2,
});

const fechaCorta = new Intl.DateTimeFormat('es-AR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

type TabEstado = 'todos' | 'PENDIENTE_PAGO' | 'PENDIENTE_DE_RETIRO' | 'ENTREGADO' | 'CANCELADOS';

const TABS: Array<{ id: TabEstado; label: string }> = [
  { id: 'todos', label: 'Todos' },
  { id: 'PENDIENTE_PAGO', label: 'Pendientes de pago' },
  { id: 'PENDIENTE_DE_RETIRO', label: 'Pendientes de retiro' },
  { id: 'ENTREGADO', label: 'Entregados' },
  { id: 'CANCELADOS', label: 'Cancelados' },
];

function mensajeDeError(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function esCancelado(estado: string) {
  return estado === 'CANCELADO' || estado === 'CANCELADO_POR_FALTA_RETIRO';
}

function perteneceATab(estado: string, tab: TabEstado) {
  if (tab === 'todos') return true;
  if (tab === 'CANCELADOS') return esCancelado(estado);
  return estado === tab;
}

function diaLocal(iso: string) {
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function etiquetaFechaFiltro(valor: string) {
  if (!valor) return 'Todas las fechas (histórico)';
  const [y, m, d] = valor.split('-').map(Number);
  if (!y || !m || !d) return 'Todas las fechas (histórico)';
  return fechaCorta.format(new Date(y, m - 1, d));
}

function nombreCliente(pedido: PedidoComercio) {
  if (!pedido.cliente) return null;
  return `${pedido.cliente.nombre} ${pedido.cliente.apellido}`.trim();
}

function textoPago(pedido: PedidoComercio) {
  if (pedido.pagoEstado === 'PAGADO') return 'Pagado (Mercado Pago)';
  if (pedido.pagoEstado === 'REEMBOLSADO') return 'Reembolsado';
  if (pedido.pagoEstado === 'RECHAZADO') return 'Pago rechazado';
  if (pedido.pagoEstado === 'PENDIENTE' || pedido.estado === 'PENDIENTE_PAGO') return 'Pago pendiente';
  if (pedido.estado === 'CANCELADO' || pedido.estado === 'CANCELADO_POR_FALTA_RETIRO') {
    return pedido.pagoEstado ? metaEstadoPago(pedido.pagoEstado).label : 'Sin pago';
  }
  if (pedido.estado === 'PENDIENTE_DE_RETIRO' && pedido.pagoEstado !== 'PAGADO') {
    return 'Pago pendiente';
  }
  return pedido.pagoEstado ? metaEstadoPago(pedido.pagoEstado).label : null;
}

function textoFranja(pedido: PedidoComercio) {
  if (!pedido.franjaHorario) return null;
  return `Retiro: ${pedido.franjaHorario.inicio}–${pedido.franjaHorario.fin} hs`;
}

export function PedidosPanel() {
  const { token, cerrarSesion } = useAuth();

  const [pedidos, setPedidos] = useState<PedidoComercio[]>([]);
  const [reportables, setReportables] = useState<Record<string, PedidoReportableComerciante>>({});
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<TabEstado>('todos');
  const [busqueda, setBusqueda] = useState('');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [fechaPopover, setFechaPopover] = useState(false);

  // verificación de entrega
  const [codigo, setCodigo] = useState('');
  const [validando, setValidando] = useState(false);
  const [validacion, setValidacion] = useState<EntregaValidada | null>(null);
  const [errorValidacion, setErrorValidacion] = useState<string | null>(null);
  const [entregando, setEntregando] = useState(false);
  const [confirmarEntregaId, setConfirmarEntregaId] = useState<{ id: string; codigo: string } | null>(null);

  // cancelar pendiente de pago
  const [cancelando, setCancelando] = useState<string | null>(null);
  const [confirmarCancelar, setConfirmarCancelar] = useState<PedidoComercio | null>(null);

  // reportes
  const [reporteAbierto, setReporteAbierto] = useState<string | null>(null);
  const [motivos, setMotivos] = useState<Record<string, MotivoReporte | null>>({});
  const [descripciones, setDescripciones] = useState<Record<string, string>>({});
  const [procesando, setProcesando] = useState<string | null>(null);

  const manejarError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ApiError && err.status === 401) {
        cerrarSesion();
        return null;
      }
      return mensajeDeError(err, fallback);
    },
    [cerrarSesion],
  );

  const cargar = useCallback(
    async (activa?: () => boolean) => {
      if (!token) return;
      try {
        const [todos, reportablesLista] = await Promise.all([
          pedidosApi.comercio(token),
          reportesApi.pedidosComerciante(token),
        ]);
        if (activa && !activa()) return;
        setPedidos(todos);
        const mapa: Record<string, PedidoReportableComerciante> = {};
        for (const p of reportablesLista) mapa[p.id_pedido] = p;
        setReportables(mapa);
        setError(null);
      } catch (err) {
        const mensaje = manejarError(err, 'No se pudieron cargar los pedidos. Intentá nuevamente.');
        if (mensaje && (!activa || activa())) setError(mensaje);
      } finally {
        if (!activa || activa()) setCargando(false);
      }
    },
    [token, manejarError],
  );

  useEffect(() => {
    let activa = true;
    void cargar(() => activa);
    return () => {
      activa = false;
    };
  }, [cargar]);

  const pedidosPorFecha = useMemo(() => {
    if (!fechaDesde && !fechaHasta) return pedidos;
    return pedidos.filter((p) => {
      const dia = diaLocal(p.fechaPedido);
      if (fechaDesde && dia < fechaDesde) return false;
      if (fechaHasta && dia > fechaHasta) return false;
      return true;
    });
  }, [pedidos, fechaDesde, fechaHasta]);

  const contadores = useMemo(() => {
    const base = { todos: 0, PENDIENTE_PAGO: 0, PENDIENTE_DE_RETIRO: 0, ENTREGADO: 0, CANCELADOS: 0 };
    for (const p of pedidosPorFecha) {
      base.todos += 1;
      if (p.estado === 'PENDIENTE_PAGO') base.PENDIENTE_PAGO += 1;
      else if (p.estado === 'PENDIENTE_DE_RETIRO') base.PENDIENTE_DE_RETIRO += 1;
      else if (p.estado === 'ENTREGADO') base.ENTREGADO += 1;
      else if (esCancelado(p.estado)) base.CANCELADOS += 1;
    }
    return base;
  }, [pedidosPorFecha]);

  const pedidosVisibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return pedidosPorFecha.filter((p) => {
      if (!perteneceATab(p.estado, tab)) return false;
      if (!q) return true;
      const cliente = nombreCliente(p)?.toLowerCase() ?? '';
      return (
        p.codigoAlfanumerico.toLowerCase().includes(q) ||
        cliente.includes(q)
      );
    });
  }, [pedidosPorFecha, tab, busqueda]);

  async function validarCodigo(valor: string) {
    if (!token) return;
    const limpio = valor.trim();
    if (!limpio) {
      setErrorValidacion('Ingresá o escaneá el código del pedido.');
      return;
    }
    setValidando(true);
    setErrorValidacion(null);
    setValidacion(null);
    try {
      const resultado = await pedidosApi.validarEntrega(token, limpio);
      setValidacion(resultado);
      setCodigo(resultado.pedido.codigoAlfanumerico);
    } catch (err) {
      setErrorValidacion(manejarError(err, 'No pudimos validar el código. Intentá de nuevo.'));
    } finally {
      setValidando(false);
    }
  }

  async function confirmarEntrega(idPedido: string, codigoPedido: string) {
    if (!token) return;
    setEntregando(true);
    try {
      const resultado = await pedidosApi.entregar(token, idPedido);
      notifications.show({
        color: 'green',
        title: 'Entrega confirmada',
        message: resultado.yaEntregado
          ? 'Ese pedido ya figuraba como entregado.'
          : `Pedido ${codigoPedido} entregado. El cliente ya puede calificar y reportar.`,
      });
      setConfirmarEntregaId(null);
      setValidacion((actual) =>
        actual && actual.pedido.idPedido === idPedido
          ? { ...actual, puedeEntregar: false, motivo: 'Este pedido ya fue entregado.', pedido: { ...actual.pedido, estado: 'ENTREGADO' } }
          : actual,
      );
      setCodigo('');
      await cargar();
    } catch (err) {
      notifications.show({
        color: 'red',
        title: 'No se pudo confirmar la entrega',
        message: manejarError(err, 'Ocurrió un error inesperado.') ?? 'Ocurrió un error inesperado.',
      });
    } finally {
      setEntregando(false);
    }
  }

  async function cancelarPedido(pedido: PedidoComercio) {
    if (!token) return;
    setCancelando(pedido.idPedido);
    try {
      await pedidosApi.cancelar(token, pedido.idPedido);
      notifications.show({
        color: 'green',
        title: 'Pedido cancelado',
        message: `Se canceló el pedido ${pedido.codigoAlfanumerico} y se liberó el stock reservado.`,
      });
      setConfirmarCancelar(null);
      await cargar();
    } catch (err) {
      notifications.show({
        color: 'red',
        title: 'No se pudo cancelar',
        message: manejarError(err, 'Ocurrió un error inesperado.') ?? 'Ocurrió un error inesperado.',
      });
    } finally {
      setCancelando(null);
    }
  }

  async function enviarReporte(evento: FormEvent<HTMLFormElement>, pedido: PedidoComercio) {
    evento.preventDefault();
    if (!token) return;
    const motivo = motivos[pedido.idPedido];
    const descripcion = descripciones[pedido.idPedido]?.trim() ?? '';

    if (!motivo) {
      notifications.show({ color: 'yellow', title: 'Falta el motivo', message: 'Elegí un motivo para reportar el problema' });
      return;
    }
    const estadoReporte = pedido.estado === 'PENDIENTE_PAGO' ? 'PENDIENTE_DE_RETIRO' : pedido.estado;
    if (!motivosParaEstado('COMERCIANTE', estadoReporte).some((o) => o.value === motivo)) {
      notifications.show({ color: 'yellow', title: 'Motivo no válido', message: 'Elegí un motivo que corresponda al estado del pedido' });
      return;
    }
    if (!descripcion) {
      notifications.show({ color: 'yellow', title: 'Falta la descripción', message: 'Especificá brevemente el problema ocurrido' });
      return;
    }

    setProcesando(pedido.idPedido);
    try {
      const reporte = await reportesApi.crear(token, {
        idPedido: pedido.idPedido,
        motivoCodigo: motivo,
        descripcion,
        tipo_destino: 'CLIENTE',
      });
      setReportables((actuales) => ({
        ...actuales,
        [pedido.idPedido]: {
          id_pedido: pedido.idPedido,
          codigoAlfanumerico: pedido.codigoAlfanumerico,
          estado: pedido.estado as PedidoReportableComerciante['estado'],
          fecha_pedido: pedido.fechaPedido,
          total: pedido.total,
          usuario: pedido.cliente ? { nombre: pedido.cliente.nombre, apellido: pedido.cliente.apellido } : null,
          items: pedido.items.map((i) => ({ cantidad: i.cantidad, producto: { titulo: i.titulo } })),
          reporteAbierto: {
            id_reporte: reporte.id_reporte,
            motivo: reporte.motivo,
            motivoCodigo: reporte.motivoCodigo ?? motivo,
            estado_reporte: reporte.estado_reporte,
            fecha_reporte: reporte.fecha_reporte,
          },
        },
      }));
      setMotivos((actuales) => ({ ...actuales, [pedido.idPedido]: null }));
      setDescripciones((actuales) => ({ ...actuales, [pedido.idPedido]: '' }));
      setReporteAbierto(null);
      notifications.show(
        reporte.notificacionSoporte?.enviada === false
          ? { color: 'yellow', title: 'Reporte enviado; soporte no notificado', message: reporte.notificacionSoporte?.aviso ?? 'El reporte se guardó, pero no se pudo notificar al soporte.' }
          : { color: 'green', title: 'Reporte enviado', message: 'El reporte quedó en revisión.' },
      );
    } catch (err) {
      const mensaje = manejarError(err, 'Ocurrió un error inesperado. Intentá nuevamente.');
      if (!mensaje) return;
      notifications.show({ color: 'red', title: 'No se pudo enviar el reporte', message: mensaje });
    } finally {
      setProcesando(null);
    }
  }

  const labelResumen = (fechaDesde || fechaHasta) ? [fechaDesde ? etiquetaFechaFiltro(fechaDesde) : 'inicio', fechaHasta ? etiquetaFechaFiltro(fechaHasta) : 'hoy'].join(' - ') : 'histórico';

  return (
    <main className="merchant-content">
      <div className="pedidos-page">
        <div className="pedidos-page__head">
          <h1 className="pedidos-page__title">Pedidos</h1>
          <p className="pedidos-page__subtitle">Gestioná los pedidos de tu comercio, verificá entregas en mostrador y administrá retiros.</p>
        </div>

        <section className="pedidos-card pedidos-verificacion">
          <div className="pedidos-verificacion__intro">
            <div className="pedidos-verificacion__icono" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M4 7V5a1 1 0 0 1 1-1h2M4 17v2a1 1 0 0 0 1 1h2M17 4h2a1 1 0 0 1 1 1v2M17 20h2a1 1 0 0 0 1-1v-2M9 9h1v1H9V9Zm0 5h1v1H9v-1Zm5-5h1v1h-1V9Zm-2 2h1v1h-1v-1Zm2 2h1v1h-1v-1Zm-5 0h1v1H9v-1Zm2 2h1v1h-1v-1Z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
            </div>
            <h2 className="pedidos-verificacion__titulo">Verificar Entrega</h2>
            <p className="pedidos-verificacion__texto">Escaneá el QR del cliente o ingresá el código alfanumérico del ticket para confirmar la entrega.</p>
          </div>

          <div className="pedidos-verificacion__form">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void validarCodigo(codigo);
              }}
              className="pedidos-verificacion__form-inner"
            >
              <TextInput
                label="Código del pedido"
                placeholder="Ej. MC-7K2P9A"
                value={codigo}
                onChange={(e) => setCodigo(e.currentTarget.value)}
                maxLength={100}
                autoComplete="off"
              />
              <div className="pedidos-verificacion__acciones">
                <Button type="submit" loading={validando}>Validar Código</Button>
                <EscanerQR
                  onCodigo={(valor) => {
                    setCodigo(valor);
                    void validarCodigo(valor);
                  }}
                />
              </div>
            </form>

            {errorValidacion && <Text c="red" role="alert" size="sm" mt="sm">{errorValidacion}</Text>}

            {validacion && (
              <div className="pedidos-verificacion__resultado">
                <div className="pedidos-verificacion__resultado-top">
                  <Text fw={700}>Pedido {validacion.pedido.codigoAlfanumerico} · {money.format(Number(validacion.pedido.total))}</Text>
                  <div className="pedidos-verificacion__badges">
                    <EstadoPedidoBadge estado={validacion.pedido.estado} />
                    <CobroBadge estado={validacion.pedido.pagoEstado} />
                  </div>
                </div>
                {validacion.pedido.cliente && (
                  <Text size="sm">Cliente: {validacion.pedido.cliente.nombre} {validacion.pedido.cliente.apellido}</Text>
                )}
                <Text size="sm" c="dimmed">
                  {validacion.pedido.items.map((i) => `${i.cantidad}× ${i.titulo}`).join(', ') || 'Sin artículos'}
                </Text>
                {validacion.puedeEntregar ? (
                  <Button color="green" loading={entregando} onClick={() => setConfirmarEntregaId({ id: validacion.pedido.idPedido, codigo: validacion.pedido.codigoAlfanumerico })}>
                    Confirmar entrega
                  </Button>
                ) : (
                  <Text c="orange" role="status" size="sm">{validacion.motivo ?? 'Este pedido no se puede entregar.'}</Text>
                )}
              </div>
            )}
          </div>

          <div className="pedidos-verificacion__resumen">
            <div className="pedidos-verificacion__resumen-titulo">{labelResumen}:</div>
            <ul className="pedidos-verificacion__stats">
              <li><span className="pedidos-verificacion__stat-num">{contadores.todos}</span><span className="pedidos-verificacion__stat-label">Pedidos totales</span></li>
              <li><span className="pedidos-verificacion__stat-num is-warn">{contadores.PENDIENTE_DE_RETIRO}</span><span className="pedidos-verificacion__stat-label">Pendientes de retiro</span></li>
              <li><span className="pedidos-verificacion__stat-num is-ok">{contadores.ENTREGADO}</span><span className="pedidos-verificacion__stat-label">Entregados</span></li>
            </ul>
          </div>
        </section>

        <section className="pedidos-filtros">
          <div className="pedidos-tabs" role="tablist" aria-label="Estado de pedidos">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                className={`pedidos-tab ${tab === t.id ? 'is-active' : ''}`}
                onClick={() => setTab(t.id)}
              >
                <span>{t.label}</span>
                <span className={`pedidos-tab__count pedidos-tab__count--${t.id.toLowerCase()}`}>{contadores[t.id]}</span>
              </button>
            ))}
          </div>

          <div className="pedidos-filtros__controles">
            <div className="pedidos-filtros__busqueda">
              <svg className="pedidos-filtros__busqueda-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.8"/><path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
              <input
                className="pedidos-filtros__input"
                type="text"
                placeholder="Buscar por código o cliente..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                aria-label="Buscar por código o cliente"
              />
            </div>
                        <Popover opened={fechaPopover} onChange={setFechaPopover} width={300} position="bottom-end" shadow="md">
              <Popover.Target>
                <button type="button" className="pedidos-filtros__fecha" onClick={() => setFechaPopover((v) => !v)} aria-label="Filtrar por rango de fechas">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.8"/><path d="M16 3v4M8 3v4M3 10h18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
                  <span className="pedidos-filtros__fecha-label">
                    {fechaDesde || fechaHasta ? labelResumen : 'Todas las fechas'}
                  </span>
                  {(fechaDesde || fechaHasta) && (
                    <span className="pedidos-filtros__fecha-clear" onClick={(e) => { e.stopPropagation(); setFechaDesde(''); setFechaHasta(''); }} role="button" aria-label="Quitar filtro de fecha">×</span>
                  )}
                </button>
              </Popover.Target>
              <Popover.Dropdown>
                <div style={{ display: 'grid', gap: 10 }}>
                  <Text size="sm" fw={600}>Rango de fechas</Text>
                  <TextInput label="Desde" type="date" size="xs" value={fechaDesde} onChange={(e) => setFechaDesde(e.currentTarget.value)} />
                  <TextInput label="Hasta" type="date" size="xs" value={fechaHasta} onChange={(e) => setFechaHasta(e.currentTarget.value)} />
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <Button size="xs" variant="default" onClick={() => { setFechaDesde(''); setFechaHasta(''); }}>Limpiar</Button>
                    <Button size="xs" color="green" onClick={() => setFechaPopover(false)}>Aplicar</Button>
                  </div>
                </div>
              </Popover.Dropdown>
            </Popover>
          </div>
        </section>

        {cargando ? (
          <Text role="status" className="pedidos-estado">Cargando pedidos...</Text>
        ) : error ? (
          <div role="alert" className="pedidos-estado">
            <Text c="red">{error}</Text>
            <Button mt="sm" variant="default" onClick={() => void cargar()}>Reintentar</Button>
          </div>
        ) : pedidosVisibles.length === 0 ? (
          <div className="pedidos-card pedidos-vacio">
            <Text fw={600}>No hay pedidos para mostrar</Text>
            <Text size="sm" c="dimmed">
              {(busqueda || fechaDesde || fechaHasta || tab !== 'todos')
                ? 'Probá cambiando los filtros o la búsqueda.'
                : 'Cuando recibas pedidos, van a aparecer acá.'}
            </Text>
          </div>
        ) : (
          <div className="pedidos-lista">
            {pedidosVisibles.map((pedido) => {
              const reportable = reportables[pedido.idPedido];
              const reporte = reportable?.reporteAbierto ?? null;
              const cliente = nombreCliente(pedido);
              const franja = textoFranja(pedido);
              const pago = textoPago(pedido);
              const esPendienteRetiro = pedido.estado === 'PENDIENTE_DE_RETIRO';
              const pagoAprobado = pedido.pagoEstado === 'PAGADO';
              const puedeCancelar = pedido.estado === 'PENDIENTE_PAGO';
              const mostrarReporte = pedido.estado !== 'PENDIENTE_PAGO';
              const formAbierto = reporteAbierto === pedido.idPedido;

              return (
                <article key={pedido.idPedido} className="pedidos-card pedidos-item">
                  <div className="pedidos-item__head">
                    <div className="pedidos-item__head-main">
                      <div className="pedidos-item__titulo-row">
                        <h3 className="pedidos-item__codigo">Pedido #{pedido.codigoAlfanumerico}</h3>
                        <EstadoPedidoBadge estado={pedido.estado} />
                        {franja && <span className="pedidos-item__meta">{franja}</span>}
                      </div>
                      {cliente && <p className="pedidos-item__cliente">{cliente}</p>}
                    </div>
                  </div>

                  {pedido.items.length > 0 && (
                    <div className="pedidos-item__productos">
                      {pedido.items.map((item, idx) => (
                        <div key={`${pedido.idPedido}-${idx}`} className="pedidos-item__producto">
                          <span className="pedidos-item__producto-cantidad">{item.cantidad}×</span>
                          <span className="pedidos-item__producto-titulo">{item.titulo}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="pedidos-item__footer">
                    <div className="pedidos-item__total">
                      <span className="pedidos-item__total-monto">Total: {money.format(Number(pedido.total))}</span>
                      {pago && <span className="pedidos-item__total-pago"> · {pago}</span>}
                    </div>
                    <div className="pedidos-item__acciones">
                      {esPendienteRetiro && (
                        <Button
                          color="green"
                          size="xs"
                          disabled={!pagoAprobado || entregando}
                          title={!pagoAprobado ? 'El pago no figura como aprobado' : undefined}
                          onClick={() => pagoAprobado && setConfirmarEntregaId({ id: pedido.idPedido, codigo: pedido.codigoAlfanumerico })}
                        >
                          {pagoAprobado ? 'Confirmar entrega' : 'Pago no aprobado'}
                        </Button>
                      )}
                      {puedeCancelar && (
                        <Button color="red" variant="light" size="xs" loading={cancelando === pedido.idPedido} onClick={() => setConfirmarCancelar(pedido)}>
                          Cancelar pedido
                        </Button>
                      )}
                      <Link className="pedidos-btn pedidos-btn--secundario" to={`/panel/pedidos/${pedido.codigoAlfanumerico}`}>
                        Ver detalle
                      </Link>
                      {mostrarReporte && !reporte && (
                        <button type="button" className="pedidos-btn pedidos-btn--secundario" onClick={() => setReporteAbierto(formAbierto ? null : pedido.idPedido)}>
                          {pedido.estado === 'ENTREGADO' || pedido.estado === 'PENDIENTE_DE_RETIRO' ? 'Reportar Incidencia' : 'Reportar Problema'}
                          <span className="pedidos-btn__alerta" aria-hidden="true">!</span>
                        </button>
                      )}
                      {reporte && <span className="pedidos-item__reportado">Reporte enviado ({reporte.estado_reporte})</span>}
                    </div>
                  </div>

                  {mostrarReporte && formAbierto && !reporte && (
                    <form className="pedidos-reporte" onSubmit={(e) => void enviarReporte(e, pedido)}>
                      <Select
                        label="Motivo"
                        placeholder="Elegí un motivo"
                        data={motivosParaEstado('COMERCIANTE', pedido.estado === 'PENDIENTE_PAGO' ? 'PENDIENTE_DE_RETIRO' : pedido.estado)}
                        value={motivos[pedido.idPedido] ?? null}
                        onChange={(valor) => setMotivos((a) => ({ ...a, [pedido.idPedido]: (valor as MotivoReporte) ?? null }))}
                        required
                      />
                      <Textarea
                        label="Descripción del problema"
                        value={descripciones[pedido.idPedido] ?? ''}
                        onChange={(e) => {
                          const valor = e.currentTarget.value;
                          setDescripciones((a) => ({ ...a, [pedido.idPedido]: valor }));
                        }}
                        maxLength={300}
                        required
                        autosize
                        minRows={2}
                        maxRows={4}
                      />
                      <div className="pedidos-reporte__acciones">
                        <Button type="submit" loading={procesando === pedido.idPedido}>Enviar reporte</Button>
                        <Button type="button" variant="default" onClick={() => setReporteAbierto(null)}>Cancelar</Button>
                      </div>
                    </form>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        opened={confirmarEntregaId !== null}
        onClose={() => { if (!entregando) setConfirmarEntregaId(null); }}
        title="Confirmar entrega"
        centered
      >
        {(() => {
          const p = confirmarEntregaId;
          return (
            <div style={{ display: 'grid', gap: 12 }}>
              <Text size="sm">
                ¿Confirmás que entregaste el pedido {p ? `#${p.codigo}` : ''}? Esta acción marcará el pedido como entregado.
              </Text>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <Button variant="default" onClick={() => setConfirmarEntregaId(null)} disabled={entregando}>Volver</Button>
                <Button color="green" loading={entregando} onClick={() => p && void confirmarEntrega(p.id, p.codigo)}>Confirmar entrega</Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      <Modal
        opened={confirmarCancelar !== null}
        onClose={() => { if (!cancelando) setConfirmarCancelar(null); }}
        title="Cancelar pedido"
        centered
      >
        <div style={{ display: 'grid', gap: 12 }}>
          <Text size="sm">
            ¿Confirmás que querés cancelar el pedido {confirmarCancelar ? `#${confirmarCancelar.codigoAlfanumerico}` : ''}? Se liberará el stock reservado.
          </Text>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Button variant="default" onClick={() => setConfirmarCancelar(null)} disabled={!!cancelando}>Volver</Button>
            <Button color="red" loading={!!cancelando} onClick={() => confirmarCancelar && void cancelarPedido(confirmarCancelar)}>Cancelar pedido</Button>
          </div>
        </div>
      </Modal>
    </main>
  );
}

function EstadoPedidoBadge({ estado }: { estado: string }) {
  const meta = metaEstadoPedido(estado);
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

function CobroBadge({ estado }: { estado: string | null }) {
  const meta = metaEstadoPago(estado);
  return (
    <div className="pedido-cobro" role="group" aria-label="Estado del cobro">
      <span className="pedido-cobro__label">Cobro</span>
      <Badge tone={meta.tone}>{meta.label}</Badge>
      <span className="pedido-cobro__medio">Mercado Pago</span>
    </div>
  );
}

