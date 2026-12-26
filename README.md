# Ensayo

Separa la voz, la batería, el bajo y más de cualquier canción con IA, directo en el navegador. Cambia la velocidad y el tono, ve los acordes mientras suena, repite secciones y toca con un metrónomo que sigue la canción. By Anggelo Berdejo.

**Abrir la app:** https://anggeloberdejo1-byte.github.io/Ensayo/

## Qué hace

- **Separación de pistas** con IA, en tres modos:
  - **Rápido · 4 pistas:** voz, batería, bajo y otros ([HTDemucs](https://github.com/facebookresearch/demucs)).
  - **Estudio · 9 pistas:** voz, bombo, redoblante, toms, platillos, bajo, guitarra, piano y otros (HTDemucs 6 pistas + [drumsep](https://github.com/inagoy/drumsep) para las piezas de la batería).
  - **Salsa · 8 pistas:** voz, congas y timbal juntos, bombo, campana y platillos, bajo, guitarra, piano y otros.
  - Silenciar, solo, volumen y paneo por pista.
- **Descargas** en WAV de 24 bits (16 en teléfonos) o MP3 de 320 kbps, sueltas o en ZIP, todas alineadas desde el segundo cero para arrastrarlas a Ableton.
- **Respaldo:** ese mismo ZIP se sube en Ensayo, en cualquier equipo, y la canción vuelve con sus pistas, su letra, la mezcla y las tomas, sin separarla otra vez.
- **Letra sincronizada** con IA ([Whisper](https://github.com/openai/whisper) vía [Transformers.js](https://github.com/huggingface/transformers.js)): escucha solo las partes donde se canta y va llenando cada palabra de color mientras suena. Toca una línea para saltar ahí.
  - **Letra de internet automática:** al terminar de separar busca la letra en [LRCLIB](https://lrclib.net) por el nombre del archivo. Si es la misma versión usa sus tiempos; si no, la IA la sincroniza con la voz. En "Editar letra" se puede buscar otra versión.
  - **Tu propia letra:** pégala (o carga un .txt) al subir la canción o desde el reproductor; la IA solo pone los tiempos y se ve tu texto tal cual. Un archivo .lrc ya trae los tiempos.
  - **Karaoke a pantalla completa** (botón Karaoke o tecla K).
  - **Subtítulo traducido** (botón Subtítulo o tecla T): debajo de la línea que se canta aparece su traducción; una canción en español sale con subtítulo en inglés y una en inglés, en español. Usa el traductor integrado de Chrome; en otros navegadores descarga una vez un traductor de IA ([Opus-MT](https://huggingface.co/Xenova/opus-mt-es-en), unos 110 MB) que queda guardado.
- **Velocidad** del 50 % al 150 % sin cambiar la afinación: cada golpe de percusión se copia entero y cae en su sitio. **Tono** de −12 a +12 semitonos; la percusión se queda en el suyo.
- **Acordes** en una tira que corre con la música. Se calculan sin la voz ni la batería y con el bajo como guía. Se transponen solos si cambias el tono.
- **Tonalidad, BPM e inicio de compás.**
- **Secciones** (Intro, Estrofa, Coro, Puente). Toca una para repetirla, o arrastra sobre las ondas para marcar tu propio loop, pegado al compás.
- **Metrónomo** sobre los pulsos detectados de la canción, **conteo de entrada** y **guía de clave** 2-3 y 3-2.
- **Ajustes:** español o inglés, 12 paletas de colores y notación Do Re Mi o C D E.
- **Estudio** (pensado para computadora):
  - Línea de tiempo con zoom, regla de compases, secciones, acordes y ondas con detalle; loops ajustados al pulso.
  - Mezclador con fader, paneo, mudo, solo y medidores por pista, y canal maestro.
  - Efectos por pista: EQ de 3 bandas, compresor y envíos a reverb y delay (el delay sigue el tempo).
  - Escenas (Sin batería, Sin voz, Base rítmica y las tuyas); la mezcla se recuerda con cada canción.
  - Exportar la mezcla en WAV o MP3 tal como suena (con velocidad y tono), toda la canción o solo el loop.
  - Grabarte con el micrófono encima de la canción: la toma queda como pista nueva, alineada y con compensación de latencia (se puede calibrar).

Todo pasa en tu equipo: la canción no se sube a ningún servidor. Los modelos de IA se descargan la primera vez que se usan y quedan guardados (rápido 90 MB, estudio 230 MB, letra 205 o 410 MB); después funciona sin internet. Lo que se guarda se borra desde la app: cada canción, o todo de una vez en «Privacidad y términos». Usa la GPU con WebGPU (Chrome, Edge, Safari reciente); sin GPU también funciona, pero más lento.

## Archivos

| Archivo | Qué es |
|---|---|
| `index.html` | Toda la app (HTML, CSS y JS): interfaz, motor de audio, separador y análisis |
| `models/htdemucs.onnx` | Modelo de 4 pistas (HTDemucs exportado a ONNX, pesos en float16) |
| `models/htdemucs_6s.onnx` | Modelo de 6 pistas para el Modo estudio |
| `models/bateria.onnx.1` y `.2` | drumsep (bombo, redoblante, platillos, toms), partido en dos porque GitHub no acepta archivos de más de 100 MB |
| `lib/` | Dos módulos: cambiar el tono ([signalsmith-stretch](https://github.com/Signalsmith-Audio/signalsmith-stretch), MIT) y hacer los MP3 ([wasm-media-encoders](https://github.com/arseneyr/wasm-media-encoders), MIT, con LAME, LGPL) |
| `licencias.txt` | Las licencias de todo lo que usa la app |
| `sello.webp` | Sello "By Anggelo Berdejo" |
| `manifest.json`, `sw.js`, íconos | Para instalarla como app y usarla sin internet |
| `herramientas/` | Scripts para volver a exportar el modelo desde PyTorch |
| `pruebas/` | Pruebas automáticas en Chrome y Safari, con iPhone y Android simulados: subir, reproducir, descargar, grabar, teclado, accesibilidad y rapidez (`npm install`, `npx playwright install webkit chromium`, `npm test`) |
| `escritorio/` | Versión de escritorio con servidor Python (también separa en 6 pistas) |

Cada vez que se actualice `index.html`, hay que subir la versión del caché en `sw.js` (`ensayo-v1` → `ensayo-v2`…) y poner la misma en `VERSION`, dentro de `index.html`.

## Limitaciones

- La separación perfecta no existe: siempre se cuela algo entre las pistas.
- Hasta 20 minutos por canción.
- Acordes: mayor, menor, 7 y m7.
- Asume compás de 4/4.
- Los nombres de las secciones son una estimación por repetición y energía.
- La letra puede tener errores, sobre todo con mucha reverberación o coros encima de la voz.

---

Hecha por Anggelo Berdejo — El Ñañe · [@anggelo.berdejo](https://instagram.com/anggelo.berdejo) · [Otras herramientas](https://anggeloberdejo1-byte.github.io/apps/)
