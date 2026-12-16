import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { FranjaPayload, HorarioPayload } from './api';
import { HorariosEditor } from './HorariosEditor';

const horarios: HorarioPayload[] = [1, 2, 3, 4, 5, 6].map((diaSemana) => ({
  diaSemana,
  horaInicio: '09:00',
  horaFin: '13:00',
}));

const franjas: FranjaPayload[] = [1, 2, 3, 4, 5, 6].map((diaSemana) => ({
  diaSemana,
  horaInicio: '10:00',
  horaFin: '11:30',
  activa: true,
}));

function renderEditor(onChange = vi.fn()) {
  render(
    <MantineProvider>
      <HorariosEditor
        horarios={horarios}
        franjas={franjas}
        onChange={onChange}
      />
    </MantineProvider>,
  );
  return onChange;
}

describe('HorariosEditor', () => {
  it('agrupa franjas iguales y permite editarlas para los días correspondientes', async () => {
    const onChange = renderEditor();

    expect(
      screen.getByRole('heading', { name: 'Horarios de Atención del Comercio' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: 'Franjas Horarias para Retiro Presencial',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('Turno Mañana 1')).toBeInTheDocument();
    expect(screen.getByText('Lun a Sáb')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    await screen.findByRole('dialog');
    fireEvent.change(screen.getByLabelText('Inicio de la franja'), {
      target: { value: '10:30' },
    });
    fireEvent.change(screen.getByLabelText('Fin de la franja'), {
      target: { value: '12:00' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar franja' }));

    expect(onChange).toHaveBeenCalledWith(
      horarios,
      [1, 2, 3, 4, 5, 6].map((diaSemana) => ({
        diaSemana,
        horaInicio: '10:30',
        horaFin: '12:00',
        activa: true,
      })),
    );
  });

  it('al cerrar un día pide confirmación y elimina sus horarios y franjas', () => {
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onChange = renderEditor();

    fireEvent.click(screen.getByRole('switch', { name: 'Estado de Lunes' }));

    expect(confirmar).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith(
      horarios.filter((horario) => horario.diaSemana !== 1),
      franjas.filter((franja) => franja.diaSemana !== 1),
    );

    confirmar.mockRestore();
  });
});
