// El reproductor de punta a punta, con una canción armada aquí mismo, en Chrome y en Safari (WebKit).
//
//   node reproductor.mjs                 todo
//   SOLO=ZIP NAV=webkit node reproductor.mjs    solo las pruebas que digan «ZIP», y solo en Safari
//
// Guardado por tramos, canciones de versiones anteriores, tempo, tono, loop, conteo, clave, mezcla y descargas.
import { chromium, webkit, devices } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { abrir, abrirCancion, espera, exige, s } from './salsa.mjs';

const capturas = process.env.CAPTURAS;

// WAV de 16 o 24 bits → números de −1 a 1, izquierda y derecha
function leerWav(b) {
  exige(b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WAVE', 'no es un WAV');
  const bits = b.readUInt16LE(34), bytes = b.readUInt32LE(40), n = bytes / (bits / 4);
  exige(b.length === 44 + bytes, `el WAV dice ${bytes} bytes y trae ${b.length - 44}`);
  const L = new Float64Array(n), R = new Float64Array(n), paso = bits / 8, tope = 2 ** (bits - 1);
  for (let i = 0; i < n; i++) { L[i] = b.readIntLE(44 + 2 * i * paso, paso) / tope; R[i] = b.readIntLE(44 + (2 * i + 1) * paso, paso) / tope; }
  return { bits, sr: b.readUInt32LE(24), n, L, R };
}
const traer = async (p, k = -1) => {
  const b64 = await p.evaluate(async (k) => { const u = new Uint8Array(await bajadas.at(k).f.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 32766) t += btoa(String.fromCharCode(...u.subarray(i, i + 32766))); return t; }, k);
  return Buffer.from(b64, 'base64');
};
const nombres = (p) => p.evaluate(() => bajadas.map((x) => x.nombre));
const suma = (p) => p.evaluate(() => { const { n, pistas, bajos } = original, y = new Float64Array(2 * n); for (const k in pistas) for (let i = 0; i < 2 * n; i++) y[i] += (pistas[k][i] * 256 + (bajos[k] ? bajos[k][i] : 0)) / 8388608; let t = ''; const u = new Uint8Array(new Float32Array(y).buffer); for (let i = 0; i < u.length; i += 32766) t += btoa(String.fromCharCode(...u.subarray(i, i + 32766))); return t; })
  .then((x) => { const b = Buffer.from(x, 'base64'); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); });
const dB = (x) => 10 * Math.log10(x + 1e-20);
// Diferencia entre lo que salió y lo que debía salir, en dB
function nulo(w, y, corre = 0) {
  let e = 0, x = 0;
  for (let i = 0; i < Math.min(w.n, y.length / 2) - Math.abs(corre); i++) for (const [d, c] of [[w.L, 0], [w.R, 1]]) { const v = y[2 * i + c], z = d[i + corre] - v; e += z * z; x += v * v; }
  return dB(e / x);
}
// Dónde ataca cada golpe, buscando cerca de donde debería
function ataque(w, t, sr = 44100, margen = .03) {
  const g = 32, a = Math.max(8, Math.floor((t - margen) * sr / g)), b = Math.floor((t + margen) * sr / g), e = (k) => { let v = 0; for (let i = k * g; i < (k + 1) * g; i++) { const d = w.L[i] - w.L[i - 1]; v += d * d; } return Math.log10(v + 1e-9); };
  let mejor = -9, donde = 0;
  for (let k = a; k < b; k++) { const sube = e(k) - (e(k - 2) + e(k - 3) + e(k - 4)) / 3; if (sube > mejor) { mejor = sube; donde = k * g / sr; } }
  return { t: donde, sube: mejor };
}
const mediana = (x) => [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)];

