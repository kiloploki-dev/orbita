// Reproductor oficial de YouTube. Va a la vista, como piden sus condiciones.
let listo;

export function reproductorYT(alCambiar, alFallar) {
  listo ??= new Promise((ok, mal) => {
    window.onYouTubeIframeAPIReady = () => {
      const p = new window.YT.Player('yt-marco', {
        width: '100%', height: '100%',
        playerVars: { autoplay: 1, playsinline: 1, rel: 0 },
        events: { onReady: () => ok(p), onStateChange: e => alCambiar(e.data), onError: alFallar },
      });
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { listo = null; s.remove(); mal(new Error('sin conexión con YouTube')); };
    document.head.append(s);
  });
  return listo;
}
