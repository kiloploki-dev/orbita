// Relé de avisos por MQTT sobre WebSocket (broker público, gratis y sin cuenta).
// Solo lo justo del protocolo 3.1.1: conectar, suscribirse, publicar y mantener viva la línea.
const BROKER = 'wss://broker.emqx.io:8084/mqtt';
const utf8 = new TextEncoder(), letras = new TextDecoder();

const texto = t => { const b = utf8.encode(t); return [b.length >> 8, b.length & 255, ...b]; };

function paquete(tipo, cuerpo) {
  const largo = [];
  let n = cuerpo.length;
  do { largo.push(n % 128 | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n);
  return new Uint8Array([tipo, ...largo, ...cuerpo]);
}

export function abrirRele(tema, { alAbrir, alRecibir, alCaer }) {
  let ws, pulso, reintento, resto = [], listo = false, cerrado = false, avisado = false;

  function leer(tipo, cuerpo) {
    if (tipo >> 4 === 2) ws.send(paquete(0x82, [0, 1, ...texto(tema), 0]));
    else if (tipo >> 4 === 9) { listo = true; avisado = false; alAbrir?.(); }
    else if (tipo >> 4 === 3) alRecibir(letras.decode(new Uint8Array(cuerpo.slice(2 + (cuerpo[0] << 8 | cuerpo[1])))));
  }

  // Un mensaje del WebSocket puede traer medio paquete o varios.
  function trocear(datos) {
    resto = resto.concat([...new Uint8Array(datos)]);
    for (;;) {
      let n = 0, i = 1, peso = 1, b;
      do {
        if (i >= resto.length || i > 4) return;
        b = resto[i++];
        n += (b & 127) * peso;
        peso *= 128;
      } while (b & 128);
      if (resto.length < i + n) return;
      const tipo = resto[0], cuerpo = resto.slice(i, i + n);
      resto = resto.slice(i + n);
      leer(tipo, cuerpo);
    }
  }

  function conectar() {
    ws = new WebSocket(BROKER, 'mqtt');
    ws.binaryType = 'arraybuffer';
    resto = [];
    ws.onopen = () => {
      ws.send(paquete(0x10, [...texto('MQTT'), 4, 2, 0, 60, ...texto('orbita-' + Math.random().toString(36).slice(2, 12))]));
      pulso = setInterval(() => ws.readyState === 1 && ws.send(new Uint8Array([0xC0, 0])), 30000);
    };
    ws.onmessage = e => trocear(e.data);
    ws.onclose = () => {
      clearInterval(pulso);
      listo = false;
      if (cerrado) return;
      if (!avisado) { avisado = true; alCaer?.(); }
      reintento = setTimeout(conectar, 3000);
    };
  }
  conectar();

  return {
    enviar(mensaje) { if (listo && ws.readyState === 1) ws.send(paquete(0x30, [...texto(tema), ...utf8.encode(mensaje)])); },
    cerrar() {
      cerrado = true;
      clearTimeout(reintento);
      if (ws.readyState === 1) ws.send(new Uint8Array([0xE0, 0]));
      ws.close();
    },
  };
}
