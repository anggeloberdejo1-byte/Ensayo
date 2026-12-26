// Lo que se ve y se toca, pantalla por pantalla, en Safari a 390 px y en Chrome de escritorio:
// contraste AA en las 12 paletas, nombres para lectores de pantalla, botones de 44 px, nada que se salga del ancho y manejo con teclado.
//
//   node calidad.mjs            todo
//   NAV=cel node calidad.mjs    solo el celular   ·   VER=1  además guarda capturas en $CAPTURAS
import { chromium, webkit, devices } from 'playwright';
import path from 'node:path';
import { abrir, espera, exige, s } from './salsa.mjs';

const AXE = path.join(import.meta.dirname, 'node_modules/axe-core/axe.min.js');
const LETRA = [{ t: 1, e: 4, texto: 'Esta línea es de prueba' }, { t: 5, e: 8, texto: 'y esta va después' }, { t: 9, e: 12, texto: 'para mirar los tamaños' }];

const PANTALLAS = {
  biblioteca: (p) => p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); if (!$('reproductor').hidden) $('volver').click(); }),
  ajustes: (p) => p.evaluate(() => $('abrirAjustes').click()),
  privacidad: (p) => p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelector('.pie [data-abre="dialogoPrivacidad"]').click(); }),
  ensayo: async (p) => {
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    if (await p.evaluate(() => $('reproductor').hidden)) { await p.locator('.cancion .principal').first().click(); await p.waitForFunction(() => !$('reproductor').hidden && $('cargando').hidden); }
    await p.evaluate(() => { aplicarVista('ensayo'); document.querySelectorAll('#practica details').forEach((d) => { d.open = true; }); S.loop = { a: alCompas(4), b: alCompas(8) }; S.loopOn = true; enviarLoop(); });
  },
  descargar: (p) => p.evaluate(() => abrirDescargar()),
  estudio: (p) => p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); aplicarVista('estudio'); aplicarPagina('pistas'); }),
  mezclador: (p) => p.evaluate(() => aplicarPagina('mezcla')),
  exportar: (p) => p.evaluate(() => $('eExportar').click()),
};

const preparar = async (p) => {
  await p.evaluate(async (letra) => {
    const { n, pistas, analisis } = armarCancion(24, false), k = Object.keys(pistas), otras = {};
    ['voz_lider', 'coros', 'trompeta', 'trombon', 'saxos', 'flauta', 'piano', 'teclados', 'tres', 'guitarra', 'violines', 'bajo', 'conga', 'bongo', 'timbal', 'campanas', 'guiro_maracas', 'clave', 'otra_percusion', 'bombo', 'redoblante', 'hihat', 'platillos', 'resto'].forEach((x, i) => { otras[x] = (pistas[x] || pistas[k[i % k.length]]).slice(); });
    analisis.stems = Object.keys(otras);
    await bdGuardar({ id: 'calidad', titulo: 'Salsa de prueba con un título bien largo', duracion: 24, modo: 'mac-rapido', creada: Date.now(), analisis, formato: FORMATO, largo: n, letra: null, fuenteLetra: 'nada', sueltas: true, flojas: ['trombon'] }, otras, {});
    await cargarLista();
  }, LETRA);
  await p.addScriptTag({ path: AXE });
};
const revisar = (p, soloColor) => p.evaluate(async (soloColor) => {
  const r = await axe.run(document.querySelector('dialog[open]') || document, { resultTypes: ['violations'], runOnly: soloColor ? { type: 'rule', values: ['color-contrast'] } : { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] } });
  return r.violations.map((v) => `${v.id}: ` + v.nodes.slice(0, 40).map((n) => `${n.target.join(' ')} ${n.any.map((a) => a.data && a.data.contrastRatio ? `(${a.data.contrastRatio} · ${a.data.fgColor} sobre ${a.data.bgColor} · ${a.data.fontSize})` : '').join('')}`).join(' ; '));
}, soloColor);
// Botones chicos y cosas que se salen del ancho
const medidas = (p) => p.evaluate(() => {
  const chicos = [], raiz = document.querySelector('dialog[open]') || document, w = document.documentElement.clientWidth;
  for (const e of raiz.querySelectorAll('button, a[href], input, select, summary, [role=slider], [role=button], label:has(input)')) {
    const c = (e.closest('.e-mando') || e).getBoundingClientRect(), q = getComputedStyle(e);
    if (!c.width || !c.height || q.visibility === 'hidden' || e.closest('[hidden]') || e.disabled) continue;
    if (e.matches('a') && q.display === 'inline') continue;                      // enlaces dentro de un texto
    if (e.matches('input') && e.closest('label') && e.closest('label').getBoundingClientRect().height >= 43.5) continue;   // se toca toda la fila
    if (c.height < 43.5 || (c.width < 43.5)) chicos.push(`${e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + e.className} ${Math.round(c.width)}×${Math.round(c.height)}`);
  }
  return { chicos: [...new Set(chicos)], ancho: document.documentElement.scrollWidth - w };
});

let mal = 0;
const anota = (bien, texto) => { if (!bien) mal++; console.log(`  ${bien ? '✔' : '✘'} ${texto}`); };
for (const [nombre, nav, op, movil] of [['cel', webkit, devices['iPhone 15'], true], ['chico', webkit, { ...devices['iPhone SE'], viewport: { width: 320, height: 568 } }, true], ['compu', chromium, { viewport: { width: 1280, height: 860 } }, false]]) {
  if (process.env.NAV && process.env.NAV !== nombre) continue;
  console.log({ cel: 'Safari, 393 px', chico: 'Safari, 320 px', compu: 'Chrome, escritorio' }[nombre]);
  const { b, p, errores } = await abrir(nav, op);
  await preparar(p);
  for (const [cual, ir] of Object.entries(PANTALLAS)) {
    try {
      await ir(p); await espera(500);
      if (process.env.VER && process.env.CAPTURAS) await p.screenshot({ path: path.join(process.env.CAPTURAS, `calidad-${nombre}-${cual}.png`), fullPage: !(await p.evaluate(() => !!document.querySelector('dialog[open]'))) });
      const m = await medidas(p);
      anota(m.ancho <= 0, `${cual}: cabe en el ancho${m.ancho > 0 ? ` (se sale ${m.ancho} px)` : ''}`);
      if (movil) anota(!m.chicos.length, `${cual}: botones de 44 px${m.chicos.length ? ': ' + m.chicos.slice(0, 14).join(' · ') + ` (${m.chicos.length})` : ''}`);
      if (nombre === 'chico') continue;
      const v = await revisar(p, false);
      anota(!v.length, `${cual}: accesible${v.length ? '\n      ' + v.join('\n      ').slice(0, 1800) : ''}`);
      if (nombre !== 'compu') continue;
      const temas = await p.evaluate(() => Object.keys(TEMAS)), flojos = [];
      for (const k of temas) { await p.evaluate((k) => aplicarTema(k), k); await espera(260); for (const x of await revisar(p, true)) flojos.push(`${k} → ${x}`); }
      await p.evaluate(() => aplicarTema('calido'));
      anota(!flojos.length, `${cual}: contraste AA en las ${temas.length} paletas${flojos.length ? '\n      ' + flojos.join('\n      ').slice(0, 4000) : ''}`);
    } catch (e) { anota(false, `${cual}: ${e.message.slice(0, 300)}`); }
  }
  anota(!errores.length, `sin errores en la consola${errores.length ? ': ' + errores.join(' | ').slice(0, 500) : ''}`);
  await b.close();
}
s.cerrar();
process.exit(mal ? 1 : 0);
