/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MisPedidosPage } from './MisPedidosPage';
import type { PedidoResumen, PedidoTicket } from '../../api';

const mocks = vi.hoisted(() => ({
  listar: vi.fn(),
  obtenerPorCodigo: vi.fn(),
  listarNotificaciones: vi.fn(),
  marcarLeida: vi.fn(),
  reintentar: vi.fn(),
  redirigir: vi.fn(),
}));

vi.mock('../../api', () => ({
  ApiError: class ApiError extends Error {},
  pedidosApi: { listar: mocks.listar, obtenerPorCodigo: mocks.obtenerPorCodigo },
  notificacionesApi: { listar: mocks.listarNotificaciones, marcarLeida: mocks.marcarLeida },
  reportesApi: { crear: vi.fn() },
  reputacionApi: { calificar: vi.fn() },
}));

vi.mock('./checkoutApi', () => ({ checkoutApi: { reintentar: mocks.reintentar } }));
vi.mock('./redireccion', () => ({ redirigirFueraDeLaApp: mocks.redirigir }));
vi.mock('../../auth/contexto', () => ({ useAuth: () => ({ token: 'token', cargando: false, usuario: { nombre: 'G', rol: 'CLIENTE' }, cerrarSesion: vi.fn() }) }));
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,qr') } }));

const pedidos: PedidoResumen[] = [
  { idPedido: 'p1', codigoAlfanumerico: 'HRWWLBWY', estado: 'PENDIENTE_DE_RETIRO', fechaPedido: '2026-12-15T04:33:49.000Z', total: '5600.00', comercio: { idComercio: 'c1', nombre: 'Mercado del Barrio' }, franjaHorario: { inicio: '09:00', fin: '10:00' }, itemsCantidad: 2, items: [{ titulo: 'Yogur natural', cantidad: 2 }, { titulo: 'Pan de masa madre', cantidad: 1 }] },
  { idPedido: 'p2', codigoAlfanumerico: 'P8A288MB', estado: 'ENTREGADO', fechaPedido: '2026-12-14T04:30:00.000Z', total: '2500.00', comercio: { idComercio: 'c2', nombre: 'Almacén del Centro' }, franjaHorario: { inicio: '10:00', fin: '11:00' }, itemsCantidad: 1, items: [{ titulo: 'Leche', cantidad: 1 }] },
  { idPedido: 'p3', codigoAlfanumerico: 'PAGO1234', estado: 'PENDIENTE_PAGO', fechaPedido: '2026-12-13T04:30:00.000Z', total: '1200.00', comercio: { idComercio: 'c3', nombre: 'Verdulería Norte' }, franjaHorario: null, itemsCantidad: 1, items: [{ titulo: 'Tomates', cantidad: 1 }] },
];

const ticketP1: PedidoTicket = {
  idPedido: 'p1', codigoAlfanumerico: 'HRWWLBWY', codigoQR: 'QR-HRWWLBWY', estado: 'PENDIENTE_DE_RETIRO', fechaPedido: '2026-12-15T04:33:49.000Z', fechaEntrega: null, subtotal: '5600.00', tarifaServicio: '0', total: '5600.00',
  comercio: { idComercio: 'c1', nombre: 'Mercado del Barrio' }, franjaHorario: { inicio: '09:00', fin: '10:00' }, localAbierto: true, pagoEstado: 'PAGADO',
  items: [{ id: 'i1', titulo: 'Yogur natural', imagen: null, cantidad: 2, precioUnitario: '2800.00', subtotal: '5600.00' }], calificacion: null, misReportes: [],
};
const ticketP3: PedidoTicket = { ...ticketP1, idPedido: 'p3', codigoAlfanumerico: 'PAGO1234', codigoQR: 'QR-P3', estado: 'PENDIENTE_PAGO', pagoEstado: 'PENDIENTE', comercio: { idComercio: 'c3', nombre: 'Verdulería Norte' }, franjaHorario: null, total: '1200.00', subtotal: '1200.00', items: [{ id: 'i3', titulo: 'Tomates', imagen: null, cantidad: 1, precioUnitario: '1200.00', subtotal: '1200.00' }] };

function renderizar() {
  return render(
    <MantineProvider>
      <MemoryRouter initialEntries={['/mis-pedidos']}>
        <Routes>
          <Route path="/mis-pedidos" element={<MisPedidosPage />} />
          <Route path="/pedido/:codigo" element={<div>Ticket QR</div>} />
          <Route path="/checkout/resultado" element={<div>Resultado pago</div>} />
          <Route path="/inicio" element={<div>Inicio</div>} />
          <Route path="/login" element={<div>Login</div>} />
        </Routes>
      </MemoryRouter>
    </MantineProvider>,
  );
}

