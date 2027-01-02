import { MantineProvider } from '@mantine/core';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanastaPage } from './CanastaPage';
import { ListaCanastasPage } from './ListaCanastasPage';

const mocks = vi.hoisted(() => ({
  listarPedidos: vi.fn(),
  listarDirecciones: vi.fn(),
  obtenerTodasLasCanastas: vi.fn(),
  obtenerCanasta: vi.fn(),
  cerrarSesion: vi.fn(),
}));

vi.mock('../api', () => ({
  ApiError: class ApiError extends Error {},
  pedidosApi: { listar: mocks.listarPedidos },
  direccionesApi: { listar: mocks.listarDirecciones },
}));

vi.mock('./detalleOfertaApi', () => ({
  detalleOfertaApi: {
    obtenerTodasLasCanastas: mocks.obtenerTodasLasCanastas,
    obtenerCanasta: mocks.obtenerCanasta,
  },
}));

vi.mock('../auth/contexto', () => ({
  useAuth: () => ({
    token: 'token',
    cargando: false,
    usuario: { nombre: 'Cliente', rol: 'CLIENTE' },
    cerrarSesion: mocks.cerrarSesion,
  }),
}));

const direccion = {
  id: 'dir-1',
  usuarioId: 'u1',
  etiqueta: 'Casa',
  calle: 'San Martín',
  numero: '1200',
  piso: null,
  localidad: 'Ushuaia',
  descripcion: null,
  latitud: '-54.8019',
  longitud: '-68.3029',
  esPredeterminada: true,
  createdAt: '',
  updatedAt: '',
};

function renderizar(entrada: string) {
  return render(
    <MantineProvider>
      <MemoryRouter initialEntries={[entrada]}>
        <Routes>
          <Route path="/canastas" element={<ListaCanastasPage />} />
          <Route path="/canastas/:comercioId" element={<CanastaPage />} />
          <Route path="/perfil" element={<div>PERFIL</div>} />
        </Routes>
      </MemoryRouter>
    </MantineProvider>,
  );
}

describe('Dirección de referencia en canastas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listarPedidos.mockResolvedValue([]);
    mocks.listarDirecciones.mockResolvedValue([direccion]);
    mocks.obtenerTodasLasCanastas.mockResolvedValue([]);
    mocks.obtenerCanasta.mockResolvedValue({
      idCanasta: 'canasta-1',
      comercioId: 'comercio-1',
      comercio: {
        idComercio: 'comercio-1',
        nombreFantasia: 'Almacén del Centro',
      },
      subtotal: '0',
      items: [],
    });
  });

  afterEach(cleanup);

  it.each([
    {
      nombre: 'listado de canastas',
      entrada: '/canastas',
      contenido: 'No tenés canastas guardadas',
    },
    {
      nombre: 'detalle de canasta',
      entrada: '/canastas/comercio-1',
      contenido: 'Tu canasta está vacía',
    },
  ])('reutiliza el selector del inicio en $nombre', async ({ entrada, contenido }) => {
    renderizar(entrada);
    expect(await screen.findByText(contenido)).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Cambiar dirección de referencia' }),
      ).toHaveTextContent('Casa'),
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Cambiar dirección de referencia' }),
    );

    expect(
      await screen.findByText('Elegí tu dirección de referencia'),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('radio', { name: 'San Martín 1200' }),
    ).toBeChecked();
    expect(screen.queryByText('PERFIL')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));

    await waitFor(() =>
      expect(
        screen.queryByText('Elegí tu dirección de referencia'),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.getByRole('button', { name: 'Cambiar dirección de referencia' }),
    ).toHaveTextContent('Casa');
  });
});
