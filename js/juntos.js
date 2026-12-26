// Escuchar a la vez: quien crea la sala manda y los demás van al mismo punto de la canción.
// Los avisos pasan por el relé de rele.js (gratis y sin cuenta). Solo viaja la ficha de la canción.
import { limpiarPista, codigoSala } from './nucleo.js';
import { abrirRele } from './rele.js';

const TEMA = 'orbita/sala/';
const yo = Math.random().toString(36).slice(2, 8);
let api, sala = null, pintada = null; // { codigo, jefe, gente, estado, desfase }

export function iniciarJuntos(a) {
  api = a;
  setInterval(latido, 1000);
}

const enviar = m => sala?.canal.enviar(JSON.stringify({ ...m, id: yo }));

// Lo que suena ahora, para contárselo a los demás.
function foto(extra) {
  const t = api.actual(), propia = t?.src === 'local';
  return { k: 'estado', ahora: Date.now(), pos: api.tiempo(), suena: api.sonando(), propia, pista: t && !propia ? limpiarPista(t) : null, gente: sala.gente.size + 1, ...extra };
}

function publicar(extra) {
  const f = foto(extra);
  sala.dicho = f;
  enviar(f);
}

function latido() {
  if (!sala) return;
  if (sala.jefe) {
    if (!sala.gente.size) return;
    const d = sala.dicho, t = api.actual(), edad = d ? (Date.now() - d.ahora) / 1000 : 99;
    const cambia = !d || (d.pista?.id || null) !== (t && t.src !== 'local' ? t.id : null) || d.suena !== api.sonando() || d.pista?.videoId !== t?.videoId;
    // Si alguien adelanta la canción se vuelve a avisar, sin machacar al servidor.
    const salto = d?.pista && d.suena && t?.src !== 'radio' && Math.abs(api.tiempo() - d.pos - edad) > 2.5 && edad > 4;
    if (edad > 1.2 && (cambia || salto)) publicar();
    return;
  }
  seguir();
}

// El invitado se pone donde va el anfitrión.
function seguir() {
  const e = sala.estado;
  if (!e?.pista) return;
  const t = api.actual();
  if (t?.id !== e.pista.id) {
    if (sala.puesta === e.pista.id) return; // ha elegido otra cosa: no se le quita
    sala.puesta = e.pista.id;
    sala.ajuste = Date.now();
    return api.poner({ ...e.pista });
  }
  sala.puesta = e.pista.id;
  if (Date.now() - sala.ajuste < 2500) return;
  if (e.suena !== api.sonando()) { sala.ajuste = Date.now(); api.pausaOSigue(e.suena); return; }
  if (!e.suena || e.pista.src === 'radio') return;
  const va = e.pos + (Date.now() + sala.desfase - e.ahora) / 1000;
  if (Math.abs(api.tiempo() - va) > 1.2 && (!e.pista.dur || va < e.pista.dur - 2)) { sala.ajuste = Date.now(); api.buscar(va); }
}

function recibir(m) {
  if (!sala || m.id === yo) return;
  if (sala.jefe) {
    if (m.k === 'hola') { sala.gente.add(m.id); publicar({ para: m.id, t0: m.t0 }); pintar(); }
    else if (m.k === 'adios') { sala.gente.delete(m.id); pintar(); }
  } else if (m.k === 'fin') { salir(); api.avisar('El anfitrión ha cerrado la sala'); }
  else if (m.k === 'estado') {
    // La hora del anfitrión se calcula con la ida y vuelta del saludo.
    if (m.para === yo) sala.desfase = m.ahora - (m.t0 + Date.now()) / 2;
    const antes = sala.estado;
    sala.estado = { ...m, pista: limpiarPista(m.pista), pos: Number(m.pos) || 0 };
    if (antes?.pista?.id !== sala.estado.pista?.id) sala.puesta = null;
    sala.ajuste = 0;
    if (m.propia) api.avisar('El anfitrión está con un archivo suyo: no se puede compartir');
    pintar();
  }
}

export function entrar(codigo, jefe) {
  salir();
  sala = { codigo, jefe, gente: new Set(), estado: null, desfase: 0, ajuste: 0 };
  const mia = sala;
  sala.canal = abrirRele(TEMA + codigo, {
    alAbrir: () => { if (!jefe && sala === mia) enviar({ k: 'hola', t0: Date.now() }); },
    alRecibir: m => { if (sala === mia) try { recibir(JSON.parse(m)); } catch { } },
    alCaer: () => api.avisar('Sala sin conexión, reintentando…'),
  });
  chapa();
}

export function salir() {
  if (!sala) return;
  enviar({ k: sala.jefe ? 'fin' : 'adios' });
  sala.canal.cerrar();
  sala = null;
  chapa();
  pintar();
}

// Aviso flotante para saber que sigues en una sala aunque cambies de pantalla.
function chapa() {
  document.querySelector('#chapa-sala')?.remove();
  if (sala) document.body.insertAdjacentHTML('beforeend', `<a id="chapa-sala" href="#juntos">● Sala ${sala.codigo}</a>`);
}

const enlace = () => `${location.origin}${location.pathname}#juntos/${sala.codigo}`;

function pintar() {
  const v = pintada;
  if (!v?.isConnected) return;
  if (!sala) {
    v.innerHTML = `<div class="sala-elige"><button class="boton principal" data-s="crear">Crear una sala</button>
      <form><input name="codigo" placeholder="Código de la sala" aria-label="Código de la sala" maxlength="20" autocomplete="off" value="${codigoSala(v.dataset.codigo)}"><button class="boton">Unirme</button></form></div>
      <p class="nota">Los avisos de la sala pasan por el relé público gratuito de EMQX: ve qué canción suena, nada más. Tus archivos no se comparten.</p>`;
    return;
  }
  const n = sala.jefe ? sala.gente.size + 1 : sala.estado?.gente || 1;
  v.innerHTML = `<div class="sistema" aria-hidden="true"><div class="sol">♫</div>${[...Array(Math.min(n, 9))].map((_, i) => `<i style="--i:${i};--n:${Math.min(n, 9)}"></i>`).join('')}</div>
    <p class="codigo">${sala.codigo}</p>
    <p class="nota">${sala.jefe ? (n > 1 ? `Sois ${n}. Tú eliges la música.` : 'Pasa el código o el enlace a tus amigos. Tú eliges la música.') : sala.estado ? `Sois ${n}. Manda quien creó la sala.` : 'Buscando la sala… (quien la creó tiene que tenerla abierta)'}</p>
    <div class="acciones">${sala.jefe ? '<button class="boton principal" data-s="copiar">Copiar enlace</button>' : ''}<button class="boton" data-s="salir">${sala.jefe ? 'Cerrar la sala' : 'Salir'}</button></div>`;
}

export function vistaJuntos(v, codigo) {
  v.innerHTML = '<h1>Escuchar juntos</h1><div class="juntos"></div>';
  pintada = v.querySelector('.juntos');
  pintada.dataset.codigo = codigo;
  pintada.onclick = e => {
    const s = e.target.closest('[data-s]')?.dataset.s;
    if (s === 'crear') { entrar(codigoSala(), true); pintar(); }
    else if (s === 'salir') salir();
    else if (s === 'copiar') navigator.clipboard.writeText(enlace()).then(() => api.avisar('Enlace copiado'), () => api.avisar(enlace()));
  };
  pintada.onsubmit = e => {
    e.preventDefault();
    const c = e.target.codigo.value.trim().toUpperCase();
    if (!c || codigoSala(c) !== c) return api.avisar('Ese código no es válido');
    entrar(c, false);
    pintar();
  };
  pintar();
}
