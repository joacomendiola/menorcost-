import {
  ActionIcon,
  Button,
  Checkbox,
  Group,
  Modal,
  Switch,
  TextInput,
} from '@mantine/core';
import { useState } from 'react';
import type { FranjaPayload, HorarioPayload } from './api';
import { DIAS, ORDEN_DIAS } from './configuracion';
import './comercios.css';

interface HorariosEditorProps {
  horarios: HorarioPayload[];
  franjas: FranjaPayload[];
  onChange: (horarios: HorarioPayload[], franjas: FranjaPayload[]) => void;
  disabled?: boolean;
}

interface FranjaAgrupada {
  horaInicio: string;
  horaFin: string;
  activa: boolean;
  dias: number[];
  indices: number[];
  etiqueta: string;
}

interface EditorFranja {
  horaInicio: string;
  horaFin: string;
  activa: boolean;
  dias: number[];
  indices: number[];
}

function agruparFranjas(franjas: FranjaPayload[]): FranjaAgrupada[] {
  const grupos = new Map<string, Omit<FranjaAgrupada, 'etiqueta'>>();

  franjas.forEach((franja, indice) => {
    const activa = franja.activa ?? true;
    const clave = `${franja.horaInicio}|${franja.horaFin}|${activa}`;
    const grupo = grupos.get(clave) ?? {
      horaInicio: franja.horaInicio,
      horaFin: franja.horaFin,
      activa,
      dias: [],
      indices: [],
    };

    if (!grupo.dias.includes(franja.diaSemana)) {
      grupo.dias.push(franja.diaSemana);
    }
    grupo.indices.push(indice);
    grupos.set(clave, grupo);
  });

  const cantidades = new Map<string, number>();

  return [...grupos.values()]
    .sort(
      (a, b) =>
        a.horaInicio.localeCompare(b.horaInicio) ||
        a.horaFin.localeCompare(b.horaFin),
    )
    .map((grupo) => {
      const hora = Number(grupo.horaInicio.slice(0, 2));
      const periodo = hora < 12 ? 'Mañana' : hora < 20 ? 'Tarde' : 'Noche';
      const numero = (cantidades.get(periodo) ?? 0) + 1;
      cantidades.set(periodo, numero);

      return { ...grupo, etiqueta: `Turno ${periodo} ${numero}` };
    });
}

function formatearDias(dias: number[]): string {
  const diasUnicos = [...new Set(dias)];

  if (ORDEN_DIAS.every((dia) => diasUnicos.includes(dia))) {
    return 'Todos los días';
  }
  if ([1, 2, 3, 4, 5, 6].every((dia) => diasUnicos.includes(dia))) {
    return 'Lun a Sáb';
  }

  return ORDEN_DIAS.filter((dia) => diasUnicos.includes(dia))
    .map((dia) => DIAS[dia].slice(0, 3))
    .join(', ');
}

