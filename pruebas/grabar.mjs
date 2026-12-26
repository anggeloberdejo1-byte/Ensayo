// Grabar con el micrófono: la toma tiene que quedar a tiempo con la canción.
//
//   node grabar.mjs
//
// Se arma un cuarto de mentira: lo que sale por los parlantes vuelve por el micrófono 83 ms después y más bajo, como en la vida real.
// La app se calibra sola, graba la clave que ella misma está tocando, y se mide a cuántos milisegundos quedó la toma de la clave original.
import { chromium } from 'playwright';
import { abrir, abrirCancion, espera, exige, s } from './salsa.mjs';

const CUARTO = () => {
  const conectar = AudioNode.prototype.connect;
  const vuelta = (c) => {
    if (c.vuelta) return c.vuelta;
    const d = c.createDelay(1), g = c.createGain(), m = c.createMediaStreamDestination();
    d.delayTime.value = .083; g.gain.value = .4;
    c.vuelta = d; c.micro = m;
    conectar.call(d, g); conectar.call(g, m);
    return d;
  };
  AudioNode.prototype.connect = function (a, ...r) {
    if (this.context instanceof AudioContext && a === this.context.destination) { conectar.call(this, vuelta(this.context)); self.cuarto = this.context; }
    return conectar.call(this, a, ...r);
  };
  navigator.mediaDevices.getUserMedia = async () => { vuelta(actx); return new MediaStream(actx.micro.stream.getAudioTracks().map((t) => t.clone())); };
};
// A cuántos milisegundos quedó la toma de la clave original, y qué tanto se le parece
const CALCE = async ([nombre, desde, hasta]) => {
  const c = S.cancion, lee = async (n) => {
    const y = new Float32Array(c.largo);
    for (let i = 0; i * 131072 < c.largo; i++) { const a = await bdHacer('pistas', 'readonly', (s) => s.get(`${c.id}:${n}:${i}`)); for (let j = 0; j < a.length / 2; j++) y[i * 131072 + j] = a[2 * j] / 32768; }
    return y;
  };
  const x = await lee('campana_guiro_clave'), y = await lee(nombre), a = Math.round(desde * 44100), b = Math.round(hasta * 44100);
  let mejor = [0, -1];
  for (let d = -4410; d <= 4410; d++) {
    let xy = 0, xx = 0, yy = 0;
    for (let i = a; i < b; i++) { const v = y[i + d] || 0; xy += x[i] * v; xx += x[i] * x[i]; yy += v * v; }
    const r = xy / Math.sqrt(xx * yy + 1e-12);
    if (r > mejor[1]) mejor = [d / 44.1, r];
  }
  return mejor;
};
const sr = (x) => x.toFixed(1).replace('.', ',').replace('-', '−');

let mal = 0;
const { b, ctx, p, errores } = await abrir(chromium, { permissions: ['microphone'] });
await ctx.addInitScript(CUARTO);
await p.reload(); await p.waitForFunction(() => typeof guardarCancion === 'function' && typeof bdGuardar === 'function'); await espera(300);
p.on('dialog', (d) => d.accept());
await p.evaluate(() => guardarCancion(24));
await abrirCancion(p);
const grabar = async (segundos) => {
  await p.evaluate(() => { aplicarVista('estudio'); aplicarPagina('pistas'); });
  const antes = await p.evaluate(() => S.pistas.length);
  await p.click('#eGrabar');
  await p.waitForFunction(() => !!E.rec, null, { timeout: 5000 });
  if (segundos) { await espera(segundos * 1000); await p.click('#eGrabar'); }
  await p.waitForFunction((n) => !E.rec && S.pistas.length === n + 1, antes, { timeout: 20000 }).catch(async () => { throw new Error(`no quedó la toma: ${await p.evaluate(() => $('avisoFlotante')?.textContent)}`); });
  return p.evaluate(() => S.pistas.at(-1).nombre);
};
const soloClave = () => p.evaluate(() => { S.pistas.forEach((q) => { q.solo = q.nombre === 'campana_guiro_clave'; }); enviarVolumenes(); });

