import * as F from './fuentes.js';
import { bd, cargar, guardar, guardarArchivo, leerArchivo, borrarArchivo } from './datos.js';
import { orden, id3, delNombre } from './nucleo.js';
import { galaxia } from './visual.js';
import { reproductorYT } from './youtube.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const reloj = s => !isFinite(s) || s <= 0 ? '0:00' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const tono = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const NOMBRES = { audius: 'Audius', cc: 'Creative Commons', archive: 'Archive', radio: 'Radio', local: 'Tuya', youtube: 'YouTube' };

function avisar(t) {
  const a = $('#aviso');
  a.textContent = t;
  a.classList.add('visible');
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => a.classList.remove('visible'), 3000);
}

// ---------- carátulas ----------
const urls = new Map();
function portada(t) {
  if (!t.picture) return t.cover || '';
  if (!urls.has(t.id)) urls.set(t.id, URL.createObjectURL(t.picture));
  return urls.get(t.id);
}
const arte = (nombre, img, extra = '') =>
  `<span class="arte" style="--h:${tono(nombre)}" ${extra}>${esc(String(nombre).trim()[0]?.toUpperCase() || '♪')}${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : ''}</span>`;
// Una imagen rota se quita y queda la inicial de fondo.
document.addEventListener('error', e => {
  if (e.target.tagName !== 'IMG') return;
  e.target.closest('.arte') ? e.target.remove() : e.target.removeAttribute('src');
}, true);

// ---------- audio ----------
// `conOndas` pasa por Web Audio (el visual sigue el sonido); `directo` es para
// servidores sin CORS, donde Web Audio dejaría la pista muda.
const conOndas = new Audio();
conOndas.crossOrigin = 'anonymous';
const directo = new Audio();
let audio = conOndas, analizador, contexto, blobAnterior;
const tactil = matchMedia('(pointer: coarse)').matches;

function prepararOndas() {
  if (contexto) return contexto.resume();
  contexto = new AudioContext();
  analizador = contexto.createAnalyser();
  analizador.fftSize = 128;
  analizador.smoothingTimeConstant = 0.82;
  contexto.createMediaElementSource(conOndas).connect(analizador);
  analizador.connect(contexto.destination);
}

const muestras = new Uint8Array(64);
function energia() {
  const b = new Array(32).fill(0);
  if (enYT ? !ytSuena : audio.paused) return b;
  if (!enYT && audio === conOndas && analizador) {
    analizador.getByteFrequencyData(muestras);
    return b.map((_, i) => muestras[i] / 255);
  }
  const t = performance.now() / 1000;
  return b.map((_, i) => 0.25 + 0.2 * Math.sin(t * 4 + i * 0.7) * Math.sin(t * 1.3 + i));
}

let cola = [], ord = [], paso = 0, azar = false, repetir = false, intento = 0;
const actual = () => cola[ord[paso]];

async function sonar() {
  const t = actual();
  if (!t) return;
  const yo = ++intento;
  conOndas.pause();
  directo.pause();
  if (t.src === 'youtube') return sonarYT(t, yo);
  cerrarYT();
  let url = t.url;
  if (t.src === 'local') {
    const blob = await leerArchivo(t.id);
    if (yo !== intento) return;
    if (!blob) return avisar('Ese archivo ya no está guardado. Vuelve a añadirlo.');
    if (blobAnterior) URL.revokeObjectURL(blobAnterior);
    url = blobAnterior = URL.createObjectURL(blob);
  }
  // En el móvil se evita Web Audio: con la pantalla apagada se quedaría mudo.
  audio = tactil || t.src === 'radio' || t.src === 'cc' ? directo : conOndas;
  if (audio === conOndas) prepararOndas();
  audio.volume = bd.volumen;
  audio.src = url;
  pintarAhora();
  try {
    await audio.play();
  } catch (e) {
    if (yo !== intento || e.name === 'AbortError') return;
    if (e.name === 'NotAllowedError') return avisar('Pulsa ▶ para empezar');
    if (audio === conOndas && t.src !== 'local') {
      audio = directo;
      directo.src = url;
      directo.volume = bd.volumen;
      try { await directo.play(); } catch { return fallo(); }
    } else return fallo();
  }
  if (yo !== intento) return;
  registrar(t);
}

function registrar(t) {
  fallos = 0;
  bd.pistas[t.id] = t;
  bd.historial = [{ id: t.id, t: Date.now() }, ...bd.historial.filter(h => h.id !== t.id)].slice(0, 200);
  guardar();
  if (location.hash === '#historial') pintar();
}

