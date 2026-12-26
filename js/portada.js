// Portada: un ecualizador 3D que baila con la música, con la carátula elegida flotando encima.
const BARRAS = 24, FILAS = 7;

export function ecualizador(caja, pistas, { portada, tocar, energia }) {
  const lista = pistas.filter(portada).slice(0, 12);
  if (!lista.length) { caja.remove(); return; }
  const escena = caja.querySelector('.eq-escena'), lienzo = escena.querySelector('canvas');
  const flujo = escena.querySelector('.flujo');
  // Carrusel 3D: la elegida de frente y las demás giradas a los lados.
  const tapas = lista.map((t, i) => {
    const b = document.createElement('button'), img = new Image();
    b.className = 'eq-tapa';
    b.setAttribute('aria-label', `${t.title} · ${t.artist}`);
    img.alt = '';
    img.draggable = false;
    // Si la carátula no carga, queda el título en su sitio.
    img.onerror = () => b.append(t.title);
    img.src = portada(t);
    b.append(img);
    b.onclick = () => { if (movido > 8) return; if (i === n) tocar(lista, n); else pasar(i - n); };
    flujo.append(b);
    return b;
  });
  let tapa = tapas[0];
  const titulo = caja.querySelector('.orbita-titulo'), artista = caja.querySelector('.orbita-artista');
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const c = lienzo.getContext('2d');
  let n = 0, x = null, movido = 0, tocado = performance.now();

  function elegir(i) {
    n = (i + lista.length) % lista.length;
    const m = lista.length;
    tapas.forEach((b, k) => {
      const d = ((k - n + m + Math.floor(m / 2)) % m) - Math.floor(m / 2), a = Math.abs(d);
      b.style.setProperty('--d', d);
      b.style.setProperty('--s', Math.sign(d));
      b.style.setProperty('--a', a);
      b.style.zIndex = 20 - a;
      b.classList.toggle('lejos', a > 3);
      b.classList.toggle('eq-caratula', !d);
      b.tabIndex = d ? -1 : 0;
      b.style.removeProperty('--golpe');
    });
    tapa = tapas[n];
    titulo.textContent = lista[n].title;
    artista.textContent = lista[n].artist;
  }
  const pasar = d => { tocado = performance.now(); elegir(n + d); };
  escena.querySelector('.eq-antes').onclick = () => pasar(-1);
  escena.querySelector('.eq-despues').onclick = () => pasar(1);
  caja.querySelector('.orbita-play').onclick = () => tocar(lista, n);
  // Deslizar con el dedo cambia de carátula.
  escena.onpointerdown = e => { x = e.clientX; movido = 0; };
  escena.onpointerup = e => {
    if (x === null) return;
    const d = e.clientX - x;
    movido = Math.abs(d);
    x = null;
    if (movido > 40) pasar(d < 0 ? 1 : -1);
  };
  escena.onpointercancel = () => { x = null; };

  // Cada fila es un instante anterior: el sonido se aleja hacia el fondo.
  const filas = Array.from({ length: FILAS }, () => new Array(BARRAS).fill(0.04));
  const picos = new Array(BARRAS).fill(0);
  let ultima = 0;

  function cuadro(ahora = 0) {
    if (!caja.isConnected) return;
    if (quieto) setTimeout(cuadro, 1000); else requestAnimationFrame(cuadro);
    const marco = lienzo.getBoundingClientRect();
    if (document.hidden || marco.bottom < 0 || !marco.width) return;
    const dpr = Math.min(devicePixelRatio || 1, 2), w = marco.width, h = marco.height;
    if (lienzo.width !== Math.round(w * dpr)) { lienzo.width = Math.round(w * dpr); lienzo.height = Math.round(h * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);

    const bandas = energia(), suena = bandas.some(v => v > 0.02);
    const nivel = filas[0].map((antes, i) => {
      // Graves en el centro y agudos hacia los lados.
      const d = Math.abs(i - (BARRAS - 1) / 2) / (BARRAS / 2);
      const meta = suena ? Math.pow(bandas[Math.floor(d * 22)], 2.2) : 0.1 + 0.08 * Math.sin(ahora / 700 + i * 0.55);
      return antes + (meta - antes) * (meta > antes ? 0.55 : 0.14);
    });
    if (ahora - ultima > 75) { ultima = ahora; filas.pop(); filas.splice(1, 0, filas[0]); }
    filas[0] = nivel;

    const paso = Math.min(w * 0.96, 900) / BARRAS, suelo = h * 0.86, alto = h * 0.52;
    for (let f = FILAS - 1; f >= 0; f--) {
      const p = 1 / (1 + f * 0.11), ancho = paso * p * 0.68, base = suelo - f * h * 0.055;
      for (let i = 0; i < BARRAS; i++) {
        const izq = w / 2 + (i - BARRAS / 2) * paso * p + (paso * p - ancho) / 2;
        const a = Math.max(3, filas[f][i] * alto * p);
        const tono = 8 + 38 * (1 - Math.abs(i - (BARRAS - 1) / 2) / (BARRAS / 2));
        if (f) {
          c.fillStyle = `hsla(${(tono + 360 - f * 16) % 360},85%,${58 - f * 4}%,${0.6 - f * 0.07})`;
          c.fillRect(izq, base - a, ancho, a);
          continue;
        }
        // Primera fila: columnas de luces con volumen, pico que cae y reflejo.
        const fondo = ancho * 0.28;
        for (let y = 0; y < a; y += 7) {
          const altura = y / alto, luz = 52 + altura * 28;
          c.fillStyle = `hsl(${tono + altura * 14},95%,${luz}%)`;
          c.fillRect(izq, base - y - 5, ancho - fondo, 5);
          c.fillStyle = `hsl(${tono + altura * 14},80%,${luz - 24}%)`;
          c.fillRect(izq + ancho - fondo, base - y - 6, fondo, 5);
          if (y < a * 0.45) {
            c.fillStyle = `hsla(${tono},95%,60%,${0.22 * (1 - y / (a * 0.45))})`;
            c.fillRect(izq, base + y + 4, ancho - fondo, 5);
          }
        }
        picos[i] = Math.max(picos[i] - alto * 0.006, a);
        c.fillStyle = '#fff3dc';
        c.fillRect(izq, base - picos[i] - 9, ancho - fondo, 3);
      }
    }
    if (!quieto && !suena && ahora - tocado > 6000) { tocado = ahora; elegir(n + 1); }
    tapa.style.setProperty('--golpe', suena ? (nivel[11] + nivel[12]) / 2 : 0);
  }
  elegir(0);
  cuadro();
}
