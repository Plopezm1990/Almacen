// CUADRA PRO · fase 1: configuración publicada por entorno (cuadra-pro/config.json).
//
// Apagado por defecto. Se enciende por contexto de Netlify con variables de entorno:
//   CUADRA_PRO_ACTIVO=1            enseña la entrada en La Suite (Cuadrante de turnos).
//   CUADRA_PRO_API_URL=https://…   servicio de propuestas y de «Mi cuadrante» (opcional).
// Solo HTTPS, sin usuario, parámetros, comodines ni direcciones locales. Un valor inválido
// para la build (no se publica nada a medias). El origen del servicio se añade a connect-src.

export const CUADRA_PRO_CONFIG_PATH = 'cuadra-pro/config.json';

const APAGADO = Object.freeze({ activo: false, apiUrl: '' });

function leerActivo(valor) {
  const v = String(valor ?? '').trim().toLowerCase();
  if (v === '' || v === '0' || v === 'false') return false;
  if (v === '1' || v === 'true') return true;
  throw new Error('CUADRA_PRO_ACTIVO_INVALIDO: usa 1 (encendido) o 0 (apagado)');
}

// Devuelve la dirección normalizada (sin barra final) o lanza CUADRA_PRO_API_URL_INVALIDA.
export function validarApiCuadraPro(valor) {
  const crudo = String(valor ?? '').trim();
  if (crudo === '') return '';
  const invalida = () => new Error('CUADRA_PRO_API_URL_INVALIDA: debe ser https://servidor[/ruta], sin usuario, parámetros ni direcciones locales');
  if (!/^https:\/\/[A-Za-z0-9.-]+(:\d{1,5})?(\/[A-Za-z0-9._~\/-]*)?$/.test(crudo)) throw invalida();
  let url;
  try { url = new URL(crudo); } catch { throw invalida(); }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw invalida();
  if (!host.includes('.') || host === 'localhost' || host.endsWith('.localhost') || /^[\d.]+$/.test(host)) throw invalida();
  return crudo.replace(/\/+$/, '');
}

export function origenApiCuadraPro(apiUrl) {
  const limpio = validarApiCuadraPro(apiUrl);
  return limpio ? new URL(limpio).origin : '';
}

export function configCuadraProPublicada(env = {}) {
  const activo = leerActivo(env.CUADRA_PRO_ACTIVO);
  if (!activo) return { ...APAGADO };
  return { activo: true, apiUrl: validarApiCuadraPro(env.CUADRA_PRO_API_URL) };
}

export function textoConfigCuadraPro(config) {
  return JSON.stringify({ activo: config.activo === true, apiUrl: config.apiUrl || '' }, null, 2) + '\n';
}
