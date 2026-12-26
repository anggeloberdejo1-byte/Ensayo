// Todo se puede hacer sin mouse: Tab llega a cada control, se ve dónde estás, y el espacio siempre es tocar o pausar.
//
//   node teclado.mjs        en Chrome y en Safari (ahí se avanza con Opción+Tab, como viene de fábrica en la Mac)
import { chromium, webkit } from 'playwright';
import { abrir, abrirCancion, espera, exige, s } from './salsa.mjs';

// Los controles que se ven en la pantalla o en el diálogo que está abierto
const HAY = () => {
  const raiz = document.querySelector('dialog[open]') || document, ve = (e) => { const c = e.getBoundingClientRect(), q = getComputedStyle(e); return c.width && c.height && q.visibility !== 'hidden' && !e.closest('[hidden]') && !e.closest('[inert]') && !e.disabled && e.tabIndex >= 0; };
  let n = 0;
  return [...raiz.querySelectorAll('button, a[href], input, select, textarea, summary, [tabindex], [role=slider], [role=button]')].filter((e) => {
    // De un grupo de opciones, el Tab entra a una sola: las demás van con las flechas
    if (!ve(e) || (e.type === 'radio' && !e.checked)) return false;
    const d = e.closest('details'); return !(d && !d.open && !e.matches('summary'));
  }).map((e) => { e.dataset.pasada = ++n; const c = getComputedStyle(e); e.dataset.antes = `${c.outlineStyle}${c.outlineWidth}|${c.boxShadow}`; return [n, `${e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + (e.className.baseVal ?? e.className)}`.trim(), e.getAttribute('aria-label') || e.textContent.trim().slice(0, 30)]; });
};
const DONDE = () => {
  const e = document.activeElement;
  if (!e || e === document.body) return null;
  // El anillo puede estar en el control, en lo que lo rodea o en lo que lo acompaña (el botón de subir va detrás del campo)
  const anillo = (x) => { const c = getComputedStyle(x); return (c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0) || (x === e && c.boxShadow !== 'none' && !(e.dataset.antes || '').endsWith('|' + c.boxShadow)); };
  let se = anillo(e);
  for (let x = e, k = 0; !se && x && k < 3; k++, x = x.parentElement) se = [...(x.parentElement ? x.parentElement.children : [])].some(anillo) || anillo(x);
  if (!se && e.matches('.e-fader')) se = getComputedStyle(e.querySelector('.e-fader-perilla')).boxShadow.includes('0px 0px 0px 2px');
  const c = e.getBoundingClientRect();
  return { n: +e.dataset.pasada || 0, se, dentro: c.bottom > 0 && c.top < innerHeight, que: `${e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + (e.className.baseVal ?? e.className)}` };
};
const recorrer = async (p, tecla, nombre) => {
  const hay = await p.evaluate(HAY), vistos = new Map();
  await p.evaluate(() => { document.activeElement && document.activeElement.blur(); });
  for (let i = 0; i < hay.length * 2 + 12; i++) {
    await p.keyboard.press(tecla);
    let d = await p.evaluate(DONDE);
    if (d && d.n && !d.se) { await espera(220); d = await p.evaluate(DONDE); }   // hay anillos que aparecen de a poco
    if (d && d.n) { if (vistos.has(d.n) && vistos.size >= hay.length) break; vistos.set(d.n, d); }
  }
  const faltan = hay.filter(([n]) => !vistos.has(n)).map(([, x, t]) => `${x} «${t}»`), ciegos = [...vistos.values()].filter((d) => !d.se).map((d) => d.que), fuera = [...vistos.values()].filter((d) => !d.dentro).map((d) => d.que);
  return { nombre, total: hay.length, faltan, ciegos: [...new Set(ciegos)], fuera: [...new Set(fuera)] };
};

