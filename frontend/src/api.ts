import type {
  SimularPrecioPayload,
  SimulacionPrecio,
} from './ofertas/simulador/simulador.types';

const API_URL =
  (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:3000';

export type Rol = 'CLIENTE' | 'COMERCIANTE' | 'ADMINISTRADOR';

export type EstadoUsuario =
  | 'HABILITADO'
  | 'PENDIENTE_VERIFICACION'
  | 'SUSPENDIDO'
  | 'SOLICITUD_BAJA_PENDIENTE'
  | 'BAJO_INVESTIGACION'
  | 'DOCUMENTACION_RECHAZADA';

export interface UsuarioPublico {
  id: string;
  nombre: string;
  apellido: string;
  email: string;
  rol: Rol;
  estado: EstadoUsuario;
}

export interface Direccion {
  id: string;
  usuarioId: string;
  etiqueta: string;
  calle: string;
  numero: string;
  piso: string | null;
  localidad: string;
  descripcion: string | null;
  latitud: string | number;
  longitud: string | number;
  esPredeterminada: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Perfil {
  id: string;
  dni: string;
  nombre: string;
  apellido: string;
  email: string;
  telefono: string;
  fechaNacimiento: string;
  rol: Rol;
  estado: EstadoUsuario;
  createdAt: string;
  direcciones: Direccion[];
}

export interface Bloqueo {
  message: string;
}

export interface DireccionPayload {
  etiqueta: string;
  calle: string;
  numero: string;
  piso?: string;
  localidad: string;
  descripcion?: string;
  latitud: number;
  longitud: number;
}

export interface RegistroPayload {
  dni: string;
  nombre: string;
  apellido: string;
  fechaNacimiento: string;
  telefono: string;
  email: string;
  password: string;
  direccion?: DireccionPayload;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  bloqueos?: Bloqueo[];

  constructor(
    status: number,
    message: string,
    extras?: { code?: string; bloqueos?: Bloqueo[] },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = extras?.code;
    this.bloqueos = extras?.bloqueos;
  }
}

interface Opciones {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string | null;
}

function extraerMensaje(body: unknown, status: number): string {
  if (body && typeof body === 'object') {
    const data = body as { message?: unknown; error?: unknown };
    if (Array.isArray(data.message)) {
      return data.message.join('. ');
    }
    if (typeof data.message === 'string') {
      return data.message;
    }
    if (typeof data.error === 'string') {
      return data.error;
    }
  }
  return `No pudimos completar la solicitud (${status}).`;
}

export async function api<T>(
  path: string,
  { method = 'GET', body, token }: Opciones = {},
): Promise<T> {
  let respuesta: Response;

  try {
    respuesta = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      0,
      'No pudimos conectarnos con el servidor. Verificá tu conexión e intentá de nuevo.',
    );
  }

  const texto = await respuesta.text();
  const data = texto ? (JSON.parse(texto) as unknown) : null;

  if (!respuesta.ok) {
    const payload = (data ?? {}) as {
      code?: string;
      bloqueos?: Bloqueo[];
    };
    throw new ApiError(
      respuesta.status,
      extraerMensaje(data, respuesta.status),
      { code: payload.code, bloqueos: payload.bloqueos },
    );
  }

  return data as T;
}

export const authApi = {
  login: (email: string, password: string) =>
    api<{ accessToken: string; usuario: UsuarioPublico }>('/auth/login', {
      method: 'POST',
      body: { email, password },
    }),

  registro: (payload: RegistroPayload) =>
    api<{ message: string; email: string }>('/auth/registro', {
      method: 'POST',
      body: payload,
    }),

  verificarCuenta: (email: string, codigo: string) =>
    api<{ accessToken: string; usuario: UsuarioPublico }>(
      '/auth/verificar-cuenta',
      { method: 'POST', body: { email, codigo } },
    ),

  reenviarCodigo: (email: string) =>
    api<{ message: string }>('/auth/reenviar-codigo', {
      method: 'POST',
      body: { email },
    }),

  olvidarPassword: (email: string) =>
    api<{ message: string }>('/auth/olvidar-password', {
      method: 'POST',
      body: { email },
    }),

  restablecerPassword: (token: string, password: string) =>
    api<{ message: string }>('/auth/restablecer-password', {
      method: 'POST',
      body: { token, password },
    }),

  cambiarPassword: (
    token: string,
    passwordActual: string,
    passwordNueva: string,
  ) =>
    api<{ message: string }>('/auth/password', {
      method: 'PATCH',
      body: { passwordActual, passwordNueva },
      token,
    }),
};

export const simuladorPreciosApi = {
  calcular: (token: string, data: SimularPrecioPayload) =>
    api<SimulacionPrecio>('/simulador-precios/calcular', {
      method: 'POST',
      body: data,
      token,
    }),
};

export const usuariosApi = {
  perfil: (token: string) => api<Perfil>('/usuarios/me', { token }),

  actualizar: (
    token: string,
    data: { nombre?: string; apellido?: string; telefono?: string },
  ) =>
    api<Omit<Perfil, 'direcciones'>>('/usuarios/me', {
      method: 'PATCH',
      body: data,
      token,
    }),
};

export const direccionesApi = {
  listar: (token: string) => api<Direccion[]>('/direcciones', { token }),

  crear: (token: string, data: DireccionPayload) =>
    api<Direccion>('/direcciones', { method: 'POST', body: data, token }),

  actualizar: (token: string, id: string, data: DireccionPayload) =>
    api<Direccion>(`/direcciones/${id}`, {
      method: 'PATCH',
      body: data,
      token,
    }),

  eliminar: (token: string, id: string) =>
    api<{ message: string }>(`/direcciones/${id}`, {
      method: 'DELETE',
      token,
    }),

  marcarPredeterminada: (token: string, id: string) =>
    api<Direccion>(`/direcciones/${id}/predeterminada`, {
      method: 'PATCH',
      token,
    }),
};

export const bajasApi = {
  solicitar: (token: string, motivo: string, password: string) =>
    api<{ message: string }>('/baja-cuenta', {
      method: 'POST',
      body: { motivo, password },
      token,
    }),
};

export interface Calificacion {
  id: number;
  clienteNombre: string;
  fecha: string;
  puntaje: number;
  comentario: string | null;
}

export interface ReputacionComercio {
  promedio: number;
  totalResenas: number;
  distribucion: Record<string, number>;
  resenas: Calificacion[];
  paginacion: {
    limit: number;
    nextCursor: number | null;
    hasMore: boolean;
  };
}

export interface ListarResenasQuery {
  limit?: number;
  cursor?: number;
}

export interface MerchantMetrics {
  periodo: { desde: string; hasta: string };
  facturacion: {
    brutoPagado: number;
    pedidosPagados: number;
    ticketPromedio: number;
  };
  mermaEvitada: {
    montoBruto: number;
    unidadesEntregadas: number;
    cambioPorcentual: number | null;
    tasaPorcentual: number | null;
    nivel: 'ALTA' | 'MEDIA' | 'BAJA' | null;
    unidadesSinVender: number | null;
  };
  retiros: {
    efectividadPorcentual: number | null;
    entregados: number;
    canceladosPorFaltaRetiro: number;
  };
  clientes: {
    recurrentes: number;
    unicos: number;
    porcentajeRecurrentes: number | null;
  };
  evolucionSemanal: Array<{
    inicio: string;
    fin: string;
    label: string;
    mermaBruta: number;
    unidadesEntregadas: number;
  }>;
}

export const merchantMetricsApi = {
  obtenerResumen: (token: string, desde: string, hasta: string) => {
    const params = new URLSearchParams({ desde, hasta });
    return api<MerchantMetrics>(`/merchant-metrics/overview?${params}`, {
      token,
    });
  },
};

export type EstadoPedido =
  | 'PENDIENTE_DE_RETIRO'
  | 'ENTREGADO'
  | 'CANCELADO'
  | 'CANCELADO_POR_FALTA_RETIRO';

export interface PedidoTicketItem {
  id: string;
  titulo: string;
  imagen: string | null;
  cantidad: number;
  precioUnitario: string;
  subtotal: string;
}

export interface PedidoTicket {
  idPedido: string;
  codigoAlfanumerico: string;
  codigoQR: string;
  estado: EstadoPedido | 'PENDIENTE_PAGO';
  fechaPedido: string;
  fechaEntrega: string | null;
  subtotal: string;
  tarifaServicio: string;
  total: string;
  comercio: { idComercio: string; nombre: string } | null;
  franjaHorario: { inicio: string; fin: string } | null;
  localAbierto: boolean | null;
  pagoEstado: string | null;
  items: PedidoTicketItem[];
  calificacion: {
    id: number;
    puntaje: number;
    comentario: string | null;
    fecha: string;
  } | null;
  misReportes: Array<{
    id: number;
    motivo: string;
    motivoCodigo?: MotivoReporte | null;
    estado: string;
    fecha: string;
  }>;
}

export interface PedidoReportableComerciante {
  id_pedido: string;
  codigoAlfanumerico: string;
  estado: EstadoPedido;
  fecha_pedido: string;
  total: number | string;
  usuario?: { nombre: string; apellido: string } | null;
  items: Array<{ cantidad: number; producto: { titulo: string } }>;
  reporteAbierto: {
    id_reporte: number;
    motivo: string;
    motivoCodigo?: MotivoReporte | null;
    estado_reporte: string;
    fecha_reporte: string;
  } | null;
}

export interface PedidoResumen {
  idPedido: string;
  codigoAlfanumerico: string;
  estado: EstadoPedido | 'PENDIENTE_PAGO';
  fechaPedido: string;
  total: string;
  comercio: { idComercio: string; nombre: string } | null;
  franjaHorario: { inicio: string; fin: string } | null;
  itemsCantidad: number;
  items: Array<{ titulo: string; cantidad: number }>;
}

export const pedidosApi = {
  listar: (token: string) => api<PedidoResumen[]>('/pedidos', { token }),
  obtenerPorCodigo: (token: string, codigo: string) =>
    api<PedidoTicket>(`/pedidos/${encodeURIComponent(codigo)}`, { token }),

  // CU-2.06 — panel de mostrador del comerciante
  comercio: (token: string) => api<PedidoComercio[]>('/pedidos/comercio', { token }),

  validarEntrega: (token: string, codigo: string) =>
    api<EntregaValidada>('/pedidos/validar', {
      method: 'POST',
      body: { codigo },
      token,
    }),

  entregar: (token: string, idPedido: string) =>
    api<{ idPedido: string; estado: 'ENTREGADO'; yaEntregado: boolean }>(
      `/pedidos/${idPedido}/entregar`,
      { method: 'POST', token },
    ),

  cancelar: (token: string, idPedido: string) =>
    api<{ idPedido: string; estado: 'CANCELADO'; stockRestaurado: boolean }>(
      `/pedidos/${idPedido}/cancelar`,
      { method: 'POST', token },
    ),
};

/** Pedido tal como lo ve el mostrador del comerciante. */
export interface PedidoComercio {
  idPedido: string;
  codigoAlfanumerico: string;
  estado: EstadoPedido | 'PENDIENTE_PAGO';
  fechaPedido: string;
  fechaEntrega: string | null;
  total: string;
  cliente: { nombre: string; apellido: string } | null;
  pagoEstado: string | null;
  franjaHorario: { inicio: string; fin: string } | null;
  items: Array<{ titulo: string; cantidad: number; imagen: string | null }>;
}

export interface EntregaValidada {
  pedido: PedidoComercio;
  puedeEntregar: boolean;
  motivo: string | null;
}

/* ---------- Notificaciones ---------- */

export type TipoNotificacion =
  | 'OFERTA_VENCIDA'
  | 'PEDIDO_ENTREGADO'
  | 'PEDIDO_CANCELADO'
  | 'PEDIDO_CANCELADO_POR_FALTA_RETIRO';

export interface Notificacion {
  id: string;
  titulo: string;
  mensaje: string;
  tipo: TipoNotificacion;
  leida: boolean;
  createdAt: string;
}

export const notificacionesApi = {
  listar: (token: string) => api<Notificacion[]>('/notifications', { token }),
  marcarLeida: (token: string, id: string) =>
    api<Notificacion>(`/notifications/${id}/read`, {
      method: 'PATCH',
      token,
    }),
};

/* ---------- Reputación (Pantalla 15 + 22) ---------- */

export const reputacionApi = {
  // Pantalla 15
  obtenerMiReputacion: (token: string, query?: ListarResenasQuery) => {
    const params = new URLSearchParams();
    if (query?.limit) params.set('limit', String(query.limit));
    if (query?.cursor) params.set('cursor', String(query.cursor));
    const qs = params.toString();
    return api<ReputacionComercio>(
      `/reputation/my-store${qs ? `?${qs}` : ''}`,
      { token },
    );
  },

  // Pantalla 22
  calificar: (
    token: string,
    data: { idPedido: string; puntaje: number; comentario?: string },
  ) =>
    api<{
      calificacion: {
        id_calificacion: number;
        puntaje: number;
        comentario: string | null;
        fecha_creacion: string;
      };
      reputacionComercio: { promedio: number; total: number };
    }>('/reputation/rate', { method: 'POST', body: data, token }),
};

/* ---------- Reportes (Pantalla 22 y 23) ---------- */

export type MotivoReporte =
  | 'PRODUCTO_MAL_ESTADO'
  | 'COMERCIO_CERRADO'
  | 'PRECIO_NO_RESPETADO'
  | 'CLIENTE_NO_RETIRO'
  | 'CANCELACION_INDEBIDA'
  | 'COMPORTAMIENTO_INADECUADO'
  | 'OTRO';

export interface ReporteCreado {
  id_reporte: number;
  motivo: string;
  motivoCodigo?: MotivoReporte | null;
  descripcion: string | null;
  estado_reporte: string;
  tipo_destino: 'COMERCIO' | 'CLIENTE';
  fecha_reporte: string;
  notificacionSoporte?: {
    enviada: boolean;
    destinatarios: number;
    aviso?: string;
  };
}

export interface ReporteMio {
  id_reporte: number;
  motivo: string;
  motivoCodigo?: MotivoReporte | null;
  descripcion: string | null;
  estado_reporte: string;
  tipo_destino: string;
  fecha_reporte: string;
  fecha_resolucion: string | null;
  id_pedido: string;
  id_emisor: string;
  id_denunciado: string;
  id_admin: string | null;
  pedido: {
    id_pedido: string;
    estado: string;
    codigoAlfanumerico: string;
    total: number | string;
    formaPago: string;
    comercio: {
      idComercio: string;
      usuario: { nombre: string; apellido: string };
    } | null;
  } | null;
  denunciado: { id: string; nombre: string; apellido: string };
}

export interface MisReportesResponse {
  data: ReporteMio[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export const reportesApi = {
  pedidosComerciante: (token: string) =>
    api<PedidoReportableComerciante[]>('/reports/merchant-orders', { token }),

  crear: (
    token: string,
    data: {
      idPedido: string;
      motivoCodigo: MotivoReporte;
      descripcion: string;
      tipo_destino: 'COMERCIO' | 'CLIENTE';
    },
  ) =>
    api<ReporteCreado>('/reports', { method: 'POST', body: data, token }),

  misReportes: (
    token: string,
    query?: { page?: number; limit?: number; estado?: string },
  ) => {
    const params = new URLSearchParams();
    if (query?.page) params.set('page', String(query.page));
    if (query?.limit) params.set('limit', String(query.limit));
    if (query?.estado) params.set('estado', query.estado);
    const qs = params.toString();
    return api<MisReportesResponse>(
      `/reports/my-reports${qs ? `?${qs}` : ''}`,
      { token },
    );
  },
};

export interface AdminKpis {
  altasPendientes: number;
  altasAprobadas30Dias: number;
  bajasSolicitadas: number;
  denunciasAbiertas: number;
}

export interface AdminUsuario {
  id: string;
  dni: string;
  nombre: string;
  apellido: string;
  email: string;
  telefono?: string;
  rol: Rol;
  estado: EstadoUsuario;
  createdAt?: string;
  updatedAt?: string;
  direcciones?: Direccion[];
  comercio?: {
    cuit: string;
    razonSocial: string;
    nombreFantasia: string;
  } | null;
}

export interface AdminAlta {
  idComercio: string;
  usuarioId: string;
  mercadoPagoVinculado: boolean;
  reputacionPromedio: number;
  totalCalificaciones: number;
  nombreFantasia: string;
  razonSocial: string;
  cuit: string;
  telefono: string;
  descripcion?: string | null;
  calle: string;
  numero: string;
  piso?: string | null;
  localidad: string;
  provincia: string;
  codigoPostal?: string | null;
  latitud: number | string;
  longitud: number | string;
  estado:
  | 'PENDIENTE_VERIFICACION'
  | 'HABILITADO'
  | 'DOCUMENTACION_RECHAZADA'
  | 'SUSPENDIDO'
  | 'ELIMINADO';
  resueltoPorId: string | null;
  resueltoEn: string | null;
  motivoRechazo: string | null;
  resueltoPor?: {
    id: string;
    nombre: string;
    apellido: string;
    email: string;
  } | null;
  usuario: AdminUsuario & { direcciones: Direccion[] };
}

export type EstadoBaja = 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';

export interface AdminBaja {
  id: string;
  usuarioId: string;
  motivo: string;
  estado: EstadoBaja;
  observaciones: string | null;
  resueltoEn: string | null;
  resueltoPor?: {
    id: string;
    nombre: string;
    apellido: string;
    email: string;
  } | null;
  createdAt: string;
  updatedAt: string;
  pedidosCompletados: number;
  saldoTarifas: number;
  usuario: AdminUsuario;
}

export type EstadoDenuncia =
  | 'PENDIENTE_REVISION'
  | 'BAJO_INVESTIGACION'
  | 'RESUELTO'
  | 'DESESTIMADO';

export interface AdminDenuncia {
  id_reporte: number;
  motivo: string;
  motivoCodigo?: MotivoReporte | null;
  descripcion: string | null;
  estado_reporte: EstadoDenuncia;
  tipo_destino: 'COMERCIO' | 'CLIENTE';
  fecha_reporte: string;
  fecha_resolucion: string | null;
  id_pedido: string;
  id_emisor: string;
  id_denunciado: string;
  id_admin: string | null;
  pedido: {
    id_pedido: string;
    estado: EstadoPedido;
    codigoAlfanumerico: string;
    total: number | string;
    formaPago: string;
    items: {
      id_pedido_item: string;
      cantidad: number;
      subtotal: number | string;
      producto: { titulo: string };
    }[];
  } | null;
  emisor: AdminUsuario;
  denunciado: AdminUsuario;
  admin: AdminUsuario | null;
  registro: {
    total: number;
    abiertas: number;
    resueltas: number;
    desestimadas: number;
  };
}

export type AlcanceSancion = 'CUENTA' | 'PUBLICACION';

export interface AdminNotificacion {
  enviada: boolean;
  aviso?: string;
}

export interface AdminNotificacionesCierre {
  emisor: AdminNotificacion;
  denunciado: AdminNotificacion;
}

function construirQuery(query: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value && value !== 'todos') params.set(key, value);
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export const adminApi = {
  kpis: (token: string) => api<AdminKpis>('/admin/kpis', { token }),

  altas: (token: string, query?: { search?: string; estado?: string }) =>
    api<AdminAlta[]>(`/admin/altas${construirQuery(query ?? {})}`, { token }),

  aprobarAlta: (token: string, idComercio: string) =>
    api<AdminUsuario & { notificacion: AdminNotificacion }>(
      `/admin/altas/${encodeURIComponent(idComercio)}/aprobar`,
      { method: 'PATCH', token },
    ),

  rechazarAlta: (token: string, idComercio: string, motivo: string) =>
    api<AdminUsuario & { notificacion: AdminNotificacion }>(
      `/admin/altas/${encodeURIComponent(idComercio)}/rechazar`,
      { method: 'PATCH', body: { motivo }, token },
    ),

  bajas: (token: string, query?: { estado?: string }) =>
    api<AdminBaja[]>(`/admin/bajas${construirQuery(query ?? {})}`, { token }),

  aprobarBaja: (token: string, id: string) =>
    api<{ message: string }>(
      `/admin/bajas/${encodeURIComponent(id)}/aprobar`,
      { method: 'PATCH', token },
    ),

  rechazarBaja: (token: string, id: string, observaciones?: string) =>
    api<{ message: string }>(
      `/admin/bajas/${encodeURIComponent(id)}/rechazar`,
      {
        method: 'PATCH',
        body: observaciones ? { observaciones } : {},
        token,
      },
    ),

  denuncias: (token: string, query?: { search?: string; estado?: string }) =>
    api<AdminDenuncia[]>(`/admin/denuncias${construirQuery(query ?? {})}`, { token }),

  toggleInvestigacion: (token: string, id: number) =>
    api<Pick<AdminDenuncia, 'id_reporte' | 'estado_reporte'>>(
      `/admin/denuncias/${id}/investigacion`,
      { method: 'PATCH', token },
    ),

  desestimarDenuncia: (token: string, id: number) =>
    api<{ success: true; notificaciones: AdminNotificacionesCierre }>(
      `/admin/denuncias/${id}/desestimar`,
      { method: 'PATCH', token },
    ),

  resolverDenuncia: (token: string, id: number) =>
    api<{ success: true; notificaciones: AdminNotificacionesCierre }>(
      `/admin/denuncias/${id}/resolver`,
      { method: 'PATCH', token },
    ),

  sancionarDenuncia: (
    token: string,
    id: number,
    alcance: AlcanceSancion = 'CUENTA',
  ) =>
    api<{
      reporte: Pick<AdminDenuncia, 'id_reporte' | 'estado_reporte'>;
      usuario?: AdminUsuario;
      denunciasCerradas?: number;
      productosEliminados?: number;
      notificacion: AdminNotificacion;
      notificacionEmisor: AdminNotificacion;
    }>(`/admin/denuncias/${id}/sancionar`, {
      method: 'PATCH',
      body: { alcance },
      token,
    }),

  rehabilitarUsuario: (token: string, idUsuario: string) =>
    api<AdminUsuario>(
      `/admin/usuarios/${encodeURIComponent(idUsuario)}/rehabilitar`,
      { method: 'PATCH', token },
    ),
};
