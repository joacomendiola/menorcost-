import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { fechaArgentinaISO, sumarDiasISO } from '../../common/utils/fechas-ar.util.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { MerchantMetricsQueryDto } from './dto/merchant-metrics-query.dto.js';

interface DateRange {
  desde: string;
  hasta: string;
  inicio: Date;
  finExclusivo: Date;
}

interface MoneySummary {
  centavos: number;
  pedidos: number;
}

interface DeliverySummary {
  montoMermaCentavos: number;
  unidades: number;
  pedidosEntregados: number;
  pedidosCanceladosSinRetiro: number;
  clientesEntregados: Map<string, number>;
}

function medianocheArgentina(fecha: string): Date {
  return new Date(`${fecha}T00:00:00.000-03:00`);
}

function centavos(valor: { toString(): string }): number {
  return Math.round(Number(valor.toString()) * 100);
}

function aMonto(importeCentavos: number): number {
  return importeCentavos / 100;
}

function dentroDelRango(fecha: Date, rango: DateRange): boolean {
  return fecha >= rango.inicio && fecha < rango.finExclusivo;
}

function crearRango(desde: string, hasta: string): DateRange {
  return {
    desde,
    hasta,
    inicio: medianocheArgentina(desde),
    finExclusivo: medianocheArgentina(sumarDiasISO(hasta, 1)),
  };
}

function diferenciaDias(desde: string, hasta: string): number {
  const inicio = Date.parse(`${desde}T00:00:00.000Z`);
  const fin = Date.parse(`${hasta}T00:00:00.000Z`);
  return Math.floor((fin - inicio) / 86_400_000);
}

function calcularCambio(actual: number, anterior: number): number | null {
  if (anterior === 0) return null;
  return Math.round(((actual - anterior) / anterior) * 1000) / 10;
}

function crearSemanas(rango: DateRange) {
  const semanas: Array<{
    inicio: string;
    fin: string;
    label: string;
    montoMermaCentavos: number;
    unidadesEntregadas: number;
  }> = [];
  let inicio = rango.desde;

  while (inicio <= rango.hasta) {
    const finSemana = sumarDiasISO(inicio, 6);
    const fin = finSemana < rango.hasta ? finSemana : rango.hasta;
    semanas.push({
      inicio,
      fin,
      label: `Semana ${semanas.length + 1}`,
      montoMermaCentavos: 0,
      unidadesEntregadas: 0,
    });
    inicio = sumarDiasISO(fin, 1);
  }

  return semanas;
}

function resumirEntregas(
  pedidos: Array<{
    usuarioId: string;
    estado: string;
    fecha_entrega: Date | null;
    fechaCancelacion: Date | null;
    items: Array<{ cantidad: number; subtotal: { toString(): string } }>;
  }>,
  rango: DateRange,
): DeliverySummary {
  const resumen: DeliverySummary = {
    montoMermaCentavos: 0,
    unidades: 0,
    pedidosEntregados: 0,
    pedidosCanceladosSinRetiro: 0,
    clientesEntregados: new Map(),
  };

  for (const pedido of pedidos) {
    if (
      pedido.estado === 'ENTREGADO' &&
      pedido.fecha_entrega &&
      dentroDelRango(pedido.fecha_entrega, rango)
    ) {
      resumen.pedidosEntregados += 1;
      resumen.clientesEntregados.set(
        pedido.usuarioId,
        (resumen.clientesEntregados.get(pedido.usuarioId) ?? 0) + 1,
      );
      for (const item of pedido.items) {
        resumen.montoMermaCentavos += centavos(item.subtotal);
        resumen.unidades += item.cantidad;
      }
    } else if (
      pedido.estado === 'CANCELADO_POR_FALTA_RETIRO' &&
      pedido.fechaCancelacion &&
      dentroDelRango(pedido.fechaCancelacion, rango)
    ) {
      resumen.pedidosCanceladosSinRetiro += 1;
    }
  }

  return resumen;
}

