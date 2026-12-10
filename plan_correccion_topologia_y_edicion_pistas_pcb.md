# Plan de Implementación: Corrección de Orden de Continuidad, Topología Editable de Pistas y Eliminación de Tramos en Boardview

Este documento resume la **auditoría técnica** del problema observado en el trazado de pistas PCB y presenta las **opciones de solución** junto con un **plan de implementación paso a paso** listo para entregarse a otro modelo de IA.

---

## 1. Auditoría: Causas Raíz Exactas en el Código Actual

Tras revisar `components/BoardviewRatsnest.jsx`, `components/VisorMapeoPCB.js` y `pages/index.js`, se identificaron **3 causas raíz concretas**:

1. **El orden en que el técnico dibuja los pads se descarta por completo (`components/BoardviewRatsnest.jsx`, líneas 29–64):**
   - La función `construirMstPrim(pads)` **reordena los pads alfabéticamente por `padKey`** (`pendientes.sort((a, b) => a.padKey.localeCompare(b.padKey))`) y luego calcula un **Árbol de Expansión Mínima (MST de Prim)** usando únicamente distancia Manhattan (`|dx| + |dy|`).
   - **Consecuencia:** Aunque el técnico dibuje los pads siguiendo la continuidad real en orden `1 → 2 → 3 → 4 → 5`, si el pad `5` queda geométricamente en el centro entre `1`, `2` y `4`, el algoritmo MST **impone a la fuerza** las conexiones `1–5`, `5–2`, `5–4` y `4–3`, rompiendo el recorrido físico real (`2 → 3`).

2. **No existe edición de topología (no se pueden eliminar ni reconectar tramos individuales):**
   - Actualmente `rutasRedes[rutaNetKey]` solo almacena los codos intermedios (`nodos`) de las aristas que `construirMstPrim` decidió previamente.
   - **Consecuencia:**
     - No es posible **eliminar una línea errónea** (ej. borrar `1–5` o `5–2`).
     - No es posible **crear una conexión específica** (ej. unir `2` con `3`).
     - Cuando varias pistas convergen en un mismo pad (como el pad `5` en el ejemplo), el usuario no tiene manera limpia de deshacer ese nodo ni de evitar que dos tramos se superpongan visualmente; la única opción hoy es `↺ Resetear Pista`, que borra todos los ajustes de toda la red pero vuelve al mismo MST erróneo.

3. **Falta de herramientas por tramo en `BoardviewRatsnest.jsx`:**
   - El arrastre actual (`iniciarArrastreSegmento`, líneas 450–490) solo desliza segmentos de una arista fija y permite insertar puentes con `Alt+Arrastrar` o doble clic, pero no ofrece menú/acción para **eliminar un tramo**, **restaurar un solo tramo** ni **conectar manualmente Pad A → Pad B**.

---

## 2. Garantía sobre los Datos Ya Guardados (Retrocompatibilidad)

> **¿Se pierde lo que ya se guardó?** **NO. 0% pérdida de datos.**

- Todos los componentes, coordenadas `(x, y)`, `netName` y mediciones (`valorSano*`, `valorActual*`) viven en `sectores[sectorPlaca].componentes` (independientes de las líneas visuales).
- Los componentes nuevos se agregan en orden cronológico al array `componentes` con `id: pin_${Date.now()}` (`VisorMapeoPCB.js`, líneas 2112 y 2143), por lo que el orden en que fueron creados ya está preservado.
- El nuevo esquema de `rutasRedes` será **100% retrocompatible** con las redes guardadas anteriormente: las redes antiguas seguirán cargando sin errores y podrás corregir su trazado en segundos sin volver a dibujar ningún pad ni perder mediciones.

---

## 3. Opciones de Solución Evaluadas

