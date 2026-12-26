// Catálogos gratuitos y legales. Ninguno pide cuenta ni clave.
// Todas las funciones devuelven pistas con la misma forma:
// {id, src, title, artist, album, cover, url, dur}

const APP = 'app_name=orbita';

async function json(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(r.status === 429 ? 'demasiadas búsquedas, espera un minuto' : `error ${r.status}`);
  return r.json();
}

// ---------- Audius: artistas independientes que publican gratis ----------
const deAudius = t => ({
  id: `audius:${t.id}`, src: 'audius', title: t.title, artist: t.user?.name || 'Desconocido',
  album: t.album_backlink?.playlist_name || 'Sencillos', genero: t.genre || '',
  cover: t.artwork?.['480x480'] || '', dur: t.duration || 0, bajable: !!t.is_downloadable,
  url: `https://api.audius.co/v1/tracks/${encodeURIComponent(t.id)}/stream?${APP}`,
});
// `hay` avisa de que quedan más resultados que pedir.
const conMas = (lista, hay) => Object.assign(lista, { hay });
const audius = async ruta => {
  const d = (await json(`https://api.audius.co/v1/${ruta}&limit=100&${APP}`)).data;
  return conMas(d.filter(t => t.is_streamable !== false && t.access?.stream !== false).map(deAudius), d.length >= 100);
};

export const tendencias = genero => audius(`tracks/trending?time=month${genero ? '&genre=' + encodeURIComponent(genero) : ''}`);
export const buscarAudius = (q, pag = 0) => audius(`tracks/search?query=${encodeURIComponent(q)}&offset=${pag * 100}`);

// ---------- Openverse: música Creative Commons (sobre todo de Jamendo) ----------
export async function buscarCC(q, pag = 0) {
  const d = await json(`https://api.openverse.org/v1/audio/?page_size=20&page=${pag + 1}&q=${encodeURIComponent(q)}`);
  return conMas(d.results.map(t => ({
    id: `cc:${t.id}`, src: 'cc', title: t.title || 'Sin título', artist: t.creator || 'Desconocido',
    album: t.audio_set?.title || 'Sencillos', cover: t.thumbnail || '',
    dur: Math.round((t.duration || 0) / 1000), url: t.url,
  })), pag + 1 < d.page_count);
}

// ---------- Internet Archive: netlabels y conciertos autorizados ----------
const LIBRES = '((collection:netlabels AND mediatype:audio) OR (collection:etree AND mediatype:etree))';

export async function buscarAlbumes(q, pag = 0) {
  const limpio = q.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
  const filtro = limpio ? `(title:(${limpio}) OR creator:(${limpio})) AND ${LIBRES}` : LIBRES;
  const d = await json(`https://archive.org/advancedsearch.php?output=json&rows=24&page=${pag + 1}&sort%5B%5D=downloads+desc` +
    `&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&q=${encodeURIComponent(filtro)}`);
  return conMas(d.response.docs.map(a => ({
    id: a.identifier, title: [a.title].flat()[0] || a.identifier,
    artist: [a.creator].flat()[0] || 'Varios',
    cover: `https://archive.org/services/img/${encodeURIComponent(a.identifier)}`,
  })), (pag + 1) * 24 < d.response.numFound);
}

const segundos = s => String(s || 0).split(':').reduce((a, n) => a * 60 + Number(n), 0) || 0;

export async function pistasDeAlbum(id) {
  const d = await json(`https://archive.org/metadata/${encodeURIComponent(id)}`);
  const m = d.metadata || {};
  const album = [m.title].flat()[0] || id;
  const artista = [m.creator].flat()[0] || 'Varios';
  const mp3 = (d.files || []).filter(f => /\.mp3$/i.test(f.name));
  // Si hay varias calidades del mismo tema, se queda la primera.
  const vistos = new Set();
  return mp3.filter(f => {
    const base = f.name.replace(/(_vbr|_64kb|_128kb)?\.mp3$/i, '');
    return !vistos.has(base) && vistos.add(base);
  }).sort((a, b) => (parseInt(a.track) || 0) - (parseInt(b.track) || 0) || a.name.localeCompare(b.name))
    .map(f => ({
      id: `ia:${id}/${f.name}`, src: 'archive', title: f.title || f.name.replace(/\.mp3$/i, ''),
      artist: f.artist || f.creator || artista, album, dur: segundos(f.length),
      cover: `https://archive.org/services/img/${encodeURIComponent(id)}`,
      url: `https://archive.org/download/${encodeURIComponent(id)}/${f.name.split('/').map(encodeURIComponent).join('/')}`,
    }));
}

// ---------- Radio Browser: emisoras de todo el mundo ----------
export async function radios(q = '', pais = '') {
  const p = new URLSearchParams({ limit: 150, order: 'clickcount', reverse: true, hidebroken: true, is_https: true });
  if (pais) p.set('countrycode', pais);
  const pedir = async campo => {
    const c = new URLSearchParams(p);
    if (q) c.set(campo, q);
    for (const host of ['de1', 'de2', 'fi1']) {
      try { return await json(`https://${host}.api.radio-browser.info/json/stations/search?${c}`); }
      catch (e) { if (host === 'fi1') throw e; }
    }
  };
  const listas = q ? await Promise.all([pedir('name'), pedir('tag')]) : [await pedir('name')];
  const vistas = new Map();
  for (const s of listas.flat()) {
    if (s.hls || !s.url_resolved?.startsWith('https:')) continue;
    vistas.set(s.stationuuid, {
      id: `radio:${s.stationuuid}`, src: 'radio', title: s.name.trim(), artist: s.country || 'Radio',
      album: 'Radio en directo', cover: s.favicon?.startsWith('https:') ? s.favicon : '', dur: 0, url: s.url_resolved,
    });
  }
  return [...vistas.values()].slice(0, 150);
}

