import { Badge, Button, Modal, Radio } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { direccionesApi, type Direccion } from '../api';
import { useAuth } from '../auth/contexto';

export interface CoordenadasDireccion {
  latitud: number;
  longitud: number;
}

export interface SeleccionDireccionReferencia {
  direccion: Direccion | null;
  ubicacionActual: CoordenadasDireccion | null;
}

interface DireccionReferenciaModalProps {
  opened: boolean;
  onClose: () => void;
  direccionInicial?: Direccion | null;
  ubicacionInicial?: CoordenadasDireccion | null;
  onConfirmar: (
    seleccion: SeleccionDireccionReferencia,
  ) => void | Promise<void>;
}

export function DireccionReferenciaModal({
  opened,
  onClose,
  direccionInicial = null,
  ubicacionInicial = null,
  onConfirmar,
}: DireccionReferenciaModalProps) {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [direcciones, setDirecciones] = useState<Direccion[]>([]);
  const [seleccion, setSeleccion] = useState(
    ubicacionInicial ? '__actual__' : (direccionInicial?.id ?? ''),
  );
  const [ubicacionDetectada, setUbicacionDetectada] =
    useState<CoordenadasDireccion | null>(ubicacionInicial);
  const [cargandoUbicacion, setCargandoUbicacion] = useState(false);
  const [confirmando, setConfirmando] = useState(false);

  useEffect(() => {
    if (!opened || !token) return;
    let activo = true;

    void direccionesApi
      .listar(token)
      .then((resultado) => {
        if (!activo) return;
        setDirecciones(resultado);
        setUbicacionDetectada(ubicacionInicial);
        setSeleccion((actual) => {
          if (ubicacionInicial) return '__actual__';
          if (
            direccionInicial &&
            resultado.some((item) => item.id === direccionInicial.id)
          ) {
            return direccionInicial.id;
          }
          if (
            actual === '__actual__' ||
            resultado.some((item) => item.id === actual)
          ) {
            return actual;
          }
          return (
            resultado.find((item) => item.esPredeterminada)?.id ??
            resultado[0]?.id ??
            ''
          );
        });
      })
      .catch(() => {
        if (!activo) return;
        notifications.show({
          color: 'red',
          message: 'No pudimos cargar tus direcciones.',
        });
      });

    return () => {
      activo = false;
    };
  }, [opened, token, direccionInicial, ubicacionInicial]);

  function pedirUbicacionActual() {
    if (!navigator.geolocation) {
      notifications.show({
        color: 'red',
        message: 'Tu navegador no soporta geolocalización.',
      });
      return;
    }
    setCargandoUbicacion(true);
    navigator.geolocation.getCurrentPosition(
      (posicion) => {
        setUbicacionDetectada({
          latitud: posicion.coords.latitude,
          longitud: posicion.coords.longitude,
        });
        setCargandoUbicacion(false);
      },
      () => {
        notifications.show({
          color: 'red',
          message: 'No pudimos obtener tu ubicación actual.',
        });
        setCargandoUbicacion(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function confirmar() {
    let resultado: SeleccionDireccionReferencia;

    if (seleccion === '__actual__') {
      if (!ubicacionDetectada) {
        notifications.show({
          color: 'red',
          message: 'Primero obtené tu ubicación actual.',
        });
        return;
      }
      resultado = {
        direccion: null,
        ubicacionActual: ubicacionDetectada,
      };
    } else {
      const elegida = direcciones.find((item) => item.id === seleccion);
      if (!elegida) {
        notifications.show({
          color: 'red',
          message: 'Seleccioná una dirección.',
        });
        return;
      }
      resultado = { direccion: elegida, ubicacionActual: null };
    }

    setConfirmando(true);
    try {
      await onConfirmar(resultado);
      onClose();
    } finally {
      setConfirmando(false);
    }
  }

  function irAlPerfil() {
    onClose();
    navigate('/perfil');
  }

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={
        <span className="inicio-cliente__modal-title">
          Elegí tu dirección de referencia
        </span>
      }
      centered
      size="lg"
      radius="md"
    >
      <p className="inicio-cliente__modal-sub">
        Se usa para ordenar las ofertas por cercanía. Recordá que todos los
        pedidos se retiran presencialmente en el mostrador del local (no hay
        envíos a domicilio).
      </p>

      <Radio.Group
        value={seleccion}
        onChange={setSeleccion}
        name="direccion-referencia"
      >
        <div className="inicio-cliente__address-options">
          <label
            className={`inicio-cliente__address-option ${seleccion === '__actual__' ? 'is-selected' : ''}`}
          >
            <Radio value="__actual__" aria-label="Usar mi ubicación actual" />
            <div className="inicio-cliente__address-option-body">
              <div className="inicio-cliente__address-option-top">
                <strong>Usar mi ubicación actual</strong>
                <Badge color="teal" variant="light" size="sm">
                  Recomendado
                </Badge>
              </div>
              <p className="inicio-cliente__address-option-sub">
                {ubicacionDetectada
                  ? 'Ubicación detectada y lista para usar.'
                  : 'Te pediremos permiso para detectar tu ubicación.'}
              </p>
              {seleccion === '__actual__' && !ubicacionDetectada && (
                <Button
                  size="xs"
                  variant="light"
                  mt={8}
                  loading={cargandoUbicacion}
                  onClick={(event) => {
                    event.preventDefault();
                    pedirUbicacionActual();
                  }}
                >
                  Detectar ubicación
                </Button>
              )}
            </div>
          </label>

          {direcciones.map((direccion) => (
            <label
              className={`inicio-cliente__address-option ${seleccion === direccion.id ? 'is-selected' : ''}`}
              key={direccion.id}
            >
              <Radio
                value={direccion.id}
                aria-label={`${direccion.calle} ${direccion.numero}`}
              />
              <div className="inicio-cliente__address-option-body">
                <div className="inicio-cliente__address-option-top">
                  <strong>
                    {direccion.calle} {direccion.numero}
                    {direccion.piso ? `, ${direccion.piso}` : ''}
                  </strong>
                  <div className="inicio-cliente__address-option-badges">
                    {direccion.esPredeterminada && (
                      <Badge color="teal" variant="light" size="sm">
                        Predeterminada
                      </Badge>
                    )}
                    <button
                      type="button"
                      className="inicio-cliente__address-edit"
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        irAlPerfil();
                      }}
                    >
                      Editar <span aria-hidden="true">✎</span>
                    </button>
                  </div>
                </div>
                <p className="inicio-cliente__address-option-sub">
                  {direccion.localidad}
                  {direccion.etiqueta ? ` · ${direccion.etiqueta}` : ''}
                </p>
              </div>
            </label>
          ))}
        </div>
      </Radio.Group>

      <div className="inicio-cliente__modal-footer">
        <Button
          onClick={() => void confirmar()}
          className="inicio-cliente__modal-confirm"
          loading={confirmando}
        >
          Confirmar
        </Button>
        <button
          type="button"
          className="inicio-cliente__modal-add"
          onClick={irAlPerfil}
        >
          + Agregar nueva dirección
        </button>
      </div>
    </Modal>
  );
}
