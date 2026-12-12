# Plan de Implementación Maestro: Rediseño IDE Profesional (Estilo BoarDray), Vista 3D Procedural con Etiquetas, Inspector "Dónde Medir", Paleta Semántica de 16 Buses e Importador CAD Boardview (`.brd` / `.bvr` / `.asc`)

Este documento ha sido diseñado para que **cualquier modelo de IA de programación** pueda ejecutar la evolución visual y arquitectónica de **Mi Diagnóstico (`VisorMapeoPCB.js` y módulos asociados)** paso a paso, llevando el **Modo Consulta (`esModoVista`)** al estándar industrial de plataformas como **BoarDray / FlexBV**, **sin perder ninguna herramienta única de hardware** (Multímetro USB WebHID UT61E+, Auto-Hold, 4 escalas verificadas, Secuencias Animadas y Exportación de Video `.webm`) y respetando estrictamente las reglas de **`AGENTS.md`** (**$0 Vercel Hobby + $0 Firebase Spark + 60 FPS en PCs modestas de taller sin GPU dedicada + 0% CPU en reposo + 100% retrocompatibilidad**).

---

## 1. Diagnóstico Arquitectónico Verificado en el Código Actual

1. **Por qué el Modo Consulta actual (`esModoVista === true` en `components/VisorMapeoPCB.js`) se percibe vacío o menos industrial:**
   - Al activar `cambiarModoOperacion('vista')` (líneas `382-391`), se oculta el panel lateral (`setSidebarAbierto(false)`), se oculta la barra inferior de capas (`!esModoVista` en línea `4640`) y no existe barra de estado inferior ni panel inspector de solo lectura. Solo queda una barra superior con múltiples emojis/degradados/bordes neón (`#00ffff`) y un lienzo con fondo cuadriculado (`#gridPattern`) donde la información aparece únicamente en un tooltip flotante (`hoveredComp`, línea `6680`).
   - En contraste, un IDE técnico moderno (como BoarDray) mantiene en Modo Consulta una **arquitectura limpia de 3 paneles con estética oscura mate (`#090a0c` / `#111317` / bordes `1px solid #1e222a`, cero emojis en la carcasa UI)**:
     1. **Barra global compacta (`38px`)** con buscador omnibox `Ctrl + K` y selector de disposición (`Placa + Esquema` | `Placa` | `Esquema`).
     2. **Viewport central 2D / 3D** con sub-barra flotante minimalista, píldora de llamada junto al pad seleccionado (`[ NOMBRE_RED × ]`), **navegador flotante inferior de pads de la línea (`< Anterior | 1 de N | Siguiente >`)** y barra inferior de filtros de capas (`28px`).
     3. **Inspector Técnico Derecho de Solo Lectura (`310px`)** centrado en resolver la reparación en mesa: **Valor del Pad (4 escalas)**, **Línea activa**, **Tarjeta "DÓNDE MEDIR"** (que prioriza automáticamente *Test Points* y *Capacitores/Resistencias accesibles* por encima de balls BGA ocultos bajo un IC), **Circuitos Integrados y Conectores en la línea**, y **Todos los pads de la línea**.
     4. **Barra de estado inferior (`22px`)** con telemetría de placa (`X pads · Y líneas · Z componentes`) y coordenadas `X / Y` en tiempo real sin provocar re-renders de React.

2. **Regla cromática clave (Colores Semánticos vs Selección):**
   - Actualmente `alimentacion` usa rojo (`#ef4444`, líneas `66` y `228`) y casi toda la interfaz usa cian neón (`#00ffff`).
   - En BoarDray, **el Gris se reserva para `GND` y el Rojo Coral (`#ef4444` / `#f87171`) se reserva EXCLUSIVAMENTE para resaltar el pad, la pista y los componentes de la selección activa**, mientras que las 16 familias de líneas (`Alimentaciones`, `I2C`, `USB`, `PCIe`, `Audio`, `Reset`, `Interrupción`, `Medida`, `UART`, `SPI`, `MIPI`, `RF / antena`, `Reloj`, `Habilitación`, `Power good`, `Depuración`) usan tonos mate/pastel diferenciados configurables por el usuario en `localStorage`.

3. **Falta de tipo `IC` (`Uxxxx`) en `TIPOS_COMPONENTE` y renderizado híbrido (Foto + Vector CAD):**
   - En `VisorMapeoPCB.js` (línea `35`), `TIPOS_COMPONENTE` solo incluye `['Capacitor', 'Resistencia', 'Diodo', 'Bobina', 'Pin_FPC', 'TestPoint', 'Transistor']`. Añadir `'IC'` (circuito integrado BGA/QFN con contorno y matriz opcional de pads) y `'Conector'` permite representar chips principales (`U1423`, `PMIC`, `CPU`) tanto al dibujar manualmente como al importar archivos Boardview CAD (`.brd`, `.bvr`, `.asc`, `.cad`) y extruirlos en la nueva **Vista 3D Procedural**.