// ---------- YouTube: búsqueda oficial con la clave gratuita de cada persona ----------
const llano = s => new DOMParser().parseFromString(s, 'text/html').documentElement.textContent;

export async function buscarYouTube(q, clave, pagina = '') {
  const p = new URLSearchParams({ part: 'snippet', type: 'video', videoEmbeddable: 'true', videoCategoryId: '10', maxResults: 50, q, key: clave });
  if (pagina) p.set('pageToken', pagina);
  const r = await fetch(`https://www.googleapis.com/youtube/v3/search?${p}`, { signal: AbortSignal.timeout(15000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const motivo = d.error?.errors?.[0]?.reason;
    throw new Error(motivo === 'quotaExceeded' ? 'se acabaron las búsquedas gratis de hoy' : r.status === 400 || r.status === 403 ? 'Google rechaza la clave' : `error ${r.status}`);
  }
  const lista = d.items.map(v => ({
    id: `yt:${v.id.videoId}`, src: 'youtube', videoId: v.id.videoId, title: llano(v.snippet.title),
    artist: llano(v.snippet.channelTitle).replace(/ - Topic$/, ''), album: 'YouTube', dur: 0,
    cover: v.snippet.thumbnails?.medium?.url || '', url: `https://www.youtube.com/watch?v=${v.id.videoId}`,
  }));
  return Object.assign(lista, { hay: !!d.nextPageToken, siguiente: d.nextPageToken });
}

// ---------- catálogo de canciones (ficha y carátula de iTunes) ----------
// Solo dice qué canción es; suena con el reproductor oficial de YouTube.
export async function buscarCanciones(q) {
  const d = await json(`https://itunes.apple.com/search?media=music&entity=song&limit=100&country=ES&term=${encodeURIComponent(q)}`);
  return d.results.map(t => ({
    id: `it:${t.trackId}`, src: 'youtube', title: t.trackName, artist: t.artistName, album: t.collectionName || 'Sencillos',
    cover: t.artworkUrl100?.replace('100x100', '600x600') || '', dur: Math.round((t.trackTimeMillis || 0) / 1000),
  }));
}

// Las más escuchadas hoy según la lista pública de iTunes.
export async function exitos() {
  const d = await json('https://itunes.apple.com/es/rss/topsongs/limit=30/json');
  return (d.feed.entry || []).map(e => ({
    id: `it:${e.id.attributes['im:id']}`, src: 'youtube', title: e['im:name'].label, artist: e['im:artist'].label,
    album: e['im:collection']?.['im:name'].label || 'Sencillos', dur: 0,
    cover: e['im:image'].at(-1).label.replace(/\/\d+x\d+bb/, '/400x400bb'),
  }));
}

// ---------- Mixcloud: sesiones de DJ ----------
export async function buscarMixcloud(q, pag = 0) {
  const d = await json(`https://api.mixcloud.com/search/?type=cloudcast&limit=12&offset=${pag * 12}&q=${encodeURIComponent(q)}`);
  return conMas(d.data.map(s => ({
    id: `mc:${s.key}`, src: 'mixcloud', clave: s.key, title: s.name, artist: s.user?.name || 'DJ', album: 'Sesiones',
    cover: s.pictures?.large || '', dur: s.audio_length || 0, url: s.url,
  })), !!d.paging?.next);
}

// ---------- emisoras con coordenadas, para el globo ----------
export async function radiosMapa() {
  const p = new URLSearchParams({ limit: 4000, order: 'clickcount', reverse: true, hidebroken: true, is_https: true, has_geo_info: true });
  let d;
  for (const host of ['de1', 'de2', 'fi1']) {
    try { d = await json(`https://${host}.api.radio-browser.info/json/stations/search?${p}`); break; }
    catch (e) { if (host === 'fi1') throw e; }
  }
  return d.filter(s => !s.hls && s.url_resolved?.startsWith('https:') && s.geo_lat != null).map(s => ({
    lat: s.geo_lat, lon: s.geo_long,
    pista: { id: `radio:${s.stationuuid}`, src: 'radio', title: s.name.trim(), artist: s.country || 'Radio', album: 'Radio en directo',
      cover: s.favicon?.startsWith('https:') ? s.favicon : '', dur: 0, url: s.url_resolved },
  }));
}

// ---------- artistas parecidos: MusicBrainz + ListenBrainz, abiertos y sin clave ----------
export async function artistasParecidos(nombre) {
  const q = encodeURIComponent(`artist:"${nombre.replace(/["\\]/g, ' ')}"`);
  // MusicBrainz solo admite una petición por segundo: si está ocupado, se reintenta.
  const ficha = () => json(`https://musicbrainz.org/ws/2/artist?fmt=json&limit=1&query=${q}`);
  const a = (await ficha().catch(() => new Promise(r => setTimeout(r, 2000)).then(ficha))).artists?.[0];
  if (!a) return [];
  const d = await json(`https://labs.api.listenbrainz.org/similar-artists/json?artist_mbids=${a.id}&algorithm=session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30`);
  return d.slice(0, 25).map(x => x.name);
}

