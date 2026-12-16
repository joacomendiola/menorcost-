import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Center, Loader } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { ApiError, pedidosApi } from '../../api';
import type { PedidoComercio } from '../../api';
import { useAuth } from '../../auth/contexto';
import { Badge } from '../../components/ui/Badge';
import { metaEstadoPago, metaEstadoPedido } from '../orders/estadosPedido';

const money = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 });
const fechaHora = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' });

function nombreCliente(pedido: PedidoComercio) {
  if (!pedido.cliente) return null;
  return `${pedido.cliente.nombre} ${pedido.cliente.apellido}`.trim();
}

export function DetallePedidoComerciante() {
  const { codigo } = useParams<{ codigo: string }>();
  const { token, cerrarSesion } = useAuth();
  const [pedido, setPedido] = useState<PedidoComercio | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [entregando, setEntregando] = useState(false);

  useEffect(() => {
    let activa = true;
    async function cargar() {
      if (!token || !codigo) return;
      setCargando(true);
      try {
        const pedidos = await pedidosApi.comercio(token);
        if (!activa) return;
        const encontrado = pedidos.find((p) => p.codigoAlfanumerico.toUpperCase() === codigo.toUpperCase()) ?? null;
        setPedido(encontrado);
        setError(encontrado ? null : 'No encontramos ese pedido en tu comercio.');
      } catch (err) {
        if (!activa) return;
        if (err instanceof ApiError && err.status === 401) { cerrarSesion(); return; }
        setError(err instanceof ApiError ? err.message : 'No se pudo cargar el detalle del pedido.');
      } finally {
        if (activa) setCargando(false);
      }
    }
    void cargar();
    return () => { activa = false; };
  }, [token, codigo, cerrarSesion]);

  const puedeEntregar = useMemo(() => pedido?.estado === 'PENDIENTE_DE_RETIRO' && pedido.pagoEstado === 'PAGADO', [pedido]);

  async function confirmarEntrega() {
    if (!token || !pedido) return;
    const ok = window.confirm(`Confirmar entrega del pedido #${pedido.codigoAlfanumerico}. Esta acción no se puede deshacer.`);
    if (!ok) return;
    setEntregando(true);
    try {
      const res = await pedidosApi.entregar(token, pedido.idPedido);
      setPedido((actual) => actual ? { ...actual, estado: res.estado, fechaEntrega: actual.fechaEntrega ?? new Date().toISOString() } : actual);
      notifications.show({ color: 'green', title: res.yaEntregado ? 'Pedido ya entregado' : 'Entrega confirmada', message: `Pedido #${pedido.codigoAlfanumerico}.` });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) { cerrarSesion(); return; }
      notifications.show({ color: 'red', title: 'No se pudo confirmar la entrega', message: err instanceof ApiError ? err.message : 'Error inesperado.' });
    } finally {
      setEntregando(false);
    }
  }

  if (cargando) return <Center mih={240}><Loader color="green" /></Center>;
  if (error || !pedido) {
    return (
      <div className="pedidos-panel">
        <section className="pedidos-vacio">
          <h2>No se pudo mostrar el pedido</h2>
          <p>{error ?? 'Pedido no encontrado.'}</p>
          <Link to="/panel/pedidos" className="pedidos-link-btn">Volver a pedidos</Link>
        </section>
      </div>
    );
  }

  const cliente = nombreCliente(pedido);
  const estado = metaEstadoPedido(pedido.estado);
  const pago = pedido.pagoEstado ? metaEstadoPago(pedido.pagoEstado) : null;

  return (
    <div className="pedidos-panel">
      <section className="pedidos-panel__intro">
        <p className="pedidos-panel__eyebrow">Detalle</p>
        <h1 className="pedidos-panel__title">Pedido #{pedido.codigoAlfanumerico}</h1>
        <p className="pedidos-panel__subtitle">Información completa del pedido.</p>
      </section>

      <section className="pedidos-card" style={{ padding: 24, display: 'grid', gap: 16 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <Badge tone={estado.tone}>{estado.label}</Badge>
          {pago && <Badge tone={pago.tone}>{pago.label}</Badge>}
        </div>

        <dl style={{ display: 'grid', gridTemplateColumns: 'minmax(140px, 220px) 1fr', gap: '10px 16px', margin: 0 }}>
          <dt style={{ color: 'var(--color-text-muted)', fontWeight: 600 }}>Código</dt><dd style={{ margin: 0 }}>{pedido.codigoAlfanumerico}</dd>
          <dt style={{ color: 'var(--color-text-muted)', fontWeight: 600 }}>Cliente</dt><dd style={{ margin: 0 }}>{cliente ?? '—'}</dd>
          <dt style={{ color: 'var(--color-text-muted)', fontWeight: 600 }}>Fecha de creación</dt><dd style={{ margin: 0 }}>{fechaHora.format(new Date(pedido.fechaPedido))}</dd>
          <dt style={{ color: 'var(--color-text-muted)', fontWeight: 600 }}>Franja de retiro</dt><dd style={{ margin: 0 }}>{pedido.franjaHorario ? `${pedido.franjaHorario.inicio}–${pedido.franjaHorario.fin} hs` : '—'}</dd>
          <dt style={{ color: 'var(--color-text-muted)', fontWeight: 600 }}>Fecha de entrega</dt><dd style={{ margin: 0 }}>{pedido.fechaEntrega ? fechaHora.format(new Date(pedido.fechaEntrega)) : '—'}</dd>
          <dt style={{ color: 'var(--color-text-muted)', fontWeight: 600 }}>Estado de pago</dt><dd style={{ margin: 0 }}>{pedido.pagoEstado ?? '—'}</dd>
          <dt style={{ color: 'var(--color-text-muted)', fontWeight: 600 }}>Total</dt><dd style={{ margin: 0, fontWeight: 700 }}>{money.format(Number(pedido.total))}</dd>
        </dl>

        <div>
          <h2 style={{ margin: '0 0 10px', fontSize: 16 }}>Productos</h2>
          <div style={{ display: 'grid', gap: 10 }}>
            {pedido.items.map((item, idx) => (
              <div key={idx} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 0', borderBottom: '1px solid var(--color-border)' }}>
                {item.imagen ? (
                  <img src={item.imagen} alt={item.titulo} style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--color-border)', background: '#f7f7f2' }} />
                ) : (
                  <div style={{ width: 56, height: 56, borderRadius: 10, border: '1px solid var(--color-border)', background: '#f7f7f2', display: 'grid', placeItems: 'center', color: 'var(--color-text-muted)', fontSize: 12 }}>Sin foto</div>
                )}
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600 }}>{item.titulo}</div>
                  <div style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>Cantidad: {item.cantidad}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
          <Link to="/panel/pedidos" className="pedidos-link-btn">Volver a pedidos</Link>
          {pedido.estado === 'PENDIENTE_DE_RETIRO' && (
            <button type="button" className="pedidos-btn pedidos-btn--primary" disabled={!puedeEntregar || entregando} onClick={confirmarEntrega}>
              {puedeEntregar ? (entregando ? 'Confirmando...' : 'Confirmar entrega') : 'Pago no aprobado'}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
