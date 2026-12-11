import {
  Button,
  Loader,
  Textarea,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, reputacionApi, type ReputacionComercio } from '../api';
import { useAuth } from '../auth/contexto';
import { MapaComercio } from './MapaComercio';
import {
  comerciosApi,
  resolverImagen,
  type Comercio,
  type ComercioPayload,
  type EstadoComercio,
} from './api';
import { DIAS, formatearRango, ORDEN_DIAS } from './configuracion';
import './comercios.css';

interface FormularioComercio {
  nombreFantasia: string;
  telefono: string;
  descripcion: string;
}

const ESTADOS: Record<EstadoComercio, { etiqueta: string; clase: string }> = {
  PENDIENTE_VERIFICACION: {
    etiqueta: 'Pendiente de verificación',
    clase: 'comercio-estado--pendiente',
  },
  HABILITADO: { etiqueta: 'Habilitado', clase: 'comercio-estado--ok' },
  DOCUMENTACION_RECHAZADA: {
    etiqueta: 'Documentación rechazada',
    clase: 'comercio-estado--malo',
  },
  SUSPENDIDO: { etiqueta: 'Suspendido', clase: 'comercio-estado--malo' },
  ELIMINADO: { etiqueta: 'Cuenta eliminada', clase: 'comercio-estado--malo' },
};

interface ImagenComercioProps {
  etiqueta: string;
  url: string | null;
}

function ImagenComercio({ etiqueta, url }: ImagenComercioProps) {
  const imagen = resolverImagen(url);

  return (
    <div className="comercio-imagen-campo">
      <span className="mantine-InputWrapper-label">{etiqueta}</span>
      <div className="comercio-imagen-vista">
        {imagen ? (
          <img src={imagen} alt={etiqueta} />
        ) : (
          <span className="muted">Sin imagen</span>
        )}
      </div>
    </div>
  );
}

function aFormulario(comercio: Comercio): FormularioComercio {
  return {
    nombreFantasia: comercio.nombreFantasia,
    telefono: comercio.telefono,
    descripcion: comercio.descripcion ?? '',
  };
}

function mensajeError(error: unknown, respaldo: string): string {
  return error instanceof ApiError ? error.message : respaldo;
}