// ---------- YouTube ----------
let yt, enYT = false, ytSuena = false;

function estadoBoton(suena) {
  $('#play').textContent = suena ? '⏸' : '▶';
  document.body.classList.toggle('sonando', suena);
}

async function sonarYT(t, yo) {
  enYT = true;
  $('#yt').hidden = false;
  pintarAhora();
  try {
    yt = await reproductorYT(estado => {
      if (!enYT) return;
      ytSuena = estado === 1;
      estadoBoton(ytSuena);
      if (ytSuena && actual()?.src === 'youtube' && bd.historial[0]?.id !== actual().id) registrar(actual());
      if (estado === 0) saltar(1, true);
    }, () => enYT && fallo());
  } catch (e) { return avisar(e.message); }
  if (yo !== intento) return;
  yt.setVolume(bd.volumen * 100);
  yt.loadVideoById(t.videoId);
}

function cerrarYT() {
  if (!enYT) return;
  enYT = ytSuena = false;
  yt?.pauseVideo();
  $('#yt').hidden = true;
  estadoBoton(false);
}

setInterval(() => {
  if (!enYT || !yt) return;
  const t = yt.getCurrentTime() || 0, total = yt.getDuration() || 0;
  $('#t0').textContent = reloj(t);
  $('#t1').textContent = reloj(total);
  $('#pos').value = total ? (t / total) * 1000 : 0;
}, 500);

let fallos = 0;
function fallo() {
  avisar('No se pudo reproducir, paso a la siguiente');
  if (++fallos < 4) saltar(1, true);
}

function reproducir(lista, i = 0) {
  if (!lista.length) return;
  cola = [...lista];
  if (azar && i < 0) i = Math.floor(Math.random() * cola.length);
  i = Math.max(i, 0);
  ord = orden(cola.length, i, azar);
  paso = ord.indexOf(i);
  sonar();
}

function saltar(d, solo = false) {
  if (!cola.length) return;
  let n = paso + d;
  if (n >= ord.length) {
    if (solo && !repetir) return;
    n = 0;
  }
  paso = n < 0 ? ord.length - 1 : n;
  sonar();
}

function alternar() {
  if (!actual()) return reproducir(recientes());
  if (actual().src === 'youtube') return !enYT ? sonar() : ytSuena ? yt?.pauseVideo() : yt?.playVideo();
  if (audio.paused) { if (audio === conOndas) contexto?.resume(); audio.play().catch(() => sonar()); }
  else audio.pause();
}

for (const a of [conOndas, directo]) {
  a.addEventListener('ended', () => a === audio && saltar(1, true));
  a.addEventListener('timeupdate', () => {
    if (a !== audio) return;
    $('#t0').textContent = reloj(a.currentTime);
    $('#t1').textContent = actual()?.src === 'radio' ? 'en directo' : reloj(a.duration);
    if (isFinite(a.duration) && a.duration) $('#pos').value = (a.currentTime / a.duration) * 1000;
    else $('#pos').value = 0;
  });
  for (const ev of ['play', 'pause']) a.addEventListener(ev, () => {
    if (a !== audio) return;
    $('#play').textContent = a.paused ? '▶' : '⏸';
    document.body.classList.toggle('sonando', !a.paused);
  });
}

function pintarAhora() {
  const t = actual();
  if (!t) return;
  $('#titulo').textContent = $('#e-titulo').textContent = t.title;
  $('#artista').textContent = $('#e-artista').textContent = t.artist;
  for (const s of ['#mini', '#vinilo-img']) {
    const img = $(s);
    const p = portada(t);
    if (p) img.src = p; else img.removeAttribute('src');
  }
  const f = bd.favoritos.includes(t.id);
  $('#fav').textContent = f ? '♥' : '♡';
  $('#fav').classList.toggle('si', f);
  document.title = `${t.title} · ${t.artist}`;
  marcarSonando();
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: t.album, artwork: portada(t) ? [{ src: portada(t) }] : [] });
  }
}
const marcarSonando = () => document.querySelectorAll('.fila').forEach(f => f.classList.toggle('sonando', f.dataset.id === actual()?.id));

if ('mediaSession' in navigator) {
  for (const [k, fn] of [['play', alternar], ['pause', alternar], ['nexttrack', () => saltar(1)], ['previoustrack', () => saltar(-1)]])
    navigator.mediaSession.setActionHandler(k, fn);
}

