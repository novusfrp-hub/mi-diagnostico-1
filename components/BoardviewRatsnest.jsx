// components/BoardviewRatsnest.jsx
// Trazado vectorial profesional estilo EDA / Borneo Hardware Solutions:
// - Soporta 3 modos de topología por red: Secuencial (1→N en orden de creación), Auto (Prim MST) y Manual (grafo editable).
// - Dibuja tramos ortogonales estrictos (0° / 90°) con chaflán limpio de 45° en cada esquina.
// - En Modo Estudio (editable), permite deslizar segmentos rectos completos en paralelo (Orthogonal Segment Sliding),
//   crear puentes ortogonales locales (Alt + Arrastrar o doble clic), eliminar tramos individuales (✕ o clic derecho)
//   y resetear codos por tramo sin afectar el resto de la red.
// - Animación CSS compositada ultraligera con contraste máximo (rieles negros + carril cian + cuadraditos rojos).
import React, { useMemo, useState, useRef, useEffect } from 'react';
import { normalizarNetName, esRedPropagable } from '../utils/boardviewNetUtils';

const UMBRAL_SNAP = 6;
const COLOR_RIEL_EXTERIOR = '#05070d';
const COLOR_PISTA_ACTIVA = '#00e5ff';
const COLOR_PULSO_ACTIVO = '#ffffff'; // Blanco nítido de alto contraste sobre cualquier color de red

// Sincronización ligera a nivel de módulo para compartir el drag temporal entre la capa 'pistas' y 'controles'
// a 60 FPS sin re-renderizar todo VisorMapeoPCB.
let sharedDragRutaTemp = null;
const dragRutaListeners = new Set();
function setSharedDragRutaTemp(nextVal) {
  sharedDragRutaTemp = nextVal;
  dragRutaListeners.forEach(fn => fn(nextVal));
}

/**
 * Genera una clave canónica simétrica para la conexión entre dos pads (evita duplicados A↔B y B↔A).
 */
export function crearEdgeKey(padKeyA, padKeyB) {
  return padKeyA < padKeyB ? `${padKeyA}__${padKeyB}` : `${padKeyB}__${padKeyA}`;
}

/**
 * Normaliza la configuración de una red en rutasRedes manteniendo 100% retrocompatibilidad:
 * - Sin entrada: modo 'secuencial' por defecto (respeta orden de dibujo 1→N).
 * - Formato legacy { [edgeKey]: [...] }: interpretado como modo 'mst' con esos nodos.
 * - Formato extendido { _modo, _aristas, _nodos }: interpretado directamente.
 */
export function normalizarConfigRutaNet(rawConfig) {
  if (!rawConfig || typeof rawConfig !== 'object') {
    return { modo: 'secuencial', aristas: null, nodos: {}, sentido: 1 };
  }
  if ('_modo' in rawConfig || '_aristas' in rawConfig || '_nodos' in rawConfig || '_sentido' in rawConfig) {
    return {
      modo: rawConfig._modo || 'secuencial',
      aristas: Array.isArray(rawConfig._aristas) ? rawConfig._aristas : null,
      nodos: (rawConfig._nodos && typeof rawConfig._nodos === 'object') ? rawConfig._nodos : {},
      sentido: rawConfig._sentido === -1 ? -1 : 1
    };
  }
  // Formato antiguo (legacy): objeto directo edgeKey -> nodos[]
  return {
    modo: 'mst',
    aristas: null,
    nodos: rawConfig,
    sentido: 1
  };
}

/**
 * Construye una cadena secuencial respetando el orden exacto en que se crearon/agregaron los pads (1→2→3→...→N).
 */
export function construirCadenaSecuencial(pads) {
  if (!pads || pads.length < 2) return [];
  const aristas = [];
  const vistos = new Set();
  for (let i = 0; i < pads.length - 1; i++) {
    const u = pads[i];
    const v = pads[i + 1];
    if (!u || !v || u.padKey === v.padKey) continue;
    const [pIni, pFin] = u.padKey < v.padKey ? [u, v] : [v, u];
    const edgeKey = `${pIni.padKey}__${pFin.padKey}`;
    if (vistos.has(edgeKey)) continue;
    vistos.add(edgeKey);
    aristas.push({ edgeKey, pIni, pFin, invertidaVisual: pIni.padKey !== u.padKey });
  }
  return aristas;
}

/**
 * Construye aristas explícitas a partir de una lista de edgeKeys guardados en modo Manual.
 * Filtra automáticamente cualquier arista huérfana si algún pad fue eliminado del mapa.
 */