---

## 2. Reglas Inquebrantables de Rendimiento y Plan Gratuito (`AGENTS.md`)

1. **Cero Modularización Monolítica en `VisorMapeoPCB.js`:** `VisorMapeoPCB.js` ya tiene `8,978` líneas. **PROHIBIDO** meter miles de líneas nuevas dentro de ese archivo. Todo módulo nuevo debe crearse en `components/boardview/` y `utils/` e importarse limpiamente.
2. **Cero Costo en Vercel Hobby y Firebase Spark:**
   - El motor 3D, el lector de archivos CAD (`.brd` / `.bvr` / `.asc`) y el visor split de esquemático/PDF deben ejecutarse **100% en el navegador del cliente**.
   - Los colores personalizados de las 16 familias de líneas se guardan en `localStorage` (`mhs_colores_lineas_v1`), **0 lecturas/escrituras en Firestore**.
   - Si el usuario carga un archivo CAD local grande (`10,000+ pads`), **NUNCA escribir esos 10,000 pads crudos dentro de un documento de Firestore** (límite de Firestore = `1 MiB` por documento y agotaría cuota). Los archivos CAD locales se abren en memoria / `IndexedDB` local del navegador (`idb_boardview_cache`), o si el administrador desea guardarlos en la nube, se suben comprimidos en `.json.gz` a **Firebase Storage** guardando únicamente la URL ligera (`cadFileUrl`) en el documento del modelo en Firestore.
3. **60 FPS en PCs Modestas y 0% CPU en Reposo:**
   - **En 3D (`Visor3DProceduralPCB.jsx`):** Renderizado WebGL **estrictamente bajo demanda (`renderOnDemand`)** — **NO usar un bucle `requestAnimationFrame` infinito cuando la cámara está quieta**. Solo re-renderizar un frame WebGL cuando el usuario orbita/hace zoom con el mouse o cambia la red seleccionada (**0% CPU/GPU en reposo**). Usar geometrías instanciadas (`THREE.InstancedMesh`) o geometrías fusionadas por lote para dibujar hasta `15,000` pads y `2,000` componentes SMD en **menos de 4 draw calls**, sin sombras dinámicas pesadas (`shadowMap` desactivado; usar iluminación direccional + ambiente suave).
   - **En 2D con placas CAD densas (`> 1,500 pads`):** Activar renderizado en `<canvas>` 2D con *Level of Detail (LOD)* (ocultar textos de pines minúsculos al alejar el zoom) en lugar de montar `12,000` nodos `<rect>` y `<text>` en el DOM SVG. Para sectores mapeados manualmente (`<= 1,500 pads`), mantener el motor SVG actual al 100% para conservar todas las herramientas de edición e interacción existentes.
   - **Coordenadas X/Y del cursor en la barra de estado inferior:** Actualizar mediante `useRef` (`statusCoordsRef.current.textContent = ...`), **jamás** con `useState` en `onMouseMove`.

---

## 3. Dependencias Ligeras Permitidas

Antes de iniciar la Fase 3 (Vista 3D), instalar únicamente `three` (sin wrappers pesados innecesarios para mantener compatibilidad total con React 19.2.4 y Next.js 16.2.4):

```powershell
npm install three
```
*(Nota: Usar `three` puro dentro de un `useEffect` con carga dinámica `next/dynamic` `{ ssr: false }` evita conflictos de versiones de peerDependencies entre `@react-three/fiber` y React 19, pesa menos y da control absoluto sobre el renderizado bajo demanda a 0% CPU en reposo).*

---

## 4. Plan de Ejecución Modular por Fases (Paso a Paso)

---

### FASE 1: Paleta Semántica de 16 Familias de Líneas + Reserva de Rojo para Selección (`utils/lineColorTheme.js` y `components/boardview/ModalColoresLineas.jsx`)

