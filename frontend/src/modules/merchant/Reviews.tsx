import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Center, Loader, Select, Text, TextInput } from '@mantine/core';
import {
  merchantMetricsApi,
  reputacionApi,
  type MerchantMetrics,
  type ReputacionComercio,
} from '../../api';
import { useAuth } from '../../auth/contexto';
import { Card } from '../../components/ui/Card';

type DateRange = { desde: string; hasta: string };

const STAR_COLOR = '#f2b84b';
const EMPTY_STAR_COLOR = '#d6dbe3';
const money = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
});
const compactMoney = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  notation: 'compact',
  maximumFractionDigits: 1,
});

function fechaLocal(fecha: Date): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Ushuaia',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(fecha);
  const valor = (tipo: string) =>
    partes.find((parte) => parte.type === tipo)?.value ?? '';
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
}

function ultimosTreintaDias(): DateRange {
  const hasta = new Date();
  const desde = new Date(hasta);
  desde.setDate(desde.getDate() - 29);
  return { desde: fechaLocal(desde), hasta: fechaLocal(hasta) };
}

function fechaVisible(valor: string): string {
  const fecha = new Date(`${valor}T00:00:00`);
  if (Number.isNaN(fecha.getTime())) return valor;
  return fecha.toLocaleDateString('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatoPuntaje(valor: number): string {
  return valor.toLocaleString('es-AR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function formatoRelativo(iso: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return '';
  const dias = Math.floor((Date.now() - fecha.getTime()) / 86_400_000);
  if (dias <= 0) return 'Hoy';
  if (dias === 1) return 'Hace 1 día';
  if (dias < 7) return `Hace ${dias} días`;
  return fecha.toLocaleDateString('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function iniciales(nombre: string): string {
  return nombre
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0].toLocaleUpperCase('es-AR'))
    .join('');
}

function cambioTexto(cambio: number | null): string {
  if (cambio === null) return 'Sin período anterior comparable';
  const signo = cambio > 0 ? '+' : '';
  return `${signo}${cambio.toLocaleString('es-AR', {
    maximumFractionDigits: 1,
  })}% vs período anterior`;
}

function descargarCsv(
  metrics: MerchantMetrics,
  reputacion: ReputacionComercio | null,
): void {
  const filas: Array<Array<string | number>> = [
    ['Métricas y reputación Menorcost'],
    ['Desde', metrics.periodo.desde],
    ['Hasta', metrics.periodo.hasta],
    [],
    ['Indicador', 'Valor'],
    ['Facturación bruta pagada', metrics.facturacion.brutoPagado],
    ['Pedidos pagados', metrics.facturacion.pedidosPagados],
    ['Ticket promedio', metrics.facturacion.ticketPromedio],
    ['Merma evitada (valor cobrado)', metrics.mermaEvitada.montoBruto],
    ['Unidades entregadas', metrics.mermaEvitada.unidadesEntregadas],
    ['Tasa de merma evitada (%)', metrics.mermaEvitada.tasaPorcentual ?? 'Sin datos'],
    ['Unidades sin vender al vencimiento', metrics.mermaEvitada.unidadesSinVender ?? 'Sin datos'],
    ['Efectividad de retiro (%)', metrics.retiros.efectividadPorcentual ?? 'Sin datos'],
    ['Pedidos entregados', metrics.retiros.entregados],
    ['Cancelados por falta de retiro', metrics.retiros.canceladosPorFaltaRetiro],
    ['Clientes recurrentes (%)', metrics.clientes.porcentajeRecurrentes ?? 'Sin datos'],
    ['Clientes recurrentes', metrics.clientes.recurrentes],
    ['Clientes únicos', metrics.clientes.unicos],
    [],
    ['Evolución semanal'],
    ['Semana', 'Desde', 'Hasta', 'Merma evitada (ARS)', 'Unidades entregadas'],
    ...metrics.evolucionSemanal.map((semana) => [
      semana.label,
      semana.inicio,
      semana.fin,
      semana.mermaBruta,
      semana.unidadesEntregadas,
    ]),
    [],
    ['Distribución histórica de reputación'],
    ['Puntaje', 'Cantidad'],
    ...[5, 4, 3, 2, 1].map((puntaje) => [
      `${puntaje} estrellas`,
      reputacion?.distribucion[String(puntaje)] ?? 0,
    ]),
  ];

  const contenido = filas
    .map((fila) =>
      fila
        .map((valor) => {
          const texto =
            typeof valor === 'number'
              ? valor.toString().replace('.', ',')
              : valor;
          return `"${String(texto).replace(/"/g, '""')}"`;
        })
        .join(';'),
    )
    .join('\r\n');
  const blob = new Blob([`\uFEFF${contenido}`], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `metricas-menorcost-${metrics.periodo.desde}-${metrics.periodo.hasta}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Stars({ puntaje, size = 14 }: { puntaje: number; size?: number }) {
  return (
    <span className="metrics-stars" aria-label={`${puntaje} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((estrella) => (
        <span
          key={estrella}
          aria-hidden="true"
          style={{
            color: estrella <= puntaje ? STAR_COLOR : EMPTY_STAR_COLOR,
            fontSize: size,
          }}
        >
          ★
        </span>
      ))}
    </span>
  );
}

