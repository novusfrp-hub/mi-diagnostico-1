# Plan de Implementación: Mejoras de Fluidez, Colores/Categorías PCB, Sentido de Flujo, Animación Secuencial entre Redes y Exportación de Video

> **Restricciones Permanentes del Proyecto (`AGENTS.md`):**
> - **100% compatible con Vercel Hobby + Firebase Spark (Gratis):** Todo el renderizado de secuencias y exportación de video ocurre **exclusivamente en el navegador del cliente** (0 serverless, 0 Firebase Storage, ~100 bytes en Firestore solo si el usuario guarda secuencias).
> - **Fluidez en PCs modestas:** Cero `drop-shadow` animados, cero re-renders globales durante hover/mouse, y 0% costo de CPU cuando la animación secuencial o exportación de video no están activas.

---

## 1. Evaluación de Factibilidad, Impacto en Rendimiento y Diagnóstico Objetivo

| Idea solicitada | Factibilidad | Impacto en PC / Cuota Gratis | Veredicto |
| :--- | :---: | :--- | :--- |
| **1. Deseleccionar pad en Modo Consulta** | 100% (Trivial) | 0% CPU / 0 bytes | **Hacer sí o sí** (bug real de UX en `handleMouseDown` línea 1753). |
| **2. `Ctrl + D` con bloqueo de eje H/V** | 100% (Muy fácil) | 0% CPU / 0 bytes | **Recomendado** (ideal con snap magnético + tecla `Alt` o selector de eje). |
| **3. Invertir dirección/sentido del flujo de líneas** | 100% (Muy fácil) | 0% CPU / ~15 bytes por red | **Hacer sí o sí** (además corrige el bug actual donde los tramos en cadena fluyen en sentidos opuestos por orden alfabético de `edgeKey`). |
| **4. Estética de pistas (color de categoría vs cian fijo) y colores de `USB_THM` vs `CC1/CC2`** | 100% (Fácil) | 0% CPU / 0 bytes | **Recomendado (ajuste objetivo):** Mantener el riel negro + cuerpo sólido, pero pintar el cuerpo con el **color real de la red/categoría** + pulso blanco/alto contraste. Separar `CC1/CC2` (Comunicación/Protocolo USB-PD) de `USB_THM` (Sensado térmico). |
| **5. Animación secuencial de pads + encadenamiento entre redes (entrada/salida de IC o componente serie)** | 100% (Media) | < 2% CPU solo al reproducir / ~120 bytes por secuencia | **Muy valioso** para clases, diagnóstico y documentación visual. |
| **6. Exportar video (`.webm`) de la animación de líneas/secuencias** | 100% (Media-Alta) | 0% en uso normal; uso moderado solo durante los 5–15 s de grabación. **0$ en Vercel y Firebase** | **Factible 100% en cliente** usando HTML5 `<canvas>` + `captureStream(30)` + `MediaRecorder`. |

---

## 2. Opciones de Diseño para Cada Mejora (Con Recomendación Óptima)

### A. `Ctrl + D` con Bloqueo de Eje Horizontal / Vertical
- **Opción A1 — Bloqueo Automático con `Alt` + Imán Magnético *(RECOMENDADA)*:**
  - `Ctrl + D` normal: coloca el molde en el cursor, pero si el cursor está a `<= 12px` de la misma `X` o `Y` del componente original, se **imanta automáticamente** a ese eje exacto.
  - **`Ctrl + Alt + D`** (o **`Ctrl + Alt + Shift + D`** para misma red): **fuerza bloqueo estricto** en el eje dominante (Horizontal si `|dx| >= |dy|`, Vertical si `|dy| > |dx|`) respecto al componente original, sin importar cuánto se desvíe el mouse.
- **Opción A2 — Selector fijo en barra (`Eje Ctrl+D: Libre | H | V`):**
  - Útil si el usuario quiere duplicar 15 pines seguidos en fila con una sola mano sin presionar `Alt`.
