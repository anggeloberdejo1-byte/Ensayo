// Servidor local para las pruebas: sirve la app tal cual y puede demorar archivos a propósito
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

export const RAIZ = process.env.RAIZ || path.resolve(import.meta.dirname, '..');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.wasm': 'application/wasm' };

// demora: función que recibe la ruta y devuelve los milisegundos que hay que esperar
// raiz: de qué carpeta sale la app; puede cambiar a mitad de una prueba, como cuando se publica una versión nueva
// lento: los modelos bajan de a poquito, como con la señal de un teléfono (unos 4 MB por segundo; el contenido es de mentira)
export function servir(demora = () => 0, { lento = false, raiz = () => RAIZ } = {}) {
  return new Promise((listo) => {
    const s = http.createServer(async (pedido, r) => {
      const ruta = decodeURIComponent(new URL(pedido.url, 'http://x').pathname);
      const archivo = path.join(raiz(), ruta.endsWith('/') ? ruta + 'index.html' : ruta);
      const ms = demora(ruta);
      if (ms) await new Promise((x) => setTimeout(x, ms));
      if (lento && ruta.includes('/models/')) {
        r.setHeader('content-length', 90561419);
        const trozo = Buffer.alloc(48 * 1024), goteo = setInterval(() => r.write(trozo), 12);
        return r.on('close', () => clearInterval(goteo));
      }
      fs.stat(archivo, (error, info) => {
        if (error || !info.isFile()) { r.statusCode = 404; return r.end(); }
        r.setHeader('content-type', TIPOS[path.extname(archivo)] || 'application/octet-stream');
        r.setHeader('content-length', info.size);
        fs.createReadStream(archivo).pipe(r);
      });
    }).listen(0, () => listo({ url: `http://localhost:${s.address().port}/`, cerrar: () => { s.closeAllConnections(); s.close(); } }));
  });
}