#### 1.1 Crear `utils/lineColorTheme.js`
1. Definir las **16 familias semánticas de hardware** inspiradas en el estándar industrial, con modo `"clasico"` (*Los de siempre*) y `"familias"` (*Agrupados por familia eléctrica*):
   - `alimentacion`: `'Alimentaciones'` — `#a38452` (Ocre dorado mate; ya NO usa rojo para no confundirse con selección/corto)
   - `i2c`: `'I2C'` — `#6ee787` (Verde menta)
   - `usb`: `'USB'` — `#56d4dd` (Cian suave)
   - `pcie`: `'PCIe'` — `#79a6f6` (Azul aciano)
   - `audio`: `'Audio'` — `#c49bff` (Lavanda)
   - `reset`: `'Reset'` — `#f47296` (Rosa coral)
   - `interrupcion`: `'Interrupción'` — `#b4e365` (Lima)
   - `medida`: `'Medida / ADC'` — `#f5c469` (Ámbar claro)
   - `uart`: `'UART'` — `#f0883e` (Naranja)
   - `spi`: `'SPI'` — `#eac54f` (Amarillo mostaza)
   - `mipi`: `'MIPI'` — `#db7ff2` (Orquídea)
   - `rf`: `'RF / Antena'` — `#9bb85c` (Oliva)
   - `reloj`: `'Reloj (CLK)'` — `#4fd1b5` (Turquesa)
   - `habilitacion`: `'Habilitación (EN)'` — `#eb8665` (Salmón)
   - `power_good`: `'Power Good'` — `#8cd0f8` (Celeste)
   - `depuracion`: `'Depuración (JTAG/SWD)'` — `#8b95a5` (Gris pizarra)
2. Definir constantes inmutables reservadas:
   - `COLOR_GND_RESERVADO = '#4b5563'` (Gris neutro)
   - `COLOR_SELECCION_RESERVADO = '#ef4444'` (Rojo selección activa sobre placa/3D)
3. Exportar `detectarFamiliaSemanticaNet(netName, pad)` que clasifique cualquier `netName` por expresiones regulares rápidas (`I2C|SDA|SCL` → `i2c`, `MIPI|DSI|CSI` → `mipi`, `SPI|MOSI|MISO|SCLK` → `spi`, `UART|TXD|RXD` → `uart`, `PCIE` → `pcie`, `USB|VBUS_USB|DP|DN|CC1|CC2` → `usb`, `CLK|XTAL` → `reloj`, `RST|RESET` → `reset`, `INT|EINT|IRQ` → `interrupcion`, `EN_|_EN|ENABLE` → `habilitacion`, `PG|PWRGD|POWER_GOOD` → `power_good`, `JTAG|SWD|DBG` → `depuracion`, `RF|ANT|BPI|RFFE` → `rf`, `AUD|SPK|RCV|EAR|MIC|I2S` → `audio`, `ADC|THERM|NTC|SENSE|ID` → `medida`, `VDD|VBAT|VPH|VCC|PP_|VREG|LDO|BUCK|BOOST|LEDA|AVDD|ELVDD` → `alimentacion`) manteniendo **100% compatibilidad hacia atrás** con las categorías anteriores (`alimentacion`, `comunicacion`, `control`, `sensado`, `actuadores`, `tierra`, `custom`).
4. Guardar y leer personalizaciones del usuario desde `localStorage` bajo la clave `'mhs_colores_lineas_v1'`.

#### 1.2 Crear `components/boardview/ModalColoresLineas.jsx`
1. Replicar la interfaz limpia en 2 columnas (`8 × 2`) con:
   - Conmutador superior: `Los de siempre` | `Por familias`.
   - Selector de color circular por cada una de las 16 líneas (bloqueando tonos rojos puros y grises oscuros con nota explicativa: *"GND sigue gris y el rojo queda reservado para la selección activa"*).
   - **Vista previa dual en vivo en la parte inferior:**
     - Mitad superior oscura (`#0b0d12` — *"Sobre la placa (siempre oscura)"*) con 5 trazos paralelos suaves.
     - Mitad inferior blanca (`#f8fafc` — *"Sobre el esquema (blanco)"*) con etiquetas de ejemplo (`PP_VDD_MAIN`, `UART1_TXD`, `I2C0_SDA`, `USB_DP`, `XTAL_24M`) subrayadas con su color respectivo.
   - Botones `Restablecer` y `Guardar colores`.

---

### FASE 2: Nuevo Layout IDE en Modo Consulta + Inspector "Dónde Medir" + Navegador de Pads (`components/boardview/InspectorConsultaPro.jsx` y `VisorMapeoPCB.js`)

Transformar `esModoVista === true` en una estación de consulta profesional sin tocar los formularios de edición de `Modo Estudio` ni el flujo WebHID de `Modo Diagnóstico`.

