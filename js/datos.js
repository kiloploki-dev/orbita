// Todo se guarda en este equipo (IndexedDB). Nada sale a ningún servidor.
const abrir = new Promise((ok, mal) => {
  const p = indexedDB.open('orbita', 1);
  p.onupgradeneeded = () => { p.result.createObjectStore('estado'); p.result.createObjectStore('archivos'); };
  p.onsuccess = () => ok(p.result);
  p.onerror = () => mal(p.error);
});

async function op(almacen, modo, fn) {
  const bd = await abrir;
  return new Promise((ok, mal) => {
    const t = bd.transaction(almacen, modo);
    const r = fn(t.objectStore(almacen));
    t.oncomplete = () => ok(r.result);
    t.onerror = t.onabort = () => mal(t.error);
  });
}

export const guardarArchivo = (id, blob) => op('archivos', 'readwrite', s => s.put(blob, id));
export const leerArchivo = id => op('archivos', 'readonly', s => s.get(id));
export const borrarArchivo = id => op('archivos', 'readwrite', s => s.delete(id));

// pistas: ficha de cada canción guardada o escuchada; el resto solo guarda ids.
export const bd = { pistas: {}, favoritos: [], listas: [], historial: [], locales: [], guardadas: [], vetados: [], volumen: 0.8, fundido: 6 };

export async function cargar() {
  Object.assign(bd, await op('estado', 'readonly', s => s.get('todo')) || {});
  navigator.storage?.persist?.();
}

export function guardar() {
  const usadas = new Set([...bd.favoritos, ...bd.locales, ...bd.guardadas, ...bd.historial.map(h => h.id), ...bd.listas.flatMap(l => l.ids)]);
  for (const id in bd.pistas) if (!usadas.has(id)) delete bd.pistas[id];
  return op('estado', 'readwrite', s => s.put(bd, 'todo'));
}
