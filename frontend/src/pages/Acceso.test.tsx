import { MantineProvider } from '@mantine/core';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Login } from './Login';
import { Registro } from './Registro';

vi.mock('../auth/contexto', () => ({
  useAuth: () => ({ iniciarSesion: vi.fn() }),
}));

function renderizar(entrada: '/login' | '/registro') {
  return render(
    <MantineProvider>
      <MemoryRouter initialEntries={[entrada]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/registro" element={<Registro />} />
        </Routes>
      </MemoryRouter>
    </MantineProvider>,
  );
}

function expectEncabezadoCompartido() {
  const logos = screen.getAllByRole('img', { name: 'Menorcost' });
  expect(logos).toHaveLength(2);
  expect(logos[0]).toHaveAttribute('src', '/menorcost-header-logo.png');
  expect(logos[1]).toHaveAttribute('src', '/menorcost-auth-logo.png');
}

describe('Pantallas de acceso', () => {
  afterEach(cleanup);

  it('presenta el nuevo encabezado y logo en login', () => {
    renderizar('/login');

    expect(
      screen.getByRole('heading', { name: 'Ingresá a Menorcost' }),
    ).toBeInTheDocument();
    expectEncabezadoCompartido();
    expect(screen.getByLabelText('Correo electrónico')).toBeInTheDocument();
    expect(screen.getByLabelText('Contraseña')).toBeInTheDocument();
  });

  it('comparte el encabezado con registro y conserva la navegación', () => {
    renderizar('/login');
    fireEvent.click(screen.getByRole('link', { name: 'Registrate gratis' }));

    expect(
      screen.getByRole('heading', { name: 'Registrate gratis' }),
    ).toBeInTheDocument();
    expectEncabezadoCompartido();
    expect(screen.getByRole('button', { name: '👤 Soy cliente' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '🏪 Soy comerciante' })).toBeInTheDocument();
  });
});
