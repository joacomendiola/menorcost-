import { Button, Group, Loader } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../api';
import { useAuth } from '../auth/contexto';
import { HorariosEditor } from './HorariosEditor';
import { comerciosApi, type FranjaPayload, type HorarioPayload } from './api';
import { ORDEN_DIAS, validarConfiguracion } from './configuracion';
import './comercios.css';

function mensajeError(error: unknown, respaldo: string): string {
  return error instanceof ApiError ? error.message : respaldo;
}

export function HorariosComercioPage() {
  const navigate = useNavigate();
  const { token, cerrarSesion } = useAuth();

  const [nombre, setNombre] = useState('');
  const [horarios, setHorarios] = useState<HorarioPayload[]>([]);
  const [franjas, setFranjas] = useState<FranjaPayload[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [recargar, setRecargar] = useState(0);

  useEffect(() => {
    if (!token) return;

    let activo = true;

    async function cargar() {
      try {
        const comercio = await comerciosApi.mio(token!);
        if (!activo) return;

        if (!comercio) {
          navigate('/comercios/registro', { replace: true });
          return;
        }

        setNombre(comercio.nombreFantasia);
        setHorarios(
          comercio.horarios.map((horario) => ({
            diaSemana: horario.diaSemana,
            horaInicio: horario.horaInicio,
            horaFin: horario.horaFin,
          })),
        );
        setFranjas(
          comercio.franjas.map((franja) => ({
            diaSemana: franja.diaSemana,
            horaInicio: franja.horaInicio,
            horaFin: franja.horaFin,
            activa: franja.activa,
          })),
        );
        setErrorCarga('');
      } catch (err) {
        if (!activo) return;
        if (err instanceof ApiError && err.status === 401) {
          cerrarSesion();
          navigate('/login', { replace: true });
          return;
        }
        setErrorCarga(
          mensajeError(err, 'No pudimos cargar la configuración horaria.'),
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

  async function guardar() {
    if (!token) return;

    const errorConfiguracion = validarConfiguracion(horarios, franjas);
    if (errorConfiguracion) {
      setError(errorConfiguracion);
      return;
    }

    setGuardando(true);
    setError('');

    try {
      const resultado = await comerciosApi.guardarConfiguracionHoraria(token, {
        horarios,
        franjas,
      });

      setHorarios(
        resultado.horarios.map((horario) => ({
          diaSemana: horario.diaSemana,
          horaInicio: horario.horaInicio,
          horaFin: horario.horaFin,
        })),
      );
      setFranjas(
        resultado.franjas.map((franja) => ({
          diaSemana: franja.diaSemana,
          horaInicio: franja.horaInicio,
          horaFin: franja.horaFin,
          activa: franja.activa,
        })),
      );

      notifications.show({
        color: 'green',
        message: 'Horarios y franjas guardados exitosamente.',
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        cerrarSesion();
        navigate('/login', { replace: true });
        return;
      }
      setError(
        mensajeError(err, 'No pudimos guardar la configuración horaria.'),
      );
    } finally {
      setGuardando(false);
    }
  }

  function replicarLunes() {
    const horariosLunes = horarios.filter((horario) => horario.diaSemana === 1);
    if (!horariosLunes.length) {
      setError('Configurá al menos un turno el lunes antes de replicarlo.');
      return;
    }

    setHorarios(
      ORDEN_DIAS.flatMap((dia) =>
        horariosLunes.map((horario) => ({ ...horario, diaSemana: dia })),
      ),
    );
    setError('');
    notifications.show({
      color: 'green',
      message:
        'Se replicaron los horarios del lunes. Revisá las franjas antes de guardar.',
    });
  }

  if (cargando) {
    return (
      <main className="comercio-page horarios-page">
        <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
          <Loader color="brand" />
        </div>
      </main>
    );
  }

  if (errorCarga) {
    return (
      <main className="comercio-page horarios-page">
        <div className="card">
          <div className="panel panel--bad">{errorCarga}</div>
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

  return (
    <main className="comercio-page horarios-page">
      <header className="horarios-page__header">
        <div>
          <h1>Horarios de Atención y Retiro</h1>
          <p>
            Definí los horarios de apertura de {nombre} y configurá las franjas
            horarias exclusivas para que tus clientes retiren sus pedidos.
          </p>
        </div>
        <div className="horarios-page__top-actions">
          <Button
            type="button"
            variant="default"
            disabled={guardando}
            onClick={replicarLunes}
          >
            Replicar Lunes a todos los días
          </Button>
          <Button onClick={() => void guardar()} loading={guardando}>
            Guardar Horarios
          </Button>
        </div>
      </header>

      {error && (
        <div
          className="panel panel--bad"
          style={{ marginBottom: 14 }}
          role="alert"
        >
          {error}
        </div>
      )}

      <HorariosEditor
        horarios={horarios}
        franjas={franjas}
        onChange={(nuevosHorarios, nuevasFranjas) => {
          setHorarios(nuevosHorarios);
          setFranjas(nuevasFranjas);
          setError('');
        }}
        disabled={guardando}
      />

      <footer className="horarios-page__footer">
        <span>
          Los cambios se aplican juntos para mantener horarios y franjas
          consistentes.
        </span>
        <Group>
          <Button
            variant="default"
            onClick={() => navigate('/panel/mi-local')}
            disabled={guardando}
          >
            Cancelar
          </Button>
          <Button onClick={() => void guardar()} loading={guardando}>
            Guardar Horarios y Franjas
          </Button>
        </Group>
      </footer>
    </main>
  );
}
