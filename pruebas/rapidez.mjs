// Qué tan rápida se siente en un celular: LCP, INP y CLS con la señal y el procesador frenados.
//
//   node rapidez.mjs
//
// Señal de 4G lenta (1,6 Mb/s y 150 ms de ida y vuelta) y procesador 6 veces más lento que el de esta Mac.
// Metas: LCP menor a 2,5 s · INP menor a 200 ms · CLS menor a 0,1. Son números de laboratorio: el teléfono real puede variar.
import { chromium, devices } from 'playwright';
import http from 'node:http';
import zlib from 'node:zlib';
import { ARMAR, espera, s } from './salsa.mjs';

const FRENO = +(process.env.FRENO || 6);
// Como GitHub Pages: los textos van comprimidos
const intermedio = http.createServer(async (q, r) => {
  const v = await fetch(s.url + q.url.slice(1)), tipo = v.headers.get('content-type') || '', b = Buffer.from(await v.arrayBuffer());
  const texto = /text|javascript|json/.test(tipo);
  r.writeHead(v.status, { 'content-type': tipo, 'cache-control': 'max-age=600', ...(texto ? { 'content-encoding': 'gzip' } : {}) });
  r.end(texto ? zlib.gzipSync(b) : b);
});
await new Promise((ok) => intermedio.listen(0, ok));
const url = `http://localhost:${intermedio.address().port}/`;

const b = await chromium.launch(), ctx = await b.newContext(devices['Pixel 7']);
for (const x of ['**://lrclib.net/**', '**://huggingface.co/**', '**://*.hf.co/**', '**://cdn.jsdelivr.net/**']) await ctx.route(x, (r) => r.abort());
const p = await ctx.newPage(), cdp = await ctx.newCDPSession(p);
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
await cdp.send('Emulation.setCPUThrottlingRate', { rate: FRENO });
// La primera vez la página se recarga sola cuando queda instalada: se anota cada carga por separado
const cargas = {};
await p.exposeFunction('anotar', (x) => { cargas[x.desde] = x; });
await p.addInitScript(() => {
  self.medido = { lcp: 0, cls: 0, inp: [] };
  new PerformanceObserver((l) => {
    const e = l.getEntries().at(-1); medido.lcp = e.startTime; medido.que = e.element ? e.element.className || e.element.id || e.element.tagName : '';
    self.anotar({ desde: performance.timeOrigin, lcp: e.startTime, que: medido.que });
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) { medido.cls += e.value; medido.movio = [...(medido.movio || []), ...e.sources.map((x) => x.node && (x.node.id || x.node.className))]; } }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) medido.inp.push([Math.round(e.duration), e.name, e.target && (e.target.id || e.target.className || e.target.tagName)]); }).observe({ type: 'event', durationThreshold: 16, buffered: true });
});
const sr = (x) => x.toFixed(2).replace('.', ',');
let mal = 0;
const anota = (bien, texto) => { if (!bien) mal++; console.log(`${bien ? '✔' : '✘'} ${texto}`); };

for (const visita of ['primera visita', 'otra visita']) {
  for (const k in cargas) delete cargas[k];
  await p.goto(url, { waitUntil: 'load' });
  await espera(6000);
  const m = await p.evaluate(() => ({ ...medido }));
  const l = Object.values(cargas).sort((x, y) => x.desde - y.desde);
  for (const [i, c] of l.entries()) anota(c.lcp / 1000 < 2.5, `LCP, ${visita}${l.length > 1 ? `, carga ${i + 1} de ${l.length}, a los ${sr((c.desde - l[0].desde) / 1000)} s` : ''}: ${sr(c.lcp / 1000)} s (${c.que})`);
  anota(m.cls < .1, `CLS, ${visita}: ${sr(m.cls)}${m.cls >= .1 ? ` · se movió: ${m.movio.join(', ')}` : ''}`);
}

// Las cosas que más se tocan, con 24 pistas abiertas, todas las que puede entregar el motor
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
await p.evaluate(ARMAR);
await p.evaluate(async () => {
  const { n, pistas, analisis } = armarCancion(180, false), k = Object.keys(pistas), otras = {};
  ['voz_lider', 'coros', 'trompeta', 'trombon', 'saxos', 'flauta', 'piano', 'teclados', 'tres', 'guitarra', 'violines', 'bajo', 'conga', 'bongo', 'timbal', 'campanas', 'guiro_maracas', 'clave', 'otra_percusion', 'bombo', 'redoblante', 'hihat', 'platillos', 'resto'].forEach((x, i) => { otras[x] = (pistas[x] || pistas[k[i % k.length]]).slice(); });
  analisis.stems = Object.keys(otras);
  await bdGuardar({ id: 'x', titulo: 'Salsa de prueba', duracion: 180, modo: 'mac-rapido', creada: Date.now(), analisis, formato: FORMATO, largo: n, letra: null, fuenteLetra: 'nada', sueltas: true, flojas: [] }, otras, {});
  await cargarLista();
});
await espera(500);
const tocar = async (sel, i = 0) => { await p.locator(sel).nth(i).tap(); await espera(350); };
const TOQUES = [['abrir ajustes', '#abrirAjustes'], ['cambiar de paleta', '.theme-card', 2], ['volver a la primera', '.theme-card', 0], ['cerrar ajustes', '#ajustes .boton'], ['abrir la canción', '.cancion .principal'], ['tocar', '#play'], ['silenciar', '#pistas .chip.mute', 2], ['solo', '#pistas .chip.solo', 3], ['quitar solo', '#pistas .chip.solo', 3],
  ['orilla A', '#orillaA'], ['orilla B', '#orillaB'], ['loop', '#loopBtn'], ['clave', '#claveBtn'], ['metrónomo', '#click'], ['subir medio tono', '#tonoMas'], ['pausa', '#play'], ['ir al Estudio', '[data-vista="estudio"]'], ['ir al Mezclador', '[data-pagina="mezcla"]'], ['volver a Pistas', '[data-pagina="pistas"]'], ['tocar en el Estudio', '#play'], ['pausar en el Estudio', '#play'], ['volver a Ensayo', '[data-vista="ensayo"]'], ['descargar', '#descargarBtn']];
const lentos = [];
for (const [nombre, sel, i] of TOQUES) {
  await p.evaluate(() => { medido.inp = []; });
  try { await tocar(sel, i); } catch (e) { anota(false, `${nombre}: no pude tocar ${sel}`); continue; }
  if (nombre === 'abrir la canción') await p.waitForFunction(() => !$('reproductor').hidden && $('cargando').hidden);
  const [ms, que, donde] = (await p.evaluate(() => medido.inp.sort((a, b) => b[0] - a[0])[0])) || [0];
  lentos.push([ms, nombre, que, donde]);
}
lentos.sort((a, b) => b[0] - a[0]);
anota(lentos[0][0] < 200, `INP: el toque más lento tarda ${lentos[0][0]} ms · ${lentos.slice(0, 6).map(([ms, n]) => `${n} ${ms}`).join(' · ')}`);
anota((await p.evaluate(() => medido.cls)) < .1, `CLS usando la app: ${sr(await p.evaluate(() => medido.cls))}`);
await b.close(); intermedio.close(); s.cerrar();
process.exit(mal ? 1 : 0);
