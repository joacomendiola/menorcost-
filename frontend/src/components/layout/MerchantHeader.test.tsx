// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MerchantHeader } from '../../components/layout/MerchantHeader';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  cerrarSesion: vi.fn(),
  mio: vi.fn(),
  cambiarApertura: vi.fn(),
  listar: vi.fn(),
  marcarLeida: vi.fn(),
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => mocks.navigate };
});

vi.mock('../../auth/contexto', () => ({
  useAuth: () => ({
    token: 'token',
    cargando: false,
    cerrarSesion: mocks.cerrarSesion,
    usuario: { nombre: 'Ana', rol: 'COMERCIANTE' },
  }),
}));

vi.mock('../../comercios/api', () => ({
  comerciosApi: {
    mio: mocks.mio,
    cambiarApertura: mocks.cambiarApertura,
  },
  resolverImagen: (v: string | null | undefined) => v ?? null,
}));

vi.mock('../../api', () => ({
  notificacionesApi: {
    listar: mocks.listar,
    marcarLeida: mocks.marcarLeida,
  },
}));

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

function renderHeader(path = '/panel/pedidos') {
  return render(
    <MantineProvider>
      <MemoryRouter initialEntries={[path]}>
        <MerchantHeader />
      </MemoryRouter>
    </MantineProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.mio.mockResolvedValue({ nombreFantasia: 'Mi Kiosco', abierto: true, logoUrl: null });
  mocks.listar.mockResolvedValue([
    { id: 'n1', tipo: 'PEDIDO', titulo: 'Nuevo pedido', mensaje: 'Tenés un pedido nuevo', leida: false, createdAt: '2026-01-01T10:00:00.000Z' },
  ]);
  mocks.marcarLeida.mockResolvedValue({ id: 'n1', tipo: 'PEDIDO', titulo: 'Nuevo pedido', mensaje: 'Tenés un pedido nuevo', leida: true, createdAt: '2026-01-01T10:00:00.000Z' });
});

afterEach(cleanup);

describe('MerchantHeader', () => {
  it('muestra tabs del panel y marca activa la ruta actual', async () => {
    renderHeader('/panel/pedidos');
    const brand = screen.getByRole('link', { name: 'Ir al panel de pedidos' });
    expect(brand.querySelector('img')?.getAttribute('src')).toBe('/menorcost-header-logo.png');
    expect(brand.querySelector('img')?.getAttribute('alt')).toBe('Menorcost');
    expect(await screen.findByRole('link', { name: 'Pedidos' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Mis ofertas' }).getAttribute('href')).toBe('/panel/productos');
    expect(screen.getByRole('link', { name: 'Mi local' }).getAttribute('href')).toBe('/panel/mi-local');
    expect(screen.getByRole('link', { name: 'Horarios' }).getAttribute('href')).toBe('/panel/horarios');
    expect(screen.getByRole('link', { name: 'Métricas y reputación' }).getAttribute('href')).toBe('/panel/reputacion');
    expect(screen.getByRole('link', { name: 'Pedidos' }).getAttribute('aria-current')).toBe('page');
  });

  it('muestra notificaciones reales y permite marcar como leída', async () => {
    renderHeader('/panel/pedidos');
    const btn = await screen.findByRole('button', { name: /Notificaciones/ });
    fireEvent.click(btn);
    expect(await screen.findByText('Nuevo pedido')).toBeTruthy();
    fireEvent.click(screen.getByText('Nuevo pedido'));
    await waitFor(() => expect(mocks.marcarLeida).toHaveBeenCalledWith('token', 'n1'));
  });

  it('muestra menú de perfil con Mi perfil y Cerrar sesión', async () => {
    renderHeader('/panel/pedidos');
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir menú de perfil' }));
    fireEvent.click(await screen.findByText('Mi perfil'));
    expect(mocks.navigate).toHaveBeenCalledWith('/perfil');
  });
});
