// Portada: un anillo 3D de carátulas que gira solo, se arrastra con el dedo y suena al tocarlo.
export function orbita(caja, pistas, { portada, tocar }) {
  const lista = pistas.filter(portada).slice(0, 12);
  if (lista.length < 3) { caja.remove(); return; }
  const paso = 360 / lista.length;
  const anillo = caja.querySelector('.anillo');
  anillo.innerHTML = lista.map((t, i) =>
    `<button class="luna" style="--a:${i * paso}deg" data-n="${i}" aria-label="Reproducir ${i + 1}"><img alt="" draggable="false"></button>`).join('');
  anillo.querySelectorAll('img').forEach((img, i) => { img.src = portada(lista[i]); });
  const titulo = caja.querySelector('.orbita-titulo'), artista = caja.querySelector('.orbita-artista');
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let giro = 0, vel = 0, x = null, movido = 0, frente = -1;

  const delante = () => ((Math.round(-giro / paso) % lista.length) + lista.length) % lista.length;
  function pintar() {
    anillo.style.setProperty('--giro', `${giro}deg`);
    const n = delante();
    if (n === frente) return;
    frente = n;
    titulo.textContent = lista[n].title;
    artista.textContent = lista[n].artist;
    anillo.querySelectorAll('.luna').forEach((l, i) => l.classList.toggle('delante', i === n));
  }
  caja.querySelector('.orbita-play').onclick = () => tocar(lista, frente);
  const escena = caja.querySelector('.orbita-escena');
  escena.onpointerdown = e => { x = e.clientX; movido = 0; vel = 0; };
  escena.onpointermove = e => {
    if (x === null) return;
    const d = e.clientX - x;
    x = e.clientX;
    movido += Math.abs(d);
    // Se captura solo al arrastrar: así un toque sigue llegando a la carátula.
    if (movido > 6) escena.setPointerCapture(e.pointerId);
    vel = d * 0.28;
    giro += vel;
    pintar();
  };
  escena.onpointerup = escena.onpointercancel = () => { x = null; };
  anillo.onclick = e => {
    const l = e.target.closest('.luna');
    if (l && movido <= 6) tocar(lista, Number(l.dataset.n));
  };
  function cuadro() {
    if (!caja.isConnected) return;
    requestAnimationFrame(cuadro);
    if (x !== null || document.hidden) return;
    if (Math.abs(vel) > 0.12) vel *= 0.95; else vel = quieto ? 0 : -0.12;
    giro += vel;
    pintar();
  }
  pintar();
  cuadro();
}