### Opción A — Selector Rápido de Modo (`Secuencial 1→N` vs `Auto MST`) *(Básica)*
- **Qué hace:** Permite elegir por red si las pistas se conectan en el orden de creación (`1→2→3→4→5`) o por cercanía (`MST`).
- **Pros:** Muy rápida de implementar; resuelve de inmediato recorridos lineales sin ramificaciones.
- **Contras:** No resuelve ramificaciones reales en `"T"` o `"Y"`, ni permite eliminar una línea puntual ni corregir si el técnico dibujó un pad fuera de orden.

### Opción B — Editor de Topología Editable de Pistas + Modos Rápidos *(RECOMENDADA — Flujo Profesional Coherente)*
Separa limpiamente la **Red Eléctrica (`netName`)** (continuidad y mediciones) de la **Topología Visual de Pistas (`_aristas` + `_nodos`)** y combina lo mejor de ambos mundos:
1. **3 Modos de Trazado por Red:**
   - `🔢 Secuencial (1→N)`: Une los pads en el orden exacto en que se crearon/agregaron (`1→2→3→4→5`).
   - `⚡ Auto (MST)`: Árbol de expansión mínima por cercanía (útil para redes rápidas).
   - `✏️ Manual (Topología Libre)`: El usuario tiene control total de qué pad se une con qué pad.
2. **Acciones Coherentes en Modo Estudio (`🛠️`) cuando hay una Red Activa:**
   - **🔗 Conectar Pads (Modo Enlace de Pista):** Al activar el botón `🔗 Unir Pistas` en la barra de la red activa, hacer clic en `Pad A` → `Pad B` (ambos de la misma red) crea la pista ortogonal `A↔B` (y evita duplicados si ya existe). Hacer clic en `Pad C` continúa encadenando `B→C` automáticamente (flujo continuo rapidísimo: 4 clics para `1→2→3→4→5`), y `Esc` o clic en vacío termina la cadena.
   - **🗑️ Eliminar una Pista Puntual:** Al pasar el cursor sobre cualquier tramo de la red activa en Modo Estudio, se muestra un botón discreto `✕` (o **clic derecho sobre la pista** / **clic + tecla `Supr`/`Delete`**) que **elimina únicamente esa conexión** (pasa la red automáticamente a modo `manual` conservando las demás aristas intactas). Nunca borra los pads ni sus mediciones.
   - **🧹 Limpiar Pistas de la Red:** Borra solo las líneas visuales de la red activa (`_modo: 'manual', _aristas: []`) dejando todos los pads intactos para volver a unirlos exactamente como el técnico quiera.
   - **Prevención de Dobles Líneas / Superposición:**
     - El grafo impide aristas duplicadas (`A↔B` y `B↔A` se normalizan a la misma clave canónica `edgeKey`).
     - Si una pista errónea pasaba por un pad intermedio (como el pad `5`), ya no hay que "esconderla" debajo de otra: simplemente se elimina ese tramo y se conecta el par correcto (`2↔3`).
   - **Conserva el Deslizamiento Ortogonal 90°/45°:** Todas las aristas (secuenciales, MST o manuales) siguen teniendo deslizamiento paralelo de segmentos y puentes locales (`Alt+Arrastrar` o doble clic), más un botón/clic derecho para resetear los codos de **un solo tramo** sin afectar el resto de la red.

### Opción C — Dibujo Libre de Polilíneas sin Anclaje Automático *(No recomendada)*
- **Qué hace:** Dibujar líneas libres punto a punto estilo editor gráfico.
- **Contras:** Lento para el flujo diario del taller; si se reubica un pad o componente SMD, las pistas quedan sueltas y desalineadas.

> **👉 Recomendación para el modelo implementador:** Implementar la **Opción B (Editor de Topología Editable + Modos Rápidos Secuencial/MST/Manual)**.

---

## 4. Plan de Implementación Detallado (Opción B — Para Otro Modelo de IA)

### PASO 1: Esquema Retrocompatible de `rutasRedes` (Sin Romper Datos Guardados)

En `components/BoardviewRatsnest.jsx`, crear un helper puro `normalizarConfigRutaNet(rawConfig)` que soporte tanto el formato anterior como el nuevo:

