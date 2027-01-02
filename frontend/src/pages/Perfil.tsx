import {
  Button,
  Group,
  Loader,
  Modal,
  PasswordInput,
  Select,
  Stack,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useCallback, useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ApiError,
  authApi,
  bajasApi,
  direccionesApi,
  usuariosApi,
  type Direccion,
  type DireccionPayload,
  type Perfil as PerfilData,
  type Rol,
} from '../api';
import { useAuth } from '../auth/contexto';
import { rutaInicio } from '../auth/rutaInicio';
import { BuscadorDireccion } from '../components/BuscadorDireccion';
import { MerchantHeader } from '../components/layout/MerchantHeader';
import { MapaUbicacion } from '../components/MapaUbicacion';
import { EncabezadoCliente } from '../comercios/EncabezadoCliente';
import './perfil.css';

const MOTIVOS_BAJA = [
  'Ya no uso la plataforma',
  'Problemas con un comercio',
  'Otro motivo',
];

interface DatosPersonales {
  nombre: string;
  apellido: string;
  telefono: string;
}

interface FormularioDireccion {
  etiqueta: string;
  calle: string;
  numero: string;
  piso: string;
  localidad: string;
  descripcion: string;
  latitud: string;
  longitud: string;
}

const DIRECCION_INICIAL: FormularioDireccion = {
  etiqueta: '',
  calle: '',
  numero: '',
  piso: '',
  localidad: 'Ushuaia',
  descripcion: '',
  latitud: '-54.807300',
  longitud: '-68.308400',
};

function aFormulario(direccion: Direccion): FormularioDireccion {
  return {
    etiqueta: direccion.etiqueta,
    calle: direccion.calle,
    numero: direccion.numero,
    piso: direccion.piso ?? '',
    localidad: direccion.localidad,
    descripcion: direccion.descripcion ?? '',
    latitud: Number(direccion.latitud).toFixed(6),
    longitud: Number(direccion.longitud).toFixed(6),
  };
}

function inicialesPerfil(nombre: string, apellido: string): string {
  return `${nombre.trim().charAt(0)}${apellido.trim().charAt(0)}`.toUpperCase();
}

function EncabezadoPerfil({
  rol,
  direccionLabel,
}: {
  rol?: Rol;
  direccionLabel: string;
}) {
  if (rol === 'COMERCIANTE') return <MerchantHeader />;
  if (rol === 'CLIENTE') {
    return <EncabezadoCliente compacto direccionLabel={direccionLabel} />;
  }
  return null;
}

