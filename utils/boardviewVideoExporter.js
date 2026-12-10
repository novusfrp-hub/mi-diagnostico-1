// utils/boardviewVideoExporter.js
// Exportador de video (.webm) 100% en el navegador (Canvas + MediaRecorder).
// Cero carga en Vercel (sin API routes) y cero uso de Firebase Storage.

import { normalizarNetName, esRedPropagable } from './boardviewNetUtils';
import {
  resolverAristasRed,
  generarNodosOrtogonalesAuto,
  construirPathPcbChaflan
} from '../components/BoardviewRatsnest';

/**
 * Carga una imagen con soporte CORS para evitar tainted canvas al grabar.
 */
function cargarImagenAnonima(url) {
  return new Promise((resolve, reject) => {
    if (!url) {
      reject(new Error('No hay imagen de placa cargada para exportar.'));
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen con CORS para grabar video.'));
    img.src = url;
  });
}

/**
 * Construye los datos geométricos precalculados para cada paso de la secuencia
 * antes de iniciar el loop de 30 FPS (mantiene el renderizado liviano en PCs modestas).
 */
function prepararPasosParaVideo({ pasos, componentesVisibles, rutasRedes, caraPlaca, obtenerCategoriaInfo }) {
  const mapaPadsPorNet = new Map();

  componentesVisibles.forEach(comp => {
    if (!comp || !Array.isArray(comp.pads)) return;
    comp.pads.forEach(pad => {
      if (!pad || !esRedPropagable(pad.netName)) return;
      const netNorm = normalizarNetName(pad.netName);
      if (!mapaPadsPorNet.has(netNorm)) {
        const cat = obtenerCategoriaInfo ? obtenerCategoriaInfo(pad.netName || pad.tipo, pad) : null;
        mapaPadsPorNet.set(netNorm, {
          netNorm,
          netLabel: pad.netName,
          color: cat?.color || '#00e5ff',
          puntos: []
        });
      }
      mapaPadsPorNet.get(netNorm).puntos.push({
        padKey: `${comp.id}:${pad.id}`,
        compId: comp.id,
        compNombre: comp.nombre,
        padId: pad.id,
        x: comp.x + pad.x_rel + pad.w / 2,
        y: comp.y + pad.y_rel + pad.h / 2,
        w: pad.w,
        h: pad.h
      });
    });
  });

  const preparados = [];
  for (let i = 0; i < pasos.length; i++) {
    const paso = pasos[i];
    const netNorm = normalizarNetName(paso.netName);
    const info = mapaPadsPorNet.get(netNorm);
    if (!info) continue;

    const rutaNetKey = `${caraPlaca}__${netNorm}`;
    const { configNet, aristas: aristasBase } = resolverAristasRed(info.puntos, rutasRedes?.[rutaNetKey]);
    const sentido = paso.sentido === -1 || (paso.sentido === undefined && configNet.sentido === -1) ? -1 : 1;

    const aristasProcesadas = aristasBase.map(arista => {
      const nodosGuardados = configNet.nodos?.[arista.edgeKey];
      const nodos = Array.isArray(nodosGuardados)
        ? nodosGuardados
        : generarNodosOrtogonalesAuto(arista.pIni, arista.pFin);
      const vertices = [arista.pIni, ...nodos, arista.pFin];
      const invertirPorTopologia = Boolean(arista.invertidaVisual);
      const invertirFlujo = invertirPorTopologia !== (sentido === -1);
      const verticesFlujo = invertirFlujo ? [...vertices].reverse() : vertices;
      return {
        ...arista,
        verticesFlujo,
        pathD: construirPathPcbChaflan(verticesFlujo, 9)
      };
    });

    const aristasOrdenadas = sentido === -1 ? [...aristasProcesadas].reverse() : aristasProcesadas;

    // Detectar si existe componente puente (IC / resistor / bobina) hacia el siguiente paso
    let compPuente = null;
    if (i < pasos.length - 1) {
      const nextNetNorm = normalizarNetName(pasos[i + 1].netName);
      const nextInfo = mapaPadsPorNet.get(nextNetNorm);
      if (nextInfo && nextNetNorm !== netNorm) {
        const compIdsActual = new Set(info.puntos.map(p => p.compId));
        const matchPt = nextInfo.puntos.find(p => compIdsActual.has(p.compId));
        if (matchPt) {
          compPuente = componentesVisibles.find(c => c.id === matchPt.compId) || null;
        }
      }
    }

    preparados.push({
      netNorm,
      netLabel: paso.netName || info.netLabel,
      etiqueta: paso.etiqueta || '',
      color: info.color,
      puntos: info.puntos,
      aristas: aristasOrdenadas,
      sentido,
      compPuente
    });
  }

  return preparados;
}

/**
 * Dibuja un polígono redondeado/chaflanado en Canvas 2D siguiendo un arreglo de vértices.
 */
function trazarVerticesParcialesCanvas(ctx, vertices, progreso) {
  if (!vertices || vertices.length < 2 || progreso <= 0) return;

  const segs = [];
  let longTotal = 0;
  for (let i = 0; i < vertices.length - 1; i++) {
    const dx = vertices[i + 1].x - vertices[i].x;
    const dy = vertices[i + 1].y - vertices[i].y;
    const len = Math.hypot(dx, dy);
    segs.push({ a: vertices[i], b: vertices[i + 1], len });
    longTotal += len;
  }
  if (longTotal <= 0) return;

  const objetivo = longTotal * Math.max(0, Math.min(1, progreso));
  let acumulado = 0;

  ctx.beginPath();
  ctx.moveTo(vertices[0].x, vertices[0].y);

  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (acumulado + s.len <= objetivo) {
      ctx.lineTo(s.b.x, s.b.y);
      acumulado += s.len;
    } else {
      const restante = objetivo - acumulado;
      const t = s.len > 0 ? restante / s.len : 0;
      ctx.lineTo(s.a.x + (s.b.x - s.a.x) * t, s.a.y + (s.b.y - s.a.y) * t);
      break;
    }
  }
  ctx.stroke();
}