- **Formato antiguo (legacy):**
  ```json
  {
    "pin_101:1__smd_205:1": [{ "x": 310, "y": 145 }, { "x": 420, "y": 145 }]
  }
  ```
  Se interpreta automáticamente como:
  ```js
  {
    modo: 'mst',
    aristas: null,
    nodos: rawConfig
  }
  ```
- **Formato nuevo (extendido):**
  ```json
  {
    "_modo": "manual",
    "_aristas": [
      "pin_1:1__pin_2:1",
      "pin_2:1__pin_3:1",
      "pin_3:1__pin_4:1",
      "pin_4:1__pin_5:1"
    ],
    "_nodos": {
      "pin_2:1__pin_3:1": [{ "x": 310, "y": 480 }, { "x": 450, "y": 480 }]
    }
  }
  ```
  Valores válidos de `_modo`: `'secuencial' | 'mst' | 'manual'`.

**Reglas de seguridad del esquema:**
1. Si una red nueva **no tiene entrada** en `rutasRedes`, usar `'secuencial'` (o `'mst'` si se prefiere mantener compatibilidad visual en proyectos viejos; **recomendado:** usar `'mst'` cuando hay datos legacy y ofrecer `'secuencial'` con 1 clic, o usar `'secuencial'` por defecto para redes nuevas sin configuración). *Para máxima previsibilidad en el flujo del usuario que mide continuidad paso a paso, usar `'secuencial'` como predeterminado cuando no exista `_modo` ni nodos legacy, y `'mst'` si detecta nodos legacy sin `_modo`.*
2. Si un pad fue eliminado del mapa posteriormente, al resolver `_aristas` en modo `'manual'`, filtrar automáticamente cualquier `edgeKey` cuyos extremos (`pIni` o `pFin`) ya no existan en `grupo.puntos`.

---

### PASO 2: Generadores de Topología en `components/BoardviewRatsnest.jsx`

1. **Agregar `crearEdgeKey(padA, padB)` canónico:**
   ```js
   export function crearEdgeKey(padKeyA, padKeyB) {
     return padKeyA < padKeyB ? `${padKeyA}__${padKeyB}` : `${padKeyB}__${padKeyA}`;
   }
   ```
2. **Agregar `construirCadenaSecuencial(pads)`:**
   - **NO ordenar alfabéticamente.** Respetar el orden exacto en que aparecen los pads en `componentesVisibles` (que corresponde al orden cronológico de creación en `VisorMapeoPCB.js`).
   - Para `i = 0` hasta `pads.length - 2`, conectar `pads[i]` con `pads[i + 1]`:
     ```js
     function construirCadenaSecuencial(pads) {
       if (!pads || pads.length < 2) return [];
       const aristas = [];
       const vistos = new Set();
       for (let i = 0; i < pads.length - 1; i++) {
         const u = pads[i];
         const v = pads[i + 1];
         if (u.padKey === v.padKey) continue;
         const [pIni, pFin] = u.padKey < v.padKey ? [u, v] : [v, u];
         const edgeKey = `${pIni.padKey}__${pFin.padKey}`;
         if (vistos.has(edgeKey)) continue;
         vistos.add(edgeKey);
         aristas.push({ edgeKey, pIni, pFin });
       }
       return aristas;
     }
     ```
3. **Agregar `construirAristasManuales(pads, edgeKeysGuardados)`:**
   - Crear un `Map` de `padKey -> padObj` a partir de `pads`.
   - Recorrer `edgeKeysGuardados` (usando un `Set` para evitar duplicados).
   - Separar `edgeKey.split('__')` en `[kA, kB]`. Si ambos existen en el `Map` y `kA !== kB`, construir `{ edgeKey: crearEdgeKey(kA, kB), pIni, pFin }`.
   - Si `edgeKeysGuardados` es `[]`, retornar `[]` (permite tener la red limpia mientras el usuario conecta manualmente sus pistas).