export function PerfilComercioPage() {
  const navigate = useNavigate();
  const { token, cerrarSesion } = useAuth();

  const [comercio, setComercio] = useState<Comercio | null>(null);
  const [formulario, setFormulario] = useState<FormularioComercio | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [recargar, setRecargar] = useState(0);
  const [guardando, setGuardando] = useState(false);
  const [errorFormulario, setErrorFormulario] = useState('');
  const [reputacion, setReputacion] = useState<ReputacionComercio | null>(null);

  useEffect(() => {
    if (!token) return;

    let activo = true;

    async function cargar() {
      try {
        const data = await comerciosApi.mio(token!);
        if (!activo) return;

        if (!data) {
          navigate('/comercios/registro', { replace: true });
          return;
        }

        setComercio(data);
        setFormulario(aFormulario(data));
        setErrorCarga('');
        void reputacionApi
          .obtenerMiReputacion(token!, { limit: 1 })
          .then((resultado) => {
            if (activo) setReputacion(resultado);
          })
          .catch(() => {
            if (activo) setReputacion(null);
          });
      } catch (err) {
        if (!activo) return;
        if (err instanceof ApiError && err.status === 401) {
          cerrarSesion();
          navigate('/login', { replace: true });
          return;
        }
        setErrorCarga(
          mensajeError(err, 'No pudimos cargar los datos de tu comercio.'),
        );
      } finally {
        if (activo) setCargando(false);
      }
    }

    void cargar();

    return () => {
      activo = false;
    };
  }, [token, cerrarSesion, navigate, recargar]);

  function campo(campoFormulario: keyof FormularioComercio) {
    return (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const valor = event.currentTarget.value;
      setFormulario((prev) =>
        prev ? { ...prev, [campoFormulario]: valor } : prev,
      );
    };
  }

  function descartarCambios() {
    if (!comercio) return;
    setFormulario(aFormulario(comercio));
    setErrorFormulario('');
  }

  async function guardar(event: FormEvent) {
    event.preventDefault();
    if (!token || !formulario || !comercio) return;

    if (formulario.nombreFantasia.trim().length < 2) {
      setErrorFormulario('El nombre de fantasía es obligatorio.');
      return;
    }

    if (formulario.telefono.trim().length < 6) {
      setErrorFormulario('Ingresá un teléfono de contacto.');
      return;
    }

    const payload: Partial<ComercioPayload> = {
      nombreFantasia: formulario.nombreFantasia.trim(),
      telefono: formulario.telefono.trim(),
      descripcion: formulario.descripcion.trim() || undefined,
    };

    setGuardando(true);
    setErrorFormulario('');

    try {
      const actualizado = await comerciosApi.actualizar(token, payload);
      setComercio(actualizado);
      setFormulario(aFormulario(actualizado));
      notifications.show({
        color: 'green',
        message: 'Cambios guardados exitosamente.',
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        cerrarSesion();
        navigate('/login', { replace: true });
        return;
      }
      setErrorFormulario(
        mensajeError(err, 'No pudimos guardar los cambios del comercio.'),
      );
    } finally {
      setGuardando(false);
    }
  }

  if (cargando) {
    return (
      <main className="comercio-page">
        <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
          <Loader color="brand" />
        </div>
      </main>
    );
  }

  if (errorCarga || !comercio || !formulario) {
    return (
      <main className="comercio-page">
        <div className="card">
          <div className="panel panel--bad">
            {errorCarga || 'No pudimos cargar tu comercio.'}
          </div>
          <Button
            fullWidth
            mt="md"
            onClick={() => {
              setCargando(true);
              setRecargar((prev) => prev + 1);
            }}
          >
            Reintentar
          </Button>
        </div>
      </main>
    );
  }

  const estado = ESTADOS[comercio.estado];
  const portada = resolverImagen(comercio.portadaUrl);
  const logo = resolverImagen(comercio.logoUrl);
  const horariosPorDia = ORDEN_DIAS.map((dia) => ({
    dia,
    horarios: comercio.horarios.filter((horario) => horario.diaSemana === dia),
  })).filter(({ horarios }) => horarios.length > 0);
  const direccionRetiro = [
    comercio.calle,
    comercio.numero,
    comercio.piso ? `Piso ${comercio.piso}` : null,
    comercio.localidad,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <main className="comercio-page comercio-page--perfil">
      <header className="comercio-editor__intro">
        <h1>Mi local</h1>
        <p>Actualizá la información pública, el punto de retiro y la disponibilidad de tu comercio.</p>
      </header>

      <section className="card comercio-cabecera comercio-editor__profile">
        <div
          className="comercio-portada"
          style={portada ? { backgroundImage: `url(${portada})` } : undefined}
        />
        <div className="comercio-cabecera__cuerpo">
          {logo ? (
            <img
              className="comercio-logo"
              src={logo}
              alt={`Logo de ${comercio.nombreFantasia}`}
            />
          ) : (
            <div className="comercio-logo" aria-hidden="true">
              🏪
            </div>
          )}
          <div className="comercio-cabecera__texto">
            <h1>{comercio.nombreFantasia}</h1>
            <div className="comercio-cabecera__meta">
              <span className={`comercio-estado ${estado.clase}`}>
                {estado.etiqueta}
              </span>
              {reputacion && reputacion.totalResenas > 0 ? (
                <span className="comercio-editor__reputacion">
                  ★ {reputacion.promedio.toFixed(1)} ({reputacion.totalResenas}{' '}
                  reseña{reputacion.totalResenas === 1 ? '' : 's'})
                </span>
              ) : (
                <span className="muted">Sin reseñas</span>
              )}
            </div>
            <p className="comercio-editor__profile-meta">
              {direccionRetiro} · {comercio.razonSocial} · CUIT: {comercio.cuit}
            </p>
          </div>
          <div className="comercio-cabecera__acciones">
            {comercio.estado === 'HABILITADO' && (
              <Link
                className="comercio-editor__public-link"
                to={`/comercios/${comercio.id}`}
              >
                Ver tienda pública <span aria-hidden="true">↗</span>
              </Link>
            )}
          </div>
        </div>
      </section>

      <form className="comercio-editor" onSubmit={guardar}>
        <div className="comercio-editor__layout">
          <div className="comercio-editor__column">
            <section className="card comercio-editor__card">
              <div className="comercio-editor__section-title">
                <h2>Datos del comercio</h2>
              </div>
              <div className="grid-2">
                <TextInput
                  label="Nombre visible"
                  required
                  value={formulario.nombreFantasia}
                  onChange={campo('nombreFantasia')}
                />
                <TextInput
                  label="Teléfono de contacto"
                  required
                  value={formulario.telefono}
                  onChange={campo('telefono')}
                />
              </div>
              <Textarea
                label="Descripción"
                autosize
                minRows={3}
                placeholder="Contá qué ofrece tu comercio"
                value={formulario.descripcion}
                onChange={campo('descripcion')}
              />
              <div className="comercio-editor__images">
                <ImagenComercio
                  etiqueta="Logo del comercio"
                  url={comercio.logoUrl}
                />
                <ImagenComercio
                  etiqueta="Foto de portada"
                  url={comercio.portadaUrl}
                />
              </div>
            </section>

            <section className="card comercio-editor__card">
              <div className="comercio-editor__section-title">
                <h2>Ubicación de retiro</h2>
              </div>
              <p className="comercio-editor__address">
                <span aria-hidden="true">⌖</span>
                {direccionRetiro || 'Dirección no informada'}
              </p>
              <div className="comercio-editor__map">
                <MapaComercio
                  latitud={Number(comercio.latitud)}
                  longitud={Number(comercio.longitud)}
                  alto={150}
                />
              </div>
              <p className="help comercio-editor__map-help">
                Ubicación registrada para el retiro de pedidos.
              </p>
            </section>
          </div>

          <div className="comercio-editor__column">
            <section className="card comercio-editor__card">
              <div className="comercio-editor__section-title">
                <h2>Estado del local</h2>
              </div>
              <div className="comercio-editor__status-row">
                <span
                  className={`comercio-editor__live ${
                    comercio.abierto ? 'is-open' : 'is-closed'
                  }`}
                >
                  <span aria-hidden="true">●</span>
                  {comercio.abierto ? 'Local abierto · En vivo' : 'Local cerrado'}
                </span>
              </div>
              <p className="help">
                Los clientes pueden reservar ofertas cuando el local figura abierto.
              </p>
            </section>

            <section className="card comercio-editor__card">
              <div className="comercio-editor__section-title">
                <h2>Horarios de atención</h2>
              </div>
              {horariosPorDia.length === 0 ? (
                <p className="comercio-vacio">Todavía no configuraste horarios.</p>
              ) : (
                <div className="comercio-editor__schedule">
                  {horariosPorDia.map(({ dia, horarios }) => (
                    <div key={dia} className="comercio-editor__schedule-row">
                      <span>{DIAS[dia]}</span>
                      <span>
                        {horarios
                          .map((horario) => formatearRango(horario))
                          .join(' · ')}{' '}
                        hs
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="card comercio-editor__card">
              <div className="comercio-editor__section-title">
                <h2>Franjas de retiro</h2>
              </div>
              {comercio.franjas.length === 0 ? (
                <p className="comercio-vacio">
                  Todavía no configuraste franjas de retiro.
                </p>
              ) : (
                <div className="comercio-editor__schedule">
                  {ORDEN_DIAS.map((dia) => {
                    const delDia = comercio.franjas.filter(
                      (franja) => franja.diaSemana === dia,
                    );
                    if (delDia.length === 0) return null;

                    return (
                      <div key={dia} className="comercio-editor__schedule-row">
                        <span>{DIAS[dia]}</span>
                        <span>
                          {delDia
                            .map(
                              (franja) =>
                                `${formatearRango(franja)}${franja.activa ? '' : ' (inactiva)'}`,
                            )
                            .join(' · ')}{' '}
                          hs
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              <p className="help">
                Horarios disponibles para que los clientes retiren sus pedidos.
              </p>
            </section>

            <section className="card comercio-editor__card">
              <div className="comercio-editor__section-title">
                <h2>Medio de cobro</h2>
              </div>
              <span
                className={`comercio-editor__payment ${
                  comercio.mercadoPagoVinculado ? 'is-connected' : 'is-missing'
                }`}
              >
                {comercio.mercadoPagoVinculado
                  ? 'Mercado Pago vinculado · Split Payment activo'
                  : 'Mercado Pago sin vincular'}
              </span>
              <p className="help">
                Los cobros y acreditaciones se gestionan desde tu cuenta vinculada.
              </p>
            </section>
          </div>
        </div>

        {errorFormulario && (
          <p className="comercio-editor__error" role="alert">
            {errorFormulario}
          </p>
        )}

        <div className="comercio-editor__footer">
          <Button
            type="button"
            variant="default"
            disabled={guardando}
            onClick={descartarCambios}
          >
            Descartar cambios
          </Button>
          <Button type="submit" loading={guardando}>
            Guardar cambios
          </Button>
        </div>
      </form>
    </main>
  );
}
