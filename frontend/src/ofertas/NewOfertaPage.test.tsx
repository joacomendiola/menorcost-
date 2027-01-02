import { MantineProvider } from '@mantine/core';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NuevaOfertaPage } from './NewOfertaPage';

const mocks = vi.hoisted(() => ({ api: vi.fn() }));

vi.mock('../api', () => ({
  ApiError: class ApiError extends Error {},
  api: mocks.api,
}));

vi.mock('../auth/contexto', () => ({
  useAuth: () => ({
    token: 'token-comerciante',
    usuario: { rol: 'COMERCIANTE', estado: 'HABILITADO' },
  }),
}));

vi.mock('../components/layout/MerchantHeader', () => ({
  MerchantHeader: () => <header>ENCABEZADO COMERCIANTE</header>,
}));

vi.mock('./NewOfertaForm', () => ({
  NewOfferForm: () => <div>FORMULARIO NUEVA OFERTA</div>,
}));

describe('NuevaOfertaPage', () => {
  beforeEach(() => {
    mocks.api.mockReset().mockImplementation(async (ruta: string) => {
      if (ruta === '/comercios/mio') {
        return { id: 'comercio-1', nombreFantasia: 'Mi comercio' };
      }
      if (ruta === '/categorias') {
        return [
          {
            id: 'categoria-1',
            nombre: 'Almacén',
            slug: 'almacen',
            orden: 1,
            subcategorias: [
              {
                id: 'subcategoria-1',
                nombre: 'General',
                slug: 'general',
                orden: 1,
              },
            ],
          },
        ];
      }
      throw new Error(`Ruta no esperada: ${ruta}`);
    });
  });

  it('usa el encabezado comerciante y carga el formulario con sus datos', async () => {
    render(
      <MantineProvider>
        <MemoryRouter initialEntries={['/ofertas/nueva']}>
          <NuevaOfertaPage />
        </MemoryRouter>
      </MantineProvider>,
    );

    expect(screen.getByText('ENCABEZADO COMERCIANTE')).toBeInTheDocument();
    expect(
      await screen.findByText('FORMULARIO NUEVA OFERTA'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Nueva oferta' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Mis productos/ }),
    ).toHaveAttribute('href', '/panel/productos');
    expect(mocks.api).toHaveBeenCalledWith('/comercios/mio', {
      token: 'token-comerciante',
    });
    expect(mocks.api).toHaveBeenCalledWith('/categorias');
  });
});