#### 2.1 Estética Sobria de Carcasa IDE cuando `esModoVista === true`
1. **Paleta de superficie en Modo Consulta:**
   - Fondo de lienzo: `#090a0c` sólido (ocultar el patrón de cuadrícula `#gridPattern` por defecto en Modo Consulta o dejarlo con opacidad ultra sutil `0.12`, activable desde la barra inferior `Vista`).
   - Barras y paneles: `#111317`, tarjetas internas `#161920`, bordes finos `1px solid #1f242d`, texto primario `#e5e7eb`, texto secundario `#8b92a5`, tipografía monoespaciada (`Consolas, 'JetBrains Mono', monospace`) para designadores (`U1425.AB4`), coordenadas y valores.
   - Reemplazar emojis decorativos en la barra de Modo Consulta por iconos vectoriales limpios de `lucide-react` (`14px`, trazo `1.75`).
2. **Omnibox `Ctrl + K` en la Barra Superior:**
   - Añadir atajo global `Ctrl + K` dentro de `VisorMapeoPCB.js` que enfoque instantáneamente el buscador (`Buscar componente, pad o línea · U3300, PP_VDD... [Ctrl K]`).
   - Ampliar `resultadosBusqueda` para buscar no solo por `comp.nombre`, sino también por `comp.nombre.padId` (ej. `J1354.4`) y por **líneas completas (`netName`)**, permitiendo seleccionar una línea entera con `Enter`.
3. **Conmutador de Disposición (`Split View`) en la esquina superior derecha (en Modo Consulta):**
   - Píldora segmentada de 3 opciones:
     - `Placa + Esquema` (divide el área central `55%` PCB / `45%` Visor de Esquemático/PDF sincronizado).
     - `Placa` (100% del área central para la placa 2D/3D).
     - `Esquema` (100% del área central para el esquemático/PDF).
   - Botón de colapsar/mostrar el Inspector Derecho (`PanelRight`).

#### 2.2 Sub-Barra de Viewport + Navegador Flotante `< Anterior | 1 de N | Siguiente >` + Píldora en Lienzo
1. **Sub-barra compacta sobre el lienzo (`32px`) en Modo Consulta:**
   - Izquierda: Selector limpio de Sector / Variante (`Placa principal A/B` o sector activo) + botones `Cara A` / `Cara B`.
   - Centro: Rotar vista `90°`, Espejo horizontal (útil al medir mirando la placa al revés en el microscopio), **Conmutador `2D | 3D`**, `- [Zoom %] +`, Ajustar a pantalla (`Maximize2`), Centrar en selección (`Crosshair`), y botón de `Colores` (`Palette`).
2. **Píldora Flotante de Red anclada al Pad Seleccionado en 2D:**
   - Cuando hay un `padActivo` en Modo Consulta, mostrar junto al pad una etiqueta oscura minimalista `[ {activeNetName} × ]` proyectada en coordenadas de pantalla (`posicion.x + padCenterX * zoom`) para que siempre tenga tamaño legible (`12px`) sin deformarse al hacer zoom extremo, y pintar de **rojo coral (`#ef4444`)** todos los pads que comparten esa misma línea con un anillo blanco sobre el pad exacto seleccionado.
3. **Navegador Flotante Inferior de Pads de la Línea (`< Anterior | 1 de N | Siguiente >`):**
   - Cuando `activeNetName` tiene `N >= 2` pads en el sector/placa, mostrar en la parte inferior central del lienzo (`bottom: 42px`) una píldora oscura redondeada:
     `< Anterior  |  {idxActual + 1} de {padsDeLaLinea.length}  |  Siguiente >`
   - Al pulsar `Siguiente >` o `Anterior <` (o flechas `←` / `→` en Modo Consulta), seleccionar ese pad y **animar suavemente el paneo (`posicion`)** centrando la cámara en el nuevo pad sin perder el nivel de zoom cómodo.
4. **Barra Inferior de Filtros de Capas (`28px`) y Barra de Estado (`22px`):**
   - Filtros rápidos en la base del lienzo: `Vista` (mostrar/ocultar foto real de fondo), `Hilos` (pistas vectoriales), `Buses` (colorear por las 16 familias semánticas), `Bordes`, `Nombres`, `Valores` (mostrar badge de caída de diodo sobre los pads al acercar el zoom) y `🎬 Secuencias` (si el sector tiene secuencias guardadas).
   - Barra de estado inferior (`22px`, fondo `#0b0d11`, borde superior `1px solid #1c1f26`):
     - Izquierda: `{totalPads} pads · {totalLineas} líneas · {componentes.length} componentes` (o instrucciones de ratón cuando está en `3D`).
     - Derecha: Estado de esquema vinculado + coordenadas del cursor en vivo `x 0.00 · y 0.00` actualizadas por `ref` (0 re-renders).