let mal = 0;
const anota = (bien, texto) => { if (!bien) mal++; console.log(`  ${bien ? '✔' : '✘'} ${texto}`); };
for (const [nombre, nav, tecla] of [['chrome', chromium, 'Tab'], ['safari', webkit, 'Alt+Tab']]) {
  if (process.env.NAV && process.env.NAV !== nombre) continue;
  console.log(nombre);
  const { b, p, errores } = await abrir(nav);
  await p.evaluate(() => guardarCancion(16, false));
  await p.evaluate(() => cargarLista());
  // Sin canción abierta no hay qué tocar: el espacio no aprieta nada, y al escribir se escribe
  const quieto = [];
  await p.locator('#abrirAjustes').click(); await espera(200);
  await p.locator('#cerrarAjustes').focus(); await p.keyboard.press('Space'); await espera(200);
  if (!(await p.evaluate(() => $('ajustes').open))) quieto.push('cerró Ajustes');
  await p.evaluate(() => $('ajustes').close()); await p.locator('#abrirAjustes').focus(); await p.keyboard.press('Space'); await espera(200);
  if (await p.evaluate(() => $('ajustes').open)) quieto.push('volvió a abrir Ajustes');
  await p.evaluate(() => { $('ajustes').close(); document.querySelector('.cancion .principal').focus(); }); await p.keyboard.press('Space'); await espera(500);
  if (await p.evaluate(() => !$('reproductor').hidden || !$('cargando').hidden)) quieto.push('abrió la canción');
  if (await p.evaluate(() => S.sonando)) quieto.push('puso a sonar algo');
  anota(!quieto.length, `Sin canción, el espacio no aprieta nada${quieto.length ? `: ${quieto.join(', ')}` : ''}`);
  const PASOS = [
    ['Biblioteca', async () => {}],
    ['Ajustes', () => p.evaluate(() => $('abrirAjustes').click())],
    ['Privacidad', () => p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelector('.pie [data-abre="dialogoPrivacidad"]').click(); })],
    ['Ensayo', async () => { await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await abrirCancion(p); await p.evaluate(() => { aplicarVista('ensayo'); document.querySelectorAll('#practica details').forEach((d) => { d.open = true; }); }); }],
    ['Descargar', () => p.evaluate(() => abrirDescargar())],
    ['Estudio', () => p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); aplicarVista('estudio'); aplicarPagina('pistas'); })],
    ['Mezclador', () => p.evaluate(() => aplicarPagina('mezcla'))],
    ['Exportar', () => p.evaluate(() => $('eExportar').click())],
  ];
  for (const [que, ir] of PASOS) {
    await ir(); await espera(400);
    const r = await recorrer(p, tecla, que);
    anota(!r.faltan.length && !r.ciegos.length && !r.fuera.length, `${que}: ${r.total} controles${r.faltan.length ? `\n      Tab no llega a: ${r.faltan.join(', ')}` : ''}${r.ciegos.length ? `\n      no se ve el foco en: ${r.ciegos.join(', ')}` : ''}${r.fuera.length ? `\n      queda fuera de la vista: ${r.fuera.join(', ')}` : ''}`);
  }
  await p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); aplicarVista('ensayo'); });
  // El espacio nunca repite el último botón: siempre toca o pausa
  const espacio = [];
  for (const sel of ['#play', '.pista .chip.mute', '.pista .chip.solo', '#loopBtn', '#click', '#claveBtn', '#tonoMas', '[data-vista="estudio"]', '#tempo', '.pista input[type=range]']) {
    if (!(await p.locator(sel).count())) { espacio.push(`no está ${sel}`); continue; }
    const v = await p.evaluate(async (x) => {
      const e = document.querySelector(x); e.focus();
      return { sonaba: S.sonando, estado: JSON.stringify([S.pistas.map((q) => [q.mute, q.solo]), S.loopOn, S.tono, $('estudio').hidden]) };
    }, sel);
    await p.keyboard.press('Space'); await espera(250);
    const w = await p.evaluate(() => ({ sonaba: S.sonando, estado: JSON.stringify([S.pistas.map((q) => [q.mute, q.solo]), S.loopOn, S.tono, $('estudio').hidden]) }));
    if (w.sonaba === v.sonaba || w.estado !== v.estado) espacio.push(`${sel}: ${w.sonaba === v.sonaba ? 'no tocó ni pausó' : 'además movió algo'}`);
  }
  // También con una ventana abierta, y en una casilla no la cambia (eso lo hace Enter)
  const sonando = () => p.evaluate(() => S.sonando), casilla = () => p.evaluate(() => document.querySelector('#dialogoDescargar input[type=checkbox]').checked);
  await p.evaluate(() => $('abrirAjustes').click()); await p.locator('#cerrarAjustes').focus();
  let antes = await sonando(); await p.keyboard.press('Space'); await espera(250);
  if (await sonando() === antes || !(await p.evaluate(() => $('ajustes').open))) espacio.push('con Ajustes abierto');
  await p.evaluate(() => { $('ajustes').close(); abrirDescargar(); document.querySelector('#dialogoDescargar input[type=checkbox]').focus(); });
  antes = await sonando(); const marcada = await casilla(); await p.keyboard.press('Space'); await espera(250);
  if (await sonando() === antes || await casilla() !== marcada) espacio.push('en una casilla');
  await p.keyboard.press('Enter'); await espera(100);
  if (await casilla() === marcada) espacio.push('Enter no marca la casilla');
  await p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); });
  anota(!espacio.length, `El espacio siempre toca o pausa${espacio.length ? `\n      ${espacio.join('\n      ')}` : ''}`);
  await p.evaluate(() => { if (S.sonando) tocarPausar(); });
  // Los atajos
  const atajo = async (tecla2, lee) => { const antes = await p.evaluate(lee); await p.keyboard.press(tecla2); await espera(150); return [antes, await p.evaluate(lee)]; };
  await p.evaluate(() => { document.activeElement.blur(); saltar(6); });
  const malos = [], prueba = async (n, t2, lee, ok) => { const [x, y] = await atajo(t2, lee); if (!ok(x, y)) malos.push(`${n} (${t2}): ${JSON.stringify(x)} → ${JSON.stringify(y)}`); };
  await prueba('atrás 5 s', 'ArrowLeft', () => S.tiempo, (x, y) => Math.abs(y - x + 5) < .1);
  await prueba('adelante 5 s', 'ArrowRight', () => S.tiempo, (x, y) => Math.abs(y - x - 5) < .1);
  await prueba('orilla A', 'a', () => S.loop && S.loop.a, (x, y) => y !== x && y != null);
  await p.evaluate(() => saltar(10));
  await prueba('orilla B', 'b', () => S.loop && S.loop.b, (x, y) => y !== x && y > 8);
  await prueba('loop', 'l', () => S.loopOn, (x, y) => x !== y);
  await prueba('metrónomo', 'm', () => $('click').classList.contains('active'), (x, y) => x !== y);
  await prueba('clave', 'c', () => $('claveBtn').classList.contains('active'), (x, y) => x !== y);
  // En un fader o una perilla las flechas mueven el control, y la canción se queda donde está
  await p.evaluate(() => { aplicarVista('estudio'); aplicarPagina('mezcla'); }); await espera(400);
  for (const sel of ['.e-fader', '.e-perilla', '.e-eq-fader']) for (const t2 of ['ArrowRight', 'ArrowDown']) {
    const lee = (x) => { const e = [...document.querySelectorAll(x)].find((y) => y.getBoundingClientRect().height); return e ? [e.getAttribute('aria-valuenow') + '|' + e.getAttribute('aria-valuetext'), S.tiempo] : null; };
    await p.evaluate((x) => [...document.querySelectorAll(x)].find((y) => y.getBoundingClientRect().height)?.focus(), sel);
    const x = await p.evaluate(lee, sel);
    if (!x) { malos.push(`no está ${sel}`); break; }
    await p.keyboard.press(t2); await espera(120);
    const y = await p.evaluate(lee, sel);
    if (y[0] === x[0] || Math.abs(y[1] - x[1]) > .01) malos.push(`${sel} ${t2}: ${JSON.stringify(x)} → ${JSON.stringify(y)}`);
  }
  anota(!malos.length, `Atajos: flechas, A, B, L, M y C${malos.length ? `\n      ${malos.join('\n      ')}` : ''}`);
  anota(!errores.length, `Consola sin errores${errores.length ? `: ${errores.join(' | ')}` : ''}`);
  await b.close();
}
s.cerrar();
process.exit(mal ? 1 : 0);
