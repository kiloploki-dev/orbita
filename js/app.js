import * as F from './fuentes.js';
import { bd, cargar, guardar, guardarArchivo, leerArchivo, borrarArchivo } from './datos.js';
import { orden, id3, delNombre, mezcla, principal, llave } from './nucleo.js';
import { globo, buscarLetra, reproductorMC } from './extras.js';
import { galaxia } from './visual.js';
import { reproductorYT } from './youtube.js';
import { ecualizador } from './portada.js';
import { traer } from './spotify.js';
import { idSpotify } from './nucleo.js';
import * as fondo from './segundo-plano.js';
import { karaoke } from './karaoke.js';
import { estanteria } from './estanteria.js';
import { iniciarJuntos, vistaJuntos } from './juntos.js';

const $ = s => document.querySelector(s);
const ico = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const reloj = s => !isFinite(s) || s <= 0 ? '0:00' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const tono = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const NOMBRES = { audius: 'Audius', cc: 'Creative Commons', archive: 'Archive', radio: 'Radio', local: 'Tuya', youtube: 'YouTube', mixcloud: 'Mixcloud' };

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
// Van de dos en dos para poder fundir una canción con la siguiente.
const conOndas = [new Audio(), new Audio()];
for (const a of conOndas) a.crossOrigin = 'anonymous';
const directo = [new Audio(), new Audio()];
const todos = [...conOndas, ...directo];
let audio = conOndas[0], analizador, contexto, blobAnterior;
const tactil = matchMedia('(pointer: coarse)').matches;

function prepararOndas() {
  if (contexto) return contexto.resume();
  contexto = new AudioContext();
  analizador = contexto.createAnalyser();
  analizador.fftSize = 128;
  analizador.smoothingTimeConstant = 0.82;
  for (const a of conOndas) contexto.createMediaElementSource(a).connect(analizador);
  analizador.connect(contexto.destination);
}

const muestras = new Uint8Array(64);
function energia() {
  const b = new Array(32).fill(0);
  if (enYT ? !ytSuena : enMC ? !mcSuena : audio.paused) return b;
  if (!enYT && !enMC && conOndas.includes(audio) && analizador) {
    analizador.getByteFrequencyData(muestras);
    return b.map((_, i) => muestras[i] / 255);
  }
  const t = performance.now() / 1000;
  const golpe = Math.pow(1 - (t * 2) % 1, 3);
  return b.map((_, i) => Math.min(1, 0.22 + golpe * 0.6 * (1 - i / 32) + 0.24 * Math.abs(Math.sin(t * (3 + i % 5) + i * 1.7))));
}

let cola = [], ord = [], paso = 0, azar = false, repetir = false, intento = 0;
const actual = () => cola[ord[paso]];

async function sonar() {
  const t = actual();
  if (!t) return;
  const yo = ++intento;
  const sale = audio, mezclando = fundir;
  fundir = false;
  cortarFundido();
  // La que sale se apunta ya, para que pausar la calle también mientras carga la nueva.
  if (mezclando) saliente = sale;
  else todos.forEach(a => a.pause());
  if (t.src === 'youtube') { cerrarMC(); return sonarYT(t, yo); }
  cerrarYT();
  if (t.src === 'mixcloud') return sonarMC(t, yo);
  cerrarMC();
  let url = t.url;
  const copia = bd.guardadas.includes(t.id) && await leerArchivo(t.id);
  if (yo !== intento) return;
  if (copia) {
    if (blobAnterior) URL.revokeObjectURL(blobAnterior);
    url = blobAnterior = URL.createObjectURL(copia);
  } else if (t.src === 'local') {
    const blob = await leerArchivo(t.id);
    if (yo !== intento) return;
    if (!blob) return avisar('Ese archivo ya no está guardado. Vuelve a añadirlo.');
    if (blobAnterior) URL.revokeObjectURL(blobAnterior);
    url = blobAnterior = URL.createObjectURL(blob);
  }
  // En el móvil se evita Web Audio: con la pantalla apagada se quedaría mudo.
  const grupo = tactil || (!copia && (t.src === 'radio' || t.src === 'cc')) ? directo : conOndas;
  audio = grupo.find(a => a !== sale);
  if (grupo === conOndas) prepararOndas();
  audio.volume = mezclando ? 0 : bd.volumen;
  audio.src = url;
  audio.cruzada = false;
  pintarAhora();
  try {
    await audio.play();
  } catch (e) {
    if (yo !== intento || e.name === 'AbortError') return;
    cortarFundido();
    if (e.name === 'NotAllowedError') return avisar('Pulsa ▶ para empezar');
    if (conOndas.includes(audio) && t.src !== 'local') {
      audio = directo.find(a => a !== sale);
      audio.src = url;
      audio.volume = bd.volumen;
      try { await audio.play(); } catch { return fallo(); }
    } else return fallo();
  }
  if (yo !== intento) return;
  if (mezclando && saliente === sale) sale.paused ? cortarFundido() : cruzar(sale, audio);
  registrar(t);
}

// ---------- fundido entre canciones ----------
let fundir = false, saliente, rampa;
// En iPhone el volumen no se puede tocar desde la web: allí no hay fundido.
const puedeFundir = (() => { const a = new Audio(); a.volume = 0.5; return a.volume === 0.5; })();

function cortarFundido() {
  if (!saliente) return;
  clearInterval(rampa);
  saliente.pause();
  saliente = null;
  audio.volume = bd.volumen;
}

function cruzar(sale, entra) {
  const inicio = performance.now(), dura = Math.min(bd.fundido, sale.duration - sale.currentTime) * 1000;
  rampa = setInterval(() => {
    const k = Math.min(1, (performance.now() - inicio) / dura);
    if (k === 1 || sale.ended) return cortarFundido();
    entra.volume = bd.volumen * Math.sin(k * Math.PI / 2);
    sale.volume = bd.volumen * Math.cos(k * Math.PI / 2);
  }, 50);
}

// Solo se funde entre audios propios: ni YouTube, ni Mixcloud, ni radios.
function tocaFundir(a) {
  if (!bd.fundido || !puedeFundir || a.cruzada || saliente || alAcabar || a.paused) return false;
  const queda = a.duration - a.currentTime;
  if (!isFinite(queda) || a.duration < bd.fundido * 3 || queda > bd.fundido || queda < 0.5) return false;
  const n = paso + 1 < ord.length ? paso + 1 : repetir ? 0 : -1;
  const sig = cola[ord[n]];
  return !!sig && actual()?.src !== 'radio' && !['youtube', 'mixcloud', 'radio'].includes(sig.src);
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
  $('#play').classList.toggle('suena', suena);
  document.body.classList.toggle('sonando', suena);
}