4. **Conectar la resolución en `useMemo` dentro de `BoardviewRatsnest.jsx` (líneas 413–444):**
   - Leer `const configNet = normalizarConfigRutaNet(rutasRedes?.[grupo.rutaNetKey]);`
   - Seleccionar `aristasBase`:
     - Si `configNet.modo === 'manual'` y `Array.isArray(configNet.aristas)`: usar `construirAristasManuales(grupo.puntos, configNet.aristas)`.
     - Si `configNet.modo === 'mst'`: usar `construirMstPrim(grupo.puntos)`.
     - En caso contrario (`'secuencial'`): usar `construirCadenaSecuencial(grupo.puntos)`.
   - Leer los codos guardados de cada arista desde `configNet.nodos[arista.edgeKey]`.

---

### PASO 3: Eliminación Individual de Tramos y Reseteo de Codos por Tramo en `BoardviewRatsnest.jsx`

Agregar las nuevas props a `BoardviewRatsnest`:
- `onEliminarArista = null` — `(rutaNetKey, edgeKey, aristasActualesKeys) => void`
- `onResetearNodosArista = null` — `(rutaNetKey, edgeKey) => void`
- `modoConectarPistas = false` — booleano para ocultar los controles de deslizamiento mientras el usuario está haciendo clic en pads para unir pistas (evita conflictos de clic).
- `padOrigenConexion = null` — `{ padKey, x, y }` opcional para dibujar una línea guía punteada desde el pad origen mientras el usuario elige el pad destino.

**Interacciones sobre cada arista de la red activa (cuando `mostrarControles && ruta.esActiva && !modoConectarPistas`):**
1. **Selección / Hover de tramo + Botón `✕` para eliminar la pista:**
   - Al hacer clic en un segmento (o mantener hover sobre una arista), mostrar un botón circular rojo discreto (`✕`, `r=7`, `cursor: 'pointer'`) en el punto medio del segmento más largo de esa arista (o en el segmento en hover).
   - Al hacer clic en `✕` **o hacer clic derecho (`onContextMenu`) sobre cualquier segmento de esa arista**:
     - Invocar `e.preventDefault(); e.stopPropagation();`
     - Si es clic en `✕` (o acción "Eliminar tramo"): llamar `onEliminarArista(ruta.rutaNetKey, arista.edgeKey, ruta.aristas.map(a => a.edgeKey))`.
     - **Efecto inmediato:** La red pasa a `_modo: 'manual'` con todas las aristas actuales *excepto* `arista.edgeKey`, y se borran los `_nodos[arista.edgeKey]` huérfanos. Se guarda snapshot en historial (`Ctrl+Z` lo deshace al instante).
2. **Atajo `Shift + Clic` o botón `↺` en tramo con codos manuales:**
   - Si `arista.tieneManual` es `true`, permitir restaurar solo los codos de esa arista (`onResetearNodosArista(ruta.rutaNetKey, arista.edgeKey)`) sin borrar la conexión ni afectar las demás aristas.
3. **Indicador visual de orden (opcional pero muy útil en Modo Estudio):**
   - Cuando el modo de la red activa es `'secuencial'` o cuando `modoConectarPistas === true`, mostrar una pequeña insignia numerada (`1`, `2`, `3`, `4`, `5`) al lado de cada pad de la red activa para que el técnico vea de un vistazo el orden real de continuidad.

---

### PASO 4: Flujo Coherente de Conexión Manual de Pistas en `components/VisorMapeoPCB.js`

1. **Estados nuevos en `VisorMapeoPCB.js`:**
   ```js
   const [modoConectarPistas, setModoConectarPistas] = useState(false);
   const [padOrigenConexion, setPadOrigenConexion] = useState(null); // { padKey, x, y, netNorm }
   ```
   - Al presionar `Escape`, cambiar de herramienta (`tool`), cambiar de cara (`caraPlaca`), cambiar de sector o deseleccionar la red activa, limpiar `modoConectarPistas = false` y `padOrigenConexion = null`.

