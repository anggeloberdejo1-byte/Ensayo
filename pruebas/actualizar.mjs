// El paso de la versión publicada a la nueva, con las canciones y los ajustes que alguien ya tenía.
//
//   node actualizar.mjs            desde la v23, en los cuatro navegadores simulados
//   DESDE=e19ddbe node actualizar.mjs    desde otra versión publicada
//   SOLO=iPhone node actualizar.mjs
import { chromium, webkit, devices } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { servir, RAIZ } from './servidor.mjs';
import { ARMAR, espera, exige } from './salsa.mjs';

const DESDE = process.env.DESDE || '36c0dd8', SOLO = process.env.SOLO;
const vieja = fs.mkdtempSync(path.join(os.tmpdir(), 'ensayo-antes-'));
for (const f of execFileSync('git', ['ls-tree', '--name-only', DESDE], { cwd: RAIZ, encoding: 'utf8' }).trim().split('\n')) {
  if (/\.(html|js|json|png|webp|txt)$/.test(f)) fs.writeFileSync(path.join(vieja, f), execFileSync('git', ['show', `${DESDE}:${f}`], { cwd: RAIZ, maxBuffer: 1 << 28 }));
}
const NOMBRES = { voz_lider: 'vocals', bajo: 'bass', piano_y_teclados: 'piano', conga: 'other', campana_guiro_clave: 'campana' };   // como llamaba a sus pistas la versión publicada
const NUEVA = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8').match(/const VERSION = '(v\d+)'/)[1];
const ANTES = fs.readFileSync(path.join(vieja, 'index.html'), 'utf8').match(/const VERSION = '(v\d+)'/)?.[1] || 'la anterior';

const EQUIPOS = {
  'Chrome': [chromium, { viewport: { width: 1280, height: 860 } }],
  'Safari': [webkit, { viewport: { width: 1280, height: 860 } }],
  'iPhone': [webkit, devices['iPhone 15']],
  'Android': [chromium, devices['Pixel 7']],
};

