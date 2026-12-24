import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Comercio } from './api';
import { HorariosComercioPage } from './HorariosComercioPage';
import { ORDEN_DIAS } from './configuracion';

const mocks = vi.hoisted(() => ({
  mio: vi.fn(),
  guardarConfiguracionHoraria: vi.fn(),
}));

vi.mock('../auth/contexto', () => ({
  useAuth: () => ({ token: 'token', cerrarSesion: vi.fn() }),
}));

vi.mock('./api', () => ({
  comerciosApi: {
    mio: mocks.mio,
    guardarConfiguracionHoraria: mocks.guardarConfiguracionHoraria,
  },
}));

const comercio = {
  id: 'comercio-1',
  mercadoPagoVinculado: false,
  nombreFantasia: 'Almacén del Centro',
  razonSocial: 'Almacén del Centro SRL',
  cuit: '20301234567',
  telefono: '+54 2901 123456',
  descripcion: null,
  calle: 'Sarmiento',
  numero: '450',
  piso: null,
  localidad: 'Ushuaia',
  provincia: 'Tierra del Fuego',
  codigoPostal: null,
  latitud: '-54.8',
  longitud: '-68.3',
  googlePlaceId: '',
  logoUrl: null,
  portadaUrl: null,
  abierto: true,
  estado: 'HABILITADO',
  createdAt: '',
  updatedAt: '',
  horarios: [
    {
      id: 'horario-lunes',
      diaSemana: 1,
      horaInicio: '09:00',
      horaFin: '13:00',
    },
  ],
  franjas: [
    {
      id: 'franja-lunes',
      diaSemana: 1,
      horaInicio: '10:00',
      horaFin: '11:30',
      activa: true,
    },
  ],
} satisfies Comercio;

describe('HorariosComercioPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mio.mockResolvedValue(comercio);
    mocks.guardarConfiguracionHoraria.mockResolvedValue({
      horarios: ORDEN_DIAS.map((diaSemana) => ({
        id: `horario-${diaSemana}`,
        diaSemana,
        horaInicio: '09:00',
        horaFin: '13:00',
      })),
      franjas: comercio.franjas,
    });
  });

  it('replica los horarios del lunes y guarda toda la configuración horaria', async () => {
    render(
      <MantineProvider>
        <MemoryRouter>
          <HorariosComercioPage />
        </MemoryRouter>
      </MantineProvider>,
    );

    expect(
      await screen.findByRole('heading', {
        name: 'Horarios de Atención y Retiro',
      }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Replicar Lunes a todos los días' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Horarios' }));

    await waitFor(() => {
      expect(mocks.guardarConfiguracionHoraria).toHaveBeenCalledWith('token', {
        horarios: ORDEN_DIAS.map((diaSemana) => ({
          diaSemana,
          horaInicio: '09:00',
          horaFin: '13:00',
        })),
        franjas: [
          {
            diaSemana: 1,
            horaInicio: '10:00',
            horaFin: '11:30',
            activa: true,
          },
        ],
      });
    });
  });
});