- 👉 **Instrucción a implementar:** **Opción A1** (y opcionalmente un mini-toggle `🔒 Eje` si el usuario lo pide después).

### B. Estética de Pistas Activas y Categorización de `USB_THM` vs `CC1`/`CC2`
- **Diagnóstico objetivo sobre la foto del usuario:**
  1. **NO eliminar el fondo sólido de la pista** dejando solo borde negro + rayitas rojas: en una placa azul con muchas pistas de cobre, una línea sin cuerpo sólido se percibe cortada/rota y cansa la vista.
  2. **SÍ reemplazar el fondo cian fijo (`#00e5ff`) por el color real de la categoría/red** cuando la pista está activa:
     - Capa 1 (Riel exterior): Negro `#05070d` (esencial para contraste sobre cualquier placa azul, verde o negra).
     - Capa 2 (Cuerpo continuo): **Color real de la red/categoría** (Rojo para `VBUS`, Índigo/Violeta para `CC1/CC2`, Cian/Turquesa para `USB_THM`, Verde para `Control`, etc.).
     - Capa 3 (Flujo viajero): **Blanco brillante (`#ffffff`)** o dorado claro con `stroke-dasharray: 6 16`, que contrasta al 100% sobre *cualquier* color de pista (rojo, azul, verde, naranja o cian) sin verse monótono.
  3. **Categorización técnica correcta de `USB_THM` vs `CC1`/`CC2`:**
     - `USB_THM` / `BAT_THM` / `NTC` → Categoría **`sensado`** (`#06b6d4` Cian). Agregar `THM` al regex de `sensado` en `VisorMapeoPCB.js` (línea 177).
     - `CC1` / `CC2` / `USB_CC1` / `USB_CC2` / `SBU1` / `SBU2` → Categoría **`comunicacion`** (`#6366f1` Índigo/Azul-Violeta) o **`control`** (`#10b981` Verde), porque son canales de configuración/protocolo USB-PD, **no** sensores térmicos.
     - **Diferenciación sutil dentro de la misma categoría (sin caos visual):** Opcionalmente aplicar una variación determinista muy leve de luminosidad/matiz (`±10° HSL`) por `netName` cuando dos redes distintas comparten categoría (ej. `CC1` ligeramente más azul y `CC2` ligeramente más violeta) para distinguirlas a simple vista en la misma foto.

### C. Sentido / Dirección del Flujo en las Pistas
- **Corrección de causa raíz:** En `BoardviewRatsnest.jsx`, actualmente `pIni` y `pFin` se ordenan alfabéticamente (`u.padKey < v.padKey`), haciendo que tramos consecutivos de una misma cadena fluyan en sentidos encontrados.
- **Solución:**
  1. Mantener `edgeKey` canónico (`A__B`) para persistencia, pero conservar `dirFrom` → `dirTo` según el orden topológico real (`1→2→3→4→5`) al construir `pathD`.
  2. Agregar `_sentido: 1 | -1` dentro de `rutasRedes[rutaNetKey]` y un botón compacto **`⇄ Invertir Flujo`** en la barra de `Línea Activa` (Estudio) que invierte la dirección de la animación con 1 clic (`animationDirection: sentido === -1 ? 'reverse' : 'normal'`).

