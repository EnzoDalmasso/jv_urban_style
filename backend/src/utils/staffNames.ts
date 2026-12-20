// Nombre visible de un profesional. Antes tenía reemplazos fijos para nombres viejos de la
// base (que renombraban a cualquier "Nico" o "Lara" nuevo); ahora se muestra el nombre tal cual.
export function normalizeStaffName(name: string) {
  return name.trim();
}