async function sonarYT(t, yo) {
  // Las canciones del catálogo buscan su vídeo la primera vez y se quedan con él.
  t.videoId ||= bd.pistas[t.id]?.videoId;
  if (!t.videoId) {
    cerrarYT();
    pintarAhora();
    if (!bd.claveYT) {
      location.hash = '#youtube';
      return avisar('Para oírla falta tu clave gratuita de YouTube');
    }
    try { t.videoId = (await F.buscarYouTube(`${t.artist} ${t.title}`, bd.claveYT))[0]?.videoId; }
    catch (e) { return yo === intento && avisar(`YouTube: ${e.message}`); }
    if (yo !== intento) return;
    if (!t.videoId) return fallo();
  }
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

// ---------- Mixcloud ----------
let mc, enMC = false, mcSuena = false, mcT = 0, mcTotal = 0;

async function sonarMC(t, yo) {
  enMC = true;
  mcT = mcTotal = 0;
  $('#mc').hidden = false;
  pintarAhora();
  try {
    mc = await reproductorMC($('#mc-marco'), t.clave, {
      estado: suena => {
        if (!enMC) return;
        mcSuena = suena;
        estadoBoton(suena);
        if (suena && actual()?.src === 'mixcloud' && bd.historial[0]?.id !== actual().id) registrar(actual());
      },
      fin: () => enMC && saltar(1, true),
      tiempo: (pos, total) => {
        if (!enMC) return;
        mcT = pos; mcTotal = total;
        $('#t0').textContent = reloj(pos);
        $('#t1').textContent = reloj(total);
        $('#pos').value = total ? (pos / total) * 1000 : 0;
      },
    });
  } catch (e) { return avisar(e.message); }
  if (yo !== intento && !enMC) mc.pause();
}

function cerrarMC() {
  if (!enMC) return;
  enMC = mcSuena = false;
  mc?.pause();
  $('#mc').hidden = true;
  estadoBoton(false);
}

// ---------- sin conexión ----------
const bajable = t => t.bajable || t.src === 'cc' || t.src === 'archive';

async function guardarCopia(t, boton) {
  if (bd.guardadas.includes(t.id)) {
    await borrarArchivo(t.id);
    bd.guardadas = bd.guardadas.filter(x => x !== t.id);
    await guardar();
    avisar('Copia borrada de este aparato');
    return pintar();
  }
  boton.disabled = true;
  boton.textContent = '…';
  try {
    const r = await fetch(t.url);
    if (!r.ok) throw 0;
    await guardarArchivo(t.id, await r.blob());
    bd.pistas[t.id] = t;
    bd.guardadas.unshift(t.id);
    await guardar();
    boton.textContent = '✓';
    boton.classList.add('si');
    avisar('Guardada para oírla sin conexión');
  } catch {
    boton.textContent = '⤓';
    avisar('Esta canción no deja guardarse');
  }
  boton.disabled = false;
}

// ---------- DJ ----------
async function dj() {
  avisar('Preparando tu mezcla…');
  const mias = [...fichas(bd.favoritos), ...recientes()].filter(t => !['radio', 'mixcloud'].includes(t.src));
  const peso = new Map();
  for (const t of mias) if (t.artist !== 'Desconocido') peso.set(t.artist, (peso.get(t.artist) || 0) + (bd.favoritos.includes(t.id) ? 3 : 1));
  const artistas = [...peso].sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0]);
  const pedidas = await Promise.allSettled([...artistas.map(a => F.buscarAudius(a).then(l => l.slice(0, 8))), F.tendencias('').then(l => l.slice(0, 30))]);
  const lista = mezcla(mias, pedidas.flatMap(p => p.value || []));
  if (!lista.length) return avisar('No pude preparar la mezcla. ¿Hay conexión?');
  azar = false;
  pintarModos();
  reproducir(lista);
  avisar(artistas.length ? `Tu DJ: ${lista.length} canciones a partir de lo que oyes` : `Tu DJ: ${lista.length} éxitos para empezar`);
}

// ---------- letra ----------
let letra = null, letraDe = null, linea = -1;
const tiempo = () => enYT ? yt?.getCurrentTime() || 0 : enMC ? mcT : audio.currentTime;

async function pintarLetra() {
  const t = actual(), caja = $('#letra');
  if (caja.hidden || !t || letraDe === t.id) return;
  letraDe = t.id;
  letra = null;
  linea = -1;
  caja.innerHTML = '<p>Buscando la letra…</p>';
  let r;
  try { r = await buscarLetra(t); }
  catch { if (letraDe === t.id) { caja.innerHTML = '<p>No pude consultar la letra. Cierra y vuelve a probar.</p>'; letraDe = null; } return; }
  if (letraDe !== t.id) return;
  letra = r;
  caja.innerHTML = r ? r.lineas.map(l => `<p>${esc(l.texto) || '♪'}</p>`).join('') : '<p>No hay letra para esta canción.</p>';
  caja.classList.toggle('quieta', !r?.sincronizada);
}

setInterval(() => {
  if ($('#escena').hidden || $('#letra').hidden || !letra?.sincronizada) return;
  const ahora = tiempo() + 0.2;
  const n = letra.lineas.findLastIndex(l => l.t <= ahora);
  if (n === linea) return;
  linea = n;
  [...$('#letra').children].forEach((p, i) => p.classList.toggle('va', i === n));
  const p = $('#letra').children[Math.max(n, 0)];
  $('#letra').scrollTo({ top: p.offsetTop - $('#letra').clientHeight / 2, behavior: 'smooth' });
}, 250);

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
  // Lo vetado solo suena si lo tocas tú.
  const elegida = lista[i];
  lista = lista.filter(t => t === elegida || !bd.vetados.includes(t.artist));
  if (elegida) i = lista.indexOf(elegida);
  if (!lista.length) return;
  cortarFundido();
  emisora = null;
  cola = [...lista];
  if (azar && i < 0) i = Math.floor(Math.random() * cola.length);
  i = Math.max(i, 0);
  ord = orden(cola.length, i, azar);
  paso = ord.indexOf(i);
  sonar();
}

function saltar(d, solo = false) {
  if (solo && alAcabar) { alAcabar = false; $('#dormir').classList.remove('si'); return pausar(); }
  if (!cola.length) return;
  let n = paso + d;
  if (n >= ord.length) {
    if (solo && !repetir) return;
    n = 0;
  }
  paso = n < 0 ? ord.length - 1 : n;
  sonar();
  seguirRadio();
}

function alternar() {
  cortarFundido();
  if (!actual()) return reproducir(recientes());
  if (actual().src === 'mixcloud') return !enMC ? sonar() : mc?.togglePlay();
  if (actual().src === 'youtube') return !enYT ? sonar() : ytSuena ? yt?.pauseVideo() : yt?.playVideo();
  if (audio.paused) { if (conOndas.includes(audio)) contexto?.resume(); audio.play().catch(() => sonar()); }
  else audio.pause();
}

