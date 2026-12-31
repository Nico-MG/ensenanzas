# EnseñaPPT

Aplicación web local para Windows destinada a crear enseñanzas bíblicas y convertirlas en presentaciones PowerPoint editables.

## Desarrollo local

```powershell
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm run dev
```

Abre `.env` y reemplaza `replace_with_your_api_key` con tu clave de ApiBiblia.
Reinicia `npm run dev` después de cambiar la clave. El archivo `.env` es local,
está excluido de Git y la clave solo se usa desde el proxy de desarrollo; no se
envía al navegador. No uses un prefijo `VITE_` para esta variable.

## Publicación en Netlify

Conecta el repositorio con Netlify. El archivo `netlify.toml` define el build,
la carpeta `dist` y la función serverless para consultar ApiBiblia. En la
configuración del sitio, agrega la variable de entorno `APIBIBLIA_API_KEY` con
tu clave y vuelve a desplegar. La clave se usa únicamente en la función del
servidor y no se incluye en el frontend.

## Importar documentos y sincronizar audio

Desde la biblioteca, selecciona **Importar DOCX o PPTX** para cargar un documento de Word
con rótulos `Slide 1`, `Slide 2`, etc. El importador reconoce marcas de tiempo
`m:ss` o `mm:ss` junto al rótulo y separadores de guiones. Conserva el contenido
de cada bloque como una diapositiva y omite de las diapositivas el texto
señalado como cabecera con `(Ponerlo siempre como cabecera en la página)`.

También puedes importar una presentación `.pptx`: cada diapositiva se conserva
como imagen para mantener su diseño y puedes modificar sus marcas de audio en el
editor. El texto y el diseño de esas imágenes se editan en PowerPoint, no en
EnseñaPPT. Las imágenes se guardan localmente en IndexedDB.

En una enseñanza nueva o importada, carga el audio desde el editor, reprodúcelo y
pulsa **Marcar diapositiva actual** para asignar el segundo que está sonando. El
archivo queda disponible en Exportación durante la sesión actual; no se guarda
al cerrar o recargar la aplicación.

Las diapositivas sin tiempo se muestran tres segundos al inicio o al cierre.
Los tiempos importados se conservan en la enseñanza y se muestran en el editor
y en las notas del PowerPoint.

Desde **Exportación**, puedes crear un video MP4 con o sin audio. Las
marcas deben estar en orden y empezar en `00:00`; cada diapositiva marcada se
muestra hasta la siguiente marca. La última marca señala el final del tramo
sincronizado e inicia el cierre: esa diapositiva y las siguientes se muestran
tres segundos cada una. Al exportar sin incluir audio, las diapositivas
iniciales sin marca duran tres segundos. Al incluir audio, esas diapositivas
se muestran en silencio y el audio comienza cuando aparece la primera
diapositiva marcada en `00:00`. Las marcas posteriores cambian la diapositiva
en el mismo segundo de la pista de audio. Se admiten archivos MP3, WAV, M4A
o MPEG (`.mpeg`, `.mpg` o
`.mp2`); el audio se recorta hasta la última marca y puedes elegir si incluirlo
en el MP4. Cuando un contenido largo se divide en continuaciones, estas
reparten automáticamente el tiempo entre su marca y la siguiente (según la
cantidad de contenido); puedes ajustar sus marcas en el editor.
Por ejemplo, la marca `01:30` del audio cambia la diapositiva en `01:30` del
video cuando se incluye el audio.

Antes de exportar, la sección **Recortar audio** permite quitar los primeros o
últimos segundos y tramos del medio (por ejemplo `05:30` a `05:37`). Los tiempos
se escriben respecto al audio original y las marcas de las diapositivas se
recalculan solas, sin tocarlas en el editor. Si una marca queda dentro de un
tramo eliminado, pasa al punto del corte (separándola 1 segundo de la anterior si
coinciden). Los recortes se aplican solo al MP4 con audio y se reinician al
cambiar el archivo. El botón **Descargar solo el audio (MP3)** de esa sección
exporta el audio con los recortes aplicados, sin crear el video.

Al escribir una referencia como `Juan 3:16` en el editor, aparece una sugerencia
con el texto RVR1960. Al seleccionarla, la referencia se reemplaza por la cita
bíblica completa.

El diseñador incluye el tema **Claves celestes**, con fondo azul degradado,
títulos blancos y paneles celestes, inspirado en la presentación de referencia.
En el editor, cada diapositiva también puede usar dos columnas equilibradas,
recuadros para ideas, un formato de concepto y explicación, citas bíblicas
destacadas o preguntas y respuestas. Estos diseños se conservan en la vista
previa y en las exportaciones.

El video se renderiza localmente en el navegador mediante FFmpeg WebAssembly;
ni el audio ni la enseñanza se suben a un servidor. La primera exportación
carga el codificador local (aproximadamente 32 MB). El MP4 final es un archivo
de video y no sustituye al PowerPoint editable.

## Licencia

EnseñaPPT se distribuye bajo GPL-2.0-or-later; consulta el texto completo en
[LICENSE](./LICENSE). Los avisos y licencias de las dependencias incluidas
también están disponibles en `public/THIRD_PARTY_NOTICES.txt` y desde el pie de
la aplicación. El código fuente correspondiente a `@ffmpeg/core` 0.12.10 está
disponible en [ffmpeg.wasm, etiqueta v0.12.10](https://github.com/ffmpegwasm/ffmpeg.wasm/tree/v0.12.10).

## Exportación

La aplicación genera archivos `.pptx` y `.docx` localmente. El PowerPoint usa
formato panorámico 16:9 e incluye títulos, citas y el texto marcado en negrita;
las citas bíblicas de varios versículos se distribuyen sin cortar versículos.
El selector ofrece una columna, columnas intercambiables para texto y citas,
dos columnas equilibradas, ideas en recuadros, concepto y explicación, cita
bíblica destacada y preguntas y respuestas.
Las imágenes PNG, JPEG y GIF compatibles se incorporan al PowerPoint. El
documento Word conserva el contenido y sus formatos; las imágenes se indican
con su texto alternativo.

Para validar cambios antes de distribuir:

```powershell
npm run build
npm run lint
```
