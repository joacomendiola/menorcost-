import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PerfilComercioPage } from './PerfilComercioPage';

const mocks = vi.hoisted(() => ({
  mio: vi.fn(),
  actualizar: vi.fn(),
  obtenerMiReputacion: vi.fn(),
}));

vi.mock('../api', () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
  reputacionApi: { obtenerMiReputacion: mocks.obtenerMiReputacion },
}));
vi.mock('../auth/contexto', () => ({
  useAuth: () => ({ token: 'token', cerrarSesion: vi.fn() }),
}));
vi.mock('./MapaComercio', () => ({
  MapaComercio: () => <div data-testid="mapa-comercio" />,
}));
vi.mock('./api', () => ({
  comerciosApi: {
    mio: mocks.mio,
    actualizar: mocks.actualizar,
  },
  resolverImagen: () => null,
}));

const comercio = {
  id: 'comercio-1',
  mercadoPagoVinculado: true,
  nombreFantasia: 'Almacén del Centro',
  razonSocial: 'Almacén del Centro SRL',
  cuit: '20301234567',
  telefono: '+54 2901 123456',
  descripcion: 'Productos de almacén.',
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
  estado: 'HABILITADO' as const,
  createdAt: '',
  updatedAt: '',
  horarios: [
    { id: 'horario-1', diaSemana: 1, horaInicio: '09:00', horaFin: '18:00' },
  ],
  franjas: [
    {
      id: 'franja-1',
      diaSemana: 1,
      horaInicio: '10:00',
      horaFin: '17:00',
      activa: true,
    },
  ],
};

describe('PerfilComercioPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mio.mockResolvedValue(comercio);
    mocks.obtenerMiReputacion.mockResolvedValue({
      promedio: 4.8,
      totalResenas: 14,
    });
  });

  it('muestra la ficha de Mi local y permite descartar cambios del formulario', async () => {
    render(
      <MantineProvider>
        <MemoryRouter>
          <PerfilComercioPage />
        </MemoryRouter>
      </MantineProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Mi local' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Datos del comercio' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Estado del local' })).toBeInTheDocument();
    expect(await screen.findByText(/4\.8 \(14 reseñas\)/)).toBeInTheDocument();

    const nombre = screen.getByRole('textbox', { name: 'Nombre visible' });
    fireEvent.change(nombre, { target: { value: 'Nombre modificado' } });
    fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }));

    await waitFor(() => {
      expect(nombre).toHaveValue('Almacén del Centro');
    });
  });

  it('solo permite editar nombre, teléfono y descripción, y guarda únicamente esos campos', async () => {
    mocks.actualizar.mockResolvedValue({
      ...comercio,
      nombreFantasia: 'Almacén renovado',
      telefono: '+54 2901 654321',
      descripcion: 'Productos seleccionados.',
    });

    render(
      <MantineProvider>
        <MemoryRouter>
          <PerfilComercioPage />
        </MemoryRouter>
      </MantineProvider>,
    );

    await screen.findByRole('heading', { name: 'Mi local' });

    expect(screen.getByText(/Almacén del Centro SRL/)).toBeInTheDocument();
    expect(screen.getByText(/CUIT: 20301234567/)).toBeInTheDocument();
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
    expect(screen.queryByRole('textbox', { name: 'Razón social' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'CUIT' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Calle' })).toBeNull();
    expect(screen.queryByRole('switch', { name: 'Cambiar apertura del local' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Configurar horarios' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Configurar franjas' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Desvincular Mercado Pago' })).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.getByTestId('mapa-comercio')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox', { name: 'Nombre visible' }), {
      target: { value: 'Almacén renovado' },
    });
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Teléfono de contacto' }),
      { target: { value: '+54 2901 654321' } },
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'Descripción' }), {
      target: { value: 'Productos seleccionados.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => {
      expect(mocks.actualizar).toHaveBeenCalledWith('token', {
        nombreFantasia: 'Almacén renovado',
        telefono: '+54 2901 654321',
        descripcion: 'Productos seleccionados.',
      });
    });
  });
});