### D. Animación Secuencial de Pads y Encadenamiento entre Redes (Entrada/Salida de IC o Componente Serie)
- **Opción D1 — Reproductor de Secuencia Ligero en SVG + Panel Compacto *(RECOMENDADA)*:**
  - **Modo 1 (Rápido — Red Activa):** Botón **`▶ Animar Flujo`** en la barra de `Línea Activa` (disponible en Estudio y Consulta) que hace viajar un pulso luminoso paso a paso: `Pad 1 (pulso) → Tramo 1 → Pad 2 (pulso) → Tramo 2 → Pad 3...` respetando el `_sentido`.
  - **Modo 2 (Secuencias Multi-Red / Entrada→Salida de IC o Resistor/Bobina):**
    - Permite guardar en `sectores[sectorPlaca].secuencias` un arreglo ultraligero:
      ```json
      "secuencias": [
        {
          "id": "seq_1",
          "nombre": "Ruta de Carga VBUS → PMIC → VSYS",
          "pasos": [
            { "netName": "VBUS_IN", "sentido": 1, "etiqueta": "Entrada USB 5V" },
            { "netName": "VBUS_OUT", "sentido": 1, "etiqueta": "Salida tras Fusible/OVP" },
            { "netName": "VSYS_MAIN", "sentido": 1, "etiqueta": "Salida del IC Charger" }
          ]
        }
      ]
      ```
    - **Detección automática de "Puente" (Componente de paso):** Si el último pad del Paso 1 (`VBUS_IN`) pertenece al mismo componente SMD/IC que un pad del Paso 2 (`VBUS_OUT`), al pasar del Paso 1 al Paso 2 el sistema **ilumina brevemente el cuerpo del componente/IC puente** con un destello ámbar/dorado indicando *"La línea entra por un extremo y sale transformada por el otro"*.
    - Controles de reproducción: `▶ Play / ⏸ Pausa`, velocidad (`0.5x | 1x | 1.5x`), bucle `🔁 Loop`, y etiqueta flotante en pantalla mostrando el nombre de la línea actual y su nota.

### E. Exportación de Video (`.webm`) 100% en el Navegador (0$ Vercel / 0$ Firebase)
- **Opción E1 — Grabador Offscreen HTML5 `<canvas>` + `MediaRecorder` *(RECOMENDADA)*:**
  - Al pulsar **`🎥 Exportar Video`** (ya sea sobre la red activa o sobre una secuencia multi-red):
    1. Crea un `<canvas>` temporal en memoria (resolución configurable: `1280×720` o relación de aspecto de la foto recortada al área visible actual del zoom).
    2. Dibuja a **30 FPS** con `requestAnimationFrame`:
       - Fondo: la imagen de la placa (ya cargada en memoria) con el mismo encuadre/zoom actual del usuario.
       - Pads visibles (resaltando los de la red actual y el destello del componente puente cuando cambia de red).
       - Trazado ortogonal con chaflán de 45° animando el progreso de `0% → 100%` en cada tramo secuencial.
       - Cartela limpia estilo profesional en esquina superior/inferior con el nombre del modelo, nombre de la línea activa y etapa (ej. `1/3 • VBUS_IN → Entrada USB 5V`).
    3. Captura el flujo con `canvas.captureStream(30)` y `new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 3_500_000 })` (con fallback automático a `video/webm;codecs=vp8` o `video/webm`).
    4. Al terminar la secuencia, dispara descarga directa del archivo `secuencia_<nombre>.webm` al disco del usuario y destruye el `<canvas>` liberando 100% de la RAM.
  - **Importante (CORS de Firebase Storage):** Cargar la `<img>` con `crossOrigin = 'anonymous'` (o usar el canvas fallback si el bucket aún no tiene CORS configurado, mostrando un aviso claro si el navegador bloquea `toDataURL`/`captureStream` por tainted canvas).

---

## 3. Instrucciones Exactas de Implementación Paso a Paso (Para Otro Modelo de IA)

### PASO 1: Deseleccionar Pad en Modo Consulta (`components/VisorMapeoPCB.js`)
1. Crear un `ref`: `const panDownPosRef = useRef(null);`
2. En `handleMouseDown` (alrededor de la línea 1753), cuando entra al bloque de paneo (`if (tool === 'pan' || e.button === 1 || e.button === 2 || (esModoVista && e.button === 0))`):
   - Guardar `panDownPosRef.current = { x: e.clientX, y: e.clientY, button: e.button };`