export function HorariosEditor({
  horarios,
  franjas,
  onChange,
  disabled = false,
}: HorariosEditorProps) {
  const gruposFranjas = agruparFranjas(franjas);
  const diasAbiertos = new Set(horarios.map((horario) => horario.diaSemana));
  const [editorFranja, setEditorFranja] = useState<EditorFranja | null>(null);
  const [errorEditor, setErrorEditor] = useState('');

  function agregarHorario(dia: number) {
    onChange(
      [...horarios, { diaSemana: dia, horaInicio: '09:00', horaFin: '18:00' }],
      franjas,
    );
  }

  function cambiarEstadoDia(dia: number, abierto: boolean) {
    if (abierto) {
      if (diasAbiertos.has(dia)) return;
      agregarHorario(dia);
      return;
    }

    const tieneConfiguracion =
      horarios.some((horario) => horario.diaSemana === dia) ||
      franjas.some((franja) => franja.diaSemana === dia);

    if (
      tieneConfiguracion &&
      !window.confirm(
        `Al cerrar el ${DIAS[dia]} se eliminarán sus horarios y franjas de retiro. ¿Querés continuar?`,
      )
    ) {
      return;
    }

    onChange(
      horarios.filter((horario) => horario.diaSemana !== dia),
      franjas.filter((franja) => franja.diaSemana !== dia),
    );
  }

  function actualizarHorario(
    indice: number,
    campo: 'horaInicio' | 'horaFin',
    valor: string,
  ) {
    onChange(
      horarios.map((horario, posicion) =>
        posicion === indice ? { ...horario, [campo]: valor } : horario,
      ),
      franjas,
    );
  }

  function quitarHorario(indice: number) {
    const horario = horarios[indice];
    if (!horario) return;

    const franjasRestantes = franjas.filter(
      (franja) =>
        !(
          franja.diaSemana === horario.diaSemana &&
          horario.horaInicio <= franja.horaInicio &&
          franja.horaFin <= horario.horaFin
        ),
    );

    onChange(
      horarios.filter((_, posicion) => posicion !== indice),
      franjasRestantes,
    );
  }

  function quitarGrupoFranja(grupo: FranjaAgrupada) {
    const indices = new Set(grupo.indices);
    onChange(
      horarios,
      franjas.filter((_, indice) => !indices.has(indice)),
    );
  }

  function editarGrupoFranja(grupo: FranjaAgrupada) {
    setEditorFranja({
      horaInicio: grupo.horaInicio,
      horaFin: grupo.horaFin,
      activa: grupo.activa,
      dias: grupo.dias,
      indices: grupo.indices,
    });
    setErrorEditor('');
  }

  function guardarEditorFranja() {
    if (!editorFranja) return;
    if (!editorFranja.dias.length) {
      setErrorEditor('Seleccioná al menos un día para esta franja.');
      return;
    }
    if (
      !editorFranja.horaInicio ||
      !editorFranja.horaFin ||
      editorFranja.horaFin <= editorFranja.horaInicio
    ) {
      setErrorEditor('La hora de fin debe ser posterior a la de inicio.');
      return;
    }

    const indicesOriginales = new Set(editorFranja.indices);
    const restantes = franjas.filter(
      (_, indice) => !indicesOriginales.has(indice),
    );
    const actualizadas = editorFranja.dias.map((dia) => ({
      diaSemana: dia,
      horaInicio: editorFranja.horaInicio,
      horaFin: editorFranja.horaFin,
      activa: editorFranja.activa,
    }));

    onChange(horarios, [...restantes, ...actualizadas]);
    setEditorFranja(null);
    setErrorEditor('');
  }

  return (
    <>
      <div className="horarios-editor__layout">
        <section className="horarios-editor__card" aria-labelledby="horarios-atencion">
          <div className="horarios-editor__section-title">
            <div>
              <h2 id="horarios-atencion">Horarios de Atención del Comercio</h2>
              <p>
                Establecé los rangos en los que el local se encuentra abierto
                al público. Podés agregar turnos partidos (mañana/tarde).
              </p>
            </div>
          </div>

          <div className="horarios-editor__days">
            {ORDEN_DIAS.map((dia) => {
              const rangos = horarios
                .map((horario, indice) => ({ horario, indice }))
                .filter(({ horario }) => horario.diaSemana === dia)
                .sort((a, b) =>
                  a.horario.horaInicio.localeCompare(b.horario.horaInicio),
                );
              const abierto = rangos.length > 0;

              return (
                <article className="horarios-editor__day" key={dia}>
                  <div className="horarios-editor__day-header">
                    <strong>{DIAS[dia]}</strong>
                    <Switch
                      size="sm"
                      label={abierto ? 'Abierto' : 'Cerrado'}
                      checked={abierto}
                      disabled={disabled}
                      aria-label={`Estado de ${DIAS[dia]}`}
                      onChange={(event) =>
                        cambiarEstadoDia(dia, event.currentTarget.checked)
                      }
                    />
                  </div>

                  {rangos.length ? (
                    <div className="horarios-editor__ranges">
                      {rangos.map(({ horario, indice }, turno) => (
                        <div
                          className="horarios-editor__range"
                          key={`${dia}-${indice}`}
                        >
                          <span className="horarios-editor__time-label">
                            {turno === 0 ? 'De' : 'Y'}
                          </span>
                          <TextInput
                            type="time"
                            aria-label={`Inicio del turno ${turno + 1} del ${DIAS[dia]}`}
                            value={horario.horaInicio}
                            disabled={disabled}
                            onChange={(event) =>
                              actualizarHorario(
                                indice,
                                'horaInicio',
                                event.currentTarget.value,
                              )
                            }
                          />
                          <span className="horarios-editor__time-label">a</span>
                          <TextInput
                            type="time"
                            aria-label={`Fin del turno ${turno + 1} del ${DIAS[dia]}`}
                            value={horario.horaFin}
                            disabled={disabled}
                            onChange={(event) =>
                              actualizarHorario(
                                indice,
                                'horaFin',
                                event.currentTarget.value,
                              )
                            }
                          />
                          <ActionIcon
                            type="button"
                            variant="subtle"
                            color="red"
                            aria-label={`Quitar turno ${turno + 1} del ${DIAS[dia]}`}
                            disabled={disabled}
                            onClick={() => quitarHorario(indice)}
                          >
                            ×
                          </ActionIcon>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="horarios-editor__closed">
                      Cerrado por descanso
                    </p>
                  )}

                  <Button
                    type="button"
                    variant="subtle"
                    size="compact-sm"
                    disabled={disabled || !abierto}
                    className="horarios-editor__add-shift"
                    onClick={() => agregarHorario(dia)}
                  >
                    + Agregar turno
                  </Button>
                </article>
              );
            })}
          </div>
        </section>

        <section
          className="horarios-editor__card"
          aria-labelledby="horarios-franjas"
        >
          <div className="horarios-editor__section-title horarios-editor__section-title--franjas">
            <div>
              <h2 id="horarios-franjas">Franjas Horarias para Retiro Presencial</h2>
              <p>
                Definí los rangos acotados que verán los clientes en la app para
                retirar sus reservas. No pueden solaparse con el horario de
                atención.
              </p>
            </div>
            <Button
              type="button"
              variant="default"
              size="compact-sm"
              disabled={disabled || diasAbiertos.size === 0}
              onClick={() => {
                setEditorFranja({
                  horaInicio: '10:00',
                  horaFin: '11:30',
                  activa: true,
                  dias: ORDEN_DIAS.filter((dia) => diasAbiertos.has(dia)),
                  indices: [],
                });
                setErrorEditor('');
              }}
            >
              + Crear nueva franja de retiro
            </Button>
          </div>

          <div className="horarios-editor__slots">
            {gruposFranjas.length ? (
              gruposFranjas.map((grupo) => (
                <article className="horarios-editor__slot" key={grupo.etiqueta}>
                  <div className="horarios-editor__slot-content">
                    <div className="horarios-editor__slot-heading">
                      <strong>{grupo.etiqueta}</strong>
                      {!grupo.activa && (
                        <span className="horarios-editor__slot-paused">
                          Pausada
                        </span>
                      )}
                    </div>
                    <span className="horarios-editor__slot-time">
                      {grupo.horaInicio} - {grupo.horaFin} hs
                    </span>
                    <span className="horarios-editor__day-tag">
                      {formatearDias(grupo.dias)}
                    </span>
                  </div>
                  <div className="horarios-editor__slot-actions">
                    <Button
                      type="button"
                      variant="subtle"
                      size="compact-sm"
                      disabled={disabled}
                      onClick={() => editarGrupoFranja(grupo)}
                    >
                      Editar
                    </Button>
                    <ActionIcon
                      type="button"
                      variant="subtle"
                      color="red"
                      aria-label={`Eliminar ${grupo.etiqueta}`}
                      disabled={disabled}
                      onClick={() => quitarGrupoFranja(grupo)}
                    >
                      ×
                    </ActionIcon>
                  </div>
                </article>
              ))
            ) : (
              <p className="horarios-editor__empty">
                Todavía no configuraste franjas de retiro.
              </p>
            )}
          </div>

          <div className="horarios-editor__rule">
            <span aria-hidden="true">ⓘ</span>
            <p>
              <strong>Regla del sistema:</strong> Toda franja de retiro debe
              estar comprendida dentro del horario de atención comercial
              habilitado.
            </p>
          </div>
        </section>
      </div>

      <Modal
        centered
        opened={editorFranja !== null}
        onClose={() => {
          setEditorFranja(null);
          setErrorEditor('');
        }}
        title={
          editorFranja?.indices.length
            ? 'Editar franja de retiro'
            : 'Crear nueva franja de retiro'
        }
      >
        {editorFranja && (
          <div className="horarios-editor__modal">
            <div className="horarios-editor__modal-times">
              <TextInput
                type="time"
                label="Desde"
                aria-label="Inicio de la franja"
                value={editorFranja.horaInicio}
                disabled={disabled}
                onChange={(event) => {
                  const horaInicio = event.currentTarget.value;
                  setEditorFranja((actual) =>
                    actual
                      ? { ...actual, horaInicio }
                      : actual,
                  );
                }}
              />
              <TextInput
                type="time"
                label="Hasta"
                aria-label="Fin de la franja"
                value={editorFranja.horaFin}
                disabled={disabled}
                onChange={(event) => {
                  const horaFin = event.currentTarget.value;
                  setEditorFranja((actual) =>
                    actual
                      ? { ...actual, horaFin }
                      : actual,
                  );
                }}
              />
            </div>
            <div>
              <p className="horarios-editor__modal-label">Días disponibles</p>
              <div className="horarios-editor__weekday-grid">
                {ORDEN_DIAS.map((dia) => (
                  <Checkbox
                    key={dia}
                    label={DIAS[dia]}
                    checked={editorFranja.dias.includes(dia)}
                    disabled={
                      disabled ||
                      (!diasAbiertos.has(dia) &&
                        !editorFranja.dias.includes(dia))
                    }
                    onChange={(event) => {
                      const seleccionado = event.currentTarget.checked;
                      setEditorFranja((actual) => {
                        if (!actual) return actual;
                        const dias = new Set(actual.dias);
                        if (seleccionado) dias.add(dia);
                        else dias.delete(dia);
                        return { ...actual, dias: [...dias] };
                      });
                    }}
                  />
                ))}
              </div>
            </div>
            <Switch
              label="Franja activa"
              checked={editorFranja.activa}
              disabled={disabled}
              onChange={(event) => {
                const activa = event.currentTarget.checked;
                setEditorFranja((actual) =>
                  actual
                    ? { ...actual, activa }
                    : actual,
                );
              }}
            />
            {errorEditor && (
              <p className="horarios-editor__modal-error" role="alert">
                {errorEditor}
              </p>
            )}
            <Group justify="flex-end">
              <Button
                variant="default"
                onClick={() => setEditorFranja(null)}
                disabled={disabled}
              >
                Cancelar
              </Button>
              <Button onClick={guardarEditorFranja} disabled={disabled}>
                Guardar franja
              </Button>
            </Group>
          </div>
        )}
      </Modal>
    </>
  );
}
