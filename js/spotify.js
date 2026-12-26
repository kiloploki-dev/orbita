// Lee una lista pública de Spotify sin claves ni cuenta.
import { leerSpotify } from './nucleo.js';

export async function traer({ tipo, id }) {
  // En la app instalada la petición sale del móvil; en el PC la hace servidor.py (el navegador no puede).
  const nativo = window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins.CapacitorHttp;
  let estado, html;
  if (nativo) {
    const r = await nativo.get({ url: `https://open.spotify.com/embed/${tipo}/${id}`, responseType: 'text' });
    estado = r.status; html = r.data;
  } else {
    const r = await fetch(`spotify/${tipo}/${id}`);
    estado = r.status; html = await r.text();
  }
  if (estado !== 200) throw new Error('Spotify no ha respondido');
  return leerSpotify(html);
}