#### 2.3 Crear `components/boardview/InspectorConsultaPro.jsx` (Panel Derecho Técnico en Modo Consulta)
Cuando `esModoVista === true`, mostrar a la derecha (`310px`, colapsable) un panel de **solo lectura orientado 100% al diagnóstico**, con pestañas `Selección` | `Diagnóstico Rápido` y botón `Limpiar`:
1. **Estado vacío (sin selección):** Mensaje limpio *"Selecciona un punto — Explora la placa o utiliza el buscador (`Ctrl + K`)."* + Resumen rápido de líneas principales del sector (ej. líneas de Alimentación e I2C detectadas para hacer clic y verlas al instante).
2. **Con Pad o Línea seleccionada:**
   - **Cabecera `SELECCIÓN`:** `{compActivo.nombre}.{padActivo.id}` + badge semántico (`Señal`, `Alimentación`, `I2C`, `Tierra`, etc. con color de `lineColorTheme.js`).
   - **Tarjeta `VALOR DEL PAD`:**
     - Conmutador compacto de las 4 escalas (`Diodo` | `V` | `μA` | `Ω`) mostrando en grande el **Valor de Referencia (Placa Buena)** (ej. `0.412 V` en verde esmeralda o `— Sin registrar`) y debajo, si hay medición actual de sesión, la comparativa automática (`CORTO`, `NORMAL`, `OL`).
   - **Tarjeta `LÍNEA`:** Nombre completo de `activeNetName` + botón `[Ver toda la línea]` (que hace zoom/encuadre automático al *bounding box* que abarca todos los pads de esa red) + botón `[▶ Animar flujo]` si tiene ruta trazada.
   - **Tarjeta `COMPONENTE`:** Nombre (`compActivo.nombre`), Tipo (`compActivo.tipo`), Cara (`Cara A` / `Cara B`).
   - **Tarjeta Estrella `DÓNDE MEDIR` (Ranking Inteligente de Accesibilidad física):**
     - Filtra todos los pads de `activeNetName` y los ordena automáticamente por facilidad para apoyar la punta del multímetro en la vida real:
       1. **Prioridad 1:** `TestPoint` (`Punto de prueba`).
       2. **Prioridad 2:** `Capacitor`, `Resistencia`, `Bobina`, `Diodo` (`Pad de componente pasivo`).
       3. **Prioridad 3:** `Pin_FPC` / `Conector` (`Pin de conector accesible`).
       *(Excluye de "Dónde medir" los pads internos debajo de un BGA/`IC` porque son inaccesibles sin levantar el integrado).*
     - Cada fila muestra `{comp.nombre}.{pad.id}`, su descripción (`Punto de prueba`, `Pad de capacitor`, etc.), su cara (`Cara B` si está del otro lado de la placa!) y su valor en diodo. **Al hacer clic en cualquier fila, cambia automáticamente de Cara si es necesario y vuela la cámara hasta ese punto de medición.**
   - **Acordeón `CIRCUITOS INTEGRADOS Y CONECTORES`:** Lista los `IC`, `Transistor`, `Pin_FPC` o `Conector` conectados a esa línea (incluyendo cruce automático con `conectoresFpc` del modelo mediante `normalizarNetName`), para que el técnico vea de inmediato de dónde nace y a dónde muere la línea.
   - **Acordeón `TODOS LOS PADS DE LA LÍNEA ({N})`:** Lista completa clicable de todos los pads que comparten `activeNetName`.

---

### FASE 3: Vista 3D Procedural Ligera con Etiquetas Flotantes (`components/boardview/Visor3DProceduralPCB.jsx`)

Replicar y superar el cambio fluido **`2D | 3D`** de las capturas 3 y 5 (*"Vista 3D generada desde la placa · Alturas ilustrativas"*), funcionando tanto sobre placas mapeadas con foto como sobre archivos CAD importados.