// ---------- favoritos, listas ----------
function favorito(t) {
  const si = bd.favoritos.includes(t.id);
  bd.pistas[t.id] = t;
  bd.favoritos = si ? bd.favoritos.filter(x => x !== t.id) : [t.id, ...bd.favoritos];
  guardar();
  pintarAhora();
  if (location.hash === '#favoritos') pintar();
  else document.querySelectorAll('.fila').forEach(f => {
    if (f.dataset.id !== t.id) return;
    const b = f.querySelector('[data-accion=fav]');
    b.textContent = si ? '♡' : '♥';
    b.classList.toggle('si', !si);
  });
}

function dialogo(html, alAceptar) {
  const d = $('#dialogo');
  d.innerHTML = `<form method="dialog">${html}</form>`;
  d.onclose = () => alAceptar?.(d.returnValue, d);
  d.returnValue = '';
  d.showModal();
}
const botones = ok => `<div class="acciones"><button class="boton principal" value="ok">${ok}</button><button class="boton" value="" formnovalidate>Cancelar</button></div>`;

function pedirNombre(titulo, valor, hecho) {
  dialogo(`<h3>${titulo}</h3><input name="n" value="${esc(valor)}" required maxlength="60" autofocus>${botones('Guardar')}`,
    (r, d) => { const n = d.querySelector('[name=n]').value.trim(); if (r === 'ok' && n) hecho(n); });
}
const confirmar = (titulo, hecho) => dialogo(`<h3>${esc(titulo)}</h3>${botones('Sí')}`, r => r === 'ok' && hecho());

function crearLista(pista) {
  pedirNombre('Nueva lista', '', nombre => {
    const l = { id: Date.now().toString(36), nombre, ids: [] };
    bd.listas.push(l);
    if (pista) anadir(l, pista);
    guardar();
    pintarMenu();
    if (!pista) location.hash = `#lista/${l.id}`;
  });
}

function anadir(l, t) {
  if (l.ids.includes(t.id)) return avisar('Ya estaba en esa lista');
  bd.pistas[t.id] = t;
  l.ids.push(t.id);
  guardar();
  avisar(`Añadida a ${l.nombre}`);
}

function elegirLista(t) {
  dialogo(`<h3>Añadir a una lista</h3>${bd.listas.map(l => `<button class="opcion" value="${l.id}">${esc(l.nombre)}</button>`).join('')}
    <button class="opcion" value="nueva">＋ Nueva lista…</button><button class="opcion" value="">Cancelar</button>`,
    r => {
      if (r === 'nueva') setTimeout(() => crearLista(t));
      else if (r) anadir(bd.listas.find(l => l.id === r), t);
    });
}

// ---------- archivos propios ----------
const ES_AUDIO = /\.(mp3|m4a|aac|flac|wav|ogg|opus|weba)$/i;

async function importar(ficheros) {
  const audios = [...ficheros].filter(f => ES_AUDIO.test(f.name));
  if (!audios.length) return avisar('No encontré archivos de música');
  let nuevas = 0;
  try {
    for (const [i, f] of audios.entries()) {
      const id = `local:${f.name}:${f.size}`;
      if (bd.locales.includes(id)) continue;
      const tags = id3(new Uint8Array(await f.slice(0, 6 * 1024 * 1024).arrayBuffer()));
      const base = delNombre(f.name, f.webkitRelativePath);
      const t = { id, src: 'local', title: tags.title || base.title, artist: tags.artist || base.artist,
        album: tags.album || base.album, track: tags.track || 0, dur: 0, cover: '',
        picture: tags.picture ? new Blob([tags.picture.data], { type: tags.picture.mime }) : null };
      await guardarArchivo(id, f);
      bd.pistas[id] = t;
      bd.locales.push(id);
      nuevas++;
      if (i % 10 === 0) avisar(`Añadiendo ${i + 1} de ${audios.length}…`);
    }
  } catch (e) {
    avisar(e?.name === 'QuotaExceededError' ? 'No queda espacio en el navegador' : 'No pude guardar algún archivo');
  }
  await guardar();
  if (nuevas) avisar(`${nuevas} canciones añadidas`);
  location.hash === '#mimusica' ? pintar() : (location.hash = '#mimusica');
}

// ---------- copia de seguridad ----------
function exportar() {
  const sin = Object.fromEntries(Object.entries(bd.pistas).map(([k, { picture, ...t }]) => [k, t]));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ ...bd, claveYT: undefined, pistas: sin })], { type: 'application/json' }));
  a.download = 'orbita-copia.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