3. En `handleMouseUp` (alrededor de la línea 1921), dentro de `if (isPanning)`:
   - Si `esModoVista && panDownPosRef.current && panDownPosRef.current.button === 0`:
     - Calcular `dist = Math.hypot(e.clientX - panDownPosRef.current.x, e.clientY - panDownPosRef.current.y)`.
     - Si `dist < 4` (fue un clic limpio en el fondo vacío, no un arrastre): llamar `setSelectedCompId(null); setSelectedPadId(null);`.
   - Limpiar `panDownPosRef.current = null;`.
4. En `handleKeyDown` (`Escape`): si `esModoVista` y hay `selectedCompId`, deseleccionar `setSelectedCompId(null); setSelectedPadId(null);`.

---

### PASO 2: `Ctrl + D` con Bloqueo de Eje H/V (`components/VisorMapeoPCB.js`)
1. Actualizar la firma de `duplicarComponenteSeleccionado(conMismaRed = false, bloquearEje = false)`:
   - Cuando `cursorPos` existe y `bloquearEje === true`:
     - Calcular `dx = cursorPos.x - (orig.x + (orig.w || 20) / 2)` y `dy = cursorPos.y - (orig.y + (orig.h || 20) / 2)`.
     - Si `Math.abs(dx) >= Math.abs(dy)`: fijar `destY = orig.y` (bloqueo Horizontal exacto).
     - Si `Math.abs(dy) > Math.abs(dx)`: fijar `destX = orig.x` (bloqueo Vertical exacto).
   - Incluso cuando `bloquearEje === false` (modo normal `Ctrl + D`): aplicar **imán suave (`10px`)**: si `Math.abs(destX - orig.x) <= 10`, clavar `destX = orig.x`; si `Math.abs(destY - orig.y) <= 10`, clavar `destY = orig.y`.
2. En `handleKeyDown` (bloque `Ctrl + D`):
   - Pasar `Boolean(e.altKey)` como segundo argumento: `duplicarCompRef.current(Boolean(e.shiftKey), Boolean(e.altKey));`
   - Mostrar en el aviso inline cuando se usó bloqueo de eje (ej. `📐 Molde alineado (eje H): C1405`).

---

### PASO 3: Categorización `USB_THM` / `CC1` / `CC2` y Estética de Pistas con Color de Red

1. **En `components/VisorMapeoPCB.js` (`deducirCategoriaDeNet`, líneas ~175–199):**
   - En **SENSADO**, agregar `THM` (`_THM`, `THM_`, `USB_THM`, `BAT_THM`) al regex:
     `/(THERM|_THM|THM_|TEMP|SENSE|ISENSE|CSENSE|_ADC$|ADC_|JACK_DET|EAR_DET|BOARD_ID|SAR_|ANT_ID|NTC)/i`
   - En **COMUNICACIÓN**, agregar `^CC[12]$|_CC[12]$|USB_CC[12]|SBU[12]` para que `CC1`, `CC2`, `USB_CC1`, `USB_CC2` se clasifiquen automáticamente en **Comunicación / Protocolo USB-PD (`#6366f1`)** y no se confundan con `USB_THM` (`#06b6d4`).
2. **En `components/BoardviewRatsnest.jsx`:**
   - Reemplazar `const strokeColor = ruta.esActiva ? COLOR_PISTA_ACTIVA : ruta.color;` por:
     - `const strokeColor = ruta.color || COLOR_PISTA_ACTIVA;` (así la pista activa respeta el color real de su red/categoría: rojo para VBUS, índigo para CC1/CC2, cian para USB_THM, verde para Control, etc.).
   - Cambiar `COLOR_PULSO_ACTIVO` a `#ffffff` (blanco nítido de alto contraste sobre cualquier color) y añadir un brillo sutil de borde negro (`#05070d`, `strokeWidth: 5.4`) para máxima legibilidad sobre placas azules, verdes o negras sin usar `drop-shadow`.
   - **Coherencia de dirección + Sentido invertible (`_sentido`):**
     - En `construirCadenaSecuencial`, `construirMstPrim` y `construirAristasManuales`, guardar `invertidaVisual: pIni.padKey !== u.padKey` para que al construir `vertices` el trazo `pathD` se dibuje siempre en el sentido real del recorrido (`u → v`), y si `configNet.sentido === -1`, invertir el orden de `vertices` (o usar `animationDirection: 'reverse'`).
     - En `normalizarConfigRutaNet`, leer `sentido: rawConfig._sentido === -1 ? -1 : 1`.
   - **En `components/VisorMapeoPCB.js` (barra de `Línea Activa`):**
     - Agregar botón compacto **`⇄ Invertir Flujo`** que alterna `_sentido` entre `1` y `-1` en `rutasRedes[rutaNetKeyActiva]` (con soporte `Ctrl+Z`).

