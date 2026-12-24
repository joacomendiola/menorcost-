import { MantineProvider } from '@mantine/core';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResumenPanel } from './ResumenPanel';

const mocks = vi.hoisted(() => ({
  mio: vi.fn(),
  obtenerMiReputacion: vi.fn(),
}));

vi.mock('../../api', () => ({
  reputacionApi: { obtenerMiReputacion: mocks.obtenerMiReputacion },
}));
vi.mock('../../auth/contexto', () => ({
  useAuth: () => ({ token: 'token' }),
}));
vi.mock('../../comercios/api', () => ({
  comerciosApi: { mio: mocks.mio },
  resolverImagen: () => null,
}));

describe('ResumenPanel', () => {
  beforeEach(() => {
    mocks.mio.mockReset().mockResolvedValue({
      id: 'comercio-1',
      nombreFantasia: 'Comercio de prueba',
      estado: 'HABILITADO',
      abierto: true,
      mercadoPagoVinculado: true,
      horarios: [],
      calle: 'Sarmiento',
      numero: '450',
      localidad: 'Ushuaia',
      telefono: '2901000000',
      logoUrl: null,
    });
    mocks.obtenerMiReputacion.mockReset().mockResolvedValue(null);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          total: 3,
          activas: 2,
          pausadas: 1,
          proximasAVencer: 0,
          vencidas: 0,
          sinStock: 0,
          unidadesReservadas: 7,
        }),
      }),
    );
  });

  it('muestra las unidades reservadas del resumen del dashboard', async () => {
    render(
      <MantineProvider>
        <MemoryRouter>
          <ResumenPanel />
        </MemoryRouter>
      </MantineProvider>,
    );

    expect(await screen.findByText('Unidades reservadas')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
  });
});
