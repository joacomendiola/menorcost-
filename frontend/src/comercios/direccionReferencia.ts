import type { Direccion } from '../api';

export function textoDireccionReferencia(direccion: Direccion): string {
  const etiqueta = direccion.etiqueta.trim();
  return etiqueta || `${direccion.calle} ${direccion.numero}, ${direccion.localidad}`;
}
