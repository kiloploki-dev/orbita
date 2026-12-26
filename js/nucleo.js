// Lógica sin pantalla: orden de reproducción y lectura de etiquetas MP3.

// Orden en que suena una cola. Con azar, `primero` va delante y no se repite ninguna.
export function orden(n, primero, azar, rnd = Math.random) {
  const o = [...Array(n).keys()];
  if (!azar) return o;
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [o[i], o[j]] = [o[j], o[i]];
  }
  const k = o.indexOf(primero);
  if (k > 0) [o[0], o[k]] = [o[k], o[0]];
  return o;
}

const sinc = (b, i) => (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3];
const u32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;

function texto(d) {
  const cod = ['latin1', 'utf-16', 'utf-16be', 'utf-8'][d[0]] || 'latin1';
  return new TextDecoder(cod).decode(d.subarray(1)).split('\0')[0].trim();
}

// ID3v2.3 y 2.4: título, artista, álbum, número y carátula.
export function id3(b) {
  const r = {};
  if (b.length < 10 || b[0] !== 73 || b[1] !== 68 || b[2] !== 51 || b[3] < 3) return r;
  const v = b[3];
  const fin = Math.min(b.length, 10 + sinc(b, 6));
  let i = 10;
  if (b[5] & 0x40) i += v === 4 ? sinc(b, i) : u32(b, i) + 4;
  while (i + 10 <= fin) {
    const clave = String.fromCharCode(...b.subarray(i, i + 4));
    const n = v === 4 ? sinc(b, i + 4) : u32(b, i + 4);
    if (!/^[A-Z0-9]{4}$/.test(clave) || !n || i + 10 + n > fin) break;
    const d = b.subarray(i + 10, i + 10 + n);
    if (clave === 'TIT2') r.title = texto(d);
    if (clave === 'TPE1') r.artist = texto(d);
    if (clave === 'TALB') r.album = texto(d);
    if (clave === 'TRCK') r.track = parseInt(texto(d)) || 0;
    if (clave === 'APIC') {
      const finMime = d.indexOf(0, 1);
      const mime = new TextDecoder('latin1').decode(d.subarray(1, finMime));
      let j = finMime + 2; // salta el tipo de imagen
      if (d[0] === 1 || d[0] === 2) { while (j + 1 < d.length && (d[j] || d[j + 1])) j += 2; j += 2; }
      else { while (j < d.length && d[j]) j++; j++; }
      if (mime.startsWith('image/')) r.picture = { mime, data: d.slice(j) };
    }
    i += 10 + n;
  }
  return r;
}

// Sin etiquetas: "Artista - Título.mp3" y la carpeta como álbum.
export function delNombre(nombre, ruta = '') {
  const base = nombre.replace(/\.[^.]+$/, '').replace(/^\d{1,3}[\s._-]+/, '');
  const partes = base.split(' - ');
  const carpetas = ruta.split('/').slice(0, -1);
  return {
    title: partes.length > 1 ? partes.slice(1).join(' - ') : base,
    artist: partes.length > 1 ? partes[0] : 'Desconocido',
    album: carpetas.at(-1) || 'Sin álbum',
  };
}

// Letra con tiempos "[01:23.45] texto" a una lista ordenada.
export function leerLRC(lrc) {
  const r = [];
  for (const linea of lrc.split('\n')) {
    const texto = linea.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of linea.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)) r.push({ t: m[1] * 60 + Number(m[2]), texto });
  }
  return r.sort((a, b) => a.t - b.t);
}

// Sesión del DJ: una conocida por cada dos nuevas, sin repetir y evitando artista seguido.
export function mezcla(conocidas, nuevas, n = 40, rnd = Math.random) {
  const barajar = l => { const o = orden(l.length, 0, false); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o.map(i => l[i]); };
  const vistas = new Set();
  const unicas = l => barajar(l).filter(t => !vistas.has(t.id) && vistas.add(t.id));
  const a = unicas(conocidas), b = unicas(nuevas), cola = [], r = [];
  while ((a.length || b.length) && cola.length < n) cola.push(...a.splice(0, 1), ...b.splice(0, 2));
  while (cola.length && r.length < n) {
    const i = cola.findIndex(t => t.artist !== r.at(-1)?.artist);
    r.push(...cola.splice(Math.max(i, 0), 1));
  }
  return r;
}

// Enlace o URI de Spotify -> { tipo, id }.
export function idSpotify(texto) {
  const m = String(texto).match(/(?:open\.spotify\.com\/(?:intl-[\w-]+\/)?(?:embed\/)?|spotify:)(playlist|album)[/:]([A-Za-z0-9]{22})(?![A-Za-z0-9])/);
  return m && { tipo: m[1], id: m[2] };
}

// La página pública para incrustar una lista trae sus canciones en un bloque JSON.
export function leerSpotify(html) {
  const json = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  const e = json && JSON.parse(json).props?.pageProps?.state?.data?.entity;
  const pistas = (e?.trackList || []).filter(t => /^spotify:track:/.test(t.uri)).map(t => ({
    id: `sp:${t.uri.slice(14)}`, src: 'youtube', title: t.title, artist: String(t.subtitle || '').replace(/\u00a0/g, ' '),
    album: e.name, dur: Math.round((t.duration || 0) / 1000), cover: '',
  }));
  if (!pistas.length) throw new Error('No encuentro canciones: ¿la lista es pública?');
  return { nombre: e.name, pistas };
}

// Para comparar nombres sin fijarse en mayúsculas, acentos ni signos.
export const llave = s => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// El primer artista de "A, B feat. C".
export const principal = a => String(a).split(/,| feat\.? | ft\.? /i)[0].trim();


// Ficha de canción que llega de otra persona: solo lo necesario y direcciones seguras.
export function limpiarPista(t) {
  if (!t || !['audius', 'cc', 'archive', 'radio', 'youtube', 'mixcloud'].includes(t.src)) return null;
  const texto = v => String(v ?? '').slice(0, 300), web = v => /^https:\/\/[^\s"'<>\\]+$/.test(v) && v.length < 900 ? v : '';
  const r = { id: texto(t.id), src: t.src, title: texto(t.title), artist: texto(t.artist), album: texto(t.album), dur: Number(t.dur) || 0, cover: web(t.cover) };
  if (web(t.url)) r.url = t.url;
  if (/^[\w-]{11}$/.test(t.videoId)) r.videoId = t.videoId;
  if (t.src === 'mixcloud' && /^\/[^\s"'<>]+$/.test(t.clave)) r.clave = t.clave;
  if (!r.id || (!r.url && !['youtube', 'mixcloud'].includes(t.src))) return null;
  return r;
}

// Sin argumento inventa un código; con él, lo deja solo en letras y cifras válidas.
export function codigoSala(texto, rnd = Math.random) {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  if (texto === undefined) return Array.from({ length: 8 }, () => letras[Math.floor(rnd() * letras.length)]).join('');
  return String(texto).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
}
