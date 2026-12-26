// El ZIP de las pistas es también el respaldo: se sube en otro equipo y la canción vuelve entera, sin separarla otra vez.
//
//   node respaldo.mjs
import { chromium, webkit, devices } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { abrir, abrirCancion, espera, exige, s } from './salsa.mjs';

const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'respaldo-'));
let mal = 0;
const prueba = async (nombre, fn) => { try { const n = await fn(); console.log(`✔ ${nombre}${n ? `: ${n}` : ''}`); } catch (e) { mal++; console.log(`✘ ${nombre}: ${e.message}`); } };
const bajar = async (p, formato) => {
  const b64 = await p.evaluate(async (formato) => {
    atajar(); D.formato = formato; D.zip = true; D.lista = null; D.elegidas = new Set(S.pistas.map((q) => q.nombre)); bajadas.length = 0;
    await descargarPistas(); if (D.lista) await descargarPistas();
    if (!bajadas.length) throw new Error($('desEstado').textContent);
    const u = new Uint8Array(await bajadas[0].f.arrayBuffer()); let t = '';
    for (let k = 0; k < u.length; k += 32766) t += btoa(String.fromCharCode(...u.subarray(k, k + 32766)));
    return t;
  }, formato);
  const ruta = path.join(carpeta, `salsa-${formato}.zip`); fs.writeFileSync(ruta, Buffer.from(b64, 'base64'));
  return ruta;
};
// Sube el respaldo y espera a que esté en la lista
const subir = async (p, archivo) => {
  await p.setInputFiles('#archivo', archivo);
  for (let i = 0; i < 200; i++) {
    const v = await p.evaluate(async () => ({ falla: trabajos[0] && textoFalla(trabajos[0]), n: trabajos.length, listas: (await bdTodas()).length }));
    if (v.falla) throw new Error(v.falla);
    if (!v.n && v.listas) return;
    await espera(150);
  }
  throw new Error('no terminó de abrirlo');
};
// Contra lo que se guardó al principio: cuánto se corrió y qué tanto cambió cada pista
const COMPARAR = async (golpesAntes) => {
  const { n, pistas, bajos, golpes } = armarCancion(12, true), c = (await bdTodas())[0], r = {};
  const pide = (k) => bdHacer('pistas', 'readonly', (s) => s.get(k));
  for (const [q, d] of Object.entries(pistas)) {
    let e = 0, x = 0, iguales = true;
    for (let i = 0; i * 131072 < n; i++) {
      const a = await pide(`${c.id}:${q}:${i}`), b = await pide(`${c.id}:${q}:${i}:b`), o = 2 * i * 131072;
      for (let j = 0; j < a.length; j++) { const v = d[o + j] * 256 + bajos[q][o + j], w = a[j] * 256 + (b ? b[j] : 0); e += (v - w) ** 2; x += v * v; if (v !== w) iguales = false; }
    }
    r[q] = { iguales, nulo: 10 * Math.log10(e / x + 1e-20) };
  }
  return { r, golpes: (await almacen('resumen', { id: c.id })).golpes.length, cancion: { id: c.id, titulo: c.titulo, letra: c.letra && c.letra.lineas ? c.letra.lineas.length : c.textoLetra, mezcla: c.mezcla, escenas: (c.escenas || []).map((x) => x.nombre), tomas: (c.tomas || []).map((x) => x.nombre), stems: c.analisis.stems, bpm: c.analisis.bpm, formato: c.formato } };
};

