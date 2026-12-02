/**
 * Couches NASA GIBS (Global Imagery Browse Services, EOSDIS) proposées dans Observation de la Terre. Identifiants
 * vérifiés dans le GetCapabilities WMS EPSG:4326 « best » de GIBS (02/12/2026). Service public, sans compte ni clé.
 * Nature : « measurement » pour l'imagerie et les détections, « calculation » pour les indices dérivés (NDVI),
 * « modelled » pour les produits issus d'un algorithme d'estimation (température de surface, précipitations, humidité).
 */
export interface GibsLayer { id: string; title: string; nature: "measurement" | "calculation" | "modelled"; format: "image/jpeg" | "image/png"; cadence: string }
export const GIBS_LAYERS: GibsLayer[] = [
  { id: "VIIRS_NOAA20_CorrectedReflectance_TrueColor", title: "Couleurs naturelles — VIIRS (NOAA-20)", nature: "measurement", format: "image/jpeg", cadence: "quotidienne" },
  { id: "VIIRS_SNPP_CorrectedReflectance_TrueColor", title: "Couleurs naturelles — VIIRS (Suomi NPP)", nature: "measurement", format: "image/jpeg", cadence: "quotidienne" },
  { id: "MODIS_Aqua_CorrectedReflectance_TrueColor", title: "Couleurs naturelles — MODIS (Aqua)", nature: "measurement", format: "image/jpeg", cadence: "quotidienne" },
  { id: "MODIS_Terra_CorrectedReflectance_TrueColor", title: "Couleurs naturelles — MODIS (Terra)", nature: "measurement", format: "image/jpeg", cadence: "quotidienne" },
  { id: "VIIRS_NOAA20_CorrectedReflectance_BandsM11-I2-I1", title: "Fausses couleurs (M11-I2-I1 : végétation, eau, brûlis) — VIIRS (NOAA-20)", nature: "measurement", format: "image/jpeg", cadence: "quotidienne" },
  { id: "MODIS_Terra_NDVI_8Day", title: "NDVI — MODIS (Terra), synthèse de 8 jours", nature: "calculation", format: "image/png", cadence: "8 jours" },
  { id: "MODIS_Terra_Land_Surface_Temp_Day", title: "Température de surface diurne — MODIS (Terra)", nature: "modelled", format: "image/png", cadence: "quotidienne" },
  { id: "IMERG_Precipitation_Rate", title: "Intensité des précipitations — IMERG (GPM)", nature: "modelled", format: "image/png", cadence: "30 minutes" },
  { id: "AMSRU2_Soil_Moisture_NPD_Day", title: "Humidité du sol — AMSR2 (GCOM-W1)", nature: "modelled", format: "image/png", cadence: "quotidienne" },
  { id: "MODIS_Combined_Flood_2-Day", title: "Zones inondées — MODIS (2 jours)", nature: "measurement", format: "image/png", cadence: "quotidienne" },
  { id: "VIIRS_SNPP_Thermal_Anomalies_375m_All", title: "Feux et anomalies thermiques — VIIRS (Suomi NPP)", nature: "measurement", format: "image/png", cadence: "quotidienne" },
];
export const GIBS_WMS = "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi";
export const GIBS_CREDIT = "Imagerie fournie par les services GIBS (Global Imagery Browse Services) de la NASA, composante de l'ESDIS (Earth Science Data and Information System).";

/** Emprise (degrés) d'un carré de côté `km` centré sur le point ; latitude bornée, longitude corrigée par cos(lat). */
export function bboxAround(lat: number, lon: number, km: number): [number, number, number, number] {
  const dLat = km / 2 / 111.32, dLon = km / 2 / (111.32 * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
  return [Math.max(-90, lat - dLat), Math.max(-180, lon - dLon), Math.min(90, lat + dLat), Math.min(180, lon + dLon)];
}

/** Requête WMS 1.3.0 GetMap (EPSG:4326 : ordre des axes latitude, longitude). */
export function gibsUrl(layer: GibsLayer, lat: number, lon: number, km: number, date: string, px = 768): string {
  const [a, b, c, d] = bboxAround(lat, lon, km);
  const w = px, h = Math.max(64, Math.round(px * ((c - a) / (d - b))));
  const q = new URLSearchParams({ SERVICE: "WMS", REQUEST: "GetMap", VERSION: "1.3.0", LAYERS: layer.id, STYLES: "", CRS: "EPSG:4326",
    BBOX: [a, b, c, d].map((v) => v.toFixed(5)).join(","), WIDTH: String(w), HEIGHT: String(h), FORMAT: layer.format, TRANSPARENT: layer.format === "image/png" ? "TRUE" : "FALSE", TIME: date });
  return `${GIBS_WMS}?${q}`;
}
