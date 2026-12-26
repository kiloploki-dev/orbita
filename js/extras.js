// Globo de radios, letras y reproductor de Mixcloud.
import { leerLRC } from './nucleo.js';

// ---------- globo: las emisoras dibujan los continentes ----------
export function globo(lienzo, emisoras, alElegir, sonando) {
  const c = lienzo.getContext('2d');
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lon = 0, lat = 0.55, zoom = 1, tocado = 0, proyectadas = [];
  const dedos = new Map();
  let recorrido = 0, separacion = 0;
  const RAD = Math.PI / 180;
  const limitar = z => Math.min(6, Math.max(0.8, z));

  lienzo.onpointerdown = e => { lienzo.setPointerCapture(e.pointerId); dedos.set(e.pointerId, e); if (dedos.size === 1) recorrido = 0; separacion = 0; };
  lienzo.onpointermove = e => {
    const antes = dedos.get(e.pointerId);
    if (!antes) return;
    dedos.set(e.pointerId, e);
    tocado = performance.now();
    if (dedos.size === 2) {
      const [a, b] = [...dedos.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (separacion) zoom = limitar(zoom * d / separacion);
      separacion = d;
      recorrido = 99;
      return;
    }
    const dx = e.clientX - antes.clientX, dy = e.clientY - antes.clientY;
    recorrido += Math.abs(dx) + Math.abs(dy);
    lon -= dx * 0.005 / zoom;
    lat = Math.max(-1.4, Math.min(1.4, lat + dy * 0.005 / zoom));
  };
  lienzo.onpointerup = e => {
    dedos.delete(e.pointerId);
    if (recorrido > 8) return;
    const caja = lienzo.getBoundingClientRect(), x = e.clientX - caja.left, y = e.clientY - caja.top;
    const cerca = proyectadas.map(p => ({ p, d: Math.hypot(p.x - x, p.y - y) })).sort((a, b) => a.d - b.d);
    if (cerca[0]?.d < 18) { tocado = performance.now(); alElegir(cerca.slice(0, 20).map(q => q.p.pista)); }
  };
  lienzo.onpointercancel = e => dedos.delete(e.pointerId);
  lienzo.onwheel = e => { e.preventDefault(); tocado = performance.now(); zoom = limitar(zoom * (e.deltaY < 0 ? 1.15 : 0.87)); };

  function cuadro() {
    if (!lienzo.isConnected) return;
    requestAnimationFrame(cuadro);
    const w = lienzo.clientWidth, h = lienzo.clientHeight;
    const nitidez = Math.min(devicePixelRatio || 1, 2), an = Math.round(w * nitidez), al = Math.round(h * nitidez);
    if (lienzo.width !== an || lienzo.height !== al) { lienzo.width = an; lienzo.height = al; }
    c.setTransform(nitidez, 0, 0, nitidez, 0, 0);
    if (!quieto && !dedos.size && performance.now() - tocado > 4000) lon += 0.0015;
    const R = Math.min(w, h) * 0.39 * zoom, cx = w / 2, cy = h / 2;
    const punto = (la, lo) => {
      const x = Math.cos(la) * Math.sin(lo - lon), y = Math.sin(la), z = Math.cos(la) * Math.cos(lo - lon);
      return { x: cx + x * R, y: cy - (y * Math.cos(lat) - z * Math.sin(lat)) * R, z: y * Math.sin(lat) + z * Math.cos(lat) };
    };
    c.clearRect(0, 0, w, h);
    const aura = c.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.25);
    aura.addColorStop(0, 'rgba(255,92,56,.45)'); aura.addColorStop(1, 'rgba(255,92,56,0)');
    c.fillStyle = aura; c.beginPath(); c.arc(cx, cy, R * 1.25, 0, 7); c.fill();
    const mar = c.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
    mar.addColorStop(0, '#3a2d63'); mar.addColorStop(1, '#0d0a18');
    c.fillStyle = mar; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.09)'; c.lineWidth = 1;
    const linea = f => {
      c.beginPath();
      let dentro = false;
      for (let i = 0; i <= 72; i++) {
        const p = punto(...f(i / 72));
        if (p.z > 0) dentro ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y);
        dentro = p.z > 0;
      }
      c.stroke();
    };
    for (let g = -60; g <= 60; g += 30) linea(t => [g * RAD, t * 360 * RAD]);
    for (let g = 0; g < 360; g += 30) linea(t => [(t * 180 - 90) * RAD, g * RAD]);
    proyectadas = [];
    const actual = sonando();
    let marcada;
    for (const e of emisoras) {
      const p = punto(e.lat * RAD, e.lon * RAD);
      if (p.z <= 0.02) continue;
      p.pista = e.pista;
      proyectadas.push(p);
      c.fillStyle = `rgba(255,${150 + p.z * 60 | 0},75,${0.3 + p.z * 0.7})`;
      const t = (1.4 + p.z * 1.4) * Math.sqrt(zoom);
      c.fillRect(p.x - t / 2, p.y - t / 2, t, t);
      if (e.pista.id === actual) marcada = p;
    }
    if (marcada) {
      const pulso = (performance.now() / 900) % 1;
      c.strokeStyle = `rgba(255,255,255,${1 - pulso})`; c.lineWidth = 2;
      c.beginPath(); c.arc(marcada.x, marcada.y, 5 + pulso * 22, 0, 7); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(marcada.x, marcada.y, 4, 0, 7); c.fill();
    }
  }
  cuadro();
}