@Injectable()
export class MerchantMetricsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(
    userId: string,
    query: MerchantMetricsQueryDto,
    now = new Date(),
  ) {
    if (Boolean(query.desde) !== Boolean(query.hasta)) {
      throw new BadRequestException(
        'Indicá las fechas desde y hasta para un período personalizado.',
      );
    }

    const hasta = query.hasta ?? fechaArgentinaISO(now);
    const desde = query.desde ?? sumarDiasISO(hasta, -29);
    if (desde > hasta) {
      throw new BadRequestException(
        'La fecha desde debe ser anterior o igual a la fecha hasta.',
      );
    }

    const rango = crearRango(desde, hasta);
    const duracionDias = diferenciaDias(desde, hasta) + 1;
    const anteriorHasta = sumarDiasISO(desde, -1);
    const anteriorDesde = sumarDiasISO(anteriorHasta, -(duracionDias - 1));
    const rangoAnterior = crearRango(anteriorDesde, anteriorHasta);

    const comercio = await this.prisma.comercio.findUnique({
      where: { userId },
      select: { idComercio: true },
    });
    if (!comercio) {
      throw new NotFoundException('No tenés un comercio asociado.');
    }

    const inicioConsulta = rangoAnterior.inicio;
    const [
      pagos,
      pedidos,
      auditoriasVencimiento,
    ] = await Promise.all([
      this.prisma.pago.findMany({
        where: {
          estado: 'PAGADO',
          paymentDate: {
            gte: rango.inicio,
            lt: rango.finExclusivo,
          },
          pedido: { is: { comercioId: comercio.idComercio } },
        },
        orderBy: [{ paymentDate: 'asc' }, { createdAt: 'asc' }],
        select: {
          pedidoId: true,
          montoTransaccion: true,
          paymentDate: true,
        },
      }),
      this.prisma.pedido.findMany({
        where: {
          comercioId: comercio.idComercio,
          OR: [
            {
              estado: 'ENTREGADO',
              fecha_entrega: {
                gte: inicioConsulta,
                lt: rango.finExclusivo,
              },
            },
            {
              estado: 'CANCELADO_POR_FALTA_RETIRO',
              fechaCancelacion: {
                gte: inicioConsulta,
                lt: rango.finExclusivo,
              },
            },
          ],
        },
        select: {
          usuarioId: true,
          estado: true,
          fecha_entrega: true,
          fechaCancelacion: true,
          items: {
            select: {
              cantidad: true,
              subtotal: true,
            },
          },
        },
      }),
      this.prisma.auditoriaVencimientoOferta.findMany({
        where: {
          comercioId: comercio.idComercio,
          ejecutadoEn: {
            gte: rango.inicio,
            lt: rango.finExclusivo,
          },
        },
        select: { unidadesSinVender: true },
      }),
    ]);

    const pagosUnicos = new Map<
      string,
      { montoCentavos: number; fecha: Date }
    >();
    for (const pago of pagos) {
      if (pago.paymentDate && !pagosUnicos.has(pago.pedidoId)) {
        pagosUnicos.set(pago.pedidoId, {
          montoCentavos: centavos(pago.montoTransaccion),
          fecha: pago.paymentDate,
        });
      }
    }

    const resumirPagos = (periodo: DateRange): MoneySummary => {
      let totalCentavos = 0;
      let pedidosPagados = 0;
      for (const pago of pagosUnicos.values()) {
        if (dentroDelRango(pago.fecha, periodo)) {
          totalCentavos += pago.montoCentavos;
          pedidosPagados += 1;
        }
      }
      return { centavos: totalCentavos, pedidos: pedidosPagados };
    };

    const pagosActuales = resumirPagos(rango);
    const entregasActuales = resumirEntregas(pedidos, rango);
    const entregasAnteriores = resumirEntregas(pedidos, rangoAnterior);

    const semanas = crearSemanas(rango);
    const inicioUtc = Date.parse(`${desde}T00:00:00.000Z`);
    for (const pedido of pedidos) {
      if (
        pedido.estado !== 'ENTREGADO' ||
        !pedido.fecha_entrega ||
        !dentroDelRango(pedido.fecha_entrega, rango)
      ) {
        continue;
      }

      const fechaEvento = fechaArgentinaISO(pedido.fecha_entrega);
      const numeroSemana = Math.floor(
        (Date.parse(`${fechaEvento}T00:00:00.000Z`) - inicioUtc) /
          (7 * 86_400_000),
      );
      const semana = semanas[numeroSemana];
      if (!semana) continue;

      for (const item of pedido.items) {
        semana.montoMermaCentavos += centavos(item.subtotal);
        semana.unidadesEntregadas += item.cantidad;
      }
    }

    const auditoriaCompleta =
      auditoriasVencimiento.length > 0 &&
      auditoriasVencimiento.every(
        (auditoria) => auditoria.unidadesSinVender !== null,
      );
    const unidadesSinVender = auditoriaCompleta
      ? auditoriasVencimiento.reduce(
          (total, auditoria) => total + (auditoria.unidadesSinVender ?? 0),
          0,
        )
      : null;
    const denominadorMerma =
      unidadesSinVender === null
        ? 0
        : entregasActuales.unidades + unidadesSinVender;
    const tasaMerma =
      denominadorMerma > 0
        ? (entregasActuales.unidades / denominadorMerma) * 100
        : null;
    const tasaEfectividad =
      entregasActuales.pedidosEntregados +
        entregasActuales.pedidosCanceladosSinRetiro >
      0
        ? (entregasActuales.pedidosEntregados /
            (entregasActuales.pedidosEntregados +
              entregasActuales.pedidosCanceladosSinRetiro)) *
          100
        : null;
    const clientesUnicos = entregasActuales.clientesEntregados.size;
    const clientesRecurrentes = [...entregasActuales.clientesEntregados.values()]
      .filter((pedidosCliente) => pedidosCliente >= 2).length;
    const porcentajeRecurrentes =
      clientesUnicos > 0 ? (clientesRecurrentes / clientesUnicos) * 100 : null;

    return {
      periodo: { desde, hasta },
      facturacion: {
        brutoPagado: aMonto(pagosActuales.centavos),
        pedidosPagados: pagosActuales.pedidos,
        ticketPromedio:
          pagosActuales.pedidos > 0
            ? aMonto(
                Math.round(pagosActuales.centavos / pagosActuales.pedidos),
              )
            : 0,
      },
      mermaEvitada: {
        montoBruto: aMonto(entregasActuales.montoMermaCentavos),
        unidadesEntregadas: entregasActuales.unidades,
        cambioPorcentual: calcularCambio(
          entregasActuales.montoMermaCentavos,
          entregasAnteriores.montoMermaCentavos,
        ),
        tasaPorcentual:
          tasaMerma === null ? null : Math.round(tasaMerma * 10) / 10,
        nivel:
          tasaMerma === null
            ? null
            : tasaMerma >= 80
              ? 'ALTA'
              : tasaMerma >= 50
                ? 'MEDIA'
                : 'BAJA',
        unidadesSinVender,
      },
      retiros: {
        efectividadPorcentual:
          tasaEfectividad === null
            ? null
            : Math.round(tasaEfectividad * 10) / 10,
        entregados: entregasActuales.pedidosEntregados,
        canceladosPorFaltaRetiro:
          entregasActuales.pedidosCanceladosSinRetiro,
      },
      clientes: {
        recurrentes: clientesRecurrentes,
        unicos: clientesUnicos,
        porcentajeRecurrentes:
          porcentajeRecurrentes === null
            ? null
            : Math.round(porcentajeRecurrentes * 10) / 10,
      },
      evolucionSemanal: semanas.map((semana) => ({
        inicio: semana.inicio,
        fin: semana.fin,
        label: semana.label,
        mermaBruta: aMonto(semana.montoMermaCentavos),
        unidadesEntregadas: semana.unidadesEntregadas,
      })),
    };
  }
}