export function construirAristasManuales(pads, edgeKeysGuardados) {
  if (!pads || pads.length < 2 || !Array.isArray(edgeKeysGuardados) || edgeKeysGuardados.length === 0) {
    return [];
  }
  const mapaPads = new Map();
  pads.forEach(p => {
    if (p && p.padKey) mapaPads.set(p.padKey, p);
  });

  const aristas = [];
  const vistos = new Set();
  edgeKeysGuardados.forEach(rawKey => {
    if (typeof rawKey !== 'string') return;
    const partes = rawKey.split('__');
    if (partes.length !== 2) return;
    const [kA, kB] = partes;
    if (!kA || !kB || kA === kB) return;
    const padA = mapaPads.get(kA);
    const padB = mapaPads.get(kB);
    if (!padA || !padB) return;

    const [pIni, pFin] = padA.padKey < padB.padKey ? [padA, padB] : [padB, padA];
    const edgeKey = `${pIni.padKey}__${pFin.padKey}`;
    if (vistos.has(edgeKey)) return;
    vistos.add(edgeKey);
    aristas.push({ edgeKey, pIni, pFin, invertidaVisual: pIni.padKey !== padA.padKey });
  });
  return aristas;
}

/**
 * Construye un Árbol de Expansión Mínima (Algoritmo de Prim) usando distancia Manhattan
 * para conectar todos los pads de la red pasando exactamente por el centro de cada uno.
 */
export function construirMstPrim(pads) {
  if (!pads || pads.length < 2) return [];
  const pendientes = [...pads].sort((a, b) => a.padKey.localeCompare(b.padKey));
  const conectados = [pendientes.shift()];
  const aristas = [];

  while (pendientes.length > 0) {
    let mejorU = null;
    let mejorIdxV = 0;
    let mejorDist = Infinity;

    for (let i = 0; i < conectados.length; i++) {
      const u = conectados[i];
      for (let j = 0; j < pendientes.length; j++) {
        const v = pendientes[j];
        const dist = Math.abs(u.x - v.x) + Math.abs(u.y - v.y);
        if (dist < mejorDist) {
          mejorDist = dist;
          mejorU = u;
          mejorIdxV = j;
        }
      }
    }

    const vElegido = pendientes.splice(mejorIdxV, 1)[0];
    const [pIni, pFin] = mejorU.padKey < vElegido.padKey ? [mejorU, vElegido] : [vElegido, mejorU];
    aristas.push({
      edgeKey: `${pIni.padKey}__${pFin.padKey}`,
      pIni,
      pFin,
      invertidaVisual: pIni.padKey !== mejorU.padKey
    });
    conectados.push(vElegido);
  }

  return aristas;
}

/**
 * Resuelve la lista final de aristas para una red según su configuración (secuencial, mst o manual).
 */
export function resolverAristasRed(pads, rawConfig) {
  const configNet = normalizarConfigRutaNet(rawConfig);
  if (configNet.modo === 'manual' && Array.isArray(configNet.aristas)) {
    return { configNet, aristas: construirAristasManuales(pads, configNet.aristas) };
  }
  if (configNet.modo === 'mst') {
    return { configNet, aristas: construirMstPrim(pads) };
  }
  return { configNet, aristas: construirCadenaSecuencial(pads) };
}

/**
 * Genera nodos intermedios estrictamente ortogonales (0° / 90°) por defecto
 * cuando la arista no tiene nodos manuales guardados.
 */
export function generarNodosOrtogonalesAuto(pIni, pFin) {
  const x1 = Math.round(pIni.x);
  const y1 = Math.round(pIni.y);
  const x2 = Math.round(pFin.x);
  const y2 = Math.round(pFin.y);

  if (x1 === x2 || y1 === y2) {
    return [];
  }

  const dx = Math.abs(x2 - x1);
  const dy = Math.abs(y2 - y1);

  if (dx <= 3) {
    const midY = Math.round((y1 + y2) / 2);
    return [
      { x: x1, y: midY },
      { x: x2, y: midY }
    ];
  }
  if (dy <= 3) {
    const midX = Math.round((x1 + x2) / 2);
    return [
      { x: midX, y: y1 },
      { x: midX, y: y2 }
    ];
  }

  if (dx >= dy) {
    const midX = Math.round((x1 + x2) / 2);
    return [
      { x: midX, y: y1 },
      { x: midX, y: y2 }
    ];
  }

  const midY = Math.round((y1 + y2) / 2);
  return [
    { x: x1, y: midY },
    { x: x2, y: midY }
  ];
}

/**
 * Desliza un segmento recto completo en paralelo (Orthogonal Segment Sliding),
 * o crea un puente ortogonal local (4 codos a 90°) si crearPuenteLocal === true.
 */
