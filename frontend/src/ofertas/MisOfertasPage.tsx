import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Popover } from '@mantine/core';
import { useAuth } from '../auth/contexto';
import { api } from '../api';
import { resolverImagen } from '../comercios/api';
import { EditarOfertaModal } from './EditarOfertaModal';
import {
  OfferRequestError,
  requestOffers,
  type ManageableOfferStatus,
  type Offer,
  type OfferDashboardSummary,
  type OfferStatus,
  type OfferWithReservations,
} from './ofertasApi';

type OfferFilter = 'TODAS' | 'ACTIVO' | 'PAUSADO' | 'PROXIMAS_A_VENCER' | 'CON_UNIDADES_RESERVADAS' | 'VENCIDO_ELIMINADO' | 'ELIMINADO';
type SortKey = 'vencimiento' | 'precio_asc' | 'precio_desc' | 'stock_desc';

type CategoriaApi = {
  id: string;
  nombre: string;
  subcategorias: Array<{ id: string; nombre: string }>;
};

const statusLabels: Record<OfferStatus, string> = {
  ACTIVO: 'Activa',
  PAUSADO: 'Pausada',
  VENCIDO_ELIMINADO: 'Vencida',
  ELIMINADO: 'Dada de baja',
};

const statusTone: Record<OfferStatus, string> = {
  ACTIVO: 'mo-badge mo-badge--ok',
  PAUSADO: 'mo-badge mo-badge--muted',
  VENCIDO_ELIMINADO: 'mo-badge mo-badge--bad',
  ELIMINADO: 'mo-badge mo-badge--muted',
};

const filtros: Array<{ value: OfferFilter; label: string }> = [
  { value: 'TODAS', label: 'Todos' },
  { value: 'ACTIVO', label: 'Activos' },
  { value: 'PAUSADO', label: 'Pausados' },
  { value: 'PROXIMAS_A_VENCER', label: 'Próximos a vencer' },
  { value: 'CON_UNIDADES_RESERVADAS', label: 'Con unidades reservadas' },
  { value: 'VENCIDO_ELIMINADO', label: 'Vencidos' },
  { value: 'ELIMINADO', label: 'Dados de baja' },
];

const ORDENES: Array<{ value: SortKey; label: string }> = [
  { value: 'vencimiento', label: 'Vencimiento más cercano' },
  { value: 'precio_asc', label: 'Precio: menor a mayor' },
  { value: 'precio_desc', label: 'Precio: mayor a menor' },
  { value: 'stock_desc', label: 'Mayor stock' },
];

function soloFecha(iso: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(iso ?? '');
  return m ? m[1] : iso;
}

function formatDate(date: string): string {
  const base = soloFecha(date);
  const parts = base.split('-');
  if (parts.length !== 3) return date;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function hoyArgentina(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Argentina/Buenos_Aires',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const g = (t: string) => parts.find((x) => x.type === t)?.value ?? '';
    const y = g('year');
    const m = g('month');
    const d = g('day');
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback a fecha local
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sumarDias(iso: string, dias: number): string {
  const base = soloFecha(iso);
  const [y, m, d] = base.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + dias));
  if (Number.isNaN(dt.getTime())) return base;
  return dt.toISOString().slice(0, 10);
}

function diasHasta(fechaIso: string, hoy: string): number {
  const f = soloFecha(fechaIso);
  const h = soloFecha(hoy);
  const [y1, m1, d1] = h.split('-').map(Number);
  const [y2, m2, d2] = f.split('-').map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

function textoVencimiento(fechaIso: string, hoy: string): string {
  const diff = diasHasta(fechaIso, hoy);
  if (diff === 0) return 'Vence hoy';
  if (diff === 1) return 'Vence mañana';
  if (diff < 0) return `Venció hace ${Math.abs(diff)} día${Math.abs(diff) === 1 ? '' : 's'}`;
  return `En ${diff} días`;
}

function esProximaAVencer(offer: Offer, hoy: string): boolean {
  if (offer.estado !== 'ACTIVO' && offer.estado !== 'PAUSADO') return false;
  const fecha = soloFecha(offer.fechaVencimiento);
  const limite = sumarDias(hoy, 7);
  return fecha >= hoy && fecha <= limite;
}

function porcentajeOff(precioLista: string, precioPublico: string): number | null {
  const lista = Number(precioLista);
  const pub = Number(precioPublico);
  if (!Number.isFinite(lista) || !Number.isFinite(pub) || lista <= 0 || pub >= lista) return null;
  return Math.round(((lista - pub) / lista) * 100);
}

function money(value: string): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return `$${value}`;
  return `$${n.toLocaleString('es-AR', { maximumFractionDigits: 2 })}`;
}