export function Perfil() {
  const navigate = useNavigate();
  const { token, usuario, cerrarSesion, actualizarUsuario } = useAuth();

  const [perfil, setPerfil] = useState<PerfilData | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');

  const [datos, setDatos] = useState<DatosPersonales>({
    nombre: '',
    apellido: '',
    telefono: '',
  });
  const [guardandoDatos, setGuardandoDatos] = useState(false);
  const [datosGuardados, setDatosGuardados] = useState(false);

  const [formAbierto, setFormAbierto] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [formDireccion, setFormDireccion] =
    useState<FormularioDireccion>(DIRECCION_INICIAL);
  const [errorDireccion, setErrorDireccion] = useState('');
  const [guardandoDireccion, setGuardandoDireccion] = useState(false);
  const [eliminarId, setEliminarId] = useState<string | null>(null);
  const [eliminando, setEliminando] = useState(false);
  const [ubicando, setUbicando] = useState(false);

  const [bajaAbierta, setBajaAbierta] = useState(false);
  const [motivo, setMotivo] = useState<string | null>(null);
  const [passwordBaja, setPasswordBaja] = useState('');
  const [errorBaja, setErrorBaja] = useState('');
  const [enviandoBaja, setEnviandoBaja] = useState(false);
  const [bajaEnviada, setBajaEnviada] = useState(false);

  const [cambioPasswordAbierto, setCambioPasswordAbierto] = useState(false);
  const [passwordActual, setPasswordActual] = useState('');
  const [passwordNueva, setPasswordNueva] = useState('');
  const [repetirPasswordNueva, setRepetirPasswordNueva] = useState('');
  const [errorPassword, setErrorPassword] = useState('');
  const [guardandoPassword, setGuardandoPassword] = useState(false);

  const cargarPerfil = useCallback(async () => {
    if (!token) return;
    try {
      const data = await usuariosApi.perfil(token);
      setPerfil(data);
      setDatos({
        nombre: data.nombre,
        apellido: data.apellido,
        telefono: data.telefono,
      });
      setErrorCarga('');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        cerrarSesion();
        navigate('/login', { replace: true });
        return;
      }
      setErrorCarga(
        err instanceof ApiError
          ? err.message
          : 'No pudimos cargar tu perfil. Intentá de nuevo.',
      );
    } finally {
      setCargando(false);
    }
  }, [token, cerrarSesion, navigate]);

  useEffect(() => {
    if (!token) return;

    let activo = true;

    async function cargar() {
      try {
        const data = await usuariosApi.perfil(token!);
        if (!activo) return;
        setPerfil(data);
        setDatos({
          nombre: data.nombre,
          apellido: data.apellido,
          telefono: data.telefono,
        });
        setErrorCarga('');
      } catch (err) {
        if (!activo) return;
        if (err instanceof ApiError && err.status === 401) {
          cerrarSesion();
          navigate('/login', { replace: true });
          return;
        }
        setErrorCarga(
          err instanceof ApiError
            ? err.message
            : 'No pudimos cargar tu perfil. Intentá de nuevo.',
        );
      } finally {
        if (activo) setCargando(false);
      }
    }

    void cargar();

    return () => {
      activo = false;
    };
  }, [token, cerrarSesion, navigate]);

  function notificar(texto: string) {
    notifications.show({ message: texto });
  }

  async function guardarDatos(event: FormEvent) {
    event.preventDefault();
    if (!token) return;

    if (datos.nombre.trim().length < 2 || datos.apellido.trim().length < 2) {
      notificar('Nombre y apellido deben tener al menos 2 caracteres');
      return;
    }

    setGuardandoDatos(true);
    setDatosGuardados(false);
    try {
      const actualizado = await usuariosApi.actualizar(token, {
        nombre: datos.nombre.trim(),
        apellido: datos.apellido.trim(),
        telefono: datos.telefono.trim(),
      });
      setPerfil((prev) => (prev ? { ...prev, ...actualizado } : prev));
      actualizarUsuario({
        nombre: actualizado.nombre,
        apellido: actualizado.apellido,
      });
      setDatosGuardados(true);
      notificar('Cambios guardados exitosamente.');
    } catch (err) {
      notificar(
        err instanceof ApiError
          ? err.message
          : 'No pudimos guardar los cambios.',
      );
    } finally {
      setGuardandoDatos(false);
    }
  }

  function abrirNuevaDireccion() {
    setEditandoId(null);
    setFormDireccion(DIRECCION_INICIAL);
    setErrorDireccion('');
    setFormAbierto(true);
  }

  function editarDireccion(direccion: Direccion) {
    setEditandoId(direccion.id);
    setFormDireccion(aFormulario(direccion));
    setErrorDireccion('');
    setFormAbierto(true);
  }

  function campoDireccion(campo: keyof FormularioDireccion) {
    return (event: ChangeEvent<HTMLInputElement>) => {
      const valor = event.currentTarget.value;
      setFormDireccion((prev) => ({ ...prev, [campo]: valor }));
    };
  }

  function usarUbicacion() {
    if (!navigator.geolocation) {
      notificar('Tu navegador no permite obtener la ubicación');
      return;
    }

    setUbicando(true);
    navigator.geolocation.getCurrentPosition(
      (posicion) => {
        setFormDireccion((prev) => ({
          ...prev,
          latitud: posicion.coords.latitude.toFixed(6),
          longitud: posicion.coords.longitude.toFixed(6),
        }));
        setUbicando(false);
      },
      () => {
        notificar('No pudimos obtener tu ubicación');
        setUbicando(false);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  async function guardarDireccion(event: FormEvent) {
    event.preventDefault();
    if (!token) return;

    const latitud = Number(formDireccion.latitud);
    const longitud = Number(formDireccion.longitud);

    if (!formDireccion.etiqueta.trim()) {
      setErrorDireccion('La etiqueta es obligatoria');
      return;
    }
    if (!formDireccion.calle.trim() || !formDireccion.numero.trim()) {
      setErrorDireccion('Completá la calle y el número');
      return;
    }
    if (!formDireccion.localidad.trim()) {
      setErrorDireccion('La localidad es obligatoria');
      return;
    }
    if (
      !Number.isFinite(latitud) ||
      latitud < -90 ||
      latitud > 90 ||
      !Number.isFinite(longitud) ||
      longitud < -180 ||
      longitud > 180
    ) {
      setErrorDireccion('Las coordenadas no son válidas');
      return;
    }

    const payload: DireccionPayload = {
      etiqueta: formDireccion.etiqueta.trim(),
      calle: formDireccion.calle.trim(),
      numero: formDireccion.numero.trim(),
      piso: formDireccion.piso.trim() || undefined,
      localidad: formDireccion.localidad.trim(),
      descripcion: formDireccion.descripcion.trim() || undefined,
      latitud,
      longitud,
    };

    setGuardandoDireccion(true);
    setErrorDireccion('');
    try {
      if (editandoId) {
        await direccionesApi.actualizar(token, editandoId, payload);
        notificar('Dirección actualizada');
      } else {
        await direccionesApi.crear(token, payload);
        notificar('Dirección guardada');
      }
      setFormAbierto(false);
      setEditandoId(null);
      setFormDireccion(DIRECCION_INICIAL);
      await cargarPerfil();
    } catch (err) {
      setErrorDireccion(
        err instanceof ApiError
          ? err.message
          : 'No pudimos guardar la dirección.',
      );
    } finally {
      setGuardandoDireccion(false);
    }
  }

  async function confirmarEliminar() {
    if (!token || !eliminarId) return;
    setEliminando(true);
    try {
      await direccionesApi.eliminar(token, eliminarId);
      setEliminarId(null);
      notificar('Dirección eliminada');
      await cargarPerfil();
    } catch (err) {
      notificar(
        err instanceof ApiError
          ? err.message
          : 'No pudimos eliminar la dirección.',
      );
    } finally {
      setEliminando(false);
    }
  }

  async function hacerPredeterminada(id: string) {
    if (!token) return;
    try {
      await direccionesApi.marcarPredeterminada(token, id);
      notificar('Dirección predeterminada actualizada');
      await cargarPerfil();
    } catch (err) {
      notificar(
        err instanceof ApiError
          ? err.message
          : 'No pudimos actualizar la dirección.',
      );
    }
  }

  async function enviarBaja(event: FormEvent) {
    event.preventDefault();
    if (!token) return;

    if (!motivo) {
      setErrorBaja('Elegí un motivo');
      return;
    }
    if (passwordBaja.length < 8) {
      setErrorBaja('Ingresá tu contraseña actual');
      return;
    }

    setEnviandoBaja(true);
    setErrorBaja('');
    try {
      await bajasApi.solicitar(token, motivo, passwordBaja);
      setBajaEnviada(true);
      setBajaAbierta(false);
      setPerfil((prev) =>
        prev ? { ...prev, estado: 'SOLICITUD_BAJA_PENDIENTE' } : prev,
      );
      actualizarUsuario({ estado: 'SOLICITUD_BAJA_PENDIENTE' });
      notificar('Solicitud de baja enviada a revisión');
    } catch (err) {
      setErrorBaja(
        err instanceof ApiError
          ? err.message
          : 'No pudimos enviar la solicitud de baja.',
      );
    } finally {
      setEnviandoBaja(false);
    }
  }

  async function cambiarPassword(event: FormEvent) {
    event.preventDefault();
    if (!token) return;

    if (!passwordActual) {
      setErrorPassword('Ingresá tu contraseña actual');
      return;
    }

    if (passwordNueva.length < 8) {
      setErrorPassword('La nueva contraseña debe tener al menos 8 caracteres');
      return;
    }

    if (passwordNueva !== repetirPasswordNueva) {
      setErrorPassword('Las contraseñas nuevas no coinciden');
      return;
    }

    setGuardandoPassword(true);
    setErrorPassword('');
    try {
      await authApi.cambiarPassword(token, passwordActual, passwordNueva);
      setCambioPasswordAbierto(false);
      setPasswordActual('');
      setPasswordNueva('');
      setRepetirPasswordNueva('');
      notificar('Contraseña actualizada. Iniciá sesión nuevamente.');
      cerrarSesion();
      navigate('/login', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        cerrarSesion();
        navigate('/login', { replace: true });
        return;
      }
      setErrorPassword(
        err instanceof ApiError
          ? err.message
          : 'No pudimos actualizar la contraseña. Intentá de nuevo.',
      );
    } finally {
      setGuardandoPassword(false);
    }
  }

  function cancelarCambioPassword() {
    setCambioPasswordAbierto(false);
    setPasswordActual('');
    setPasswordNueva('');
    setRepetirPasswordNueva('');
    setErrorPassword('');
  }

  function salir() {
    cerrarSesion();
    navigate('/login', { replace: true });
  }

  if (cargando) {
    return (
      <div className="perfil-page">
        <EncabezadoPerfil rol={usuario?.rol} direccionLabel="Mi dirección" />
        <main className="perfil-container perfil-state">
          <Loader color="brand" />
        </main>
      </div>
    );
  }

  if (!perfil) {
    return (
      <div className="perfil-page">
        <EncabezadoPerfil rol={usuario?.rol} direccionLabel="Mi dirección" />
        <main className="perfil-container perfil-state">
          <div className="perfil-card perfil-load-error">
            <p role="alert">{errorCarga || 'No pudimos cargar tu perfil.'}</p>
            <Button
              onClick={() => {
                setCargando(true);
                void cargarPerfil();
              }}
            >
              Reintentar
            </Button>
          </div>
        </main>
      </div>
    );
  }

  const esCliente = perfil.rol === 'CLIENTE';
  const bajaPendiente = perfil.estado === 'SOLICITUD_BAJA_PENDIENTE';

  const latitudNumero = Number(formDireccion.latitud);
  const longitudNumero = Number(formDireccion.longitud);
  const latitudMapa =
    Number.isFinite(latitudNumero) &&
    latitudNumero >= -90 &&
    latitudNumero <= 90
      ? latitudNumero
      : -54.8073;
  const longitudMapa =
    Number.isFinite(longitudNumero) &&
    longitudNumero >= -180 &&
    longitudNumero <= 180
      ? longitudNumero
      : -68.3084;

  const direccionPredeterminada = perfil.direcciones.find(
    (direccion) => direccion.esPredeterminada,
  );
  const emailVerificado = perfil.estado === 'HABILITADO';

  return (
    <div className="perfil-page">
      <EncabezadoPerfil
        rol={perfil.rol}
        direccionLabel={direccionPredeterminada?.etiqueta ?? 'Agregar dirección'}
      />
      <main className="perfil-container">
        <button
          type="button"
          className="perfil-back"
          onClick={() => navigate(rutaInicio(perfil.rol, perfil.estado))}
        >
          ← Volver al inicio
        </button>

        <div className="perfil-page-heading">
          <h1>Mi Perfil y Configuración</h1>
          <nav className="perfil-quicknav" aria-label="Secciones del perfil">
            <a href="#datos-personales">Datos personales</a>
            {esCliente && <a href="#direcciones">Direcciones</a>}
            <a href="#seguridad">Seguridad</a>
            <a href="#preferencias-cuenta">Preferencias de cuenta</a>
          </nav>
        </div>

        <div className="perfil-layout">
          <aside className="perfil-sidebar">
            <div className="perfil-identity">
              <div className="perfil-avatar" aria-hidden="true">
                {inicialesPerfil(perfil.nombre, perfil.apellido)}
              </div>
              <h2>{perfil.nombre} {perfil.apellido}</h2>
              {perfil.rol === 'CLIENTE' && emailVerificado && (
                <span className="perfil-verified">Cliente verificado</span>
              )}
              <p>{perfil.email}</p>
            </div>

            <div className="perfil-metrics" aria-label="Resumen de actividad">
              <div><strong>—</strong><span>Reservas</span></div>
              <div><strong>—</strong><span>Merma evitada</span></div>
              <div><strong>—</strong><span>Nivel</span></div>
            </div>

            <nav className="perfil-side-nav" aria-label="Navegación del perfil">
              <a className="is-active" href="#datos-personales">Datos personales</a>
              {esCliente && <a href="#direcciones">Mis direcciones de referencia</a>}
              <a href="#seguridad">Seguridad y contraseña</a>
              {esCliente && (
                <a href="/mis-pedidos" onClick={(event) => { event.preventDefault(); navigate('/mis-pedidos'); }}>
                  Historial de pedidos
                </a>
              )}
            </nav>

            <Button
              fullWidth
              variant="default"
              className="perfil-logout"
              leftSection={<span aria-hidden="true">↪</span>}
              onClick={salir}
            >
              Cerrar sesión
            </Button>
          </aside>

          <div className="perfil-content">
            {datosGuardados && (
              <div className="perfil-success" role="status">
                ✓ Cambios guardados exitosamente.
              </div>
            )}

            <section className="perfil-card" id="datos-personales">
              <div className="perfil-section-title">
                <span className="perfil-section-icon" aria-hidden="true">◉</span>
                <h2>Datos personales</h2>
              </div>
              <form onSubmit={guardarDatos}>
                <div className="perfil-form-grid">
                  <TextInput
                    label="Nombre"
                    value={datos.nombre}
                    onChange={(event) =>
                      setDatos((prev) => ({
                        ...prev,
                        nombre: event.currentTarget.value,
                      }))
                    }
                  />
                  <TextInput
                    label="Apellido"
                    value={datos.apellido}
                    onChange={(event) =>
                      setDatos((prev) => ({
                        ...prev,
                        apellido: event.currentTarget.value,
                      }))
                    }
                  />
                  <TextInput
                    label="Teléfono"
                    value={datos.telefono}
                    onChange={(event) =>
                      setDatos((prev) => ({
                        ...prev,
                        telefono: event.currentTarget.value,
                      }))
                    }
                  />
                  <TextInput
                    label="Correo electrónico"
                    value={perfil.email}
                    readOnly
                    rightSection={
                      emailVerificado
                        ? <span className="perfil-email-verified">✓ Verificado</span>
                        : null
                    }
                    rightSectionWidth={104}
                  />
                  <TextInput label="DNI" value={perfil.dni} disabled />
                  <TextInput
                    label="Fecha de nacimiento"
                    value={perfil.fechaNacimiento.slice(0, 10)}
                    disabled
                  />
                </div>
                <Button
                  type="submit"
                  color="brand"
                  loading={guardandoDatos}
                  className="perfil-primary-button"
                >
                  Guardar cambios
                </Button>
              </form>
            </section>

            {esCliente && (
              <section className="perfil-card" id="direcciones">
                <div className="perfil-section-heading">
                  <div>
                    <div className="perfil-section-title">
                      <span className="perfil-section-icon" aria-hidden="true">⌂</span>
                      <h2>Mis direcciones de referencia</h2>
                    </div>
                    <p className="perfil-section-description">
                      La dirección predeterminada se usa como origen para calcular la cercanía de los comercios.
                    </p>
                  </div>
                  <Button
                    variant="default"
                    onClick={formAbierto ? () => setFormAbierto(false) : abrirNuevaDireccion}
                  >
                    {formAbierto ? 'Cancelar' : '+ Agregar dirección'}
                  </Button>
                </div>

                {formAbierto && (
                  <form onSubmit={guardarDireccion} className="perfil-address-form">
                    <Stack gap={12}>
                      <div className="perfil-form-grid">
                        <TextInput
                          label="Etiqueta"
                          placeholder="Casa, Trabajo…"
                          value={formDireccion.etiqueta}
                          onChange={campoDireccion('etiqueta')}
                        />
                        <TextInput
                          label="Localidad"
                          value={formDireccion.localidad}
                          onChange={campoDireccion('localidad')}
                        />
                        <TextInput
                          label="Calle"
                          value={formDireccion.calle}
                          onChange={campoDireccion('calle')}
                        />
                        <div className="perfil-form-grid perfil-form-grid--nested">
                          <TextInput
                            label="Número"
                            value={formDireccion.numero}
                            onChange={campoDireccion('numero')}
                          />
                          <TextInput
                            label="Piso"
                            placeholder="Opcional"
                            value={formDireccion.piso}
                            onChange={campoDireccion('piso')}
                          />
                        </div>
                      </div>
                      <TextInput
                        label="Descripción"
                        placeholder="Entre calles, referencia… (opcional)"
                        value={formDireccion.descripcion}
                        onChange={campoDireccion('descripcion')}
                      />
                      <details className="perfil-ubicacion-avanzada">
                        <summary>Ajustar ubicación en el mapa</summary>
                        <div className="perfil-ubicacion-avanzada__contenido">
                          <BuscadorDireccion
                            token={token}
                            onSeleccion={(sugerencia) =>
                              setFormDireccion((prev) => ({
                                ...prev,
                                calle: sugerencia.calle || prev.calle,
                                numero: sugerencia.numero || prev.numero,
                                localidad: sugerencia.localidad || prev.localidad,
                                latitud: sugerencia.latitud.toFixed(6),
                                longitud: sugerencia.longitud.toFixed(6),
                              }))
                            }
                          />
                          <MapaUbicacion
                            latitud={latitudMapa}
                            longitud={longitudMapa}
                            onChange={(latitud, longitud) =>
                              setFormDireccion((prev) => ({
                                ...prev,
                                latitud: latitud.toFixed(6),
                                longitud: longitud.toFixed(6),
                              }))
                            }
                            onDireccion={(detalle) =>
                              setFormDireccion((prev) => ({
                                ...prev,
                                calle: detalle.calle || prev.calle,
                                numero: detalle.numero || prev.numero,
                                localidad: detalle.localidad || prev.localidad,
                              }))
                            }
                          />
                          <div className="perfil-address-location">
                            <Button
                              type="button"
                              variant="default"
                              onClick={usarUbicacion}
                              loading={ubicando}
                            >
                              📍 Usar mi ubicación
                            </Button>
                            <span>
                              Arrastrá el pin o tocá el mapa para ajustar la ubicación.
                            </span>
                          </div>
                          <div className="perfil-form-grid">
                            <TextInput
                              label="Latitud"
                              value={formDireccion.latitud}
                              onChange={campoDireccion('latitud')}
                            />
                            <TextInput
                              label="Longitud"
                              value={formDireccion.longitud}
                              onChange={campoDireccion('longitud')}
                            />
                          </div>
                        </div>
                      </details>
                      {errorDireccion && <p className="perfil-form-error" role="alert">{errorDireccion}</p>}
                      <Group justify="flex-end">
                        <Button type="submit" color="brand" loading={guardandoDireccion}>
                          Guardar dirección
                        </Button>
                      </Group>
                    </Stack>
                  </form>
                )}

                {perfil.direcciones.length === 0 ? (
                  <p className="perfil-empty">Todavía no cargaste direcciones.</p>
                ) : (
                  <div className="perfil-address-list">
                    {perfil.direcciones.map((direccion) => (
                      <article key={direccion.id} className="perfil-address-row">
                        <span className="perfil-address-icon" aria-hidden="true">⌂</span>
                        <div className="perfil-address-details">
                          <strong>{direccion.etiqueta}: {direccion.calle} {direccion.numero}</strong>
                          <span>
                            {direccion.piso ? `Piso ${direccion.piso}, ` : ''}
                            {direccion.localidad}
                            {direccion.descripcion ? ` · ${direccion.descripcion}` : ''}
                          </span>
                        </div>
                        <div className="perfil-address-actions">
                          {direccion.esPredeterminada ? (
                            <span className="perfil-default-badge">Predeterminada</span>
                          ) : (
                            <Button
                              variant="subtle"
                              color="yellow"
                              onClick={() => void hacerPredeterminada(direccion.id)}
                            >
                              Hacer predeterminada ⭐
                            </Button>
                          )}
                          <Button variant="default" onClick={() => editarDireccion(direccion)}>
                            Editar ✎
                          </Button>
                          {!direccion.esPredeterminada && (
                            <Button
                              variant="subtle"
                              color="red"
                              onClick={() => setEliminarId(direccion.id)}
                            >
                              Eliminar 🗑
                            </Button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            <section className="perfil-card" id="seguridad">
              <div className="perfil-section-title">
                <span className="perfil-section-icon" aria-hidden="true">▣</span>
                <h2>Seguridad</h2>
              </div>
              {!cambioPasswordAbierto ? (
                <div className="perfil-security-row">
                  <p className="perfil-section-description">
                    Cambiá tu contraseña ingresando la clave actual.
                  </p>
                  <Button
                    variant="default"
                    onClick={() => {
                      setErrorPassword('');
                      setCambioPasswordAbierto(true);
                    }}
                  >
                    Cambiar contraseña
                  </Button>
                </div>
              ) : (
                <form onSubmit={cambiarPassword} className="perfil-security-form">
                  <Stack gap={12}>
                    <PasswordInput
                      label="Contraseña actual"
                      placeholder="🔒 Tu contraseña actual"
                      autoComplete="current-password"
                      value={passwordActual}
                      onChange={(event) => setPasswordActual(event.currentTarget.value)}
                    />
                    <PasswordInput
                      label="Nueva contraseña"
                      placeholder="🔒 Mínimo 8 caracteres"
                      autoComplete="new-password"
                      value={passwordNueva}
                      onChange={(event) => setPasswordNueva(event.currentTarget.value)}
                    />
                    <PasswordInput
                      label="Repetir nueva contraseña"
                      placeholder="🔒 Repetí la nueva contraseña"
                      autoComplete="new-password"
                      value={repetirPasswordNueva}
                      onChange={(event) => setRepetirPasswordNueva(event.currentTarget.value)}
                    />
                    {errorPassword && <p className="perfil-form-error" role="alert">{errorPassword}</p>}
                    <Group justify="flex-end">
                      <Button variant="default" onClick={cancelarCambioPassword}>
                        Cancelar
                      </Button>
                      <Button type="submit" color="brand" loading={guardandoPassword}>
                        Actualizar clave
                      </Button>
                    </Group>
                  </Stack>
                </form>
              )}
            </section>

            <section className="perfil-card perfil-danger" id="preferencias-cuenta">
              <div className="perfil-section-title">
                <span className="perfil-danger-icon" aria-hidden="true">⚠</span>
                <h2>Zona de peligro</h2>
              </div>
              <p>
                Si solicitás la eliminación de tu cuenta, el equipo de soporte revisará que no existan pedidos pendientes de retiro ni disputas de pago. La baja se concreta tras su aprobación.
              </p>
              {bajaPendiente || bajaEnviada ? (
                <div className="perfil-pending-notice" role="status">
                  Tu solicitud de baja está pendiente de revisión administrativa. Te avisaremos cuando sea resuelta.
                </div>
              ) : (
                <Button
                  color="red"
                  variant="outline"
                  onClick={() => setBajaAbierta(true)}
                >
                  Solicitar eliminación de cuenta
                </Button>
              )}
            </section>
          </div>
        </div>
      </main>

      <Modal
        opened={bajaAbierta}
        onClose={() => setBajaAbierta(false)}
        title="Solicitar baja de cuenta"
        centered
        radius="lg"
      >
        <form onSubmit={enviarBaja}>
          <Stack gap={12}>
            <p className="perfil-modal-copy">
              Tu pedido quedará en revisión administrativa antes de concretarse. Te recomendamos revisar tus pedidos y reclamos pendientes.
            </p>
            <Select
              label="Motivo"
              placeholder="Elegí un motivo"
              data={MOTIVOS_BAJA}
              value={motivo}
              onChange={setMotivo}
            />
            <PasswordInput
              label="Contraseña actual"
              placeholder="🔒 Confirmá tu contraseña"
              value={passwordBaja}
              onChange={(event) => setPasswordBaja(event.currentTarget.value)}
            />
            {errorBaja && <p className="perfil-form-error" role="alert">{errorBaja}</p>}
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setBajaAbierta(false)}>
                Cancelar
              </Button>
              <Button type="submit" color="red" loading={enviandoBaja}>
                Enviar solicitud formal
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>

      <Modal
        opened={eliminarId !== null}
        onClose={() => setEliminarId(null)}
        title="Eliminar dirección"
        centered
        radius="lg"
      >
        <p className="perfil-modal-copy">
          ¿Querés eliminar esta dirección de referencia? Esta acción no se puede deshacer.
        </p>
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setEliminarId(null)}>
            Cancelar
          </Button>
          <Button color="red" onClick={confirmarEliminar} loading={eliminando}>
            Eliminar
          </Button>
        </Group>
      </Modal>
    </div>
  );
}