describe('MisPedidosPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listar.mockResolvedValue(pedidos);
    mocks.obtenerPorCodigo.mockImplementation(async (_t: string, codigo: string) => {
      if (codigo === 'PAGO1234') return ticketP3;
      if (codigo === 'P8A288MB') return { ...ticketP1, idPedido: 'p2', codigoAlfanumerico: 'P8A288MB', estado: 'ENTREGADO', pagoEstado: 'PAGADO', comercio: { idComercio: 'c2', nombre: 'Almacén del Centro' } };
      return ticketP1;
    });
    mocks.listarNotificaciones.mockResolvedValue([]);
    mocks.marcarLeida.mockResolvedValue({});
  });
  afterEach(() => { cleanup(); });

  it('lista los pedidos con estado y total', async () => {
    renderizar();
    expect((await screen.findAllByText(/#HRWWLBWY/)).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('Mercado del Barrio')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Pendiente de Retiro/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Entregado/).length).toBeGreaterThan(0);
  });

  it('muestra detalle al seleccionar un pedido', async () => {
    renderizar();
    expect(await screen.findByText('Detalle de la Reserva')).toBeTruthy();
    expect(await screen.findByText('Código QR de Retiro Presencial')).toBeTruthy();
    expect(await screen.findByText('Tu pedido')).toBeTruthy();
  });

  it('muestra "Reintentar pago" para pendientes de pago y redirige a MP', async () => {
    mocks.reintentar.mockResolvedValue({ idPedido: 'p3', estado: 'PENDIENTE_PAGO', urlRedireccion: 'https://mp.test/ORD-3' });
    renderizar();
    fireEvent.click(await screen.findByRole('tab', { name: /Todas/i }));
    const periodo = screen.getByRole('combobox', { name: 'Período' });
    fireEvent.mouseDown(periodo);
    fireEvent.click(await screen.findByText('Todos'));
    fireEvent.click((await screen.findAllByText('Pedido #PAGO1234'))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar pago' }));
    await waitFor(() => {
      expect(mocks.reintentar).toHaveBeenCalledWith('token', 'p3');
      expect(mocks.redirigir).toHaveBeenCalledWith('https://mp.test/ORD-3');
    });
  });

  it('sin urlRedireccion al reintentar va a resultado', async () => {
    mocks.reintentar.mockResolvedValue({ idPedido: 'p3', estado: 'PENDIENTE_PAGO', urlRedireccion: null });
    renderizar();
    fireEvent.click(await screen.findByRole('tab', { name: /Todas/i }));
    const periodo = screen.getByRole('combobox', { name: 'Período' });
    fireEvent.mouseDown(periodo);
    fireEvent.click(await screen.findByText('Todos'));
    fireEvent.click((await screen.findAllByText('Pedido #PAGO1234'))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar pago' }));
    expect(await screen.findByText('Resultado pago')).toBeTruthy();
    expect(mocks.redirigir).not.toHaveBeenCalled();
  });

  it('muestra el estado vacío cuando no hay pedidos', async () => {
    mocks.listar.mockResolvedValue([]);
    renderizar();
    expect(await screen.findByText('Todavía no tenés reservas')).toBeTruthy();
  });

  it('muestra avisos y permite descartarlos', async () => {
    const avisos = [
      { id: 'n1', titulo: 'Pedido cancelado', mensaje: 'El comercio canceló tu pedido MC-1.', tipo: 'PEDIDO_CANCELADO', leida: false, createdAt: '2026-11-18T10:00:00.000Z' },
      { id: 'n2', titulo: 'Oferta vencida', mensaje: 'No es un aviso de pedido.', tipo: 'OFERTA_VENCIDA', leida: false, createdAt: '2026-11-18T10:00:00.000Z' },
    ];
    mocks.listarNotificaciones.mockResolvedValue(avisos);
    mocks.marcarLeida.mockImplementation(async () => { mocks.listarNotificaciones.mockResolvedValue([{ ...avisos[0], leida: true }, avisos[1]]); return {}; });
    renderizar();
    expect(await screen.findByText('Pedido cancelado')).toBeTruthy();
    expect(screen.queryByText('Oferta vencida')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }));
    await waitFor(() => expect(mocks.marcarLeida).toHaveBeenCalledWith('token', 'n1'));
    await waitFor(() => expect(screen.queryByText('Pedido cancelado')).toBeNull());
  });
});
