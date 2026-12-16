export interface OfertaMapa {
  id: string;
  titulo: string;
  precioPublico: number | string;
  precioLista?: number | string;
  imagen?: string;
  comercio: {
    id: string;
    nombreFantasia: string;
    latitud: number | string;
    longitud: number | string;
    abierto: boolean;
    logoUrl?: string | null;
    localidad?: string;
  };
}

export interface ComercioMapa {
  id: string;
  nombreFantasia: string;
  latitud: number;
  longitud: number;
  abierto: boolean;
  ofertas: OfertaMapa[];
}

export function agruparOfertasPorComercio(ofertas: OfertaMapa[]): ComercioMapa[] {
  const comercios = new Map<string, ComercioMapa>();
  for (const oferta of ofertas) {
    const { comercio } = oferta;
    const existente = comercios.get(comercio.id);
    if (existente) {
      existente.ofertas.push(oferta);
    } else {
      comercios.set(comercio.id, {
        id: comercio.id,
        nombreFantasia: comercio.nombreFantasia,
        latitud: Number(comercio.latitud),
        longitud: Number(comercio.longitud),
        abierto: comercio.abierto,
        ofertas: [oferta],
      });
    }
  }
  return [...comercios.values()];
}

function numero(valor: number | string | undefined): number {
  const n = Number(valor ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function porcentajeDescuento(oferta: OfertaMapa): number {
  const lista = numero(oferta.precioLista);
  const publico = numero(oferta.precioPublico);
  if (lista <= 0 || publico >= lista) return 0;
  return Math.round((1 - publico / lista) * 100);
}

export function seleccionarOfertaDestacada(ofertas: OfertaMapa[]): OfertaMapa {
  return [...ofertas].sort((a, b) => {
    const descuento = porcentajeDescuento(b) - porcentajeDescuento(a);
    if (descuento !== 0) return descuento;
    const precio = numero(a.precioPublico) - numero(b.precioPublico);
    if (precio !== 0) return precio;
    return a.titulo.localeCompare(b.titulo, 'es');
  })[0];
}