for (const [nombre, prueba] of Object.entries({
  'Se calibra sola': async () => {
    await p.evaluate(() => $('abrirAjustes').click());
    await p.click('#calibrar');
    await p.waitForFunction(() => { const x = leerPref('latencia', null); return x && x.modo === 'calibrada'; }, null, { timeout: 12000 }).catch(async () => { throw new Error(await p.evaluate(() => $('latNota').textContent)); });
    const ms = await p.evaluate(() => leerPref('latencia').ms);
    await p.evaluate(() => $('ajustes').close());
    exige(ms >= 83 && ms < 130, `midió ${ms} ms en un cuarto de 83`);
    return `${ms} ms (83 del cuarto y lo que tarda el navegador en pasar el sonido)`;
  },
  'La toma cae a tiempo': async () => {
    await soloClave(); await p.evaluate(() => { S.conteo = 0; saltar(4); });
    const n = await grabar(8), [ms, r] = await p.evaluate(CALCE, [n, 5, 9]);
    exige(Math.abs(ms) < 2 && r > .9, `quedó a ${sr(ms)} ms (parecido ${r.toFixed(2)})`);
    return `a ${sr(ms)} ms de la original`;
  },
  'Con conteo de entrada también': async () => {
    await soloClave(); await p.evaluate(() => { S.conteo = 1; saltar(8); });
    const n = await grabar(7), [ms, r] = await p.evaluate(CALCE, [n, 9, 11.5]);
    await p.evaluate(() => { S.conteo = 0; });
    exige(Math.abs(ms) < 2 && r > .85, `quedó a ${sr(ms)} ms (parecido ${r.toFixed(2)})`);
    return `a ${sr(ms)} ms`;
  },
  'Dentro de un loop se detiene sola al final': async () => {
    await soloClave(); await p.evaluate(() => { S.loop = { a: alCompas(8), b: alCompas(12) }; S.loopOn = true; enviarLoop(); saltar(S.loop.a); });
    const [a, f] = await p.evaluate(() => [S.loop.a, S.loop.b]);
    const n = await grabar(0), [ms, r] = await p.evaluate(CALCE, [n, a + .2, f - .2]);
    const v = await p.evaluate(() => [S.loopOn, S.sonando]);
    await p.evaluate(() => { S.loopOn = false; enviarLoop(); });
    exige(Math.abs(ms) < 2 && r > .9, `quedó a ${sr(ms)} ms (parecido ${r.toFixed(2)})`);
    exige(v[0] && !v[1], `después de grabar: loop ${v[0]}, sonando ${v[1]}`);
    return `a ${sr(ms)} ms`;
  },
  'Las tomas siguen ahí al volver a abrir, y salen en la mezcla': async () => {
    await p.reload(); await p.waitForFunction(() => typeof bdGuardar === 'function' && typeof atajar === 'function'); await espera(300);
    await abrirCancion(p);
    const v = await p.evaluate(async () => {
      S.pistas.forEach((q) => { q.solo = q.nombre === 'toma1'; q.mute = false; }); enviarVolumenes();
      atajar(); D.formato = 'wav'; E.expRango = 'cancion'; E.expClick = 'no'; await exportarMezcla();
      const x = await actx.decodeAudioData(await bajadas.at(-1).f.arrayBuffer()), y = x.getChannelData(0);
      let pico = 0; for (let i = 5 * 44100; i < 9 * 44100; i++) pico = Math.max(pico, Math.abs(y[i]));
      return { tomas: S.pistas.filter((q) => /^toma/.test(q.nombre)).length, pico };
    });
    exige(v.tomas === 3 && v.pico > .02, JSON.stringify(v));
    return `${v.tomas} tomas`;
  },
  'Borrar una toma la quita de verdad': async () => {
    await p.evaluate(() => eliminarToma('toma2'));
    await p.waitForFunction(() => S.pistas.length === 7 && $('cargando').hidden, null, { timeout: 10000 });
    const v = await p.evaluate(async () => ({ claves: (await bdHacer('pistas', 'readonly', (s) => s.getAllKeys())).filter((k) => /:toma2:/.test(k)).length, quedan: S.pistas.map((q) => q.nombre).filter((n) => /^toma/.test(n)).join() }));
    exige(!v.claves && v.quedan === 'toma1,toma3', JSON.stringify(v));
    return '';
  },
  'Consola sin errores': async () => { exige(!errores.length, errores.join(' | ')); return ''; },
})) {
  if (process.env.SOLO && !nombre.includes(process.env.SOLO) && nombre !== 'Se calibra sola') continue;
  try { const nota = await prueba(); console.log(`✔ ${nombre}${nota ? `: ${nota}` : ''}`); } catch (e) { mal++; console.log(`✘ ${nombre}: ${e.message}`); }
}
await b.close(); s.cerrar();
process.exit(mal ? 1 : 0);
