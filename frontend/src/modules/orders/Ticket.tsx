import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button, Center, Loader, Select, Textarea } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import QRCode from 'qrcode';
import { useAuth } from '../../auth/contexto';
import { ApiError, pedidosApi, reportesApi, reputacionApi } from '../../api';
import type { MotivoReporte, PedidoTicket } from '../../api';
import { Badge } from '../../components/ui/Badge';
import { EncabezadoCliente } from '../../comercios/EncabezadoCliente';
import { checkoutApi } from './checkoutApi';
import { metaEstadoPago, metaEstadoPedido } from './estadosPedido';
import { redirigirFueraDeLaApp } from './redireccion';
import { ESTADOS_REPORTABLES_CLIENTE, motivosParaEstado } from './motivosReporte';
import './mis-pedidos.css';

const money = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function mensajeDeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'Ocurrió un error inesperado. Intentá de nuevo.';
}

export function Ticket() {
  const { codigo } = useParams<{ codigo: string }>();
  const { token, cargando: cargandoSesion } = useAuth();
  const navigate = useNavigate();

  const [pedido, setPedido] = useState<PedidoTicket | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [qr, setQr] = useState<{ codigo: string; dataUrl: string | null } | null>(null);
  const qrDataUrl = qr && qr.codigo === pedido?.codigoQR ? qr.dataUrl : null;

  const [puntaje, setPuntaje] = useState(0);
  const [hover, setHover] = useState(0);
  const [comentario, setComentario] = useState('');
  const [enviandoCalificacion, setEnviandoCalificacion] = useState(false);

  const [motivo, setMotivo] = useState<MotivoReporte | null>(null);
  const [descripcion, setDescripcion] = useState('');
  const [enviandoReporte, setEnviandoReporte] = useState(false);
  const [reintentandoPago, setReintentandoPago] = useState(false);

  const pagoPagado = pedido?.pagoEstado === 'PAGADO';

  useEffect(() => {
    if (!token || !codigo) return;
    let activo = true;
    const cargarPedido = async () => {
      try {
        const data = await pedidosApi.obtenerPorCodigo(token, codigo);
        if (activo) {
          setPedido(data);
          setMotivo(null);
          setDescripcion('');
        }
      } catch (err: unknown) {
        if (activo) setError(mensajeDeError(err));
      } finally {
        if (activo) setCargando(false);
      }
    };
    void cargarPedido();
    return () => { activo = false; };
  }, [token, codigo]);

  async function reintentar() {
    if (!token || !codigo) return;
    setCargando(true);
    setError(null);
    try {
      setPedido(await pedidosApi.obtenerPorCodigo(token, codigo));
      setMotivo(null);
      setDescripcion('');
    } catch (err: unknown) {
      setError(mensajeDeError(err));
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    const codigoQR = pagoPagado ? pedido?.codigoQR : undefined;
    if (!codigoQR) return;
    let activo = true;
    QRCode.toDataURL(codigoQR, { width: 340, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0F172A', light: '#FFFFFF' } })
      .then((url) => { if (activo) setQr({ codigo: codigoQR, dataUrl: url }); })
      .catch(() => { if (activo) setQr({ codigo: codigoQR, dataUrl: null }); });
    return () => { activo = false; };
  }, [pedido?.codigoQR, pagoPagado]);

  async function reintentarPago() {
    if (!token || !pedido) return;
    setReintentandoPago(true);
    try {
      const checkout = await checkoutApi.reintentar(token, pedido.idPedido);
      if (checkout.urlRedireccion) { redirigirFueraDeLaApp(checkout.urlRedireccion); return; }
      navigate(`/checkout/resultado?idPedido=${encodeURIComponent(checkout.idPedido)}`);
    } catch (err) {
      notifications.show({ color: 'red', title: 'No se pudo reintentar el pago', message: mensajeDeError(err) });
    } finally {
      setReintentandoPago(false);
    }
  }

  async function enviarCalificacion(evento: FormEvent) {
    evento.preventDefault();
    if (!pedido || !token) return;
    if (puntaje < 1 || puntaje > 5) {
      notifications.show({ color: 'yellow', title: 'Falta la valoración', message: 'Debes seleccionar una valoración entre 1 y 5 estrellas' });
      return;
    }
    setEnviandoCalificacion(true);
    try {
      const respuesta = await reputacionApi.calificar(token, { idPedido: pedido.idPedido, puntaje, comentario: comentario.trim() ? comentario.trim() : undefined });
      setPedido((previo) => previo ? { ...previo, calificacion: { id: respuesta.calificacion.id_calificacion, puntaje: respuesta.calificacion.puntaje, comentario: respuesta.calificacion.comentario, fecha: respuesta.calificacion.fecha_creacion } } : previo);
      notifications.show({ color: 'green', title: '¡Gracias!', message: 'Calificación cargada exitosamente' });
    } catch (err) {
      notifications.show({ color: 'red', title: 'No se pudo calificar', message: mensajeDeError(err) });
    } finally {
      setEnviandoCalificacion(false);
    }
  }

  async function enviarReporte(evento: FormEvent) {
    evento.preventDefault();
    if (!pedido || !token) return;
    if (!motivo) {
      notifications.show({ color: 'yellow', title: 'Falta el motivo', message: 'Elegí un motivo para reportar el problema' });
      return;
    }
    if (!motivosParaEstado('CLIENTE', pedido.estado).some((opcion) => opcion.value === motivo)) {
      notifications.show({ color: 'yellow', title: 'Motivo no válido', message: 'Elegí un motivo que corresponda al estado del pedido' });
      return;
    }
    if (!descripcion.trim()) {
      notifications.show({ color: 'yellow', title: 'Falta la descripción', message: 'Por favor, especifica brevemente el problema ocurrido' });
      return;
    }
    setEnviandoReporte(true);
    try {
      const reporte = await reportesApi.crear(token, { idPedido: pedido.idPedido, motivoCodigo: motivo, descripcion: descripcion.trim(), tipo_destino: 'COMERCIO' });
      setPedido((previo) => previo ? { ...previo, misReportes: [{ id: reporte.id_reporte, motivo: reporte.motivo, motivoCodigo: reporte.motivoCodigo ?? motivo, estado: reporte.estado_reporte, fecha: reporte.fecha_reporte }, ...previo.misReportes] } : previo);
      notifications.show(reporte.notificacionSoporte?.enviada === false
        ? { color: 'yellow', title: 'Reporte enviado; soporte no notificado', message: reporte.notificacionSoporte?.aviso ?? 'El reporte se guardó, pero no se pudo notificar al soporte.' }
        : { color: 'green', title: 'Reporte enviado', message: 'El reporte quedó en revisión (PENDIENTE_REVISION).' });
      setMotivo(null);
      setDescripcion('');
    } catch (err) {
      notifications.show({ color: 'red', title: 'No se pudo enviar el reporte', message: mensajeDeError(err) });
    } finally {
      setEnviandoReporte(false);
    }
  }

  const estado = pedido ? metaEstadoPedido(pedido.estado) : null;
  const valorEstrellas = hover || puntaje;
  const reporteAbierto = pedido?.misReportes.find((reporte) => ['PENDIENTE_REVISION', 'BAJO_INVESTIGACION'].includes(reporte.estado));
  const puedeReportar = !!pedido && pedido.estado !== 'PENDIENTE_PAGO' && ESTADOS_REPORTABLES_CLIENTE.includes(pedido.estado);
  const pagoMeta = pedido ? metaEstadoPago(pedido.pagoEstado) : null;

  const contenido = () => {
    if (!cargandoSesion && !token) {
      return (
        <div className="ticket-page-card ticket-card">
          <h1 className="ticket-page-code ticket-code ticket-page-code--error ticket-code--error">Iniciá sesión</h1>
          <p className="ticket-page-note ticket-note">Necesitás una sesión activa para ver este pedido.</p>
          <div className="ticket-form__actions" style={{ marginTop: 16 }}><Button color="brand" onClick={() => navigate('/login')}>Ir a iniciar sesión</Button></div>
        </div>
      );
    }
    if (!codigo) {
      return (
        <div className="ticket-page-card ticket-card">
          <h1 className="ticket-page-code ticket-code ticket-page-code--error ticket-code--error">Ticket no válido</h1>
          <p className="ticket-page-note ticket-note">Falta el código del pedido en la dirección.</p>
        </div>
      );
    }
    if (cargando) return <Center mih="50vh"><Loader color="brand" /></Center>;
    if (error || !pedido || !estado || !pagoMeta) {
      return (
        <div className="ticket-page-card ticket-card">
          <h1 className="ticket-page-code ticket-code ticket-page-code--error ticket-code--error">Sin ticket</h1>
          <p className="ticket-page-note ticket-note">{error ?? 'No pudimos encontrar este pedido.'}</p>
          <div className="ticket-form__actions" style={{ marginTop: 16 }}><Button color="brand" onClick={() => void reintentar()}>Reintentar</Button></div>
        </div>
      );
    }

    return (
      <div className="ticket-page-card ticket-card">
        {pedido.localAbierto === false && (
          <p className="ticket-alert" role="status">El local está cerrado en este momento. Tu pedido queda listo para retirarlo en la franja elegida.</p>
        )}

        <div className="ticket-page-hero ticket-card__top">
          <Badge tone={estado.tone}>{estado.label}</Badge>
          <p className="ticket-page-eyebrow">Comprobante de pedido</p>
          <h1 className="ticket-page-title ticket-code">Detalle del Pedido #{pedido.codigoAlfanumerico}</h1>
          <p className="ticket-page-sub">Estado y retiro de tu compra</p>
        </div>

        <div className="ticket-page-qrwrap">
          {pagoPagado ? (
            qrDataUrl ? (
              <img className="ticket-page-qr ticket-qr" src={qrDataUrl} width={220} height={220} alt={`Código QR del pedido ${pedido.codigoAlfanumerico}`} />
            ) : (
              <div className="ticket-page-qr ticket-qr ticket-page-qr--empty ticket-qr--empty" role="status" aria-label="Código QR no disponible">
                {qr?.codigo === pedido.codigoQR ? 'No se pudo generar el QR' : 'Generando código QR…'}
              </div>
            )
          ) : (
            <div className="ticket-page-qr ticket-qr ticket-page-qr--empty ticket-qr--empty" role="status" aria-label="Código QR no disponible">
              {pedido.estado === 'PENDIENTE_PAGO' ? 'Pago pendiente' : 'QR no disponible'}
            </div>
          )}
          <p className="ticket-page-codebig">{pedido.codigoAlfanumerico}</p>
          <p className="ticket-page-note ticket-note">
            {pagoPagado
              ? 'Mostrá este QR en el local para retirar tu pedido.'
              : pedido.estado === 'PENDIENTE_PAGO'
                ? 'El QR se habilita cuando Mercado Pago confirme el pago.'
                : 'El QR no está disponible porque el pago no figura como aprobado.'}
          </p>
          {pedido.estado === 'PENDIENTE_PAGO' && (
            <Button color="brand" mt="sm" loading={reintentandoPago} onClick={() => void reintentarPago()}>Reintentar pago</Button>
          )}
        </div>

        <div className="ticket-meta-grid ticket-rows">
          <div className="ticket-meta-item ticket-row"><span className="ticket-meta-label">Local</span><strong>{pedido.comercio?.nombre ?? '—'}</strong></div>
          <div className="ticket-meta-item ticket-row"><span className="ticket-meta-label">Franja de retiro</span><strong>{pedido.franjaHorario ? `${pedido.franjaHorario.inicio} – ${pedido.franjaHorario.fin} hs` : 'A coordinar'}</strong></div>
          <div className="ticket-meta-item ticket-row"><span className="ticket-meta-label">Fecha de compra</span><strong>{new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(pedido.fechaPedido))}</strong></div>
          <div className="ticket-meta-item ticket-row"><span className="ticket-meta-label">Medio de pago</span><strong><Badge tone={pagoMeta.tone} dot>{pagoMeta.label}</Badge> · Mercado Pago</strong></div>
        </div>

        {pedido.fechaEntrega && (
          <div className="ticket-meta-item ticket-row ticket-meta-entrega">
            <span className="ticket-meta-label">Fecha de entrega</span>
            <strong>{new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(pedido.fechaEntrega))}</strong>
          </div>
        )}

        <section className="ticket-section">
          <h2>Detalle del pedido</h2>
          <div className="ticket-items">
            {pedido.items.map((item) => (
              <div className="ticket-item-row ticket-row" key={item.id}>
                <div className="ticket-item-main">
                  <span className="ticket-item-name">{item.titulo}</span>
                  <span className="ticket-item-quantity">{item.cantidad} unidad{item.cantidad === 1 ? '' : 'es'}</span>
                </div>
                <span className="ticket-item-price">{money.format(Number(item.subtotal))}</span>
              </div>
            ))}
          </div>
          <div className="ticket-total">
            <span>Total pagado</span>
            <strong>{money.format(Number(pedido.total))}</strong>
          </div>
        </section>

        {pedido.estado === 'ENTREGADO' && (
          <section className="ticket-section" id="calificar">
            <h2>Calificá tu pedido</h2>
            <p className="ticket-page-note ticket-note">Tu opinión ayuda a otros vecinos a elegir mejor.</p>
            {pedido.calificacion ? (
              <div className="ticket-calificacion">
                <span className="ticket-calificacion__stars" aria-hidden="true">
                  {'★'.repeat(pedido.calificacion.puntaje)}
                  <span className="ticket-calificacion__off">{'★'.repeat(5 - pedido.calificacion.puntaje)}</span>
                </span>
                <span className="ticket-note">Calificación enviada{pedido.calificacion.comentario ? ` · “${pedido.calificacion.comentario}”` : ''}</span>
              </div>
            ) : (
              <form className="ticket-form" onSubmit={enviarCalificacion}>
                <div className="stars" role="radiogroup" aria-label="Valoración del pedido">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={puntaje === n} aria-label={`${n} estrella${n > 1 ? 's' : ''}`} className={`star-btn${n <= valorEstrellas ? ' is-active' : ''}`} onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(0)} onFocus={() => setHover(n)} onBlur={() => setHover(0)} onClick={() => setPuntaje(n)}>★</button>
                  ))}
                </div>
                <div>
                  <Textarea label="Comentario (opcional)" placeholder="Contale al comercio cómo fue tu experiencia" value={comentario} onChange={(evento) => setComentario(evento.currentTarget.value)} maxLength={250} autosize minRows={3} maxRows={6} />
                  <p className="ticket-counter">{comentario.length}/250</p>
                </div>
                <div className="ticket-form__actions"><Button type="submit" color="brand" loading={enviandoCalificacion}>Enviar calificación</Button></div>
              </form>
            )}
          </section>
        )}

        {puedeReportar && (
          <section className="ticket-section" id="reporte">
            <h2>Reportar problema</h2>
            {reporteAbierto ? (
              <p className="ticket-note">Ya enviaste un reporte para este pedido. Estado: <strong>{reporteAbierto.estado}</strong></p>
            ) : (
              <form className="ticket-form" onSubmit={enviarReporte}>
                <Select label="Motivo" placeholder="Elegí un motivo" data={motivosParaEstado('CLIENTE', pedido.estado)} value={motivo} onChange={(valor) => setMotivo(valor as MotivoReporte | null)} withAsterisk />
                <div>
                  <Textarea label="Descripción del problema" placeholder="Contanos qué pasó" value={descripcion} onChange={(evento) => setDescripcion(evento.currentTarget.value)} maxLength={300} autosize minRows={3} maxRows={6} required />
                  <p className="ticket-counter">{descripcion.length}/300</p>
                </div>
                <div className="ticket-form__actions"><Button type="submit" variant="default" loading={enviandoReporte}>Enviar reporte</Button></div>
              </form>
            )}
          </section>
        )}

        <div className="ticket-footer">
          <Link to="/mis-pedidos" className="ticket-footer__link">Volver a mis pedidos</Link>
          {pedido.estado === 'ENTREGADO' && !pedido.calificacion && <a className="ticket-footer__cta" href="#calificar">★ Ir a calificar</a>}
        </div>
      </div>
    );
  };

  return (
    <div className="mp-layout">
      <EncabezadoCliente
        compacto
        direccionLabel="Mi dirección"
        seccionActiva="reservas"
      />
      <main className="ticket-page-wrap ticket-wrap">
        <div className="ticket-page-topbar">
          <button type="button" className="mr-back ticket-back" onClick={() => navigate('/mis-pedidos')}>← Volver a mis pedidos</button>
        </div>
        {contenido()}
      </main>
    </div>
  );
}
