// Lo común de las pruebas que abren la app con una canción: una salsa armada aquí mismo, sin tocar ningún archivo de nadie
import { servir } from './servidor.mjs';

export const espera = (ms) => new Promise((x) => setTimeout(x, ms));
export const exige = (bien, nota) => { if (!bien) throw new Error(nota); };
export const s = await servir();

// Lo que corre dentro de la página: arma una salsa de mentira, con cada golpe en un lugar conocido
export const ARMAR = () => {
  const SR = 44100, BPM = 180, PULSO = 60 / BPM;
  self.armarCancion = (seg, fino) => {
    const n = Math.round(seg * SR), pistas = {}, bajos = {}, golpes = {};
    let semilla = 7;
    const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const hacer = (nombre, f) => {
      const y = new Float32Array(2 * n);
      f(y);
      const alto = pistas[nombre] = new Int16Array(2 * n), bajo = fino ? bajos[nombre] = new Uint8Array(2 * n) : null;
      for (let i = 0; i < 2 * n; i++) { const v = Math.max(-8388608, Math.min(8388607, Math.round(y[i] * 8388607))); alto[i] = v >> 8; if (bajo) bajo[i] = v & 255; }
    };
    const pega = (y, t, largo, f, pan = 0) => { const o = Math.round(t * SR); for (let i = 0; i < largo * SR && o + i < n; i++) { const v = f(i / SR); y[2 * (o + i)] += v * (1 - pan); y[2 * (o + i) + 1] += v * (1 + pan); } };
    // Congas: un golpe por corchea menos el primer tiempo; la clave en 2-3
    hacer('conga', (y) => { golpes.conga = []; for (let k = 1; k * PULSO / 2 < seg - .3; k++) if (k % 8) { const t = k * PULSO / 2, f = k % 2 ? 210 : 330; golpes.conga.push(t); pega(y, t, .18, (s) => .32 * Math.exp(-s * 26) * Math.sin(2 * Math.PI * f * s) + .2 * Math.exp(-s * 160) * azar(), .2); } });
    hacer('campana_guiro_clave', (y) => { golpes.clave = []; for (let c = 0; c * 8 * PULSO < seg; c++) for (const e of [2, 4, 8, 11, 14]) { const t = c * 8 * PULSO + e * PULSO / 2; if (t > seg - .2) continue; golpes.clave.push(t); pega(y, t, .1, (s) => .3 * Math.exp(-s * 70) * Math.sin(2 * Math.PI * 2500 * s), -.3); } });
    hacer('bajo', (y) => { for (let k = 0; k * PULSO < seg; k++) pega(y, k * PULSO, PULSO * .9, (s) => .3 * Math.min(1, s * 200) * Math.exp(-s * 4) * Math.sin(2 * Math.PI * (k % 4 < 2 ? 65.4 : 98) * s)); });
    hacer('piano_y_teclados', (y) => { for (let k = 0; k * PULSO * 2 < seg; k++) for (const f of [261.6, 329.6, 392]) pega(y, k * PULSO * 2, PULSO * 1.8, (s) => .07 * Math.min(1, s * 300) * Math.exp(-s * 5) * (Math.sin(2 * Math.PI * f * s) + .4 * Math.sin(4 * Math.PI * f * s)), .4); });
    hacer('voz_lider', (y) => { for (let k = 0; k * 1.5 < seg - 1; k++) pega(y, k * 1.5 + .2, 1, (s) => .05 * Math.min(1, s * 20, (1 - s) * 20) * [1, 2, 3, 4, 5, 6, 7, 8].reduce((a, h) => a + Math.sin(2 * Math.PI * h * (220 * s + .3 * Math.sin(2 * Math.PI * 5.5 * s))) * (h === 3 || h === 4 ? 1 : .35), 0)); });
    const beats = Array.from({ length: Math.floor((seg - .05) / PULSO) }, (_, i) => i * PULSO);
    const analisis = { bpm: BPM, beats, downbeat_phase: 0, key: { root: 0, mode: 'maj' }, stems: Object.keys(pistas),
      chords: Array.from({ length: Math.ceil(seg / (4 * PULSO)) }, (_, i) => ({ start: i * 4 * PULSO, end: Math.min(seg, (i + 1) * 4 * PULSO), root: [0, 5, 7, 0][i % 4], quality: 'maj' })),
      sections: [{ start: 0, end: seg / 2, label: 'A', name: 'Estrofa' }, { start: seg / 2, end: seg, label: 'B', name: 'Coro' }] };
    return { n, pistas, bajos, analisis, golpes };
  };
  self.guardarCancion = async (seg, fino = true, id = 'prueba') => {
    const { n, pistas, bajos, analisis, golpes } = armarCancion(seg, fino);
    self.original = { n, golpes, pistas: Object.fromEntries(Object.entries(pistas).map(([k, v]) => [k, v.slice()])), bajos: Object.fromEntries(Object.entries(bajos).map(([k, v]) => [k, v.slice()])) };
    await bdGuardar({ id, titulo: 'Salsa de prueba', duracion: seg, modo: 'mac-rapido', creada: Date.now(), analisis, formato: FORMATO, largo: n, letra: null, fuenteLetra: 'nada', sueltas: true, flojas: [] }, pistas, bajos);
    return id;
  };
  // Baja lo que la app iba a guardar en Descargas
  self.bajadas = [];
  self.atajar = () => { guardarArchivo = (f, nombre) => { bajadas.push({ f, nombre }); }; entregarArchivo = async (f, nombre) => { bajadas.push({ f, nombre }); }; };
};

export async function abrir(nav, opciones = {}) {
  const b = await nav.launch(), ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, ...opciones });
  for (const x of ['**://lrclib.net/**', '**://huggingface.co/**', '**://*.hf.co/**', '**://cdn.jsdelivr.net/**', '**://127.0.0.1:*/**']) await ctx.route(x, (r) => r.abort());
  const p = await ctx.newPage(), errores = [];
  p.on('pageerror', (e) => errores.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|access control|due to|Preflight/i.test(m.text())) errores.push(m.text()); });
  await p.addInitScript(ARMAR);
  await p.goto(s.url);
  await p.waitForFunction(() => typeof bdGuardar === 'function' && self.crossOriginIsolated, null, { timeout: 20000 });   // la app se recarga sola una vez
  await espera(300);
  return { b, ctx, p, errores };
}
export const abrirCancion = async (p, id = 'prueba') => {
  await p.evaluate(() => cargarLista());
  // Al recargar con una canción abierta, la app ofrece volver a ella con un toque
  const volver = p.locator('#cargando .principal');
  await (await volver.isVisible() ? volver : p.locator('.cancion .principal').first()).click();
  await p.waitForFunction((i) => S.cancion && S.cancion.id === i && !$('reproductor').hidden && $('cargando').hidden, id, { timeout: 30000 });
};
