// Karaoke a pantalla completa con la letra sincronizada: la línea se va llenando al cantar.
import { buscarLetra } from './extras.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export function karaoke(api) {
  const caja = document.createElement('div');
  caja.id = 'karaoke';
  caja.hidden = true;
  caja.setAttribute('role', 'dialog');
  caja.setAttribute('aria-label', 'Karaoke');
  caja.innerHTML = `<canvas aria-hidden="true"></canvas>
    <header><div><strong></strong><span></span></div><button data-k="cerrar" aria-label="Cerrar el karaoke">✕</button></header>
    <div class="k-letra" aria-live="off"></div>
    <footer><button data-k="antes" title="Retrasar la letra">Letra −0,5 s</button><button data-k="ant" aria-label="Anterior">⏮</button><button data-k="play" class="k-play" aria-label="Reproducir o pausar">▶</button><button data-k="sig" aria-label="Siguiente">⏭</button><button data-k="luego" title="Adelantar la letra">Letra +0,5 s</button></footer>`;
  document.body.append(caja);
  const $ = s => caja.querySelector(s);
  const zona = $('.k-letra'), lienzo = $('canvas'), c = lienzo.getContext('2d');
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let letra = null, de = null, linea = -2, ajuste = 0;

  async function cargar(t) {
    de = t?.id;
    letra = null; linea = -2; ajuste = 0;
    $('header strong').textContent = t?.title || 'Elige una canción';
    $('header span').textContent = t?.artist || '';
    zona.className = 'k-letra';
    zona.innerHTML = `<p class="k-nota">${t ? 'Buscando la letra…' : 'Pon música y vuelve a abrir el karaoke.'}</p>`;
    if (!t) return;
    let r;
    try { r = await buscarLetra(t); }
    catch { if (de === t.id) zona.innerHTML = '<p class="k-nota">No pude consultar la letra. Cierra y vuelve a probar.</p>'; return; }
    if (de !== t.id) return;
    if (!r) { zona.innerHTML = '<p class="k-nota">No hay letra para esta canción. Prueba con otra ⏭</p>'; return; }
    if (r.sincronizada) { letra = r.lineas; zona.innerHTML = '<p class="k-antes"></p><p class="k-va"><span></span></p><p class="k-sig"></p><p class="k-sig k-lejos"></p>'; return; }
    zona.classList.add('suelta');
    zona.innerHTML = `<p class="k-nota">Esta letra no tiene tiempos: desplázala a tu ritmo.</p>${r.lineas.map(l => `<p>${esc(l.texto) || '&nbsp;'}</p>`).join('')}`;
  }

  function seguir() {
    if (!letra) return;
    const ahora = api.tiempo() + 0.15 + ajuste;
    const n = letra.findLastIndex(l => l.t <= ahora);
    const [antes, va, sig, lejos] = zona.children;
    const texto = i => letra[i] ? letra[i].texto || '♪' : '';
    if (n !== linea) {
      linea = n;
      antes.textContent = texto(n - 1);
      va.firstChild.textContent = n < 0 ? '' : texto(n);
      sig.textContent = texto(n + 1);
      lejos.textContent = texto(n + 2);
      va.classList.remove('entra'); void va.offsetWidth; va.classList.add('entra');
    }
    if (n < 0) {
      // Cuenta atrás antes de la primera línea.
      const faltan = Math.ceil(letra[0].t - ahora);
      va.firstChild.textContent = faltan <= 4 ? '●'.repeat(Math.max(faltan, 1)) : '♪ ♪ ♪';
    }
    const desde = n < 0 ? 0 : letra[n].t, hasta = letra[n + 1]?.t ?? desde + 5;
    // Una línea no tarda en cantarse más de lo que piden sus letras, aunque luego haya un solo.
    const dura = Math.max(0.6, Math.min(hasta - desde, 1.2 + (letra[n]?.texto.length || 10) * 0.11));
    va.firstChild.style.setProperty('--k', `${Math.max(0, Math.min(1, (ahora - desde) / dura)) * 100}%`);
  }

  function ondas() {
    const dpr = Math.min(devicePixelRatio || 1, 2), w = lienzo.clientWidth, h = lienzo.clientHeight;
    if (lienzo.width !== Math.round(w * dpr)) { lienzo.width = Math.round(w * dpr); lienzo.height = Math.round(h * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const b = api.energia(), n = 48, paso = w / n;
    for (let i = 0; i < n; i++) {
      const v = b[Math.floor(Math.abs(i - n / 2) * (30 / (n / 2)))] || 0;
      const alto = 4 + v * v * h * 0.3;
      c.fillStyle = `hsla(${14 + v * 30},95%,60%,.4)`;
      c.fillRect(i * paso + 1, h - alto, paso - 3, alto);
    }
  }

  function cuadro() {
    if (caja.hidden) return;
    requestAnimationFrame(cuadro);
    const t = api.actual();
    if (t?.id !== de) cargar(t);
    seguir();
    if (!quieto) ondas();
    $('.k-play').textContent = api.sonando() ? '❚❚' : '▶';
  }

  function cerrar() {
    caja.hidden = true;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  caja.onclick = e => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (k === 'cerrar') cerrar();
    else if (k === 'play') api.alternar();
    else if (k === 'ant') api.saltar(-1);
    else if (k === 'sig') api.saltar(1);
    else if (k === 'antes') ajuste -= 0.5;
    else if (k === 'luego') ajuste += 0.5;
  };
  addEventListener('keydown', e => { if (e.key === 'Escape' && !caja.hidden) cerrar(); });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) caja.hidden = true; });

  return () => {
    caja.hidden = false;
    de = undefined;
    caja.requestFullscreen?.().catch(() => {});
    cuadro();
  };
}