2. **Handlers de gestión de topología (junto a `actualizarRutaArista` en líneas 2928–2966):**
   - **`actualizarRutaArista(rutaNetKey, edgeKey, nuevosNodos)`:**
     - Actualizar para escribir dentro de `_nodos` preservando `_modo` y `_aristas` si ya existen (o manteniendo la estructura normalizada).
   - **`cambiarModoTopologiaRed(nuevoModo)`:**
     - Cambia `_modo` de la red activa entre `'secuencial'`, `'mst'` y `'manual'`.
     - Si cambia a `'secuencial'` o `'mst'`, conserva `_nodos` compatibles (o limpia `_nodos` si el usuario confirma) y limpia `_aristas` para que se recalculen con el modo elegido.
     - Guarda snapshot en `guardarSnapshotHistorial()`.
   - **`eliminarAristaRed(rutaNetKey, edgeKey, aristasActualesKeys)`:**
     - Guarda snapshot en `guardarSnapshotHistorial()`.
     - Toma `aristasActualesKeys` (la lista actual de aristas visibles de esa red), filtra fuera `edgeKey`, elimina `edgeKey` de `_nodos`, y guarda `{ _modo: 'manual', _aristas: nuevasAristas, _nodos }`.
     - Muestra aviso inline: `🗑️ Tramo eliminado (Ctrl+Z para deshacer).`
   - **`conectarDosPadsEnRed(padA, padB, aristasActualesKeys)`:**
     - Verifica que `padA.padKey !== padB.padKey` y que ambos pertenezcan a la misma `activeNetName`.
     - Calcula `edgeKey = crearEdgeKey(padA.padKey, padB.padKey)`.
     - Si `edgeKey` ya existe en `aristasActualesKeys`: muestra aviso `ℹ️ Esos dos puntos ya están unidos.` (no duplica líneas).
     - Si no existe: guarda snapshot en `guardarSnapshotHistorial()` y agrega `edgeKey` a `_aristas` con `_modo: 'manual'`.
   - **`limpiarPistasRedActiva()`:**
     - Guarda snapshot en `guardarSnapshotHistorial()`.
     - Establece `rutasRedes[rutaNetKey] = { _modo: 'manual', _aristas: [], _nodos: {} }`.
     - Activa automáticamente `setModoConectarPistas(true)` para que el técnico pueda hacer clic en `1 → 2 → 3 → 4 → 5` de corrido y reconstruir la pista en 3 segundos.

3. **Interacción al hacer clic en un pad cuando `modoConectarPistas === true`:**
   - En el handler `onMouseDown` / `onClick` de los pads en `VisorMapeoPCB.js` (alrededor de la línea 4955–5050):
     - Si `modoConectarPistas && puedeEditarMapa && activeNetName`:
       - `e.stopPropagation();`
       - Verificar si el pad clicado pertenece a `activeNetName` (comparando con `normalizarNetName`).
       - Si **NO** pertenece a la red activa: mostrar aviso inline `⚠️ Este pad pertenece a otra red. Selecciona un pad de ${activeNetName}.`
       - Si **SÍ** pertenece:
         - Si `!padOrigenConexion`: fijar `setPadOrigenConexion(padInfo)` (resaltando el pad origen con un anillo pulsante).
         - Si ya había `padOrigenConexion`:
           - Si clicó el mismo pad origen: deseleccionar `setPadOrigenConexion(null)` (permite empezar una nueva rama desde otro pad, ideal para bifurcaciones en `"T"`).
           - Si clicó otro pad de la misma red: llamar `conectarDosPadsEnRed(padOrigenConexion, padInfo, aristasActualesKeys)` y actualizar `setPadOrigenConexion(padInfo)` para **encadenar automáticamente** el siguiente tramo (`1 → 2 → 3 → 4 → 5` sin volver a tocar el origen).