---

### PASO 4: Animación Secuencial de Pads y Encadenamiento Multi-Red (Entrada/Salida de IC)

1. **Nuevo estado en `components/VisorMapeoPCB.js`:**
   - `secuencias` (guardado en `sectores[sectorPlaca].secuencias || []`, 100% retrocompatible en carga, cambio de sector y guardado manual).
   - `reproduccionActiva` (`null` o `{ modo: 'red' | 'secuencia', secuenciaId, pasoIdx, progreso: 0..1, pausado: false, velocidad: 1, loop: true }`).
2. **Motor de Animación Secuencial Ligero (`requestAnimationFrame`):**
   - Solo corre cuando `reproduccionActiva && !reproduccionActiva.pausado`.
   - Para el paso actual (`netName` + `sentido`), calcula los tramos en orden (`aristas`) y avanza un `progreso` de `0` a `1` (duración base `1.8s / velocidad`):
     - Dibuja una superposición luminosa progresiva usando `pathLength="100"` y `strokeDasharray="100"` + `strokeDashoffset={100 - progresoTramo * 100}` (SVG nativo ultraligero, 0 cálculos geométricos por frame).
     - Cuando el frente de onda llega a cada pad `k`, activa un breve destello/anillo sobre ese pad.
   - Al llegar al final de un paso en una secuencia multi-red:
     - Verifica si algún componente del paso actual comparte `comp.id` con un pad del siguiente paso (ej. un resistor serie, bobina, diodo o IC donde entra `NET_A` y sale `NET_B`).
     - Si existe componente puente, muestra un pulso dorado sobre ese componente durante `450ms` con etiqueta `⚡ Cruza componente: <comp.nombre> (NET_A → NET_B)` y arranca automáticamente el siguiente paso.
3. **UI Compacta y Separación Estricta por Modo (`🛠️ Estudio`, `🔍 Consulta`, `🩺 Diagnóstico`):**
   - **En `🛠️ Estudio` (`puedeEditarMapa === true`):**
     - Acceso completo: botón **`▶ Animar`** en la barra de `Línea Activa`, botón **`🎬 Secuencias`** para **crear, editar, reordenar y borrar** secuencias multi-red, probar reproducción (`▶ / ⏸`, `0.5x | 1x | 1.5x`, `🔁`) y botón **`🎥 Exportar Video (.webm)`** (exclusivo de Estudio).
   - **En `🔍 Consulta` (`esModoVista === true`):**
     - **Solo lectura limpia:**
       - Botón **`▶ Animar`** compacto en la barra superior de Consulta cuando hay una red seleccionada (`activeNetName`) para ver el recorrido de sus pads paso a paso.
       - Botón **`🎬 Secuencias`** visible **únicamente si `secuencias.length > 0`** en el sector activo. Al elegir una secuencia, muestra una mini-barra flotante discreta (`▶ / ⏸`, `0.5x | 1x`, `🔁`, `✕`) y la cartela informativa del paso actual y componente puente.
       - **Prohibido** mostrar controles para crear/borrar secuencias ni el botón de **`🎥 Exportar Video`**.
   - **En `🩺 Diagnóstico` (`esModoDiagnostico === true`):**
     - Cero controles de creación o exportación de video. Solo un botón discreto **`🎬 Secuencias`** (solo lectura, únicamente si `secuencias.length > 0`) por si el técnico necesita recordar el orden de carga/encendido mientras mide.