async function restaurar(f) {
  try {
    const c = JSON.parse(await f.text());
    if (!c.pistas || !Array.isArray(c.listas) || !Array.isArray(c.favoritos)) throw 0;
    // Se suma a lo que ya hay. Los archivos de tu equipo no viajan en la copia.
    for (const [id, t] of Object.entries(c.pistas)) if (t.src !== 'local' && /^https:/.test(t.url)) bd.pistas[id] ??= t;
    bd.favoritos = [...new Set([...bd.favoritos, ...c.favoritos.filter(id => bd.pistas[id])])];
    for (const l of c.listas) {
      const limpia = { id: String(l.id).replace(/\W/g, ''), nombre: String(l.nombre), ids: l.ids.filter(id => bd.pistas[id]) };
      if (!bd.listas.some(x => x.id === limpia.id)) bd.listas.push(limpia);
    }
    await guardar();
    pintarMenu();
    avisar('Copia restaurada');
  } catch { avisar('Ese archivo no es una copia de Órbita'); }
}

// ---------- vistas ----------
let visibles = [];   // listas de pistas pintadas, para saber qué encolar
let albumesIA = [];

const fichas = ids => ids.map(id => bd.pistas[id]).filter(Boolean);
const recientes = () => fichas(bd.historial.map(h => h.id));
const biblioteca = () => fichas([...new Set([...bd.locales, ...bd.favoritos, ...bd.listas.flatMap(l => l.ids)])]);

function filas(pistas, enLista) {
  const n = visibles.push(pistas) - 1;
  return pistas.map((t, i) => {
    const f = bd.favoritos.includes(t.id);
    return `<div class="fila${actual()?.id === t.id ? ' sonando' : ''}" data-id="${esc(t.id)}" data-l="${n}" data-i="${i}">
      ${arte(t.title, portada(t), 'data-accion="tocar" role="button" tabindex="0" title="Reproducir"')}
      <div class="nombre"><strong data-accion="tocar">${esc(t.title)}</strong><a href="#artista/${encodeURIComponent(t.artist)}">${esc(t.artist)}</a></div>
      <a class="album" href="#album/${encodeURIComponent(t.album)}"><span class="etiqueta">${NOMBRES[t.src] || ''}</span>${esc(t.album)}</a>
      <span class="dur">${t.dur ? reloj(t.dur) : ''}</span>
      <div class="iconos">
        <button data-accion="fav" class="${f ? 'si' : ''}" title="Favorito">${f ? '♥' : '♡'}</button>
        <button data-accion="a-lista" title="Añadir a una lista">＋</button>
        ${enLista ? '<button data-accion="subir" title="Subir">↑</button><button data-accion="quitar" title="Quitar de la lista">✕</button>' : ''}
        ${location.hash === '#mimusica' ? '<button data-accion="borrar-local" title="Quitar de Órbita">✕</button>' : ''}
      </div></div>`;
  }).join('');
}

const vacio = t => `<p class="nota">${t}</p>`;
const tocarTodo = pistas => pistas.length ? `<div class="acciones"><button class="boton principal" data-accion="todo">▶ Reproducir</button><button class="boton" data-accion="mezclar">⇄ Aleatorio</button></div>` : '';
const bloque = (titulo, pistas, sinNada, enLista) =>
  `<h1>${esc(titulo)}</h1>${tocarTodo(pistas)}${pistas.length ? filas(pistas, enLista) : vacio(sinNada)}`;

const tarjetas = (grupos, ruta) => `<div class="rejilla">${grupos.map(([nombre, ps]) =>
  `<a class="tarjeta" href="#${ruta}/${encodeURIComponent(nombre)}">${arte(nombre, portada(ps.find(p => p.cover || p.picture) || ps[0]))}<strong>${esc(nombre)}</strong><span>${ps.length} ${ps.length === 1 ? 'canción' : 'canciones'}</span></a>`).join('')}</div>`;

const agrupar = (pistas, campo) => [...Map.groupBy(pistas, p => p[campo])].sort((a, b) => a[0].localeCompare(b[0], 'es'));

const tarjetasIA = albumes => `<div class="rejilla">${albumes.map(a =>
  `<a class="tarjeta" href="#ia/${encodeURIComponent(a.id)}">${arte(a.title, a.cover)}<strong>${esc(a.title)}</strong><span>${esc(a.artist)}</span></a>`).join('')}</div>`;

const GENEROS = ['', 'Electronic', 'Rock', 'Pop', 'Hip-Hop/Rap', 'Latin', 'Jazz', 'Ambient', 'Classical'];
let genero = '', pais = 'ES';

