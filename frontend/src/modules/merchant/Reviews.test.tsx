// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Reviews } from './Reviews';
import type { ReputacionComercio } from '../../api';

const mocks = vi.hoisted(() => ({
  obtenerMiReputacion: vi.fn(),
  obtenerResumen: vi.fn(),
}));

vi.mock('../../api', () => ({
  reputacionApi: {
    obtenerMiReputacion: mocks.obtenerMiReputacion,
  },
  merchantMetricsApi: {
    obtenerResumen: mocks.obtenerResumen,
  },
}));

vi.mock('../../auth/contexto', () => ({
  useAuth: () => ({ token: 'token' }),
}));

const dataBase: ReputacionComercio = {
  promedio: 4.5,
  totalResenas: 2,
  distribucion: { '5': 1, '4': 1, '3': 0, '2': 0, '1': 0 },
  resenas: [
    {
      id: 1,
      clienteNombre: 'Ana Pérez',
      fecha: '2026-01-02T00:00:00.000Z',
      puntaje: 5,
      comentario: 'Excelente atención',
    },
    {
      id: 2,
      clienteNombre: 'Luis Gómez',
      fecha: '2026-01-01T00:00:00.000Z',
      puntaje: 4,
      comentario: null,
    },
  ],
  paginacion: { limit: 10, nextCursor: null, hasMore: false },
};

const metricasBase = {
  periodo: { desde: '2026-01-01', hasta: '2026-01-30' },
  facturacion: { brutoPagado: 12500, pedidosPagados: 3, ticketPromedio: 4166.67 },
  mermaEvitada: {
    montoBruto: 9000,
    unidadesEntregadas: 12,
    cambioPorcentual: 8.5,
    tasaPorcentual: 75,
    nivel: 'MEDIA' as const,
    unidadesSinVender: 4,
  },
  retiros: {
    efectividadPorcentual: 80,
    entregados: 4,
    canceladosPorFaltaRetiro: 1,
  },
  clientes: {
    recurrentes: 2,
    unicos: 5,
    porcentajeRecurrentes: 40,
  },
  evolucionSemanal: [
    {
      inicio: '2026-01-01',
      fin: '2026-01-07',
      label: 'Semana 1',
      mermaBruta: 2000,
      unidadesEntregadas: 3,
    },
  ],
};

function renderReviews() {
  return render(
    <MantineProvider>
      <Reviews />
    </MantineProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  HTMLElement.prototype.scrollIntoView = vi.fn();
  mocks.obtenerMiReputacion.mockResolvedValue(dataBase);
  mocks.obtenerResumen.mockResolvedValue(metricasBase);
});

afterEach(cleanup);

describe('Reviews', () => {
  it('muestra el promedio, el total y las reseñas', async () => {
    renderReviews();

    await screen.findByText('Reseñas de clientes');
    expect(screen.getAllByText(/4,5/).length).toBeGreaterThan(0);
    expect(screen.getByText(/2 reseñas verificadas/)).toBeTruthy();
    expect(screen.getByText('Ana Pérez')).toBeTruthy();
    expect(screen.getByText('Excelente atención')).toBeTruthy();
    expect(mocks.obtenerMiReputacion).toHaveBeenCalledWith('token', {
      limit: 10,
    });
    expect(mocks.obtenerResumen).toHaveBeenCalledWith(
      'token',
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    );
    expect(screen.getByText('Total facturado')).toBeTruthy();
    expect(screen.getByText('Clientes recurrentes')).toBeTruthy();
  });

  it('mantiene visibles ambas series cuando sus valores se superponen', async () => {
    mocks.obtenerResumen.mockResolvedValue({
      ...metricasBase,
      evolucionSemanal: [1, 2, 3].map((semana) => ({
        inicio: `2026-01-${String(semana * 7 - 6).padStart(2, '0')}`,
        fin: `2026-01-${String(semana * 7).padStart(2, '0')}`,
        label: `Semana ${semana}`,
        mermaBruta: semana * 100,
        unidadesEntregadas: semana * 2,
      })),
    });

    const { container } = renderReviews();
    await screen.findByText('Total facturado');

    const lineas = container.querySelectorAll('.metrics-chart__line');
    expect(lineas).toHaveLength(2);
    expect(lineas[0].classList.contains('metrics-chart__line--units')).toBe(true);
    expect(lineas[1].classList.contains('metrics-chart__line--money')).toBe(true);
    expect(lineas[0].tagName.toLowerCase()).toBe('path');
    expect(lineas[0].getAttribute('d')).toContain(' C ');
    expect(lineas[0].getAttribute('d')).toBe(
      lineas[1].getAttribute('d'),
    );
    expect(
      container.querySelector('.metrics-chart__point--units')?.tagName,
    ).toBe('rect');
  });

  it('muestra el estado vacío cuando no hay reseñas', async () => {
    mocks.obtenerMiReputacion.mockResolvedValue({
      ...dataBase,
      promedio: 0,
      totalResenas: 0,
      distribucion: {},
      resenas: [],
    });
    renderReviews();

    await screen.findByText('Este comercio aún no tiene reseñas.');
    expect(screen.getByText(/0 reseñas verificadas/)).toBeTruthy();
  });

  it('carga más reseñas usando el cursor', async () => {
    mocks.obtenerMiReputacion
      .mockResolvedValueOnce({
        ...dataBase,
        totalResenas: 3,
        resenas: [dataBase.resenas[0]],
        paginacion: { limit: 10, nextCursor: 2, hasMore: true },
      })
      .mockResolvedValueOnce({
        ...dataBase,
        totalResenas: 3,
        resenas: [
          {
            id: 3,
            clienteNombre: 'Segundo cliente',
            fecha: '2026-01-03T00:00:00.000Z',
            puntaje: 5,
            comentario: 'Muy recomendable',
          },
        ],
        paginacion: { limit: 10, nextCursor: null, hasMore: false },
      });

    renderReviews();
    await screen.findByText('Ana Pérez');

    fireEvent.click(screen.getByRole('button', { name: 'Ver más' }));

    await waitFor(() =>
      expect(mocks.obtenerMiReputacion).toHaveBeenCalledWith('token', {
        limit: 10,
        cursor: 2,
      }),
    );
    await screen.findByText('Segundo cliente');
    expect(screen.getByText('Ana Pérez')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ver más' })).toBeNull();
  });

  it('muestra el error cuando falla la carga inicial', async () => {
    mocks.obtenerMiReputacion.mockRejectedValue(
      new Error('No se pudo cargar la reputación'),
    );
    renderReviews();

    await screen.findByText('No se pudo cargar la reputación');
  });

  it('permite consultar un rango personalizado y muestra errores de fechas', async () => {
    renderReviews();
    await screen.findByText('Total facturado');

    fireEvent.click(screen.getByRole('combobox', { name: 'Período de métricas' }));
    fireEvent.click(
      screen.getByRole('option', {
        name: 'Rango personalizado',
        hidden: true,
      }),
    );
    fireEvent.change(screen.getByLabelText('Fecha desde'), {
      target: { value: '2026-02-10' },
    });
    fireEvent.change(screen.getByLabelText('Fecha hasta'), {
      target: { value: '2026-02-01' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));

    expect(
      await screen.findByText('La fecha inicial debe ser anterior a la fecha final.'),
    ).toBeTruthy();
    expect(mocks.obtenerResumen).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText('Fecha hasta'), {
      target: { value: '2026-02-28' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    await waitFor(() =>
      expect(mocks.obtenerResumen).toHaveBeenLastCalledWith(
        'token',
        '2026-02-10',
        '2026-02-28',
      ),
    );
  });
});
