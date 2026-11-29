# CoveLoop para Windows

Extensión experimental de ArborLoop para conversar por voz dentro de un chat de ChatGPT en Google Chrome.

**Micrófono de Windows → Faster Whisper local → mensaje de texto a ChatGPT → Leer en voz alta, si está disponible.**

## Configuración inicial

1. Abrí `chrome://extensions` en Chrome y activá **Modo desarrollador**. Si CoveLoop ya figura allí, pulsá **Recargar**. Si no, pulsá **Cargar descomprimida** y elegí la carpeta `extension` de ArborLoop.
2. Copiá el **ID** de CoveLoop que muestra Chrome. Desde PowerShell, en la raíz de ArborLoop, registrá el asistente local para ese ID:

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\native\register.ps1 -ExtensionId ID_DE_COVELOOP
   ```

   El comando registra el asistente para tu usuario de Windows. Si cambia el ID de la extensión o movés el proyecto, repetilo. Usa el Python de `.venv`, el micrófono predeterminado de Windows y el modelo `small` en caché, con español y CPU. Si falta el modelo, el asistente muestra un error.
3. Abrí o actualizá una conversación existente en ChatGPT. El panel de CoveLoop aparece abajo a la izquierda.

## Prueba manual

1. Con una respuesta existente en pantalla, pulsá **Read last reply** y comprobá si ChatGPT la lee. Si el sitio ofrece **Leer en voz alta** en su menú, también podés activarlo desde ahí.
2. Con el cuadro de mensaje vacío, pulsá **One turn**. Cuando el panel indique que está escuchando, decí una frase en español y pulsá **Finish speaking**. Se envía el texto al chat y CoveLoop intenta leer la respuesta.
3. Probá **Stop** durante una grabación para comprobar que el turno se cancela sin enviar texto. Si el turno individual funciona y se detecta el fin de la lectura, **Start continuous** abre el micrófono para el turno siguiente. Pulsá **Finish speaking** al terminar cada intervención.

## Datos y límites

El audio se mantiene en memoria en el proceso local y Faster Whisper usa únicamente archivos del modelo en caché. La extensión comunica con Python mediante [mensajería nativa de Chrome](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging). El texto transcrito se envía únicamente a la conversación abierta en ChatGPT al pulsar **Finish speaking** en un turno activo. El flujo usa el chat de texto y el control de lectura de ChatGPT.

El panel detiene el ciclo cuando no puede confirmar la lectura. La disponibilidad de esa función y la voz dependen de ChatGPT. **Check controls** muestra los controles de la página que la extensión pudo localizar. Los cambios en la interfaz web pueden afectar el envío o la lectura.

## Comprobaciones

`npm run check` revisa la sintaxis del script de la página. `npm test` simula un turno local con `jsdom` y una conexión nativa simulada, sin contactar a ChatGPT.

## Origen y licencia

Inspirado en [ChatLoop para Android](https://github.com/LittleLoopLab/ChatLoop). Proyecto independiente. Licencia [MIT](LICENSE).
