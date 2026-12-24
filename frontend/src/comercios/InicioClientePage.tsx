import { Badge, Button, Loader, Modal, Radio } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import { ApiError, api, direccionesApi, notificacionesApi, type Direccion } from "../api";
import { useAuth } from "../auth/contexto";
import { resolverImagen } from "./api";
import { detalleOfertaApi, type CanastaResumen } from "./detalleOfertaApi";
import type { OfertaMapa } from "./mapaCatalogo";
import { EncabezadoCliente, type CategoriaHeader } from "./EncabezadoCliente";
import "./inicio-cliente.css";

const MapaExploracion = lazy(() =>
  import("./MapaExploracion").then(({ MapaExploracion }) => ({
    default: MapaExploracion,
  })),
);

interface ProductoInicio extends OfertaMapa {
  imagen: string;
  descripcion: string;
  precioLista: string | number;
  fechaVencimiento: string;
  distanciaKm: number | null;
  categoria?: { id?: string; nombre: string; slug: string };
  comercio: OfertaMapa["comercio"] & {
    localidad: string;
    calle?: string | null;
    numero?: string | null;
    logoUrl: string | null;
  };
}

interface LocalCercano {
  id: string;
  nombre: string;
  localidad: string;
  direccion: string;
  abierto: boolean;
  logoUrl: string | null;
  ofertas: ProductoInicio[];
  distanciaKm: number | null;
}

const moneda = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