let falla = false;
for (const [equipo, [nav, opciones]] of Object.entries(EQUIPOS)) {
  if (SOLO && !equipo.includes(SOLO)) continue;
  let raiz = vieja;
  // Los modelos no llegan: aquí se prueba la app, no la separación
  const s = await servir((ruta) => (ruta.includes('/models/') ? 120000 : 0), { raiz: () => raiz });
  const b = await nav.launch(), ctx = await b.newContext(opciones), errores = [];
  for (const x of ['**://lrclib.net/**', '**://huggingface.co/**', '**://*.hf.co/**', '**://cdn.jsdelivr.net/**', '**://127.0.0.1:*/**']) await ctx.route(x, (r) => r.abort());
  const p = await ctx.newPage();
  let callado = true;   // los errores de la versión de antes no cuentan
  p.on('pageerror', (e) => { if (process.env.VER) console.log('      !', callado, e.stack?.slice(0, 500)); if (!callado) errores.push(e.message); });
  p.on('dialog', (d) => { if (process.env.VER) console.log('      aviso:', d.message()); d.dismiss().catch(() => {}); });
  await p.addInitScript(ARMAR);
  const lista = async () => { await p.waitForFunction(() => typeof bdCancion === 'function' && self.crossOriginIsolated && !$('biblioteca').hidden, null, { timeout: 20000 }); await espera(500); return p.evaluate(() => [...document.querySelectorAll('#lista .cancion')].map((e) => e.innerText.replace(/\s+/g, ' ').trim())); };
  // Abre una canción con la app de ahora y la compara, muestra por muestra, con lo que guardó la de antes
  const comparar = (id) => p.evaluate(async ([id, nombres]) => {
    await abrirCancion(id);
    const c = S.cancion, mias = armarCancion(c.duracion, false).pistas, a = Object.fromEntries(Object.entries(mias).map(([k, v]) => [nombres[k], v])), r = { id: c.id, pistas: S.pistas.map((x) => x.nombre), mal: 0, muestras: 0 };
    if (c.id !== id) return r;
    for (const n of [...c.analisis.stems, ...(c.tomas || []).map((x) => x.nombre)]) {
      const m = await almacen('mono', { id, nombres: [n], largo: c.largo }), o = a[n === 'toma1' ? 'bass' : n];
      r.muestras += m.length;
      for (let i = 0; i < m.length; i++) if (Math.abs(m[i] - (o[2 * i] + o[2 * i + 1]) / 65536) > 1e-6) r.mal++;
    }
    Object.assign(r, { letra: c.letra?.palabras?.length, version: VERSION });
    return r;
  }, [id, NOMBRES]);
  const pasos = {
    [`${ANTES}: dos canciones con su mezcla, su toma, su letra y sus ajustes`]: async () => {
      await p.goto(s.url);
      await lista();
      await p.evaluate(async (nombres) => {
        for (const [id, seg] of [['una', 18], ['dos', 7]]) {
          const { pistas: mias, analisis } = armarCancion(seg, false), pistas = Object.fromEntries(Object.entries(mias).map(([k, v]) => [nombres[k], v]));
          Object.assign(analisis, { duration: seg, stems: Object.keys(pistas) });
          analisis.peaks = Object.fromEntries([...Object.keys(pistas), 'toma1'].map((k) => [k, Array(1500).fill(50)]));
          const toma = pistas.bass.slice();
          await bdGuardar({ id, titulo: `Canción ${id}`, duracion: seg, modo: 'salsa', creada: Date.now(), analisis, fuenteLetra: 'nada', tomas: id === 'una' ? [{ nombre: 'toma1', numero: 1 }] : [],
            letra: { palabras: [{ t: 'Vamos', a: 1, b: 1.4 }, { t: 'pa’', a: 1.5, b: 1.7 }, { t: 'allá', a: 1.8, b: 2.4 }], lineas: [[0, 1, 2]], afinada: 2, idioma: 'es' } }, pistas);
          if (id === 'una') await bdHacer('pistas', 'readwrite', (t) => t.put(toma, 'una:toma1'));
        }
        guardarPref('tema', 'noche');
        await (await caches.open('ensayo-modelos')).put('/modelo-de-mentira', new Response('modelo'));
      }, NOMBRES);
      await p.setInputFiles('#archivo', { name: 'Por separar.wav', mimeType: 'audio/wav', buffer: wav(1) });
      await espera(900);
    },
    [`Se publica la ${NUEVA}: sale la primera vez que se abre, con todo adentro`]: async () => {
      raiz = RAIZ;
      await p.goto(s.url);
      callado = false;
      const l = await lista(), v = await p.evaluate(() => VERSION);
      exige(v === NUEVA, `abrió la ${v}`);
      for (const x of ['Canción una', 'Canción dos', 'Por separar']) exige(l.some((y) => y.includes(x)), `falta «${x}»: ${JSON.stringify(l)}`);
      const c = await p.evaluate(async () => ({ cajas: await caches.keys(), modelo: !!await (await caches.open('ensayo-modelos')).match('/modelo-de-mentira'), tema: leerPref('tema') }));
      exige(c.modelo && c.tema === 'noche', `se perdieron los ajustes o el modelo: ${JSON.stringify(c)}`);
    },
    'La canción se abre igual hasta la última muestra, con su toma y su letra': async () => {
      const r = await comparar('una');
      exige(r.id === 'una' && !r.mal && r.pistas.length === 6 && r.letra === 3 && r.muestras > 4e6, JSON.stringify(r));
    },
    'Suena': async () => {
      await p.locator('#play').click();
      await p.waitForFunction(() => S.sonando && S.tiempo > .4, null, { timeout: 8000 });
      await p.locator('#play').click();
    },
    [`Si hubiera que volver a la ${ANTES}, no se borra nada (las ya abiertas en la ${NUEVA} esperan a que vuelva)`]: async () => {
      raiz = vieja; callado = true;
      await p.goto(s.url);
      const l = await lista();
      exige(['Canción una', 'Canción dos'].every((x) => l.some((y) => y.includes(x))), JSON.stringify(l));
      const abre = await p.evaluate(async () => { const r = {}; for (const id of ['dos', 'una']) { await abrirCancion(id); r[id] = S.cancion?.id === id && S.pistas.length; } return r; });
      exige(abre.dos === 5, `la ${ANTES} no abre una canción que nadie había abierto en la ${NUEVA}: ${JSON.stringify(abre)}`);
      raiz = RAIZ;
      await p.goto(s.url);
      callado = false;
      await lista();
      for (const id of ['una', 'dos']) { const r = await comparar(id); exige(r.id === id && !r.mal && r.pistas.length === (id === 'una' ? 6 : 5), JSON.stringify(r)); }
    },
    'Sin internet se abre y suena': async () => {
      await p.evaluate(() => navigator.serviceWorker.ready);
      await espera(600);
      s.cerrar();
      await p.goto(s.url.replace(/\/$/, '/'));
      const l = await lista();
      exige(l.some((x) => x.includes('Canción una')), JSON.stringify(l));
      const r = await comparar('una');
      exige(r.id === 'una' && !r.mal && r.version === NUEVA, JSON.stringify(r));
      await p.evaluate(() => { S.semis = -2; S.tempo = .8; enviarVelocidad(); });
      await p.locator('#play').click();
      await p.waitForFunction(() => S.sonando && S.tiempo > .4, null, { timeout: 8000 });
      exige(await p.evaluate(() => !!estira), 'sin internet no cargó el cambio de tono');
    },
  };
  console.log(equipo);
  for (const [nombre, prueba] of Object.entries(pasos)) {
    try { await prueba(); console.log(`  ✔ ${nombre}`); } catch (e) { falla = true; console.log(`  ✘ ${nombre}\n      ${String(e.message).slice(0, 700)}`); }
  }
  if (errores.length) { falla = true; console.log(`  ✘ errores en la página: ${[...new Set(errores)].join(' | ').slice(0, 600)}`); }
  await b.close();
  s.cerrar();
}
fs.rmSync(vieja, { recursive: true, force: true });
process.exit(falla ? 1 : 0);

function wav(seg) {
  const n = Math.round(seg * 44100), b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(44100, 24); b.writeUInt32LE(176400, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const v = Math.round(8000 * Math.sin(i * .05)); b.writeInt16LE(v, 44 + 4 * i); b.writeInt16LE(v, 46 + 4 * i); }
  return b;
}