for (const a of todos) {
  a.addEventListener('ended', () => a === audio && saltar(1, true));
  a.addEventListener('timeupdate', () => {
    if (a !== audio) return;
    if (tocaFundir(a)) { a.cruzada = fundir = true; saltar(1, true); }
    $('#t0').textContent = reloj(a.currentTime);
    $('#t1').textContent = actual()?.src === 'radio' ? 'en directo' : reloj(a.duration);
    if (isFinite(a.duration) && a.duration) $('#pos').value = (a.currentTime / a.duration) * 1000;
    else $('#pos').value = 0;
  });
  for (const ev of ['playing', 'pause', 'seeked']) a.addEventListener(ev, () => a === audio && fondo.posicion(a));
  for (const ev of ['play', 'pause']) a.addEventListener(ev, () => {
    if (a !== audio) return;
    fondo.estado(a.paused ? 'paused' : 'playing');
    $('#play').classList.toggle('suena', !a.paused);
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
  $('#fav').classList.toggle('si', f);
  document.title = `${t.title} · ${t.artist}`;
  marcarSonando();
  teñir(t);
  pintarLetra();
  // YouTube y Mixcloud no pueden sonar con el móvil bloqueado: sin mandos para ellos.
  if (t.src === 'youtube' || t.src === 'mixcloud') fondo.estado('none');
  else fondo.ficha(t, portada(t));
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: t.album, artwork: portada(t) ? [{ src: portada(t) }] : [] });
  }
}
// El color y el fondo de la app salen de la carátula que suena.
function teñir(t) {
  const raiz = document.documentElement.style, p = portada(t);
  raiz.setProperty('--caratula', p ? `url("${p.replace(/["\\\n]/g, encodeURIComponent)}")` : 'none');
  raiz.setProperty('--cancion', `hsl(${tono(t.title)} 45% 26%)`);
  if (!p) return;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    if (actual()?.id !== t.id) return;
    const c = document.createElement('canvas').getContext('2d');
    c.canvas.width = c.canvas.height = 1;
    c.drawImage(img, 0, 0, 1, 1);
    try {
      // Oscurecido para que el texto se lea siempre.
      const [r, g, b] = c.getImageData(0, 0, 1, 1).data, k = Math.min(1, 90 / Math.max(r, g, b, 1));
      raiz.setProperty('--cancion', `rgb(${[r, g, b].map(v => Math.round(v * k))})`);
    } catch { }
  };
  img.src = p;
}
const marcarSonando = () => document.querySelectorAll('.fila').forEach(f => f.classList.toggle('sonando', f.dataset.id === actual()?.id));

if ('mediaSession' in navigator) {
  for (const [k, fn] of [['play', alternar], ['pause', alternar], ['nexttrack', () => saltar(1)], ['previoustrack', () => saltar(-1)]])
    navigator.mediaSession.setActionHandler(k, fn);
}

fondo.mandos({
  play: () => { if (audio.paused) alternar(); },
  pause: () => { if (!audio.paused) alternar(); },
  nexttrack: () => saltar(1),
  previoustrack: () => saltar(-1),
  seekto: d => { if (d.seekTime != null && isFinite(audio.duration)) audio.currentTime = d.seekTime; },
});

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
  dialogo(`<h3>${titulo}</h3><input name="n" value="${esc(valor)}" required maxlength="200" autofocus>${botones('Guardar')}`,
    (r, d) => { const n = d.querySelector('[name=n]').value.trim(); if (r === 'ok' && n) hecho(n); });
}
const confirmar = (titulo, hecho) => dialogo(`<h3>${esc(titulo)}</h3>${botones('Sí')}`, r => r === 'ok' && hecho());