function numero(valor: string | number | undefined): number {
  const n = Number(valor ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function porcentajeOff(producto: ProductoInicio): number {
  const lista = numero(producto.precioLista);
  const promo = numero(producto.precioPublico);
  if (lista <= 0 || promo >= lista) return 0;
  return Math.round((1 - promo / lista) * 100);
}

function formatearVencimiento(fecha: string): string {
  const valor = new Date(fecha);
  if (Number.isNaN(valor.getTime())) return "Fecha no disponible";
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const dia = new Date(valor);
  dia.setHours(0, 0, 0, 0);
  const diff = Math.round((dia.getTime() - hoy.getTime()) / 86400000);
  if (diff <= 0) return "Hoy";
  if (diff === 1) return "Mañana";
  return `En ${diff} días`;
}

function distanciaTexto(distanciaKm: number | null): string | null {
  if (distanciaKm === null) return null;
  if (distanciaKm < 1) return `${Math.round(distanciaKm * 1000)} m`;
  return `${distanciaKm.toFixed(1)} km`;
}

type DireccionSeleccion = string;

export function InicioClientePage() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [direcciones, setDirecciones] = useState<Direccion[]>([]);
  const [direccion, setDireccion] = useState<Direccion | null>(null);
  const [productos, setProductos] = useState<ProductoInicio[]>([]);
  const [categorias, setCategorias] = useState<CategoriaHeader[]>([]);
  const [categoriaActivaId, setCategoriaActivaId] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [intento, setIntento] = useState(0);
  const [modalDirecciones, setModalDirecciones] = useState(false);
  const [seleccionDireccion, setSeleccionDireccion] = useState<DireccionSeleccion>("");
  const [ubicacionActual, setUbicacionActual] = useState<{ latitud: number; longitud: number } | null>(null);
  const [cargandoUbicacion, setCargandoUbicacion] = useState(false);
  const [canastasCount, setCanastasCount] = useState(0);
  const [notificacionesCount, setNotificacionesCount] = useState(0);
  const [agregandoId, setAgregandoId] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let activo = true;
    void Promise.all([
      api<CategoriaHeader[]>("/categorias"),
      detalleOfertaApi.obtenerTodasLasCanastas(token).catch(() => [] as CanastaResumen[]),
      notificacionesApi.listar(token).catch(() => []),
    ]).then(([cats, canastas, notifs]) => {
      if (!activo) return;
      setCategorias(cats.map((c) => ({ id: c.id, nombre: c.nombre })));
      setCanastasCount(canastas.filter((c) => c.items.length > 0).length);
      setNotificacionesCount(notifs.filter((n) => !n.leida).length);
    }).catch(() => undefined);
    return () => {
      activo = false;
    };
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let activo = true;
    void (async () => {
      setCargando(true);
      setError("");
      try {
        const dirs = await direccionesApi.listar(token);
        const predeterminada = dirs.find((item) => item.esPredeterminada) ?? null;
        if (!activo) return;
        setDirecciones(dirs);
        setDireccion((actual) => {
          if (actual) return actual;
          if (ubicacionActual) return null;
          return predeterminada;
        });
        const activa = ubicacionActual ? null : (direccion ?? predeterminada);
        const coords = ubicacionActual ?? (activa ? { latitud: Number(activa.latitud), longitud: Number(activa.longitud) } : null);
        if (!coords) {
          setProductos([]);
          return;
        }
        const parametros = new URLSearchParams({
          latitud: String(coords.latitud),
          longitud: String(coords.longitud),
        });
        const ofertas = await api<ProductoInicio[]>(`/catalogo?${parametros.toString()}`);
        if (activo) setProductos(ofertas);
      } catch (errorDesconocido) {
        if (activo) {
          setError(errorDesconocido instanceof Error ? errorDesconocido.message : "No pudimos cargar los locales cercanos.");
        }
      } finally {
        if (activo) setCargando(false);
      }
    })();
    return () => {
      activo = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, intento]);

  async function cargarCatalogo(coords: { latitud: number; longitud: number }) {
    setCargando(true);
    setError("");
    try {
      const parametros = new URLSearchParams({
        latitud: String(coords.latitud),
        longitud: String(coords.longitud),
      });
      const ofertas = await api<ProductoInicio[]>(`/catalogo?${parametros.toString()}`);
      setProductos(ofertas);
    } catch (errorDesconocido) {
      setError(errorDesconocido instanceof Error ? errorDesconocido.message : "No pudimos cargar los locales cercanos.");
    } finally {
      setCargando(false);
    }
  }

  const sinSesion = !token;
  const errorVisible = sinSesion ? "Iniciá sesión como cliente para explorar los locales cercanos." : error;
  const cargandoVisible = !sinSesion && cargando;

  const productosFiltrados = useMemo(() => {
    if (!categoriaActivaId) return productos;
    return productos.filter((p) => {
      const cat = p.categoria;
      if (!cat) return false;
      return (cat as { id?: string }).id === categoriaActivaId || cat.nombre?.toLowerCase().includes(
        (categorias.find((c) => c.id === categoriaActivaId)?.nombre ?? '').toLowerCase()
      );
    });
  }, [productos, categoriaActivaId, categorias]);

  const locales = useMemo(() => {
    const agrupados = new Map<string, LocalCercano>();
    for (const producto of productosFiltrados) {
      const comercio = producto.comercio;
      const local = agrupados.get(comercio.id);
      if (local) {
        local.ofertas.push(producto);
        if (producto.distanciaKm !== null && (local.distanciaKm === null || producto.distanciaKm < local.distanciaKm)) {
          local.distanciaKm = producto.distanciaKm;
        }
      } else {
        agrupados.set(comercio.id, {
          id: comercio.id,
          nombre: comercio.nombreFantasia,
          localidad: comercio.localidad,
          direccion: [comercio.calle, comercio.numero].filter(Boolean).join(' ').trim() || comercio.localidad,
          abierto: comercio.abierto,
          logoUrl: comercio.logoUrl,
          ofertas: [producto],
          distanciaKm: producto.distanciaKm,
        });
      }
    }
    return [...agrupados.values()].sort((a, b) => (a.distanciaKm ?? Infinity) - (b.distanciaKm ?? Infinity));
  }, [productosFiltrados]);

  const ofertasDestacadas = useMemo(() => {
    return [...productosFiltrados].sort((a, b) => (a.distanciaKm ?? Infinity) - (b.distanciaKm ?? Infinity)).slice(0, 8);
  }, [productosFiltrados]);

  function buscarLocales(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const consulta = busqueda.trim();
    navigate(consulta ? `/buscar?q=${encodeURIComponent(consulta)}` : "/buscar");
  }

  function abrirModalDirecciones() {
    if (ubicacionActual) {
      setSeleccionDireccion("__actual__");
    } else {
      setSeleccionDireccion(direccion?.id ?? direcciones.find((d) => d.esPredeterminada)?.id ?? "");
    }
    setModalDirecciones(true);
  }

  function pedirUbicacionActual() {
    if (!navigator.geolocation) {
      notifications.show({ color: "red", message: "Tu navegador no soporta geolocalización." });
      return;
    }
    setCargandoUbicacion(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUbicacionActual({ latitud: pos.coords.latitude, longitud: pos.coords.longitude });
        setSeleccionDireccion("__actual__");
        setCargandoUbicacion(false);
      },
      () => {
        notifications.show({ color: "red", message: "No pudimos obtener tu ubicación actual." });
        setCargandoUbicacion(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function confirmarDireccion() {
    if (seleccionDireccion === "__actual__") {
      if (!ubicacionActual) {
        notifications.show({ color: "red", message: "Primero obtené tu ubicación actual." });
        return;
      }
      setDireccion(null);
      setModalDirecciones(false);
      await cargarCatalogo(ubicacionActual);
      return;
    }
    const elegida = direcciones.find((d) => d.id === seleccionDireccion);
    if (!elegida) {
      notifications.show({ color: "red", message: "Seleccioná una dirección." });
      return;
    }
    setUbicacionActual(null);
    setDireccion(elegida);
    setModalDirecciones(false);
    await cargarCatalogo({ latitud: Number(elegida.latitud), longitud: Number(elegida.longitud) });
  }

  async function agregarCanasta(producto: ProductoInicio) {
    if (!token) {
      navigate("/login");
      return;
    }
    setAgregandoId(producto.id);
    try {
      await detalleOfertaApi.agregarACanasta(token, producto.comercio.id, producto.id, 1);
      setCanastasCount((c) => c + 1);
      notifications.show({ color: "green", message: "Producto agregado a la canasta." });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "No pudimos agregar el producto a la canasta.";
      notifications.show({ color: "red", message: msg });
    } finally {
      setAgregandoId(null);
    }
  }

  const direccionLabel = ubicacionActual
    ? "Mi ubicación actual"
    : direccion
      ? `${direccion.calle} ${direccion.numero}, ${direccion.localidad}`
      : "Agregá una dirección";
  const coordsActivas = ubicacionActual ?? (direccion ? { latitud: Number(direccion.latitud), longitud: Number(direccion.longitud) } : null);

  return (
    <>
      <EncabezadoCliente
        busqueda={busqueda}
        direccionLabel={direccionLabel}
        onCambioBusqueda={setBusqueda}
        onBuscar={buscarLocales}
        onAbrirDirecciones={abrirModalDirecciones}
        reservasCount={0}
        canastasCount={canastasCount}
        notificacionesCount={notificacionesCount}
        categorias={categorias}
        categoriaActivaId={categoriaActivaId}
        onSeleccionarCategoria={setCategoriaActivaId}
      />

      <main className="inicio-cliente">
        <div className="inicio-cliente__title-block">
          <h1>Ofertas cercanas en {direccion?.localidad ?? (ubicacionActual ? "tu ubicación" : "tu zona")}</h1>
          <p>Productos aptos para consumo próximos a vencer con descuentos especiales de hasta 50% cerca de tu ubicación.</p>
        </div>

        <section className="inicio-cliente__map-card" aria-label="Locales cercanos en el mapa">
          <div className="inicio-cliente__map-card-header">
            <span className="inicio-cliente__map-card-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 21s7-5.4 7-11.2A7 7 0 1 0 5 9.8C5 15.6 12 21 12 21Z" stroke="#2563EB" strokeWidth="1.8"/><circle cx="12" cy="10" r="2.7" stroke="#2563EB" strokeWidth="1.8"/></svg>
            </span>
            <span>Comercios cercanos con ofertas activas</span>
            <span className="inicio-cliente__map-card-location">(Ubicación: {direccion ? `${direccion.calle} ${direccion.numero}` : direccionLabel})</span>
          </div>

          {coordsActivas ? (
            <div className="inicio-cliente__map-frame">
              <Suspense fallback={<div className="inicio-cliente__map-loading"><Loader /></div>}>
                <MapaExploracion
                  ofertas={productosFiltrados}
                  latitudOrigen={coordsActivas.latitud}
                  longitudOrigen={coordsActivas.longitud}
                />
              </Suspense>
              <div className="inicio-cliente__map-legend" aria-label="Leyenda del mapa">
                <span><i className="inicio-cliente__legend-dot is-open" />Abierto ahora</span>
                <span><i className="inicio-cliente__legend-dot is-closed" />Cerrado</span>
              </div>
            </div>
          ) : (
            <div className="inicio-cliente__map-empty">
              <h2>Encontrá ofertas cerca tuyo</h2>
              <p>Agregá una dirección para ubicar los comercios en el mapa.</p>
              <Button onClick={abrirModalDirecciones}>Agregar dirección</Button>
            </div>
          )}
        </section>

        <section className="inicio-cliente__locals">
          <div className="inicio-cliente__section-heading">
            <div>
              <h2>Comercios cercanos con ofertas</h2>
              <p>Encontrá locales habilitados cerca de tu ubicación.</p>
            </div>
            <Link className="inicio-cliente__ver-todos" to="/buscar">Ver todos <span aria-hidden="true">→</span></Link>
          </div>

          {errorVisible ? (
            <div className="inicio-cliente__state" role="alert">
              <p>{errorVisible}</p>
              {!sinSesion && <Button variant="default" onClick={() => { setCargando(true); setError(""); setIntento((n) => n + 1); }}>Reintentar</Button>}
            </div>
          ) : cargandoVisible ? (
            <div className="inicio-cliente__state" role="status"><Loader /></div>
          ) : !coordsActivas ? null : locales.length === 0 ? (
            <div className="inicio-cliente__state">
              <p>No encontramos locales con ofertas activas cerca de esa dirección.</p>
              <Button variant="default" onClick={() => navigate("/buscar")}>Explorar ofertas</Button>
            </div>
          ) : (
            <div className="inicio-cliente__stores-grid">
              {locales.map((local) => {
                const logo = resolverImagen(local.logoUrl);
                const distancia = distanciaTexto(local.distanciaKm);
                const maxDescuento = Math.max(0, ...local.ofertas.map(porcentajeOff));
                const miniaturas = local.ofertas.slice(0, 2);
                return (
                  <article className="inicio-cliente__store-card" key={local.id}>
                    <div className="inicio-cliente__store-top">
                      <div className="inicio-cliente__store-logo">
                        {logo ? <img src={logo} alt="" /> : <span>{local.nombre.slice(0, 2).toUpperCase()}</span>}
                      </div>
                      <div className="inicio-cliente__store-meta">
                        <strong className="inicio-cliente__store-name">{local.nombre}</strong>
                        <div className="inicio-cliente__store-sub">
                          <span className="inicio-cliente__store-rating" aria-label="Calificación">
                            <span className="inicio-cliente__star" aria-hidden="true">★</span> 4.5 <span className="inicio-cliente__muted">(12)</span>
                          </span>
                          <span className={`inicio-cliente__status ${local.abierto ? "is-open" : "is-closed"}`}>
                            <span className="inicio-cliente__status-dot" aria-hidden="true" />
                            {local.abierto ? "Abierto" : "Cerrado"}
                          </span>
                        </div>
                        <div className="inicio-cliente__store-distance">
                          {distancia ? <>A {distancia}</> : "Cerca"} · {local.direccion}
                        </div>
                      </div>
                    </div>

                    <div className="inicio-cliente__store-banner">
                      {local.ofertas.length} {local.ofertas.length === 1 ? "oferta activa" : "ofertas activas"}{maxDescuento > 0 ? ` • Hasta ${maxDescuento}% OFF` : ""}
                    </div>

                    <div className="inicio-cliente__store-footer">
                      <div className="inicio-cliente__store-thumbs">
                        {miniaturas.map((p) => {
                          const img = resolverImagen(p.imagen);
                          return <span key={p.id} className="inicio-cliente__thumb">{img ? <img src={img} alt="" /> : <span aria-hidden="true">🛍️</span>}</span>;
                        })}
                      </div>
                      <Link className="inicio-cliente__store-link" to={`/comercios/${encodeURIComponent(local.id)}`}>
                        Ver tienda <span aria-hidden="true">↗</span>
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="inicio-cliente__featured">
          <div className="inicio-cliente__section-heading">
            <div>
              <h2>Ofertas destacadas próximas a vencer</h2>
              <p>Ordenadas por cercanía a tu dirección actual.</p>
            </div>
            <Link className="inicio-cliente__ver-todos" to="/buscar">Ver todos <span aria-hidden="true">→</span></Link>
          </div>

          {cargandoVisible ? (
            <div className="inicio-cliente__state" role="status"><Loader /></div>
          ) : ofertasDestacadas.length === 0 && coordsActivas && !errorVisible ? (
            <div className="inicio-cliente__state"><p>No hay ofertas destacadas por ahora.</p></div>
          ) : (
            <div className="inicio-cliente__offers-grid">
              {ofertasDestacadas.map((producto) => {
                const imagen = resolverImagen(producto.imagen);
                const off = porcentajeOff(producto);
                const distancia = distanciaTexto(producto.distanciaKm);
                return (
                  <article className="inicio-cliente__offer-card" key={`${producto.comercio.id}-${producto.id}`}>
                    <div className="inicio-cliente__offer-top">
                      <span className="inicio-cliente__offer-badge">{off > 0 ? `${off}% OFF` : "Oferta"}</span>
                      <span className="inicio-cliente__offer-expiry">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.8"/><path d="M12 7v5l3 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
                        Vence: {formatearVencimiento(producto.fechaVencimiento)}
                      </span>
                      {distancia && <span className="inicio-cliente__offer-distance">A {distancia}</span>}
                    </div>

                    <div className="inicio-cliente__offer-body">
                      <Link className="inicio-cliente__offer-image" to={`/comercios/${encodeURIComponent(producto.comercio.id)}/productos/${encodeURIComponent(producto.id)}`}>
                        {imagen ? <img src={imagen} alt={producto.titulo} /> : <span className="inicio-cliente__offer-image-fallback" aria-hidden="true">🛍️</span>}
                      </Link>
                      <div className="inicio-cliente__offer-info">
                        <Link className="inicio-cliente__offer-title" to={`/comercios/${encodeURIComponent(producto.comercio.id)}/productos/${encodeURIComponent(producto.id)}`}>{producto.titulo}</Link>
                        <p className="inicio-cliente__offer-merchant">{producto.comercio.nombreFantasia}</p>
                        <div className="inicio-cliente__offer-prices">
                          <strong className="inicio-cliente__offer-price">{moneda.format(numero(producto.precioPublico))}</strong>
                          {numero(producto.precioLista) > numero(producto.precioPublico) && (
                            <span className="inicio-cliente__offer-list">Precio de lista: <s>{moneda.format(numero(producto.precioLista))}</s></span>
                          )}
                        </div>
                      </div>
                    </div>

                    <Button
                      variant="default"
                      fullWidth
                      className="inicio-cliente__offer-cta"
                      loading={agregandoId === producto.id}
                      onClick={() => void agregarCanasta(producto)}
                    >
                      Agregar a la Canasta <span aria-hidden="true">🛒</span>
                    </Button>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <Modal
        opened={modalDirecciones}
        onClose={() => setModalDirecciones(false)}
        title={<span className="inicio-cliente__modal-title">Elegí tu dirección de referencia</span>}
        centered
        size="lg"
        radius="md"
      >
        <p className="inicio-cliente__modal-sub">
          Se usa para ordenar las ofertas por cercanía. Recordá que todos los pedidos se retiran presencialmente en el mostrador del local (no hay envíos a domicilio).
        </p>

        <Radio.Group value={seleccionDireccion} onChange={setSeleccionDireccion} name="direccion-referencia">
          <div className="inicio-cliente__address-options">
            <label className={`inicio-cliente__address-option ${seleccionDireccion === "__actual__" ? "is-selected" : ""}`}>
              <Radio value="__actual__" aria-label="Usar mi ubicación actual" />
              <div className="inicio-cliente__address-option-body">
                <div className="inicio-cliente__address-option-top">
                  <strong>Usar mi ubicación actual</strong>
                  <Badge color="teal" variant="light" size="sm">Recomendado</Badge>
                </div>
                <p className="inicio-cliente__address-option-sub">
                  {ubicacionActual
                    ? "Ubicación detectada y lista para usar."
                    : "Te pediremos permiso para detectar tu ubicación."}
                </p>
                {seleccionDireccion === "__actual__" && !ubicacionActual && (
                  <Button size="xs" variant="light" mt={8} loading={cargandoUbicacion} onClick={(e) => { e.preventDefault(); pedirUbicacionActual(); }}>
                    Detectar ubicación
                  </Button>
                )}
              </div>
            </label>

            {direcciones.map((dir) => (
              <label className={`inicio-cliente__address-option ${seleccionDireccion === dir.id ? "is-selected" : ""}`} key={dir.id}>
                <Radio value={dir.id} aria-label={`${dir.calle} ${dir.numero}`} />
                <div className="inicio-cliente__address-option-body">
                  <div className="inicio-cliente__address-option-top">
                    <strong>{dir.calle} {dir.numero}{dir.piso ? `, ${dir.piso}` : ""}</strong>
                    <div className="inicio-cliente__address-option-badges">
                      {dir.esPredeterminada && <Badge color="teal" variant="light" size="sm">Predeterminada</Badge>}
                      <button type="button" className="inicio-cliente__address-edit" onClick={(e) => { e.preventDefault(); e.stopPropagation(); navigate("/perfil"); }}>
                        Editar <span aria-hidden="true">✎</span>
                      </button>
                    </div>
                  </div>
                  <p className="inicio-cliente__address-option-sub">{dir.localidad}{dir.etiqueta ? ` · ${dir.etiqueta}` : ""}</p>
                </div>
              </label>
            ))}
          </div>
        </Radio.Group>

        <div className="inicio-cliente__modal-footer">
          <Button onClick={() => void confirmarDireccion()} className="inicio-cliente__modal-confirm">Confirmar</Button>
          <button type="button" className="inicio-cliente__modal-add" onClick={() => { setModalDirecciones(false); navigate("/perfil"); }}>
            + Agregar nueva dirección
          </button>
        </div>
      </Modal>
    </>
  );
}
