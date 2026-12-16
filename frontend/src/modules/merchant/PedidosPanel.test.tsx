import { MantineProvider } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { PedidosPanel } from './PedidosPanel';
import type { PedidoComercio, PedidoReportableComerciante } from '../../api';

const mocks = vi.hoisted(() => ({
  pedidosComerciante: vi.fn(),
  crear: vi.fn(),
  show: vi.fn(),
  cerrarSesion: vi.fn(),
  comercio: vi.fn(),
  validarEntrega: vi.fn(),
  entregar: vi.fn(),
  cancelar: vi.fn(),
}));

vi.mock('../../api', () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  },
  reportesApi: {
    pedidosComerciante: mocks.pedidosComerciante,
    crear: mocks.crear,
  },
  pedidosApi: {
    comercio: mocks.comercio,
    validarEntrega: mocks.validarEntrega,
    entregar: mocks.entregar,
    cancelar: mocks.cancelar,
  },
}));

vi.mock('../../auth/contexto', () => ({
  useAuth: () => ({ token: 'token', cerrarSesion: mocks.cerrarSesion }),
}));

vi.mock('@mantine/notifications', () => ({
  notifications: { show: mocks.show },
}));

const pedidoBase: PedidoReportableComerciante = {
  id_pedido: 'p2',
  codigoAlfanumerico: 'MC-2',
  estado: 'ENTREGADO',
  fecha_pedido: '2026-01-01T00:00:00.000Z',
  total: 1500,
  items: [{ cantidad: 2, producto: { titulo: 'Producto' } }],
  reporteAbierto: null,
};

const pedidoComercioBase: PedidoComercio = {
  idPedido: 'p2',
  codigoAlfanumerico: 'MC-2',
  estado: 'ENTREGADO',
  fechaPedido: '2026-01-01T00:00:00.000Z',
  fechaEntrega: '2026-01-01T10:00:00.000Z',
  total: '1500',
  cliente: { nombre: 'Ana', apellido: 'Paz' },
  pagoEstado: 'PAGADO',
  franjaHorario: { inicio: '10:00', fin: '11:00' },
  items: [{ titulo: 'Producto', cantidad: 2, imagen: null }],
};

function pedido(overrides: Partial<PedidoReportableComerciante> = {}): PedidoReportableComerciante {
  return { ...pedidoBase, ...overrides };
}

function pedidoComercio(overrides: Partial<PedidoComercio> = {}): PedidoComercio {
  return { ...pedidoComercioBase, ...overrides };
}

function renderPanel() {
  return render(
    <MantineProvider>
      <MemoryRouter>
        <PedidosPanel />
      </MemoryRouter>
    </MantineProvider>,
  );
}

function renderPanelEnStrictMode() {
  return render(
    <StrictMode>
      <MantineProvider>
        <MemoryRouter>
          <PedidosPanel />
        </MemoryRouter>
      </MantineProvider>
    </StrictMode>,
  );
}

async function abrirReporte() {
  fireEvent.click(await screen.findByRole('button', { name: /Reportar Incidencia|Reportar Problema/ }));
}

async function elegirMotivo(label: string) {
  const input = screen.queryByRole('textbox', { name: 'Motivo' })
    ?? screen.queryByRole('combobox', { name: 'Motivo' })
    ?? (await screen.findByPlaceholderText('Elegí un motivo'));
  fireEvent.click(input);
  fireEvent.click(await screen.findByText(label));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pedidosComerciante.mockResolvedValue([pedido()]);
  mocks.comercio.mockResolvedValue([pedidoComercio()]);
  mocks.crear.mockResolvedValue({
    id_reporte: 10,
    motivo: 'Comportamiento inadecuado del cliente',
    motivoCodigo: 'COMPORTAMIENTO_INADECUADO',
    descripcion: null,
    estado_reporte: 'PENDIENTE_REVISION',
    tipo_destino: 'CLIENTE',
    fecha_reporte: '2026-01-02T00:00:00.000Z',
    notificacionSoporte: { enviada: true, destinatarios: 1 },
  });
});

afterEach(cleanup);

