// Todas las pruebas, una por una, con un resumen al final.
//
//   npm test                 todas (unos 10 minutos; separar de verdad usa la gráfica)
//   npm run rapidas          las que no separan
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const LISTA = [['subida', 'Subir canciones'], ['actualizar', 'Pasar de la versión publicada a esta'], ['reproductor', 'Reproductor y descargas'], ['respaldo', 'Respaldos'], ['grabar', 'Grabar con el micrófono'], ['teclado', 'Teclado'], ['calidad', 'Diseño y accesibilidad'], ['rapidez', 'Rapidez en celular'], ['lab', 'Prueba a ciegas'], ['ficha', 'Fichas'],
  ['en-el-navegador', 'Separar en el navegador', true], ['motor-nuevo', 'Motor de la Mac', true], ['varias', 'Varias canciones a la vez', true]];
const r = [];
for (const [archivo, nombre, pesada] of LISTA) {
  if (pesada && process.argv.includes('--rapidas')) continue;
  if (!fs.existsSync(path.join(import.meta.dirname, `${archivo}.mjs`))) continue;   // las del motor no van en la versión publicada
  console.log(`\n── ${nombre} ──`);
  const t = Date.now(), { status } = spawnSync(process.execPath, [path.join(import.meta.dirname, `${archivo}.mjs`)], { stdio: 'inherit' });
  r.push(`${status === 0 ? '✔' : '✘'} ${nombre} · ${Math.round((Date.now() - t) / 1000)} s`);
}
console.log(`\n${r.join('\n')}`);
process.exit(r.some((x) => x.startsWith('✘')) ? 1 : 0);