#### 3.1 Cómo funciona técnicamente (100% en Cliente, 0% CPU en reposo)
1. Cargar `Visor3DProceduralPCB.jsx` mediante `dynamic(() => import('./boardview/Visor3DProceduralPCB'), { ssr: false })` **solo cuando el usuario pulsa el botón `3D`** (0 KB cargados si el usuario solo usa 2D).
2. **Construcción Procedural de la Escena Three.js a partir de los mismos datos 2D (`componentes`, `placaSize`, `activeImgPlacaUrl`, `boardOutline`):**
   - **Sustrato PCB (Placa base):**
     - Si hay polígono CAD (`boardOutline`), extruir `THREE.ExtrudeGeometry` con espesor `1.4` unidades en gris carbón mate (`#252729`) y borde dorado fino (`#b89758`).
     - Si es un sector mapeado sobre fotografía (`placaSize.w × placaSize.h`), crear una placa rectangular `THREE.BoxGeometry(placaSize.w, placaSize.h, 4)` donde la cara superior puede alternar en 1 clic entre **Acabado Vectorial Limpio (`#23262b` estilo BoarDray)** o **Textura Fotográfica Real (`activeImgPlacaUrl` con oscurecimiento sutil para resaltar los volúmenes 3D)**.
   - **Pads Metálicos Superficiales (`THREE.InstancedMesh`):**
     - Todos los pads de Cara A (arriba, `z = +esp/2 + 0.15`) y Cara B (abajo, `z = -esp/2 - 0.15`) se agrupan en un `InstancedMesh` plano dorado (`#d4af37`), gris (`#525866` si es GND) o **rojo brillante (`#ef4444`) si pertenecen a `activeNetName`**.
   - **Cuerpos 3D de Componentes (`Alturas ilustrativas` según `comp.tipo`):**
     - Tabla de extrusión automática proporcional al tamaño del componente:
       - `IC`: altura elevada media, acabado resina epoxi gris grafito oscuro (`#1c1e22`) con bisel sutil.
       - `Conector` / `Pin_FPC`: cuerpo plástico oscuro/metálico más alto.
       - `Bobina`: bloque cuadrado alto gris ferrita (`#2e3239`).
       - `Capacitor`: prisma cerámico marrón/ocre (`#7c5a38`) con terminales plateadas, o gris oscuro en vista esquemática 3D.
       - `Resistencia` / `Diodo` / `Transistor`: prisma bajo negro (`#181a1f`).
       - `TestPoint`: cilindro/disco plano dorado al ras de la placa (`altura ≈ 0.1`).
     - **Resaltado en Rojo en 3D (Idéntico a Captura 5):** Cuando `activeNetName` está seleccionada, **todo componente que tenga al menos 1 pad en `activeNetName` cambia su material 3D a Rojo Coral luminoso (`#e04f44`)** mientras el resto de la placa permanece en gris/carbón mate, creando un contraste visual inmediato.
   - **Trazos / Pistas en 3D (Bonus exclusivo de Mi Diagnóstico):**
     - Renderizar las polilíneas ortogonales de `activeNetName` (`BoardviewRatsnest`) a `z = +esp/2 + 0.2` sobre la superficie de la placa 3D para ver también el camino de la pista en perspectiva.

#### 3.2 Etiquetas Flotantes Nítidas en 3D (Billboards HTML Proyectados)
1. **Regla anti-saturación (por qué en BoarDray se ve tan limpio):**
   - **NO** mostrar etiquetas encima de los 500 componentes a la vez.
   - Mostrar etiquetas flotantes HTML (`position: absolute`, fondo `#14171f`, borde `1.5px solid #cbd5e1`, texto blanco `bold 11px Consolas`, `border-radius: 5px`, `padding: 2px 7px`, `pointer-events: auto`) **ÚNICAMENTE** sobre:
     1. Los componentes que pertenecen a la línea seleccionada (`activeNetName`) — ej. `U1423`, `J1354`, `C1209`.
     2. El componente bajo el cursor (`raycaster` en clic/hover) o los `IC` principales (`Uxxxx`) cuando no hay red seleccionada.
2. **Proyección matemática 3D → 2D sin re-renders de React:**
   - Guardar referencias DOM de las etiquetas activas (normalmente entre 2 y 15 etiquetas) y, dentro de la función `renderScene()` que se ejecuta al mover la cámara, proyectar el punto superior central `(compCenterX, compCenterY, compTopZ)` con `vec3.project(camera)` y actualizar `el.style.transform = translate3d(${x}px, ${y}px, 0)` directamente en el DOM (**60 FPS clavados, 0 re-renders de React**).
   - Al hacer clic sobre un componente 3D (vía `THREE.Raycaster` en `pointerup` si no hubo arrastre) o sobre su etiqueta flotante, seleccionarlo y sincronizar inmediatamente `InspectorConsultaPro` a la derecha.

#### 3.3 Controles de Cámara 3D Inferiores (Idénticos a Capturas 3 y 5)
En la esquina inferior izquierda del visor 3D, colocar la barra flotante de presets con transición suave de 350 ms:
- `Cara A` (vista cenital superior)
- `Cara B` (gira 180° para ver los componentes mapeados en la cara trasera)
- `Dar la vuelta` (alterna Cara A ↔ Cara B)
- `Isométrica` (ángulo `45°` inclinación / `-30°` rotación que luce el relieve 3D de los chips y pasivos)
- `Ver todo` (reencuadra toda la placa en pantalla)
- Aviso discreto inferior derecho: `Alturas ilustrativas · posiciones del mapa`