4. **Barra de Controles Compacta en la Zona de `Línea Activa` (`VisorMapeoPCB.js`, líneas 4194–4219):**
   Solo visible cuando `puedeEditarMapa && activeNetName && esRedPropagable(activeNetName)`:
   - **Selector compacto de topología:**
     - `🔢 1→N` (Secuencial)
     - `⚡ Auto` (MST)
     - `✏️ Manual` (se marca automáticamente al agregar o borrar un tramo)
   - **Botón `🔗 Unir Pistas` (toggle de `modoConectarPistas`):**
     - Cuando está activo, cambia a color verde/cian brillante (`🔗 Conectando… (Esc salir)`) y muestra un mini-banner de ayuda: *"Clic en Pad 1 → Pad 2 → Pad 3… Clic en el mismo pad para iniciar otra rama."*
   - **Botón `🧹 Limpiar Pistas`:**
     - Borra solo las líneas de esa red y entra en modo `🔗 Unir Pistas` listo para trazar desde cero.
   - **Botón `↺ Reset Codos`:**
     - Mantiene la topología (`_aristas` y `_modo`), solo limpia `_nodos` para devolver las curvas/desvíos a ortogonal limpio.

---

### PASO 5: Persistencia y Deshacer/Rehacer (`Ctrl+Z` / `Ctrl+Y`)

- **No requiere cambios en Firebase ni en `pages/index.js`:** `rutasRedes` ya se persiste dentro de `sectores[sectorPlaca].rutasRedes` en:
  - Auto-persistencia `onCambios` (`VisorMapeoPCB.js`, línea 1009).
  - Guardado manual `ejecutarGuardadoManualBoardview` (`VisorMapeoPCB.js`, línea 3012).
  - Cambio/reasignación de sector (`VisorMapeoPCB.js`, líneas 3056, 3142, 3165).
  - Historial `guardarSnapshotHistorial` / Undo / Redo (`VisorMapeoPCB.js`, líneas 706–735).
- **Tamaño en Firestore:** `_aristas` guarda solo strings cortos (`"pin_1:1__pin_2:1"`), ocupando ~25 bytes por tramo. 100% seguro para la cuota gratuita de Firebase Spark.

---

### PASO 6: Duplicado Rápido de Componentes (`Ctrl + D` y `Ctrl + Shift + D`) en Posición del Cursor

Implementar en `components/VisorMapeoPCB.js` la **Opción 3 (Híbrida) + Posición del Cursor**:

1. **Rastrear la última posición del cursor sobre el lienzo SVG (sin re-renderizar React):**
   - Crear un `ref`: `const lastMouseCanvasPosRef = useRef(null);`
   - En `handleMouseMove` (`components/VisorMapeoPCB.js`, línea ~`1782`), después de `const coords = getCanvasCoords(e);`, guardar:
     ```js
     lastMouseCanvasPosRef.current = { x: coords.x, y: coords.y };
     ```
   - En el contenedor `svgContainerRef` (`onMouseLeave`), poner `lastMouseCanvasPosRef.current = null;` para saber cuando el cursor salió del lienzo.