function deslizarSegmentoOrtogonal(verticesBase, segIdx, coordMouse, crearPuenteLocal = false, coordInicio = null) {
  const pts = verticesBase.map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  if (segIdx < 0 || segIdx >= pts.length - 1) return pts.slice(1, -1);

  const A = pts[segIdx];
  const B = pts[segIdx + 1];
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const L = Math.hypot(dx, dy);
  const esHorizontal = Math.abs(dx) >= Math.abs(dy);

  // Modo Puente Local (Alt + Arrastrar sobre un segmento largo >= 48px)
  if (crearPuenteLocal && L >= 48) {
    const half = Math.min(28, Math.max(14, Math.round(L * 0.22)));
    const ancla = coordInicio || coordMouse;
    const nuevosPts = [...pts];

    if (esHorizontal) {
      const minX = Math.min(A.x, B.x);
      const maxX = Math.max(A.x, B.x);
      const cx = Math.max(minX + half + 6, Math.min(maxX - half - 6, Math.round(ancla.x)));
      const dir = B.x >= A.x ? 1 : -1;
      const xIn = Math.round(cx - dir * half);
      const xOut = Math.round(cx + dir * half);
      const targetY = Math.round(coordMouse.y);

      nuevosPts.splice(
        segIdx + 1,
        0,
        { x: xIn, y: A.y },
        { x: xIn, y: targetY },
        { x: xOut, y: targetY },
        { x: xOut, y: B.y }
      );
      return nuevosPts.slice(1, -1);
    } else {
      const minY = Math.min(A.y, B.y);
      const maxY = Math.max(A.y, B.y);
      const cy = Math.max(minY + half + 6, Math.min(maxY - half - 6, Math.round(ancla.y)));
      const dir = B.y >= A.y ? 1 : -1;
      const yIn = Math.round(cy - dir * half);
      const yOut = Math.round(cy + dir * half);
      const targetX = Math.round(coordMouse.x);

      nuevosPts.splice(
        segIdx + 1,
        0,
        { x: A.x, y: yIn },
        { x: targetX, y: yIn },
        { x: targetX, y: yOut },
        { x: B.x, y: yOut }
      );
      return nuevosPts.slice(1, -1);
    }
  }

  // Modo Estándar: Deslizamiento Paralelo de todo el segmento
  const nuevosPts = [...pts];
  const idxIni = segIdx;
  const idxFin = segIdx + 1;
  const ultimoIdx = nuevosPts.length - 1;

  if (esHorizontal) {
    let targetY = Math.round(coordMouse.y);
    const candidatosSnapY = [pts[0].y, pts[ultimoIdx].y];
    if (segIdx > 1) candidatosSnapY.push(pts[segIdx - 1].y);
    if (segIdx + 2 <= ultimoIdx) candidatosSnapY.push(pts[segIdx + 2].y);

    for (const cy of candidatosSnapY) {
      if (Math.abs(targetY - cy) < UMBRAL_SNAP) {
        targetY = cy;
        break;
      }
    }

    // Procesar extremo final primero para no alterar idxIni si se inserta un nodo
    if (idxFin === ultimoIdx) {
      nuevosPts.splice(idxFin, 0, { x: B.x, y: targetY });
    } else {
      nuevosPts[idxFin] = { ...nuevosPts[idxFin], y: targetY };
    }

    if (idxIni === 0) {
      nuevosPts.splice(1, 0, { x: A.x, y: targetY });
    } else {
      nuevosPts[idxIni] = { ...nuevosPts[idxIni], y: targetY };
    }
  } else {
    let targetX = Math.round(coordMouse.x);
    const candidatosSnapX = [pts[0].x, pts[ultimoIdx].x];
    if (segIdx > 1) candidatosSnapX.push(pts[segIdx - 1].x);
    if (segIdx + 2 <= ultimoIdx) candidatosSnapX.push(pts[segIdx + 2].x);

    for (const cx of candidatosSnapX) {
      if (Math.abs(targetX - cx) < UMBRAL_SNAP) {
        targetX = cx;
        break;
      }
    }

    if (idxFin === ultimoIdx) {
      nuevosPts.splice(idxFin, 0, { x: targetX, y: B.y });
    } else {
      nuevosPts[idxFin] = { ...nuevosPts[idxFin], x: targetX };
    }

    if (idxIni === 0) {
      nuevosPts.splice(1, 0, { x: targetX, y: A.y });
    } else {
      nuevosPts[idxIni] = { ...nuevosPts[idxIni], x: targetX };
    }
  }

  return nuevosPts.slice(1, -1);
}

/**
 * Auto-fusión / limpieza de vértices redundantes o colineales al soltar el mouse.
 */
function simplificarNodosOrtogonales(pIni, nodos, pFin) {
  let pts = [
    { x: Math.round(pIni.x), y: Math.round(pIni.y) },
    ...(Array.isArray(nodos) ? nodos.map(n => ({ x: Math.round(n.x), y: Math.round(n.y) })) : []),
    { x: Math.round(pFin.x), y: Math.round(pFin.y) }
  ];

  let cambio = true;
  let guard = 0;
  while (cambio && guard < 12) {
    cambio = false;
    guard++;

    // 1. Eliminar puntos intermedios prácticamente duplicados
    const sinDuplicados = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const prev = sinDuplicados[sinDuplicados.length - 1];
      if (Math.hypot(pts[i].x - prev.x, pts[i].y - prev.y) >= 2) {
        sinDuplicados.push(pts[i]);
      } else {
        cambio = true;
      }
    }
    const ultimo = pts[pts.length - 1];
    while (
      sinDuplicados.length > 1 &&
      Math.hypot(ultimo.x - sinDuplicados[sinDuplicados.length - 1].x, ultimo.y - sinDuplicados[sinDuplicados.length - 1].y) < 2
    ) {
      sinDuplicados.pop();
      cambio = true;
    }
    sinDuplicados.push(ultimo);
    pts = sinDuplicados;

    // 2. Eliminar vértices intermedios colineales (3 puntos seguidos en misma X o misma Y)
    if (pts.length >= 3) {
      const sinColineales = [pts[0]];
      for (let i = 1; i < pts.length - 1; i++) {
        const prev = sinColineales[sinColineales.length - 1];
        const curr = pts[i];
        const next = pts[i + 1];
        const colinealV = Math.abs(prev.x - curr.x) <= 2 && Math.abs(curr.x - next.x) <= 2;
        const colinealH = Math.abs(prev.y - curr.y) <= 2 && Math.abs(curr.y - next.y) <= 2;
        if (colinealV || colinealH) {
          cambio = true;
          continue;
        }
        sinColineales.push(curr);
      }
      sinColineales.push(pts[pts.length - 1]);
      pts = sinColineales;
    }
  }

  return pts.slice(1, -1);
}