function ReputacionDistribucion({
  data,
}: {
  data: ReputacionComercio;
}) {
  return (
    <div className="metrics-rating-bars">
      {[5, 4, 3, 2, 1].map((puntaje) => {
        const cantidad = data.distribucion[String(puntaje)] ?? 0;
        const porcentaje =
          data.totalResenas > 0 ? (cantidad / data.totalResenas) * 100 : 0;
        return (
          <div className="metrics-rating-row" key={puntaje}>
            <span className="metrics-rating-row__score">{puntaje} ★</span>
            <div
              className="metrics-rating-row__track"
              role="progressbar"
              aria-label={`${puntaje} estrellas`}
              aria-valuenow={Math.round(porcentaje)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span style={{ width: `${porcentaje}%` }} />
            </div>
            <span className="metrics-rating-row__count">
              {cantidad} ({Math.round(porcentaje)}%)
            </span>
          </div>
        );
      })}
    </div>
  );
}

function EvolucionSemanal({ data }: { data: MerchantMetrics['evolucionSemanal'] }) {
  const width = 760;
  const height = 190;
  const margin = { top: 16, right: 42, bottom: 34, left: 44 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const maxMoney = Math.max(...data.map((semana) => semana.mermaBruta), 1);
  const maxUnits = Math.max(
    ...data.map((semana) => semana.unidadesEntregadas),
    1,
  );
  const points = data.map((semana, index) => {
    const x =
      margin.left +
      (data.length <= 1 ? plotWidth / 2 : (index / (data.length - 1)) * plotWidth);
    return {
      ...semana,
      x,
      yMoney:
        margin.top + plotHeight - (semana.mermaBruta / maxMoney) * plotHeight,
      yUnits:
        margin.top +
        plotHeight -
        (semana.unidadesEntregadas / maxUnits) * plotHeight,
    };
  });
  const crearCurva = (serie: 'yMoney' | 'yUnits') => {
    if (points.length === 0) return '';
    const primero = points[0];
    let path = `M ${primero.x} ${primero[serie]}`;

    for (let index = 0; index < points.length - 1; index += 1) {
      const actual = points[index];
      const siguiente = points[index + 1];
      const anterior = points[Math.max(0, index - 1)];
      const posterior = points[Math.min(points.length - 1, index + 2)];
      const control1X = actual.x + (siguiente.x - anterior.x) / 6;
      const control1Y =
        actual[serie] + (siguiente[serie] - anterior[serie]) / 6;
      const control2X = siguiente.x - (posterior.x - actual.x) / 6;
      const control2Y =
        siguiente[serie] - (posterior[serie] - actual[serie]) / 6;
      path += ` C ${control1X} ${control1Y}, ${control2X} ${control2Y}, ${siguiente.x} ${siguiente[serie]}`;
    }

    return path;
  };
  const moneyPath = crearCurva('yMoney');
  const unitsPath = crearCurva('yUnits');

  return (
    <div className="metrics-chart">
      {points.length === 0 ? (
        <Center py="xl">
          <Text c="dimmed">No hay entregas registradas en este período.</Text>
        </Center>
      ) : (
        <>
          <div className="metrics-chart__plot">
            <span className="metrics-chart__axis-label metrics-chart__axis-label--left">
              {compactMoney.format(maxMoney)}
            </span>
            <span className="metrics-chart__axis-label metrics-chart__axis-label--right">
              {maxUnits} u.
            </span>
            <svg
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label="Evolución semanal del valor de merma evitada y unidades entregadas"
              preserveAspectRatio="none"
            >
              {[0, 1, 2].map((linea) => {
                const y = margin.top + (plotHeight / 2) * linea;
                return (
                  <line
                    key={linea}
                    x1={margin.left}
                    x2={width - margin.right}
                    y1={y}
                    y2={y}
                    className="metrics-chart__gridline"
                  />
                );
              })}
              {points.length > 1 && (
                <>
                  <path
                    d={unitsPath}
                    className="metrics-chart__line metrics-chart__line--units"
                  />
                  <path
                    d={moneyPath}
                    className="metrics-chart__line metrics-chart__line--money"
                  />
                </>
              )}
              {points.map((point) => (
                <g key={point.label}>
                  <rect
                    x={point.x - 4}
                    y={point.yUnits - 4}
                    width="8"
                    height="8"
                    transform={`rotate(45 ${point.x} ${point.yUnits})`}
                    className="metrics-chart__point metrics-chart__point--units"
                  >
                    <title>
                      {point.label}: {point.unidadesEntregadas} unidades
                    </title>
                  </rect>
                  <circle
                    cx={point.x}
                    cy={point.yMoney}
                    r="3.5"
                    className="metrics-chart__point metrics-chart__point--money"
                  >
                    <title>
                      {point.label}: {money.format(point.mermaBruta)}
                    </title>
                  </circle>
                  <text
                    x={point.x}
                    y={height - 8}
                    textAnchor="middle"
                    className="metrics-chart__week-label"
                  >
                    {point.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
          <div className="metrics-chart__legend">
            <span>
              <i className="metrics-chart__legend-dot metrics-chart__legend-dot--money" />
              Merma evitada (ARS)
            </span>
            <span>
              <i className="metrics-chart__legend-dot metrics-chart__legend-dot--units" />
              Unidades entregadas
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function ResenaItem({
  resena,
}: {
  resena: ReputacionComercio['resenas'][number];
}) {
  return (
    <article className="metrics-review">
      <div className="metrics-review__avatar" aria-hidden="true">
        {iniciales(resena.clienteNombre) || 'C'}
      </div>
      <div className="metrics-review__body">
        <div className="metrics-review__heading">
          <div className="metrics-review__identity">
            <strong>{resena.clienteNombre}</strong>
            <Stars puntaje={resena.puntaje} />
            <span className="metrics-review__date">
              {formatoRelativo(resena.fecha)}
            </span>
          </div>
          <span className="metrics-review__verified">
            <span aria-hidden="true">✓</span> Verificado
          </span>
        </div>
        {resena.comentario && <p>{resena.comentario}</p>}
      </div>
    </article>
  );
}

function TarjetaMetrica({
  titulo,
  valor,
  detalle,
  acento,
  etiqueta,
}: {
  titulo: string;
  valor: string;
  detalle: string;
  acento: 'gold' | 'green' | 'blue' | 'mint';
  etiqueta?: string;
}) {
  return (
    <Card className={`metrics-kpi metrics-kpi--${acento}`}>
      <h2>{titulo}</h2>
      <strong className="metrics-kpi__value">{valor}</strong>
      <p>{detalle}</p>
      {etiqueta && <span className="metrics-kpi__badge">{etiqueta}</span>}
    </Card>
  );
}

export function Reviews() {
  const { token } = useAuth();
  const [tipoPeriodo, setTipoPeriodo] = useState('30');
  const [rangoBorrador, setRangoBorrador] = useState(ultimosTreintaDias);
  const [rango, setRango] = useState(ultimosTreintaDias);
  const [versionConsultaMetrics, setVersionConsultaMetrics] = useState(0);
  const [errorRango, setErrorRango] = useState('');
  const [metrics, setMetrics] = useState<MerchantMetrics | null>(null);
  const [cargandoMetrics, setCargandoMetrics] = useState(true);
  const [errorMetrics, setErrorMetrics] = useState('');
  const [reputacion, setReputacion] = useState<ReputacionComercio | null>(null);
  const [cargandoReputacion, setCargandoReputacion] = useState(true);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [errorReputacion, setErrorReputacion] = useState('');

  useEffect(() => {
    if (!token) return;

    let activa = true;
    merchantMetricsApi
      .obtenerResumen(token, rango.desde, rango.hasta)
      .then((resultado) => {
        if (activa) setMetrics(resultado);
      })
      .catch((error: unknown) => {
        if (activa) {
          setErrorMetrics(
            error instanceof Error
              ? error.message
              : 'No se pudieron cargar las métricas.',
          );
        }
      })
      .finally(() => {
        if (activa) setCargandoMetrics(false);
      });

    return () => {
      activa = false;
    };
  }, [token, rango.desde, rango.hasta, versionConsultaMetrics]);

  useEffect(() => {
    if (!token) return;

    let activa = true;
    reputacionApi
      .obtenerMiReputacion(token, { limit: 10 })
      .then((resultado) => {
        if (activa) setReputacion(resultado);
      })
      .catch((error: unknown) => {
        if (activa) {
          setErrorReputacion(
            error instanceof Error
              ? error.message
              : 'No se pudo cargar la reputación.',
          );
        }
      })
      .finally(() => {
        if (activa) setCargandoReputacion(false);
      });

    return () => {
      activa = false;
    };
  }, [token]);

  const cargarMas = useCallback(async () => {
    if (!token || !reputacion?.paginacion.nextCursor) return;
    setCargandoMas(true);
    setErrorReputacion('');
    try {
      const resultado = await reputacionApi.obtenerMiReputacion(token, {
        limit: 10,
        cursor: reputacion.paginacion.nextCursor,
      });
      setReputacion((actual) =>
        actual
          ? {
              ...resultado,
              resenas: [...actual.resenas, ...resultado.resenas],
            }
          : resultado,
      );
    } catch (error: unknown) {
      setErrorReputacion(
        error instanceof Error ? error.message : 'No se pudieron cargar más reseñas.',
      );
    } finally {
      setCargandoMas(false);
    }
  }, [token, reputacion]);

  const rangoVisible = useMemo(
    () => `${fechaVisible(rango.desde)} - ${fechaVisible(rango.hasta)}`,
    [rango.desde, rango.hasta],
  );

  function actualizarRango(nuevoRango: DateRange) {
    if (
      nuevoRango.desde === rango.desde &&
      nuevoRango.hasta === rango.hasta
    ) {
      if (metrics || cargandoMetrics) return;
      setCargandoMetrics(true);
      setErrorMetrics('');
      setVersionConsultaMetrics((version) => version + 1);
      return;
    }
    setCargandoMetrics(true);
    setErrorMetrics('');
    setMetrics(null);
    setRango(nuevoRango);
  }

  function cambiarTipoPeriodo(valor: string | null) {
    if (!valor) return;
    setTipoPeriodo(valor);
    setErrorRango('');
    if (valor === '30') {
      const nuevoRango = ultimosTreintaDias();
      setRangoBorrador(nuevoRango);
      actualizarRango(nuevoRango);
    } else {
      setRangoBorrador(rango);
    }
  }

  function aplicarRangoPersonalizado() {
    if (!rangoBorrador.desde || !rangoBorrador.hasta) {
      setErrorRango('Seleccioná las dos fechas del período.');
      return;
    }
    if (rangoBorrador.desde > rangoBorrador.hasta) {
      setErrorRango('La fecha inicial debe ser anterior a la fecha final.');
      return;
    }
    setErrorRango('');
    actualizarRango(rangoBorrador);
  }

  if (!token) {
    return (
      <main className="merchant-content metrics-page">
        <p className="metrics-page__error" role="alert">
          No hay una sesión activa. Iniciá sesión nuevamente.
        </p>
      </main>
    );
  }

  const merma = metrics?.mermaEvitada;
  const nivelMerma =
    merma?.nivel === 'ALTA'
      ? 'Alta'
      : merma?.nivel === 'MEDIA'
        ? 'Media'
        : merma?.nivel === 'BAJA'
          ? 'Baja'
          : null;

  return (
    <main className="merchant-content metrics-page">
      <header className="metrics-page__header">
        <div>
          <h1>Métricas y Reputación</h1>
          <p>
            Monitoreá el rendimiento de tu negocio, la merma evitada,
            efectividad de retiros y opiniones de clientes.
          </p>
        </div>
        <div className="metrics-page__tools">
          <div className="metrics-page__period-control">
            <Select
              aria-label="Período de métricas"
              value={tipoPeriodo}
              onChange={cambiarTipoPeriodo}
              data={[
                { value: '30', label: `Últimos 30 días (${rangoVisible})` },
                { value: 'custom', label: 'Rango personalizado' },
              ]}
              allowDeselect={false}
              searchable={false}
            />
            {tipoPeriodo === 'custom' && (
              <div className="metrics-page__custom-range">
                <TextInput
                  type="date"
                  aria-label="Fecha desde"
                  value={rangoBorrador.desde}
                  onChange={(event) => {
                    const desde = event.currentTarget.value;
                    setRangoBorrador((actual) => ({
                      ...actual,
                      desde,
                    }));
                  }}
                />
                <span>a</span>
                <TextInput
                  type="date"
                  aria-label="Fecha hasta"
                  value={rangoBorrador.hasta}
                  onChange={(event) => {
                    const hasta = event.currentTarget.value;
                    setRangoBorrador((actual) => ({
                      ...actual,
                      hasta,
                    }));
                  }}
                />
                <Button size="compact-sm" onClick={aplicarRangoPersonalizado}>
                  Aplicar
                </Button>
              </div>
            )}
            {errorRango && (
              <span className="metrics-page__range-error" role="alert">
                {errorRango}
              </span>
            )}
          </div>
          <div className="metrics-page__export-actions">
            <Button
              type="button"
              variant="default"
              onClick={() => window.print()}
            >
              Exportar PDF
            </Button>
            <Button
              type="button"
              variant="default"
              disabled={!metrics}
              onClick={() => {
                if (metrics) descargarCsv(metrics, reputacion);
              }}
            >
              Exportar CSV
            </Button>
          </div>
        </div>
      </header>

      {errorMetrics && (
        <p className="metrics-page__error" role="alert">
          {errorMetrics}
        </p>
      )}

      <section className="metrics-page__kpis" aria-label="Indicadores principales">
        {cargandoMetrics || cargandoReputacion ? (
          <div className="metrics-page__loading">
            <Loader color="brand" size="sm" />
          </div>
        ) : (
          <>
            <TarjetaMetrica
              titulo="Reputación general"
              valor={
                reputacion && reputacion.totalResenas > 0
                  ? `★ ${formatoPuntaje(reputacion.promedio)}`
                  : '—'
              }
              detalle={
                reputacion
                  ? `${reputacion.totalResenas} reseñas verificadas · pedidos entregados`
                  : 'Reputación no disponible'
              }
              acento="gold"
              etiqueta="Histórico"
            />
            <TarjetaMetrica
              titulo="Merma evitada"
              valor={merma ? money.format(merma.montoBruto) : '—'}
              detalle={`${merma?.unidadesEntregadas ?? 0} unidades entregadas`}
              acento="green"
              etiqueta={merma ? cambioTexto(merma.cambioPorcentual) : undefined}
            />
            <TarjetaMetrica
              titulo="Total facturado"
              valor={
                metrics ? money.format(metrics.facturacion.brutoPagado) : '—'
              }
              detalle={`${metrics?.facturacion.pedidosPagados ?? 0} pedidos pagados`}
              acento="blue"
              etiqueta={
                metrics
                  ? `Ticket promedio: ${money.format(metrics.facturacion.ticketPromedio)}`
                  : undefined
              }
            />
            <TarjetaMetrica
              titulo="Efectividad de retiro"
              valor={
                metrics?.retiros.efectividadPorcentual == null
                  ? '—'
                  : `${formatoPuntaje(metrics.retiros.efectividadPorcentual)}%`
              }
              detalle={`${metrics?.retiros.entregados ?? 0} entregados vs ${metrics?.retiros.canceladosPorFaltaRetiro ?? 0} cancelados por falta de retiro`}
              acento="mint"
              etiqueta={
                metrics && metrics.retiros.entregados + metrics.retiros.canceladosPorFaltaRetiro === 0
                  ? 'Sin pedidos en el período'
                  : undefined
              }
            />
          </>
        )}
      </section>

      <div className="metrics-page__grid">
        <div className="metrics-page__primary">
          <Card className="metrics-panel metrics-panel--chart">
            <div className="metrics-panel__heading">
              <div>
                <h2>Evolución de ventas y recuperación de merma</h2>
                <p>Valor cobrado y unidades entregadas durante el período.</p>
              </div>
              <div className="metrics-chart__summary">
                <div>
                  <span>Merma recuperada</span>
                  <strong>
                    {metrics ? money.format(metrics.mermaEvitada.montoBruto) : '—'}
                  </strong>
                </div>
                <div>
                  <span>Unidades entregadas</span>
                  <strong>{metrics?.mermaEvitada.unidadesEntregadas ?? '—'}</strong>
                </div>
              </div>
            </div>
            {cargandoMetrics ? (
              <Center mih={190}>
                <Loader color="brand" size="sm" />
              </Center>
            ) : metrics ? (
              <EvolucionSemanal data={metrics.evolucionSemanal} />
            ) : (
              <p className="metrics-page__empty">No hay datos de métricas.</p>
            )}
          </Card>

          <Card className="metrics-panel metrics-panel--reviews">
            <div className="metrics-panel__heading">
              <div>
                <h2>Reseñas de clientes</h2>
                <p>
                  {reputacion?.totalResenas ?? 0} opiniones verificadas ·
                  únicamente pedidos entregados
                </p>
              </div>
              {reputacion?.paginacion.hasMore && (
                <Button
                  variant="subtle"
                  size="compact-sm"
                  loading={cargandoMas}
                  disabled={cargandoMas}
                  onClick={() => void cargarMas()}
                >
                  Ver más
                </Button>
              )}
            </div>
            {errorReputacion && (
              <p className="metrics-page__error" role="alert">
                {errorReputacion}
              </p>
            )}
            {cargandoReputacion ? (
              <Center mih={160}>
                <Loader color="brand" size="sm" />
              </Center>
            ) : !reputacion?.resenas.length ? (
              <p className="metrics-page__empty">
                Este comercio aún no tiene reseñas.
              </p>
            ) : (
              <div className="metrics-reviews-list">
                {reputacion.resenas.map((resena) => (
                  <ResenaItem key={resena.id} resena={resena} />
                ))}
              </div>
            )}
          </Card>
        </div>

        <aside className="metrics-page__aside">
          <Card className="metrics-panel metrics-panel--reputation">
            <div className="metrics-panel__heading">
              <h2>Reputación</h2>
              <span className="metrics-panel__heading-star" aria-hidden="true">
                ★
              </span>
            </div>
            {cargandoReputacion ? (
              <Center mih={160}>
                <Loader color="brand" size="sm" />
              </Center>
            ) : reputacion ? (
              <>
                <div className="metrics-reputation-summary">
                  <strong>★ {formatoPuntaje(reputacion.promedio)}</strong>
                  <span>{reputacion.totalResenas} opiniones verificadas</span>
                </div>
                <ReputacionDistribucion data={reputacion} />
                <p className="metrics-panel__footnote">
                  Solo los clientes con retiro confirmado pueden calificar.
                </p>
              </>
            ) : (
              <p className="metrics-page__empty">
                No se pudo cargar la reputación.
              </p>
            )}
          </Card>

          <Card className="metrics-panel metrics-panel--loyalty">
            <div className="metrics-panel__heading">
              <div>
                <h2>Clientes recurrentes</h2>
                <p>Clientes con 2 o más pedidos entregados en el período.</p>
              </div>
            </div>
            {cargandoMetrics ? (
              <Center mih={110}>
                <Loader color="brand" size="sm" />
              </Center>
            ) : metrics ? (
              <>
                <div className="metrics-loyalty-summary">
                  <strong>
                    {metrics.clientes.porcentajeRecurrentes === null
                      ? '—'
                      : `${formatoPuntaje(metrics.clientes.porcentajeRecurrentes)}%`}
                  </strong>
                  <span>
                    {metrics.clientes.recurrentes} de {metrics.clientes.unicos}{' '}
                    clientes
                  </span>
                </div>
                <div
                  className="metrics-loyalty-bar"
                  role="progressbar"
                  aria-label="Porcentaje de clientes recurrentes"
                  aria-valuenow={metrics.clientes.porcentajeRecurrentes ?? 0}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <span
                    style={{
                      width: `${metrics.clientes.porcentajeRecurrentes ?? 0}%`,
                    }}
                  />
                </div>
              </>
            ) : (
              <p className="metrics-page__empty">No hay datos disponibles.</p>
            )}
          </Card>

          <Card className="metrics-panel metrics-panel--waste-rate">
            <div className="metrics-panel__heading">
              <div>
                <h2>Tasa de merma evitada</h2>
                <p>Unidades entregadas sobre unidades rescatadas y sobrantes.</p>
              </div>
            </div>
            {cargandoMetrics ? (
              <Center mih={84}>
                <Loader color="brand" size="sm" />
              </Center>
            ) : merma?.tasaPorcentual !== null && merma?.tasaPorcentual !== undefined ? (
              <div className="metrics-waste-rate">
                <strong>{formatoPuntaje(merma.tasaPorcentual)}%</strong>
                <span
                  className={`metrics-waste-rate__level ${
                    merma.nivel ? `is-${merma.nivel.toLowerCase()}` : ''
                  }`}
                >
                  {nivelMerma}
                </span>
                <p>
                  {merma.unidadesEntregadas} rescatadas ·{' '}
                  {merma.unidadesSinVender ?? 0} sin vender al vencimiento
                </p>
              </div>
            ) : (
              <p className="metrics-page__empty">
                El porcentaje estará disponible cuando se registren vencimientos
                con stock sobrante.
              </p>
            )}
          </Card>
        </aside>
      </div>
    </main>
  );
}