let vuelta = 0;
// Rellena un hueco cuando responde el catálogo, si seguimos en la misma pantalla.
// `pedir(pagina)` permite seguir cargando con «Ver más».
const bloques = new Map();
const botonMas = sel => `<div class="acciones"><button class="boton" data-accion="mas" data-bloque="${sel}">Ver más</button></div>`;
async function hueco(sel, pedir, pintarlo) {
  const v = vuelta;
  let html;
  try {
    const datos = await pedir(0);
    if (v !== vuelta) return;
    bloques.set(sel, { pedir, pintarlo, datos, pag: 0, v });
    html = datos.length ? pintarlo(datos) + (datos.hay ? botonMas(sel) : '') : vacio('Sin resultados.');
  } catch (e) {
    if (v !== vuelta) return;
    html = vacio(`No se pudo consultar (${esc(e.name === 'TimeoutError' ? 'no responde' : e.message)}). Prueba en un momento.`);
  }
  const d = $(sel);
  if (d) d.innerHTML = html;
}
async function verMas(boton) {
  const sel = boton.dataset.bloque, b = bloques.get(sel);
  if (!b || b.v !== vuelta) return;
  boton.disabled = true;
  boton.textContent = 'Cargando…';
  try {
    const nuevos = await b.pedir(b.pag + 1);
    if (b.v !== vuelta) return;
    b.pag++;
    const vistos = new Set(b.datos.map(x => x.id));
    b.datos = b.datos.concat(nuevos.filter(x => !vistos.has(x.id)));
    $(sel).innerHTML = b.pintarlo(b.datos) + (nuevos.hay ? botonMas(sel) : '');
  } catch (e) {
    avisar(`No se pudieron cargar más (${e.message})`);
    boton.disabled = false;
    boton.textContent = 'Ver más';
  }
}
const cargando = id => `<div id="${id}"><p class="nota">Cargando…</p></div>`;

