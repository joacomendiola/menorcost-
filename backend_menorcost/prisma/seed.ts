import 'dotenv/config';
import { hash } from 'bcryptjs';
import { copyFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import type {
  EstadoComercio,
  EstadoPedido,
  EstadoProducto,
  EstadoReporte,
  EstadoSolicitudBaja,
  EstadoUsuario,
  MotivoReporte,
  Rol,
  TipoDestinoReporte,
} from '../src/generated/prisma/enums.js';

type CategoriaSeed = {
  nombre: string;
  slug: string;
  orden: number;
  subcategorias: Array<{
    nombre: string;
    slug: string;
    orden: number;
  }>;
};

const categorias: CategoriaSeed[] = [
  {
    nombre: 'Almacén',
    slug: 'almacen',
    orden: 1,
    subcategorias: [
      { nombre: 'Aceites y conservas', slug: 'aceites-y-conservas', orden: 1 },
      { nombre: 'Arroz y pastas', slug: 'arroz-y-pastas', orden: 2 },
      { nombre: 'Harinas y legumbres', slug: 'harinas-y-legumbres', orden: 3 },
      { nombre: 'Condimentos', slug: 'condimentos', orden: 4 },
    ],
  },
  {
    nombre: 'Lácteos',
    slug: 'lacteos',
    orden: 2,
    subcategorias: [
      { nombre: 'Leches', slug: 'leches', orden: 1 },
      { nombre: 'Yogures', slug: 'yogures', orden: 2 },
      { nombre: 'Quesos', slug: 'quesos', orden: 3 },
      { nombre: 'Manteca y crema', slug: 'manteca-y-crema', orden: 4 },
    ],
  },
  {
    nombre: 'Fiambrería',
    slug: 'fiambreria',
    orden: 3,
    subcategorias: [
      { nombre: 'Jamones', slug: 'jamones', orden: 1 },
      { nombre: 'Embutidos', slug: 'embutidos', orden: 2 },
      { nombre: 'Picadas', slug: 'picadas', orden: 3 },
    ],
  },
  {
    nombre: 'Bebidas',
    slug: 'bebidas',
    orden: 4,
    subcategorias: [
      { nombre: 'Gaseosas', slug: 'gaseosas', orden: 1 },
      { nombre: 'Aguas y jugos', slug: 'aguas-y-jugos', orden: 2 },
      { nombre: 'Cervezas', slug: 'cervezas', orden: 3 },
      { nombre: 'Vinos', slug: 'vinos', orden: 4 },
    ],
  },
  {
    nombre: 'Golosinas',
    slug: 'golosinas',
    orden: 5,
    subcategorias: [
      { nombre: 'Chocolates', slug: 'chocolates', orden: 1 },
      { nombre: 'Galletitas', slug: 'galletitas', orden: 2 },
      { nombre: 'Caramelos', slug: 'caramelos', orden: 3 },
    ],
  },
  {
    nombre: 'Panadería',
    slug: 'panaderia',
    orden: 6,
    subcategorias: [
      { nombre: 'Panes', slug: 'panes', orden: 1 },
      {
        nombre: 'Facturas y medialunas',
        slug: 'facturas-y-medialunas',
        orden: 2,
      },
      { nombre: 'Tortas', slug: 'tortas', orden: 3 },
    ],
  },
  {
    nombre: 'Limpieza',
    slug: 'limpieza',
    orden: 7,
    subcategorias: [
      { nombre: 'Detergentes', slug: 'detergentes', orden: 1 },
      { nombre: 'Limpiadores', slug: 'limpiadores', orden: 2 },
      { nombre: 'Papel higiénico', slug: 'papel-higienico', orden: 3 },
    ],
  },
];

const CONFIG_COMISION_INICIAL_ID = '00000000-0000-4000-8000-000000000001';
const COMISION_MENORCOST_INICIAL = '0.1000'; // 10 %
const PASSWORD_DEMO = 'Password123';
const DESCRIPCION_COMERCIO_DEMO =
  'Comercio demo para probar búsqueda y exploración.';
const LOGO_COMERCIO_DEMO = '/uploads/logo-test.png';

const SEED_IMAGENES_DIR = resolve(
  process.cwd(),
  '..',
  'imagenes_productos_comercios',
);
const UPLOADS_DIR = resolve(process.env.UPLOAD_DIR ?? 'uploads');

const FRANJAS_LUNES_A_VIERNES = [{ desde: '09:00', hasta: '20:00' }];
const FRANJAS_SABADO = [{ desde: '09:00', hasta: '14:00' }];
const FRANJAS_MANANA_TARDE = [
  { desde: '09:00', hasta: '13:00' },
  { desde: '16:00', hasta: '20:00' },
];
const FRANJAS_TARDE_NOCHE = [{ desde: '10:00', hasta: '22:00' }];

type ImagenSeed = {
  origen: string;
  archivo: string;
};

async function prepararImagenSeed(
  imagen: ImagenSeed,
  origenDir = SEED_IMAGENES_DIR,
): Promise<string> {
  await mkdir(UPLOADS_DIR, { recursive: true });
  await copyFile(
    resolve(origenDir, imagen.origen),
    resolve(UPLOADS_DIR, imagen.archivo),
  );
  return `/uploads/${imagen.archivo}`;
}

interface OfertaSeed {
  id: string;
  comercio: string;
  categoria: string;
  titulo: string;
  descripcion: string;
  precioLista: string;
  precioBaseNeto: string;
  precioPublico: string;
  vencimiento: number;
  imagen?: ImagenSeed;
}

function fechaVencimiento(diasDesdeHoy: number): Date {
  const hoy = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const fecha = new Date(`${hoy}T00:00:00.000Z`);
  fecha.setUTCDate(fecha.getUTCDate() + diasDesdeHoy);
  return fecha;
}

async function seedBase(prisma: PrismaClient): Promise<string> {
  let totalCategorias = 0;
  const rubros: Array<{
    id: string;
    nombre: string;
    slug: string;
    orden: number;
    subcategorias: number;
  }> = [];

  for (const categoria of categorias) {
    const { subcategorias, ...datos } = categoria;
    const rubro = await prisma.categoria.upsert({
      where: { slug: datos.slug },
      update: {
        nombre: datos.nombre,
        orden: datos.orden,
        activa: true,
        categoriaPadreId: null,
      },
      create: {
        ...datos,
        activa: true,
        categoriaPadreId: null,
      },
    });

    totalCategorias += 1;

    for (const subcategoria of subcategorias) {
      await prisma.categoria.upsert({
        where: { slug: subcategoria.slug },
        update: {
          nombre: subcategoria.nombre,
          orden: subcategoria.orden,
          activa: true,
          categoriaPadreId: rubro.idCategoria,
        },
        create: {
          ...subcategoria,
          activa: true,
          categoriaPadreId: rubro.idCategoria,
        },
      });

      totalCategorias += 1;
    }

    rubros.push({
      id: rubro.idCategoria,
      nombre: rubro.nombre,
      slug: rubro.slug,
      orden: rubro.orden,
      subcategorias: subcategorias.length,
    });
  }

  console.log(`Categorías sincronizadas: ${totalCategorias}`);
  console.table(rubros);

  const passwordDemoHash = await hash(PASSWORD_DEMO, 10);
  const clienteDemo = await prisma.usuario.upsert({
    where: {
      email: 'cliente@test.com',
    },
    update: {
      dni: '20123457',
      nombre: 'Cliente',
      apellido: 'Demo',
      telefono: '+54 2901 555556',
      fechaNacimiento: new Date('1995-05-20T00:00:00.000Z'),
      passwordHash: passwordDemoHash,
      rol: 'CLIENTE',
      estado: 'HABILITADO',
      deletedAt: null,
    },
    create: {
      id: '00000000-0000-4000-8000-000000000120',
      dni: '20123457',
      nombre: 'Cliente',
      apellido: 'Demo',
      email: 'cliente@test.com',
      telefono: '+54 2901 555556',
      fechaNacimiento: new Date('1995-05-20T00:00:00.000Z'),
      passwordHash: passwordDemoHash,
      rol: 'CLIENTE',
      estado: 'HABILITADO',
    },
  });

  const clienteOcasional = await prisma.usuario.upsert({
    where: { email: 'cliente.ocasional@test.com' },
    update: {
      dni: '20123459',
      nombre: 'Sofía',
      apellido: 'Vecina',
      telefono: '+54 2901 555558',
      fechaNacimiento: new Date('1998-08-12T00:00:00.000Z'),
      passwordHash: passwordDemoHash,
      rol: 'CLIENTE',
      estado: 'HABILITADO',
      deletedAt: null,
    },
    create: {
      id: '00000000-0000-4000-8000-000000000900',
      dni: '20123459',
      nombre: 'Sofía',
      apellido: 'Vecina',
      email: 'cliente.ocasional@test.com',
      telefono: '+54 2901 555558',
      fechaNacimiento: new Date('1998-08-12T00:00:00.000Z'),
      passwordHash: passwordDemoHash,
      rol: 'CLIENTE',
      estado: 'HABILITADO',
    },
  });

  console.log(`Cliente demo sincronizado: ${clienteDemo.email}`);

  await prisma.direccion.updateMany({
    where: { usuarioId: clienteDemo.id, deletedAt: null },
    data: { esPredeterminada: false },
  });
  await prisma.direccion.upsert({
    where: { id: '00000000-0000-4000-8000-000000000121' },
    update: {
      usuarioId: clienteDemo.id,
      etiqueta: 'Casa',
      calle: 'Avenida San Martín',
      numero: '1200',
      localidad: 'Ushuaia',
      descripcion: 'Dirección de prueba para explorar por cercanía',
        latitud: '-54.808912',
        longitud: '-68.314511',
      esPredeterminada: true,
      deletedAt: null,
    },
    create: {
      id: '00000000-0000-4000-8000-000000000121',
      usuarioId: clienteDemo.id,
      etiqueta: 'Casa',
      calle: 'Avenida San Martín',
      numero: '1200',
      localidad: 'Ushuaia',
      descripcion: 'Dirección de prueba para explorar por cercanía',
        latitud: '-54.808912',
        longitud: '-68.314511',
      esPredeterminada: true,
    },
  });

  const rubrosDemo = await prisma.categoria.findMany({
    where: { activa: true, categoriaPadreId: { not: null } },
    select: { idCategoria: true, slug: true },
  });
  const categoriasPorSlug = new Map(
    rubrosDemo.map((categoria) => [categoria.slug, categoria.idCategoria]),
  );
  const obtenerCategoria = (slug: string): string => {
    const id = categoriasPorSlug.get(slug);
    if (!id) throw new Error(`Falta la subcategoría activa ${slug}`);
    return id;
  };

  const comerciosDemo = [
    {
      id: '00000000-0000-4000-8000-000000000131',
      userId: '00000000-0000-4000-8000-000000000130',
      dni: '20123460',
      email: 'comercio.centro@test.com',
      nombre: 'Comercio Centro',
      apellido: 'Demo',
      nombreFantasia: 'Almacén del Centro',
      razonSocial: 'Almacén del Centro S.R.L.',
      cuit: '30-12345678-1',
      googlePlaceId: 'menorcost-demo-centro',
      numero: '1250',
      calle: 'Avenida San Martín',
      localidad: 'Ushuaia',
      provincia: 'Tierra del Fuego',
      codigoPostal: '9410',
      telefono: '+54 2901 555550',
      latitud: '-54.809052',
      longitud: '-68.315062',
      abierto: true,
      descripcion: DESCRIPCION_COMERCIO_DEMO,
      logoUrl: LOGO_COMERCIO_DEMO,
      portadaUrl: null as string | null,
      horarios: [] as Array<{ diaSemana: number; horaInicio: string; horaFin: string }>,
      franjas: [] as Array<{ diaSemana: number; horaInicio: string; horaFin: string }>,
    },
    {
      id: '00000000-0000-4000-8000-000000000141',
      userId: '00000000-0000-4000-8000-000000000140',
      dni: '20123461',
      email: 'comercio.barrio@test.com',
      nombre: 'Comercio Barrio',
      apellido: 'Demo',
      nombreFantasia: 'Mercado del Barrio',
      razonSocial: 'Mercado del Barrio S.R.L.',
      cuit: '30-12345679-9',
      googlePlaceId: 'menorcost-demo-barrio',
      calle: 'Kuanip',
      numero: '1294',
      localidad: 'Ushuaia',
      provincia: 'Tierra del Fuego',
      codigoPostal: '9410',
      telefono: '+54 2901 555551',
      latitud: '-54.819377',
      longitud: '-68.342616',
      abierto: false,
      descripcion: DESCRIPCION_COMERCIO_DEMO,
      logoUrl: LOGO_COMERCIO_DEMO,
      portadaUrl: null as string | null,
      horarios: [] as Array<{ diaSemana: number; horaInicio: string; horaFin: string }>,
      franjas: [] as Array<{ diaSemana: number; horaInicio: string; horaFin: string }>,
    },
    {
      id: '00000000-0000-4000-8000-000000000161',
      userId: '00000000-0000-4000-8000-000000000160',
      dni: '20123462',
      email: 'panaderia.fueguina@test.com',
      nombre: 'Panaderia',
      apellido: 'Fueguina',
      nombreFantasia: 'Panadería Fueguina',
      razonSocial: 'Panadería Fueguina S.R.L.',
      cuit: '30-12345680-2',
      googlePlaceId: 'menorcost-demo-panaderia-fueguina',
      calle: 'Gobernador Godoy',
      numero: '45',
      localidad: 'Ushuaia',
      provincia: 'Tierra del Fuego',
      codigoPostal: '9410',
      telefono: '+54 2901 555560',
      latitud: '-54.806742',
      longitud: '-68.305508',
      abierto: true,
      descripcion:
        'Panadería artesanal con panes, facturas y tortas recién horneadas.',
      logo: { origen: 'logo_pan.jpeg', archivo: 'seed-panaderia-fueguina-logo.jpeg' },
      portada: {
        origen: 'portada_panaderia.jpeg',
        archivo: 'seed-panaderia-fueguina-portada.jpeg',
      },
      horarios: [
        { diaSemana: 1, horaInicio: '07:00', horaFin: '20:00' },
        { diaSemana: 2, horaInicio: '07:00', horaFin: '20:00' },
        { diaSemana: 3, horaInicio: '07:00', horaFin: '20:00' },
        { diaSemana: 4, horaInicio: '07:00', horaFin: '20:00' },
        { diaSemana: 5, horaInicio: '07:00', horaFin: '20:00' },
        { diaSemana: 6, horaInicio: '08:00', horaFin: '14:00' },
      ],
      franjas: [
        { diaSemana: 1, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 1, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 2, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 2, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 3, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 3, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 4, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 4, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 5, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 5, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 6, horaInicio: '09:00', horaFin: '14:00' },
      ],
    },
    {
      id: '00000000-0000-4000-8000-000000000171',
      userId: '00000000-0000-4000-8000-000000000170',
      dni: '20123463',
      email: 'fiambreria.losandes@test.com',
      nombre: 'Fiambreria',
      apellido: 'Los Andes',
      nombreFantasia: 'Fiambrería Los Andes',
      razonSocial: 'Fiambrería Los Andes S.R.L.',
      cuit: '30-12345681-0',
      googlePlaceId: 'menorcost-demo-fiambreria-los-andes',
      calle: 'Avenida Maipú',
      numero: '890',
      localidad: 'Ushuaia',
      provincia: 'Tierra del Fuego',
      codigoPostal: '9410',
      telefono: '+54 2901 555561',
      latitud: '-54.810918',
      longitud: '-68.322301',
      abierto: true,
      descripcion:
        'Fiambrería con fiambres, quesos y picadas listas para retirar.',
      logo: {
        origen: 'fiambreria.jpeg',
        archivo: 'seed-fiambreria-los-andes-logo.jpeg',
      },
      portada: {
        origen: 'portada_fiambreria.jpeg',
        archivo: 'seed-fiambreria-los-andes-portada.jpeg',
      },
      horarios: [
        { diaSemana: 1, horaInicio: '09:00', horaFin: '20:00' },
        { diaSemana: 2, horaInicio: '09:00', horaFin: '20:00' },
        { diaSemana: 3, horaInicio: '09:00', horaFin: '20:00' },
        { diaSemana: 4, horaInicio: '09:00', horaFin: '20:00' },
        { diaSemana: 5, horaInicio: '09:00', horaFin: '20:00' },
        { diaSemana: 6, horaInicio: '09:00', horaFin: '14:00' },
      ],
      franjas: [
        { diaSemana: 1, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 1, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 2, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 2, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 3, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 3, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 4, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 4, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 5, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 5, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 6, horaInicio: '09:00', horaFin: '14:00' },
      ],
    },
    {
      id: '00000000-0000-4000-8000-000000000181',
      userId: '00000000-0000-4000-8000-000000000180',
      dni: '20123464',
      email: 'distribuidora.beagle@test.com',
      nombre: 'Distribuidora',
      apellido: 'Beagle',
      nombreFantasia: 'Distribuidora Beagle',
      razonSocial: 'Distribuidora Beagle S.R.L.',
      cuit: '30-12345682-9',
      googlePlaceId: 'menorcost-demo-distribuidora-beagle',
      calle: 'Perito Moreno',
      numero: '1520',
      localidad: 'Ushuaia',
      provincia: 'Tierra del Fuego',
      codigoPostal: '9410',
      telefono: '+54 2901 555562',
      latitud: '-54.802153',
      longitud: '-68.289532',
      abierto: true,
      descripcion:
        'Distribuidora de bebidas con gaseosas, aguas y cervezas para retiro.',
      logo: {
        origen: 'distribuidora.jpeg',
        archivo: 'seed-distribuidora-beagle-logo.jpeg',
      },
      portada: {
        origen: 'portada_distribuidora.jpeg',
        archivo: 'seed-distribuidora-beagle-portada.jpeg',
      },
      horarios: [
        { diaSemana: 1, horaInicio: '10:00', horaFin: '22:00' },
        { diaSemana: 2, horaInicio: '10:00', horaFin: '22:00' },
        { diaSemana: 3, horaInicio: '10:00', horaFin: '22:00' },
        { diaSemana: 4, horaInicio: '10:00', horaFin: '22:00' },
        { diaSemana: 5, horaInicio: '10:00', horaFin: '22:00' },
        { diaSemana: 6, horaInicio: '10:00', horaFin: '22:00' },
      ],
      franjas: [
        { diaSemana: 1, horaInicio: '10:00', horaFin: '14:00' },
        { diaSemana: 1, horaInicio: '16:00', horaFin: '22:00' },
        { diaSemana: 2, horaInicio: '10:00', horaFin: '14:00' },
        { diaSemana: 2, horaInicio: '16:00', horaFin: '22:00' },
        { diaSemana: 3, horaInicio: '10:00', horaFin: '14:00' },
        { diaSemana: 3, horaInicio: '16:00', horaFin: '22:00' },
        { diaSemana: 4, horaInicio: '10:00', horaFin: '14:00' },
        { diaSemana: 4, horaInicio: '16:00', horaFin: '22:00' },
        { diaSemana: 5, horaInicio: '10:00', horaFin: '14:00' },
        { diaSemana: 5, horaInicio: '16:00', horaFin: '22:00' },
        { diaSemana: 6, horaInicio: '10:00', horaFin: '14:00' },
        { diaSemana: 6, horaInicio: '16:00', horaFin: '22:00' },
      ],
    },
    {
      id: '00000000-0000-4000-8000-000000000191',
      userId: '00000000-0000-4000-8000-000000000190',
      dni: '20123465',
      email: 'limpieza.austral@test.com',
      nombre: 'Limpieza',
      apellido: 'Austral',
      nombreFantasia: 'Limpieza Austral',
      razonSocial: 'Limpieza Austral S.R.L.',
      cuit: '30-12345683-7',
      googlePlaceId: 'menorcost-demo-limpieza-austral',
      calle: '25 de Mayo',
      numero: '340',
      localidad: 'Ushuaia',
      provincia: 'Tierra del Fuego',
      codigoPostal: '9410',
      telefono: '+54 2901 555563',
      latitud: '-54.813765',
      longitud: '-68.328421',
      abierto: true,
      descripcion:
        'Productos de limpieza y cuidado del hogar con retiro en el local.',
      logo: {
        origen: 'limpieza.jpeg',
        archivo: 'seed-limpieza-austral-logo.jpeg',
      },
      portada: {
        origen: 'portada_limpieza.jpeg',
        archivo: 'seed-limpieza-austral-portada.jpeg',
      },
      horarios: [
        { diaSemana: 1, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 1, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 2, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 2, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 3, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 3, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 4, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 4, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 5, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 5, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 6, horaInicio: '09:00', horaFin: '14:00' },
      ],
      franjas: [
        { diaSemana: 1, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 1, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 2, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 2, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 3, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 3, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 4, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 4, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 5, horaInicio: '09:00', horaFin: '13:00' },
        { diaSemana: 5, horaInicio: '16:00', horaFin: '20:00' },
        { diaSemana: 6, horaInicio: '09:00', horaFin: '14:00' },
      ],
    },
    {
      id: '00000000-0000-4000-8000-000000000211',
      userId: '00000000-0000-4000-8000-000000000210',
      dni: '20123466',
      email: 'kiosco.findelmundo@test.com',
      nombre: 'Kiosco',
      apellido: 'Fin del Mundo',
      nombreFantasia: 'Kiosco Fin del Mundo',
      razonSocial: 'Kiosco Fin del Mundo S.R.L.',
      cuit: '30-12345684-5',
      googlePlaceId: 'menorcost-demo-kiosco-fin-del-mundo',
      calle: 'Gobernador Paz',
      numero: '210',
      localidad: 'Ushuaia',
      provincia: 'Tierra del Fuego',
      codigoPostal: '9410',
      telefono: '+54 2901 555564',
      latitud: '-54.807821',
      longitud: '-68.309874',
      abierto: true,
      descripcion:
        'Kiosco de golosinas, chocolates y snacks para retirar en el barrio.',
      logo: {
        origen: 'kiosco.jpeg',
        archivo: 'seed-kiosco-fin-del-mundo-logo.jpeg',
      },
      portada: {
        origen: 'portada_kiosco.jpeg',
        archivo: 'seed-kiosco-fin-del-mundo-portada.jpeg',
      },
      horarios: [
        { diaSemana: 1, horaInicio: '10:00', horaFin: '22:00' },
        { diaSemana: 2, horaInicio: '10:00', horaFin: '22:00' },
        { diaSemana: 3, horaInicio: '10:00', horaFin: '22:00' },
        { diaSemana: 4, horaInicio: '10:00', horaFin: '22:00' },
        { diaSemana: 5, horaInicio: '10:00', horaFin: '22:00' },
        { diaSemana: 6, horaInicio: '10:00', horaFin: '22:00' },
        { diaSemana: 0, horaInicio: '12:00', horaFin: '20:00' },
      ],
      franjas: [
        { diaSemana: 1, horaInicio: '10:00', horaFin: '14:00' },
        { diaSemana: 1, horaInicio: '16:00', horaFin: '22:00' },
        { diaSemana: 2, horaInicio: '10:00', horaFin: '14:00' },
        { diaSemana: 2, horaInicio: '16:00', horaFin: '22:00' },
        { diaSemana: 3, horaInicio: '10:00', horaFin: '14:00' },
        { diaSemana: 3, horaInicio: '16:00', horaFin: '22:00' },
        { diaSemana: 4, horaInicio: '10:00', horaFin: '14:00' },
        { diaSemana: 4, horaInicio: '16:00', horaFin: '22:00' },
        { diaSemana: 5, horaInicio: '10:00', horaFin: '14:00' },
        { diaSemana: 5, horaInicio: '16:00', horaFin: '22:00' },
        { diaSemana: 6, horaInicio: '10:00', horaFin: '14:00' },
        { diaSemana: 6, horaInicio: '16:00', horaFin: '22:00' },
        { diaSemana: 0, horaInicio: '12:00', horaFin: '20:00' },
      ],
    },
    {
      id: '00000000-0000-4000-8000-000000000221',
      userId: '00000000-0000-4000-8000-000000000220',
      dni: '20123467',
      email: 'supermercado.unisur@test.com',
      nombre: 'Supermercado',
      apellido: 'UNISUR',
      nombreFantasia: 'Supermercado UNISUR',
      razonSocial: 'BDA Import S.R.L.',
      cuit: '30-71812594-0',
      googlePlaceId: 'menorcost-demo-supermercado-unisur',
      calle: 'Leandro Alem',
      numero: '797',
      localidad: 'Ushuaia',
      provincia: 'Tierra del Fuego',
      codigoPostal: '9410',
      telefono: '+54 2901 60-4695',
      latitud: '-54.799983',
      longitud: '-68.3145737',
      abierto: true,
      descripcion:
        'Supermercado con almacén, lácteos y frescos para compras de todos los días.',
      logo: {
        origen: 'UNISUR_logo.jpeg',
        archivo: 'seed-supermercado-unisur-logo.jpeg',
      },
      portada: {
        origen: 'portada_unisur.jpg',
        archivo: 'seed-supermercado-unisur-portada.jpg',
      },
      horarios: [
        { diaSemana: 0, horaInicio: '09:30', horaFin: '23:00' },
        { diaSemana: 1, horaInicio: '09:30', horaFin: '23:00' },
        { diaSemana: 2, horaInicio: '09:30', horaFin: '23:00' },
        { diaSemana: 3, horaInicio: '09:30', horaFin: '23:00' },
        { diaSemana: 4, horaInicio: '09:30', horaFin: '23:00' },
        { diaSemana: 5, horaInicio: '09:30', horaFin: '23:00' },
        { diaSemana: 6, horaInicio: '09:30', horaFin: '23:00' },
      ],
      franjas: [
        { diaSemana: 0, horaInicio: '09:30', horaFin: '14:00' },
        { diaSemana: 0, horaInicio: '16:00', horaFin: '23:00' },
        { diaSemana: 1, horaInicio: '09:30', horaFin: '14:00' },
        { diaSemana: 1, horaInicio: '16:00', horaFin: '23:00' },
        { diaSemana: 2, horaInicio: '09:30', horaFin: '14:00' },
        { diaSemana: 2, horaInicio: '16:00', horaFin: '23:00' },
        { diaSemana: 3, horaInicio: '09:30', horaFin: '14:00' },
        { diaSemana: 3, horaInicio: '16:00', horaFin: '23:00' },
        { diaSemana: 4, horaInicio: '09:30', horaFin: '14:00' },
        { diaSemana: 4, horaInicio: '16:00', horaFin: '23:00' },
        { diaSemana: 5, horaInicio: '09:30', horaFin: '14:00' },
        { diaSemana: 5, horaInicio: '16:00', horaFin: '23:00' },
        { diaSemana: 6, horaInicio: '09:30', horaFin: '14:00' },
        { diaSemana: 6, horaInicio: '16:00', horaFin: '23:00' },
      ],
    },
  ];

  const comerciosCreados = new Map<string, string>();
  for (const comercio of comerciosDemo) {
    const {
      id,
      userId,
      dni,
      email,
      nombre,
      apellido,
      logo,
      portada,
      horarios,
      franjas,
      ...datosComercio
    } = comercio as typeof comercio & {
      logo?: ImagenSeed;
      portada?: ImagenSeed;
      horarios: Array<{ diaSemana: number; horaInicio: string; horaFin: string }>;
      franjas: Array<{ diaSemana: number; horaInicio: string; horaFin: string }>;
    };

    if (!id) throw new Error('Cada comercio demo debe tener un ID.');

    await prisma.usuario.upsert({
      where: { email },
      update: {
        dni,
        nombre,
        apellido,
        telefono: datosComercio.telefono,
        fechaNacimiento: new Date('1988-04-15T00:00:00.000Z'),
        passwordHash: passwordDemoHash,
        rol: 'COMERCIANTE',
        estado: 'HABILITADO',
        deletedAt: null,
      },
      create: {
        id: userId,
        dni,
        nombre,
        apellido,
        email,
        telefono: datosComercio.telefono,
        fechaNacimiento: new Date('1988-04-15T00:00:00.000Z'),
        passwordHash: passwordDemoHash,
        rol: 'COMERCIANTE',
        estado: 'HABILITADO',
      },
    });

    const logoUrl = logo
      ? await prepararImagenSeed(logo)
      : datosComercio.logoUrl;
    const portadaUrl = portada
      ? await prepararImagenSeed(portada)
      : datosComercio.portadaUrl;
    if (!logoUrl) {
      throw new Error(`El comercio demo ${email} debe tener un logo.`);
    }

    const comercioCreado = await prisma.comercio.upsert({
      where: { userId },
      update: {
        ...datosComercio,
        logoUrl,
        portadaUrl,
        estado: 'HABILITADO',
        mercadoPagoVinculado: true,
      },
      create: {
        idComercio: id,
        userId,
        ...datosComercio,
        logoUrl,
        portadaUrl,
        mercadoPagoVinculado: true,
        estado: 'HABILITADO',
      },
    });

    await prisma.horarioAtencion.deleteMany({
      where: { comercioId: comercioCreado.idComercio },
    });
    if (horarios.length > 0) {
      await prisma.horarioAtencion.createMany({
        data: horarios.map((horario) => ({
          comercioId: comercioCreado.idComercio,
          ...horario,
        })),
      });
    }

    await prisma.franjaRetiro.updateMany({
      where: { comercioId: comercioCreado.idComercio },
      data: { activa: false },
    });
    for (const franja of franjas) {
      const existente = await prisma.franjaRetiro.findFirst({
        where: { comercioId: comercioCreado.idComercio, ...franja },
      });
      if (existente) {
        await prisma.franjaRetiro.update({
          where: { id: existente.id },
          data: { activa: true },
        });
      } else {
        await prisma.franjaRetiro.create({
          data: {
            comercioId: comercioCreado.idComercio,
            ...franja,
            activa: true,
          },
        });
      }
    }

    comerciosCreados.set(email, comercioCreado.idComercio);
  }

  const ofertasDemo: OfertaSeed[] = [
    {
      id: '00000000-0000-4000-8000-000000000151',
      comercio: 'comercio.centro@test.com',
      categoria: 'aceites-y-conservas',
      titulo: 'Aceite de girasol 900 ml',
      descripcion: 'Oferta de almacén válida hasta hoy inclusive.',
      precioLista: '5000.00',
      precioBaseNeto: '2800.00',
      precioPublico: '3500.00',
      vencimiento: 0,
    },
    {
      id: '00000000-0000-4000-8000-000000000152',
      comercio: 'comercio.centro@test.com',
      categoria: 'leches',
      titulo: 'Leche entera 1 litro',
      descripcion: 'Oferta de lácteos para búsqueda por producto.',
      precioLista: '3200.00',
      precioBaseNeto: '2000.00',
      precioPublico: '2500.00',
      vencimiento: 10,
    },
    {
      id: '00000000-0000-4000-8000-000000000153',
      comercio: 'comercio.barrio@test.com',
      categoria: 'gaseosas',
      titulo: 'Gaseosa cola 2.25 litros',
      descripcion:
        'Oferta en comercio cerrado para probar el filtro operativo.',
      precioLista: '4000.00',
      precioBaseNeto: '2100.00',
      precioPublico: '2800.00',
      vencimiento: 20,
    },
    {
      id: '00000000-0000-4000-8000-000000000154',
      comercio: 'comercio.centro@test.com',
      categoria: 'yogures',
      titulo: 'Yogur de frutilla 190 g',
      descripcion: 'Segunda oferta del mismo local para agrupar marcadores.',
      precioLista: '1800.00',
      precioBaseNeto: '1000.00',
      precioPublico: '1250.00',
      vencimiento: 5,
    },
    {
      id: '00000000-0000-4000-8000-000000000161',
      comercio: 'panaderia.fueguina@test.com',
      categoria: 'panes',
      titulo: 'Pan de masa madre 700 g',
      descripcion: 'Hogaza artesanal de masa madre, ideal para el día.',
      precioLista: '2800.00',
      precioBaseNeto: '1600.00',
      precioPublico: '2000.00',
      vencimiento: 2,
      imagen: {
        origen: 'hogaza_blanca_rebanado_de_masa_madre_1622_600x600.jpg',
        archivo: 'seed-producto-panaderia-fueguina-pan-masa-madre.jpg',
      },
    },
    {
      id: '00000000-0000-4000-8000-000000000162',
      comercio: 'panaderia.fueguina@test.com',
      categoria: 'facturas-y-medialunas',
      titulo: 'Medialunas de manteca x12',
      descripcion: 'Docena de medialunas recién horneadas.',
      precioLista: '5500.00',
      precioBaseNeto: '3200.00',
      precioPublico: '4000.00',
      vencimiento: 1,
      imagen: {
        origen: 'imagen_medialunas.jpg',
        archivo: 'seed-producto-panaderia-fueguina-medialunas.jpg',
      },
    },
    {
      id: '00000000-0000-4000-8000-000000000163',
      comercio: 'panaderia.fueguina@test.com',
      categoria: 'tortas',
      titulo: 'Torta de chocolate familiar',
      descripcion: 'Torta de chocolate con ganache para 8 porciones.',
      precioLista: '12000.00',
      precioBaseNeto: '7600.00',
      precioPublico: '9500.00',
      vencimiento: 3,
      imagen: {
        origen: 'torta.jpg',
        archivo: 'seed-producto-panaderia-fueguina-torta-chocolate.jpg',
      },
    },
    {
      id: '00000000-0000-4000-8000-000000000164',
      comercio: 'fiambreria.losandes@test.com',
      categoria: 'jamones',
      titulo: 'Jamón cocido Paladini 500 g',
      descripcion: 'Jamón cocido feteado Paladini, listo para retirar.',
      precioLista: '6500.00',
      precioBaseNeto: '4000.00',
      precioPublico: '5000.00',
      vencimiento: 4,
      imagen: {
        origen: 'jamon_cocido.jpg',
        archivo: 'seed-producto-fiambreria-los-andes-jamon-cocido.jpg',
      },
    },
    {
      id: '00000000-0000-4000-8000-000000000165',
      comercio: 'fiambreria.losandes@test.com',
      categoria: 'embutidos',
      titulo: 'Salame Cagnoli 300 g',
      descripcion: 'Salame Cagnoli picado grueso, sabor intenso.',
      precioLista: '7000.00',
      precioBaseNeto: '4400.00',
      precioPublico: '5500.00',
      vencimiento: 12,
      imagen: {
        origen: 'embutido.png',
        archivo: 'seed-producto-fiambreria-los-andes-salame.png',
      },
    },
    {
      id: '00000000-0000-4000-8000-000000000166',
      comercio: 'fiambreria.losandes@test.com',
      categoria: 'picadas',
      titulo: 'Picada para 4 personas',
      descripcion: 'Tabla con quesos, jamón, salame y aceitunas.',
      precioLista: '18000.00',
      precioBaseNeto: '11200.00',
      precioPublico: '14000.00',
      vencimiento: 2,
      imagen: {
        origen: 'picada.jpg',
        archivo: 'seed-producto-fiambreria-los-andes-picada.jpg',
      },
    },
    {
      id: '00000000-0000-4000-8000-000000000167',
      comercio: 'distribuidora.beagle@test.com',
      categoria: 'gaseosas',
      titulo: 'Coca-Cola 2.25 L',
      descripcion: 'Botella grande de Coca-Cola para compartir, bien fría.',
      precioLista: '4200.00',
      precioBaseNeto: '2400.00',
      precioPublico: '3000.00',
      vencimiento: 30,
      imagen: {
        origen: 'coca_cola.jpg',
        archivo: 'seed-producto-distribuidora-beagle-coca-cola-2-25l.jpg',
      },
    },
    {
      id: '00000000-0000-4000-8000-000000000168',
      comercio: 'distribuidora.beagle@test.com',
      categoria: 'aguas-y-jugos',
      titulo: 'Agua mineral Villavicencio 1.5 L',
      descripcion: 'Agua mineral sin gas Villavicencio de 1,5 litros.',
      precioLista: '1800.00',
      precioBaseNeto: '960.00',
      precioPublico: '1200.00',
      vencimiento: 45,
      imagen: {
        origen: 'agua_villavicencio.jpeg',
        archivo: 'seed-producto-distribuidora-beagle-agua-mineral-1-5l.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-000000000169',
      comercio: 'distribuidora.beagle@test.com',
      categoria: 'cervezas',
      titulo: 'Cerveza Patagonia Amber Lager 500 ml',
      descripcion: 'Cerveza Patagonia Amber Lager en botella de 500 ml.',
      precioLista: '3500.00',
      precioBaseNeto: '2000.00',
      precioPublico: '2500.00',
      vencimiento: 25,
      imagen: {
        origen: 'patagonia-lager-del-sur.jpeg',
        archivo: 'seed-producto-distribuidora-beagle-cerveza-patagonia-500ml.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-00000000016a',
      comercio: 'limpieza.austral@test.com',
      categoria: 'detergentes',
      titulo: 'Detergente Ala 750 ml',
      descripcion: 'Detergente para vajilla Ala con alto rendimiento.',
      precioLista: '3200.00',
      precioBaseNeto: '1920.00',
      precioPublico: '2400.00',
      vencimiento: 180,
      imagen: {
        origen: 'ala.jpg',
        archivo: 'seed-producto-limpieza-austral-detergente-ala-750ml.jpg',
      },
    },
    {
      id: '00000000-0000-4000-8000-00000000016b',
      comercio: 'limpieza.austral@test.com',
      categoria: 'limpiadores',
      titulo: 'Limpiador Cif Multiuso 500 ml',
      descripcion: 'Limpiador multiuso Cif para superficies del hogar.',
      precioLista: '2900.00',
      precioBaseNeto: '1680.00',
      precioPublico: '2100.00',
      vencimiento: 180,
      imagen: {
        origen: 'Limpiador-Cif-Antibacterial-2-En-1-500-Ml-Gatillo-2-240885.jpeg',
        archivo: 'seed-producto-limpieza-austral-limpiador-cif-500ml.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-00000000016c',
      comercio: 'limpieza.austral@test.com',
      categoria: 'papel-higienico',
      titulo: 'Papel higiénico Elite x4 rollos',
      descripcion: 'Pack de 4 rollos de papel higiénico Elite doble hoja.',
      precioLista: '4500.00',
      precioBaseNeto: '2720.00',
      precioPublico: '3400.00',
      vencimiento: 365,
      imagen: {
        origen: 'papel_igienico.jpeg',
        archivo: 'seed-producto-limpieza-austral-papel-higienico-elite-4.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-00000000016d',
      comercio: 'kiosco.findelmundo@test.com',
      categoria: 'chocolates',
      titulo: 'Chocolate Milka con leche 100 g',
      descripcion: 'Tableta de chocolate Milka con leche para merienda.',
      precioLista: '2200.00',
      precioBaseNeto: '1280.00',
      precioPublico: '1600.00',
      vencimiento: 60,
      imagen: {
        origen: 'milka.jpg',
        archivo: 'seed-producto-kiosco-fin-del-mundo-chocolate-milka-100g.jpg',
      },
    },
    {
      id: '00000000-0000-4000-8000-00000000016e',
      comercio: 'kiosco.findelmundo@test.com',
      categoria: 'galletitas',
      titulo: 'Galletitas Bagley Surtidas 300 g',
      descripcion: 'Surtido de galletitas dulces Bagley para compartir.',
      precioLista: '2600.00',
      precioBaseNeto: '1520.00',
      precioPublico: '1900.00',
      vencimiento: 45,
      imagen: {
        origen: 'Galletitas-Surtido-Bagley-X398g-1-892707.jpeg',
        archivo: 'seed-producto-kiosco-fin-del-mundo-galletitas-bagley-300g.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-00000000016f',
      comercio: 'kiosco.findelmundo@test.com',
      categoria: 'caramelos',
      titulo: 'Caramelos Arcor Surtidos 500 g',
      descripcion: 'Bolsa de caramelos Arcor surtidos para kiosco.',
      precioLista: '3800.00',
      precioBaseNeto: '2240.00',
      precioPublico: '2800.00',
      vencimiento: 120,
      imagen: {
        origen: 'caramelos_arcor.jpeg',
        archivo: 'seed-producto-kiosco-fin-del-mundo-caramelos-arcor-500g.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001a1',
      comercio: 'panaderia.fueguina@test.com',
      categoria: 'panes',
      titulo: 'Baguette artesanal 250 g',
      descripcion: 'Baguette francesa crujiente, ideal para acompañar comidas.',
      precioLista: '2200.00',
      precioBaseNeto: '1280.00',
      precioPublico: '1600.00',
      vencimiento: 1,
      imagen: {
        origen: 'deliciosa-baguette-francesa-tabla.jpeg',
        archivo: 'seed-producto-panaderia-fueguina-baguette.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001a2',
      comercio: 'panaderia.fueguina@test.com',
      categoria: 'facturas-y-medialunas',
      titulo: 'Facturas surtidas x6',
      descripcion: 'Surtido de facturas recién horneadas para compartir.',
      precioLista: '4800.00',
      precioBaseNeto: '2800.00',
      precioPublico: '3500.00',
      vencimiento: 1,
      imagen: {
        origen: 'facturas.jpeg',
        archivo: 'seed-producto-panaderia-fueguina-facturas.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001a3',
      comercio: 'panaderia.fueguina@test.com',
      categoria: 'tortas',
      titulo: 'Cheesecake de frutos rojos',
      descripcion: 'Cheesecake cremoso con cobertura de frutos rojos.',
      precioLista: '14000.00',
      precioBaseNeto: '8800.00',
      precioPublico: '11000.00',
      vencimiento: 3,
      imagen: {
        origen: 'porcion_frutos_rojos.jpeg',
        archivo: 'seed-producto-panaderia-fueguina-cheesecake.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001a4',
      comercio: 'fiambreria.losandes@test.com',
      categoria: 'jamones',
      titulo: 'Jamón crudo feteado 200 g',
      descripcion: 'Jamón crudo feteado fino, listo para picadas y sándwiches.',
      precioLista: '9000.00',
      precioBaseNeto: '5600.00',
      precioPublico: '7000.00',
      vencimiento: 6,
      imagen: {
        origen: 'jamon_crudo.jpg',
        archivo: 'seed-producto-fiambreria-los-andes-jamon-crudo.jpg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001a5',
      comercio: 'fiambreria.losandes@test.com',
      categoria: 'embutidos',
      titulo: 'Mortadela Paladini 500 g',
      descripcion: 'Mortadela Paladini en pieza, ideal para sándwiches.',
      precioLista: '5500.00',
      precioBaseNeto: '3360.00',
      precioPublico: '4200.00',
      vencimiento: 10,
      imagen: {
        origen: 'Mortadela-Paladini-Familiar-X-300-Gr-Mortadela-Paladini-Familiar-300-Gr-1-2907.jpeg',
        archivo: 'seed-producto-fiambreria-los-andes-mortadela.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001a6',
      comercio: 'fiambreria.losandes@test.com',
      categoria: 'quesos',
      titulo: 'Queso tybo feteado 500 g',
      descripcion: 'Queso tybo suave feteado para picadas y comidas.',
      precioLista: '6800.00',
      precioBaseNeto: '4160.00',
      precioPublico: '5200.00',
      vencimiento: 15,
      imagen: {
        origen: 'queso_tybo.jpeg',
        archivo: 'seed-producto-fiambreria-los-andes-queso-tybo.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001a7',
      comercio: 'distribuidora.beagle@test.com',
      categoria: 'gaseosas',
      titulo: 'Sprite 2.25 L',
      descripcion: 'Gaseosa Sprite lima-limón botella de 2,25 litros.',
      precioLista: '4200.00',
      precioBaseNeto: '2400.00',
      precioPublico: '3000.00',
      vencimiento: 60,
      imagen: {
        origen: 'Gaseosa-Sprite-Lima-Lim-n-Botella-2-25L-1-74283.jpeg',
        archivo: 'seed-producto-distribuidora-beagle-sprite-2-25l.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001a8',
      comercio: 'distribuidora.beagle@test.com',
      categoria: 'aguas-y-jugos',
      titulo: 'Jugo Cepita naranja 1 L',
      descripcion: 'Jugo de naranja Cepita, ideal para acompañar comidas.',
      precioLista: '2600.00',
      precioBaseNeto: '1520.00',
      precioPublico: '1900.00',
      vencimiento: 30,
      imagen: {
        origen: 'cepita-naranja-tentacion-15L-scaled.jpg',
        archivo: 'seed-producto-distribuidora-beagle-jugo-cepita.jpg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001a9',
      comercio: 'distribuidora.beagle@test.com',
      categoria: 'vinos',
      titulo: 'Vino Malbec Trapiche 750 ml',
      descripcion: 'Vino tinto Malbec Trapiche, botella de 750 ml.',
      precioLista: '8500.00',
      precioBaseNeto: '5200.00',
      precioPublico: '6500.00',
      vencimiento: 365,
      imagen: {
        origen: 'botella-de-vino-trapiche-malbec-750ml-001.jpg',
        archivo: 'seed-producto-distribuidora-beagle-vino-trapiche.jpg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001aa',
      comercio: 'limpieza.austral@test.com',
      categoria: 'limpiadores',
      titulo: 'Lavandina Ayudín 1 L',
      descripcion: 'Lavandina Ayudín clásica para limpieza y desinfección.',
      precioLista: '2200.00',
      precioBaseNeto: '1280.00',
      precioPublico: '1600.00',
      vencimiento: 365,
      imagen: {
        origen: 'lavandina.jpeg',
        archivo: 'seed-producto-limpieza-austral-lavandina.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001ab',
      comercio: 'limpieza.austral@test.com',
      categoria: 'detergentes',
      titulo: 'Suavizante Comfort 900 ml',
      descripcion: 'Suavizante Comfort para ropa con fragancia duradera.',
      precioLista: '3800.00',
      precioBaseNeto: '2240.00',
      precioPublico: '2800.00',
      vencimiento: 365,
      imagen: {
        origen: 'suavizante.jpeg',
        archivo: 'seed-producto-limpieza-austral-suavizante.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001ac',
      comercio: 'limpieza.austral@test.com',
      categoria: 'papel-higienico',
      titulo: 'Servilletas Sussex x100',
      descripcion: 'Pack de servilletas Sussex x100 para uso diario.',
      precioLista: '2000.00',
      precioBaseNeto: '1200.00',
      precioPublico: '1500.00',
      vencimiento: 365,
      imagen: {
        origen: 'servilletas.jpeg',
        archivo: 'seed-producto-limpieza-austral-servilletas.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001ad',
      comercio: 'kiosco.findelmundo@test.com',
      categoria: 'chocolates',
      titulo: 'Alfajor Milka mousse',
      descripcion: 'Alfajor Milka mousse con cobertura de chocolate.',
      precioLista: '1800.00',
      precioBaseNeto: '1040.00',
      precioPublico: '1300.00',
      vencimiento: 60,
      imagen: {
        origen: 'alfajor_20milka_20super_20dulce_20leche.jpg',
        archivo: 'seed-producto-kiosco-fin-del-mundo-alfajor-milka.jpg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001ae',
      comercio: 'kiosco.findelmundo@test.com',
      categoria: 'galletitas',
      titulo: 'Galletitas Oreo 118 g',
      descripcion: 'Galletitas Oreo rellenas, paquete de 118 g.',
      precioLista: '2400.00',
      precioBaseNeto: '1440.00',
      precioPublico: '1800.00',
      vencimiento: 90,
      imagen: {
        origen: 'oreos.webp',
        archivo: 'seed-producto-kiosco-fin-del-mundo-oreo.webp',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001af',
      comercio: 'kiosco.findelmundo@test.com',
      categoria: 'caramelos',
      titulo: 'Chicles Beldent Infinit menta x14',
      descripcion: 'Chicles Beldent Infinit sabor menta, pack x14.',
      precioLista: '3000.00',
      precioBaseNeto: '1760.00',
      precioPublico: '2200.00',
      vencimiento: 180,
      imagen: {
        origen: 'chicles-beldent-infinit-10142-menta-x7-unidades-menta.jpg',
        archivo: 'seed-producto-kiosco-fin-del-mundo-chicles-beldent.jpg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001b1',
      comercio: 'supermercado.unisur@test.com',
      categoria: 'arroz-y-pastas',
      titulo: 'Arroz Gallo Oro 1 kg',
      descripcion: 'Arroz Gallo Oro grano largo fino, paquete de 1 kg.',
      precioLista: '3000.00',
      precioBaseNeto: '1760.00',
      precioPublico: '2200.00',
      vencimiento: 365,
      imagen: {
        origen: 'Arroz-Gallo-Oro-Estuche-x-1-Kg.webp',
        archivo: 'seed-producto-supermercado-unisur-arroz-gallo.webp',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001b2',
      comercio: 'supermercado.unisur@test.com',
      categoria: 'arroz-y-pastas',
      titulo: 'Fideos Matarazzo tirabuzón 500 g',
      descripcion: 'Fideos Matarazzo tirabuzón, paquete de 500 g.',
      precioLista: '1900.00',
      precioBaseNeto: '1120.00',
      precioPublico: '1400.00',
      vencimiento: 365,
      imagen: {
        origen: 'matarazzo-tirabuzon1-9e5b931729e38a770715843809254148-640-0.png',
        archivo: 'seed-producto-supermercado-unisur-fideos-matarazzo.png',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001b3',
      comercio: 'supermercado.unisur@test.com',
      categoria: 'harinas-y-legumbres',
      titulo: 'Harina 0000 Pureza 1 kg',
      descripcion: 'Harina de trigo 0000 Pureza, paquete de 1 kg.',
      precioLista: '1600.00',
      precioBaseNeto: '960.00',
      precioPublico: '1200.00',
      vencimiento: 240,
      imagen: {
        origen: 'arina.jpg',
        archivo: 'seed-producto-supermercado-unisur-harina-pureza.jpg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001b4',
      comercio: 'supermercado.unisur@test.com',
      categoria: 'leches',
      titulo: 'Leche La Serenísima 1 L',
      descripcion: 'Leche entera La Serenísima clásica, sachet de 1 litro.',
      precioLista: '1700.00',
      precioBaseNeto: '1040.00',
      precioPublico: '1300.00',
      vencimiento: 20,
      imagen: {
        origen: 'Leche-Entera-Clasica-La-Serenisima-Sachet-1-L-2-500174.jpeg',
        archivo: 'seed-producto-supermercado-unisur-leche-serenisima.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001b5',
      comercio: 'supermercado.unisur@test.com',
      categoria: 'quesos',
      titulo: 'Queso cremoso La Paulina 500 g',
      descripcion: 'Queso cremoso La Paulina para picadas y comidas.',
      precioLista: '7500.00',
      precioBaseNeto: '4640.00',
      precioPublico: '5800.00',
      vencimiento: 25,
      imagen: {
        origen: 'queso_cremoso.jpeg',
        archivo: 'seed-producto-supermercado-unisur-queso-cremoso.jpeg',
      },
    },
    {
      id: '00000000-0000-4000-8000-0000000001b6',
      comercio: 'supermercado.unisur@test.com',
      categoria: 'aceites-y-conservas',
      titulo: 'Aceite Cañuelas 1.5 L',
      descripcion: 'Aceite Cañuelas de 1,5 litros para cocina diaria.',
      precioLista: '5600.00',
      precioBaseNeto: '3360.00',
      precioPublico: '4200.00',
      vencimiento: 365,
      imagen: {
        origen: 'aceite.jpg',
        archivo: 'seed-producto-supermercado-unisur-aceite.jpg',
      },
    },
  ];

  for (const oferta of ofertasDemo) {
    const comercioId = comerciosCreados.get(oferta.comercio);
    if (!comercioId)
      throw new Error(`Falta comercio demo ${oferta.comercio}`);

    const imagen = oferta.imagen
      ? await prepararImagenSeed(oferta.imagen)
      : '/uploads/producto-test.png';

    await prisma.producto.upsert({
      where: { idProducto: oferta.id },
      update: {
        comercioId,
        categoriaId: obtenerCategoria(oferta.categoria),
        titulo: oferta.titulo,
        descripcion: oferta.descripcion,
        fechaVencimiento: fechaVencimiento(oferta.vencimiento),
        stock: 10,
        precioLista: oferta.precioLista,
        precioBaseNeto: oferta.precioBaseNeto,
        precioPublico: oferta.precioPublico,
        comisionMenorcostTasaAplicada: COMISION_MENORCOST_INICIAL,
        tasaMpEstimadaAplicada: '0.0650',
        imagen,
        estado: 'ACTIVO',
      },
      create: {
        idProducto: oferta.id,
        comercioId,
        categoriaId: obtenerCategoria(oferta.categoria),
        titulo: oferta.titulo,
        descripcion: oferta.descripcion,
        fechaVencimiento: fechaVencimiento(oferta.vencimiento),
        stock: 10,
        precioLista: oferta.precioLista,
        precioBaseNeto: oferta.precioBaseNeto,
        precioPublico: oferta.precioPublico,
        comisionMenorcostTasaAplicada: COMISION_MENORCOST_INICIAL,
        tasaMpEstimadaAplicada: '0.0650',
        imagen,
        estado: 'ACTIVO',
      },
    });
  }

  const categoriaVencida = await prisma.categoria.findFirstOrThrow({
    where: { activa: true },
    orderBy: { orden: 'asc' },
  });
  const comercianteVencido = await prisma.usuario.upsert({
    where: { email: 'comerciante-cu207@test.com' },
    update: {
      dni: '20123458',
      nombre: 'Comerciante',
      apellido: 'Demo',
      telefono: '+54 2901 555557',
      fechaNacimiento: new Date('1990-04-15T00:00:00.000Z'),
      passwordHash: passwordDemoHash,
      rol: 'COMERCIANTE',
      estado: 'HABILITADO',
      deletedAt: null,
    },
    create: {
      id: '00000000-0000-4000-8000-000000000201',
      dni: '20123458',
      nombre: 'Comerciante',
      apellido: 'Demo',
      email: 'comerciante-cu207@test.com',
      telefono: '+54 2901 555557',
      fechaNacimiento: new Date('1990-04-15T00:00:00.000Z'),
      passwordHash: passwordDemoHash,
      rol: 'COMERCIANTE',
      estado: 'HABILITADO',
    },
  });
  const datosComercioVencido = {
    nombreFantasia: 'Comercio CU-2.07',
    razonSocial: 'Comercio CU-2.07 S.R.L.',
    cuit: '30-12345677-3',
    telefono: '+54 2901 555557',
    descripcion: 'Comercio usado para probar el vencimiento automático.',
    calle: 'San Martín',
    numero: '123',
    localidad: 'Ushuaia',
    provincia: 'Tierra del Fuego',
    codigoPostal: '9410',
    latitud: '-54.805139',
    longitud: '-68.300124',
    googlePlaceId: 'cu-207-test-place',
    logoUrl: LOGO_COMERCIO_DEMO,
    abierto: true,
    estado: 'HABILITADO' as const,
    mercadoPagoVinculado: true,
  };

  const comercioVencido = await prisma.comercio.upsert({
    where: { userId: comercianteVencido.id },
    update: datosComercioVencido,
    create: {
      idComercio: '00000000-0000-4000-8000-000000000202',
      userId: comercianteVencido.id,
      ...datosComercioVencido,
    },
  });
  const vencidaId = '00000000-0000-4000-8000-000000000203';
  await prisma.notificacion.deleteMany({
    where: { auditoriaVencimiento: { productoId: vencidaId } },
  });
  await prisma.auditoriaVencimientoOferta.deleteMany({
    where: { productoId: vencidaId },
  });
  await prisma.producto.upsert({
    where: { idProducto: vencidaId },
    update: {
      comercioId: comercioVencido.idComercio,
      categoriaId: categoriaVencida.idCategoria,
      titulo: 'Oferta vencida CU-2.07',
      descripcion: 'Oferta creada para probar la depuración automática.',
      fechaVencimiento: fechaVencimiento(-2),
      stock: 5,
      precioLista: '100.00',
      precioBaseNeto: '75.00',
      precioPublico: '88.24',
      comisionMenorcostTasaAplicada: COMISION_MENORCOST_INICIAL,
      tasaMpEstimadaAplicada: '0.0650',
      imagen: '/uploads/producto-test.png',
      estado: 'ACTIVO',
    },
    create: {
      idProducto: vencidaId,
      comercioId: comercioVencido.idComercio,
      categoriaId: categoriaVencida.idCategoria,
      titulo: 'Oferta vencida CU-2.07',
      descripcion: 'Oferta creada para probar la depuración automática.',
      fechaVencimiento: fechaVencimiento(-2),
      stock: 5,
      precioLista: '100.00',
      precioBaseNeto: '75.00',
      precioPublico: '88.24',
      comisionMenorcostTasaAplicada: COMISION_MENORCOST_INICIAL,
      tasaMpEstimadaAplicada: '0.0650',
      imagen: '/uploads/producto-test.png',
      estado: 'ACTIVO',
    },
  });

  console.log(
    'Datos demo para catálogo, cercanía, filtros y búsqueda sincronizados.',
  );
  console.log(`Cliente: ${clienteDemo.email} / ${PASSWORD_DEMO}`);
  console.log(
    'Comercios demo: comercio.centro@test.com, comercio.barrio@test.com, panaderia.fueguina@test.com, fiambreria.losandes@test.com, distribuidora.beagle@test.com, limpieza.austral@test.com, kiosco.findelmundo@test.com / Password123',
  );
  console.log('Comercio CU-2.07: comerciante-cu207@test.com / Password123');

  // Pedidos demo para panel comerciante (casos de prueba)
  const centroId = comerciosCreados.get('comercio.centro@test.com');
  const barrioId = comerciosCreados.get('comercio.barrio@test.com');
  if (!centroId || !barrioId) throw new Error('Faltan comercios demo para pedidos');

  const franjaCentroManana = await prisma.franjaRetiro.upsert({
    where: { id: '00000000-0000-4000-8000-000000000701' },
    update: { comercioId: centroId, diaSemana: 1, horaInicio: '10:00', horaFin: '11:00', activa: true },
    create: { id: '00000000-0000-4000-8000-000000000701', comercioId: centroId, diaSemana: 1, horaInicio: '10:00', horaFin: '11:00', activa: true },
  });
  const franjaCentroTarde = await prisma.franjaRetiro.upsert({
    where: { id: '00000000-0000-4000-8000-000000000702' },
    update: { comercioId: centroId, diaSemana: 3, horaInicio: '18:00', horaFin: '19:30', activa: true },
    create: { id: '00000000-0000-4000-8000-000000000702', comercioId: centroId, diaSemana: 3, horaInicio: '18:00', horaFin: '19:30', activa: true },
  });
  const franjaBarrio = await prisma.franjaRetiro.upsert({
    where: { id: '00000000-0000-4000-8000-000000000703' },
    update: { comercioId: barrioId, diaSemana: 2, horaInicio: '12:00', horaFin: '13:00', activa: true },
    create: { id: '00000000-0000-4000-8000-000000000703', comercioId: barrioId, diaSemana: 2, horaInicio: '12:00', horaFin: '13:00', activa: true },
  });

  const pedidosDemoPanel = [
    {
      id: '00000000-0000-4000-8000-000000000801',
      nro: 'DEMO-PED-0001',
      qr: 'DEMO-QR-0001',
      codigo: 'DEMO001',
      comercioId: centroId,
      usuarioId: clienteDemo.id,
      estado: 'PENDIENTE_DE_RETIRO' as const,
      franjaId: franjaCentroTarde.id,
      productoId: '00000000-0000-4000-8000-000000000151',
      titulo: 'Aceite de girasol 900 ml',
      fechaPedido: new Date(),
      fechaEntrega: null as Date | null,
      fechaCancelacion: null as Date | null,
      cantidad: 1,
      precioUnitario: '3500.00',
      total: '3500.00',
      pagoEstado: 'PAGADO' as const,
    },
    {
      id: '00000000-0000-4000-8000-000000000802',
      nro: 'DEMO-PED-0002',
      qr: 'DEMO-QR-0002',
      codigo: 'DEMO002',
      comercioId: centroId,
      usuarioId: clienteDemo.id,
      estado: 'PENDIENTE_PAGO' as const,
      franjaId: franjaCentroManana.id,
      productoId: '00000000-0000-4000-8000-000000000152',
      titulo: 'Leche entera 1 litro',
      fechaPedido: new Date(Date.now() - 2 * 60 * 60 * 1000),
      fechaEntrega: null as Date | null,
      fechaCancelacion: null,
      cantidad: 1,
      precioUnitario: '2500.00',
      total: '2500.00',
      pagoEstado: 'PENDIENTE' as const,
    },
    {
      id: '00000000-0000-4000-8000-000000000803',
      nro: 'DEMO-PED-0003',
      qr: 'DEMO-QR-0003',
      codigo: 'DEMO003',
      comercioId: centroId,
      usuarioId: clienteDemo.id,
      estado: 'ENTREGADO' as const,
      franjaId: franjaCentroManana.id,
      productoId: '00000000-0000-4000-8000-000000000154',
      titulo: 'Yogur de frutilla 190 g',
      fechaPedido: new Date(Date.now() - 24 * 60 * 60 * 1000),
      fechaEntrega: new Date(Date.now() - 23 * 60 * 60 * 1000),
      fechaCancelacion: null,
      cantidad: 1,
      precioUnitario: '1250.00',
      total: '1250.00',
      pagoEstado: 'PAGADO' as const,
    },
    {
      id: '00000000-0000-4000-8000-000000000804',
      nro: 'DEMO-PED-0004',
      qr: 'DEMO-QR-0004',
      codigo: 'DEMO004',
      comercioId: centroId,
      usuarioId: clienteDemo.id,
      estado: 'PENDIENTE_PAGO' as const,
      franjaId: franjaCentroTarde.id,
      productoId: '00000000-0000-4000-8000-000000000151',
      titulo: 'Aceite de girasol 900 ml',
      fechaPedido: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
      fechaEntrega: null as Date | null,
      fechaCancelacion: null,
      cantidad: 1,
      precioUnitario: '3500.00',
      total: '3500.00',
      pagoEstado: 'PENDIENTE' as const,
    },
    {
      id: '00000000-0000-4000-8000-000000000805',
      nro: 'DEMO-PED-0005',
      qr: 'DEMO-QR-0005',
      codigo: 'DEMO005',
      comercioId: centroId,
      usuarioId: clienteDemo.id,
      estado: 'ENTREGADO' as const,
      franjaId: franjaCentroTarde.id,
      productoId: '00000000-0000-4000-8000-000000000151',
      titulo: 'Aceite de girasol 900 ml',
      fechaPedido: fecha(-6),
      fechaEntrega: fecha(-6),
      fechaCancelacion: null,
      cantidad: 1,
      precioUnitario: '3500.00',
      total: '3500.00',
      pagoEstado: 'PAGADO' as const,
    },
    {
      id: '00000000-0000-4000-8000-000000000806',
      nro: 'DEMO-PED-0006',
      qr: 'DEMO-QR-0006',
      codigo: 'DEMO006',
      comercioId: centroId,
      usuarioId: clienteDemo.id,
      estado: 'ENTREGADO' as const,
      franjaId: franjaCentroManana.id,
      productoId: '00000000-0000-4000-8000-000000000152',
      titulo: 'Leche entera 1 litro',
      fechaPedido: fecha(-13),
      fechaEntrega: fecha(-13),
      fechaCancelacion: null,
      cantidad: 2,
      precioUnitario: '3200.00',
      total: '6400.00',
      pagoEstado: 'PAGADO' as const,
    },
    {
      id: '00000000-0000-4000-8000-000000000807',
      nro: 'DEMO-PED-0007',
      qr: 'DEMO-QR-0007',
      codigo: 'DEMO007',
      comercioId: centroId,
      usuarioId: clienteDemo.id,
      estado: 'CANCELADO_POR_FALTA_RETIRO' as const,
      franjaId: franjaCentroTarde.id,
      productoId: '00000000-0000-4000-8000-000000000151',
      titulo: 'Aceite de girasol 900 ml',
      fechaPedido: fecha(-11),
      fechaEntrega: null,
      fechaCancelacion: fecha(-10),
      cantidad: 1,
      precioUnitario: '3500.00',
      total: '3500.00',
      pagoEstado: 'PAGADO' as const,
    },
    {
      id: '00000000-0000-4000-8000-000000000808',
      nro: 'DEMO-PED-0008',
      qr: 'DEMO-QR-0008',
      codigo: 'DEMO008',
      comercioId: centroId,
      usuarioId: clienteOcasional.id,
      estado: 'ENTREGADO' as const,
      franjaId: franjaCentroManana.id,
      productoId: '00000000-0000-4000-8000-000000000154',
      titulo: 'Yogur de frutilla 190 g',
      fechaPedido: fecha(-20),
      fechaEntrega: fecha(-20),
      fechaCancelacion: null,
      cantidad: 1,
      precioUnitario: '4000.00',
      total: '4000.00',
      pagoEstado: 'PAGADO' as const,
    },
    {
      id: '00000000-0000-4000-8000-000000000809',
      nro: 'DEMO-PED-0009',
      qr: 'DEMO-QR-0009',
      codigo: 'DEMO009',
      comercioId: centroId,
      usuarioId: clienteDemo.id,
      estado: 'ENTREGADO' as const,
      franjaId: franjaCentroManana.id,
      productoId: '00000000-0000-4000-8000-000000000151',
      titulo: 'Aceite de girasol 900 ml',
      fechaPedido: fecha(-27),
      fechaEntrega: fecha(-27),
      fechaCancelacion: null,
      cantidad: 1,
      precioUnitario: '5000.00',
      total: '5000.00',
      pagoEstado: 'PAGADO' as const,
    },
  ];

  const idsPedidosDemoPanel = pedidosDemoPanel.map((pedido) => pedido.id);
  await prisma.calificacion.deleteMany({
    where: { id_pedido: { in: idsPedidosDemoPanel } },
  });

  for (const p of pedidosDemoPanel) {
    await prisma.pago.deleteMany({ where: { pedidoId: p.id } });
    await prisma.pedidoItem.deleteMany({ where: { pedidoId: p.id } });
    await prisma.pedido.deleteMany({ where: { id_pedido: p.id } });
    await prisma.pedido.create({
      data: {
        id_pedido: p.id,
        nroPedido: p.nro,
        usuarioId: p.usuarioId,
        comercioId: p.comercioId,
        estado: p.estado,
        codigoQR: p.qr,
        codigoAlfanumerico: p.codigo,
        fecha_pedido: p.fechaPedido,
        fecha_entrega: p.fechaEntrega,
        fechaCancelacion: p.fechaCancelacion,
        franjaHorarioId: p.franjaId,
        subtotal: p.total,
        tarifa_servicio: '0.00',
        comisionMenorcostTasa: COMISION_MENORCOST_INICIAL,
        tasaMpEstimada: '0.0650',
        total: p.total,
        items: {
          create: [{
            productoId: p.productoId,
            nroLinea: 1,
            cantidad: p.cantidad,
            precio_unitario: p.precioUnitario,
            precioBaseNetoAplicado: p.precioUnitario,
            comisionMenorcostMonto: '0.00',
            subtotal: p.total,
            nombreHistorico: p.titulo,
            fechaVencimientoHistorica: fechaVencimiento(10),
          }],
        },
      },
    });
    await prisma.pago.create({
      data: {
        pedidoId: p.id,
        montoTransaccion: p.total,
        estado: p.pagoEstado,
        moneda: 'ARS',
        paymentDate: p.pagoEstado === 'PAGADO' ? p.fechaPedido : null,
      },
    });
  }

  const resenasDemo = [
    { pedidoId: pedidosDemoPanel[2].id, puntaje: 5, comentario: 'Muy buena oferta y retiro rápido.', dias: -1 },
    { pedidoId: pedidosDemoPanel[4].id, puntaje: 4, comentario: 'Todo en buen estado, volvería a comprar.', dias: -6 },
    { pedidoId: pedidosDemoPanel[5].id, puntaje: 5, comentario: 'Excelente relación precio y calidad.', dias: -13 },
    { pedidoId: pedidosDemoPanel[7].id, puntaje: 3, comentario: 'La atención fue correcta.', dias: -20 },
    { pedidoId: pedidosDemoPanel[8].id, puntaje: 4, comentario: 'Buena experiencia en general.', dias: -27 },
  ];
  for (const resena of resenasDemo) {
    await prisma.calificacion.upsert({
      where: { id_pedido: resena.pedidoId },
      update: {
        puntaje: resena.puntaje,
        comentario: resena.comentario,
        fecha_creacion: fecha(resena.dias),
      },
      create: {
        id_pedido: resena.pedidoId,
        puntaje: resena.puntaje,
        comentario: resena.comentario,
        fecha_creacion: fecha(resena.dias),
      },
    });
  }

  await prisma.auditoriaVencimientoOferta.deleteMany({
    where: {
      productoId: '00000000-0000-4000-8000-000000000151',
      comercioId: centroId,
    },
  });
  await prisma.auditoriaVencimientoOferta.create({
    data: {
      id: '00000000-0000-4000-8000-000000000901',
      productoId: '00000000-0000-4000-8000-000000000151',
      comercioId: centroId,
      estadoAnterior: 'ACTIVO',
      estadoNuevo: 'VENCIDO_ELIMINADO',
      fechaVencimiento: fechaVencimiento(-8),
      ejecutadoEn: fecha(-8),
      unidadesSinVender: 4,
    },
  });

  console.log('Pedidos demo para métricas sincronizados (DEMO001-DEMO009).');

  const admin = await prisma.usuario.upsert({
          where: { email: 'admin@test.com' },
          update: {
            dni: '20999999',
            nombre: 'Admin',
            apellido: 'Demo',
            telefono: '+54 2901 555555',
            fechaNacimiento: new Date('1990-01-01T00:00:00.000Z'),
            passwordHash: await hash('Password123', 10),
            rol: 'ADMINISTRADOR',
            estado: 'HABILITADO',
            deletedAt: null,
          },
          create: {
            id: '00000000-0000-4000-8000-000000000121',
            dni: '20999999',
            nombre: 'Admin',
            apellido: 'Demo',
            email: 'admin@test.com',
            telefono: '+54 2901 555555',
            fechaNacimiento: new Date('1990-01-01T00:00:00.000Z'),
            passwordHash: await hash('Password123', 10),
            rol: 'ADMINISTRADOR',
            estado: 'HABILITADO',
          },
        });

  console.log(`Administrador demo sincronizado: ${admin.email}`);

  // Garantiza una única configuración activa y carga la tasa inicial (10 %).
  await prisma.configComision.updateMany({
    where: {
      activa: true,
      NOT: { idComision: CONFIG_COMISION_INICIAL_ID },
    },
    data: { activa: false },
  });

  const configComision = await prisma.configComision.upsert({
    where: { idComision: CONFIG_COMISION_INICIAL_ID },
    update: {
      comisionMenorcost: COMISION_MENORCOST_INICIAL,
      activa: true,
    },
    create: {
      idComision: CONFIG_COMISION_INICIAL_ID,
      comisionMenorcost: COMISION_MENORCOST_INICIAL,
      activa: true,
    },
  });

  console.log(
    `Comisión Menorcost activa: ${configComision.comisionMenorcost.toString()}`,
  );

  return admin.id;
}

// ========================================
// Seed backoffice (altas, bajas y denuncias)
// ========================================

const PRODUCTO_DEMO_ID = '00000000-0000-4000-8000-000000000151';
const COMISION_MENORCOST = '0.1000';
const TASA_MP = '0.0650';

const id = (n: number): string =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const fecha = (dias: number): Date =>
  new Date(Date.now() + dias * 24 * 60 * 60 * 1000);

const IDS = {
  USER: {
    altaPendiente1: id(300),
    altaPendiente2: id(301),
    altaRechazada: id(302),
    altaAprobadaReciente: id(303),
    altaAprobadaVieja: id(304),
    bajaClientePendiente: id(310),
    bajaComercioPendiente: id(311),
    bajaBloqueada: id(312),
    bajaAprobada: id(313),
    bajaRechazada: id(314),
    emisorCliente: id(320),
    emisorComercio: id(321),
    denunciadoComercio: id(322),
    denunciadoBajo: id(323),
    denunciadoSancionable: id(324),
    denunciadoCliente: id(325),
  },
  COMERCIO: {
    altaPendiente1: id(400),
    altaPendiente2: id(401),
    altaRechazada: id(402),
    altaAprobadaReciente: id(403),
    altaAprobadaVieja: id(404),
    bajaComercioPendiente: id(410),
    emisorComercio: id(420),
    denunciadoComercio: id(421),
    denunciadoBajo: id(422),
    denunciadoSancionable: id(423),
  },
  PRODUCTO: {
    bajaComercio: id(500),
    denunciadoComercio: id(501),
    denunciadoBajo: id(502),
    denunciadoSancionable: id(503),
    emisorComercio: id(504),
  },
  PEDIDO: {
    bajaEntregado1: id(600),
    bajaEntregado2: id(601),
    bajaBloqueado: id(602),
    denuncia1: id(610),
    denuncia2: id(611),
    denuncia3: id(612),
    denuncia4: id(613),
    denuncia5: id(614),
    denuncia6: id(615),
    denuncia7: id(616),
  },
  BAJA: {
    clientePendiente: id(700),
    comercioPendiente: id(701),
    bloqueada: id(702),
    aprobada: id(703),
    rechazada: id(704),
  },
  DIRECCION: {
    altaPendiente1: id(800),
    altaPendiente2: id(801),
    altaRechazada: id(802),
    altaAprobadaReciente: id(803),
    altaAprobadaVieja: id(804),
  },
} as const;

const SEED_USER_IDS = Object.values(IDS.USER);
const SEED_COMERCIO_IDS = Object.values(IDS.COMERCIO);
const SEED_PRODUCTO_IDS = Object.values(IDS.PRODUCTO);
const SEED_PEDIDO_IDS = Object.values(IDS.PEDIDO);
const SEED_BAJA_IDS = Object.values(IDS.BAJA);

interface UsuarioSeed {
  id: string;
  dni: string;
  nombre: string;
  apellido: string;
  email: string;
  telefono: string;
  fechaNacimiento: Date;
  rol: Rol;
  estado: EstadoUsuario;
  createdAt: Date;
  deletedAt: Date | null;
}

interface ComercioSeed {
  idComercio: string;
  userId: string;
  nombreFantasia: string;
  razonSocial: string;
  cuit: string;
  telefono: string;
  descripcion: string;
  calle: string;
  numero: string;
  localidad: string;
  provincia: string;
  codigoPostal: string;
  latitud: string;
  longitud: string;
  googlePlaceId: string;
  logoUrl: string;
  abierto: boolean;
  estado: EstadoComercio;
  resueltoPorId?: string | null;
  resueltoEn?: Date | null;
  motivoRechazo?: string | null;
  mercadoPagoVinculado: boolean;
  reputacionPromedio: number;
  totalCalificaciones: number;
}

interface ProductoSeed {
  idProducto: string;
  comercioId: string;
  categoriaSlug: string;
  titulo: string;
  descripcion: string;
  fechaVencimiento: Date;
  stock: number;
  precioLista: string;
  precioBaseNeto: string;
  precioPublico: string;
  estado: EstadoProducto;
  pausadoPorBaja: boolean;
}

interface PedidoSeed {
  idPedido: string;
  nroPedido: string;
  codigoQR: string;
  codigoAlfanumerico: string;
  usuarioId: string;
  comercioId: string;
  productoId: string;
  tituloProducto: string;
  fechaVencimientoProducto: Date;
  estado: EstadoPedido;
  fechaPedido: Date;
  cantidad: number;
  precioUnitario: string;
  precioBaseNeto: string;
  comision: string;
  subtotal: string;
  tarifaServicio: string;
  total: string;
}

interface BajaSeed {
  id: string;
  usuarioId: string;
  motivo: string;
  estado: EstadoSolicitudBaja;
  estadoPrevioUsuario: EstadoUsuario;
  observaciones: string | null;
  resueltoPorId: string | null;
  resueltoEn: Date | null;
  createdAt: Date;
}

interface ReporteSeed {
  idPedido: string;
  idEmisor: string;
  idDenunciado: string;
  tipoDestino: TipoDestinoReporte;
  motivo: string;
  motivoCodigo: MotivoReporte;
  descripcion: string;
  estado: EstadoReporte;
  fechaReporte: Date;
  idAdmin: string | null;
  fechaResolucion: Date | null;
}

const usuarios: UsuarioSeed[] = [
  {
    id: IDS.USER.altaPendiente1,
    dni: '30000001',
    nombre: 'Alta',
    apellido: 'Pendiente Uno',
    email: 'bo.alta.pendiente1@test.com',
    telefono: '+54 2901 600001',
    fechaNacimiento: new Date('1990-01-01T00:00:00.000Z'),
    rol: 'COMERCIANTE',
    estado: 'PENDIENTE_VERIFICACION',
    createdAt: fecha(-2),
    deletedAt: null,
  },
  {
    id: IDS.USER.altaPendiente2,
    dni: '30000002',
    nombre: 'Alta',
    apellido: 'Pendiente Dos',
    email: 'bo.alta.pendiente2@test.com',
    telefono: '+54 2901 600002',
    fechaNacimiento: new Date('1991-02-02T00:00:00.000Z'),
    rol: 'COMERCIANTE',
    estado: 'PENDIENTE_VERIFICACION',
    createdAt: fecha(-5),
    deletedAt: null,
  },
  {
    id: IDS.USER.altaRechazada,
    dni: '30000003',
    nombre: 'Alta',
    apellido: 'Rechazada',
    email: 'bo.alta.rechazada@test.com',
    telefono: '+54 2901 600003',
    fechaNacimiento: new Date('1992-03-03T00:00:00.000Z'),
    rol: 'COMERCIANTE',
    estado: 'DOCUMENTACION_RECHAZADA',
    createdAt: fecha(-10),
    deletedAt: null,
  },
  {
    id: IDS.USER.altaAprobadaReciente,
    dni: '30000004',
    nombre: 'Alta',
    apellido: 'Aprobada Reciente',
    email: 'bo.alta.aprobada.reciente@test.com',
    telefono: '+54 2901 600004',
    fechaNacimiento: new Date('1993-04-04T00:00:00.000Z'),
    rol: 'COMERCIANTE',
    estado: 'HABILITADO',
    createdAt: fecha(-20),
    deletedAt: null,
  },
  {
    id: IDS.USER.altaAprobadaVieja,
    dni: '30000005',
    nombre: 'Alta',
    apellido: 'Aprobada Vieja',
    email: 'bo.alta.aprobada.vieja@test.com',
    telefono: '+54 2901 600005',
    fechaNacimiento: new Date('1994-05-05T00:00:00.000Z'),
    rol: 'COMERCIANTE',
    estado: 'HABILITADO',
    createdAt: fecha(-45),
    deletedAt: null,
  },
  {
    id: IDS.USER.bajaClientePendiente,
    dni: '31000001',
    nombre: 'Baja',
    apellido: 'Cliente Pendiente',
    email: 'bo.baja.cliente.pendiente@test.com',
    telefono: '+54 2901 610001',
    fechaNacimiento: new Date('1995-06-06T00:00:00.000Z'),
    rol: 'CLIENTE',
    estado: 'SOLICITUD_BAJA_PENDIENTE',
    createdAt: fecha(-60),
    deletedAt: null,
  },
  {
    id: IDS.USER.bajaComercioPendiente,
    dni: '31000002',
    nombre: 'Baja',
    apellido: 'Comercio Pendiente',
    email: 'bo.baja.comercio.pendiente@test.com',
    telefono: '+54 2901 610002',
    fechaNacimiento: new Date('1996-07-07T00:00:00.000Z'),
    rol: 'COMERCIANTE',
    estado: 'SOLICITUD_BAJA_PENDIENTE',
    createdAt: fecha(-80),
    deletedAt: null,
  },
  {
    id: IDS.USER.bajaBloqueada,
    dni: '31000003',
    nombre: 'Baja',
    apellido: 'Bloqueada',
    email: 'bo.baja.bloqueada@test.com',
    telefono: '+54 2901 610003',
    fechaNacimiento: new Date('1997-08-08T00:00:00.000Z'),
    rol: 'CLIENTE',
    estado: 'SOLICITUD_BAJA_PENDIENTE',
    createdAt: fecha(-40),
    deletedAt: null,
  },
  {
    id: IDS.USER.bajaAprobada,
    dni: '31000004',
    nombre: 'Baja',
    apellido: 'Aprobada',
    email: 'bo.baja.aprobada@test.com',
    telefono: '+54 2901 610004',
    fechaNacimiento: new Date('1998-09-09T00:00:00.000Z'),
    rol: 'CLIENTE',
    estado: 'SOLICITUD_BAJA_PENDIENTE',
    createdAt: fecha(-100),
    deletedAt: fecha(-3),
  },
  {
    id: IDS.USER.bajaRechazada,
    dni: '31000005',
    nombre: 'Baja',
    apellido: 'Rechazada',
    email: 'bo.baja.rechazada@test.com',
    telefono: '+54 2901 610005',
    fechaNacimiento: new Date('1999-10-10T00:00:00.000Z'),
    rol: 'CLIENTE',
    estado: 'HABILITADO',
    createdAt: fecha(-90),
    deletedAt: null,
  },
  {
    id: IDS.USER.emisorCliente,
    dni: '32000001',
    nombre: 'Emisor',
    apellido: 'Cliente',
    email: 'bo.denuncia.emisor.cliente@test.com',
    telefono: '+54 2901 620001',
    fechaNacimiento: new Date('1990-11-11T00:00:00.000Z'),
    rol: 'CLIENTE',
    estado: 'HABILITADO',
    createdAt: fecha(-120),
    deletedAt: null,
  },
  {
    id: IDS.USER.emisorComercio,
    dni: '32000002',
    nombre: 'Emisor',
    apellido: 'Comercio',
    email: 'bo.denuncia.emisor.comercio@test.com',
    telefono: '+54 2901 620002',
    fechaNacimiento: new Date('1991-12-12T00:00:00.000Z'),
    rol: 'COMERCIANTE',
    estado: 'HABILITADO',
    createdAt: fecha(-120),
    deletedAt: null,
  },
  {
    id: IDS.USER.denunciadoComercio,
    dni: '32000003',
    nombre: 'Denunciado',
    apellido: 'Comercio',
    email: 'bo.denuncia.denunciado.comercio@test.com',
    telefono: '+54 2901 620003',
    fechaNacimiento: new Date('1992-01-13T00:00:00.000Z'),
    rol: 'COMERCIANTE',
    estado: 'HABILITADO',
    createdAt: fecha(-120),
    deletedAt: null,
  },
  {
    id: IDS.USER.denunciadoBajo,
    dni: '32000004',
    nombre: 'Denunciado',
    apellido: 'Bajo Investigación',
    email: 'bo.denuncia.denunciado.bajo@test.com',
    telefono: '+54 2901 620004',
    fechaNacimiento: new Date('1993-02-14T00:00:00.000Z'),
    rol: 'COMERCIANTE',
    estado: 'BAJO_INVESTIGACION',
    createdAt: fecha(-120),
    deletedAt: null,
  },
  {
    id: IDS.USER.denunciadoSancionable,
    dni: '32000005',
    nombre: 'Denunciado',
    apellido: 'Sancionable',
    email: 'bo.denuncia.denunciado.sancionable@test.com',
    telefono: '+54 2901 620005',
    fechaNacimiento: new Date('1994-03-15T00:00:00.000Z'),
    rol: 'COMERCIANTE',
    estado: 'HABILITADO',
    createdAt: fecha(-120),
    deletedAt: null,
  },
  {
    id: IDS.USER.denunciadoCliente,
    dni: '32000006',
    nombre: 'Denunciado',
    apellido: 'Cliente',
    email: 'bo.denuncia.denunciado.cliente@test.com',
    telefono: '+54 2901 620006',
    fechaNacimiento: new Date('1995-04-16T00:00:00.000Z'),
    rol: 'CLIENTE',
    estado: 'HABILITADO',
    createdAt: fecha(-120),
    deletedAt: null,
  },
];

const comercios: ComercioSeed[] = [
  {
    idComercio: IDS.COMERCIO.altaPendiente1,
    userId: IDS.USER.altaPendiente1,
    nombreFantasia: 'Almacén Pendiente Uno',
    razonSocial: 'Alta Pendiente Uno S.R.L.',
    cuit: '30-90000001-0',
    telefono: '+54 2901 600001',
    descripcion: 'Comercio pendiente para probar la aprobación de altas.',
    calle: 'San Martín',
    numero: '1001',
    localidad: 'Ushuaia',
    provincia: 'Tierra del Fuego',
    codigoPostal: '9410',
    latitud: '-54.808144',
    longitud: '-68.311948',
    googlePlaceId: 'bo-alta-pendiente-1',
    logoUrl: '/uploads/logo-test.png',
    abierto: false,
    estado: 'PENDIENTE_VERIFICACION',
    mercadoPagoVinculado: true,
    reputacionPromedio: 4.5,
    totalCalificaciones: 12,
  },
  {
    idComercio: IDS.COMERCIO.altaPendiente2,
    userId: IDS.USER.altaPendiente2,
    nombreFantasia: 'Mercado Pendiente Dos',
    razonSocial: 'Alta Pendiente Dos S.R.L.',
    cuit: '30-90000002-9',
    telefono: '+54 2901 600002',
    descripcion: 'Comercio pendiente sin Mercado Pago para probar el rechazo.',
    calle: 'Kuanip',
    numero: '1002',
    localidad: 'Ushuaia',
    provincia: 'Tierra del Fuego',
    codigoPostal: '9410',
    latitud: '-54.818471',
    longitud: '-68.339811',
    googlePlaceId: 'bo-alta-pendiente-2',
    logoUrl: '/uploads/logo-test.png',
    abierto: false,
    estado: 'PENDIENTE_VERIFICACION',
    mercadoPagoVinculado: false,
    reputacionPromedio: 0,
    totalCalificaciones: 0,
  },
  {
    idComercio: IDS.COMERCIO.altaRechazada,
    userId: IDS.USER.altaRechazada,
    nombreFantasia: 'Comercio Rechazado',
    razonSocial: 'Alta Rechazada S.R.L.',
    cuit: '30-90000003-7',
    telefono: '+54 2901 600003',
    descripcion: 'Comercio con documentación rechazada para probar filtros.',
    calle: 'Gobernador Paz',
    numero: '1003',
    localidad: 'Ushuaia',
    provincia: 'Tierra del Fuego',
    codigoPostal: '9410',
    latitud: '-54.812443',
    longitud: '-68.330813',
    googlePlaceId: 'bo-alta-rechazada',
    logoUrl: '/uploads/logo-test.png',
    abierto: false,
    estado: 'DOCUMENTACION_RECHAZADA',
    resueltoEn: fecha(-7),
    motivoRechazo:
      'La constancia de CUIT no coincide con la razón social declarada.',
    mercadoPagoVinculado: false,
    reputacionPromedio: 0,
    totalCalificaciones: 0,
  },
  {
    idComercio: IDS.COMERCIO.altaAprobadaReciente,
    userId: IDS.USER.altaAprobadaReciente,
    nombreFantasia: 'Comercio Aprobado Reciente',
    razonSocial: 'Alta Aprobada Reciente S.R.L.',
    cuit: '30-90000004-5',
    telefono: '+54 2901 600004',
    descripcion: 'Comercio habilitado dentro de la ventana de 30 días.',
    calle: 'Malvinas Argentinas',
    numero: '1004',
    localidad: 'Ushuaia',
    provincia: 'Tierra del Fuego',
    codigoPostal: '9410',
    latitud: '-54.818744',
    longitud: '-68.323859',
    googlePlaceId: 'bo-alta-aprobada-reciente',
    logoUrl: '/uploads/logo-test.png',
    abierto: true,
    estado: 'HABILITADO',
    resueltoEn: fecha(-18),
    motivoRechazo: null,
    mercadoPagoVinculado: true,
    reputacionPromedio: 4.8,
    totalCalificaciones: 25,
  },
  {
    idComercio: IDS.COMERCIO.altaAprobadaVieja,
    userId: IDS.USER.altaAprobadaVieja,
    nombreFantasia: 'Comercio Aprobado Viejo',
    razonSocial: 'Alta Aprobada Vieja S.R.L.',
    cuit: '30-90000005-3',
    telefono: '+54 2901 600005',
    descripcion: 'Comercio habilitado fuera de la ventana de 30 días.',
    calle: 'Ruta 3',
    numero: '1005',
    localidad: 'Ushuaia',
    provincia: 'Tierra del Fuego',
    codigoPostal: '9410',
    latitud: '-54.788253',
    longitud: '-68.225185',
    googlePlaceId: 'bo-alta-aprobada-vieja',
    logoUrl: '/uploads/logo-test.png',
    abierto: true,
    estado: 'HABILITADO',
    resueltoEn: fecha(-40),
    motivoRechazo: null,
    mercadoPagoVinculado: true,
    reputacionPromedio: 4.2,
    totalCalificaciones: 8,
  },
  {
    idComercio: IDS.COMERCIO.bajaComercioPendiente,
    userId: IDS.USER.bajaComercioPendiente,
    nombreFantasia: 'Comercio Baja Pendiente',
    razonSocial: 'Baja Comercio Pendiente S.R.L.',
    cuit: '30-90000010-9',
    telefono: '+54 2901 610002',
    descripcion: 'Comercio con baja pendiente y ofertas pausadas por la baja.',
    calle: 'Arturo Coronado',
    numero: '486',
    localidad: 'Ushuaia',
    provincia: 'Tierra del Fuego',
    codigoPostal: '9410',
    latitud: '-54.814095',
    longitud: '-68.336300',
    googlePlaceId: 'bo-baja-comercio-pendiente',
    logoUrl: '/uploads/logo-test.png',
    abierto: true,
    estado: 'HABILITADO',
    mercadoPagoVinculado: true,
    reputacionPromedio: 4.1,
    totalCalificaciones: 10,
  },
  {
    idComercio: IDS.COMERCIO.emisorComercio,
    userId: IDS.USER.emisorComercio,
    nombreFantasia: 'Comercio Emisor',
    razonSocial: 'Emisor Comercio S.R.L.',
    cuit: '30-90000020-7',
    telefono: '+54 2901 620002',
    descripcion: 'Comercio que denuncia a un cliente.',
    calle: 'San Martín',
    numero: '1020',
    localidad: 'Ushuaia',
    provincia: 'Tierra del Fuego',
    codigoPostal: '9410',
    latitud: '-54.808293',
    longitud: '-68.312067',
    googlePlaceId: 'bo-emisor-comercio',
    logoUrl: '/uploads/logo-test.png',
    abierto: true,
    estado: 'HABILITADO',
    mercadoPagoVinculado: true,
    reputacionPromedio: 4.6,
    totalCalificaciones: 18,
  },
  {
    idComercio: IDS.COMERCIO.denunciadoComercio,
    userId: IDS.USER.denunciadoComercio,
    nombreFantasia: 'Comercio Denunciado',
    razonSocial: 'Denunciado Comercio S.R.L.',
    cuit: '30-90000021-5',
    telefono: '+54 2901 620003',
    descripcion: 'Comercio con reportes abiertos, resueltos y desestimados.',
    calle: 'Kuanip',
    numero: '1021',
    localidad: 'Ushuaia',
    provincia: 'Tierra del Fuego',
    codigoPostal: '9410',
    latitud: '-54.818364',
    longitud: '-68.340043',
    googlePlaceId: 'bo-denunciado-comercio',
    logoUrl: '/uploads/logo-test.png',
    abierto: true,
    estado: 'HABILITADO',
    mercadoPagoVinculado: true,
    reputacionPromedio: 3.9,
    totalCalificaciones: 14,
  },
  {
    idComercio: IDS.COMERCIO.denunciadoBajo,
    userId: IDS.USER.denunciadoBajo,
    nombreFantasia: 'Comercio Bajo Investigación',
    razonSocial: 'Denunciado Bajo Investigación S.R.L.',
    cuit: '30-90000022-3',
    telefono: '+54 2901 620004',
    descripcion: 'Comercio bajo investigación con un único reporte abierto.',
    calle: 'Gobernador Paz',
    numero: '1022',
    localidad: 'Ushuaia',
    provincia: 'Tierra del Fuego',
    codigoPostal: '9410',
    latitud: '-54.806742',
    longitud: '-68.313255',
    googlePlaceId: 'bo-denunciado-bajo',
    logoUrl: '/uploads/logo-test.png',
    abierto: true,
    estado: 'HABILITADO',
    mercadoPagoVinculado: true,
    reputacionPromedio: 4,
    totalCalificaciones: 9,
  },
  {
    idComercio: IDS.COMERCIO.denunciadoSancionable,
    userId: IDS.USER.denunciadoSancionable,
    nombreFantasia: 'Comercio Sancionable',
    razonSocial: 'Denunciado Sancionable S.R.L.',
    cuit: '30-90000023-1',
    telefono: '+54 2901 620005',
    descripcion: 'Comercio con dos reportes abiertos para probar la sanción.',
    calle: 'Malvinas Argentinas',
    numero: '1023',
    localidad: 'Ushuaia',
    provincia: 'Tierra del Fuego',
    codigoPostal: '9410',
    latitud: '-54.815585',
    longitud: '-68.322859',
    googlePlaceId: 'bo-denunciado-sancionable',
    logoUrl: '/uploads/logo-test.png',
    abierto: true,
    estado: 'HABILITADO',
    mercadoPagoVinculado: true,
    reputacionPromedio: 3.7,
    totalCalificaciones: 21,
  },
];

const productos: ProductoSeed[] = [
  {
    idProducto: IDS.PRODUCTO.bajaComercio,
    comercioId: IDS.COMERCIO.bajaComercioPendiente,
    categoriaSlug: 'aceites-y-conservas',
    titulo: 'Aceite de prueba para baja',
    descripcion: 'Oferta pausada por la solicitud de baja del comercio.',
    fechaVencimiento: fecha(15),
    stock: 10,
    precioLista: '1000.00',
    precioBaseNeto: '700.00',
    precioPublico: '800.00',
    estado: 'PAUSADO',
    pausadoPorBaja: true,
  },
  {
    idProducto: IDS.PRODUCTO.denunciadoComercio,
    comercioId: IDS.COMERCIO.denunciadoComercio,
    categoriaSlug: 'leches',
    titulo: 'Leche del comercio denunciado',
    descripcion: 'Producto usado en pedidos con reportes.',
    fechaVencimiento: fecha(15),
    stock: 10,
    precioLista: '1200.00',
    precioBaseNeto: '800.00',
    precioPublico: '900.00',
    estado: 'PAUSADO',
    pausadoPorBaja: false,
  },
  {
    idProducto: IDS.PRODUCTO.denunciadoBajo,
    comercioId: IDS.COMERCIO.denunciadoBajo,
    categoriaSlug: 'gaseosas',
    titulo: 'Gaseosa del comercio bajo investigación',
    descripcion: 'Producto usado en un pedido con reporte abierto.',
    fechaVencimiento: fecha(15),
    stock: 10,
    precioLista: '1500.00',
    precioBaseNeto: '900.00',
    precioPublico: '1000.00',
    estado: 'PAUSADO',
    pausadoPorBaja: false,
  },
  {
    idProducto: IDS.PRODUCTO.denunciadoSancionable,
    comercioId: IDS.COMERCIO.denunciadoSancionable,
    categoriaSlug: 'yogures',
    titulo: 'Yogur del comercio sancionable',
    descripcion: 'Producto usado en dos pedidos con reportes abiertos.',
    fechaVencimiento: fecha(15),
    stock: 10,
    precioLista: '900.00',
    precioBaseNeto: '600.00',
    precioPublico: '700.00',
    estado: 'PAUSADO',
    pausadoPorBaja: false,
  },
  {
    idProducto: IDS.PRODUCTO.emisorComercio,
    comercioId: IDS.COMERCIO.emisorComercio,
    categoriaSlug: 'aceites-y-conservas',
    titulo: 'Producto del comercio emisor',
    descripcion: 'Producto usado en un pedido denunciado por el comercio.',
    fechaVencimiento: fecha(15),
    stock: 10,
    precioLista: '1300.00',
    precioBaseNeto: '850.00',
    precioPublico: '950.00',
    estado: 'PAUSADO',
    pausadoPorBaja: false,
  },
];

const pedidos: PedidoSeed[] = [
  {
    idPedido: IDS.PEDIDO.bajaEntregado1,
    nroPedido: 'BO-PED-0001',
    codigoQR: 'BO-QR-0001',
    codigoAlfanumerico: 'BO0001',
    usuarioId: IDS.USER.bajaClientePendiente,
    comercioId: IDS.COMERCIO.bajaComercioPendiente,
    productoId: IDS.PRODUCTO.bajaComercio,
    tituloProducto: 'Aceite de prueba para baja',
    fechaVencimientoProducto: fecha(15),
    estado: 'ENTREGADO',
    fechaPedido: fecha(-10),
    cantidad: 1,
    precioUnitario: '800.00',
    precioBaseNeto: '700.00',
    comision: '80.00',
    subtotal: '800.00',
    tarifaServicio: '80.00',
    total: '800.00',
  },
  {
    idPedido: IDS.PEDIDO.bajaEntregado2,
    nroPedido: 'BO-PED-0002',
    codigoQR: 'BO-QR-0002',
    codigoAlfanumerico: 'BO0002',
    usuarioId: IDS.USER.bajaClientePendiente,
    comercioId: IDS.COMERCIO.bajaComercioPendiente,
    productoId: IDS.PRODUCTO.bajaComercio,
    tituloProducto: 'Aceite de prueba para baja',
    fechaVencimientoProducto: fecha(15),
    estado: 'ENTREGADO',
    fechaPedido: fecha(-8),
    cantidad: 1,
    precioUnitario: '800.00',
    precioBaseNeto: '700.00',
    comision: '80.00',
    subtotal: '800.00',
    tarifaServicio: '80.00',
    total: '800.00',
  },
  {
    idPedido: IDS.PEDIDO.denuncia1,
    nroPedido: 'BO-PED-0010',
    codigoQR: 'BO-QR-0010',
    codigoAlfanumerico: 'BO0010',
    usuarioId: IDS.USER.emisorCliente,
    comercioId: IDS.COMERCIO.denunciadoComercio,
    productoId: IDS.PRODUCTO.denunciadoComercio,
    tituloProducto: 'Leche del comercio denunciado',
    fechaVencimientoProducto: fecha(15),
    estado: 'ENTREGADO',
    fechaPedido: fecha(-5),
    cantidad: 1,
    precioUnitario: '900.00',
    precioBaseNeto: '800.00',
    comision: '90.00',
    subtotal: '900.00',
    tarifaServicio: '90.00',
    total: '900.00',
  },
  {
    idPedido: IDS.PEDIDO.denuncia2,
    nroPedido: 'BO-PED-0011',
    codigoQR: 'BO-QR-0011',
    codigoAlfanumerico: 'BO0011',
    usuarioId: IDS.USER.emisorCliente,
    comercioId: IDS.COMERCIO.denunciadoBajo,
    productoId: IDS.PRODUCTO.denunciadoBajo,
    tituloProducto: 'Gaseosa del comercio bajo investigación',
    fechaVencimientoProducto: fecha(15),
    estado: 'ENTREGADO',
    fechaPedido: fecha(-4),
    cantidad: 1,
    precioUnitario: '1000.00',
    precioBaseNeto: '900.00',
    comision: '100.00',
    subtotal: '1000.00',
    tarifaServicio: '100.00',
    total: '1000.00',
  },
  {
    idPedido: IDS.PEDIDO.denuncia3,
    nroPedido: 'BO-PED-0012',
    codigoQR: 'BO-QR-0012',
    codigoAlfanumerico: 'BO0012',
    usuarioId: IDS.USER.emisorCliente,
    comercioId: IDS.COMERCIO.denunciadoSancionable,
    productoId: IDS.PRODUCTO.denunciadoSancionable,
    tituloProducto: 'Yogur del comercio sancionable',
    fechaVencimientoProducto: fecha(15),
    estado: 'ENTREGADO',
    fechaPedido: fecha(-3),
    cantidad: 1,
    precioUnitario: '700.00',
    precioBaseNeto: '600.00',
    comision: '70.00',
    subtotal: '700.00',
    tarifaServicio: '70.00',
    total: '700.00',
  },
  {
    idPedido: IDS.PEDIDO.denuncia4,
    nroPedido: 'BO-PED-0013',
    codigoQR: 'BO-QR-0013',
    codigoAlfanumerico: 'BO0013',
    usuarioId: IDS.USER.emisorCliente,
    comercioId: IDS.COMERCIO.denunciadoSancionable,
    productoId: IDS.PRODUCTO.denunciadoSancionable,
    tituloProducto: 'Yogur del comercio sancionable',
    fechaVencimientoProducto: fecha(15),
    estado: 'ENTREGADO',
    fechaPedido: fecha(-2),
    cantidad: 1,
    precioUnitario: '700.00',
    precioBaseNeto: '600.00',
    comision: '70.00',
    subtotal: '700.00',
    tarifaServicio: '70.00',
    total: '700.00',
  },
  {
    idPedido: IDS.PEDIDO.denuncia5,
    nroPedido: 'BO-PED-0014',
    codigoQR: 'BO-QR-0014',
    codigoAlfanumerico: 'BO0014',
    usuarioId: IDS.USER.emisorCliente,
    comercioId: IDS.COMERCIO.denunciadoComercio,
    productoId: IDS.PRODUCTO.denunciadoComercio,
    tituloProducto: 'Leche del comercio denunciado',
    fechaVencimientoProducto: fecha(15),
    estado: 'ENTREGADO',
    fechaPedido: fecha(-14),
    cantidad: 1,
    precioUnitario: '900.00',
    precioBaseNeto: '800.00',
    comision: '90.00',
    subtotal: '900.00',
    tarifaServicio: '90.00',
    total: '900.00',
  },
  {
    idPedido: IDS.PEDIDO.denuncia6,
    nroPedido: 'BO-PED-0015',
    codigoQR: 'BO-QR-0015',
    codigoAlfanumerico: 'BO0015',
    usuarioId: IDS.USER.emisorCliente,
    comercioId: IDS.COMERCIO.denunciadoComercio,
    productoId: IDS.PRODUCTO.denunciadoComercio,
    tituloProducto: 'Leche del comercio denunciado',
    fechaVencimientoProducto: fecha(15),
    estado: 'ENTREGADO',
    fechaPedido: fecha(-17),
    cantidad: 1,
    precioUnitario: '900.00',
    precioBaseNeto: '800.00',
    comision: '90.00',
    subtotal: '900.00',
    tarifaServicio: '90.00',
    total: '900.00',
  },
  {
    idPedido: IDS.PEDIDO.denuncia7,
    nroPedido: 'BO-PED-0016',
    codigoQR: 'BO-QR-0016',
    codigoAlfanumerico: 'BO0016',
    usuarioId: IDS.USER.denunciadoCliente,
    comercioId: IDS.COMERCIO.emisorComercio,
    productoId: IDS.PRODUCTO.emisorComercio,
    tituloProducto: 'Producto del comercio emisor',
    fechaVencimientoProducto: fecha(15),
    estado: 'CANCELADO_POR_FALTA_RETIRO',
    fechaPedido: fecha(-6),
    cantidad: 1,
    precioUnitario: '950.00',
    precioBaseNeto: '850.00',
    comision: '95.00',
    subtotal: '950.00',
    tarifaServicio: '95.00',
    total: '950.00',
  },
];

const bajas: BajaSeed[] = [
  {
    id: IDS.BAJA.clientePendiente,
    usuarioId: IDS.USER.bajaClientePendiente,
    motivo: 'Ya no uso la plataforma',
    estado: 'PENDIENTE',
    estadoPrevioUsuario: 'HABILITADO',
    observaciones: null,
    resueltoPorId: null,
    resueltoEn: null,
    createdAt: fecha(-1),
  },
  {
    id: IDS.BAJA.comercioPendiente,
    usuarioId: IDS.USER.bajaComercioPendiente,
    motivo: 'Cierro el local',
    estado: 'PENDIENTE',
    estadoPrevioUsuario: 'HABILITADO',
    observaciones: null,
    resueltoPorId: null,
    resueltoEn: null,
    createdAt: fecha(-2),
  },
  {
    id: IDS.BAJA.bloqueada,
    usuarioId: IDS.USER.bajaBloqueada,
    motivo: 'Cambio de cuenta',
    estado: 'PENDIENTE',
    estadoPrevioUsuario: 'HABILITADO',
    observaciones: null,
    resueltoPorId: null,
    resueltoEn: null,
    createdAt: fecha(-1),
  },
  {
    id: IDS.BAJA.aprobada,
    usuarioId: IDS.USER.bajaAprobada,
    motivo: 'Ya no la necesito',
    estado: 'APROBADA',
    estadoPrevioUsuario: 'HABILITADO',
    observaciones: null,
    resueltoPorId: null,
    resueltoEn: fecha(-3),
    createdAt: fecha(-5),
  },
  {
    id: IDS.BAJA.rechazada,
    usuarioId: IDS.USER.bajaRechazada,
    motivo: 'Quiero darme de baja',
    estado: 'RECHAZADA',
    estadoPrevioUsuario: 'HABILITADO',
    observaciones: 'Tenés un pedido pendiente de retiro.',
    resueltoPorId: null,
    resueltoEn: fecha(-2),
    createdAt: fecha(-4),
  },
];

const reportes: ReporteSeed[] = [
  {
    idPedido: IDS.PEDIDO.denuncia1,
    idEmisor: IDS.USER.emisorCliente,
    idDenunciado: IDS.USER.denunciadoComercio,
    tipoDestino: 'COMERCIO',
    motivo: 'El producto estaba en mal estado/era diferente',
    motivoCodigo: 'PRODUCTO_MAL_ESTADO',
    descripcion: 'El producto llegó vencido.',
    estado: 'PENDIENTE_REVISION',
    fechaReporte: fecha(-4),
    idAdmin: null,
    fechaResolucion: null,
  },
  {
    idPedido: IDS.PEDIDO.denuncia2,
    idEmisor: IDS.USER.emisorCliente,
    idDenunciado: IDS.USER.denunciadoBajo,
    tipoDestino: 'COMERCIO',
    motivo: 'El comercio estaba cerrado al ir a retirar',
    motivoCodigo: 'COMERCIO_CERRADO',
    descripcion: 'El comercio estaba cerrado en el horario publicado.',
    estado: 'BAJO_INVESTIGACION',
    fechaReporte: fecha(-3),
    idAdmin: null,
    fechaResolucion: null,
  },
  {
    idPedido: IDS.PEDIDO.denuncia3,
    idEmisor: IDS.USER.emisorCliente,
    idDenunciado: IDS.USER.denunciadoSancionable,
    tipoDestino: 'COMERCIO',
    motivo: 'El comercio no respetó el precio',
    motivoCodigo: 'PRECIO_NO_RESPETADO',
    descripcion: 'Se cobró un importe distinto al publicado.',
    estado: 'PENDIENTE_REVISION',
    fechaReporte: fecha(-2),
    idAdmin: null,
    fechaResolucion: null,
  },
  {
    idPedido: IDS.PEDIDO.denuncia4,
    idEmisor: IDS.USER.emisorCliente,
    idDenunciado: IDS.USER.denunciadoSancionable,
    tipoDestino: 'COMERCIO',
    motivo: 'El producto estaba en mal estado/era diferente',
    motivoCodigo: 'PRODUCTO_MAL_ESTADO',
    descripcion: 'El pedido incluía un producto vencido.',
    estado: 'PENDIENTE_REVISION',
    fechaReporte: fecha(-2),
    idAdmin: null,
    fechaResolucion: null,
  },
  {
    idPedido: IDS.PEDIDO.denuncia5,
    idEmisor: IDS.USER.emisorCliente,
    idDenunciado: IDS.USER.denunciadoComercio,
    tipoDestino: 'COMERCIO',
    motivo: 'Otro motivo',
    motivoCodigo: 'OTRO',
    descripcion: 'El pedido se entregó fuera de la franja acordada.',
    estado: 'RESUELTO',
    fechaReporte: fecha(-12),
    idAdmin: null,
    fechaResolucion: fecha(-10),
  },
  {
    idPedido: IDS.PEDIDO.denuncia6,
    idEmisor: IDS.USER.emisorCliente,
    idDenunciado: IDS.USER.denunciadoComercio,
    tipoDestino: 'COMERCIO',
    motivo: 'Otro motivo',
    motivoCodigo: 'OTRO',
    descripcion: 'El comercio no respondió los mensajes.',
    estado: 'DESESTIMADO',
    fechaReporte: fecha(-15),
    idAdmin: null,
    fechaResolucion: fecha(-13),
  },
  {
    idPedido: IDS.PEDIDO.denuncia7,
    idEmisor: IDS.USER.emisorComercio,
    idDenunciado: IDS.USER.denunciadoCliente,
    tipoDestino: 'CLIENTE',
    motivo: 'El cliente no se presentó a retirar el producto',
    motivoCodigo: 'CLIENTE_NO_RETIRO',
    descripcion: 'El cliente no retiró el pedido en la franja indicada.',
    estado: 'PENDIENTE_REVISION',
    fechaReporte: fecha(-1),
    idAdmin: null,
    fechaResolucion: null,
  },
];

async function limpiarSeed(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.notificacion.deleteMany({
      where: { usuarioId: { in: SEED_USER_IDS } },
    });
    await tx.calificacion.deleteMany({
      where: { id_pedido: { in: SEED_PEDIDO_IDS } },
    });
    await tx.reporte.deleteMany({
      where: {
        OR: [
          { id_pedido: { in: SEED_PEDIDO_IDS } },
          { id_emisor: { in: SEED_USER_IDS } },
          { id_denunciado: { in: SEED_USER_IDS } },
        ],
      },
    });
    await tx.pago.deleteMany({
      where: { pedidoId: { in: SEED_PEDIDO_IDS } },
    });
    await tx.pedidoItem.deleteMany({
      where: { pedidoId: { in: SEED_PEDIDO_IDS } },
    });
    await tx.pedido.deleteMany({
      where: { id_pedido: { in: SEED_PEDIDO_IDS } },
    });
    await tx.solicitudBaja.deleteMany({
      where: {
        OR: [
          { id: { in: SEED_BAJA_IDS } },
          { usuarioId: { in: SEED_USER_IDS } },
        ],
      },
    });
    await tx.canasta.deleteMany({
      where: {
        OR: [
          { usuarioId: { in: SEED_USER_IDS } },
          { comercioId: { in: SEED_COMERCIO_IDS } },
        ],
      },
    });
    await tx.credencialMp.deleteMany({
      where: { comercioId: { in: SEED_COMERCIO_IDS } },
    });
    await tx.auditoriaVencimientoOferta.deleteMany({
      where: { productoId: { in: SEED_PRODUCTO_IDS } },
    });
    await tx.producto.deleteMany({
      where: { idProducto: { in: SEED_PRODUCTO_IDS } },
    });
    await tx.comercio.deleteMany({
      where: { idComercio: { in: SEED_COMERCIO_IDS } },
    });
    await tx.direccion.deleteMany({
      where: { usuarioId: { in: SEED_USER_IDS } },
    });
    await tx.usuario.deleteMany({
      where: { id: { in: SEED_USER_IDS } },
    });
  });
}

async function crearUsuarios(
  prisma: PrismaClient,
  passwordHash: string,
): Promise<void> {
  for (const usuario of usuarios) {
    await prisma.usuario.create({
      data: {
        ...usuario,
        passwordHash,
      },
    });
  }
}

async function crearDirecciones(prisma: PrismaClient): Promise<void> {
  const direcciones = [
    {
      id: IDS.DIRECCION.altaPendiente1,
      usuarioId: IDS.USER.altaPendiente1,
      calle: 'San Martín',
      numero: '1001',
      descripcion: 'Dirección del alta pendiente uno.',
      latitud: '-54.808144',
      longitud: '-68.311948',
    },
    {
      id: IDS.DIRECCION.altaPendiente2,
      usuarioId: IDS.USER.altaPendiente2,
      calle: 'Kuanip',
      numero: '1002',
      descripcion: 'Dirección del alta pendiente dos.',
      latitud: '-54.818471',
      longitud: '-68.339811',
    },
    {
      id: IDS.DIRECCION.altaRechazada,
      usuarioId: IDS.USER.altaRechazada,
      calle: 'Gobernador Paz',
      numero: '1003',
      descripcion: 'Dirección del alta rechazada.',
      latitud: '-54.812443',
      longitud: '-68.330813',
    },
    {
      id: IDS.DIRECCION.altaAprobadaReciente,
      usuarioId: IDS.USER.altaAprobadaReciente,
      calle: 'Malvinas Argentinas',
      numero: '1004',
      descripcion: 'Dirección del alta aprobada reciente.',
      latitud: '-54.818744',
      longitud: '-68.323859',
    },
    {
      id: IDS.DIRECCION.altaAprobadaVieja,
      usuarioId: IDS.USER.altaAprobadaVieja,
      calle: 'Ruta 3',
      numero: '1005',
      descripcion: 'Dirección del alta aprobada vieja.',
      latitud: '-54.788253',
      longitud: '-68.225185',
    },
  ];

  for (const direccion of direcciones) {
    await prisma.direccion.create({
      data: {
        ...direccion,
        etiqueta: 'Casa',
        localidad: 'Ushuaia',
        esPredeterminada: true,
      },
    });
  }
}

async function crearComercios(
  prisma: PrismaClient,
  adminId: string,
): Promise<void> {
  for (const comercio of comercios) {
    await prisma.comercio.create({
      data: {
        ...comercio,
        resueltoPorId: comercio.resueltoEn ? adminId : null,
      },
    });
  }
}

async function crearProductos(
  prisma: PrismaClient,
  categorias: Map<string, string>,
): Promise<void> {
  for (const producto of productos) {
    const categoriaId = categorias.get(producto.categoriaSlug);
    if (!categoriaId) {
      throw new Error(
        `Falta la categoría ${producto.categoriaSlug}. Ejecutá npm run seed primero.`,
      );
    }

    await prisma.producto.create({
      data: {
        idProducto: producto.idProducto,
        comercioId: producto.comercioId,
        categoriaId,
        titulo: producto.titulo,
        descripcion: producto.descripcion,
        fechaVencimiento: producto.fechaVencimiento,
        stock: producto.stock,
        precioLista: producto.precioLista,
        precioBaseNeto: producto.precioBaseNeto,
        precioPublico: producto.precioPublico,
        comisionMenorcostTasaAplicada: COMISION_MENORCOST,
        tasaMpEstimadaAplicada: TASA_MP,
        imagen: '/uploads/producto-test.png',
        estado: producto.estado,
        pausadoPorBaja: producto.pausadoPorBaja,
      },
    });
  }
}

async function crearPedidos(prisma: PrismaClient): Promise<void> {
  for (const pedido of pedidos) {
    await prisma.pedido.create({
      data: {
        id_pedido: pedido.idPedido,
        nroPedido: pedido.nroPedido,
        usuarioId: pedido.usuarioId,
        comercioId: pedido.comercioId,
        estado: pedido.estado,
        codigoQR: pedido.codigoQR,
        codigoAlfanumerico: pedido.codigoAlfanumerico,
        fecha_pedido: pedido.fechaPedido,
        subtotal: pedido.subtotal,
        tarifa_servicio: pedido.tarifaServicio,
        comisionMenorcostTasa: COMISION_MENORCOST,
        tasaMpEstimada: TASA_MP,
        total: pedido.total,
        formaPago: 'MERCADO_PAGO',
        items: {
          create: [
            {
              productoId: pedido.productoId,
              nroLinea: 1,
              cantidad: pedido.cantidad,
              precio_unitario: pedido.precioUnitario,
              precioBaseNetoAplicado: pedido.precioBaseNeto,
              comisionMenorcostMonto: pedido.comision,
              subtotal: pedido.subtotal,
              nombreHistorico: pedido.tituloProducto,
              fechaVencimientoHistorica: pedido.fechaVencimientoProducto,
            },
          ],
        },
      },
    });
  }
}

async function crearPedidoBloqueado(
  prisma: PrismaClient,
  productoDemo: {
    idProducto: string;
    comercioId: string;
    titulo: string;
    fechaVencimiento: Date;
  },
): Promise<void> {
  await prisma.pedido.create({
    data: {
      id_pedido: IDS.PEDIDO.bajaBloqueado,
      nroPedido: 'BO-PED-0003',
      usuarioId: IDS.USER.bajaBloqueada,
      comercioId: productoDemo.comercioId,
      estado: 'PENDIENTE_DE_RETIRO',
      codigoQR: 'BO-QR-0003',
      codigoAlfanumerico: 'BO0003',
      fecha_pedido: fecha(-1),
      subtotal: '3500.00',
      tarifa_servicio: '350.00',
      comisionMenorcostTasa: COMISION_MENORCOST,
      tasaMpEstimada: TASA_MP,
      total: '3500.00',
      formaPago: 'MERCADO_PAGO',
      items: {
        create: [
          {
            productoId: productoDemo.idProducto,
            nroLinea: 1,
            cantidad: 1,
            precio_unitario: '3500.00',
            precioBaseNetoAplicado: '2800.00',
            comisionMenorcostMonto: '350.00',
            subtotal: '3500.00',
            nombreHistorico: productoDemo.titulo,
            fechaVencimientoHistorica: productoDemo.fechaVencimiento,
          },
        ],
      },
    },
  });

  await prisma.pago.create({
    data: {
      pedidoId: IDS.PEDIDO.bajaBloqueado,
      montoTransaccion: '3500.00',
      estado: 'PAGADO',
      moneda: 'ARS',
    },
  });
}

async function crearBajas(
  prisma: PrismaClient,
  adminId: string,
): Promise<void> {
  for (const baja of bajas) {
    const resuelta = baja.estado !== 'PENDIENTE';
    await prisma.solicitudBaja.create({
      data: {
        ...baja,
        resueltoPorId: resuelta ? adminId : baja.resueltoPorId,
      },
    });
  }
}

async function crearReportes(
  prisma: PrismaClient,
  adminId: string,
): Promise<void> {
  for (const reporte of reportes) {
    const cerrado =
      reporte.estado === 'RESUELTO' || reporte.estado === 'DESESTIMADO';
    await prisma.reporte.create({
      data: {
        id_pedido: reporte.idPedido,
        id_emisor: reporte.idEmisor,
        id_denunciado: reporte.idDenunciado,
        tipo_destino: reporte.tipoDestino,
        motivo: reporte.motivo,
        motivoCodigo: reporte.motivoCodigo,
        descripcion: reporte.descripcion,
        estado_reporte: reporte.estado,
        fecha_reporte: reporte.fechaReporte,
        id_admin: cerrado ? adminId : reporte.idAdmin,
        fecha_resolucion: reporte.fechaResolucion,
      },
    });
  }
}

async function seedBackoffice(prisma: PrismaClient, adminId: string): Promise<void> {
  const admin = { id: adminId };

  const categoriasRequeridas = [
    'aceites-y-conservas',
    'leches',
    'gaseosas',
    'yogures',
  ];
  const categoriasDb = await prisma.categoria.findMany({
    where: { slug: { in: categoriasRequeridas } },
    select: { idCategoria: true, slug: true },
  });
  const categorias = new Map(
    categoriasDb.map((categoria) => [categoria.slug, categoria.idCategoria]),
  );

  for (const slug of categoriasRequeridas) {
    if (!categorias.has(slug)) {
      throw new Error(
        `Falta la categoría ${slug}. Ejecutá npm run seed antes del seed de backoffice.`,
      );
    }
  }

  const productoDemo = await prisma.producto.findUnique({
    where: { idProducto: PRODUCTO_DEMO_ID },
    select: {
      idProducto: true,
      comercioId: true,
      titulo: true,
      fechaVencimiento: true,
    },
  });

  if (!productoDemo) {
    throw new Error(
      'Falta el producto demo del seed principal. Ejecutá npm run seed antes del seed de backoffice.',
    );
  }

  const passwordHash = await hash(PASSWORD_DEMO, 10);

  await limpiarSeed(prisma);
  await crearUsuarios(prisma, passwordHash);
  await crearDirecciones(prisma);
  await crearComercios(prisma, admin.id);
  await crearProductos(prisma, categorias);
  await crearPedidos(prisma);
  await crearPedidoBloqueado(prisma, productoDemo);
  await crearBajas(prisma, admin.id);
  await crearReportes(prisma, admin.id);

  const [
    altasPendientes,
    altasAprobadas30Dias,
    bajasSolicitadas,
    denunciasAbiertas,
  ] = await Promise.all([
    prisma.usuario.count({
      where: {
        rol: 'COMERCIANTE',
        estado: 'PENDIENTE_VERIFICACION',
        deletedAt: null,
      },
    }),
    prisma.usuario.count({
      where: {
        rol: 'COMERCIANTE',
        estado: 'HABILITADO',
        createdAt: { gte: fecha(-30) },
        deletedAt: null,
      },
    }),
    prisma.solicitudBaja.count({ where: { estado: 'PENDIENTE' } }),
    prisma.reporte.count({
      where: {
        estado_reporte: {
          in: ['PENDIENTE_REVISION', 'BAJO_INVESTIGACION'],
        },
      },
    }),
  ]);

  console.log('Seed de backoffice aplicado.');
  console.log(`Altas pendientes: ${altasPendientes}`);
  console.log(`Altas aprobadas (30 días): ${altasAprobadas30Dias}`);
  console.log(`Bajas solicitadas: ${bajasSolicitadas}`);
  console.log(`Denuncias abiertas: ${denunciasAbiertas}`);
  console.log(`Usuarios sembrados: ${usuarios.length}`);
  console.log(`Contraseña de todos los usuarios: ${PASSWORD_DEMO}`);
  console.log('Altas pendientes:');
  console.log('  bo.alta.pendiente1@test.com');
  console.log('  bo.alta.pendiente2@test.com');
  console.log('Bajas pendientes:');
  console.log('  bo.baja.cliente.pendiente@test.com');
  console.log('  bo.baja.comercio.pendiente@test.com');
  console.log('  bo.baja.bloqueada@test.com');
  console.log('Denuncias abiertas:');
  console.log('  R1, R2, R3, R4 y R7');
  console.log('Denunciados:');
  console.log('  bo.denuncia.denunciado.comercio@test.com');
  console.log('  bo.denuncia.denunciado.bajo@test.com');
  console.log('  bo.denuncia.denunciado.sancionable@test.com');
  console.log('  bo.denuncia.denunciado.cliente@test.com');
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error('DATABASE_URL no está definida');
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  try {
    console.log('==> Aplicando seed base (categorías y datos demo)...');
    const adminId = await seedBase(prisma);
    console.log('==> Aplicando seed de backoffice (altas, bajas y denuncias)...');
    await seedBackoffice(prisma, adminId);
    console.log('Seed unificada aplicada correctamente.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