function crearLista(pista) {
  pedirNombre(pista ? 'Nueva lista' : 'Nueva lista (nombre o enlace de Spotify)', '', nombre => {
    if (!pista && idSpotify(nombre)) return traerLista(nombre);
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
  pintarMenu();
  avisar(`Añadida a ${l.nombre}`);
}

function elegirLista(t) {
  dialogo(`<h3>Añadir a una lista</h3>${bd.listas.filter(l => !l.spotify).map(l => `<button class="opcion" value="${l.id}">${esc(l.nombre)}</button>`).join('')}
    <button class="opcion" value="nueva">＋ Nueva lista…</button><hr>
    <button class="opcion" value="ya">Reproducir a continuación</button><button class="opcion" value="cola">Añadir a la cola</button><button class="opcion" value="radio">Radio de esta canción</button><button class="opcion" value="veto">No poner más a ${esc(t.artist)}</button><button class="opcion" value="">Cancelar</button>`,
    r => {
      if (r === 'nueva') setTimeout(() => crearLista(t));
      else if (r === 'ya' || r === 'cola') encolar(t, r === 'ya');
      else if (r === 'veto') vetar(t.artist);
      else if (r === 'radio') radioDe(t);
      else if (r) anadir(bd.listas.find(l => l.id === r), t);
    });
}

// ---------- listas de Spotify ----------
async function sincronizar(l) {
  const { nombre, pistas } = await traer(l.spotify);
  // Lo ya conocido se conserva: así no se vuelve a buscar su vídeo.
  for (const t of pistas) bd.pistas[t.id] = { ...t, ...bd.pistas[t.id] };
  const ids = [...new Set(pistas.map(t => t.id))];
  const cambia = l.nombre !== nombre || l.ids.join() !== ids.join();
  Object.assign(l, { nombre, ids, al: Date.now() });
  await guardar();
  return cambia;
}

let alDia = false;
async function ponerAlDia(edad = 36e5) {
  if (alDia) return;
  alDia = true;
  for (const l of bd.listas.filter(l => l.spotify && Date.now() - l.al >= edad)) {
    try {
      // Sin conexión o si Spotify falla, la lista se queda como estaba.
      if (!await sincronizar(l)) continue;
      pintarMenu();
      if (location.hash === `#lista/${l.id}`) pintar();
    } catch { }
  }
  alDia = false;
}

async function traerLista(enlace) {
  const spotify = idSpotify(enlace);
  if (!spotify) return avisar('Pega el enlace de una lista o un álbum de Spotify');
  const id = `sp${spotify.id}`;
  const vieja = bd.listas.find(l => l.id === id);
  const l = vieja || { id, nombre: '', ids: [], spotify, al: 0 };
  avisar('Trayendo la lista…');
  try {
    if (!vieja) bd.listas.push(l);
    await sincronizar(l);
  } catch (e) {
    if (!vieja) bd.listas = bd.listas.filter(x => x !== l);
    return avisar(e.message);
  }
  pintarMenu();
  avisar(`${l.ids.length} canciones en «${l.nombre}»`);
  location.hash = `#lista/${l.id}`;
}

// Listas oficiales de Spotify: se renuevan solas cada día o cada semana.
const TENDENCIA = [
  ['37i9dQZEVXbNFJfN1Vw8d9', 'Top 50 España', 'Lo más escuchado hoy'],
  ['37i9dQZEVXbMDoHDwVN2tF', 'Top 50 Mundial', 'Lo más escuchado hoy'],
  ['37i9dQZEVXbJwoKy8qKpHG', 'Semanal España', 'Las canciones de la semana'],
  ['37i9dQZEVXbNG2KDcFcKOF', 'Semanal Mundial', 'Las canciones de la semana'],
  ['37i9dQZF1DXaxEKcoCdWHD', 'Éxitos España', 'Selección de Spotify'],
  ['37i9dQZF1DXcBWIGoYBM5M', 'Today’s Top Hits', 'Selección de Spotify'],
  ['37i9dQZF1DX10zKzsJ2jva', 'Viva Latino', 'Lo latino del momento'],
  ['37i9dQZF1DWVskFRGurTfg', 'Hits Urbanos', 'Urbano y reguetón'],
  ['37i9dQZF1DX0XUsuxWHRQd', 'RapCaviar', 'Rap del momento'],
  ['37i9dQZF1DX4dyzvuaRJ0n', 'mint', 'Electrónica'],
];
const tendencia = () => `<h2>En tendencia</h2><p class="nota">Toca una y se queda en tus listas, al día sin hacer nada.</p>
  <div class="exitos">${TENDENCIA.map(([id, n, d], i) => `<button data-accion="tendencia" data-id="${id}" style="--h:${tono(n)};--i:${i}"><b>${esc(n)}</b><span>${d}</span></button>`).join('')}</div>`;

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
    bd.vetados = [...new Set([...bd.vetados, ...(c.vetados || []).map(String)])];
    for (const l of c.listas) {
      const limpia = { id: String(l.id).replace(/\W/g, ''), nombre: String(l.nombre), ids: l.ids.filter(id => bd.pistas[id]) };
      const sp = l.spotify && idSpotify(`spotify:${l.spotify.tipo}:${l.spotify.id}`);
      if (sp) Object.assign(limpia, { spotify: sp, al: 0 });
      if (!bd.listas.some(x => x.id === limpia.id)) bd.listas.push(limpia);
    }
    await guardar();
    pintarMenu();
    ponerAlDia(0);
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
      <span class="num" data-accion="tocar" aria-hidden="true"><b>${i + 1}</b>${ico('play')}</span>
      ${arte(t.title, portada(t), 'data-accion="tocar" role="button" tabindex="0" title="Reproducir"')}
      <div class="nombre"><strong data-accion="tocar">${esc(t.title)}</strong><a href="#artista/${encodeURIComponent(t.artist)}">${esc(t.artist)}</a></div>
      <a class="album" href="#album/${encodeURIComponent(t.album)}"><span class="etiqueta">${NOMBRES[t.src] || ''}</span>${esc(t.album)}</a>
      <span class="dur">${t.dur ? reloj(t.dur) : ''}</span>
      <div class="iconos">
        <button data-accion="fav" class="${f ? 'si' : ''}" title="Favorito" aria-label="Favorito">${ico('corazon')}</button>
        <button data-accion="a-lista" title="Añadir a lista o cola" aria-label="Añadir a lista o cola">＋</button>
        ${bajable(t) ? `<button data-accion="bajar" class="${bd.guardadas.includes(t.id) ? 'si' : ''}" title="Oír sin conexión">${bd.guardadas.includes(t.id) ? '✓' : '⤓'}</button>` : ''}
        ${enLista ? '<button data-accion="subir" title="Subir">↑</button><button data-accion="quitar" title="Quitar de la lista">✕</button>' : ''}
        ${location.hash === '#mimusica' ? '<button data-accion="borrar-local" title="Quitar de Órbita">✕</button>' : ''}
      </div></div>`;
  }).join('');
}

const vacio = t => `<p class="nota">${t}</p>`;
const tocarTodo = pistas => pistas.length ? `<div class="acciones"><button class="boton principal" data-accion="todo">${ico('play')} Reproducir</button><button class="boton" data-accion="mezclar">${ico('azar')} Aleatorio</button></div>` : '';
function mosaico(nombre, pistas) {
  const c = [...new Set(pistas.map(portada).filter(Boolean))];
  if (c.length < 4) return arte(nombre, c[0]);
  return `<span class="arte mosaico" style="--h:${tono(nombre)}">${c.slice(0, 4).map(u => `<img src="${esc(u)}" alt="" loading="lazy">`).join('')}</span>`;
}
const cuantas = n => `${n} ${n === 1 ? 'canción' : 'canciones'}`;
function cabecera(tipo, titulo, pistas) {
  const s = pistas.reduce((a, t) => a + (t.dur || 0), 0), min = Math.round(s / 60);
  return `<header class="cabecera" style="--h:${tono(titulo)}">${mosaico(titulo, pistas)}<div><p>${tipo}</p><h1>${esc(titulo)}</h1>
    <p class="datos">${cuantas(pistas.length)}${min ? ` · ${min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`}` : ''}</p></div></header>
    ${pistas.length ? `<div class="acciones mando"><button class="redondo" data-accion="todo" title="Reproducir" aria-label="Reproducir">${ico('play')}</button><button class="suelto" data-accion="mezclar" title="Aleatorio" aria-label="Aleatorio">${ico('azar')}</button></div>
    <div class="tabla-cab" aria-hidden="true"><span>#</span><span></span><span>Título</span><span>Álbum</span><span>Duración</span></div>` : ''}`;
}
const bloque = (titulo, pistas, sinNada, enLista, tipo = 'Biblioteca') =>
  cabecera(tipo, titulo, pistas) + (pistas.length ? filas(pistas, enLista) : vacio(sinNada));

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

// ---------- portada ----------
function carril(pistas, numerado) {
  const n = visibles.push(pistas) - 1;
  return `<div class="carril${numerado ? ' top' : ''}">${pistas.map((t, i) =>
    `<button class="disco" data-accion="tocar" data-l="${n}" data-i="${i}">${numerado ? `<b>${i + 1}</b>` : ''}${arte(t.title, portada(t))}<strong>${esc(t.title)}</strong><span>${esc(t.artist)}</span></button>`).join('')}</div>`;
}
const MODOS = [['', 'Todo', 12], ['Latin', 'Latina', 340], ['Pop', 'Pop', 290], ['Hip-Hop/Rap', 'Urbana', 40], ['Electronic', 'Electrónica', 200], ['Rock', 'Rock', 0], ['Ambient', 'Calma', 165], ['Jazz', 'Jazz', 230], ['Classical', 'Clásica', 45]];

function pintarInicio(v) {
  const hora = new Date().getHours();
  const saludo = hora >= 6 && hora < 13 ? 'Buenos días' : hora >= 13 && hora < 21 ? 'Buenas tardes' : 'Buenas noches';
  const r = recientes().slice(0, 12);
  const accesos = [`<a class="rapido" href="#favoritos"><span class="arte gusta">${ico('corazon')}</span><strong>Favoritos</strong></a>`,
    ...bd.listas.slice(0, 5).map(l => `<a class="rapido" href="#lista/${l.id}">${mosaico(l.nombre, fichas(l.ids))}<strong>${esc(l.nombre)}</strong></a>`)];
  const sueltas = r.slice(0, 8 - accesos.length), n = visibles.push(sueltas) - 1;
  accesos.push(...sueltas.map((t, i) => `<button class="rapido" data-accion="tocar" data-l="${n}" data-i="${i}">${arte(t.title, portada(t))}<strong>${esc(t.title)}</strong><i>${ico('play')}</i></button>`));
  v.innerHTML = `<h1 class="titular">${saludo}</h1>
  <div class="rapidos">${accesos.join('')}</div>
  <div class="portada">
    <h2 class="en-orbita">Tu música <em>en órbita</em></h2>
    <div class="orbita" id="orbita">
      <div class="eq-escena"><canvas aria-hidden="true"></canvas><div class="flujo"></div><button class="eq-flecha eq-antes" aria-label="Carátula anterior">‹</button><button class="eq-flecha eq-despues" aria-label="Carátula siguiente">›</button></div>
      <div class="orbita-pie"><div><strong class="orbita-titulo">Cargando…</strong><span class="orbita-artista"></span></div><button class="orbita-play" aria-label="Reproducir la carátula elegida">▶</button></div>
    </div>
    <a class="traer" href="#spotify"><i>＋</i><div><strong>Importar lista de Spotify</strong><span>Pega el enlace y se actualiza sola</span></div></a>
    <div class="atajos">
      <button class="atajo a-dj" data-accion="dj"><i>✦</i><strong>Mi DJ</strong><span>Mezcla a tu gusto</span></button>
      <a class="atajo a-globo" href="#globo"><i>◍</i><strong>Globo 3D</strong><span>Radios del mundo</span></a>
      <a class="atajo a-fav" href="#radio"><i>◉</i><strong>Radio</strong><span>En directo</span></a>
      <a class="atajo a-mias" href="#mimusica"><i>♫</i><strong>Mis archivos</strong><span>Suenan sin conexión</span></a>
    </div>
  </div>
  ${r.length ? `<h2>Sigue escuchando</h2>${carril(r)}` : ''}
  <div id="h0"></div>
  <h2>Elige tu ambiente</h2>
  <div class="modos">${MODOS.map(([g, n, h]) => `<button class="modo${g === genero ? ' puesto' : ''}" style="--h:${h}" data-genero="${g}">${n}</button>`).join('')}</div>
  <h2>Suena ahora</h2>${cargando('h1')}
  <h2>Álbumes libres</h2>${cargando('h2')}
  <h2>Sesiones de DJ</h2>${cargando('h3')}`;
  const vez = vuelta;
  const anillo = F.tendencias(genero);
  anillo.then(p => {
    if (vez === vuelta) ecualizador($('#orbita'), p, { portada, tocar: reproducir, energia });
  }).catch(() => { if (vez === vuelta) $('#orbita').remove(); });
  // La lista de éxitos es un extra: si no responde, la portada sigue entera.
  F.exitos().then(p => {
    if (vez === vuelta && p.length) $('#h0').innerHTML = `<h2>Éxitos en España</h2>${bd.claveYT ? '' : '<p class="nota">Para oírlos activa YouTube una vez. <a class="boton" href="#youtube">Activar</a></p>'}${carril(p, true)}`;
  }).catch(() => {});
  hueco('#h1', () => anillo, p => tocarTodo(p) + filas(p));
  hueco('#h2', p => F.buscarAlbumes('', p), tarjetasIA);
  hueco('#h3', p => F.buscarMixcloud(genero || 'dj set', p), filas);
}

// ---------- estantería de vinilos ----------
const disco = (clave, nombre, tipo, pistas) => ({ clave, nombre, pistas, detalle: `${tipo} · ${cuantas(pistas.length)}`, img: portada(pistas.find(p => p.cover || p.picture) || pistas[0]) });
function pintarEstanteria(v) {
  const listas = [...(bd.favoritos.length ? [disco('fav', 'Favoritos', 'Tus favoritos', fichas(bd.favoritos))] : []),
    ...bd.listas.map(l => [l, fichas(l.ids)]).filter(([, p]) => p.length).map(([l, p]) => disco(`l:${l.id}`, l.nombre, 'Lista', p))];
  const oidas = [...new Map([...biblioteca(), ...recientes()].map(t => [t.id, t])).values()].filter(t => !['radio', 'mixcloud'].includes(t.src));
  const albumes = agrupar(oidas.filter(t => t.album && t.album !== 'Sin álbum'), 'album').map(([n, p]) => disco(`a:${n}`, n, p[0].artist, p));
  const anadir = estanteria(v, [{ titulo: 'Tus listas', discos: listas }, { titulo: 'Tus álbumes y singles', discos: albumes }],
    { tocar: reproducir, alternar, actual, sonando });
  const vez = vuelta;
  F.tendencias('').then(p => {
    if (vez === vuelta) anadir({ titulo: 'Para descubrir', discos: p.slice(0, 24).map(t => disco(`n:${t.id}`, t.title, t.artist, [t, ...p.filter(x => x !== t)])) });
  }).catch(() => {});
}

function pintar() {
  vuelta++;
  visibles = [];
  const [ruta, ...resto] = (location.hash.slice(1) || 'inicio').split('/');
  let arg = '';
  try { arg = decodeURIComponent(resto.join('/')); } catch { }
  const v = $('#vista');
  const deBiblioteca = ['guardadas', 'favoritos', 'artistas', 'albumes', 'mimusica', 'historial', 'artista', 'album', 'lista'].includes(ruta);
  document.querySelectorAll('#menu a').forEach(a => a.classList.toggle('activo', a.getAttribute('href') === (location.hash || '#inicio') || (ruta === 'globo' && a.getAttribute('href') === '#radio' && !$('#menu a[href="#globo"]').offsetParent) || (deBiblioteca && a.getAttribute('href') === '#biblioteca')));

  if (ruta === 'inicio') {
    pintarInicio(v);
  } else if (ruta === 'buscar') {
    if (!arg) { v.innerHTML = `<h1>Buscar</h1>${vacio('Escribe arriba y pulsa Intro. Busco a la vez en tu biblioteca y en todos los catálogos.')}`; $('#q').focus(); return; }
    const q = arg.toLowerCase();
    const mias = biblioteca().filter(t => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q));
    v.innerHTML = `<h1>«${esc(arg)}»</h1>
      ${mias.length ? `<h2>En tu biblioteca</h2>${filas(mias)}` : ''}
      <h2>Canciones</h2>${bd.claveYT ? '' : '<p class="nota">Para oírlas activa YouTube una vez. <a class="boton" href="#youtube">Activar</a></p>'}${cargando('b0')}
      <h2>Audius</h2>${cargando('b1')}<h2>Creative Commons</h2>${cargando('b2')}
      <h2>Álbumes y conciertos</h2>${cargando('b3')}<h2>Sesiones de DJ</h2>${cargando('b5')}<h2>Radios</h2>${cargando('b4')}`;
    hueco('#b5', p => F.buscarMixcloud(arg, p), filas);
    hueco('#b0', () => F.buscarCanciones(arg), p => tocarTodo(p) + filas(p));
    hueco('#b1', p => F.buscarAudius(arg, p), p => tocarTodo(p) + filas(p));
    hueco('#b2', p => F.buscarCC(arg, p), filas);
    hueco('#b3', p => F.buscarAlbumes(arg, p), tarjetasIA);
    hueco('#b4', () => F.radios(arg), p => filas(p.slice(0, 8)));
  } else if (ruta === 'radio') {
    v.innerHTML = `<h1>Radio en directo</h1><div class="acciones"><a class="boton principal" href="#globo">🌍 Ver el globo</a></div><div class="acciones">${[['ES', 'España'], ['MX', 'México'], ['AR', 'Argentina'], ['CO', 'Colombia'], ['US', 'EE. UU.'], ['GB', 'Reino Unido'], ['', 'Todo el mundo']]
      .map(([c, n]) => `<button class="boton${c === pais ? ' principal' : ''}" data-pais="${c}">${n}</button>`).join('')}</div>${cargando('r')}`;
    hueco('#r', () => F.radios('', pais), filas);
  } else if (ruta === 'globo') {
    v.innerHTML = `<h1>El mundo en directo</h1><p class="nota">Gira el globo, acerca y toca un punto para oír esa emisora.</p><canvas id="globo" aria-label="Globo de emisoras"></canvas>${cargando('g')}`;
    const vez = vuelta;
    F.radiosMapa().then(e => {
      if (vez !== vuelta) return;
      $('#g').innerHTML = `<p class="nota">${e.length} emisoras en el mapa.</p>`;
      globo($('#globo'), e, lista => { reproducir(lista); avisar(`${lista[0].title} · ${lista[0].artist}`); }, () => actual()?.id);
    }).catch(() => { if (vez === vuelta) $('#g').innerHTML = vacio('No pude cargar las emisoras. Prueba en un momento.'); });
  } else if (ruta === 'guardadas') {
    v.innerHTML = bloque('Sin conexión', fichas(bd.guardadas), 'Pulsa ⤓ en una canción con licencia libre y se quedará guardada en este aparato.');
  } else if (ruta === 'youtube') {
    v.innerHTML = `<h1>YouTube</h1><p class="nota">${bd.claveYT ? 'Activado. Busca arriba cualquier canción.' : 'Necesita una clave gratuita de Google (unas 100 búsquedas al día).'}</p>
      <ol class="pasos"><li>Entra en <a class="boton" href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener">Google Cloud</a> con tu cuenta, crea un proyecto y pulsa <b>Habilitar</b>.</li>
      <li>En <b>Credenciales</b> pulsa <b>Crear credenciales → Clave de API</b>.</li><li>Cópiala y pégala aquí.</li></ol>
      <form id="form-clave" class="clave"><input name="clave" type="password" placeholder="Tu clave de API" autocomplete="off" required><button class="boton principal">Guardar</button>
      ${bd.claveYT ? '<button type="button" class="boton" data-accion="quitar-clave">Quitar clave</button>' : ''}</form>
      <p class="nota">La clave se queda en este navegador y solo se envía a Google.</p>`;
  } else if (ruta === 'spotify') {
    v.innerHTML = `<h1>Traer de Spotify</h1><p class="nota">En Spotify abre tu lista, pulsa <b>⋯ → Compartir → Copiar enlace</b> y pégalo aquí. Tiene que ser pública. Órbita la vuelve a leer sola para traer los cambios.</p>
      <form id="form-spotify" class="clave"><input name="enlace" type="url" placeholder="https://open.spotify.com/playlist/…" autocomplete="off" required><button class="boton principal">Traer lista</button></form>
      ${bd.claveYT ? '' : '<p class="nota">Para oír las canciones activa YouTube una vez. <a class="boton" href="#youtube">Activar</a></p>'}${tendencia()}`;
  } else if (ruta === 'ia') {
    v.innerHTML = cargando('al');
    hueco('#al', () => F.pistasDeAlbum(arg), p => `<h1>${esc(p[0].album)}</h1><p class="nota">${esc(p[0].artist)} · <a href="https://archive.org/details/${encodeURIComponent(arg)}" target="_blank" rel="noopener">ficha y licencia</a></p>${tocarTodo(p)}${filas(p)}`);
  } else if (ruta === 'biblioteca') {
    const enlaces = [...[...document.querySelectorAll('#menu a:not(.tab)')].filter(a => !a.closest('#listas')), ...document.querySelectorAll('#listas a')];
    v.innerHTML = `<h1>Tu biblioteca</h1><div class="estantes">${enlaces.map(a => `<a href="${a.getAttribute('href')}" style="--h:${tono(a.dataset.nombre || a.textContent)}">${esc(a.dataset.nombre || a.textContent)}${a.querySelector('.arte, svg')?.outerHTML || ''}</a>`).join('')}</div>
      <div class="acciones"><button class="boton" data-accion="dj">✦ Mi DJ</button><button class="boton principal" data-accion="nueva-lista">＋ Nueva lista</button></div>`;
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
    v.innerHTML = bloque(arg, conocidas, 'No tienes canciones guardadas aquí.', false, ruta === 'album' ? 'Álbum' : 'Artista') +
      `<div class="acciones"><a class="boton" href="#buscar/${encodeURIComponent(arg)}">Buscar más de «${esc(arg)}»</a></div>`;
  } else if (ruta === 'lista') {
    const l = bd.listas.find(x => x.id === arg);
    if (!l) { location.hash = '#inicio'; return; }
    v.innerHTML = bloque(l.nombre, fichas(l.ids), 'Lista vacía. Pulsa ＋ en una canción para añadirla.', !l.spotify, l.spotify ? 'Lista de Spotify' : 'Lista') +
      (l.spotify ? `<p class="nota">Se actualiza sola desde Spotify. Última vez: ${new Date(l.al).toLocaleString('es')}</p>` : '') +
      `<div class="acciones">${l.spotify ? '<button class="boton" data-accion="actualizar">Actualizar ahora</button>' : '<button class="boton" data-accion="renombrar">Cambiar nombre</button>'}<button class="boton" data-accion="borrar-lista">Borrar lista</button></div>`;
  } else if (ruta === 'estanteria') {
    pintarEstanteria(v);
  } else if (ruta === 'juntos') {
    vistaJuntos(v, arg);
  } else if (ruta === 'mimusica') {
    v.innerHTML = `<h1>Mis archivos</h1><div class="soltar"><p>Arrastra aquí tus canciones (MP3, M4A, FLAC, OGG, WAV)</p>
      <div class="acciones" style="justify-content:center"><label class="boton principal">Elegir carpeta<input id="carpeta" type="file" webkitdirectory hidden></label>
      <label class="boton">Elegir canciones<input id="sueltas" type="file" accept="audio/*" multiple hidden></label></div>
      <p class="nota">Se guarda una copia dentro de este navegador; tus originales no se tocan.</p></div>
      ${bd.locales.length ? tocarTodo(fichas(bd.locales)) + filas(fichas(bd.locales)) : ''}
      ${bd.vetados.length ? `<h2>No quiero oír</h2><div class="acciones">${bd.vetados.map(a => `<button class="boton" data-accion="perdonar" data-artista="${esc(a)}">${esc(a)} ✕</button>`).join('')}</div>` : ''}
      <h2>Copia de seguridad</h2><div class="acciones"><button class="boton" data-accion="exportar">Guardar listas y favoritos</button>
      <label class="boton">Recuperar copia<input id="copia" type="file" accept=".json" hidden></label></div>`;
  } else location.hash = '#inicio';
}

