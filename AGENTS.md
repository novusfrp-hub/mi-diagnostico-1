---
description: Reglas permanentes de arquitectura, rendimiento en PC, estándar visual IDE (cero AI slop) y preservación de planes gratuitos (Vercel Hobby + Firebase Spark) para Mi Diagnóstico.
---

# Reglas Permanentes del Proyecto (`mi-diagnostico`)

Antes de diseñar, proponer o implementar **cualquier cambio o mejora** en este proyecto, se deben cumplir obligatoriamente estos tres pilares:

## 1. Preservar los Planes Gratuitos (Vercel Hobby + Firebase Spark)
Este proyecto utiliza **Next.js desplegado en Vercel (plan gratuito Hobby)** y **Firebase (plan gratuito Spark: Firestore, Auth y Storage)**.
- **Cero costos ocultos en Vercel:** Todo procesamiento gráfico, análisis de imágenes, animaciones y exportación de archivos/video debe ejecutarse **100% en el navegador del cliente** (Web APIs / Canvas / MediaRecorder), nunca mediante API routes pesadas ni serverless functions de larga duración.
- **Cuidar cuota de lecturas/escrituras de Firestore (Spark):**
  - Nunca escribir en Firestore en tiempo real durante arrastres (`mousemove`), animaciones o cambios temporales de diagnóstico.
  - Guardar estructuras ultraligeras (ej. coordenadas redondeadas, strings cortos de IDs, omitir campos por defecto).
  - Usar `localStorage` para datos temporales o de diagnóstico local que no necesiten persistirse en la nube.
- **Cuidar Firebase Storage:** No subir videos exportados ni archivos temporales; las imágenes de placas deben seguir comprimiéndose en el cliente antes de subir.
- **Retrocompatibilidad obligatoria:** Cualquier cambio en el esquema de datos (como `sectores`, `componentes`, `rutasRedes` o `secuencias`) debe seguir leyendo datos guardados anteriormente sin errores ni pérdida de información.

## 2. Priorizar Fluidez y Rendimiento en PCs Modestas (60 FPS)
El programa se ejecuta en equipos de taller/escritorio que muchas veces no tienen tarjeta gráfica dedicada.
- **Prohibido usar filtros SVG costosos en animación:** No animar `filter: drop-shadow(...)`, `feGaussianBlur` ni sombras complejas sobre múltiples trazos SVG.
- **Animaciones ligeras:** Usar únicamente propiedades compositadas por GPU/CSS (`stroke-dashoffset`, `opacity`, `transform`) o `<canvas>` bajo demanda cuando se exporta video.
- **Evitar re-renders masivos en `VisorMapeoPCB.js`:** Usar `useRef` o estado local aislado (como en `BoardviewRatsnest.jsx`) para eventos de alta frecuencia (`mousemove`, seguimiento de cursor, arrastres) en lugar de disparar `setState` global a 60 Hz.
- **Cero carga en reposo:** Las herramientas avanzadas (ej. reproducción de secuencias, exportación de video, modo edición) deben consumir **0% CPU extra** cuando no estén activas.

## 3. Estándar Visual IDE y Cero "AI Slop"
La interfaz debe mantener una estética de herramienta de ingeniería profesional (estilo BoarDray / VS Code / Linear), evitando adornos genéricos de IA:
- **Cero emojis en la carcasa UI:** No usar emojis (`🔍`, `🩺`, `🛠️`, `📍`, `⚡`, `🟢`, etc.) en botones, pestañas, encabezados ni badges de nuevos componentes o del Modo Consulta rediseñado. Usar exclusivamente iconos vectoriales de `lucide-react` (`13px–16px`, trazo limpio).
- **Superficies mate y bordes finos:** Usar fondos sólidos oscuros mate (`#090a0c`, `#111317`, `#161920`) con bordes de `1px solid #1f242d`. Prohibidos los `linear-gradient` llamativos, brillos neón (`#00ffff`) y `box-shadow` luminosos en paneles, tarjetas o botones.
- **Jerarquía estricta de color:**
  - El gris (`#4b5563`) se reserva para `GND`.
  - El rojo coral (`#ef4444`) se reserva exclusivamente para resaltar la **selección activa** (pad, componente o red en 2D/3D) o alertas críticas de corto; no usarlo como color decorativo ni para categorías de alimentación.
  - Las familias de líneas eléctricas usan tonos mate/pastel diferenciados y consistentes.
- **Tipografía técnica y densidad útil:** Usar fuente monoespaciada (`Consolas, 'JetBrains Mono', monospace`) para designadores (`U1425.AB4`), coordenadas y mediciones. Evitar párrafos de relleno, tarjetas infladas o banners redundantes.
- **Modularidad obligatoria:** No seguir inflando `VisorMapeoPCB.js`. Todo nuevo módulo visual, inspector, modal, visor 3D o parser debe crearse en su propio archivo dentro de `components/boardview/` o `utils/` e importarse de forma limpia.
