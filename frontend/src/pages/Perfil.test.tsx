import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil } from './Perfil';

const mocks = vi.hoisted(() => ({
  perfil: vi.fn(),
  listarPedidos: vi.fn(),
  cambiarPassword: vi.fn(),
  olvidarPassword: vi.fn(),
  cerrarSesion: vi.fn(),
  actualizarUsuario: vi.fn(),
  notificar: vi.fn(),
  usuario: {
    id: 'u1',
    nombre: 'Ana',
    apellido: 'Paz',
    email: 'ana@test.com',
    rol: 'CLIENTE',
    estado: 'HABILITADO',
  },
}));

vi.mock('../api', () => ({
  ApiError: class ApiError extends Error {},
  authApi: {
    cambiarPassword: mocks.cambiarPassword,
    olvidarPassword: mocks.olvidarPassword,
  },
  pedidosApi: { listar: mocks.listarPedidos },
  usuariosApi: { perfil: mocks.perfil },
  direccionesApi: {},
  bajasApi: {},
}));

vi.mock('../auth/contexto', () => ({
  useAuth: () => ({
    token: 'token',
    usuario: mocks.usuario,
    cerrarSesion: mocks.cerrarSesion,
    actualizarUsuario: mocks.actualizarUsuario,
  }),
}));

vi.mock('@mantine/notifications', () => ({
  notifications: { show: mocks.notificar },
}));

vi.mock('../components/BuscadorDireccion', () => ({
  BuscadorDireccion: () => null,
}));

vi.mock('../components/MapaUbicacion', () => ({
  MapaUbicacion: () => null,
}));

vi.mock('../components/layout/MerchantHeader', () => ({
  MerchantHeader: () => <div>ENCABEZADO COMERCIANTE</div>,
}));

const perfilCliente = {
  id: 'u1',
  dni: '12345678',
  nombre: 'Ana',
  apellido: 'Paz',
  email: 'ana@test.com',
  telefono: '2900111222',
  fechaNacimiento: '1990-01-01',
  rol: 'CLIENTE',
  estado: 'HABILITADO',
  createdAt: '2026-01-01T00:00:00.000Z',
  direcciones: [],
};

function renderizar() {
  return render(
    <MantineProvider>
      <MemoryRouter initialEntries={['/perfil']}>
        <Routes>
          <Route path="/perfil" element={<Perfil />} />
          <Route path="/inicio" element={<div>INICIO CLIENTE</div>} />
          <Route path="/panel" element={<div>PANEL COMERCIANTE</div>} />
          <Route path="/login" element={<div>LOGIN</div>} />
        </Routes>
      </MemoryRouter>
    </MantineProvider>,
  );
}

describe('Perfil · cambio de contraseña', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.usuario.rol = 'CLIENTE';
    mocks.usuario.estado = 'HABILITADO';
    mocks.listarPedidos.mockResolvedValue([]);
    mocks.perfil.mockResolvedValue(perfilCliente);
    mocks.cambiarPassword.mockResolvedValue({
      message: 'Contraseña actualizada correctamente.',
    });
  });

  it('valida y envía el cambio de contraseña desde Seguridad', async () => {
    renderizar();

    await screen.findByRole('heading', { name: /Mi Perfil y Configuración/ });

    fireEvent.click(
      screen.getByRole('button', { name: 'Cambiar contraseña' }),
    );

    fireEvent.change(screen.getByLabelText('Contraseña actual'), {
      target: { value: 'Actual12345' },
    });
    fireEvent.change(screen.getByLabelText('Nueva contraseña'), {
      target: { value: 'Nueva12345' },
    });
    fireEvent.change(screen.getByLabelText('Repetir nueva contraseña'), {
      target: { value: 'Nueva12345' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Actualizar clave' }));

    await waitFor(() => {
      expect(mocks.cambiarPassword).toHaveBeenCalledWith(
        'token',
        'Actual12345',
        'Nueva12345',
      );
    });
    expect(mocks.cerrarSesion).toHaveBeenCalled();
  });

  it('muestra un error si las contraseñas nuevas no coinciden', async () => {
    renderizar();

    await screen.findByRole('heading', { name: /Mi Perfil y Configuración/ });

    fireEvent.click(
      screen.getByRole('button', { name: 'Cambiar contraseña' }),
    );

    fireEvent.change(screen.getByLabelText('Contraseña actual'), {
      target: { value: 'Actual12345' },
    });
    fireEvent.change(screen.getByLabelText('Nueva contraseña'), {
      target: { value: 'Nueva12345' },
    });
    fireEvent.change(screen.getByLabelText('Repetir nueva contraseña'), {
      target: { value: 'Otra12345' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Actualizar clave' }));

    expect(
      await screen.findByText('Las contraseñas nuevas no coinciden'),
    ).toBeInTheDocument();
    expect(mocks.cambiarPassword).not.toHaveBeenCalled();
  });

  it('mantiene la navegación de cliente y vuelve a su inicio', async () => {
    renderizar();

    await screen.findByRole('heading', { name: /Mi Perfil y Configuración/ });
    expect(screen.getByText('Mis Reservas')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '← Volver al inicio' }));

    expect(await screen.findByText('INICIO CLIENTE')).toBeInTheDocument();
  });

  it('usa el encabezado de comerciante y vuelve al panel sin opciones de cliente', async () => {
    mocks.usuario.rol = 'COMERCIANTE';
    mocks.perfil.mockResolvedValue({
      ...perfilCliente,
      rol: 'COMERCIANTE',
    });
    renderizar();

    await screen.findByRole('heading', { name: /Mi Perfil y Configuración/ });
    expect(screen.getByText('ENCABEZADO COMERCIANTE')).toBeInTheDocument();
    expect(screen.queryByText('Mis Reservas')).not.toBeInTheDocument();
    expect(screen.queryByText('Historial de pedidos')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '← Volver al inicio' }));

    expect(await screen.findByText('PANEL COMERCIANTE')).toBeInTheDocument();
  });
});
