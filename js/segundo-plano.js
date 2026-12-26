// En la app instalada: controles en la pantalla de bloqueo y servicio que mantiene la música.
// En el navegador no hace nada (allí ya existe navigator.mediaSession).
const cap = window.Capacitor;
const nativa = cap?.Plugins?.MediaSession;
const calla = p => p?.catch?.(() => {});

export function mandos(acciones) {
  if (!nativa) return;
  if (cap.getPlatform() === 'ios') calla(nativa.addListener('actionHandler', d => acciones[d.action]?.(d)));
  for (const action of Object.keys(acciones))
    calla(cap.getPlatform() === 'ios' ? nativa.setActionHandler({ action }) : nativa.setActionHandler({ action }, d => d && acciones[action](d)));
}

export function ficha(t, caratula) {
  if (!nativa) return;
  // El móvil solo sabe cargar carátulas de internet.
  const artwork = caratula?.startsWith('https:') ? [{ src: caratula }] : [];
  calla(nativa.setMetadata({ title: t.title, artist: t.artist, album: t.album, artwork }));
}

// Barra de avance en la pantalla de bloqueo.
export function posicion(a) {
  if (nativa && isFinite(a.duration) && a.duration)
    calla(nativa.setPositionState({ duration: a.duration, position: a.currentTime, playbackRate: a.paused ? 0 : 1 }));
}

export function estado(playbackState) {
  if (nativa) calla(nativa.setPlaybackState({ playbackState }));
}