2. **Crear función `duplicarComponenteSeleccionado(conMismaRed = false)` en `components/VisorMapeoPCB.js`:**
   - Validar: `if (!puedeEditarMapa || !selectedCompId) return;`
   - Buscar `const orig = componentes.find(c => c.id === selectedCompId); if (!orig) return;`
   - Calcular **posición destino**:
     - Si `lastMouseCanvasPosRef.current` existe (cursor dentro del lienzo), centrar el clon en el cursor:
       `destX = Math.round(lastMouseCanvasPosRef.current.x - (orig.w || 20) / 2)`
       `destY = Math.round(lastMouseCanvasPosRef.current.y - (orig.h || 20) / 2)`
     - Si el cursor está fuera del lienzo, usar desplazamiento clásico:
       `destX = Math.round(orig.x + 14)`
       `destY = Math.round(orig.y + 14)`
   - Generar **nombre correlativo único** usando `TIPO_ABREVIATURAS[orig.tipo] || 'C'`:
     - Calcular el siguiente número libre para ese prefijo dentro de `componentes` (por ejemplo, si existe `TP1..TP5` → `TP6`; si es SMD `C1401..C1404` → `C1405`).
   - Construir los **pads del clon**:
     - **Modo Molde Limpio (`conMismaRed === false`, atajo `Ctrl + D`):**
       - Mantiene `id`, `x_rel`, `y_rel`, `w`, `h`, `forma`, `tipo`.
       - Si el pad original era `GND` / `NC` (`tipo === 'GND'` o `normalizarNetName(pad.netName) === 'GND'` o `'NC'`), conserva `'GND'` / `'NC'`.
       - Para los demás pads: genera un `netName` limpio nuevo (`orig.pads.length === 1 ? nombreNuevo : `${nombreNuevo}_P${pad.id}``), limpia todas las mediciones (`valorSano*` y `valorActual*` a `'---'`), y **elimina `fpcRef`** y `categoria`/`colorCustom` para que no se conecte a la red anterior.
     - **Modo Clon de Continuidad (`conMismaRed === true`, atajo `Ctrl + Shift + D`):**
       - Mantiene `netName`, `tipo`, `categoria`, `colorCustom` y `valorSano*` del pad original (ideal cuando el técnico está midiendo continuidad a lo largo de una misma pista).
       - Limpia `valorActual*` a `'---'` y **elimina `fpcRef`** (para no duplicar vínculos físicos del conector FPC).
   - Guardar snapshot con `guardarSnapshotHistorial()`, agregar el nuevo componente (`id: `${orig.tipo === 'TestPoint' || orig.tipo === 'Pin_FPC' ? 'pin' : 'smd'}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}``, `cara: orig.cara || caraPlaca`) al final de `componentes` (preservando el orden cronológico para `🔢 1→N`), y seleccionarlo automáticamente (`setSelectedCompId(nuevoComp.id)` y `setSelectedPadId(nuevoComp.pads[0]?.id || '1')`).
   - Mostrar aviso inline breve:
     - `Ctrl + D`: `📋 Molde duplicado: ${nombreNuevo}`
     - `Ctrl + Shift + D`: `🔗 Clon de continuidad creado: ${nombreNuevo} (${redPrincipal})`

3. **Registrar atajo en `handleKeyDown` (`components/VisorMapeoPCB.js`, líneas ~`757-812`):**
   - **Antes** de cualquier otra lógica, verificar que no esté escribiendo en un input (`INPUT`, `TEXTAREA`, `SELECT`):
     ```js
     if ((e.ctrlKey || e.metaKey) && (e.key === 'd' || e.key === 'D')) {
       e.preventDefault(); // Bloquea "Añadir a marcadores" del navegador
       if (puedeEditarMapaRef.current && selectedCompId) {
         duplicarComponenteSeleccionado(Boolean(e.shiftKey));
       }
       return;
     }
     ```
   - *(Usar refs actualizados para `puedeEditarMapa` y la función `duplicarComponenteSeleccionado`, igual que `guardarManualRef`, `avanzarRef` y `retrocederRef` en las líneas 764–794).*

---

### PASO 7: Actualizar el Menú de Ayuda (`❓ Guía Rápida`) con Todas las Nuevas Funciones y Atajos