type Opcion = { value: string; label: string };

function FiltroPopover({
  label,
  value,
  options,
  onChange,
  icon,
  testId,
}: {
  label: string;
  value: string;
  options: Opcion[];
  onChange: (v: string) => void;
  icon: 'categoria' | 'orden';
  testId?: string;
}) {
  const [opened, setOpened] = useState(false);
  const actual = options.find((o) => o.value === value);
  const texto = actual?.label ?? options[0]?.label ?? label;
  const activo = value !== options[0]?.value;

  return (
    <Popover opened={opened} onChange={setOpened} width={280} position="bottom-end" shadow="md" radius="md">
      <Popover.Target>
        <button
          type="button"
          className={`mo-filterbtn ${activo ? 'is-active' : ''}`}
          onClick={() => setOpened((v) => !v)}
          aria-haspopup="listbox"
          aria-expanded={opened}
          data-testid={testId}
        >
          {icon === 'categoria' ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 7h10M7 12h7M7 17h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M17 15l2 2 2-2M19 9v8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
          )}
          <span className="mo-filterbtn__label"><span className="mo-filterbtn__name">{label}:</span> <strong>{texto}</strong></span>
          <svg className="mo-filterbtn__chev" width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
        </button>
      </Popover.Target>
      <Popover.Dropdown className="mo-filterdrop">
        <div className="mo-filterdrop__head">{label}</div>
        <div className="mo-filterdrop__list" role="listbox" aria-label={label}>
          {options.map((opt) => {
            const selected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={selected}
                className={`mo-filterdrop__option ${selected ? 'is-selected' : ''}`}
                onClick={() => { onChange(opt.value); setOpened(false); }}
              >
                <span>{opt.label}</span>
                {selected && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12.5l4 4L19 7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>}
              </button>
            );
          })}
        </div>
      </Popover.Dropdown>
    </Popover>
  );
}