---

### FASE 4: Soporte de Tipos `IC` / `Conector` + Importador Local de Archivos Boardview CAD (`.brd`, `.bvr`, `.asc`, `.cad`) (`utils/boardviewCadParser.js`)

Esta fase resuelve la duda fundamental: **cómo tener placas vectoriales completas de miles de pads sin dibujarlas a mano ni pagar servidores**.

#### 4.1 Añadir `IC` y `Conector` al Estudio Manual (`VisorMapeoPCB.js`)
1. Ampliar `TIPOS_COMPONENTE` y `TIPO_ABREVIATURAS`:
   - `'IC'` → prefijo `'U'` (permite dibujar el contorno rectangular de un integrado `Uxxxx` y opcionalmente generar su grilla BGA `filas × columnas` o pines perimetrales QFN, o vincularlo con un IC ya creado en `modeloActivo.ics`).
   - `'Conector'` → prefijo `'J'` (agrupa un conector FPC completo como un solo componente `J1354` con `N` pads `J1354.1` ... `J1354.N`, además de mantener retrocompatibilidad con `Peine_FPC`).

#### 4.2 Crear `utils/boardviewCadParser.js` (100% Client-Side, Basado en Especificaciones Abiertas tipo OpenBoardView)
Crear un parser modular en JavaScript puro (ejecutado en el navegador con `FileReader` / `TextDecoder`) que detecte por cabecera/extensión y convierta archivos públicos de reparación en una estructura normalizada `{ boardOutline: [[{x,y},...]], componentes: [...], stats: { pads, nets, segments } }` compatible con `VisorMapeoPCB`, `InspectorConsultaPro` y `Visor3DProceduralPCB`:
1. **Formato `.bvr` / `BVRAW` (`BVRAW_FORMAT_1` / `BVRAW_FORMAT_3`):** Formato de texto abierto y legible línea por línea (`PART`, `PIN`, `NET`, `OUTLINE`).
2. **Formato `.brd` texto (TopTest / Allegro ASCII / Nail-Tester `.brd` sin cifrar):** Bloques `str_length / outline / nails / pins / parts` muy comunes en packs de laptops, consolas (Switch, PS5) y móviles Android.
3. **Formato `.asc` / `.cad` (Samsung / Mentor / GenCAD ASCII):** Coordenadas en milímetros de partes, pines, redes y silueta de placa.
4. **Detección honesta de formatos cifrados propietarios (`.fz` encriptado con clave privada, `.pcb` XinZhiZao cifrado):** Si el usuario intenta abrir un binario cifrado propietario, mostrar un aviso claro e informativo en `avisoHudInline` indicando que el archivo está cifrado con llave propietaria y sugiriendo exportarlo/convertirlo a `.brd` / `.bvr` / `.asc` o JSON.

#### 4.3 Renderizador `<canvas>` 2D Automático para Placas CAD Densas (`components/boardview/CanvasBoardview2D.jsx`)
- Si el sector o archivo CAD cargado supera `1,500 pads` (ej. una placa completa de `12,404 pads` y `20,900 segmentos` como la Switch de la captura):
  - En **Modo Consulta** y **Modo Diagnóstico**, renderizar la silueta `boardOutline`, los contornos de `Uxxxx` y los `12,404` pads en un `<canvas>` HTML5 acelerado con *spatial hash grid* para *hit-testing* instantáneo en `O(1)` al mover o hacer clic con el mouse, y *Level of Detail (LOD)* (al hacer zoom profundo se dibujan las esferas BGA circulares y sus nombres de pin `AB4`, igual que en el video de referencia).
  - Permitir que el técnico **registre y superponga mediciones reales de su multímetro USB UT61E+ (`valorSanoDiodo`, etc.) encima de cualquier pad del archivo CAD**, guardando en Firestore **únicamente el diccionario ultraligero de deltas/mediciones verificadas (`{ "U1425.AB4": { d: "0.412" } }`, pocos bytes)** y almacenando la geometría CAD pesada en `IndexedDB` local o como archivo comprimido en Firebase Storage. ¡Así un archivo de 12,000 pads consume casi **0 bytes** en Firestore!

---

### FASE 5: Panel Central Dividido (`Placa + Esquema`) con Visor PDF / Imagen Sincronizado (`components/boardview/VisorDocumentoSplit.jsx`)