// ---------- letras (LRCLIB, libre y sin clave) ----------
const sinAdornos = s => s.replace(/\s*[([][^)\]]*[)\]]/g, '').trim() || s;

export async function buscarLetra(t) {
  let [artista, titulo] = [t.artist, t.title];
  // Los vídeos suelen titularse "Artista - Canción".
  if (t.src === 'youtube' && titulo.includes(' - ')) [artista, titulo] = titulo.split(' - ');
  const p = new URLSearchParams({ track_name: sinAdornos(titulo), artist_name: artista });
  const r = await fetch(`https://lrclib.net/api/search?${p}`, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`error ${r.status}`);
  const lista = await r.json();
  const con = lista.find(l => l.syncedLyrics);
  if (con) return { sincronizada: true, lineas: leerLRC(con.syncedLyrics) };
  const sin = lista.find(l => l.plainLyrics);
  return sin ? { sincronizada: false, lineas: sin.plainLyrics.split('\n').map(texto => ({ texto })) } : null;
}

// ---------- Mixcloud: su reproductor oficial, a la vista ----------
const cargarScript = src => new Promise((ok, mal) => {
  const s = document.createElement('script');
  s.src = src; s.onload = ok; s.onerror = () => { s.remove(); mal(new Error('sin conexión con Mixcloud')); };
  document.head.append(s);
});

let widget;
export async function reproductorMC(marco, clave, avisos) {
  if (widget) { const w = await widget; await w.load(clave, true); return w; }
  widget = (async () => {
    await cargarScript('https://widget.mixcloud.com/media/js/widgetApi.js');
    const f = document.createElement('iframe');
    f.allow = 'autoplay'; f.title = 'Mixcloud'; f.width = '100%'; f.height = '120';
    f.src = `https://player-widget.mixcloud.com/widget/iframe/?autoplay=1&hide_cover=0&feed=${encodeURIComponent(clave)}`;
    marco.replaceChildren(f);
    const w = window.Mixcloud.PlayerWidget(f);
    await w.ready;
    w.events.play.on(() => avisos.estado(true));
    w.events.pause.on(() => avisos.estado(false));
    w.events.ended.on(avisos.fin);
    w.events.progress.on(avisos.tiempo);
    w.play();
    return w;
  })().catch(e => { widget = null; throw e; });
  return widget;
}