export function MisOfertasPage() {
  const { usuario, token } = useAuth();
  const [offers, setOffers] = useState<OfferWithReservations[]>([]);
  const [categorias, setCategorias] = useState<CategoriaApi[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingError, setLoadingError] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [reloadCount, setReloadCount] = useState(0);
  const [summary, setSummary] = useState<OfferDashboardSummary | null>(null);
  const [summaryError, setSummaryError] = useState('');
  const [filter, setFilter] = useState<OfferFilter>('TODAS');
  const [editingOffer, setEditingOffer] = useState<Offer | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [categoriaId, setCategoriaId] = useState('TODAS');
  const [orden, setOrden] = useState<SortKey>('vencimiento');
  const missingSession = usuario?.rol === 'COMERCIANTE' && !token;
  const hoy = hoyArgentina();

  function reloadOffers() {
    setLoading(true);
    setLoadingError('');
    setSummary(null);
    setSummaryError('');
    setReloadCount((count) => count + 1);
  }

  useEffect(() => {
    if (usuario?.rol !== 'COMERCIANTE' || !token) return;
    let active = true;
    void requestOffers<OfferWithReservations[]>('/offers', token)
      .then((result) => { if (active) setOffers(result); })
      .catch((error: unknown) => {
        if (active) setLoadingError(error instanceof Error ? error.message : 'No se pudieron cargar tus ofertas.');
      })
      .finally(() => { if (active) setLoading(false); });

    void requestOffers<OfferDashboardSummary>('/offers/dashboard-summary', token)
      .then((result) => { if (active) setSummary(result); })
      .catch((error: unknown) => {
        if (active) setSummaryError(error instanceof Error ? error.message : 'No se pudieron cargar las métricas del inventario.');
      });

    void api<CategoriaApi[]>('/categorias')
      .then((result) => { if (active) setCategorias(result); })
      .catch(() => { /* filtro opcional; no bloquea la pantalla */ });

    return () => { active = false; };
  }, [token, usuario?.rol, reloadCount]);

  const categoriasMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categorias) {
      map.set(c.id, c.nombre);
      for (const s of c.subcategorias ?? []) map.set(s.id, s.nombre);
    }
    return map;
  }, [categorias]);

  async function handleStatusChange(offer: Offer, estado: ManageableOfferStatus) {
    setSaveError('');
    setSuccessMessage('');
    if (!token) { setSaveError('Iniciá sesión para cambiar el estado de una oferta.'); return; }
    if (estado === 'ELIMINADO') {
      const confirmed = window.confirm(`¿Confirmás la baja de "${offer.titulo}"? La oferta se marcará como eliminada. Si tiene reservas pendientes, el sistema la pausará y no permitirá darla de baja.`);
      if (!confirmed) return;
    }
    setSavingId(offer.id);
    try {
      await requestOffers<Offer>(`/offers/${offer.id}/status`, token, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado }),
      });
      const messages: Record<ManageableOfferStatus, string> = {
        ACTIVO: 'Oferta reactivada correctamente.',
        PAUSADO: 'Oferta pausada correctamente.',
        ELIMINADO: 'Oferta dada de baja correctamente.',
      };
      setSuccessMessage(messages[estado]);
      reloadOffers();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'No se pudo cambiar el estado de la oferta.';
      if (estado === 'ELIMINADO' && error instanceof OfferRequestError && error.status === 409) reloadOffers();
      setSaveError(message);
    } finally {
      setSavingId(null);
    }
  }

  function countForFilter(value: OfferFilter): number {
    if (value === 'TODAS') return offers.length;
    if (value === 'PROXIMAS_A_VENCER') return offers.filter((o) => esProximaAVencer(o, hoy)).length;
    if (value === 'CON_UNIDADES_RESERVADAS') return offers.filter((o) => o.unidadesReservadas > 0).length;
    return offers.filter((o) => o.estado === value).length;
  }

  const filteredOffers = useMemo(() => {
    let list = offers.filter((offer) => {
      if (filter === 'PROXIMAS_A_VENCER' && !esProximaAVencer(offer, hoy)) return false;
      if (filter === 'CON_UNIDADES_RESERVADAS' && offer.unidadesReservadas <= 0) return false;
      if (
        filter !== 'TODAS' &&
        filter !== 'PROXIMAS_A_VENCER' &&
        filter !== 'CON_UNIDADES_RESERVADAS' &&
        offer.estado !== filter
      ) return false;
      if (categoriaId !== 'TODAS' && offer.categoriaId !== categoriaId) return false;
      const q = busqueda.trim().toLowerCase();
      if (q) {
        const nombreCat = (categoriasMap.get(offer.categoriaId) ?? '').toLowerCase();
        const hay = offer.titulo.toLowerCase().includes(q) || offer.descripcion.toLowerCase().includes(q) || nombreCat.includes(q);
        if (!hay) return false;
      }
      return true;
    });

    list = [...list].sort((a, b) => {
      if (orden === 'precio_asc') return Number(a.precioPublico) - Number(b.precioPublico);
      if (orden === 'precio_desc') return Number(b.precioPublico) - Number(a.precioPublico);
      if (orden === 'stock_desc') return b.stock - a.stock;
      return soloFecha(a.fechaVencimiento).localeCompare(soloFecha(b.fechaVencimiento));
    });
    return list;
  }, [offers, filter, categoriaId, busqueda, orden, hoy, categoriasMap]);

  const opcionesCategoria = useMemo(() => {
    const idsEnUso = new Set(offers.map((o) => o.categoriaId));
    const opts: Opcion[] = [{ value: 'TODAS', label: 'Todas' }];
    for (const c of categorias) {
      if (idsEnUso.has(c.id)) opts.push({ value: c.id, label: c.nombre });
      for (const s of c.subcategorias ?? []) {
        if (idsEnUso.has(s.id)) opts.push({ value: s.id, label: s.nombre });
      }
    }
    for (const id of idsEnUso) {
      if (!opts.some((o) => o.value === id)) opts.push({ value: id, label: 'Categoría' });
    }
    const [todas, ...rest] = opts;
    return [todas, ...rest.sort((a, b) => a.label.localeCompare(b.label, 'es'))];
  }, [offers, categorias]);

  const hayFiltrosActivos = filter !== 'TODAS' || categoriaId !== 'TODAS' || busqueda.trim().length > 0 || orden !== 'vencimiento';
  const nombreCategoriaActiva = opcionesCategoria.find((c) => c.value === categoriaId)?.label;

  function limpiarFiltros() {
    setFilter('TODAS');
    setBusqueda('');
    setCategoriaId('TODAS');
    setOrden('vencimiento');
  }

  if (usuario?.rol !== 'COMERCIANTE') {
    return (
      <main className="mo-page">
        <h1>Mis ofertas</h1>
        <p role="alert">Esta sección está disponible para comerciantes.</p>
      </main>
    );
  }

  return (
    <main className="mo-page">
      <header className="mo-hero">
        <div>
          <p className="mo-eyebrow">Gestión</p>
          <h1 className="mo-title">Mis ofertas</h1>
          <p className="mo-subtitle">Gestioná tus publicaciones, precios, stock y fechas de vencimiento de productos próximos a vencer.</p>
        </div>
        <Link className="mo-cta" to="/ofertas/nueva">+ Crear oferta</Link>
      </header>

      {missingSession && <p className="mo-feedback mo-feedback--error" role="alert">No se encontró una sesión válida. Iniciá sesión nuevamente.</p>}
      {loadingError && (
        <div className="mo-feedback mo-feedback--error" role="alert">
          <p>{loadingError}</p>
          {token && <button className="mo-chip" type="button" onClick={reloadOffers}>Reintentar</button>}
        </div>
      )}
      {saveError && <p className="mo-feedback mo-feedback--error" role="alert">{saveError}</p>}
      {successMessage && <p className="mo-feedback mo-feedback--ok" role="status">{successMessage}</p>}

      <section className="mo-section" aria-label="Resumen del inventario">
        <h2 className="mo-section__title">Resumen del inventario</h2>
        {summaryError && (
          <div className="mo-feedback mo-feedback--error" role="alert">
            <p>{summaryError}</p>
            {token && <button className="mo-chip" type="button" onClick={reloadOffers}>Reintentar métricas</button>}
          </div>
        )}
        {!summary && !summaryError && !missingSession && <p className="mo-muted" role="status">Cargando métricas del inventario…</p>}
        {summary && (
          <div className="mo-summary">
            {[
              { label: 'Total de ofertas', value: summary.total, dot: '' },
              { label: 'Activas', value: summary.activas, dot: 'green' },
              { label: 'Pausadas', value: summary.pausadas, dot: 'gray' },
              { label: 'Próximas a vencer (7 días)', value: summary.proximasAVencer, dot: 'amber' },
              { label: 'Vencidas', value: summary.vencidas, dot: 'red' },
              { label: 'Sin stock', value: summary.sinStock, dot: 'slate' },
              { label: 'Unidades reservadas', value: summary.unidadesReservadas, dot: 'blue' },
            ].map((m) => (
              <article key={m.label} className="mo-summary__card">
                <div className="mo-summary__label">{m.dot && <span className={`mo-dot mo-dot--${m.dot}`} aria-hidden="true" />}<span>{m.label}</span></div>
                <div className="mo-summary__value">{m.value}</div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="mo-section" aria-label="Listado de mis ofertas">
        <div className="mo-toolbar">
          <nav className="mo-tabs" aria-label="Filtrar ofertas por estado">
            {filtros.map(({ value, label }) => (
              <button key={value} type="button" className={`mo-tab ${filter === value ? 'is-active' : ''}`} aria-pressed={filter === value} onClick={() => setFilter(value)}>
                {label} <span className="mo-tab__count">({countForFilter(value)})</span>
              </button>
            ))}
          </nav>

          <div className="mo-controls">
            <label className="mo-search">
              <svg className="mo-search__icon" width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.8"/><path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
              <input className="mo-search__input" type="text" placeholder="Buscar oferta por nombre..." value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
            </label>
            <FiltroPopover label="Categoría" value={categoriaId} options={opcionesCategoria} onChange={setCategoriaId} icon="categoria" testId="filtro-categoria" />
            <FiltroPopover label="Ordenar por" value={orden} options={ORDENES} onChange={(v) => setOrden(v as SortKey)} icon="orden" testId="filtro-orden" />
          </div>
        </div>

        <div className="mo-listmeta">
          <p className="mo-listmeta__count" aria-live="polite">
            {loading ? 'Cargando ofertas…' : <>Mostrando <strong>{filteredOffers.length}</strong> {filteredOffers.length === 1 ? 'oferta' : 'ofertas'}{offers.length !== filteredOffers.length ? <> de <strong>{offers.length}</strong></> : null}</>}
          </p>
          {hayFiltrosActivos && (
            <div className="mo-activefilters">
              {filter !== 'TODAS' && <span className="mo-pill">{filter === 'CON_UNIDADES_RESERVADAS' ? 'Con unidades reservadas' : `Estado: ${filtros.find((f) => f.value === filter)?.label}`}<button type="button" className="mo-pill__x" aria-label={filter === 'CON_UNIDADES_RESERVADAS' ? 'Quitar filtro de unidades reservadas' : 'Quitar filtro de estado'} onClick={() => setFilter('TODAS')}>×</button></span>}
              {categoriaId !== 'TODAS' && <span className="mo-pill">Categoría: {nombreCategoriaActiva}<button type="button" className="mo-pill__x" aria-label="Quitar filtro de categoría" onClick={() => setCategoriaId('TODAS')}>×</button></span>}
              {busqueda.trim() && <span className="mo-pill">Búsqueda: “{busqueda.trim()}”<button type="button" className="mo-pill__x" aria-label="Quitar búsqueda" onClick={() => setBusqueda('')}>×</button></span>}
              {orden !== 'vencimiento' && <span className="mo-pill">Orden: {ORDENES.find((o) => o.value === orden)?.label}<button type="button" className="mo-pill__x" aria-label="Restablecer orden" onClick={() => setOrden('vencimiento')}>×</button></span>}
              <button type="button" className="mo-clear" onClick={limpiarFiltros}>Limpiar filtros</button>
            </div>
          )}
        </div>

        {loading && <p className="mo-muted" role="status">Cargando tus ofertas…</p>}

        {!loading && !loadingError && offers.length === 0 && (
          <div className="mo-empty">
            <h2>Todavía no publicaste ofertas</h2>
            <p>Creá tu primera publicación para empezar a gestionar tu inventario.</p>
            <Link className="mo-cta" to="/ofertas/nueva">Crear oferta</Link>
          </div>
        )}

        {!loading && !loadingError && offers.length > 0 && filteredOffers.length === 0 && (
          <div className="mo-empty">
            <h2>No hay ofertas para mostrar</h2>
            <p>Probá con otro filtro, categoría o búsqueda.</p>
            <button className="mo-chip" type="button" onClick={limpiarFiltros}>Limpiar filtros</button>
          </div>
        )}

        {filteredOffers.length > 0 && (
          <div className="mo-grid">
            {filteredOffers.map((offer) => {
              const isEditable = offer.estado === 'ACTIVO' || offer.estado === 'PAUSADO';
              const isSaving = savingId === offer.id;
              const off = porcentajeOff(offer.precioLista, offer.precioPublico);
              const catNombre = categoriasMap.get(offer.categoriaId);
              const venceTexto = textoVencimiento(offer.fechaVencimiento, hoy);
              const diff = diasHasta(offer.fechaVencimiento, hoy);
              const vencePronto = esProximaAVencer(offer, hoy);
              const venceUrgente =
                diff >= 0 &&
                diff <= 1 &&
                offer.estado !== 'VENCIDO_ELIMINADO' &&
                offer.estado !== 'ELIMINADO';
              const vencida = offer.estado === 'VENCIDO_ELIMINADO' || (diff < 0 && offer.estado !== 'ELIMINADO');
              const sinStock = offer.stock <= 0;

              return (
                <article key={offer.id} className={`mo-card ${venceUrgente ? 'is-urgent' : vencida ? 'is-expired' : ''}`}>
                  <div className="mo-card__media">
                    {resolverImagen(offer.imagen) ? (
                      <img src={resolverImagen(offer.imagen)!} alt={`Imagen de ${offer.titulo}`} loading="lazy" />
                    ) : (
                      <div className="mo-card__media-placeholder" aria-hidden="true">Sin imagen</div>
                    )}
                    {venceUrgente && <span className="mo-card__flag mo-card__flag--urgent">{diff === 0 ? 'Vence hoy' : 'Vence mañana'}</span>}
                    {sinStock && <span className="mo-card__flag mo-card__flag--stock">Sin stock</span>}
                  </div>
                  <div className="mo-card__body">
                    <div className="mo-card__top">
                      <span className="mo-cat">{catNombre ?? 'Oferta'}</span>
                      <span className={statusTone[offer.estado]}>{statusLabels[offer.estado]}</span>
                    </div>
                    <h3 className="mo-card__title">{offer.titulo}</h3>
                    <p className={`mo-card__vence ${vencida ? 'is-bad' : venceUrgente ? 'is-urgent' : vencePronto ? 'is-warn' : ''}`}>
                      Vencimiento: {formatDate(offer.fechaVencimiento)} <span className="mo-card__vence-rel">({venceTexto})</span>
                    </p>

                    <div className="mo-card__prices">
                      <div className="mo-card__price">
                        <span className="mo-card__price-label">Precio de lista</span>
                        <span className="mo-card__price-value mo-card__price-value--list">{money(offer.precioLista)}</span>
                      </div>
                      <div className="mo-card__price">
                        <span className="mo-card__price-label">Precio Menorcost</span>
                        <span className="mo-card__price-main">
                          <span className="mo-card__price-value mo-card__price-value--main">{money(offer.precioPublico)}</span>
                          {off !== null && <span className="mo-off">{off}% OFF</span>}
                        </span>
                      </div>
                    </div>

                    <p className={`mo-card__stock ${sinStock ? 'is-empty' : ''}`}>Stock: <strong>{offer.stock} {offer.stock === 1 ? 'unidad' : 'unidades'}</strong></p>

                    {isEditable ? (
                      <div className="mo-card__actions" aria-label={`Acciones para ${offer.titulo}`}>
                        <button className="mo-btn mo-btn--ghost" type="button" disabled={isSaving} onClick={() => { setSaveError(''); setSuccessMessage(''); setEditingOffer(offer); }}>
                          Editar
                        </button>
                        {offer.estado === 'ACTIVO' && (
                          <button className="mo-btn mo-btn--ghost" type="button" disabled={isSaving} onClick={() => void handleStatusChange(offer, 'PAUSADO')}>
                            {isSaving ? 'Procesando…' : 'Pausar'}
                          </button>
                        )}
                        {offer.estado === 'PAUSADO' && (
                          <button className="mo-btn mo-btn--ghost" type="button" disabled={isSaving} onClick={() => void handleStatusChange(offer, 'ACTIVO')}>
                            {isSaving ? 'Procesando…' : 'Reactivar'}
                          </button>
                        )}
                        <button className="mo-btn mo-btn--danger" type="button" disabled={isSaving} onClick={() => void handleStatusChange(offer, 'ELIMINADO')}>
                          {isSaving ? 'Procesando…' : 'Dar de baja'}
                        </button>
                      </div>
                    ) : (
                      <p className="mo-card__readonly">Esta oferta ya no puede modificarse.</p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {editingOffer && (
        <EditarOfertaModal
          key={editingOffer.id}
          offer={editingOffer}
          opened
          token={token ?? ''}
          onClose={() => setEditingOffer(null)}
          onSaved={() => {
            setEditingOffer(null);
            setSaveError('');
            setSuccessMessage('Oferta actualizada correctamente.');
            reloadOffers();
          }}
        />
      )}
    </main>
  );
}
