// Estantería 3D: sacas un disco de la balda y cae en el tocadiscos.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const tono = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
let puesto = null; // el disco que está en el plato se recuerda al volver

// baldas: [{ titulo, discos: [{ clave, nombre, detalle, img, pistas }] }]
export function estanteria(v, baldas, api) {
  v.innerHTML = `<h1>Estantería</h1><p class="nota">Saca un disco y va al tocadiscos.</p>
    <div class="tocadiscos">
      <div class="plato"><div class="lp"><img alt=""></div></div>
      <div class="brazo" aria-hidden="true"></div>
      <div class="rotulo-plato"><strong></strong><span></span><ol></ol></div>
    </div><div class="baldas"></div>`;
  const raiz = v.querySelector('.baldas'), mesa = v.querySelector('.tocadiscos');
  const todos = new Map();

  function ponerEnPlato(d) {
    puesto = d;
    mesa.classList.remove('lleno'); void mesa.offsetWidth; mesa.classList.add('lleno');
    const img = mesa.querySelector('.lp img');
    d.img ? img.src = d.img : img.removeAttribute('src');
    mesa.querySelector('strong').textContent = d.nombre;
    mesa.querySelector('span').textContent = d.detalle;
    mesa.querySelector('ol').innerHTML = d.pistas.slice(0, 40).map((t, i) => `<li><button data-i="${i}">${esc(t.title)}<small>${esc(t.artist)}</small></button></li>`).join('');
    raiz.querySelectorAll('.funda').forEach(f => f.classList.toggle('fuera', f.dataset.clave === d.clave));
  }

  function anadir({ titulo, discos }) {
    if (!discos.length || !raiz.isConnected) return;
    for (const d of discos) todos.set(d.clave, d);
    raiz.insertAdjacentHTML('beforeend', `<section><h2>${esc(titulo)}</h2><div class="balda">${discos.map(d =>
      `<button class="funda" data-clave="${esc(d.clave)}" style="--h:${tono(d.nombre)}" aria-label="${esc(d.nombre)}">
        <span class="vinilillo"></span><span class="tapa"><b>${esc(d.nombre)}</b>${d.img ? `<img src="${esc(d.img)}" alt="" loading="lazy">` : ''}</span></button>`).join('')}</div></section>`);
  }
  baldas.forEach(anadir);

  raiz.onclick = e => {
    const f = e.target.closest('.funda');
    if (!f) return;
    const d = todos.get(f.dataset.clave);
    ponerEnPlato(d);
    api.tocar(d.pistas, 0);
    mesa.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  mesa.onclick = e => {
    const b = e.target.closest('[data-i]');
    if (b && puesto) api.tocar(puesto.pistas, Number(b.dataset.i));
    else if (e.target.closest('.plato') && puesto) api.alternar();
  };
  if (puesto) ponerEnPlato(puesto);

  // El brazo y el giro solo se mueven si lo que suena es del disco puesto.
  (function mirar() {
    if (!mesa.isConnected) return;
    const id = api.actual()?.id;
    mesa.classList.toggle('girando', api.sonando() && !!puesto?.pistas.some(t => t.id === id));
    mesa.querySelectorAll('[data-i]').forEach(b => b.classList.toggle('va', puesto?.pistas[b.dataset.i]?.id === id));
    setTimeout(mirar, 400);
  })();
  return anadir;
}