const PRUEBAS = {
  'Guarda por tramos y devuelve cada pista idéntica, en WAV de 24 bits': async ({ p }) => {
    await p.evaluate(() => guardarCancion(20));
    await abrirCancion(p);
    await p.evaluate(() => atajar());
    await p.click('#descargarBtn');
    await p.waitForFunction(() => /24/.test($('desBits').textContent));
    await p.click('#desFormatos [data-formato="wav"]');
    await p.click('#desTodas');                      // quitar todas
    await p.locator('#desLista input').nth(0).check();
    if (capturas) await p.screenshot({ path: path.join(capturas, `descargar-${p._nombre}.png`) });
    await p.click('#desIr');
    await p.waitForFunction(() => bajadas.length === 1, null, { timeout: 30000 });
    const w = leerWav(await traer(p)), nombre = (await nombres(p))[0];
    exige(w.bits === 24 && w.sr === 44100, `salió de ${w.bits} bits y ${w.sr} Hz`);
    const mal = await p.evaluate(async () => { const n = S.pistas[0].nombre, u = new Uint8Array(await bajadas[0].f.arrayBuffer()), a = original.pistas[n], b = original.bajos[n]; let mal = u.length === 44 + a.length * 3 ? 0 : 1; for (let i = 0; i < a.length; i++) if (u[44 + 3 * i] !== b[i] || (u[45 + 3 * i] | (u[46 + 3 * i] << 24 >> 16)) !== a[i]) mal++; return mal; });
    exige(!mal, `${mal} muestras cambiaron`);
    exige(/^Salsa de prueba - .+\.wav$/.test(nombre), `el archivo se llama «${nombre}»`);
  },
  'ZIP con todas las pistas, alineadas y con su nombre': async ({ p }) => {
    await p.evaluate(() => guardarCancion(15));
    await abrirCancion(p);
    await p.evaluate(() => atajar());
    await p.click('#descargarBtn');
    await p.click('#desFormatos [data-formato="wav"]');
    await p.click('#desEntrega [data-zip="si"]');
    await p.click('#desIr');
    await p.waitForFunction(() => bajadas.length === 1, null, { timeout: 30000 });
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-')), z = path.join(d, 'x.zip');
    fs.writeFileSync(z, await traer(p));
    execFileSync('/usr/bin/unzip', ['-tq', z]);
    execFileSync('/usr/bin/unzip', ['-q', z, '-d', d]);
    const carpeta = fs.readdirSync(d).find((x) => x !== 'x.zip'), todo = fs.readdirSync(path.join(d, carpeta)).sort(), dentro = todo.filter((x) => x !== 'ensayo.json');
    exige(carpeta === 'Salsa de prueba - 180 BPM' && todo.length === 6 && dentro.length === 5 && dentro[0].startsWith('01 Voz líder'), `${carpeta}: ${todo}`);
    const w = dentro.map((x) => leerWav(fs.readFileSync(path.join(d, carpeta, x)))), y = await suma(p);
    const junto = { n: w[0].n, L: new Float64Array(w[0].n), R: new Float64Array(w[0].n) };
    for (const x of w) { exige(x.n === w[0].n && x.bits === 24, 'no duran lo mismo'); for (let i = 0; i < x.n; i++) { junto.L[i] += x.L[i]; junto.R[i] += x.R[i]; } }
    exige(nulo(junto, y) < -110, `sumadas no dan la canción: ${nulo(junto, y).toFixed(0)} dB`);
    fs.rmSync(d, { recursive: true, force: true });
  },
  'MP3 de 320 que arranca en el mismo instante que el WAV': async ({ p }) => {
    await p.evaluate(() => guardarCancion(12));
    await abrirCancion(p);
    await p.evaluate(() => atajar());
    await p.click('#descargarBtn');
    await p.click('#desFormatos [data-formato="mp3"]');
    await p.click('#desTodas');
    await p.locator('#desLista input').nth(3).check();
    await p.click('#desIr');
    await p.waitForFunction(() => bajadas.length === 1, null, { timeout: 30000 });
    const r = await p.evaluate(async () => {
      const f = bajadas[0].f, x = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(await f.arrayBuffer()), n = S.pistas[3].nombre, a = original.pistas[n], L = x.getChannelData(0);
      let mejor = -1, corre = 0;
      for (let d = -1400; d <= 1400; d++) { let s = 0; for (let i = 60000; i < 160000; i += 3) s += L[i + d] * a[2 * i]; if (s > mejor) { mejor = s; corre = d; } }
      return { corre, largo: x.length, n: a.length / 2, tipo: f.type, kb: f.size / 1000 / (a.length / 2 / 44100) * 8, nombre: n };
    });
    console.log(`      ${r.nombre}: corrido ${r.corre} muestras · ${r.largo - r.n} de más · ${r.kb.toFixed(0)} kbps`);
    exige(Math.abs(r.corre) <= 1 && Math.abs(r.kb - 320) < 6, 'no quedó alineado');
  },
  'La mezcla exportada es idéntica a la suma de las pistas': async ({ p }) => {
    await p.evaluate(() => guardarCancion(20));
    await abrirCancion(p);
    await p.evaluate(() => { atajar(); D.formato = 'wav'; abrirExportar(); });
    await p.click('#expIr');
    await p.waitForFunction(() => bajadas.length === 1 && !E.exportando, null, { timeout: 60000 });
    const w = leerWav(await traer(p)), y = await suma(p), n = Math.min(w.n, y.length / 2);
    let xy = 0, yy = 0; for (let i = 0; i < n; i++) { xy += w.L[i] * y[2 * i] + w.R[i] * y[2 * i + 1]; yy += y[2 * i] ** 2 + y[2 * i + 1] ** 2; }
    const g = xy / yy; for (let i = 0; i < y.length; i++) y[i] *= g;   // si la mezcla pasaba de 0 dB, se bajó un poco
    const z = nulo(w, y);
    console.log(`      volumen ${dB(g * g).toFixed(2)} dB · diferencia: ${z.toFixed(0)} dB · «${(await nombres(p))[0]}»`);
    exige(z < -110, 'cambió el sonido');
  },
  'Al 75 % cada golpe cae en su sitio y dura lo que debe': async ({ p }) => {
    await p.evaluate(() => guardarCancion(24));
    await abrirCancion(p);
    await p.evaluate(() => { atajar(); D.formato = 'wav'; S.tempo = .75; enviarVelocidad(); S.pistas.forEach((x) => { x.mute = x.nombre !== 'campana_guiro_clave'; }); enviarVolumenes(); abrirExportar(); });
    await p.click('#expIr');
    await p.waitForFunction(() => bajadas.length === 1 && !E.exportando, null, { timeout: 60000 });
    const w = leerWav(await traer(p)), golpes = await p.evaluate(() => original.golpes.clave), corre = golpes.map((t) => { const a = ataque(w, t / .75); return a.sube > 1 ? (a.t - t / .75) * 1000 : NaN; });
    const buenos = corre.filter((x) => Math.abs(x) < 3).length;
    console.log(`      ${buenos} de ${golpes.length} golpes a menos de 3 ms · mediana ${mediana(corre.filter((x) => !isNaN(x))).toFixed(1)} ms · dura ${(w.n / 44100).toFixed(1)} s`);
    exige(buenos >= golpes.length * .95, 'hay golpes corridos');
    exige(Math.abs(w.n / 44100 - (24 / .75 + 2.5)) < .1, 'no dura lo que debe');
  },
  'Subir dos semitonos mueve el piano y no la conga': async ({ p }) => {
    await p.evaluate(() => guardarCancion(16));
    await abrirCancion(p);
    const pico = async (nombre, hz) => {
      await p.evaluate((nombre) => { bajadas.length = 0; atajar(); D.formato = 'wav'; S.tempo = 1; S.semis = 2; enviarVelocidad(); S.pistas.forEach((x) => { x.mute = x.nombre !== nombre; }); enviarVolumenes(); abrirExportar(); }, nombre);
      await p.click('#expIr');
      await p.waitForFunction(() => bajadas.length === 1 && !E.exportando, null, { timeout: 60000 });
      await p.evaluate(() => $('dialogoExportar').close());
      const w = leerWav(await traer(p)), n = 262144, o = 88200;
      const fuerza = (f) => { let a = 0, b = 0; for (let i = 0; i < n; i++) { const v = w.L[o + i] * (.5 - .5 * Math.cos(2 * Math.PI * i / n)); a += v * Math.cos(2 * Math.PI * f * i / 44100); b += v * Math.sin(2 * Math.PI * f * i / 44100); } return a * a + b * b; };
      return dB(fuerza(hz * 2 ** (2 / 12)) / fuerza(hz));
    };
    const piano = await pico('piano_y_teclados', 392), conga = await pico('conga', 330);
    console.log(`      piano: ${piano.toFixed(0)} dB a favor del tono nuevo · conga: ${conga.toFixed(0)} dB`);
    exige(piano > 15 && conga < -15, 'el tono no quedó donde debía');
  },
  'Toca, salta, pausa y repite un loop pegado al compás': async ({ p, errores }) => {
    await p.evaluate(() => guardarCancion(30));
    await abrirCancion(p);
    await p.click('#play');
    await p.waitForFunction(() => S.tiempo > .6, null, { timeout: 8000 });
    exige(await p.evaluate(() => mezcla.canales.every((c) => { const d = new Float32Array(1024); c.med.getFloatTimeDomainData(d); return d.some((v) => Math.abs(v) > 1e-5); }) || mezcla.canales.filter((c) => { const d = new Float32Array(1024); c.med.getFloatTimeDomainData(d); return d.some((v) => Math.abs(v) > 1e-5); }).length >= 2), 'no suena');
    await p.keyboard.press('ArrowRight');
    await p.waitForFunction(() => S.tiempo > 5.5);
    await p.keyboard.press('a');                    // el loop empieza aquí
    await espera(1500);
    await p.keyboard.press('b');
    const l = await p.evaluate(() => ({ ...S.loop, on: S.loopOn, compas: compas() }));
    exige(l.on && Math.abs((l.a / l.compas) % 1) < 1e-6 && Math.abs((l.b / l.compas) - Math.round(l.b / l.compas)) < 1e-6, `el loop no cayó en el compás: ${JSON.stringify(l)}`);
    const t = [];
    for (let i = 0; i < 40; i++) { t.push(await p.evaluate(() => S.tiempo)); await espera(100); }
    exige(t.filter((x, i) => i > 3 && x < t[i - 1] - .3).length >= 2 && Math.max(...t.slice(3)) <= l.b + .1, `no repitió: ${t.map((x) => x.toFixed(1))}`);
    await p.keyboard.press('Space');
    await espera(200);
    const a = await p.evaluate(() => S.tiempo); await espera(300);
    exige(a === await p.evaluate(() => S.tiempo) && !await p.evaluate(() => S.sonando), 'no se detuvo');
    // Arrastrar sobre la onda: también se pega al compás
    const r = await p.locator('#pistas .onda').first().boundingBox();
    await p.mouse.move(r.x + r.width * .31, r.y + 20); await p.mouse.down(); await p.mouse.move(r.x + r.width * .62, r.y + 22, { steps: 6 }); await p.mouse.up();
    const m = await p.evaluate(() => ({ ...S.loop, c: compas() }));
    exige(Math.abs(m.a / m.c - Math.round(m.a / m.c)) < 1e-6 && Math.abs(m.b / m.c - Math.round(m.b / m.c)) < 1e-6 && m.b - m.a > 5, `arrastrado: ${JSON.stringify(m)}`);
    exige(!errores.length, errores.join(' | '));
  },
  'Conteo de entrada: cuenta un compás y entra en su punto': async ({ p }) => {
    await p.evaluate(() => guardarCancion(20));
    await abrirCancion(p);
    await p.click('#conteo [data-conteo="1"]');
    await p.click('#play');
    const v = [];
    for (let i = 0; i < 30; i++) { v.push(await p.evaluate(() => [S.faltan, +S.tiempo.toFixed(2), $('actual').textContent])); await espera(60); }
    const cuenta = v.map((x) => x[0]).filter((x, i, l) => i && x !== l[i - 1]);
    exige(cuenta.slice(-5).join() === '4,3,2,1,0', `contó ${cuenta}`);
    exige(v.filter((x) => x[0]).every((x) => x[1] === 0) && v.at(-1)[1] > .1, 'el cursor no esperó');
    await p.click('#play');
    await p.click('#conteo [data-conteo="0"]');
  },
  'Clave 2-3 y 3-2 con los cinco golpes en su lugar': async ({ p }) => {
    await p.evaluate(() => guardarCancion(20));
    await abrirCancion(p);
    await p.click('#claveBtn');
    const corcheas = () => p.evaluate(() => golpesDeClave().filter((x) => x > -.001 && x < 8 * 60 / S.a.bpm - .001).map((x) => Math.round(x / (30 / S.a.bpm))));
    exige((await corcheas()).join() === '2,4,8,11,14', `2-3 cae en ${await corcheas()}`);
    await p.click('#claveLado [data-lado="3-2"]');
    exige((await corcheas()).join() === '0,3,6,10,12', `3-2 cae en ${await corcheas()}`);
    await p.click('#claveTipo [data-tipo="rumba"]');
    exige((await corcheas()).join() === '0,3,7,10,12', `rumba 3-2 cae en ${await corcheas()}`);
    exige(await p.evaluate(async () => { const c = await bdCancion('prueba'); return c.clave.tipo === 'rumba' && c.clave.lado === '3-2'; }), 'no quedó guardada');
    // Y suena en la mezcla exportada, sola
    await p.evaluate(() => { atajar(); D.formato = 'wav'; S.pistas.forEach((x) => { x.mute = true; }); enviarVolumenes(); abrirExportar(); });
    await p.click('#expClick [data-click="clave"]');
    await p.click('#expIr');
    await p.waitForFunction(() => bajadas.length === 1 && !E.exportando, null, { timeout: 60000 });
    const w = leerWav(await traer(p)), donde = [0, 3, 7, 10, 12].map((e) => 8 * 60 / 180 + e * 30 / 180), corre = donde.map((t) => (ataque(w, t).t - t) * 1000);
    exige(corre.every((x) => Math.abs(x) < 2), `en el archivo cae corrida: ${corre.map((x) => x.toFixed(1))} ms`);
  },
  'Una canción de la versión anterior se abre, suena igual y no pierde nada': async ({ p }) => {
    // Como las guardaba la v24: todas las pistas juntas bajo el id, y las tomas aparte
    await p.evaluate(async () => {
      const { n, pistas, analisis } = armarCancion(18, false);
      self.original = { n, pistas: Object.fromEntries(Object.entries(pistas).map(([k, v]) => [k, v.slice()])), bajos: {} };
      analisis.peaks = Object.fromEntries(Object.keys(pistas).map((k) => [k, Array(1500).fill(50)]));
      const { conga, ...otras } = pistas;
      await bdHacer('pistas', 'readwrite', (s) => { s.put({ ...otras, conga }, 'vieja'); return s.put(pistas.bajo.slice(), 'vieja:toma1'); });
      analisis.peaks.toma1 = Array(1500).fill(50);
      await bdHacer('canciones', 'readwrite', (s) => s.put({ id: 'vieja', titulo: 'De antes', duracion: 18, modo: 'salsa', creada: Date.now(), analisis, fuenteLetra: 'nada', tomas: [{ nombre: 'toma1', numero: 1 }] }));
    });
    await abrirCancion(p, 'vieja');
    const v = await p.evaluate(async () => {
      const c = await bdCancion('vieja'), claves = await bdHacer('pistas', 'readonly', (s) => s.getAllKeys());
      let mal = 0;
      for (const n of [...c.analisis.stems, 'toma1']) {
        const m = await almacen('mono', { id: 'vieja', nombres: [n], largo: c.largo }), a = original.pistas[n === 'toma1' ? 'bajo' : n];
        for (let i = 0; i < m.length; i++) if (Math.abs(m[i] - (a[2 * i] + a[2 * i + 1]) / 65536) > 1e-6) mal++;
      }
      return { formato: c.formato, viejas: c.viejas, quedan: claves.filter((k) => k === 'vieja' || k.split(':').length === 2 && k !== 'vieja:#'), mal, pistas: S.pistas.map((x) => x.nombre), toma: t('toma1') };
    });
    exige(v.formato === 2 && !v.viejas && !v.quedan.length, `quedó a medias: ${JSON.stringify(v)}`);
    exige(!v.mal && v.pistas.length === 6 && v.toma === 'Toma 1', `se perdió algo: ${JSON.stringify(v)}`);
  },
  'Borrar todo no deja canciones, pistas, modelos ni ajustes, y no toca lo de las otras apps': async ({ p }) => {
    await p.evaluate(async () => {
      await guardarCancion(4); await cargarLista(); guardarPref('tema', 'noche');
      const pon = async (caja, url) => (await caches.open(caja)).put(url, new Response('1')), raiz = await navigator.storage.getDirectory(), hf = 'https://huggingface.co/';
      const archivo = async (carpeta, nombre) => (await raiz.getDirectoryHandle(carpeta, { create: true })).getFileHandle(nombre, { create: true });
      await pon('ensayo-modelos', '/x');
      for (const m of ['onnx-community/whisper-base_timestamped', 'onnx-community/whisper-small_timestamped', 'Xenova/opus-mt-es-en', 'Xenova/opus-mt-en-es']) await pon('transformers-cache', `${hf}${m}/resolve/main/config.json`);
      await archivo('descargas', '1');
      // Lo de las otras apps, que viven en la misma dirección
      await pon('estudio-v11', '/y'); await pon('transformers-cache', `${hf}otra/cosa/resolve/main/config.json`);
      await archivo('estudio', 'toma1');
      localStorage.setItem('estudio:tema', '"noche"'); localStorage.setItem('idioma', 'en');
    });
    p.on('dialog', (d) => d.accept());
    await p.evaluate(() => { document.querySelector('.pie [data-abre="dialogoPrivacidad"]').click(); });
    await Promise.all([p.waitForNavigation(), p.click('#borrarTodo')]);
    await p.waitForFunction(() => typeof bdHacer === 'function');
    await espera(500);
    const v = await p.evaluate(async () => {
      const claves = async (d) => { const r = []; for await (const k of d.keys()) r.push(k); return r.sort(); }, raiz = await navigator.storage.getDirectory();
      return { canciones: (await bdTodas()).length, pistas: await bdHacer('pistas', 'readonly', (s) => s.count()), tema: document.documentElement.style.getPropertyValue('--bg'),
        cajas: (await caches.keys()).filter((k) => !/^ensayo-v\d/.test(k)).sort(), modelos: (await (await caches.open('transformers-cache')).keys()).map((r) => new URL(r.url).pathname),
        disco: await claves(raiz), toma: await claves(await raiz.getDirectoryHandle('estudio', { create: true })), ajustes: [localStorage['estudio:tema'], localStorage.idioma] };
    });
    exige(!v.canciones && !v.pistas && v.tema === '#f7f0e2', `quedó algo de Ensayo: ${JSON.stringify(v)}`);
    exige(v.cajas.join() === 'estudio-v11,transformers-cache' && v.modelos.join() === '/otra/cosa/resolve/main/config.json' && v.disco.join() === 'estudio' && v.toma.join() === 'toma1' && v.ajustes.join() === '"noche",en', `los cachés, el disco o los ajustes no quedaron como debían: ${JSON.stringify(v)}`);
  },
  'Las 12 paletas: cada instrumento se distingue del fondo (3 a 1 o más)': async ({ p }) => {
    await p.evaluate(() => guardarCancion(6));
    await abrirCancion(p);
    const malos = await p.evaluate(() => {
      const luz = (c) => { const [r, g, b] = c.map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
      const contra = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); }, r = [];
      for (const k in TEMAS) { aplicarTema(k); const s = hexRgb(cssVar('--surface')); for (const n in PISTAS) { const c = colorPista(n).match(/\d+/g).map(Number), v = contra(c, s.map((x, i) => x * .87 + c[i] * .13)); if (v < 3) r.push(`${k} ${n} ${v.toFixed(1)}`); const e = contra(colorPistaEstudio(n), E.col.panel); if (e < 3) r.push(`estudio ${k} ${n} ${e.toFixed(1)}`); } }
      aplicarTema('calido');
      return r;
    });
    exige(!malos.length, malos.slice(0, 12).join(' · ') + ` (${malos.length})`);
  },
};

let mal = 0;
for (const [nav, nombreNav] of [[chromium, 'chrome'], [webkit, 'safari']]) {
  if (process.env.NAV && !nombreNav.includes(process.env.NAV) && !(process.env.NAV === 'webkit' && nombreNav === 'safari')) continue;
  console.log(nombreNav);
  for (const [nombre, prueba] of Object.entries(PRUEBAS)) {
    if (process.env.SOLO && !nombre.includes(process.env.SOLO)) continue;
    const x = await abrir(nav);
    x.p._nombre = nombreNav;
    try { await prueba(x); exige(!x.errores.length, `errores en la consola: ${x.errores.join(' | ')}`); console.log(`  ✔ ${nombre}`); } catch (e) { mal++; console.log(`  ✘ ${nombre}: ${e.message.slice(0, 900)}`); if (x.errores.length) console.log('     ', x.errores.join(' | ').slice(0, 600)); }
    await x.b.close();
  }
}
s.cerrar();
process.exit(mal ? 1 : 0);
