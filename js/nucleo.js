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