function pintar() {
  vuelta++;
  visibles = [];
  const [ruta, ...resto] = (location.hash.slice(1) || 'inicio').split('/');
  let arg = '';
  try { arg = decodeURIComponent(resto.join('/')); } catch { }
  const v = $('#vista');
  const deBiblioteca = ['favoritos', 'artistas', 'albumes', 'mimusica', 'historial', 'artista', 'album', 'lista'].includes(ruta);
  document.querySelectorAll('#menu a').forEach(a => a.classList.toggle('activo', a.getAttribute('href') === (location.hash || '#inicio') || (deBiblioteca && a.getAttribute('href') === '#biblioteca')));

  if (ruta === 'inicio') {
    const r = recientes().slice(0, 5);
    v.innerHTML = `<div class="heroe"><h1>Tu música gira aquí</h1><p>Sin cuota y sin anuncios añadidos. Artistas independientes, música Creative Commons, conciertos autorizados, radios del mundo y tus propios archivos.</p></div>
      ${r.length ? `<h2>Lo último que sonó</h2>${filas(r)}` : ''}
      <h2>Suena ahora en Audius</h2>
      <div class="acciones">${GENEROS.map(g => `<button class="boton${g === genero ? ' principal' : ''}" data-genero="${g}">${g || 'Todo'}</button>`).join('')}</div>
      ${cargando('h1')}
      <h2>Álbumes libres del Internet Archive</h2>${cargando('h2')}`;
    hueco('#h1', () => F.tendencias(genero), p => tocarTodo(p) + filas(p));
    hueco('#h2', p => F.buscarAlbumes('', p), tarjetasIA);
  } else if (ruta === 'buscar') {
    if (!arg) { v.innerHTML = `<h1>Buscar</h1>${vacio('Escribe arriba y pulsa Intro. Busco a la vez en tu biblioteca y en todos los catálogos.')}`; $('#q').focus(); return; }
    const q = arg.toLowerCase();
    const mias = biblioteca().filter(t => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q));
    v.innerHTML = `<h1>«${esc(arg)}»</h1>
      ${mias.length ? `<h2>En tu biblioteca</h2>${filas(mias)}` : ''}
      <h2>YouTube</h2>${bd.claveYT ? cargando('b0') : '<p class="nota">Las canciones famosas están aquí. <a class="boton" href="#youtube">Activar YouTube</a></p>'}
      <h2>Audius</h2>${cargando('b1')}<h2>Creative Commons</h2>${cargando('b2')}
      <h2>Álbumes y conciertos</h2>${cargando('b3')}<h2>Radios</h2>${cargando('b4')}`;
    if (bd.claveYT) {
      const paginas = [''];
      hueco('#b0', async p => {
        const r = await F.buscarYouTube(arg, bd.claveYT, paginas[p]);
        paginas[p + 1] = r.siguiente;
        return r;
      }, p => tocarTodo(p) + filas(p));
    }
    hueco('#b1', p => F.buscarAudius(arg, p), p => tocarTodo(p) + filas(p));
    hueco('#b2', p => F.buscarCC(arg, p), filas);
    hueco('#b3', p => F.buscarAlbumes(arg, p), tarjetasIA);
    hueco('#b4', () => F.radios(arg), p => filas(p.slice(0, 8)));
  } else if (ruta === 'radio') {
    v.innerHTML = `<h1>Radio en directo</h1><div class="acciones">${[['ES', 'España'], ['MX', 'México'], ['AR', 'Argentina'], ['CO', 'Colombia'], ['US', 'EE. UU.'], ['GB', 'Reino Unido'], ['', 'Todo el mundo']]
      .map(([c, n]) => `<button class="boton${c === pais ? ' principal' : ''}" data-pais="${c}">${n}</button>`).join('')}</div>${cargando('r')}`;
    hueco('#r', () => F.radios('', pais), filas);
  } else if (ruta === 'youtube') {
    v.innerHTML = `<h1>YouTube</h1><p class="nota">${bd.claveYT ? 'Activado. Busca arriba cualquier canción.' : 'Necesita una clave gratuita de Google (unas 100 búsquedas al día).'}</p>
      <ol class="pasos"><li>Entra en <a class="boton" href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener">Google Cloud</a> con tu cuenta, crea un proyecto y pulsa <b>Habilitar</b>.</li>
      <li>En <b>Credenciales</b> pulsa <b>Crear credenciales → Clave de API</b>.</li><li>Cópiala y pégala aquí.</li></ol>
      <form id="form-clave" class="clave"><input name="clave" type="password" placeholder="Tu clave de API" autocomplete="off" required><button class="boton principal">Guardar</button>
      ${bd.claveYT ? '<button type="button" class="boton" data-accion="quitar-clave">Quitar clave</button>' : ''}</form>
      <p class="nota">La clave se queda en este navegador y solo se envía a Google.</p>`;
  } else if (ruta === 'ia') {
    v.innerHTML = cargando('al');
    hueco('#al', () => F.pistasDeAlbum(arg), p => `<h1>${esc(p[0].album)}</h1><p class="nota">${esc(p[0].artist)} · <a href="https://archive.org/details/${encodeURIComponent(arg)}" target="_blank" rel="noopener">ficha y licencia</a></p>${tocarTodo(p)}${filas(p)}`);
  } else if (ruta === 'biblioteca') {
    const enlaces = [...[...document.querySelectorAll('#menu a:not(.tab)')].filter(a => !a.closest('#listas')), ...document.querySelectorAll('#listas a')];
    v.innerHTML = `<h1>Tu biblioteca</h1><div class="estantes">${enlaces.map(a => `<a href="${a.getAttribute('href')}" style="--h:${tono(a.textContent)}">${esc(a.textContent)}</a>`).join('')}</div>
      <div class="acciones"><button class="boton principal" data-accion="nueva-lista">＋ Nueva lista</button></div>`;
  } else if (ruta === 'favoritos') {
    v.innerHTML = bloque('Favoritos', fichas(bd.favoritos), 'Pulsa ♡ en cualquier canción y aparecerá aquí.');
  } else if (ruta === 'historial') {
    v.innerHTML = bloque('Historial', recientes(), 'Todavía no has escuchado nada.') +
      (bd.historial.length ? '<div class="acciones"><button class="boton" data-accion="limpiar">Borrar historial</button></div>' : '');
  } else if (ruta === 'artistas' || ruta === 'albumes') {
    const campo = ruta === 'artistas' ? 'artist' : 'album';
    const g = agrupar(biblioteca(), campo);
    v.innerHTML = `<h1>${ruta === 'artistas' ? 'Artistas' : 'Álbumes'}</h1>` +
      (g.length ? tarjetas(g, ruta === 'artistas' ? 'artista' : 'album') : vacio('Se llena con tus archivos, favoritos y listas.'));
  } else if (ruta === 'artista' || ruta === 'album') {
    const campo = ruta === 'artista' ? 'artist' : 'album';
    const conocidas = [...new Map([...biblioteca(), ...recientes()].map(t => [t.id, t])).values()]
      .filter(t => t[campo] === arg).sort((a, b) => (a.track || 0) - (b.track || 0));
    v.innerHTML = bloque(arg, conocidas, 'No tienes canciones guardadas aquí.') +
      `<div class="acciones"><a class="boton" href="#buscar/${encodeURIComponent(arg)}">Buscar más de «${esc(arg)}»</a></div>`;
  } else if (ruta === 'lista') {
    const l = bd.listas.find(x => x.id === arg);
    if (!l) { location.hash = '#inicio'; return; }
    v.innerHTML = bloque(l.nombre, fichas(l.ids), 'Lista vacía. Pulsa ＋ en una canción para añadirla.', true) +
      `<div class="acciones"><button class="boton" data-accion="renombrar">Cambiar nombre</button><button class="boton" data-accion="borrar-lista">Borrar lista</button></div>`;
  } else if (ruta === 'mimusica') {
    v.innerHTML = `<h1>Mis archivos</h1><div class="soltar"><p>Arrastra aquí tus canciones (MP3, M4A, FLAC, OGG, WAV)</p>
      <div class="acciones" style="justify-content:center"><label class="boton principal">Elegir carpeta<input id="carpeta" type="file" webkitdirectory hidden></label>
      <label class="boton">Elegir canciones<input id="sueltas" type="file" accept="audio/*" multiple hidden></label></div>
      <p class="nota">Se guarda una copia dentro de este navegador; tus originales no se tocan.</p></div>
      ${bd.locales.length ? tocarTodo(fichas(bd.locales)) + filas(fichas(bd.locales)) : ''}
      <h2>Copia de seguridad</h2><div class="acciones"><button class="boton" data-accion="exportar">Guardar listas y favoritos</button>
      <label class="boton">Recuperar copia<input id="copia" type="file" accept=".json" hidden></label></div>`;
  } else location.hash = '#inicio';
}