/**
 * Genera una ruta SVG ortogonal con chaflán de 45° en cada vértice interior.
 */
export function construirPathPcbChaflan(vertices, chaflan = 9) {
  if (!vertices || vertices.length < 2) return '';
  const v0 = vertices[0];
  if (vertices.length === 2) {
    const v1 = vertices[1];
    return `M ${v0.x.toFixed(1)} ${v0.y.toFixed(1)} L ${v1.x.toFixed(1)} ${v1.y.toFixed(1)}`;
  }

  let d = `M ${v0.x.toFixed(1)} ${v0.y.toFixed(1)}`;
  for (let i = 1; i < vertices.length - 1; i++) {
    const prev = vertices[i - 1];
    const curr = vertices[i];
    const next = vertices[i + 1];

    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const L1 = Math.hypot(dx1, dy1);

    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const L2 = Math.hypot(dx2, dy2);

    if (L1 < 2 || L2 < 2) {
      d += ` L ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
      continue;
    }

    const c = Math.min(chaflan, L1 * 0.42, L2 * 0.42);
    const inX = curr.x - (dx1 / L1) * c;
    const inY = curr.y - (dy1 / L1) * c;
    const outX = curr.x + (dx2 / L2) * c;
    const outY = curr.y + (dy2 / L2) * c;

    d += ` L ${inX.toFixed(1)} ${inY.toFixed(1)} L ${outX.toFixed(1)} ${outY.toFixed(1)}`;
  }

  const last = vertices[vertices.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

export default function BoardviewRatsnest({
  componentesVisibles = [],
  activeNetName = null,
  modoHilos = 'activo', // 'off' | 'activo' | 'todos'
  caraPlaca = 'A',
  rutasRedes = {},
  editable = false,
  capaRender = 'ambas', // 'pistas' | 'controles' | 'ambas'
  modoConectarPistas = false,
  padOrigenConexion = null,
  reproduccionActiva = null,
  getCanvasCoords = null,
  onActualizarRutaArista = null,
  onEliminarArista = null,
  onResetearNodosArista = null,
  obtenerCategoriaInfo
}) {
  const [dragRutaTemp, setDragRutaTemp] = useState(sharedDragRutaTemp);
  const [segHoverKey, setSegHoverKey] = useState(null);
  const [edgeHoverKey, setEdgeHoverKey] = useState(null);
  const dragRutaTempRef = useRef(sharedDragRutaTemp);

  useEffect(() => {
    const listener = (val) => {
      dragRutaTempRef.current = val;
      setDragRutaTemp(val);
    };
    dragRutaListeners.add(listener);
    return () => {
      dragRutaListeners.delete(listener);
    };
  }, []);

  const rutas = useMemo(() => {
    if (modoHilos === 'off' || !Array.isArray(componentesVisibles) || componentesVisibles.length === 0) {
      return [];
    }

    const activeNorm = activeNetName && esRedPropagable(activeNetName)
      ? normalizarNetName(activeNetName)
      : null;

    if (modoHilos === 'activo' && !activeNorm) {
      return [];
    }

    // Si solo renderizamos controles interactivos, únicamente necesitamos la red activa
    if (capaRender === 'controles' && (!editable || !activeNorm)) {
      return [];
    }

    const grupos = new Map();
    componentesVisibles.forEach(comp => {
      if (!comp || !Array.isArray(comp.pads)) return;
      comp.pads.forEach(pad => {
        if (!pad || !esRedPropagable(pad.netName)) return;
        const netNorm = normalizarNetName(pad.netName);
        if ((modoHilos === 'activo' || capaRender === 'controles') && netNorm !== activeNorm) return;

        if (!grupos.has(netNorm)) {
          const catInfo = obtenerCategoriaInfo ? obtenerCategoriaInfo(pad.netName || pad.tipo, pad) : null;
          grupos.set(netNorm, {
            netNorm,
            rutaNetKey: `${caraPlaca}__${netNorm}`,
            netLabel: pad.netName,
            color: catInfo?.color || COLOR_PISTA_ACTIVA,
            esActiva: netNorm === activeNorm,
            puntos: []
          });
        }

        grupos.get(netNorm).puntos.push({
          padKey: `${comp.id}:${pad.id}`,
          x: comp.x + pad.x_rel + pad.w / 2,
          y: comp.y + pad.y_rel + pad.h / 2,
          w: pad.w,
          h: pad.h,
          compId: comp.id,
          padId: pad.id
        });
      });
    });

    const resultado = [];
    grupos.forEach(grupo => {
      if (grupo.puntos.length < 2) return;
      const rawConfig = rutasRedes && rutasRedes[grupo.rutaNetKey];
      const { configNet, aristas: aristasBase } = resolverAristasRed(grupo.puntos, rawConfig);
      const mapaNodosNet = configNet.nodos || {};

      const aristasProcesadas = aristasBase.map(arista => {
        const estaEnDrag = dragRutaTemp &&
          dragRutaTemp.rutaNetKey === grupo.rutaNetKey &&
          dragRutaTemp.edgeKey === arista.edgeKey;

        const nodosGuardados = mapaNodosNet[arista.edgeKey];
        const nodos = estaEnDrag
          ? dragRutaTemp.nodos
          : (Array.isArray(nodosGuardados) ? nodosGuardados : generarNodosOrtogonalesAuto(arista.pIni, arista.pFin));

        const vertices = [arista.pIni, ...nodos, arista.pFin];
        const pathD = construirPathPcbChaflan(vertices, 9);

        // Vértices orientados en el sentido real del recorrido topológico + _sentido de la red
        const invertirPorTopologia = Boolean(arista.invertidaVisual);
        const invertirPorSentido = configNet.sentido === -1;
        const invertirFlujo = invertirPorTopologia !== invertirPorSentido;
        const verticesFlujo = invertirFlujo ? [...vertices].reverse() : vertices;
        const pathFlujoD = invertirFlujo ? construirPathPcbChaflan(verticesFlujo, 9) : pathD;

        return {
          ...arista,
          nodos,
          vertices,
          pathD,
          pathFlujoD,
          tieneManual: Array.isArray(nodosGuardados)
        };
      });

      const aristasOrdenadas = configNet.sentido === -1 ? [...aristasProcesadas].reverse() : aristasProcesadas;

      resultado.push({
        ...grupo,
        modoTopologia: configNet.modo,
        sentido: configNet.sentido,
        aristas: aristasOrdenadas
      });
    });

    resultado.sort((a, b) => Number(a.esActiva) - Number(b.esActiva));
    return resultado;
  }, [componentesVisibles, activeNetName, modoHilos, caraPlaca, rutasRedes, dragRutaTemp, obtenerCategoriaInfo, capaRender, editable]);

  const iniciarArrastreSegmento = (e, rutaNetKey, arista, segIdx) => {
    if (!editable || !getCanvasCoords || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();

    const coordInicio = getCanvasCoords(e);
    const verticesBase = arista.vertices.map(v => ({ x: Math.round(v.x), y: Math.round(v.y) }));
    const crearPuenteLocal = Boolean(e.altKey);
    let haMovido = false;

    const onMouseMove = (ev) => {
      const coords = getCanvasCoords(ev);
      if (!haMovido && Math.hypot(coords.x - coordInicio.x, coords.y - coordInicio.y) < 3) {
        return;
      }
      haMovido = true;

      const nuevosNodos = deslizarSegmentoOrtogonal(
        verticesBase,
        segIdx,
        coords,
        crearPuenteLocal,
        coordInicio
      );
      setSharedDragRutaTemp({ rutaNetKey, edgeKey: arista.edgeKey, nodos: nuevosNodos });
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      const finalState = dragRutaTempRef.current;
      setSharedDragRutaTemp(null);
      if (haMovido && finalState && onActualizarRutaArista) {
        const nodosLimpios = simplificarNodosOrtogonales(arista.pIni, finalState.nodos, arista.pFin);
        onActualizarRutaArista(finalState.rutaNetKey, finalState.edgeKey, nodosLimpios);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const insertarPuenteDobleClic = (e, rutaNetKey, arista, segIdx) => {
    if (!editable || !getCanvasCoords || !onActualizarRutaArista) return;
    e.stopPropagation();
    e.preventDefault();

    const coordClick = getCanvasCoords(e);
    const vA = arista.vertices[segIdx];
    const vB = arista.vertices[segIdx + 1];
    if (!vA || !vB) return;

    const L = Math.hypot(vB.x - vA.x, vB.y - vA.y);
    if (L < 48) return;

    const esHorizontal = Math.abs(vB.x - vA.x) >= Math.abs(vB.y - vA.y);
    const destino = esHorizontal
      ? { x: coordClick.x, y: coordClick.y - 22 }
      : { x: coordClick.x - 22, y: coordClick.y };

    const nuevosNodos = deslizarSegmentoOrtogonal(arista.vertices, segIdx, destino, true, coordClick);
    const nodosLimpios = simplificarNodosOrtogonales(arista.pIni, nuevosNodos, arista.pFin);
    onActualizarRutaArista(rutaNetKey, arista.edgeKey, nodosLimpios);
  };

  const manejarEliminarTramo = (e, ruta, arista) => {
    if (!editable || !onEliminarArista) return;
    e.preventDefault();
    e.stopPropagation();
    const aristasActualesKeys = ruta.aristas.map(a => a.edgeKey);
    setEdgeHoverKey(null);
    setSegHoverKey(null);
    onEliminarArista(ruta.rutaNetKey, arista.edgeKey, aristasActualesKeys);
  };

  if (rutas.length === 0) return null;

  const mostrarPistas = capaRender === 'ambas' || capaRender === 'pistas';
  const mostrarControles = editable && (capaRender === 'ambas' || capaRender === 'controles');

  return (
    <g
      className={capaRender === 'controles' ? 'boardview-ratsnest-controls' : 'boardview-ratsnest-layer'}
      style={{ pointerEvents: 'none' }}
    >
      {mostrarPistas && (
        <style>{`
          @keyframes pcbSignalFlow {
            from { stroke-dashoffset: 22; }
            to { stroke-dashoffset: 0; }
          }
          .pcb-trace-active-flow {
            stroke-dasharray: 6 16;
            animation: pcbSignalFlow 0.95s linear infinite;
          }
          @keyframes pcbOriginPulse {
            0%, 100% { opacity: 0.95; }
            50% { opacity: 0.35; }
          }
          .pcb-origin-ring {
            animation: pcbOriginPulse 0.9s ease-in-out infinite;
          }
        `}</style>
      )}

      {rutas.map(ruta => {
        const strokeColor = ruta.color || COLOR_PISTA_ACTIVA;
        const opacity = ruta.esActiva ? 1 : (modoHilos === 'todos' ? 0.62 : 0.85);
        const esEnReproduccion = Boolean(
          reproduccionActiva &&
          reproduccionActiva.netNorm === ruta.netNorm
        );
        const totalAristas = ruta.aristas.length || 1;
        const progresoGlobal = esEnReproduccion ? Math.max(0, Math.min(1, reproduccionActiva.progreso || 0)) : 0;

        return (
          <g key={ruta.netNorm} opacity={opacity}>
            {mostrarPistas && ruta.aristas.map((arista, aristaIdx) => {
              const segStart = aristaIdx / totalAristas;
              const segEnd = (aristaIdx + 1) / totalAristas;
              const segProg = esEnReproduccion
                ? Math.max(0, Math.min(1, (progresoGlobal - segStart) / (segEnd - segStart)))
                : 0;

              return (
                <g key={`trace_${arista.edgeKey}`}>
                  {/* 1. Rieles negros exteriores de aislamiento sobre cualquier placa (verde, negra, azul o blindaje) */}
                  <path
                    d={arista.pathD}
                    fill="none"
                    stroke={COLOR_RIEL_EXTERIOR}
                    strokeWidth={ruta.esActiva ? 5.4 : 3.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                    opacity={ruta.esActiva ? 0.94 : 0.72}
                  />

                  {/* 2. Cuerpo continuo de la pista con el color real de su red/categoría */}
                  <path
                    d={arista.pathD}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={ruta.esActiva ? 3.1 : 1.7}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />

                  {/* 3. Flujo viajero blanco de alto contraste en el sentido configurado */}
                  {ruta.esActiva && !esEnReproduccion && (
                    <path
                      d={arista.pathFlujoD}
                      fill="none"
                      stroke={COLOR_PULSO_ACTIVO}
                      strokeWidth={2.0}
                      strokeLinecap="butt"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                      className="pcb-trace-active-flow"
                    />
                  )}

                  {/* 4. Superposición progresiva durante Animación Secuencial (pathLength=100 ultraligero) */}
                  {esEnReproduccion && segProg > 0 && (
                    <path
                      d={arista.pathFlujoD}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth={3.6}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      pathLength="100"
                      strokeDasharray="100"
                      strokeDashoffset={100 - segProg * 100}
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                </g>
              );
            })}

            {/* Nodos de anclaje en el centro exacto de cada pad unido */}
            {mostrarPistas && ruta.puntos.map((pt, idx) => {
              const totalPts = ruta.puntos.length || 1;
              const umbralPt = totalPts > 1 ? idx / (totalPts - 1) : 0;
              const padAlcanzado = esEnReproduccion && (
                ruta.sentido === -1
                  ? progresoGlobal >= (1 - umbralPt) - 0.04
                  : progresoGlobal >= umbralPt - 0.04
              );
              return (
                <g key={`${ruta.netNorm}_${pt.compId}_${pt.padId}_${idx}`}>
                  {padAlcanzado && (
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={Math.max(pt.w || 10, pt.h || 10) * 0.7 + 4}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="2"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={ruta.esActiva ? 2.8 : 2}
                    fill={padAlcanzado ? '#ffffff' : strokeColor}
                    stroke={COLOR_RIEL_EXTERIOR}
                    strokeWidth="1.0"
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              );
            })}

            {/* Insignias numeradas de orden (1, 2, 3...) y anillo origen en Modo Estudio */}
            {mostrarControles && ruta.esActiva && (ruta.modoTopologia === 'secuencial' || modoConectarPistas) && ruta.puntos.map((pt, idx) => {
              const esOrigen = modoConectarPistas && padOrigenConexion && padOrigenConexion.padKey === pt.padKey;
              const badgeX = pt.x + (pt.w ? pt.w / 2 : 6) + 5;
              const badgeY = pt.y - (pt.h ? pt.h / 2 : 6) - 3;
              return (
                <g key={`ord_${pt.padKey}_${idx}`} style={{ pointerEvents: 'none' }}>
                  {esOrigen && (
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={Math.max(pt.w || 12, pt.h || 12) * 0.72 + 4}
                      fill="rgba(16, 185, 129, 0.16)"
                      stroke="#10b981"
                      strokeWidth="2.2"
                      strokeDasharray="4 2"
                      vectorEffect="non-scaling-stroke"
                      className="pcb-origin-ring"
                    />
                  )}
                  <circle
                    cx={badgeX}
                    cy={badgeY}
                    r="6"
                    fill={esOrigen ? '#10b981' : '#0f172a'}
                    stroke={esOrigen ? '#ffffff' : '#00e5ff'}
                    strokeWidth="1.2"
                    vectorEffect="non-scaling-stroke"
                  />
                  <text
                    x={badgeX}
                    y={badgeY + 2.5}
                    textAnchor="middle"
                    fill="#ffffff"
                    style={{ fontSize: '7.5px', fontWeight: 'bold', fontFamily: 'Consolas, monospace', userSelect: 'none' }}
                  >
                    {idx + 1}
                  </text>
                </g>
              );
            })}

            {/* 4. Controles de Deslizamiento Paralelo + Eliminación Individual de Tramos (Solo en Modo Estudio y fuera de Unir Pistas) */}
            {mostrarControles && ruta.esActiva && !modoConectarPistas && ruta.aristas.map(arista => {
              const totalSegs = arista.vertices.length - 1;
              const isEdgeHovered = edgeHoverKey === arista.edgeKey;

              // Calcular el segmento más largo para ubicar el botón ✕ (y ↺ si tiene codos manuales)
              let mejorSeg = null;
              let maxLen = -1;
              for (let i = 0; i < totalSegs; i++) {
                const a = arista.vertices[i];
                const b = arista.vertices[i + 1];
                const len = Math.hypot(b.x - a.x, b.y - a.y);
                if (len > maxLen) {
                  maxLen = len;
                  mejorSeg = { a, b, len, esHoriz: Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) };
                }
              }

              const btnBaseX = mejorSeg ? (mejorSeg.a.x + mejorSeg.b.x) / 2 : 0;
              const btnBaseY = mejorSeg ? (mejorSeg.a.y + mejorSeg.b.y) / 2 : 0;
              const btnDelX = mejorSeg ? (mejorSeg.esHoriz ? btnBaseX : btnBaseX + 14) : 0;
              const btnDelY = mejorSeg ? (mejorSeg.esHoriz ? btnBaseY - 14 : btnBaseY) : 0;

              return (
                <g
                  key={`ctrl_${arista.edgeKey}`}
                  onMouseEnter={() => setEdgeHoverKey(arista.edgeKey)}
                  onMouseLeave={() => setEdgeHoverKey(prev => (prev === arista.edgeKey ? null : prev))}
                >
                  {arista.vertices.slice(0, -1).map((vA, segIdx) => {
                    const vB = arista.vertices[segIdx + 1];
                    const dx = vB.x - vA.x;
                    const dy = vB.y - vA.y;
                    const L = Math.hypot(dx, dy);
                    if (L < 14) return null;

                    const esHoriz = Math.abs(dx) >= Math.abs(dy);
                    const cursor = esHoriz ? 'ns-resize' : 'ew-resize';

                    // Dejar 8px libres alrededor de los pads extremos para no interferir con el clic en el pad
                    const ux = dx / L;
                    const uy = dy / L;
                    const recorteIni = segIdx === 0 ? Math.min(8, L * 0.25) : 2;
                    const recorteFin = segIdx === totalSegs - 1 ? Math.min(8, L * 0.25) : 2;
                    const x1 = vA.x + ux * recorteIni;
                    const y1 = vA.y + uy * recorteIni;
                    const x2 = vB.x - ux * recorteFin;
                    const y2 = vB.y - uy * recorteFin;
                    if (Math.hypot(x2 - x1, y2 - y1) < 6) return null;

                    const midX = (x1 + x2) / 2;
                    const midY = (y1 + y2) / 2;
                    const segKey = `${arista.edgeKey}_${segIdx}`;
                    const isHover = segHoverKey === segKey;

                    return (
                      <g
                        key={`seg_${segKey}`}
                        className="interactive-handle"
                        onMouseEnter={() => setSegHoverKey(segKey)}
                        onMouseLeave={() => setSegHoverKey(prev => (prev === segKey ? null : prev))}
                      >
                        {/* Área táctil invisible ancha a lo largo de todo el tramo recto */}
                        <line
                          x1={x1}
                          y1={y1}
                          x2={x2}
                          y2={y2}
                          stroke={isHover ? 'rgba(255, 23, 68, 0.28)' : 'transparent'}
                          strokeWidth={12}
                          strokeLinecap="butt"
                          vectorEffect="non-scaling-stroke"
                          style={{ pointerEvents: 'stroke', cursor }}
                          onMouseDown={(e) => iniciarArrastreSegmento(e, ruta.rutaNetKey, arista, segIdx)}
                          onDoubleClick={(e) => insertarPuenteDobleClic(e, ruta.rutaNetKey, arista, segIdx)}
                          onContextMenu={(e) => manejarEliminarTramo(e, ruta, arista)}
                        >
                          <title>
                            {esHoriz
                              ? 'Arrastra ↑↓ para deslizar tramo | Alt+Arrastrar o Doble clic: puente | Clic derecho: eliminar este tramo'
                              : 'Arrastra ←→ para deslizar tramo | Alt+Arrastrar o Doble clic: puente | Clic derecho: eliminar este tramo'}
                          </title>
                        </line>

                        {/* Pastilla guía discreta en el centro del segmento */}
                        {L >= 22 && (
                          <rect
                            x={esHoriz ? midX - 6 : midX - 2.2}
                            y={esHoriz ? midY - 2.2 : midY - 6}
                            width={esHoriz ? 12 : 4.4}
                            height={esHoriz ? 4.4 : 12}
                            rx="2"
                            ry="2"
                            fill={isHover ? COLOR_PULSO_ACTIVO : '#0f172a'}
                            stroke={isHover ? '#ffffff' : COLOR_PISTA_ACTIVA}
                            strokeWidth="1.1"
                            vectorEffect="non-scaling-stroke"
                            style={{ pointerEvents: 'auto', cursor }}
                            onMouseDown={(e) => iniciarArrastreSegmento(e, ruta.rutaNetKey, arista, segIdx)}
                            onDoubleClick={(e) => insertarPuenteDobleClic(e, ruta.rutaNetKey, arista, segIdx)}
                            onContextMenu={(e) => manejarEliminarTramo(e, ruta, arista)}
                          >
                            <title>
                              {esHoriz
                                ? 'Arrastra ↑↓ para deslizar tramo | Alt+Arrastrar o Doble clic: puente | Clic derecho: eliminar este tramo'
                                : 'Arrastra ←→ para deslizar tramo | Alt+Arrastrar o Doble clic: puente | Clic derecho: eliminar este tramo'}
                            </title>
                          </rect>
                        )}
                      </g>
                    );
                  })}

                  {/* Botones flotantes al pasar cursor sobre el tramo: ✕ Eliminar tramo y ↺ Reset codos */}
                  {isEdgeHovered && mejorSeg && maxLen >= 18 && !dragRutaTemp && (
                    <g className="interactive-handle">
                      {/* Botón ✕ Eliminar solo este tramo */}
                      {onEliminarArista && (
                        <g
                          style={{ pointerEvents: 'auto', cursor: 'pointer' }}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => manejarEliminarTramo(e, ruta, arista)}
                        >
                          <circle
                            cx={btnDelX}
                            cy={btnDelY}
                            r="7.5"
                            fill="#dc2626"
                            stroke="#ffffff"
                            strokeWidth="1.3"
                            vectorEffect="non-scaling-stroke"
                          />
                          <text
                            x={btnDelX}
                            y={btnDelY + 3}
                            textAnchor="middle"
                            fill="#ffffff"
                            style={{ fontSize: '9px', fontWeight: 'bold', fontFamily: 'sans-serif', userSelect: 'none', pointerEvents: 'none' }}
                          >
                            ✕
                          </text>
                          <title>Eliminar solo este tramo (no borra los pads ni mediciones)</title>
                        </g>
                      )}

                      {/* Botón ↺ Resetear solo los codos manuales de este tramo */}
                      {arista.tieneManual && onResetearNodosArista && (
                        <g
                          style={{ pointerEvents: 'auto', cursor: 'pointer' }}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onResetearNodosArista(ruta.rutaNetKey, arista.edgeKey);
                          }}
                        >
                          <circle
                            cx={btnDelX + 16}
                            cy={btnDelY}
                            r="7.5"
                            fill="#d97706"
                            stroke="#ffffff"
                            strokeWidth="1.3"
                            vectorEffect="non-scaling-stroke"
                          />
                          <text
                            x={btnDelX + 16}
                            y={btnDelY + 3}
                            textAnchor="middle"
                            fill="#ffffff"
                            style={{ fontSize: '9px', fontWeight: 'bold', fontFamily: 'sans-serif', userSelect: 'none', pointerEvents: 'none' }}
                          >
                            ↺
                          </text>
                          <title>Restaurar solo los codos de este tramo a ortogonal automático</title>
                        </g>
                      )}
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        );
      })}
    </g>
  );
}