1. **En `pages/index.js` (`modalAyudaSeccionAbierto`, objeto `guias.boardview`, líneas ~`3879-3894`):**
   Actualizar tanto `pasos` como `atajos` para explicar de forma clara al técnico cómo funciona cada nueva herramienta:
   - **`pasos` de `guias.boardview`:**
     - Explicar los 3 modos de vista (`🔍 Consulta`, `🩺 Diagnóstico`, `🛠️ Estudio`).
     - Explicar el **Trazado y Edición de Pistas (Estudio):**
       *"En 🛠️ Estudio, selecciona cualquier red para cambiar su trazado entre 🔢 1→N (orden en que dibujaste los puntos), ⚡ Auto (cercanía) o ✏️ Manual. Usa 🔗 Unir Pistas para conectar puntos en cadena haciendo clic (clic en el mismo pad abre otra rama en 'T'), ✕ o clic derecho sobre un tramo para eliminar solo esa línea, y 🧹 Limpiar Pistas para rehacer la red desde cero."*
     - Explicar el **Ajuste de Codos y Puentes:**
       *"Arrastra cualquier tramo recto para deslizarlo en paralelo sin tapar otros pads; usa Alt+Arrastrar o doble clic en un tramo largo para crear un puente ortogonal."*
   - **`atajos` de `guias.boardview`:**
     - `Ctrl + D`: Duplicar componente seleccionado como **molde limpio** (mismo tamaño/forma, red nueva) en la posición del cursor.
     - `Ctrl + Shift + D`: Duplicar componente heredando la **misma red y valores sanos** (ideal para seguir continuidad) en la posición del cursor.
     - `R`: Rotar componente seleccionado 90° (Estudio).
     - `Clic derecho / ✕ en tramo`: Eliminar solo esa pista de la red activa (Estudio).
     - `Alt + Arrastrar / Doble clic en tramo`: Crear puente ortogonal para esquivar pads.
     - `Ctrl + Z / Ctrl + Y`: Deshacer / Rehacer (incluye pistas, nodos y duplicados).
     - `Ctrl + S`: Guardar Boardview manualmente.
     - `← / →`: Navegar pads en Medir en Orden.
     - `Enter (en Medición Actual)`: Guarda (convierte `,` en `.`) y avanza.
     - `Shift (al dibujar)`: Alinea pines rectos.
     - `Esc`: Salir de Unir Pistas, estampado, medición guiada o dibujo.

2. **Botón rápido `❓` dentro de la barra superior de `components/VisorMapeoPCB.js` (Recomendado):**
   - Actualmente el botón `?` solo está en la pantalla previa (`pages/index.js` línea 3820). Agregar un botón compacto `?` en la barra superior de `VisorMapeoPCB.js` (visible en Estudio y Diagnóstico) que abra un modal compacto con esta misma guía de atajos y funciones sin tener que salir del plano PCB.

---

## 5. Checklist de Verificación Final

- [ ] **Retrocompatibilidad total:** Abrir un modelo guardado previamente con `rutasRedes` antiguo carga sin errores, conserva todos los pads y mediciones, y permite editar o limpiar sus pistas inmediatamente.
- [ ] **Caso de las 5 posiciones (`1→2→3→4→5`):** Al seleccionar la red y elegir `🔢 1→N` (o limpiar pistas y hacer clic en `1→2→3→4→5`), la línea une exactamente `1→2`, `2→3`, `3→4`, `4→5` (incluyendo el tramo inferior `2→3`) sin unir erróneamente `1` con `5`.
- [ ] **Eliminación individual de tramos:** En Modo Estudio, hacer clic en `✕` o clic derecho sobre un tramo elimina **solo esa línea**, sin borrar pads ni mediciones, y `Ctrl+Z` la restaura.
- [ ] **Ramificaciones en "T" sin líneas duplicadas:** Se pueden conectar múltiples ramas desde un mismo pad (clic en el mismo pad para reiniciar origen y conectar otra rama) y el sistema bloquea la creación de aristas duplicadas `A↔B`.
- [ ] **Duplicado `Ctrl + D` y `Ctrl + Shift + D`:** Al presionar `Ctrl + D` con un componente seleccionado no abre marcadores del navegador; crea un molde limpio justo en la posición del cursor (o `+14px` si el cursor está fuera). `Ctrl + Shift + D` hereda la red y valores sanos sin copiar `fpcRef`. `Ctrl + Z` deshace ambos.
- [ ] **Menú de Ayuda actualizado:** El modal `?` en `pages/index.js` y el botón `?` dentro de `VisorMapeoPCB.js` muestran todas las combinaciones (`Ctrl+D`, `Ctrl+Shift+D`, `R`, `Ctrl+Z/Y`, `Ctrl+S`, `Alt+Arrastrar`, `Esc`) y explican el flujo de pistas.
- [ ] **Modo Consulta (`🔍 Consulta`) intacto:** En modo consulta no aparecen botones de edición ni cruces `✕`, pero se renderiza exactamente la topología guardada por el técnico (con animación fluida y bajo consumo de CPU).