const { b, p, errores } = await abrir(chromium);
let wav, mp3, antes;
await prueba('La computadora descarga el respaldo', async () => {
  await p.evaluate(async () => {
    await guardarCancion(12);
    const c = (await bdTodas())[0];
    Object.assign(c, { textoLetra: 'Esta es mi letra', escenas: [{ nombre: 'Sin voz', mezcla: null }] });
    await bdHacer('canciones', 'readwrite', (s) => s.put(c));
  });
  await abrirCancion(p);
  await p.evaluate(() => { const q = S.pistas.find((x) => x.nombre === 'conga'); q.vol = .5; q.pan = -.25; S.pistas.find((x) => x.nombre === 'voz_lider').mute = true; enviarVolumenes(); });
  wav = await bajar(p, 'wav'); mp3 = await bajar(p, 'mp3');
  antes = await p.evaluate(COMPARAR);
  const lista = execFileSync('unzip', ['-l', wav]).toString();
  exige(/ensayo\.json/.test(lista) && (lista.match(/\.wav/g) || []).length === 5, lista);
  return `WAV ${(fs.statSync(wav).size / 1e6).toFixed(0)} MB, MP3 ${(fs.statSync(mp3).size / 1e6).toFixed(1)} MB`;
});
const revisar = (v, exacto) => {
  exige(v.cancion.titulo === 'Salsa de prueba' && v.cancion.letra === 'Esta es mi letra' && v.cancion.bpm === 180, JSON.stringify(v.cancion));
  exige(v.cancion.mezcla.pistas.conga.vol === .5 && v.cancion.mezcla.pistas.conga.pan === -.25 && v.cancion.mezcla.pistas.voz_lider.mute, 'perdió la mezcla');
  exige(v.cancion.escenas.join() === 'Sin voz' && v.cancion.stems.length === 5, JSON.stringify(v.cancion));
  const peor = Object.entries(v.r).sort((x, y) => y[1].nulo - x[1].nulo)[0];
  exige(exacto === true ? Object.values(v.r).every((x) => x.iguales) : peor[1].nulo < exacto, `${peor[0]} cambió: ${peor[1].nulo.toFixed(0)} dB`);
  return peor[1].nulo;
};
await prueba('Tenerla ya no la duplica', async () => {
  await p.evaluate(() => $('volver').click());
  await subir(p, wav).then(() => { throw new Error('la subió otra vez'); }, (e) => exige(/Ya la tienes/.test(e.message), e.message));
  await p.evaluate(() => { trabajos.length = 0; pintarLista(); });
});
await prueba('Borrada y subida otra vez, vuelve igual hasta el último bit', async () => {
  await p.evaluate(async () => { await bdBorrar('prueba'); await cargarLista(); });
  await subir(p, wav);
  const v = await p.evaluate(COMPARAR);
  revisar(v, true);
  exige(v.golpes === antes.golpes, `encontró ${v.golpes} golpes; antes, ${antes.golpes}`);
  await abrirCancion(p);
  await p.locator('#play').click(); await espera(700);
  exige(await p.evaluate(() => S.tiempo > .3 && S.pistas.find((x) => x.nombre === 'conga').vol === .5), 'no suena');
});
await prueba('Un ZIP que volviste a comprimir también abre', async () => {
  const d = path.join(carpeta, 'suelta'); fs.mkdirSync(d);
  execFileSync('ditto', ['-xk', wav, d]);                                           // así lo abre el Finder
  const otro = path.join(carpeta, 'otra vez.zip');
  execFileSync('ditto', ['-ck', '--sequesterRsrc', '--keepParent', path.join(d, fs.readdirSync(d)[0]), otro]);   // y así lo comprime
  await p.evaluate(async () => { $('volver').click(); await bdBorrar('prueba'); await cargarLista(); });
  await subir(p, otro);
  revisar(await p.evaluate(COMPARAR), true);
});
await prueba('Un ZIP cualquiera, o uno con trampa, no entra', async () => {
  await p.evaluate(async () => { await bdBorrar('prueba'); await cargarLista(); });
  const f = path.join(carpeta, 'fotos.zip'); fs.writeFileSync(path.join(carpeta, 'nota.txt'), 'hola'); execFileSync('ditto', ['-ck', path.join(carpeta, 'nota.txt'), f]);
  await subir(p, f).then(() => { throw new Error('entró'); }, (e) => exige(/no es un respaldo/.test(e.message), e.message));
  await p.evaluate(() => { trabajos.length = 0; pintarLista(); });
  // Una ficha con código escondido en el título, en una sección y en el nombre de una pista
  const d = path.join(carpeta, 'trampa'), raiz = path.join(carpeta, 'suelta', fs.readdirSync(path.join(carpeta, 'suelta'))[0]);
  fs.cpSync(raiz, d, { recursive: true });
  const j = JSON.parse(fs.readFileSync(path.join(d, 'ensayo.json'))), malo = '<img src=x onerror="self.trampa=1">';
  j.cancion.titulo = malo; j.cancion.analisis.sections[0].name = malo; j.cancion.analisis.key.mode = malo; j.cancion.escenas[0].nombre = malo; j.pistas[0].nombre = malo; j.pistas.push({ nombre: 'constructor', archivo: j.pistas[1].archivo });
  fs.writeFileSync(path.join(d, 'ensayo.json'), JSON.stringify(j));
  const z = path.join(carpeta, 'trampa.zip'); execFileSync('ditto', ['-ck', '--keepParent', d, z]);
  await subir(p, z); await abrirCancion(p);
  await p.evaluate(() => { aplicarVista('estudio'); aplicarPagina('mezcla'); }); await espera(500);
  const v = await p.evaluate(() => ({ trampa: self.trampa, img: document.querySelectorAll('img[src="x"]').length, pistas: S.pistas.map((q) => q.nombre) }));
  exige(!v.trampa && !v.img && v.pistas.length === 4 && !v.pistas.includes('constructor'), JSON.stringify(v));
});
await prueba('Consola sin errores en la computadora', async () => exige(!errores.length, errores.join(' | ')));
await b.close();

for (const [equipo, nav] of [['iPhone 15', webkit], ['Pixel 7', chromium]]) await prueba(`El ${equipo} abre el respaldo en MP3 y queda a tiempo`, async () => {
  const { b: b2, p: q, errores: e2 } = await abrir(nav, devices[equipo]);
  await subir(q, mp3);
  const v = await q.evaluate(COMPARAR), peor = revisar(v, -12);
  await abrirCancion(q);
  await q.locator('#play').tap(); await espera(900);
  exige(await q.evaluate(() => S.tiempo > .3), 'no suena');
  // Cuánto se corrió la conga, comparada con la original
  const corrido = await q.evaluate(async () => {
    const x = armarCancion(12, false).pistas.conga, y = new Int16Array(x.length), c = S.cancion;
    for (let i = 0; i * 131072 < c.largo; i++) y.set(await bdHacer('pistas', 'readonly', (s) => s.get(`${c.id}:conga:${i}`)), 2 * i * 131072);
    let mejor = [0, -1];
    for (let d = -900; d <= 900; d++) { let xy = 0; for (let i = 2 * 44100; i < 6 * 44100; i++) xy += x[2 * i] * y[2 * (i + d)]; if (xy > mejor[1]) mejor = [d, xy]; }
    return mejor[0];
  });
  exige(corrido === 0, `la conga quedó corrida ${corrido} muestras`);
  exige(v.golpes === antes.golpes, `trajo ${v.golpes} golpes y eran ${antes.golpes}`);
  exige(!e2.length, e2.join(' | '));
  await b2.close();
  return `sin correrse ni una muestra · lo que más cambia por el MP3 queda a ${peor.toFixed(0)} dB`;
});
s.cerrar(); fs.rmSync(carpeta, { recursive: true, force: true });
process.exit(mal ? 1 : 0);
