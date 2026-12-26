// Pruebas de subir canciones, con teléfonos simulados y toques de verdad.
//
//   node subida.mjs                      prueba esta versión de la app
//   node subida.mjs "iPhone 15"          solo un equipo
//   RAIZ=/otra/carpeta node subida.mjs   prueba otra versión (para comparar antes y después)
//
// Lo que NO puede comprobar: el selector de archivos real de iOS y Android (aquí se simula) ni la memoria de un teléfono.
import { webkit, chromium, devices } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { RAIZ, servir } from './servidor.mjs';

const EQUIPOS = {
  'iPhone SE': { nav: webkit, tipo: 'ios', op: devices['iPhone SE (3rd gen)'] },
  'iPhone 15': { nav: webkit, tipo: 'ios', op: devices['iPhone 15'] },
  'iPhone 15 Pro Max': { nav: webkit, tipo: 'ios', op: devices['iPhone 15 Pro Max'] },
  'Android': { nav: chromium, tipo: 'android', op: devices['Pixel 7'] },
  'Mac Safari': { nav: webkit, tipo: 'compu', op: { viewport: { width: 1280, height: 800 } } },
  'Mac Chrome': { nav: chromium, tipo: 'compu', op: { viewport: { width: 1280, height: 800 } } },
};
const archivo = (n) => path.join(import.meta.dirname, 'archivos', n);
const suelto = (name, contenido, mimeType = '') => ({ name, mimeType, buffer: Buffer.from(contenido) });
const espera = (ms) => new Promise((x) => setTimeout(x, ms));
const exige = (bien, nota) => { if (!bien) throw new Error(nota); };

// Un wav corto hecho aquí mismo
function wav(segundos = 1) {
  const n = Math.round(segundos * 44100), b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(44100, 24); b.writeUInt32LE(176400, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const v = Math.round(9000 * Math.sin(i * 0.02) * Math.exp(-((i / 11025) % 1) * 5)); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4); }
  return b;
}
const CANCION = suelto('Mi canción.wav', wav(), 'audio/wav'), OTRA = suelto('Otra.wav', wav(0.6), 'audio/wav');

