import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MerchantMetricsService } from './merchant-metrics.service.js';

const moneda = (valor: string) => ({ toString: () => valor });

describe('MerchantMetricsService', () => {
  const prisma = {
    comercio: { findUnique: vi.fn() },
    pago: { findMany: vi.fn() },
    pedido: { findMany: vi.fn() },
    auditoriaVencimientoOferta: { findMany: vi.fn() },
  };
  let service: MerchantMetricsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new MerchantMetricsService(prisma as never);
    prisma.comercio.findUnique.mockResolvedValue({
      idComercio: 'comercio-1',
    });
    prisma.pago.findMany.mockResolvedValue([
      {
        pedidoId: 'pedido-1',
        montoTransaccion: moneda('10000.00'),
        paymentDate: new Date('2026-11-05T14:00:00.000Z'),
      },
      {
        pedidoId: 'pedido-2',
        montoTransaccion: moneda('20000.00'),
        paymentDate: new Date('2026-11-18T14:00:00.000Z'),
      },
      {
        pedidoId: 'pedido-anterior',
        montoTransaccion: moneda('10000.00'),
        paymentDate: new Date('2026-10-10T14:00:00.000Z'),
      },
    ]);
    prisma.pedido.findMany.mockResolvedValue([
      {
        usuarioId: 'cliente-1',
        estado: 'ENTREGADO',
        fecha_entrega: new Date('2026-11-10T14:00:00.000Z'),
        fechaCancelacion: null,
        items: [{ cantidad: 3, subtotal: moneda('30.00') }],
      },
      {
        usuarioId: 'cliente-1',
        estado: 'ENTREGADO',
        fecha_entrega: new Date('2026-11-20T14:00:00.000Z'),
        fechaCancelacion: null,
        items: [{ cantidad: 1, subtotal: moneda('20.00') }],
      },
      {
        usuarioId: 'cliente-2',
        estado: 'ENTREGADO',
        fecha_entrega: new Date('2026-10-10T14:00:00.000Z'),
        fechaCancelacion: null,
        items: [{ cantidad: 2, subtotal: moneda('25.00') }],
      },
      {
        usuarioId: 'cliente-3',
        estado: 'CANCELADO_POR_FALTA_RETIRO',
        fecha_entrega: null,
        fechaCancelacion: new Date('2026-11-15T14:00:00.000Z'),
        items: [],
      },
    ]);
    prisma.auditoriaVencimientoOferta.findMany.mockResolvedValue([
      { unidadesSinVender: 1 },
    ]);
  });

  it('agrega pagos, merma, retiros, recurrencia y semanas en el período', async () => {
    const resultado = await service.getOverview('usuario-1', {
      desde: '2026-11-01',
      hasta: '2026-11-30',
    });

    expect(resultado.facturacion).toEqual({
      brutoPagado: 30000,
      pedidosPagados: 2,
      ticketPromedio: 15000,
    });
    expect(resultado.mermaEvitada).toEqual({
      montoBruto: 50,
      unidadesEntregadas: 4,
      cambioPorcentual: 100,
      tasaPorcentual: 80,
      nivel: 'ALTA',
      unidadesSinVender: 1,
    });
    expect(resultado.retiros).toEqual({
      efectividadPorcentual: 66.7,
      entregados: 2,
      canceladosPorFaltaRetiro: 1,
    });
    expect(resultado.clientes).toEqual({
      recurrentes: 1,
      unicos: 1,
      porcentajeRecurrentes: 100,
    });
    expect(resultado.evolucionSemanal).toHaveLength(5);
    expect(resultado.evolucionSemanal[1]).toMatchObject({
      label: 'Semana 2',
      mermaBruta: 30,
      unidadesEntregadas: 3,
    });
    expect(resultado.evolucionSemanal[2]).toMatchObject({
      label: 'Semana 3',
      mermaBruta: 20,
      unidadesEntregadas: 1,
    });
  });

  it('rechaza rangos personalizados incompletos', async () => {
    await expect(
      service.getOverview('usuario-1', { desde: '2026-11-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('no calcula una tasa de merma con auditorías históricas incompletas', async () => {
    prisma.auditoriaVencimientoOferta.findMany.mockResolvedValue([
      { unidadesSinVender: null },
    ]);

    const resultado = await service.getOverview('usuario-1', {
      desde: '2026-11-01',
      hasta: '2026-11-30',
    });

    expect(resultado.mermaEvitada.tasaPorcentual).toBeNull();
    expect(resultado.mermaEvitada.nivel).toBeNull();
  });
});
