import { MantineProvider } from '@mantine/core';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { MisOfertasPage } from './MisOfertasPage';

const mocks = vi.hoisted(() => ({
  requestOffers: vi.fn(),
  api: vi.fn(),
}));

vi.mock('./ofertasApi', async () => {
  const actual = await vi.importActual<typeof import('./ofertasApi')>('./ofertasApi');
  return { ...actual, requestOffers: mocks.requestOffers };
});

vi.mock('../api', () => ({
  api: mocks.api,
}));

vi.mock('../auth/contexto', () => ({
  useAuth: () => ({ usuario: { rol: 'COMERCIANTE' }, token: 'token' }),
}));

const hoy = (() => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Ushuaia', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? '';
  return `${p('year')}-${p('month')}-${p('day')}`;
})();
const sum = (iso: string, d: number) => { const [y,m,dd]=iso.split('-').map(Number); return new Date(Date.UTC(y,m-1,dd+d)).toISOString().slice(0,10); };

const offers = [
  { id: 'o1', comercioId: 'c1', categoriaId: 'cat-lacteos', titulo: 'Leche Entera 1L', descripcion: 'desc', fechaVencimiento: sum(hoy, 3), stock: 18, precioLista: '1800', precioBaseNeto: '900', precioPublico: '1100', comisionMenorcostTasaAplicada: '0.1', tasaMpEstimadaAplicada: '0.05', imagen: '/uploads/leche.jpg', estado: 'ACTIVO', unidadesReservadas: 2 },
  { id: 'o2', comercioId: 'c1', categoriaId: 'cat-pan', titulo: 'Pan Lactal', descripcion: 'desc', fechaVencimiento: sum(hoy, 20), stock: 5, precioLista: '2200', precioBaseNeto: '900', precioPublico: '1100', comisionMenorcostTasaAplicada: '0.1', tasaMpEstimadaAplicada: '0.05', imagen: '/uploads/pan.jpg', estado: 'PAUSADO', unidadesReservadas: 0 },
  { id: 'o3', comercioId: 'c1', categoriaId: 'cat-lacteos', titulo: 'Yogur Vencido', descripcion: 'desc', fechaVencimiento: sum(hoy, -2), stock: 0, precioLista: '1000', precioBaseNeto: '500', precioPublico: '700', comisionMenorcostTasaAplicada: '0.1', tasaMpEstimadaAplicada: '0.05', imagen: '/uploads/yogur.jpg', estado: 'VENCIDO_ELIMINADO', unidadesReservadas: 0 },
  { id: 'o4', comercioId: 'c1', categoriaId: 'cat-lacteos', titulo: 'Oferta urgente', descripcion: 'desc', fechaVencimiento: sum(hoy, 1), stock: 0, precioLista: '1200', precioBaseNeto: '500', precioPublico: '800', comisionMenorcostTasaAplicada: '0.1', tasaMpEstimadaAplicada: '0.05', imagen: '/uploads/urgente.jpg', estado: 'ACTIVO', unidadesReservadas: 1 },
];

function renderPage() {
  return render(
    <MantineProvider>
      <MemoryRouter>
        <MisOfertasPage />
      </MemoryRouter>
    </MantineProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requestOffers.mockImplementation((path: string) => {
    if (path === '/offers') return Promise.resolve(offers);
    if (path === '/offers/dashboard-summary') return Promise.resolve({ total: 3, activas: 1, pausadas: 1, proximasAVencer: 1, vencidas: 1, sinStock: 1, unidadesReservadas: 2 });
    return Promise.resolve([]);
  });
  mocks.api.mockResolvedValue([
    { id: 'cat-lacteos', nombre: 'Lácteos', subcategorias: [] },
    { id: 'cat-pan', nombre: 'Panadería', subcategorias: [] },
  ]);
});

afterEach(() => { cleanup(); });

describe('MisOfertasPage', () => {
  it('renderiza resumen, ofertas y datos reales', async () => {
    renderPage();
    expect(await screen.findByText('Mis ofertas')).toBeInTheDocument();
    expect(screen.getByText('Leche Entera 1L')).toBeInTheDocument();
    expect(screen.getByText('Pan Lactal')).toBeInTheDocument();
    expect(screen.getByText('Total de ofertas')).toBeInTheDocument();
    expect(screen.getByText('Unidades reservadas')).toBeInTheDocument();
    expect(screen.getAllByText('39% OFF').length).toBeGreaterThan(0);
    expect(screen.getByText(/Mostrando/)).toBeInTheDocument();
  });

  it('filtra por próximas a vencer', async () => {
    renderPage();
    await screen.findByText('Leche Entera 1L');
    fireEvent.click(screen.getByRole('button', { name: /Próximos a vencer/i }));
    expect(screen.getByText('Leche Entera 1L')).toBeInTheDocument();
    expect(screen.queryByText('Pan Lactal')).not.toBeInTheDocument();
  });

  it('filtra ofertas con unidades reservadas', async () => {
    renderPage();
    await screen.findByText('Leche Entera 1L');
    fireEvent.click(screen.getByRole('button', { name: /Con unidades reservadas/i }));
    expect(screen.getByText('Leche Entera 1L')).toBeInTheDocument();
    expect(screen.getByText('Oferta urgente')).toBeInTheDocument();
    expect(screen.queryByText('Pan Lactal')).not.toBeInTheDocument();
    expect(screen.queryByText('Yogur Vencido')).not.toBeInTheDocument();
  });

  it('resalta ofertas que vencen mañana y ofertas sin stock', async () => {
    renderPage();
    const titulo = await screen.findByText('Oferta urgente');
    const tarjeta = titulo.closest('article');
    expect(tarjeta).toHaveClass('is-urgent');
    expect(tarjeta).toHaveTextContent('Vence mañana');
    expect(tarjeta).toHaveTextContent('Sin stock');
  });

  it('filtra por categoría y búsqueda', async () => {
    renderPage();
    await screen.findByText('Leche Entera 1L');
    fireEvent.click(screen.getByTestId('filtro-categoria'));
    fireEvent.click(await screen.findByRole('option', { name: 'Panadería' }));
    expect(screen.queryByText('Leche Entera 1L')).not.toBeInTheDocument();
    expect(screen.getByText('Pan Lactal')).toBeInTheDocument();

    // limpiar categoría desde chip
    fireEvent.click(screen.getByRole('button', { name: 'Quitar filtro de categoría' }));
    fireEvent.change(screen.getByPlaceholderText('Buscar oferta por nombre...'), { target: { value: 'yogur' } });
    expect(screen.getByText('Yogur Vencido')).toBeInTheDocument();
    expect(screen.queryByText('Pan Lactal')).not.toBeInTheDocument();
  });
});
