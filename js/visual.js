// Galaxia 3D que late con la música: una en el fondo y otra en el escenario.
export function galaxia(lienzo, puntos, energia, visible, centro = () => 0.5, grosor = 1) {
  const c = lienzo.getContext('2d');
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const estrellas = Array.from({ length: puntos }, (_, i) => {
    const r = 0.15 + Math.pow(Math.random(), 0.7) * 1.25;
    return { r, a: (i % 3) * 2.094 + r * 3.2 + (Math.random() - 0.5) * 0.9, y: (Math.random() - 0.5) * 0.22 * (1.6 - r), banda: i % 32, t: Math.random() * 1.8 + 0.6 };
  });
  let giro = 0;
  function cuadro() {
    if (!quieto) requestAnimationFrame(cuadro); else setTimeout(cuadro, 1000);
    if (!visible() || document.hidden) return;
    const w = lienzo.clientWidth, h = lienzo.clientHeight;
    if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
    const bandas = energia();
    const fuerza = bandas.reduce((s, v) => s + v, 0) / bandas.length;
    if (!quieto) giro += 0.0012 + fuerza * 0.008;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    const escala = Math.max(w, h) * 0.42, incl = 0.5;
    for (const e of estrellas) {
      const b = bandas[e.banda], a = e.a + giro / (0.4 + e.r);
      const x = Math.cos(a) * e.r * (1 + b * 0.12), z = Math.sin(a) * e.r, y = e.y - b * 0.28 * Math.sin(e.a * 5);
      const yr = y * Math.cos(incl) - z * Math.sin(incl), zr = y * Math.sin(incl) + z * Math.cos(incl);
      const p = 2.4 / (2.4 + zr);
      c.fillStyle = `hsla(${e.r < 0.6 ? 34 : e.r < 1 ? 12 : 268},90%,${58 + b * 30}%,${Math.min(0.95, (0.2 + p * 0.22) * grosor + b * 0.5)})`;
      const t = e.t * p * grosor * (1 + b * 1.6);
      c.fillRect(w * centro() + x * escala * p, h * 0.5 + yr * escala * p, t, t);
    }
  }
  cuadro();
}