function pintarMenu() {
  $('#listas').innerHTML = bd.listas.map(l => `<a href="#lista/${l.id}">${esc(l.nombre)}</a>`).join('');
}

// ---------- eventos ----------
$('#vista').addEventListener('click', e => {
  const b = e.target.closest('[data-accion],[data-genero],[data-pais]');
  if (!b) return;
  if (b.dataset.genero !== undefined) { genero = b.dataset.genero; return pintar(); }
  if (b.dataset.pais !== undefined) { pais = b.dataset.pais; return pintar(); }
  const fila = b.closest('.fila');
  const pistas = fila && visibles[fila.dataset.l];
  const t = pistas?.[fila.dataset.i];
  const lista = bd.listas.find(l => location.hash === `#lista/${l.id}`);
  // "Reproducir" toca la lista que va justo debajo del botón.
  const debajo = () => visibles[b.closest('.acciones').nextElementSibling?.dataset.l] || [];
  const hacer = {
    tocar: () => reproducir(pistas, Number(fila.dataset.i)),
    fav: () => favorito(t),
    'a-lista': () => elegirLista(t),
    todo: () => { azar = false; pintarModos(); reproducir(debajo()); },
    mezclar: () => { azar = true; pintarModos(); reproducir(debajo(), -1); },
    subir: () => { const i = lista.ids.indexOf(t.id); if (i > 0) [lista.ids[i - 1], lista.ids[i]] = [lista.ids[i], lista.ids[i - 1]]; guardar(); pintar(); },
    quitar: () => { lista.ids = lista.ids.filter(x => x !== t.id); guardar(); pintar(); },
    renombrar: () => pedirNombre('Cambiar nombre', lista.nombre, n => { lista.nombre = n; guardar(); pintarMenu(); pintar(); }),
    'borrar-lista': () => confirmar(`¿Borrar la lista «${lista.nombre}»?`, () => { bd.listas = bd.listas.filter(l => l !== lista); guardar(); pintarMenu(); location.hash = '#inicio'; }),
    'borrar-local': () => confirmar(`¿Quitar «${t.title}» de Órbita?`, async () => {
      await borrarArchivo(t.id);
      const fuera = x => x !== t.id;
      bd.locales = bd.locales.filter(fuera);
      bd.favoritos = bd.favoritos.filter(fuera);
      bd.listas.forEach(l => l.ids = l.ids.filter(fuera));
      bd.historial = bd.historial.filter(h => h.id !== t.id);
      await guardar(); pintar();
    }),
    limpiar: () => confirmar('¿Borrar todo el historial?', () => { bd.historial = []; guardar(); pintar(); }),
    exportar,
    'nueva-lista': () => crearLista(),
    'quitar-clave': () => { delete bd.claveYT; guardar(); pintar(); },
    mas: () => verMas(b),
  };
  hacer[b.dataset.accion]?.();
});