/* ---------- Las pruebas: cada una lanza un error si algo sale mal ---------- */
const PRUEBAS = {
  'Un toque abre los archivos una sola vez': async ({ abrir }) => {
    const { p, tocar } = await abrir();
    for (const texto of ['Elegir archivo', 'Subir canción']) {
      let veces = 0;
      const contar = () => veces++;
      p.on('filechooser', contar);
      await Promise.all([p.waitForEvent('filechooser', { timeout: 5000 }).catch(() => {}), tocar(p.getByText(texto, { exact: true }))]);
      await espera(300);  // por si se abre otra vez
      p.off('filechooser', contar);
      exige(veces === 1, `«${texto}» abrió ${veces} veces`);
    }
  },
  'iPhone: va directo a Archivos (sin menú de fotos)': { solo: 'ios', async prueba({ abrir }) {
    const { p } = await abrir();
    const lista = (await p.getAttribute('#archivo', 'accept'))?.split(',') || [];
    exige(lista.length, 'sin lista de formatos: sale el menú de fotos y cámara');
    exige(lista.every((x) => x.startsWith('.')), 'con audio/* o video/* sale el menú de fotos');
    for (const x of ['.mp3', '.m4a', '.wav', '.aac', '.flac']) exige(lista.includes(x), `falta ${x}`);
  } },
  'Android: solo audios, sin permiso de cámara': { solo: 'android', async prueba({ abrir }) {
    const { p } = await abrir();
    const a = await p.getAttribute('#archivo', 'accept');
    exige(a && a.includes('audio/*') && !/image|video/.test(a), a ? a : 'sin lista de formatos: pide la cámara');
  } },
  'Teléfono: también se puede elegir un video': { solo: ['ios', 'android'], async prueba({ abrir }) {
    const { p, tocar } = await abrir();
    const [selector] = await Promise.all([p.waitForEvent('filechooser', { timeout: 5000 }), tocar(p.getByText('Ver todos los archivos y videos', { exact: true }))]);
    await selector.setFiles(archivo('tono.mov'));
    await leida(p);
    exige(!(await fallas(p)).length, (await fallas(p)).join());
  } },
  'Lee mp3, m4a, wav, aac, flac y video de iPhone': async ({ abrir }) => {
    const malos = await Promise.all(['tono.mp3', 'tono.m4a', CANCION, 'tono.aac', 'tono.flac', 'tono.mov'].map(async (f) => {
      const { p } = await abrir();
      await p.setInputFiles('#archivo', typeof f === 'string' ? archivo(f) : f);
      const ok = await leida(p).then(() => true, () => false);
      const e = await fallas(p);
      return !ok ? `${f.name || f} se queda leyendo` : e.length ? `${f.name || f}` : '';
    }));
    exige(!malos.some(Boolean), 'no lee: ' + malos.filter(Boolean).join(', '));
  },
  'Varias canciones a la vez': async ({ abrir }) => {
    const { p } = await abrir();
    await p.setInputFiles('#archivo', [CANCION, OTRA]);
    await espera(600);
    exige((await lista(p)).length === 2, `en la lista: ${(await lista(p)).length}`);
  },
  'La canción se ve apenas la eliges y mientras baja el modelo': async ({ abrir }) => {
    const { p, tocar } = await abrir({ lento: true });
    const [selector] = await Promise.all([p.waitForEvent('filechooser', { timeout: 5000 }), tocar(p.getByText('Elegir archivo', { exact: true }))]);
    await selector.setFiles([CANCION, OTRA]);
    await p.waitForFunction(() => trabajos[0]?.etapa === 'descargando');
    await espera(900);
    const m = await p.evaluate(async () => {
      let apagada = 0;
      for (let i = 0; i < 60; i++) { await new Promise((x) => requestAnimationFrame(x)); if (getComputedStyle(document.querySelector('#lista .cancion')).opacity < 0.9) apagada++; }
      const c = document.querySelector('#lista .cancion').getBoundingClientRect();
      return { apagada: Math.round(apagada / 0.6), aLaVista: c.top >= 0 && c.bottom <= innerHeight };
    });
    exige(!m.apagada, `la lista está en blanco el ${m.apagada} % del tiempo`);
    exige(m.aLaVista, 'la canción queda fuera de la pantalla: parece que no pasó nada');
    const b = await p.getByRole('button', { name: 'Quitar: Otra' }).boundingBox();  // un toque normal dura una décima de segundo
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await p.mouse.down(); await espera(120); await p.mouse.up();
    await espera(200);
    exige((await lista(p)).length === 1, 'los botones no responden mientras descarga');
  },
  'Si la página se recarga, las canciones siguen ahí': async ({ abrir }) => {
    const { p } = await abrir();
    await p.setInputFiles('#archivo', [CANCION, OTRA]);
    await leida(p);
    await espera(500);
    await recargar(p);
    await espera(900);
    const l = await lista(p);
    exige(l.length === 2, l.length ? l.join(' | ') : 'la lista quedó vacía y sin aviso');
    exige(/Quedó a la mitad/.test(l[0]) && /Reintentar/.test(l[0]), 'no avisa que quedó a la mitad: ' + l[0]);
    exige(!/En cola|Quedó/.test(l[1]), 'la que esperaba no arrancó sola: ' + l[1]);
  },
  'Reintentar la vuelve a separar': async ({ abrir }) => {
    const { p, tocar } = await abrir();
    await p.setInputFiles('#archivo', CANCION);
    await leida(p);
    await recargar(p);
    const b = p.getByRole('button', { name: 'Reintentar' });
    await b.waitFor({ timeout: 2500 }).catch(() => { throw new Error('no hay botón Reintentar'); });
    await espera(400);  // que termine de aparecer
    const alto = (await b.boundingBox()).height;
    exige(alto >= 43.9, `el botón mide ${alto} px`);
    await tocar(b);
    await leida(p);
    exige(!(await fallas(p)).length, (await fallas(p)).join());
  },
  'Si el teléfono la cierra en pantalla, dice que es la memoria': { solo: ['ios', 'android'], async prueba({ abrir }) {
    const { p } = await abrir();
    await p.setInputFiles('#archivo', CANCION);
    await leida(p);
    // Iba separando, y un cierre de golpe no alcanza a anotar nada
    await p.evaluate(async () => { if (typeof colaAnotar === 'function') { trabajos[0].etapa = 'separando'; await colaAnotar(trabajos[0]); } window.guardarPref = () => {}; });
    await recargar(p);
    await espera(700);
    const l = await lista(p);
    exige(/no le alcance la memoria/.test(l[0] || ''), l[0] || 'la lista quedó vacía y sin aviso');
  } },
  'Si el equipo no deja guardar la canción, igual la separa': async ({ abrir }) => {
    const { p } = await abrir();
    await espera(300);
    await p.clock.install();  // para no esperar de verdad los segundos que da la app
    await p.evaluate(() => { bdColaPromesa = new Promise(() => {}); indexedDB.open = () => ({}); }).catch(() => { throw new Error('no guarda las canciones elegidas'); });
    await p.setInputFiles('#archivo', CANCION);
    await espera(300);
    for (let i = 0; i < 3; i++) { await p.clock.fastForward(9000); await espera(150); }
    const l = await lista(p);
    exige(/Descargando|Preparando/.test(l[0] || ''), `se quedó en: ${l[0]}`);
  },
  'Primera visita: elegir mientras la app se instala': async ({ abrir }) => {
    const { p, tocar } = await abrir({ instalar: true });
    const [selector] = await Promise.all([p.waitForEvent('filechooser', { timeout: 5000 }), tocar(p.getByText('Elegir archivo', { exact: true }))]);
    await espera(2600);  // aquí termina de instalarse el service worker
    await selector.setFiles(CANCION).catch(() => { throw new Error('la página se recargó sola y se perdió el archivo'); });
    await espera(1800);
    const l = await lista(p);
    exige(l.length === 1, l.length ? l.join(' | ') : 'la canción no llegó a la lista');
    exige(await p.evaluate(() => self.crossOriginIsolated), 'quedó usando un solo núcleo');
    exige(!/En cola|Quedó|Error/.test(l[0]), l[0]);
  },
  'Primera visita: cerrar los archivos sin elegir': async ({ abrir }) => {
    const { p, tocar } = await abrir({ instalar: true });
    await Promise.all([p.waitForEvent('filechooser', { timeout: 5000 }), tocar(p.getByText('Elegir archivo', { exact: true }))]);
    await espera(2600);
    await p.evaluate(() => document.getElementById('archivo').dispatchEvent(new Event('cancel')));
    await espera(1200);
    exige(await p.evaluate(() => self.crossOriginIsolated), 'quedó usando un solo núcleo');
  },
  'Canción protegida: lo explica y sigue con la próxima': async ({ abrir }) => {
    const { p } = await abrir();
    await p.setInputFiles('#archivo', [suelto('protegida.m4p', fs.readFileSync(archivo('protegida.m4p'))), OTRA]);
    await espera(1500);
    const l = await lista(p);
    exige(/protegida/i.test(l[0].replace(/^protegida/, '')), l[0].slice(0, 60));
    exige(!/En cola|Error/.test(l[1]), 'la siguiente se quedó esperando');
    await recargar(p);
    await espera(600);
    exige(!(await lista(p)).some((x) => /^protegida/.test(x)), 'la protegida sigue ahí después de recargar');
  },
  'Archivo vacío, dañado o que no es canción: dice qué hacer': async ({ abrir }) => {
    const { p } = await abrir();
    await p.setInputFiles('#archivo', [suelto('vacia.mp3', ''), suelto('rota.mp3', 'esto no es audio '.repeat(300), 'audio/mpeg'), suelto('tarea.txt', 'hola '.repeat(99), 'text/plain')]);
    await espera(1200);
    const [vacia, rota, texto] = await lista(p);
    exige(/está vacío/.test(vacia), vacia);
    exige(/dañado/.test(rota) && /mp3, m4a o wav/.test(rota), rota);
    exige(/no es una canción/.test(texto), texto);
  },
  'Mira el archivo por dentro, no su nombre': async ({ abrir }) => {
    const { p } = await abrir();
    await p.setInputFiles('#archivo', [suelto('recibo.mp3', '%PDF-1.7 ' + 'x'.repeat(900), 'audio/mpeg'), suelto('bajada.m4a', '<!DOCTYPE html><html><body>404</body></html>', 'audio/mp4'),
      { name: 'foto.wav', mimeType: 'audio/wav', buffer: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500)]) }]);
    await espera(1500);
    const l = await lista(p);
    exige(/por dentro es un PDF/.test(l[0]) && /una página web/.test(l[1]) && /una imagen/.test(l[2]), l.join(' | '));
  },
  'Una canción de más de 20 minutos no llena la memoria: lo dice': async ({ abrir }) => {
    const { p } = await abrir();
    // 21 minutos en 8 bits y 8 kHz: pesa poco, pero abierta ocuparía casi medio GB
    const n = 21 * 60 * 8000, b = Buffer.alloc(44 + n, 128);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
    await p.setInputFiles('#archivo', { name: 'Set completo.wav', mimeType: 'audio/wav', buffer: b });
    for (let i = 0; i < 80 && !/tope es 20/.test((await lista(p)).join()); i++) await espera(250);
    exige(/Dura 21 minutos y el tope es 20/.test((await lista(p)).join()), (await lista(p)).join(' | '));
  },
  'La misma canción no se separa dos veces en el mismo modo': async ({ abrir }) => {
    const { p } = await abrir();
    const huella = (await import('node:crypto')).createHash('sha256').update(CANCION.buffer).digest('hex');
    await p.evaluate((h) => bdGuardar({ id: 'lista', titulo: 'Mi canción (lista)', creada: 1, duracion: 5, huella: `${h}:rapido`, analisis: { stems: ['vocals'] } }, { vocals: new Int16Array(10) }).then(cargarLista), huella);
    await p.setInputFiles('#archivo', CANCION);
    for (let i = 0; i < 40 && !/Ya la tienes separada/.test((await lista(p)).join()); i++) await espera(100);
    exige(/Ya la tienes separada en este modo: está en tu lista como «Mi canción \(lista\)»/.test((await lista(p)).join()), (await lista(p)).join(' | '));
  },
  'Quitar una canción de la cola la borra de verdad': async ({ abrir }) => {
    const { p, tocar } = await abrir();
    await p.setInputFiles('#archivo', [CANCION, OTRA]);
    await espera(700);
    const x = p.getByRole('button', { name: 'Quitar: Otra' });
    await x.waitFor({ timeout: 1500 }).catch(() => { throw new Error('no se puede quitar'); });
    await tocar(x);
    await espera(200);
    await recargar(p);
    await espera(700);
    const l = await lista(p);
    exige(l.length === 1 && /^Mi canción/.test(l[0]), l.join(' | '));
  },
  'Dos ventanas abiertas no se pelean la cola': { solo: 'compu', async prueba({ abrir }) {
    const { p, contexto, url } = await abrir();
    await p.setInputFiles('#archivo', [CANCION, OTRA]);
    await leida(p);
    const q = await contexto.newPage();
    await q.goto(url);
    await espera(700);
    exige(!(await lista(q)).length, 'la segunda ventana tomó canciones de la primera');
    await p.close();
    await espera(900);
    exige((await lista(q)).length === 2, 'al cerrar la primera, la segunda no siguió con la cola');
  } },
  'Computadora: arrastrar, teclado y cualquier archivo': { solo: 'compu', async prueba({ abrir }) {
    const { p } = await abrir();
    exige((await p.getAttribute('#archivo', 'accept')) === null, 'la computadora no debe filtrar formatos');
    exige(!(await p.getByText('Ver todos los archivos y videos', { exact: true }).isVisible()), 'la opción de teléfonos sale en la computadora');
    await p.focus('#archivo');
    await Promise.all([p.waitForEvent('filechooser', { timeout: 2000 }), p.keyboard.press('Space')]);
    await p.evaluate((b) => {
      const d = new DataTransfer();
      d.items.add(new File([new Uint8Array(b)], 'Arrastrada.wav', { type: 'audio/wav' }));
      document.getElementById('zonaTitulo').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d }));
    }, [...wav(0.3)]);
    await espera(400);
    exige(/^Arrastrada/.test((await lista(p))[0] || ''), 'lo arrastrado no llegó a la lista');
  } },
  'Las canciones ya separadas siguen en la biblioteca': async ({ abrir }) => {
    const { p } = await abrir();
    await p.evaluate(() => bdGuardar({ id: 'vieja', titulo: 'Canción vieja', creada: 1, duracion: 5, analisis: { stems: ['vocals', 'bass'] } }, { vocals: new Int16Array(10), bass: new Int16Array(10) }));
    await p.setInputFiles('#archivo', CANCION);
    await espera(400);
    await recargar(p);
    await espera(700);
    exige((await lista(p)).some((x) => /^Canción vieja 2 pistas/.test(x)), 'no aparece la canción guardada');
  },
  'Al volver a la app se puede seguir con la canción o ir a la lista': async ({ abrir, tocar: _ }) => {
    const { p, tocar } = await abrir();
    await p.evaluate(() => { bdGuardar({ id: 'vieja', titulo: 'Canción vieja', creada: 1, duracion: 5, analisis: { stems: ['vocals', 'bass'] } }, { vocals: new Int16Array(10), bass: new Int16Array(10) }); history.replaceState(null, '', '#vieja'); });
    await espera(200);
    await recargar(p);
    await p.getByRole('button', { name: 'Abrir la canción: Canción vieja' }).waitFor({ timeout: 4000 });
    await tocar(p.getByRole('button', { name: 'Ver mis canciones' }));
    exige(await p.locator('#cargando').isHidden() && !(await p.evaluate(() => location.hash)), 'no dejó ir a la lista');
  },
  'El informe sale completo y sin nombres de canciones': { solo: ['ios', 'android'], async prueba({ abrir }) {
    const { p, tocar } = await abrir();
    await p.setInputFiles('#archivo', CANCION);
    await leida(p);
    await tocar(p.getByText('¿No puedes subir tu canción?'));
    await espera(300);
    await tocar(p.getByRole('button', { name: 'Copiar informe' }));
    await p.getByText('Informe copiado').waitFor({ timeout: 2000 }).catch(() => { throw new Error('no se copió'); });
    const texto = await p.evaluate(() => informe());
    exige(/eligió un archivo \.wav/.test(texto) && /leyó la canción/.test(texto) && /Ensayo v\d+/.test(texto), texto);
    exige(!/Mi canción/.test(texto), 'el informe lleva el nombre de la canción');
  } },
  'Nada se sale de la pantalla y todo se puede tocar': async ({ abrir, tipo }) => {
    const { p } = await abrir();
    await p.setInputFiles('#archivo', [suelto('Una canción con un nombre larguísimo que no cabe en la pantalla (en vivo).mp3', 'x'.repeat(900), 'audio/mpeg'), OTRA]);
    await espera(700);
    if (tipo !== 'compu') await p.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
    for (const ancho of tipo === 'compu' ? [1280, 860] : [320, 375, 390, 430]) {
      await p.setViewportSize({ width: ancho, height: 800 });
      await espera(120);
      const m = await p.evaluate(() => ({ total: document.documentElement.scrollWidth, ancho: innerWidth, chicos: [...document.querySelectorAll('#biblioteca button, #biblioteca summary, #biblioteca .ver-todos')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.textContent.trim() || b.className) }));
      exige(m.total <= m.ancho, `se desborda a ${ancho} px (${m.total})`);
      exige(!m.chicos.length, `muy chicos a ${ancho} px: ${m.chicos.join(', ')}`);
    }
  },
};
// Al recargar, el navegador corta las descargas a medias y las reporta como error: esas no cuentan
const recargar = async (p) => { p.saliendo = true; await p.reload(); p.saliendo = false; };
const lista = (p) => p.evaluate(() => [...document.querySelectorAll('#lista .cancion')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
// Espera a que la primera canción se haya leído (ya arrancó el separador) o haya fallado
const leida = (p) => p.waitForFunction(() => trabajos.length && (separador || trabajos[0].error));
const fallas = (p) => p.evaluate(() => trabajos.map((j) => j.error).filter(Boolean));

/* ---------- Correr todo ---------- */
// Los modelos tardan a propósito: aquí se prueba la subida, no la separación. sw.js tarda para probar la primera visita
const servidor = await servir((ruta) => (ruta.includes('/models/') ? 120000 : ruta === '/sw.js' ? 1500 : 0));
const servidorLento = await servir(() => 0, { lento: true });
const elegidos = process.argv[2] ? process.argv[2].split(',') : Object.keys(EQUIPOS);
const navegadores = new Map();
for (const e of elegidos) { const { nav } = EQUIPOS[e]; if (!navegadores.has(nav)) navegadores.set(nav, await nav.launch()); }
const resultados = [];

async function correr(equipo, nombre, consola) {
  const { nav, tipo, op } = EQUIPOS[equipo];
  const caso = PRUEBAS[nombre], solo = caso.solo;
  if (solo && ![solo].flat().includes(tipo)) return;
  const abiertos = [];
  const abrir = async ({ instalar = false, lento = false } = {}) => {
    const contexto = await navegadores.get(nav).newContext({ ...op, serviceWorkers: instalar ? 'allow' : 'block' });
    abiertos.push(contexto);
    contexto.setDefaultTimeout(10000);
    if (nav === chromium) await contexto.grantPermissions(['clipboard-write']);  // el Chrome de verdad lo da solo con el toque
    for (const sitio of ['**://lrclib.net/**', '**://huggingface.co/**']) await contexto.route(sitio, (r) => r.abort());
    const p = await contexto.newPage();
    const anotar = (texto) => { if (!p.saliendo) consola.push(`${texto} (en «${nombre}»)`); };
    p.on('pageerror', (e) => anotar(e.message));
    p.on('console', (m) => { if (m.type() === 'error') anotar(m.text()); });
    const { url } = lento ? servidorLento : servidor;
    await p.goto(url);
    const tocar = async (algo) => {
      await algo.scrollIntoViewIfNeeded();
      const b = await algo.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
      if (op.hasTouch) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y);
    };
    return { p, tocar, contexto, url };
  };
  let nota = '';
  try { await (caso.prueba || caso)({ abrir, tipo }); } catch (e) { nota = e.message.split('\n')[0] || 'falló'; }
  for (const c of abiertos) { for (const p of c.pages()) p.saliendo = true; await c.close().catch(() => {}); }
  resultados.push({ equipo, nombre, nota });
}

// De a pocas, para no acaparar la computadora
const consolas = Object.fromEntries(elegidos.map((e) => [e, []]));
const pendientes = Object.keys(PRUEBAS).flatMap((nombre) => elegidos.map((equipo) => [equipo, nombre]));
await Promise.all(Array.from({ length: +process.env.A_LA_VEZ || 4 }, async () => {
  while (pendientes.length) { const [equipo, nombre] = pendientes.shift(); await correr(equipo, nombre, consolas[equipo]); }
}));
for (const e of elegidos) resultados.push({ equipo: e, nombre: 'Sin errores en la consola', nota: [...new Set(consolas[e])].join(' | ').slice(0, 300) });
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const [enPagina, enCache] = [/const VERSION = '(v\d+)'/.exec(leer('index.html'))?.[1], /ensayo-(v\d+)/.exec(leer('sw.js'))?.[1]];
resultados.push({ equipo: 'archivos', nombre: 'La versión de index.html y sw.js es la misma', nota: enPagina === enCache ? '' : `${enPagina} y ${enCache}` });
for (const n of navegadores.values()) await n.close();
servidor.cerrar(); servidorLento.cerrar();

const malas = resultados.filter((r) => r.nota);
for (const nombre of [...Object.keys(PRUEBAS), 'Sin errores en la consola', 'La versión de index.html y sw.js es la misma']) {
  const r = resultados.filter((x) => x.nombre === nombre), mal = r.filter((x) => x.nota);
  if (r.length) console.log(`${mal.length ? '❌' : '✅'} ${nombre}  (${r.length - mal.length} de ${r.length})`);
  for (const nota of new Set(mal.map((x) => x.nota))) console.log(`     ${mal.filter((x) => x.nota === nota).map((x) => x.equipo).join(', ')}: ${nota}`);
}
console.log(`\n${resultados.length - malas.length} de ${resultados.length} bien`);
process.exit(malas.length ? 1 : 0);
