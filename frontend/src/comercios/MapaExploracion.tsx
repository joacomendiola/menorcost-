import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MapLibreMap, Marker, Popup } from 'maplibre-gl';
import { crearMapa, crearMarcador } from '../mapas/maplibre';
import { comerciosApi, resolverImagen, type TiendaPublica } from './api';
import {
  agruparOfertasPorComercio,
  seleccionarOfertaDestacada,
  type ComercioMapa,
  type OfertaMapa,
} from './mapaCatalogo';

interface Props {
  ofertas: OfertaMapa[];
  latitudOrigen: number;
  longitudOrigen: number;
}

const moneda = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
});

function escaparHtml(texto: string): string {
  return texto.replace(/[&<>"']/g, (caracter) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[caracter] ?? caracter);
}

function aRadianes(valor: number): number {
  return (valor * Math.PI) / 180;
}

function distanciaKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const radioTierraKm = 6371;
  const dLat = aRadianes(lat2 - lat1);
  const dLon = aRadianes(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aRadianes(lat1)) * Math.cos(aRadianes(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * radioTierraKm * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatearDistancia(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1).replace('.', ',')} km`;
}

function horaCierreHoy(horarios: TiendaPublica['horarios']): string | null {
  if (!horarios.length) return null;
  const ahora = new Date();
  const dia = ahora.getDay();
  const minutosAhora = ahora.getHours() * 60 + ahora.getMinutes();
  const delDia = horarios.filter((h) => h.diaSemana === dia);
  const actual = delDia.find((h) => {
    const [hi, mi] = h.horaInicio.split(':').map(Number);
    const [hf, mf] = h.horaFin.split(':').map(Number);
    return minutosAhora >= hi * 60 + mi && minutosAhora < hf * 60 + mf;
  });
  return actual ? actual.horaFin.slice(0, 5) : null;
}

function htmlCarga(nombre: string): string {
  return `<div class="explorar-popup__card"><div class="explorar-popup__loading"><span class="explorar-popup__spinner" aria-hidden="true"></span><span>Cargando ${escaparHtml(nombre)}...</span></div></div>`;
}

function htmlError(nombre: string, id: string): string {
  return `<div class="explorar-popup__card"><strong class="explorar-popup__nombre">${escaparHtml(nombre)}</strong><p class="explorar-popup__estado explorar-popup__estado--error">No pudimos cargar los datos del comercio.</p><a class="explorar-popup__btn explorar-popup__btn--primario" href="/comercios/${encodeURIComponent(id)}">Ver local</a></div>`;
}

function htmlPopup(
  comercio: ComercioMapa,
  detalle: TiendaPublica,
  latitudOrigen: number,
  longitudOrigen: number,
): string {
  const destacada = seleccionarOfertaDestacada(comercio.ofertas);
  const nombre = escaparHtml(detalle.nombreFantasia || comercio.nombreFantasia);
  const logo = resolverImagen(detalle.logoUrl);
  const avatar = logo
    ? `<img class="explorar-popup__avatar" src="${escaparHtml(logo)}" alt="" />`
    : `<div class="explorar-popup__avatar explorar-popup__avatar--fallback" aria-hidden="true">${escaparHtml((detalle.nombreFantasia || comercio.nombreFantasia).slice(0, 2).toUpperCase())}</div>`;

  const cierre = horaCierreHoy(detalle.horarios);
  const estadoClase = detalle.abierto ? 'is-abierto' : 'is-cerrado';
  const estadoTexto = detalle.abierto ? 'Abierto' : 'Cerrado';
  const horarioTexto = cierre ? `&middot; Hasta ${escaparHtml(cierre)}` : '';

  const totalCalificaciones = detalle.totalCalificaciones ?? 0;
  const reputacion = totalCalificaciones > 0 && detalle.reputacion !== null
    ? `<span class="explorar-popup__rating"><span class="explorar-popup__estrella" aria-hidden="true">&#9733;</span> ${detalle.reputacion.toFixed(1)} <span class="explorar-popup__rating-count">(${totalCalificaciones})</span></span>`
    : `<span class="explorar-popup__rating explorar-popup__rating--vacia">Sin calificaciones</span>`;

  const cantidad = `${comercio.ofertas.length} ${comercio.ofertas.length === 1 ? 'oferta' : 'ofertas'}`;
  const direccion = escaparHtml([`${detalle.calle} ${detalle.numero}`.trim(), detalle.localidad].filter(Boolean).join(', '));
  const km = distanciaKm(latitudOrigen, longitudOrigen, comercio.latitud, comercio.longitud);

  const imagenProducto = resolverImagen(destacada.imagen);
  const imagenOferta = imagenProducto
    ? `<img class="explorar-popup__oferta-img" src="${escaparHtml(imagenProducto)}" alt="" />`
    : `<div class="explorar-popup__oferta-img explorar-popup__oferta-img--fallback" aria-hidden="true">&#127873;</div>`;

  const productoUrl = `/comercios/${encodeURIComponent(comercio.id)}/productos/${encodeURIComponent(destacada.id)}`;
  const localUrl = `/comercios/${encodeURIComponent(comercio.id)}`;
  const ofertasUrl = `/buscar?comercioId=${encodeURIComponent(comercio.id)}`;
  const comoLlegar = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${comercio.latitud},${comercio.longitud}`)}`;

  return `<div class="explorar-popup__card">
    <div class="explorar-popup__meta explorar-popup__meta--top">
      <span class="explorar-popup__estado-pill ${estadoClase}"><span class="explorar-popup__dot" aria-hidden="true"></span>${estadoTexto}</span>
      <span class="explorar-popup__meta-text">${horarioTexto}</span>
    </div>
    <div class="explorar-popup__head">
      ${avatar}
      <div class="explorar-popup__head-main">
        <div class="explorar-popup__title-row">
          <strong class="explorar-popup__nombre">${nombre}</strong>
        </div>
        <div class="explorar-popup__meta">
          ${reputacion}
          <span class="explorar-popup__pill-ofertas">${escaparHtml(cantidad)}</span>
        </div>
      </div>
    </div>
    <p class="explorar-popup__direccion">
      <svg class="explorar-popup__pin" width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 22s7-5.4 7-11.2A7 7 0 1 0 5 10.8C5 16.6 12 22 12 22Z" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="10" r="2.7" stroke="currentColor" stroke-width="1.8"/></svg>
      <span>${direccion} &middot; <strong class="explorar-popup__distancia">A ${escaparHtml(formatearDistancia(km))}</strong></span>
    </p>
    <div class="explorar-popup__destacada">
      <div class="explorar-popup__destacada-main">
        ${imagenOferta}
        <div class="explorar-popup__destacada-texto">
          <span class="explorar-popup__destacada-label">Oferta destacada</span>
          <span class="explorar-popup__destacada-titulo">${escaparHtml(destacada.titulo)} &middot; <span class="explorar-popup__precio">${moneda.format(Number(destacada.precioPublico))}</span></span>
        </div>
      </div>
      <a class="explorar-popup__btn explorar-popup__btn--suave" href="${productoUrl}">Ver oferta</a>
    </div>
    <div class="explorar-popup__acciones">
      <a class="explorar-popup__btn explorar-popup__btn--primario" href="${localUrl}">Ver local</a>
      <a class="explorar-popup__btn explorar-popup__btn--secundario" href="${escaparHtml(comoLlegar)}" target="_blank" rel="noopener noreferrer">C&oacute;mo llegar</a>
      <a class="explorar-popup__btn explorar-popup__btn--secundario" href="${ofertasUrl}">Ofertas (${comercio.ofertas.length})</a>
    </div>
  </div>`;
}

export function MapaExploracion({ ofertas, latitudOrigen, longitudOrigen }: Props) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapLibreMap | null>(null);
  const marcadores = useRef<Marker[]>([]);
  const ventana = useRef<Popup | null>(null);
  const detalles = useRef(new Map<string, TiendaPublica>());
  const [error, setError] = useState('');
  const [avisoMapa, setAvisoMapa] = useState('');

  useEffect(() => {
    if (!contenedor.current) return;

    try {
      if (!mapa.current) {
        mapa.current = crearMapa(contenedor.current, latitudOrigen, longitudOrigen, 12, () =>
          setAvisoMapa('No se pudo cargar el mapa base; se muestra una alternativa.'),
        );
      }

      const instancia = mapa.current;
      ventana.current?.remove();
      for (const marcador of marcadores.current) marcador.remove();
      marcadores.current = [];

      const comercios = agruparOfertasPorComercio(ofertas).filter(
        (comercio) => Number.isFinite(comercio.latitud) && Number.isFinite(comercio.longitud),
      );

      for (const comercio of comercios) {
        const marcador = crearMarcador({
          latitud: comercio.latitud,
          longitud: comercio.longitud,
          etiqueta: String(comercio.ofertas.length),
          titulo: comercio.nombreFantasia,
        }).addTo(instancia);

        marcador.getElement().addEventListener('click', (evento) => {
          evento.stopPropagation();
          ventana.current?.remove();
          const popup = new maplibregl.Popup({ offset: 12, maxWidth: '290px', className: 'explorar-popup' })
            .setLngLat([comercio.longitud, comercio.latitud])
            .setHTML(htmlCarga(comercio.nombreFantasia))
            .addTo(instancia);
          ventana.current = popup;

          const enCache = detalles.current.get(comercio.id);
          if (enCache) {
            popup.setHTML(htmlPopup(comercio, enCache, latitudOrigen, longitudOrigen));
            return;
          }

          void comerciosApi
            .tienda(comercio.id)
            .then((detalle) => {
              detalles.current.set(comercio.id, detalle);
              if (ventana.current === popup) {
                popup.setHTML(htmlPopup(comercio, detalle, latitudOrigen, longitudOrigen));
              }
            })
            .catch(() => {
              if (ventana.current === popup) {
                popup.setHTML(htmlError(comercio.nombreFantasia, comercio.id));
              }
            });
        });

        marcadores.current.push(marcador);
      }

      if (comercios.length === 1) {
        instancia.easeTo({ center: [comercios[0].longitud, comercios[0].latitud], zoom: 13 });
      } else if (comercios.length > 1) {
        const limites = new maplibregl.LngLatBounds();
        for (const comercio of comercios) limites.extend([comercio.longitud, comercio.latitud]);
        instancia.fitBounds(limites, { padding: 28, maxZoom: 14 });
      } else {
        instancia.easeTo({ center: [longitudOrigen, latitudOrigen], zoom: 12 });
      }
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'No pudimos cargar el mapa.';
      queueMicrotask(() => setError(mensaje));
    }
  }, [ofertas, latitudOrigen, longitudOrigen]);

  useEffect(
    () => () => {
      ventana.current?.remove();
      for (const marcador of marcadores.current) marcador.remove();
      marcadores.current = [];
      mapa.current?.remove();
      mapa.current = null;
    },
    [],
  );

  if (error) {
    return (
      <div className="explorar__map" style={{ display: 'grid', placeItems: 'center', padding: 24 }} role="alert">
        {error}
      </div>
    );
  }

  return (
    <>
      {avisoMapa && (
        <div className="explorar__map-aviso" role="status" style={{ padding: '8px 12px', background: '#fff4e6' }}>
          {avisoMapa}
        </div>
      )}
      <div className="explorar__map" ref={contenedor} role="region" aria-label="Mapa de comercios y ofertas" />
    </>
  );
}
