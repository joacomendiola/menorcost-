import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Loader, Radio, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { ApiError } from '../../api';
import { useAuth } from '../../auth/contexto';
import { resolverImagen } from '../../comercios/api';
import { EncabezadoCliente } from '../../comercios/EncabezadoCliente';
import { checkoutApi, type CheckoutResumen } from './checkoutApi';
import { redirigirFueraDeLaApp } from './redireccion';
import '../../comercios/comercios.css';

const moneda = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' });

function mensajeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'No pudimos iniciar el pago.';
}

function nuevaClaveIdempotencia(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `ck-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function Checkout() {
  const { comercioId } = useParams<{ comercioId: string }>();
  const { token, usuario } = useAuth();
  const navigate = useNavigate();
  const [resumen, setResumen] = useState<CheckoutResumen | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [franjaId, setFranjaId] = useState<string | null>(null);
  const [pagando, setPagando] = useState(false);
  const [idempotencyKey] = useState(nuevaClaveIdempotencia);
  const parametrosInvalidos = !comercioId || !token;

  useEffect(() => {
    if (parametrosInvalidos) return;
    let activo = true;
    checkoutApi.obtenerResumen(token, comercioId)
      .then((data) => {
        if (!activo) return;
        setResumen(data);
        setFranjaId((actual) => actual ?? data.franjas[0]?.id ?? null);
        setError('');
      })
      .catch((err: unknown) => { if (activo) setError(mensajeError(err)); })
      .finally(() => { if (activo) setCargando(false); });
    return () => { activo = false; };
  }, [comercioId, parametrosInvalidos, token]);

  async function pagar() {
    if (!token || !comercioId || !franjaId) return;
    setPagando(true);
    try {
      const pedido = await checkoutApi.pagar(token, { comercioId, franjaHorarioId: franjaId, idempotencyKey });
      if (pedido.urlRedireccion) { redirigirFueraDeLaApp(pedido.urlRedireccion); return; }
      navigate(`/checkout/resultado?idPedido=${encodeURIComponent(pedido.idPedido)}`);
    } catch (err) {
      const mensaje = mensajeError(err);
      setError(mensaje);
      notifications.show({ color: 'red', title: 'No se pudo iniciar el pago', message: mensaje });
    } finally { setPagando(false); }
  }

  if (parametrosInvalidos) return (
    <>
      <EncabezadoCliente compacto direccionLabel="Seleccionar dirección" seccionActiva="canastas" />
      <main className="comercio-page checkout-page"><Alert color="red">No se pudo identificar el pedido.</Alert></main>
    </>
  );

  if (cargando) return (
    <>
      <EncabezadoCliente compacto direccionLabel="Cargando..." seccionActiva="canastas" />
      <main className="comercio-page checkout-page"><div className="tienda-cargando"><Loader color="brand" /></div></main>
    </>
  );

  if (!resumen) return (
    <>
      <EncabezadoCliente compacto direccionLabel="Mi dirección" seccionActiva="canastas" />
      <main className="comercio-page checkout-page">
        <Alert color="red">{error || 'No pudimos cargar el resumen del pedido.'}</Alert>
        <button type="button" className="canasta-volver" onClick={() => navigate(-1)}>← Volver</button>
      </main>
    </>
  );

  const sinFranjas = resumen.franjas.length === 0;
  const nombreUsuario = [usuario?.nombre, usuario?.apellido].filter(Boolean).join(' ') || '';

  return (
    <>
      <EncabezadoCliente compacto direccionLabel="Mi dirección" seccionActiva="canastas" />
      <main className="comercio-page checkout-page">
        <button type="button" className="canasta-volver" onClick={() => navigate(`/canastas/${comercioId}`)}>← Volver a la canasta</button>

        <section className="card checkout-hero">
          <h1>Pagar pedido</h1>
          <p className="checkout-hero__sub">{resumen.comercio.nombreFantasia} • {resumen.comercio.direccion}</p>
          <span className={`checkout-estado${resumen.comercio.abierto ? ' is-open' : ''}`}>
            <span className="checkout-estado__dot" aria-hidden="true" />
            {resumen.comercio.abierto ? 'Abierto para retiros hoy' : 'Local cerrado en este momento'}
          </span>
        </section>

        <div className="checkout-layout">
          <div className="checkout-main">
            <section className="card checkout-card">
              <div className="checkout-card__head">
                <span className="checkout-card__icon" aria-hidden="true">🕒</span>
                <div>
                  <h2>Franja horaria de retiro</h2>
                  <p className="muted">Seleccioná en qué horario pasarás a retirar tu pedido por el local:</p>
                </div>
              </div>

              {sinFranjas ? (
                <Alert color="yellow">Este comercio todavía no tiene franjas de retiro configuradas.</Alert>
              ) : (
                <Radio.Group value={franjaId ?? ''} onChange={(valor) => setFranjaId(valor || null)} aria-label="Franja horaria de retiro">
                  <div className="checkout-franjas">
                    {resumen.franjas.map((franja, index) => {
                      const seleccionada = franja.id === franjaId;
                      return (
                        <label key={franja.id} className={`checkout-franja${seleccionada ? ' is-selected' : ''}`}>
                          <Radio value={franja.id} aria-label={franja.etiqueta} />
                          <span className="checkout-franja__label">{franja.etiqueta}</span>
                          {index === 0 && <span className="checkout-franja__badge">Próximo retiro disponible</span>}
                        </label>
                      );
                    })}
                  </div>
                </Radio.Group>
              )}

              <p className="checkout-note"><span aria-hidden="true">📍</span> Retiro presencial en {resumen.comercio.direccion}. Recordá que no hay envío a domicilio; deberás presentar el código QR en mostrador.</p>
            </section>

            <section className="card checkout-card">
              <div className="checkout-card__head">
                <span className="checkout-card__icon" aria-hidden="true">👤</span>
                <div><h2>Datos de quien retira</h2></div>
              </div>
              <div className="checkout-datos">
                <TextInput label="Nombre y Apellido" value={nombreUsuario} readOnly />
                <TextInput label="DNI" placeholder="—" readOnly />
                <TextInput label="Teléfono" placeholder="—" readOnly />
              </div>
              <p className="checkout-note muted">Se solicitará DNI o exhibición del código QR de reserva al retirar en mostrador.</p>
            </section>

            <section className="card checkout-card">
              <div className="checkout-card__head">
                <span className="checkout-card__icon" aria-hidden="true">💳</span>
                <div><h2>Medio de pago</h2></div>
              </div>
              <div className="checkout-pago">
                <div className="checkout-pago__radio" aria-hidden="true"><span /></div>
                <div className="checkout-pago__logo" aria-hidden="true">MP</div>
                <div className="checkout-pago__info">
                  <div className="checkout-pago__title">Mercado Pago <span className="checkout-pago__badge">Pago online seguro</span></div>
                  <div className="checkout-pago__sub">Tarjeta de débito/crédito o dinero en cuenta</div>
                  <div className="checkout-pago__sub">Serás redirigido para completar el pago de forma segura.</div>
                </div>
              </div>
            </section>
          </div>

          <aside className="card checkout-resumen">
            <h2>Resumen del pedido</h2>
            <p className="checkout-resumen__sub">Detalle de productos</p>
            <div className="checkout-resumen__items">
              {resumen.items.map((item) => {
                const imagen = resolverImagen(item.imagen);
                return (
                  <div className="checkout-resumen__item" key={item.productoId}>
                    <div className="checkout-resumen__img">{imagen ? <img src={imagen} alt="" /> : <span aria-hidden="true">🛍️</span>}</div>
                    <div className="checkout-resumen__item-info">
                      <div className="checkout-resumen__item-title">{item.titulo}</div>
                      <div className="checkout-resumen__item-meta">{item.cantidad} × {moneda.format(Number(item.precioUnitario))}</div>
                    </div>
                    <div className="checkout-resumen__item-total">{moneda.format(Number(item.subtotal))}</div>
                  </div>
                );
              })}
            </div>
            <div className="checkout-resumen__divider" />
            <div className="checkout-resumen__row"><span>Subtotal productos</span><span>{moneda.format(Number(resumen.subtotal))}</span></div>
            <div className="checkout-resumen__row"><span>Costo de retiro / envío</span><span>$ 0,00</span></div>
            {(() => {
              const ahorro = 0;
              return <div className={`checkout-resumen__row${ahorro > 0 ? ' is-green' : ''}`}><span>Ahorro estimado (Menorcost)</span><span>{ahorro > 0 ? `- ${moneda.format(ahorro)}` : '$ 0,00'}</span></div>;
            })()}
            <div className="checkout-resumen__divider" />
            <div className="checkout-resumen__total"><span>Total a pagar</span><strong>{moneda.format(Number(resumen.total))}</strong></div>

            {error && <Alert color="red" mt="md">{error}</Alert>}

            <button type="button" className="checkout-pay-btn" aria-label="PAGAR" disabled={!franjaId || pagando} onClick={() => void pagar()}>
              {pagando ? 'Procesando...' : `Pagar ${moneda.format(Number(resumen.total))}`}
            </button>

            <p className="checkout-legal">Al confirmar, se generará tu código QR de retiro. Si no retirás dentro de la franja horaria seleccionada, la reserva se cancelará.</p>
            <p className="checkout-safe"><span aria-hidden="true">🔒</span> Pago 100% seguro garantizado por Menorcost</p>
          </aside>
        </div>
      </main>
    </>
  );
}