/**
 * Exporta una animación fluida (.webm) de una red o secuencia multi-red 100% en el navegador.
 */
export async function exportarVideoAnimacionBoardview({
  imgUrl,
  placaSize = { w: 1024, h: 1024 },
  componentesVisibles = [],
  rutasRedes = {},
  caraPlaca = 'A',
  pasos = [],
  obtenerCategoriaInfo = null,
  nombreTitulo = 'Secuencia PCB',
  nombreArchivo = 'secuencia_pcb.webm',
  fps = 30,
  velocidad = 1,
  onProgreso = null
}) {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('Tu navegador no soporta MediaRecorder para exportar video.');
  }

  const pasosPrep = prepararPasosParaVideo({
    pasos,
    componentesVisibles,
    rutasRedes,
    caraPlaca,
    obtenerCategoriaInfo
  });

  if (pasosPrep.length === 0) {
    throw new Error('No hay redes con al menos 2 pads visibles en esta cara para animar.');
  }

  const img = await cargarImagenAnonima(imgUrl);

  const canvasW = 1280;
  const canvasH = 720;
  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');

  const baseW = placaSize?.w || img.naturalWidth || 1024;
  const baseH = placaSize?.h || img.naturalHeight || 1024;
  const pad = 28;
  const scale = Math.min((canvasW - pad * 2) / baseW, (canvasH - 96) / baseH);
  const offsetX = Math.round((canvasW - baseW * scale) / 2);
  const offsetY = Math.round((canvasH - 44 - baseH * scale) / 2) + 44;

  const mimeCandidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm'
  ];
  const mimeType = mimeCandidates.find(m => MediaRecorder.isTypeSupported(m)) || 'video/webm';

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 3200000
  });

  const chunks = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const finalizadoPromise = new Promise((resolve, reject) => {
    recorder.onerror = (ev) => reject(ev?.error || new Error('Error al grabar el video.'));
    recorder.onstop = () => {
      try {
        const blob = new Blob(chunks, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = nombreArchivo.endsWith('.webm') ? nombreArchivo : `${nombreArchivo}.webm`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        stream.getTracks().forEach(t => t.stop());
        resolve({ ok: true, sizeBytes: blob.size });
      } catch (err) {
        reject(err);
      }
    };
  });

  const duracionPasoMs = Math.round(1900 / Math.max(0.25, velocidad));
  const duracionPuenteMs = 550;
  const duracionCierreMs = 900;

  const lineaTiempos = [];
  let cursorMs = 0;
  pasosPrep.forEach((p, idx) => {
    const inicioPaso = cursorMs;
    const finPaso = inicioPaso + duracionPasoMs;
    const finPuente = p.compPuente ? finPaso + duracionPuenteMs : finPaso;
    lineaTiempos.push({ idx, paso: p, inicioPaso, finPaso, finPuente });
    cursorMs = finPuente;
  });
  const totalMs = cursorMs + duracionCierreMs;
  const totalFrames = Math.ceil((totalMs / 1000) * fps);
  const frameIntervalMs = 1000 / fps;

  recorder.start(250);

  for (let f = 0; f <= totalFrames; f++) {
    const tMs = Math.min(totalMs, f * frameIntervalMs);
    if (onProgreso) onProgreso(Math.round((f / totalFrames) * 100));

    // 1. Fondo y foto de placa
    ctx.fillStyle = '#05070d';
    ctx.fillRect(0, 0, canvasW, canvasH);

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, baseW, baseH);

    // 2. Pads base sutiles
    componentesVisibles.forEach(comp => {
      (comp.pads || []).forEach(p => {
        const px = comp.x + p.x_rel;
        const py = comp.y + p.y_rel;
        const cat = obtenerCategoriaInfo ? obtenerCategoriaInfo(p.netName || p.tipo, p) : null;
        ctx.fillStyle = cat?.color || '#eab308';
        ctx.globalAlpha = 0.72;
        ctx.fillRect(px, py, p.w, p.h);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1 / scale;
        ctx.strokeRect(px, py, p.w, p.h);
      });
    });

    // 3. Dibujar pasos ya completados y el paso activo
    let pasoActualMeta = lineaTiempos[lineaTiempos.length - 1];
    let enPuente = false;

    for (let k = 0; k < lineaTiempos.length; k++) {
      const item = lineaTiempos[k];
      if (tMs < item.inicioPaso) break;
      pasoActualMeta = item;

      const progPaso = Math.min(1, (tMs - item.inicioPaso) / duracionPasoMs);
      enPuente = tMs >= item.finPaso && tMs < item.finPuente && Boolean(item.paso.compPuente);

      const aristas = item.paso.aristas;
      const nAr = aristas.length || 1;

      aristas.forEach((ar, arIdx) => {
        const segStart = arIdx / nAr;
        const segEnd = (arIdx + 1) / nAr;
        const segProg = Math.max(0, Math.min(1, (progPaso - segStart) / (segEnd - segStart)));
        if (segProg <= 0) return;

        // Riel negro
        ctx.strokeStyle = '#05070d';
        ctx.lineWidth = 5.6 / scale;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        trazarVerticesParcialesCanvas(ctx, ar.verticesFlujo, segProg);

        // Cuerpo color de la red
        ctx.strokeStyle = item.paso.color;
        ctx.lineWidth = 3.2 / scale;
        trazarVerticesParcialesCanvas(ctx, ar.verticesFlujo, segProg);

        // Pulso blanco en la punta activa
        if (progPaso < 1) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.0 / scale;
          trazarVerticesParcialesCanvas(ctx, ar.verticesFlujo, segProg);
        }
      });

      // Resaltar pads alcanzados
      item.paso.puntos.forEach(pt => {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4 / scale, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = item.paso.color;
        ctx.lineWidth = 2 / scale;
        ctx.stroke();
      });

      // Destello dorado sobre el componente/IC puente cuando cambia de red
      if (enPuente && item.paso.compPuente) {
        const cp = item.paso.compPuente;
        ctx.fillStyle = 'rgba(251, 191, 36, 0.32)';
        ctx.fillRect(cp.x - 4 / scale, cp.y - 4 / scale, cp.w + 8 / scale, cp.h + 8 / scale);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 3 / scale;
        ctx.strokeRect(cp.x - 4 / scale, cp.y - 4 / scale, cp.w + 8 / scale, cp.h + 8 / scale);
      }
    }

    ctx.restore();

    // 4. Barra HUD superior limpia en el video
    ctx.fillStyle = 'rgba(9, 13, 22, 0.92)';
    ctx.fillRect(0, 0, canvasW, 44);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 16px Segoe UI, sans-serif';
    ctx.fillText(`🎬 ${nombreTitulo}`, 18, 28);

    const pAct = pasoActualMeta.paso;
    const textoPaso = enPuente && pAct.compPuente
      ? `⚡ Cruza ${pAct.compPuente.nombre} → siguiente línea`
      : `Paso ${pasoActualMeta.idx + 1}/${lineaTiempos.length}: ${pAct.netLabel}${pAct.etiqueta ? ` — ${pAct.etiqueta}` : ''}`;

    ctx.fillStyle = enPuente ? '#fbbf24' : '#ffffff';
    ctx.font = 'bold 15px Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(textoPaso, canvasW - 18, 28);
    ctx.textAlign = 'left';

    // Esperar el intervalo real de frame para que MediaRecorder capture a 30 FPS reales
    await new Promise(r => setTimeout(r, frameIntervalMs));
  }

  recorder.stop();
  return finalizadoPromise;
}