describe('PedidosPanel', () => {
  it('muestra los pedidos del comerciante', async () => {
    renderPanel();

    await screen.findByText('Pedido #MC-2');
    expect(screen.getByText(/Producto/)).toBeTruthy();
    expect(mocks.comercio).toHaveBeenCalledWith('token');
  });

  it('exige descripción cuando el motivo es "Otro motivo"', async () => {
    renderPanel();
    await screen.findByText('Pedido #MC-2');
    await abrirReporte();
    await elegirMotivo('Otro motivo');
    fireEvent.submit(screen.getByRole('button', { name: 'Enviar reporte' }).closest('form')!);

    await waitFor(() =>
      expect(mocks.show).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Especificá brevemente el problema ocurrido' }),
      ),
    );
    expect(mocks.crear).not.toHaveBeenCalled();
  });

  it('exige descripción también en los motivos predefinidos', async () => {
    renderPanel();
    await screen.findByText('Pedido #MC-2');
    await abrirReporte();
    await elegirMotivo('Comportamiento inadecuado del cliente');
    fireEvent.submit(screen.getByRole('button', { name: 'Enviar reporte' }).closest('form')!);

    await waitFor(() =>
      expect(mocks.show).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Especificá brevemente el problema ocurrido' }),
      ),
    );
    expect(mocks.crear).not.toHaveBeenCalled();
  });

  it('oculta motivos que no corresponden al estado del pedido', async () => {
    renderPanel();
    await screen.findByText('Pedido #MC-2');
    await abrirReporte();
    const input = screen.queryByRole('textbox', { name: 'Motivo' })
      ?? screen.queryByRole('combobox', { name: 'Motivo' })
      ?? (await screen.findByPlaceholderText('Elegí un motivo'));
    fireEvent.click(input);
    expect(screen.queryByText('El cliente no se presentó a retirar el producto')).toBeNull();
  });

  it('no rompe el panel al escribir en la descripción del reporte', async () => {
    renderPanelEnStrictMode();
    await screen.findByText('Pedido #MC-2');
    await abrirReporte();
    await elegirMotivo('Otro motivo');
    const descripcion = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Descripción del problema' });
    fireEvent.change(descripcion, { target: { value: 'L' } });
    expect(screen.getByText('Pedido #MC-2')).toBeTruthy();
    expect(descripcion.value).toBe('L');
  });

  it('envía un reporte al cliente y muestra el estado del reporte', async () => {
    renderPanel();
    await screen.findByText('Pedido #MC-2');
    await abrirReporte();
    await elegirMotivo('Comportamiento inadecuado del cliente');
    fireEvent.change(screen.getByRole('textbox', { name: 'Descripción del problema' }), { target: { value: 'Cliente agresivo en mostrador' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));

    await waitFor(() =>
      expect(mocks.crear).toHaveBeenCalledWith('token', {
        idPedido: 'p2',
        motivoCodigo: 'COMPORTAMIENTO_INADECUADO',
        descripcion: 'Cliente agresivo en mostrador',
        tipo_destino: 'CLIENTE',
      }),
    );
    await screen.findByText(/Reporte enviado/);
    expect(mocks.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'Reporte enviado' }));
  });

  it('no muestra el formulario si ya existe un reporte abierto', async () => {
    mocks.pedidosComerciante.mockResolvedValue([
      pedido({ reporteAbierto: { id_reporte: 3, motivo: 'Otro motivo', estado_reporte: 'PENDIENTE_REVISION', fecha_reporte: '2026-01-02T00:00:00.000Z' } }),
    ]);
    renderPanel();
    await screen.findByText('Pedido #MC-2');
    expect(screen.queryByRole('button', { name: /Reportar Incidencia|Reportar Problema/ })).toBeNull();
    expect(screen.getByText(/Reporte enviado/)).toBeTruthy();
  });

  it('advierte si el reporte se guardó pero no se notificó a soporte', async () => {
    mocks.crear.mockResolvedValue({
      id_reporte: 10,
      motivo: 'Comportamiento inadecuado del cliente',
      motivoCodigo: 'COMPORTAMIENTO_INADECUADO',
      descripcion: null,
      estado_reporte: 'PENDIENTE_REVISION',
      tipo_destino: 'CLIENTE',
      fecha_reporte: '2026-01-02T00:00:00.000Z',
      notificacionSoporte: { enviada: false, destinatarios: 0, aviso: 'SMTP caído' },
    });
    renderPanel();
    await screen.findByText('Pedido #MC-2');
    await abrirReporte();
    await elegirMotivo('Comportamiento inadecuado del cliente');
    fireEvent.change(screen.getByRole('textbox', { name: 'Descripción del problema' }), { target: { value: 'Insultos en mostrador' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));

    await waitFor(() =>
      expect(mocks.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'Reporte enviado; soporte no notificado', message: 'SMTP caído' })),
    );
  });

  it('valida el código y confirma la entrega con doble confirmación', async () => {
    mocks.validarEntrega.mockResolvedValue({
      pedido: {
        idPedido: 'p1',
        codigoAlfanumerico: 'MC-1',
        estado: 'PENDIENTE_DE_RETIRO',
        fechaPedido: '2026-01-01T00:00:00.000Z',
        fechaEntrega: null,
        total: '1500.00',
        cliente: { nombre: 'Ana', apellido: 'Paz' },
        pagoEstado: 'PAGADO',
        items: [{ titulo: 'Producto', cantidad: 1 }],
      },
      puedeEntregar: true,
      motivo: null,
    });
    mocks.entregar.mockResolvedValue({ idPedido: 'p1', estado: 'ENTREGADO', yaEntregado: false });

    renderPanel();
    fireEvent.change(screen.getByLabelText('Código del pedido'), { target: { value: 'MC-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Validar Código' }));

    await screen.findByRole('button', { name: 'Confirmar entrega' });
    expect(mocks.validarEntrega).toHaveBeenCalledWith('token', 'MC-1');
    expect(screen.getByText('Pendiente de retiro')).toBeTruthy();
    expect(screen.getByText('Cobro')).toBeTruthy();
    expect(screen.getByText('Pagado')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrega' }));
    const dialog = await screen.findByRole('dialog');
    const botones = Array.from(dialog.querySelectorAll('button')).filter((b) => b.textContent?.includes('Confirmar entrega'));
    fireEvent.click(botones[botones.length - 1] as HTMLButtonElement);

    await waitFor(() => expect(mocks.entregar).toHaveBeenCalled());
    expect(mocks.entregar.mock.calls[0][0]).toBe('token');
    expect(mocks.entregar.mock.calls[0][1]).toBe('p1');
    expect(mocks.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'Entrega confirmada' }));
  });

  it('no permite entregar si el pago no está aprobado', async () => {
    mocks.validarEntrega.mockResolvedValue({
      pedido: {
        idPedido: 'p1',
        codigoAlfanumerico: 'MC-1',
        estado: 'PENDIENTE_DE_RETIRO',
        fechaPedido: '2026-01-01T00:00:00.000Z',
        fechaEntrega: null,
        total: '1500.00',
        cliente: null,
        pagoEstado: 'PENDIENTE',
        items: [],
      },
      puedeEntregar: false,
      motivo: 'El pedido no tiene un pago aprobado.',
    });

    renderPanel();
    fireEvent.change(screen.getByLabelText('Código del pedido'), { target: { value: 'MC-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Validar Código' }));

    await screen.findByText('El pedido no tiene un pago aprobado.');
    expect(screen.queryByRole('button', { name: 'Confirmar entrega' })).toBeNull();
  });

  it('permite cancelar un pedido pendiente de pago con confirmación', async () => {
    mocks.comercio.mockResolvedValue([
      {
        idPedido: 'p3',
        codigoAlfanumerico: 'MC-3',
        estado: 'PENDIENTE_PAGO',
        fechaPedido: '2026-01-01T00:00:00.000Z',
        fechaEntrega: null,
        total: '900.00',
        cliente: null,
        pagoEstado: 'PENDIENTE',
        items: [],
      },
    ]);
    mocks.pedidosComerciante.mockResolvedValue([]);
    mocks.cancelar.mockResolvedValue({ idPedido: 'p3', estado: 'CANCELADO', stockRestaurado: true });

    renderPanel();
    await screen.findByText('Pedido #MC-3');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar pedido' }));
    const dialog = await screen.findByRole('dialog');
    const botones = Array.from(dialog.querySelectorAll('button')).filter((b) => b.textContent?.includes('Cancelar pedido'));
    fireEvent.click(botones[botones.length - 1] as HTMLButtonElement);

    await waitFor(() => expect(mocks.cancelar).toHaveBeenCalled());
    expect(mocks.cancelar.mock.calls[0][0]).toBe('token');
    expect(mocks.cancelar.mock.calls[0][1]).toBe('p3');
    expect(mocks.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'Pedido cancelado' }));
  });
  it('muestra franja de retiro y no la fecha de creacion en la tarjeta', async () => {
    mocks.comercio.mockResolvedValue([pedidoComercio({ estado: 'PENDIENTE_DE_RETIRO', fechaEntrega: null, franjaHorario: { inicio: '18:00', fin: '19:30' } })]);
    mocks.pedidosComerciante.mockResolvedValue([]);
    renderPanel();
    expect(await screen.findByText('Retiro: 18:00–19:30 hs')).toBeInTheDocument();
    expect(screen.queryByText(/Creado/i)).not.toBeInTheDocument();
  });

  it('ver detalle apunta a la vista de detalle del comerciante', async () => {
    mocks.comercio.mockResolvedValue([pedidoComercio({ codigoAlfanumerico: 'ABC123' })]);
    mocks.pedidosComerciante.mockResolvedValue([]);
    renderPanel();
    const link = await screen.findByRole('link', { name: 'Ver detalle' });
    expect(link).toHaveAttribute('href', '/panel/pedidos/ABC123');
  });

  it('muestra confirmar entrega deshabilitado cuando el pago no esta aprobado', async () => {
    mocks.comercio.mockResolvedValue([pedidoComercio({ estado: 'PENDIENTE_DE_RETIRO', pagoEstado: 'PENDIENTE', fechaEntrega: null })]);
    mocks.pedidosComerciante.mockResolvedValue([]);
    renderPanel();
    const btn = await screen.findByRole('button', { name: 'Pago no aprobado' });
    expect(btn).toBeDisabled();
  });

  it('abre el popover de rango de fechas', async () => {
    mocks.comercio.mockResolvedValue([pedidoComercio()]);
    mocks.pedidosComerciante.mockResolvedValue([]);
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: /Filtrar por rango de fechas/i }));
    expect(await screen.findByText('Rango de fechas')).toBeInTheDocument();
    expect(screen.getByLabelText('Desde')).toBeInTheDocument();
    expect(screen.getByLabelText('Hasta')).toBeInTheDocument();
  });

});