1. Permitir vincular a cada modelo/sector no solo una imagen (`imgEsquemaUrl`), sino también un **PDF local o URL externa (Google Drive / Storage / archivo PDF local abierto desde la PC del técnico sin subirlo a Firebase Storage para ahorrar cuota)**.
2. Cuando el conmutador superior está en `Placa + Esquema`:
   - Mostrar la división vertical redimensionable: a la izquierda el Viewport PCB (`2D` o `3D`), en el centro el `VisorDocumentoSplit` (`Documento`), y a la derecha el `InspectorConsultaPro`.
   - Si el técnico abre un PDF local con el navegador o visor integrado, permitir buscar automáticamente en el documento el código del componente seleccionado (`compActivo.nombre`, ej. `U1423` o `J1354`) o el nombre de la línea (`activeNetName`).

---

## 5. Orden Recomendado de Implementación y Verificación

Para evitar regresiones y entregar valor visible desde el primer cambio, el modelo ejecutor debe implementar y probar en este orden exacto:

1. **Entrega 1 (COMPLETADA — Fases 1 y 2):**
   - `utils/lineColorTheme.js` + `components/boardview/ModalColoresLineas.jsx`.
   - `components/boardview/InspectorConsultaPro.jsx` (con la tarjeta **"DÓNDE MEDIR"**, acordeones de ICs/Conectores, Omnibox `Ctrl + K`, navegador flotante `< Anterior | 1 de N | Siguiente >`, píldora de red en lienzo, rojo reservado para selección y barra de estado inferior con `ref`).
   - Integración limpia en `VisorMapeoPCB.js` cuando `esModoVista === true`.
2. **Entrega 1.5 (COMPLETADA — Unificación IDE + Tipos `IC`/`Conector` + Lector CAD `.bvr`/`.brd`/`.cad`/`.asc` + Placa Demo):**
   - Tipos `IC (U)` y `Conector (J)` en `VisorMapeoPCB.js` (dibujo en 1 paso + encapsulado visual).
   - Unificación visual mate IDE (cero emojis/degradados/neón) en `Modo Diagnóstico`, `Modo Estudio` y Portada Boardview de `pages/index.js`.
   - `utils/boardviewCadParser.js` con soporte local en navegador para `.bvr`, `.brd` ASCII, `.cad`, `.asc`, `.json` + `generarPlacaDemoCad()` y botones `Abrir CAD` / `Demo`.
3. **Entrega 2 (SIGUIENTE — Efecto "Wow" 3D — Fase 3):**
   - Instalar `three`, crear `components/boardview/Visor3DProceduralPCB.jsx` con `InstancedMesh`, render bajo demanda (**0% CPU en reposo**), componentes activos en rojo coral, etiquetas flotantes HTML proyectadas solo en la red activa y barra de cámaras (`Cara A`, `Cara B`, `Dar la vuelta`, `Isométrica`, `Ver todo`).
4. **Entrega 3 (PENDIENTE — Escala Masiva `<canvas>` 2D LOD + Split PDF + Resto de Suite):**
   - `CanvasBoardview2D.jsx` con LOD para placas de `+10,000 pads` (guardando solo deltas de mediciones en Firestore).
   - `VisorDocumentoSplit.jsx` (`Placa + Esquema` con PDF).
   - Extender el estándar visual IDE al resto de pestañas (`FPCInteligente.js`, `FPCBateria.js`, `ICInteligente.js`, `EscanerRFFE.js`, barra principal de `pages/index.js`).

---

## 6. Checklist de Validación Obligatoria para el Modelo Ejecutor

- [ ] `npm run build` compila sin errores en Next.js 16.2.4 / React 19.2.4.
- [ ] Todos los sectores y componentes guardados anteriormente en Firestore se siguen abriendo sin pérdida de datos (100% retrocompatibilidad).
- [ ] En Modo Consulta (`esModoVista`), con el mouse quieto tanto en `2D` como en `3D`, el Administrador de Tareas marca **0% uso de CPU/GPU** (sin bucles `requestAnimationFrame` infinitos ni filtros SVG `drop-shadow` animados).
- [ ] Mover el mouse por el lienzo para actualizar coordenadas `x · y` en la barra inferior **no dispara ningún re-render** de `VisorMapeoPCB`.
- [ ] Los modos `🩺 Diagnóstico` (Multímetro USB WebHID UT61E+, Auto-Hold, Medir en Orden) y `🛠️ Estudio` (Dibujar SMD, Peine FPC, Unir Pistas, Deslizar Segmentos, Secuencias y Exportar Video `.webm`) siguen funcionando intactos.