function pintarMenu() {
  $('#listas').innerHTML = bd.listas.map(l => `<a href="#lista/${l.id}" data-nombre="${esc(l.nombre)}"${location.hash === `#lista/${l.id}` ? ' class="activo"' : ''}>${mosaico(l.nombre, fichas(l.ids))}<span>${esc(l.nombre)}<small>${l.spotify ? 'Spotify' : 'Lista'} · ${cuantas(l.ids.length)}</small></span></a>`).join('');
}

// ---------- eventos ----------
$('#vista').addEventListener('click', e => {
  const b = e.target.closest('[data-accion],[data-genero],[data-pais]');
  if (!b) return;
  if (b.dataset.genero !== undefined) { genero = b.dataset.genero; return pintar(); }
  if (b.dataset.pais !== undefined) { pais = b.dataset.pais; return pintar(); }
  const fila = b.closest('[data-l]');
  const pistas = fila && visibles[fila.dataset.l];
  const t = pistas?.[fila.dataset.i];
  const lista = bd.listas.find(l => location.hash === `#lista/${l.id}`);
  // "Reproducir" toca la lista que va justo debajo del botón.
  const debajo = () => { let n = b.closest('.acciones').nextElementSibling; while (n && !n.dataset.l) n = n.nextElementSibling; return visibles[n?.dataset.l] || []; };
  const hacer = {
    tocar: () => reproducir(pistas, Number(fila.dataset.i)),
    fav: () => favorito(t),
    'a-lista': () => elegirLista(t),
    perdonar: () => { bd.vetados = bd.vetados.filter(a => a !== b.dataset.artista); guardar(); pintar(); },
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
    actualizar: () => sincronizar(lista).then(() => { pintarMenu(); pintar(); avisar('Lista al día'); }, e => avisar(e.message)),
    tendencia: () => traerLista(`spotify:playlist:${b.dataset.id}`),
    'quitar-clave': () => { delete bd.claveYT; guardar(); pintar(); },
    mas: () => verMas(b),
    dj,
    bajar: () => guardarCopia(t, b),
  };
  hacer[b.dataset.accion]?.();
});

$('#vista').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.accion === 'tocar') e.target.click(); });
$('#vista').addEventListener('submit', async e => {
  if (e.target.id === 'form-spotify') { e.preventDefault(); return traerLista(e.target.enlace.value); }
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
$('#buscador').onsubmit = e => { e.preventDefault(); if (idSpotify($('#q').value)) { traerLista($('#q').value); $('#q').value = ''; return; } const h = `#buscar/${encodeURIComponent($('#q').value.trim())}`; location.hash === h ? pintar() : (location.hash = h); };

function pintarModos() {
  $('#azar').classList.toggle('si', azar);
  $('#rep').classList.toggle('si', repetir);
}
$('#play').onclick = alternar;
$('#sig').onclick = () => saltar(1);
$('#ant').onclick = () => {
  if (tiempo() > 4) enYT ? yt.seekTo(0, true) : enMC ? mc.seek(0) : (audio.currentTime = 0);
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
  else if (enMC) mc?.seek(parte * mcTotal);
  else if (isFinite(audio.duration)) audio.currentTime = parte * audio.duration;
};
$('#vol').oninput = e => { bd.volumen = Number(e.target.value); audio.volume = bd.volumen; yt?.setVolume(bd.volumen * 100); };
$('#vol').onchange = () => guardar();
// ---------- cola ----------
function verCola() {
  const resto = ord.slice(paso, paso + 30);
  dialogo(`<h3>A continuación</h3>${resto.map((x, n) => { const t = cola[x], p = paso + n; return `<div class="en-cola">
      <button class="opcion" value="ir:${p}">${n ? '' : '▶ '}${esc(t.title)} <span class="nota">· ${esc(t.artist)}</span></button>
      ${n > 1 ? `<button value="sube:${p}" title="Antes" aria-label="Antes">↑</button>` : ''}${n ? `<button value="quita:${p}" title="Quitar" aria-label="Quitar de la cola">✕</button>` : ''}</div>`; }).join('') || vacio('La cola está vacía.')}<button class="opcion" value="">Cerrar</button>`,
    r => {
      const [que, n] = r.split(':'), p = Number(n);
      if (que === 'ir') { paso = p; return sonar(); }
      if (que === 'sube') [ord[p - 1], ord[p]] = [ord[p], ord[p - 1]];
      else if (que === 'quita') ord.splice(p, 1);
      else return;
      setTimeout(verCola);
    });
}
function encolar(t, ya) {
  if (!actual()) return reproducir([t]);
  cola.push(t);
  ord.splice(ya ? paso + 1 : ord.length, 0, cola.length - 1);
  avisar(ya ? 'Sonará a continuación' : 'Añadida a la cola');
}
$('#ver-cola').onclick = verCola;

// ---------- artistas que no quieres oír ----------
const vetado = t => bd.vetados.includes(t.artist);
function vetar(artista) {
  bd.vetados = [...new Set([...bd.vetados, artista])];
  guardar();
  const va = ord[paso];
  if (va !== undefined) {
    ord = ord.filter(x => x === va || !vetado(cola[x]));
    paso = ord.indexOf(va);
    if (vetado(cola[va])) saltar(1);
  }
  avisar(`No sonará más ${artista}. Se deshace en «Mis archivos».`);
}

// ---------- radio de una canción ----------
let emisora = null;

async function tandaRadio(e) {
  const t = e.semilla, artista = principal(t.artist);
  let propias, ajenas = [];
  if (e.catalogo) {
    if (!e.parecidos?.length) e.parecidos = await F.artistasParecidos(artista).catch(() => []);
    // Cada tanda usa otros cinco artistas; al acabarse se vuelve a empezar.
    const de = async n => (await F.buscarCanciones(n).catch(() => [])).filter(c => llave(principal(c.artist)) === llave(n)).slice(0, 8);
    const desde = e.parecidos.length ? (e.vuelta * 5) % e.parecidos.length : 0;
    const varios = await Promise.all(e.parecidos.slice(desde, desde + 5).map(de));
    propias = e.vuelta ? [] : await de(artista);
    ajenas = varios.flat();
  } else {
    propias = e.vuelta ? [] : await F.buscarAudius(artista).catch(() => []);
    ajenas = await F.tendencias(t.genero || '').catch(() => []);
  }
  e.vuelta++;
  const nuevas = l => l.filter(c => !e.vistas.has(llave(`${c.title} ${c.artist}`)) && !vetado(c));
  const tanda = mezcla(nuevas(propias), nuevas(ajenas), 20);
  for (const c of tanda) e.vistas.add(llave(`${c.title} ${c.artist}`));
  return tanda;
}

async function seguirRadio() {
  const e = emisora;
  if (!e || e.pidiendo || ord.length - paso > 4) return;
  e.pidiendo = true;
  const tanda = await tandaRadio(e);
  e.pidiendo = false;
  if (e !== emisora) return 0;
  for (const c of tanda) ord.push(cola.push(c) - 1);
  return tanda.length;
}

async function radioDe(t) {
  if (!t) return avisar('Elige primero una canción');
  if (t.src === 'radio') return avisar('Una emisora ya suena sin fin');
  if (actual()?.id !== t.id) reproducir([t]);
  else { cola = [t]; ord = [0]; paso = 0; }
  emisora = { semilla: t, vuelta: 0, vistas: new Set([llave(`${t.title} ${t.artist}`)]), catalogo: t.src === 'youtube' || (t.src === 'local' && !!bd.claveYT) };
  const e = emisora;
  avisar('Montando la radio…');
  const n = await seguirRadio();
  if (e === emisora) avisar(n ? `Radio de «${t.title}»: no se acaba` : 'No encontré música parecida');
}
$('#radio-cancion').onclick = () => radioDe(actual());

$('#fundido').onclick = () => dialogo(`<h3>Fundido entre canciones</h3><p class="nota">${puedeFundir ? 'No funciona con YouTube, Mixcloud ni las radios.' : 'Este aparato no deja hacerlo desde la web.'}</p>${[[0, 'Sin fundido'], [3, '3 segundos'], [6, '6 segundos'], [10, '10 segundos']].map(([s, n]) => `<button class="opcion" value="${s}">${bd.fundido === s ? '✓ ' : ''}${n}</button>`).join('')}`,
  r => {
    if (!r) return;
    bd.fundido = Number(r);
    guardar();
    $('#fundido').classList.toggle('si', !!bd.fundido);
    avisar(bd.fundido ? `Fundido de ${bd.fundido} segundos` : 'Sin fundido');
  });

// ---------- temporizador de apagado ----------
let reloj2, alAcabar = false;
function pausar() {
  cortarFundido();
  audio.pause();
  if (enYT) yt?.pauseVideo();
  if (enMC) mc?.pause();
}
$('#dormir').onclick = () => dialogo(`<h3>Apagar la música</h3>${[15, 30, 45, 60].map(m => `<button class="opcion" value="${m}">En ${m} minutos</button>`).join('')}<button class="opcion" value="fin">Al acabar la canción</button><button class="opcion" value="no">Sin temporizador</button>`,
  r => {
    if (!r) return;
    clearTimeout(reloj2);
    alAcabar = r === 'fin';
    if (Number(r)) reloj2 = setTimeout(() => { pausar(); $('#dormir').classList.remove('si'); }, r * 60000);
    $('#dormir').classList.toggle('si', r !== 'no');
    avisar(r === 'no' ? 'Temporizador quitado' : alAcabar ? 'Se para al acabar esta canción' : `Se para en ${r} minutos`);
  });
$('#yt-cerrar').onclick = cerrarYT;
$('#mc-cerrar').onclick = cerrarMC;
$('#ver-letra').onclick = () => {
  const abrir = $('#letra').hidden;
  $('#letra').hidden = !abrir;
  $('#escena').classList.toggle('con-letra', abrir);
  linea = -1;
  pintarLetra();
};
// Los mandos viajan al escenario mientras está abierto.
function escena(abierta) {
  $('#escena').hidden = !abierta;
  linea = -1;
  const [centro, extra, fav] = ['.centro', '.extra', '#fav'].map($);
  if (abierta) pintarLetra();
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

// ---------- karaoke y escuchar juntos ----------
function sonando() { return enYT ? ytSuena : enMC ? mcSuena : !audio.paused; }
const abrirKaraoke = karaoke({ actual, tiempo, sonando, energia, alternar, saltar });
$('#ver-karaoke').onclick = () => abrirKaraoke();
iniciarJuntos({
  actual, tiempo, sonando, avisar,
  poner: t => reproducir([t]),
  pausaOSigue: si => {
    if (!si) return pausar();
    if (enYT) yt?.playVideo();
    else if (enMC) mc?.togglePlay();
    else audio.play().catch(() => avisar('Pulsa ▶ para escuchar con la sala'));
  },
  buscar: s => {
    if (enYT) yt?.seekTo(s, true);
    else if (enMC) mc?.seek(s);
    else if (isFinite(audio.duration)) audio.currentTime = s;
  },
});

// ---------- arranque ----------
// Solo en localhost o https: permite instalarla y abrirla sin conexión.
navigator.serviceWorker?.register('sw.js').catch(() => {});
await cargar();
$('#vol').value = bd.volumen;
$('#fundido').classList.toggle('si', !!bd.fundido);
pintarMenu();
pintar();
ponerAlDia(0);
setInterval(ponerAlDia, 6e5);
addEventListener('visibilitychange', () => document.hidden || ponerAlDia(6e4));
galaxia($('#cielo'), 1400, energia, () => $('#escena').hidden, () => 0.68, 1.9);
galaxia($('#galaxia'), 2200, energia, () => !$('#escena').hidden);
