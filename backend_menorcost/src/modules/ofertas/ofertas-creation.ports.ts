import type { CreateOfferDto } from './dto/create-oferta.dto.js';
import type { UpdateOfferDto } from './dto/update-oferta.dto.js';

export const OFFER_ACCESS = Symbol('OFFER_ACCESS');
export const OFFER_CATEGORIES = Symbol('OFFER_CATEGORIES');
export const OFFER_REPOSITORY = Symbol('OFFER_REPOSITORY');
export const OFFER_RESERVATIONS = Symbol('OFFER_RESERVATIONS');

export type OfferStatus = 'ACTIVO' | 'PAUSADO' | 'VENCIDO_ELIMINADO' | 'ELIMINADO';
export type ManageableOfferStatus = 'ACTIVO' | 'PAUSADO' | 'ELIMINADO';

export interface OfferAccess {
  assertCanPublish(userId: string, comercioId: string): Promise<void>;
  assertMercadoPagoLinked(
    userId: string,
    comercioId: string,
  ): Promise<void>;
}

export interface OfferReservations {
  getReservedUnitsForOffer(offerId: string): Promise<number>;
  getReservedUnitsForOwner(userId: string): Promise<number>;
  getReservedUnitsByOfferForOwner(userId: string): Promise<Map<string, number>>;
}

export interface OfferCategories {
  assertExists(categoriaId: string): Promise<void>;
}

export interface OfferImage {
  buffer: Buffer;
  mimetype: string;
}

export interface OfferRecord {
  id: string;
  imagen: string;
  estado: 'ACTIVO';
}

export interface OfferDetails {
  id: string;
  comercioId: string;
  categoriaId: string;
  titulo: string;
  descripcion: string;
  fechaVencimiento: string;
  stock: number;
  precioLista: string;
  precioBaseNeto: string;
  precioPublico: string;
  comisionMenorcostTasaAplicada: string;
  tasaMpEstimadaAplicada: string;
  imagen: string;
  estado: OfferStatus;
}
export interface OfferWithReservations extends OfferDetails {
  unidadesReservadas: number;
}
export interface OfferDashboardSummary {
  total: number;
  activas: number;
  pausadas: number;
  proximasAVencer: number;
  vencidas: number;
  sinStock: number;
  unidadesReservadas: number;
}
export interface OfferRepository {
  create(
    data: CreateOfferDto &
      CalculatedOfferPrices & {
        imagen: string;
        estado: 'ACTIVO';
      },
  ): Promise<OfferRecord>;

  listByOwner(userId: string): Promise<OfferDetails[]>;

  findByIdForOwner(
    userId: string,
    offerId: string,
  ): Promise<OfferDetails | null>;

  updateForOwner(
    userId: string,
    offerId: string,
    data: Partial<CalculatedOfferPrices> &
      Pick<
        UpdateOfferDto,
        'precioLista' | 'stock' | 'fechaVencimiento'
      > & {
        imagen?: string;
      },
  ): Promise<OfferDetails | null>;

  updateStatusForOwner(
    userId: string,
    offerId: string,
    estado: ManageableOfferStatus,
  ): Promise<OfferDetails | null>;
}
export interface CalculatedOfferPrices {
  precioBaseNeto: string;
  precioPublico: string;
  comisionMenorcostTasaAplicada: string;
  tasaMpEstimadaAplicada: string;
}
