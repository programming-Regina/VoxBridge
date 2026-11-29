<h1 align="center">VoxBridge</h1>

<p align="center"><img src="docs/images/VoxBridge_logo.png" alt="Logo de VoxBridge" width="560"></p>
<p align="center"><strong>Your voice. Your pace. Your conversation.</strong></p>
<p align="center">
  <img src="docs/images/badge-version.svg" alt="Versión 0.1.0 Alpha">
  <a href="LICENSE"><img src="docs/images/badge-license.svg" alt="Licencia MIT"></a>
  <img src="docs/images/badge-python.svg" alt="Python 3.10">
  <img src="docs/images/badge-windows.svg" alt="Plataforma: Windows">
</p>
<p align="center"><a href="README.md" lang="en">English</a> · Español</p>

Una interfaz de voz de código abierto para ChatGPT que prioriza el procesamiento local y busca preservar la experiencia del modo de voz estándar.

**Work in Progress — Alpha (en desarrollo)**

## Motivación

OpenAI anunció el retiro de las conversaciones del modo de voz estándar de ChatGPT. VoxBridge surgió de la necesidad de conversar por voz con margen para decidir cuándo terminar de hablar y cuánto hacer una pausa, con menos interrupciones y estímulos sonoros. Busca conservar esa forma de tomar turnos mediante el chat de texto y la función Leer en voz alta de ChatGPT. [Anuncio de OpenAI](https://help.openai.com/en/articles/20001638-retiring-advanced-and-standard-voice-in-chatgpt)

## Capturas de pantalla

<table>
  <tr>
    <th>Listening locally</th>
    <th>Read Aloud is speaking</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/images/listening.png" alt="VoxBridge con el micrófono encendido y el estado Listening locally" width="300"></td>
    <td align="center"><img src="docs/images/reproduction.png" alt="VoxBridge con el micrófono apagado y el estado Read Aloud is speaking" width="300"></td>
  </tr>
  <tr>
    <td>El micrófono está encendido y listo para que hables.</td>
    <td>ChatGPT lee la respuesta mientras el micrófono está apagado.</td>
  </tr>
</table>

## Funcionalidades y validación

| Funcionalidad | Estado en la versión alfa |
| --- | --- |
| Reconocimiento local en español con faster-whisper y envío automático de texto | Verificado manualmente en Windows y Chrome. VoxBridge usa el modelo en caché y el cuadro de mensaje de ChatGPT. |
| Leer en voz alta nativo | Verificado manualmente con una respuesta existente y después de un turno nuevo. ChatGPT decide qué voz ofrece. |
| Voz Arbor | Las pruebas manuales de escucha confirmaron que Leer en voz alta de ChatGPT usó la voz Arbor original del modo estándar en la configuración probada. La confirmación fue de oído. La disponibilidad de la voz puede variar según la cuenta o la interfaz. |
| Finalización manual y conversación continua | Verificadas manualmente. Pulsá **Finish speaking** en cada turno. En modo continuo, la grabación se reanuda después de detectar que terminó la reproducción. |
| Finalización automática, calibración del ruido y silencio configurable | Cubiertos por pruebas con audio sintético y una simulación de navegador. En una sesión real de Chrome se verificaron al menos dos turnos automáticos consecutivos con el intervalo configurado en 3 segundos. En ambos, el micrófono se reabrió después de la lectura. El intervalo empieza en 5 segundos y admite enteros de 1 a 30. |
| Conversaciones y proyectos existentes | Verificado manualmente en una conversación de ChatGPT dentro de un proyecto. VoxBridge trabaja en la conversación abierta y aprovecha su contexto. |

## De CoveLoop a VoxBridge

CoveLoop ya tenía un panel en Chrome, modos de un turno y continuo, finalización manual y automática experimental, envío de texto, Leer en voz alta nativo y detección de reproducción. Usaba el Dictado de ChatGPT para reconocer voz y medía el nivel del micrófono en el navegador para terminar automáticamente.

VoxBridge reemplaza el Dictado de ChatGPT por captura local en Windows y faster-whisper, conectados por mensajería nativa de Chrome. Agrega una calibración del ruido y un tiempo de silencio ajustable en el detector local, indicadores explícitos del micrófono y una detección más amplia de respuestas y controles en la interfaz web de ChatGPT. El historial de Git conserva el punto de partida y los cambios posteriores.

## Arquitectura

```mermaid
flowchart LR
    Mic["Micrófono de Windows"] --> Host["Proceso Python: sounddevice + NumPy"]
    Host --> Detector["Calibración del ruido y detección de voz y silencio"]
    Detector -->|"Silencio detectado (automático)"| Worker["Proceso de fondo de Chrome"]
    Panel["Panel de VoxBridge"] <-->|"Inicio, fin, estado y transcripción"| Worker
    Worker <-->|"Mensajería nativa por stdin/stdout"| Host
    Host -->|"Después de cerrar el micrófono"| Whisper["faster-whisper small · CPU int8"]
    Whisper -->|"Texto"| Host
    Panel -->|"Envía texto en el cuadro de mensaje"| Chat["Conversación web de ChatGPT"]
    Chat -->|"Respuesta generada"| Panel
    Panel -->|"Activa Leer en voz alta"| Read["Leer en voz alta de ChatGPT"]
    Read -->|"Fin de la reproducción confirmado"| Panel
```

La extensión se ejecuta en la pestaña de ChatGPT. Un proceso de fondo de Chrome transmite los mensajes de control y el texto resultante por mensajería nativa. Chrome inicia el proceso Python por turno, cuando hace falta. Una entrada en el registro del usuario actual de Windows limita el acceso al ID de extensión que indiques al configurar. El proceso graba audio mono a 16 kHz en memoria con el micrófono predeterminado de Windows. [Documentación de Chrome sobre mensajería nativa](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)

El modo automático usa el nivel RMS del sonido. Mide un segundo de ruido ambiental, requiere sonido sostenido por encima del umbral calibrado y luego espera el intervalo de silencio configurado. El modo manual espera a que pulses **Finish speaking**. Después de cerrar el micrófono, faster-whisper transcribe con el modelo `small` en caché, inferencia en español y CPU int8, y su filtro de actividad vocal. La extensión envía la transcripción desde el cuadro de mensaje, espera la respuesta nueva e intenta activar Leer en voz alta. En modo continuo vuelve a abrir el micrófono después de observar el inicio y el fin de la reproducción. Si no puede confirmarla, pausa la sesión.

## Requisitos e instalación

- Windows de 64 bits y Google Chrome. Es la plataforma probada. Queda por validar otros sistemas y navegadores.
- Python **3.10** (se recomienda 64 bits), un micrófono predeterminado habilitado para aplicaciones de escritorio, altavoces o auriculares y una cuenta de ChatGPT con acceso al chat de texto y a Leer en voz alta.
- Una CPU capaz de ejecutar faster-whisper, RAM libre suficiente para la inferencia junto a Chrome y espacio en disco para dependencias y caché del modelo. Una GPU es opcional para la biblioteca original. VoxBridge usa la CPU. El proyecto aún no midió un mínimo de hardware. [Prueba de rendimiento de faster-whisper en CPU](https://github.com/SYSTRAN/faster-whisper#small-model-on-cpu)
- Las dependencias de ejecución están en `requirements.txt`. Node.js y jsdom se usan solo para las pruebas de desarrollo.

1. Cloná este repositorio o descargá y extraé el código fuente. Abrí PowerShell en la raíz del proyecto.
2. Creá el entorno virtual, instalá las versiones indicadas de las dependencias y descargá el modelo por única vez. Ejecutá la descarga con el mismo usuario de Windows que usa Chrome. El modelo queda en caché fuera del repositorio.

   ```powershell
   py -3.10 -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe -c "from faster_whisper.utils import download_model; download_model('small')"
   ```

3. Abrí `chrome://extensions`, activá **Modo desarrollador**, elegí **Cargar descomprimida** y seleccioná la carpeta `extension` del repositorio. Copiá el ID de la extensión que muestra Chrome.

   <img src="docs/images/chrome_extension.png" alt="Tarjeta de VoxBridge 0.1.0 Alpha activada en Extensiones de Chrome" width="418">

   *VoxBridge activado en la página de extensiones de Chrome.*

4. Desde la raíz del repositorio, reemplazá `TU_ID_DE_EXTENSION` por ese ID y ejecutá el comando de abajo. Registra el proceso local para el usuario actual de Windows. Chrome lo inicia cuando hace falta.

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\native\register.ps1 -ExtensionId TU_ID_DE_EXTENSION
   ```

5. Abrí o actualizá una conversación existente en [ChatGPT](https://chatgpt.com/). Buscá el panel **VoxBridge** abajo a la izquierda. Probá **Read last reply** para comprobar la disponibilidad y escuchar la voz que ofrece tu cuenta.
6. Con el cuadro de mensaje vacío, elegí **Manual**, pulsá **One turn**, hablá cuando el panel indique que está escuchando y pulsá **Finish speaking**. Para probar la finalización automática, elegí **Automatic**, dejá el intervalo en **5**, esperá la calibración, hablá y hacé una pausa. Probá **Start continuous** después de un turno individual exitoso. **Stop** cancela la sesión activa.

Si movés el repositorio o Chrome asigna otro ID, recargá la extensión descomprimida desde la nueva ruta y repetí el registro. Las instalaciones que ya tienen el registro anterior pueden recargar la extensión en su ubicación actual. Si falta el registro nuevo, VoxBridge intenta usar el anterior.

## Privacidad y costos

VoxBridge guarda el audio del micrófono en la memoria del proceso y reconoce la voz de forma local. El audio del micrófono queda fuera de los servicios externos de transcripción. La extensión envía el texto resultante por la interfaz web de ChatGPT y no mantiene un archivo separado de audio ni de transcripciones. La conversación se rige por tu configuración de ChatGPT.

VoxBridge funciona sin API paga, clave de API ni suscripción adicional. La instalación y la descarga inicial del modelo requieren conexión a internet. Durante el uso, ChatGPT necesita conexión para generar respuestas y sintetizar la voz de Leer en voz alta. Se aplican sus propias condiciones, disponibilidad de funciones y límites de uso.

## Accesibilidad

- La finalización manual permite hacer pausas al ritmo que necesites dentro del límite de grabación.
- La finalización automática permite ajustar el intervalo de silencio y terminar antes con el botón.
- Los indicadores visuales muestran la calibración, el estado del micrófono, la generación y la reproducción. VoxBridge funciona sin sonidos de presencia o de confirmación.
- La escucha y la reproducción se alternan para reducir interrupciones y permitir que cada persona adapte el ritmo a distintas necesidades cognitivas y sensoriales.

El proyecto no hace afirmaciones médicas ni de cumplimiento de estándares de accesibilidad.

## Limitaciones conocidas

- La disponibilidad de Leer en voz alta y la voz que ofrece dependen de ChatGPT. Cambios en la interfaz pueden afectar la detección de respuestas, el envío o la reproducción.
- La versión alfa está configurada para reconocer español. La precisión y la velocidad varían según el micrófono, el ruido ambiental y la CPU. El modo automático mide el nivel de sonido y puede confundir ruido sostenido con voz.
- El proceso usa el micrófono predeterminado de Windows y limita la grabación a 150 segundos. La sesión continua se pausa si no puede confirmar la reproducción.
- Falta probar otros idiomas, voces, navegadores y sistemas operativos. La versión es experimental y puede cometer errores de transcripción o de detección de turnos.

## Próximos pasos

- [ ] Repetir la prueba de finalización automática con el intervalo predeterminado de 5 segundos y con distintos micrófonos y niveles de ruido.
- [ ] Repetir la prueba de turnos automáticos consecutivos en otro equipo con Windows y confirmar que el micrófono siga apagado durante la generación y la lectura.
- [ ] Registrar resultados de compatibilidad con distintas interfaces de ChatGPT, voces de Leer en voz alta, micrófonos y sistemas Windows.
- [ ] Agregar un selector de idioma de reconocimiento y probarlo con hablantes de la comunidad.
- [ ] Probar la navegación por teclado y los anuncios de lector de pantalla con usuarios, y ajustar los indicadores y controles.
- [ ] Probar una instalación desde cero y simplificar la descarga del modelo y el registro local.
- [ ] Evaluar otros navegadores Chromium, macOS y Linux sin afectar el flujo de Windows.

## Contribuciones

Se agradecen los reportes de errores, pruebas con distintas voces, idiomas o hardware, sugerencias de accesibilidad, mejoras de código y documentación, y pull requests. Si reportás un error, incluí tu sistema operativo, navegador, voz o idioma si corresponde y pasos para reproducirlo. Usá ejemplos sintéticos y omití chats privados, grabaciones y datos de cuenta.

Ejecutá las comprobaciones desde la raíz del proyecto. Usá una versión actual de Node.js compatible con jsdom para la simulación de navegador. Las pruebas no contactan a ChatGPT.

```powershell
.\.venv\Scripts\python.exe -B -m unittest discover -s tests -p test_silence.py
npm ci
npm run check
npm test
```

## Autoría y mantenimiento

VoxBridge es desarrollado y mantenido por **Regina Molares**.

[![LinkedIn: Regina Molares](docs/images/badge-linkedin.svg)](https://www.linkedin.com/in/regina-molares)

## Agradecimientos y licencia

VoxBridge deriva de [CoveLoop-Windows](https://github.com/marisombra-dev/CoveLoop-Windows), de [Marisombra (marisombra-dev)](https://github.com/marisombra-dev), cuyo prototipo se inspiró en [ChatLoop](https://github.com/LittleLoopLab/ChatLoop). Se conservan íntegros la [licencia MIT](LICENSE) original y el aviso de copyright de Marisombra de 2026.

El proyecto usa [faster-whisper](https://github.com/SYSTRAN/faster-whisper) y [CTranslate2](https://github.com/OpenNMT/CTranslate2) para la inferencia local con [Whisper de OpenAI](https://github.com/openai/whisper), [python-sounddevice](https://github.com/spatialaudio/python-sounddevice) y [PortAudio](https://www.portaudio.com/) para la entrada de audio, y [NumPy](https://numpy.org/) para procesar la señal. Chrome proporciona la mensajería nativa y ChatGPT genera las respuestas y la voz de Leer en voz alta.

VoxBridge es un proyecto independiente, sin afiliación, patrocinio ni respaldo oficial de OpenAI.