---

### PASO 5: Exportador de Video `.webm` 100% Cliente (`utils/boardviewVideoExporter.js`) — Exclusivo de `🛠️ Estudio`

Crear un módulo puro y autocontenido `utils/boardviewVideoExporter.js` (0 dependencias externas, 0 llamadas a backend):
1. Función `exportarVideoAnimacionBoardview({ imgUrl, placaSize, componentesVisibles, rutasRedes, pasos, obtenerCategoriaInfo, nombreArchivo, fps = 30, onProgreso })`:
   - **Solo invocable desde `🛠️ Estudio` (`puedeEditarMapa === true`)**.
   - Carga la imagen de la placa con `img.crossOrigin = 'anonymous'`.
   - Calcula un `<canvas>` de `1280×720` (o proporcional manteniendo relación de aspecto) y dibuja en cada frame (`30 FPS`):
     1. Foto de la placa centrada con fondo `#05070d`.
     2. Pads de los componentes visibles (resaltando los pads de la red en curso y el componente puente al cambiar de red).
     3. Trazas ya recorridas (sólidas) + traza en progreso (animada suavemente con el chaflán de 45° exacto de `construirPathPcbChaflan` usando `Path2D(pathD)`).
     4. Overlay limpio inferior/superior con nombre de la secuencia, paso actual (`1/3`), nombre de la red y etiqueta descriptiva.
   - Graba con `MediaRecorder` (`video/webm;codecs=vp9` con fallback a `vp8`), recolecta chunks en memoria y descarga el archivo `.webm` automáticamente al finalizar.
   - Limpia el stream y el canvas al terminar o si el usuario cancela.
2. **Actualizar el Menú de Ayuda (`pages/index.js` y modal `?` de `VisorMapeoPCB.js`):**
   - Documentar `Ctrl + Alt + D` / `Ctrl + Alt + Shift + D` (copia con eje bloqueado), `⇄ Invertir Flujo`, `▶ Animar`, `🎬 Secuencias` y `🎥 Exportar Video`, así como el clic en fondo vacío para deseleccionar en `🔍 Consulta`.

---

## 4. Checklist de Validación Final

- [ ] **Modo Consulta:** Hacer clic en el fondo vacío deselecciona el pad activo; arrastrar sigue haciendo paneo normalmente; `Esc` también deselecciona.
- [ ] **`Ctrl + D` con eje bloqueado:** `Ctrl + Alt + D` (y `Ctrl + Alt + Shift + D`) alinea el clon exactamente en horizontal o vertical respecto al original; `Ctrl + D` normal se imanta suavemente si está cerca del eje.
- [ ] **Colores y Categorías:** `USB_THM` se clasifica en `sensado` (cian) y `CC1`/`CC2` en `comunicacion` (índigo); las pistas activas muestran su color real de red con riel negro y pulso blanco de alto contraste.
- [ ] **Sentido de Flujo:** Todas las aristas de una cadena `1→2→3→4→5` fluyen en el mismo sentido continuo, y `⇄ Invertir Flujo` revierte la dirección instantáneamente y se guarda en Firestore.
- [ ] **Animación Secuencial y Separación por Modos:** `▶ Animar` recorre los pads uno por uno; en secuencias multi-red, al cruzar un componente/IC donde cambia el nombre de red, resalta el componente puente y continúa en la siguiente red. En `🔍 Consulta` solo permite reproducir (sin edición ni exportación); `🎥 Exportar Video` aparece únicamente en `🛠️ Estudio`.
- [ ] **Exportar Video:** Descarga un `.webm` fluido a 30 FPS directamente desde el navegador sin tocar Vercel ni Firebase Storage.
- [ ] **Rendimiento y Cuota Gratis:** 0 `drop-shadow` animados, 0 escrituras extra a Firestore durante reproducción, 100% retrocompatible con proyectos ya guardados.