$('#vista').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.accion === 'tocar') e.target.click(); });
$('#vista').addEventListener('submit', async e => {
  if (e.target.id !== 'form-clave') return;
  e.preventDefault();
  bd.claveYT = e.target.clave.value.trim();
  await guardar();
  avisar('Clave guardada');
  pintar();
});
$('#vista').addEventListener('change', e => {
  if (e.target.id === 'carpeta' || e.target.id === 'sueltas') importar(e.target.files);
  if (e.target.id === 'copia' && e.target.files[0]) restaurar(e.target.files[0]);
});
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('arrastrando'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('arrastrando'); });
addEventListener('drop', e => {
  e.preventDefault();
  document.body.classList.remove('arrastrando');
  if (e.dataTransfer.files.length) importar(e.dataTransfer.files);
});

$('[data-accion=nueva-lista]').onclick = () => crearLista();
$('#buscador').onsubmit = e => { e.preventDefault(); const h = `#buscar/${encodeURIComponent($('#q').value.trim())}`; location.hash === h ? pintar() : (location.hash = h); };

function pintarModos() {
  $('#azar').classList.toggle('si', azar);
  $('#rep').classList.toggle('si', repetir);
}
$('#play').onclick = alternar;
$('#sig').onclick = () => saltar(1);
$('#ant').onclick = () => {
  if ((enYT ? yt?.getCurrentTime() : audio.currentTime) > 4) enYT ? yt.seekTo(0, true) : (audio.currentTime = 0);
  else saltar(-1);
};
$('#azar').onclick = () => {
  azar = !azar;
  if (actual()) { const i = ord[paso]; ord = orden(cola.length, i, azar); paso = ord.indexOf(i); }
  pintarModos();
  avisar(azar ? 'Aleatorio activado' : 'Aleatorio desactivado');
};
$('#rep').onclick = () => { repetir = !repetir; pintarModos(); avisar(repetir ? 'Se repite la cola' : 'Sin repetir'); };
$('#fav').onclick = () => actual() && favorito(actual());
$('#pos').oninput = e => {
  const parte = e.target.value / 1000;
  if (enYT) yt?.seekTo(parte * yt.getDuration(), true);
  else if (isFinite(audio.duration)) audio.currentTime = parte * audio.duration;
};
$('#vol').oninput = e => { bd.volumen = Number(e.target.value); conOndas.volume = directo.volume = bd.volumen; yt?.setVolume(bd.volumen * 100); };
$('#vol').onchange = () => guardar();
$('#ver-cola').onclick = () => {
  const siguientes = ord.slice(paso, paso + 15).map((i, n) => ({ t: cola[i], p: paso + n }));
  dialogo(`<h3>A continuación</h3>${siguientes.map(({ t, p }) => `<button class="opcion" value="${p}">${p === paso ? '▶ ' : ''}${esc(t.title)} <span class="nota">· ${esc(t.artist)}</span></button>`).join('') || vacio('La cola está vacía.')}<button class="opcion" value="">Cerrar</button>`,
    r => { if (r !== '') { paso = Number(r); sonar(); } });
};
$('#yt-cerrar').onclick = cerrarYT;
// Los mandos viajan al escenario mientras está abierto.
function escena(abierta) {
  $('#escena').hidden = !abierta;
  const [centro, extra, fav] = ['.centro', '.extra', '#fav'].map($);
  if (abierta) $('#mandos').append(centro, fav, extra);
  else { $('#barra').append(centro, extra); $('.ahora').append(fav); }
}
$('#abrir-escena').onclick = () => escena(true);
$('.ahora div').onclick = () => escena(true);
$('#cerrar-escena').onclick = () => escena(false);

addEventListener('keydown', e => {
  if (e.key === 'Escape') escena(false);
  if (e.target.closest('input,button,a,dialog,[role=button]')) return;
  if (e.code === 'Space') { e.preventDefault(); alternar(); }
});
addEventListener('hashchange', () => { pintar(); $('main').scrollTop = 0; });

// ---------- arranque ----------
// Solo en localhost o https: permite instalarla y abrirla sin conexión.
navigator.serviceWorker?.register('sw.js').catch(() => {});
await cargar();
$('#vol').value = bd.volumen;
pintarMenu();
pintar();
galaxia($('#cielo'), 1400, energia, () => $('#escena').hidden, () => 0.68, 1.9);
galaxia($('#galaxia'), 2200, energia, () => !$('#escena').hidden);
