// components/boardview/InspectorConsultaPro.jsx
// Inspector técnico derecho de solo lectura para Modo Consulta (estándar IDE mate, cero AI slop).
import React, { useState, useMemo } from 'react';
import {
  Crosshair, Play, Square, ChevronDown, ChevronRight,
  Cpu, Activity, AlertTriangle, CheckCircle2, X
} from 'lucide-react';
import {
  normalizarNetName,
  esRedPropagable,
  extraerValorPad,
  normalizarConectoresFpc,
  obtenerValoresPinFpc
} from '../../utils/boardviewNetUtils';
import { detectarFamiliaSemanticaNet } from '../../utils/lineColorTheme';

const ESCALAS_COMPACTAS = [
  { id: 'diodo', label: 'Diodo', unidad: 'V' },
  { id: 'voltio', label: 'V', unidad: 'V' },
  { id: 'ua', label: 'uA', unidad: 'uA' },
  { id: 'ohmio', label: 'Ohm', unidad: 'Ω' }
];

function prioridadAccesibilidad(tipo) {
  if (tipo === 'TestPoint') return { rank: 1, desc: 'Punto de prueba' };
  if (tipo === 'Capacitor' || tipo === 'Resistencia' || tipo === 'Bobina' || tipo === 'Diodo') {
    return { rank: 2, desc: `Pad de ${tipo.toLowerCase()}` };
  }
  if (tipo === 'Pin_FPC' || tipo === 'Conector') return { rank: 3, desc: 'Pin de conector' };
  if (tipo === 'Transistor') return { rank: 4, desc: 'Pad de transistor' };
  return { rank: 9, desc: 'Pad bajo IC' };
}

function evaluarEstadoPad(pad, escala) {
  if (!pad) return null;
  if (pad.tipo === 'GND' || pad.netName === 'GND') {
    return { texto: 'TIERRA (GND)', color: '#9ca3af', bg: '#1a1d24' };
  }
  if (pad.tipo === 'NC' || pad.netName === 'NC') {
    return { texto: 'NO CONECTADO', color: '#60a5fa', bg: '#121c2e' };
  }

  const valAct = extraerValorPad(pad, escala, 'actual');
  const valSano = extraerValorPad(pad, escala, 'sano');
  if (valAct === '---') return null;
  if (valAct === 'OL') {
    return valSano === 'OL'
      ? { texto: 'OL NORMAL', color: '#34d399', bg: '#0d231c' }
      : { texto: 'LÍNEA ABIERTA (OL)', color: '#f59e0b', bg: '#261c0c' };
  }

  const nAct = parseFloat(valAct);
  const nSano = parseFloat(valSano);
  if (Number.isNaN(nAct)) return null;

  if (escala === 'diodo') {
    if (nAct < 0.050) return { texto: 'CORTO DETECTADO', color: '#ef4444', bg: '#2a1215' };
    if (!Number.isNaN(nSano) && Math.abs(nAct - nSano) <= 0.040) {
      return { texto: 'VALOR NORMAL', color: '#34d399', bg: '#0d231c' };
    }
    if (!Number.isNaN(nSano)) return { texto: 'VALOR ALTERADO', color: '#f59e0b', bg: '#261c0c' };
  }
  return { texto: `MEDIDO: ${valAct}`, color: '#60a5fa', bg: '#121c2e' };
}

export default function InspectorConsultaPro({
  componentes = [],
  compActivo = null,
  padActivo = null,
  activeNetName = null,
  activeScale = 'diodo',
  onCambiarEscala = null,
  fpcs = [],
  fpcBateria = null,
  themeColores = null,
  reproduccionActiva = null,
  onAnimarRed = null,
  onDetenerAnimacion = null,
  onSeleccionarPad = null,
  onVerTodaLaLinea = null,
  onLimpiarSeleccion = null
}) {
  const [tab, setTab] = useState('seleccion'); // 'seleccion' | 'diagnostico'
  const [acordeonIcsAbierto, setAcordeonIcsAbierto] = useState(false);
  const [acordeonTodosAbierto, setAcordeonTodosAbierto] = useState(false);

  const esRedValida = Boolean(activeNetName && esRedPropagable(activeNetName));
  const netNorm = esRedValida ? normalizarNetName(activeNetName) : '';

  const familiaInfo = useMemo(() => {
    if (!padActivo) return null;
    return detectarFamiliaSemanticaNet(padActivo.netName || padActivo.tipo, padActivo, themeColores);
  }, [padActivo, themeColores]);

  // Todos los pads de la línea activa
  const padsDeLaLinea = useMemo(() => {
    if (!esRedValida) return [];
    const lista = [];
    componentes.forEach((c) => {
      if (!c || !Array.isArray(c.pads)) return;
      c.pads.forEach((p) => {
        if (normalizarNetName(p.netName) === netNorm) {
          lista.push({ comp: c, pad: p });
        }
      });
    });
    return lista;
  }, [componentes, esRedValida, netNorm]);

  // Ranking "DÓNDE MEDIR" (prioriza TestPoints y pasivos accesibles)
  const puntosDondeMedir = useMemo(() => {
    if (padsDeLaLinea.length === 0) return [];
    return padsDeLaLinea
      .map((item) => {
        const prio = prioridadAccesibilidad(item.comp.tipo);
        return { ...item, ...prio };
      })
      .filter((item) => item.rank < 9)
      .sort((a, b) => a.rank - b.rank || a.comp.nombre.localeCompare(b.comp.nombre))
      .slice(0, 6);
  }, [padsDeLaLinea]);

  // Circuitos integrados y conectores en la línea (+ cruce con bandeja FPC)
  const icsYConectores = useMemo(() => {
    if (!esRedValida) return [];
    const resultado = [];
    const vistos = new Set();

    padsDeLaLinea.forEach(({ comp, pad }) => {
      if (comp.tipo === 'IC' || comp.tipo === 'Pin_FPC' || comp.tipo === 'Conector' || comp.tipo === 'Transistor') {
        const key = `${comp.id}_${pad.id}`;
        if (!vistos.has(key)) {
          vistos.add(key);
          resultado.push({
            key,
            titulo: `${comp.nombre}.${pad.id}`,
            subtitulo: `${comp.tipo} · Cara ${comp.cara || 'A'}`,
            comp,
            pad
          });
        }
      }
    });

    const conectores = normalizarConectoresFpc(fpcs, fpcBateria);
    conectores.forEach((fpc) => {
      (fpc.pines || []).forEach((pin) => {
        if (normalizarNetName(pin.nombre) === netNorm) {
          const vals = obtenerValoresPinFpc(pin, activeScale);
          resultado.push({
            key: `fpc_${fpc.id}_${pin.id}`,
            titulo: `${fpc.nombre} · Pin ${pin.id}`,
            subtitulo: vals.valorSano !== '---' ? `FPC vinculado · Ref: ${vals.valorSano}` : 'FPC vinculado',
            comp: null,
            pad: null
          });
        }
      });
    });

    return resultado;
  }, [esRedValida, padsDeLaLinea, fpcs, fpcBateria, netNorm, activeScale]);

  // Resumen de líneas principales cuando no hay selección
  const resumenLineasSector = useMemo(() => {
    const mapa = new Map();
    componentes.forEach((c) => {
      (c.pads || []).forEach((p) => {
        if (!esRedPropagable(p.netName)) return;
        const norm = normalizarNetName(p.netName);
        if (!mapa.has(norm)) {
          mapa.set(norm, { netName: p.netName, count: 0, comp: c, pad: p });
        }
        mapa.get(norm).count += 1;
      });
    });
    return Array.from(mapa.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);
  }, [componentes]);

  // Hallazgos de medición para la pestaña Diagnóstico
  const hallazgosMedicion = useMemo(() => {
    const cortos = [];
    const alterados = [];
    const medidos = [];
    componentes.forEach((c) => {
      (c.pads || []).forEach((p) => {
        if (p.tipo === 'GND' || p.netName === 'GND') return;
        const estado = evaluarEstadoPad(p, activeScale);
        if (!estado) return;
        const entry = { comp: c, pad: p, estado, valAct: extraerValorPad(p, activeScale, 'actual'), valSano: extraerValorPad(p, activeScale, 'sano') };
        if (estado.texto.includes('CORTO')) cortos.push(entry);
        else if (estado.texto.includes('ALTERADO') || estado.texto.includes('ABIERTA')) alterados.push(entry);
        else medidos.push(entry);
      });
    });
    return { cortos, alterados, medidos };
  }, [componentes, activeScale]);

  const escalaCfg = ESCALAS_COMPACTAS.find(e => e.id === activeScale) || ESCALAS_COMPACTAS[0];
  const valSanoActual = padActivo ? extraerValorPad(padActivo, activeScale, 'sano') : '---';
  const valMedidoActual = padActivo ? extraerValorPad(padActivo, activeScale, 'actual') : '---';
  const estadoPad = padActivo ? evaluarEstadoPad(padActivo, activeScale) : null;

  return (
    <aside
      style={{
        width: '310px',
        minWidth: '310px',
        height: '100%',
        backgroundColor: '#111317',
        borderLeft: '1px solid #1f242d',
        display: 'flex',
        flexDirection: 'column',
        color: '#e5e7eb',
        fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
        overflow: 'hidden'
      }}
    >
      {/* Cabecera de pestañas */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 10px',
          height: '38px',
          borderBottom: '1px solid #1f242d',
          flexShrink: 0
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', height: '100%' }}>
          <button
            type="button"
            onClick={() => setTab('seleccion')}
            style={{
              height: '100%',
              padding: '0 8px',
              background: 'transparent',
              border: 'none',
              borderBottom: tab === 'seleccion' ? '2px solid #3b82f6' : '2px solid transparent',
              color: tab === 'seleccion' ? '#f3f4f6' : '#8b92a5',
              fontSize: '0.76rem',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Selección
          </button>
          <button
            type="button"
            onClick={() => setTab('diagnostico')}
            style={{
              height: '100%',
              padding: '0 8px',
              background: 'transparent',
              border: 'none',
              borderBottom: tab === 'diagnostico' ? '2px solid #3b82f6' : '2px solid transparent',
              color: tab === 'diagnostico' ? '#f3f4f6' : '#8b92a5',
              fontSize: '0.76rem',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px'
            }}
          >
            Diagnóstico
            {(hallazgosMedicion.cortos.length + hallazgosMedicion.alterados.length) > 0 && (
              <span
                style={{
                  fontSize: '0.64rem',
                  padding: '0 5px',
                  borderRadius: '999px',
                  backgroundColor: hallazgosMedicion.cortos.length > 0 ? '#2a1215' : '#261c0c',
                  color: hallazgosMedicion.cortos.length > 0 ? '#ef4444' : '#f59e0b',
                  fontFamily: "Consolas, 'JetBrains Mono', monospace"
                }}
              >
                {hallazgosMedicion.cortos.length + hallazgosMedicion.alterados.length}
              </span>
            )}
          </button>
        </div>

        {(compActivo || padActivo) && (
          <button
            type="button"
            onClick={onLimpiarSeleccion}
            style={{
              padding: '3px 8px',
              borderRadius: '5px',
              border: '1px solid #1f242d',
              backgroundColor: '#161920',
              color: '#9ca3af',
              fontSize: '0.7rem',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}
            title="Limpiar selección (Esc)"
          >
            <X size={11} /> Limpiar
          </button>
        )}
      </div>

      {/* Contenido scrollable */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '14px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {tab === 'diagnostico' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.07em', color: '#6b7280', textTransform: 'uppercase' }}>
              Resumen de mediciones ({escalaCfg.label})
            </div>

            {hallazgosMedicion.cortos.length === 0 && hallazgosMedicion.alterados.length === 0 && hallazgosMedicion.medidos.length === 0 ? (
              <div style={{ backgroundColor: '#161920', border: '1px solid #1f242d', borderRadius: '8px', padding: '14px', fontSize: '0.75rem', color: '#8b92a5', lineHeight: 1.45 }}>
                Aún no hay mediciones de prueba registradas en este sector. Cambia a Modo Diagnóstico para medir con el multímetro USB.
              </div>
            ) : (
              <>
                {hallazgosMedicion.cortos.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#ef4444', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <AlertTriangle size={12} /> Cortos detectados ({hallazgosMedicion.cortos.length})
                    </div>
                    {hallazgosMedicion.cortos.map(({ comp, pad, valAct }) => (
                      <button
                        key={`${comp.id}_${pad.id}`}
                        type="button"
                        onClick={() => onSeleccionarPad && onSeleccionarPad(comp, pad)}
                        style={{
                          textAlign: 'left',
                          padding: '8px 10px',
                          borderRadius: '6px',
                          backgroundColor: '#1c1215',
                          border: '1px solid #471d22',
                          color: '#f3f4f6',
                          cursor: 'pointer',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center'
                        }}
                      >
                        <span style={{ fontFamily: "Consolas, 'JetBrains Mono', monospace", fontSize: '0.76rem', fontWeight: 600 }}>
                          {comp.nombre}.{pad.id}
                        </span>
                        <span style={{ fontFamily: "Consolas, 'JetBrains Mono', monospace", fontSize: '0.74rem', color: '#ef4444', fontWeight: 700 }}>
                          {valAct} {escalaCfg.unidad}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {hallazgosMedicion.alterados.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#f59e0b', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Activity size={12} /> Valores alterados / OL ({hallazgosMedicion.alterados.length})
                    </div>
                    {hallazgosMedicion.alterados.map(({ comp, pad, valAct, valSano }) => (
                      <button
                        key={`${comp.id}_${pad.id}`}
                        type="button"
                        onClick={() => onSeleccionarPad && onSeleccionarPad(comp, pad)}
                        style={{
                          textAlign: 'left',
                          padding: '8px 10px',
                          borderRadius: '6px',
                          backgroundColor: '#161920',
                          border: '1px solid #362a14',
                          color: '#f3f4f6',
                          cursor: 'pointer',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center'
                        }}
                      >
                        <div>
                          <div style={{ fontFamily: "Consolas, 'JetBrains Mono', monospace", fontSize: '0.76rem', fontWeight: 600 }}>
                            {comp.nombre}.{pad.id}
                          </div>
                          <div style={{ fontSize: '0.67rem', color: '#8b92a5' }}>
                            Ref: {valSano}
                          </div>
                        </div>
                        <span style={{ fontFamily: "Consolas, 'JetBrains Mono', monospace", fontSize: '0.74rem', color: '#f59e0b', fontWeight: 700 }}>
                          {valAct}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {hallazgosMedicion.medidos.length > 0 && (
                  <div style={{ fontSize: '0.72rem', color: '#34d399', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <CheckCircle2 size={13} /> {hallazgosMedicion.medidos.length} pads con lectura normal en {escalaCfg.label}.
                  </div>
                )}
              </>
            )}
          </div>
        ) : !compActivo || !padActivo ? (
          /* Estado vacío */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <div style={{ fontSize: '0.67rem', fontWeight: 700, letterSpacing: '0.08em', color: '#6b7280', textTransform: 'uppercase' }}>
                SELECCIÓN
              </div>
              <h3 style={{ margin: '4px 0', fontSize: '1.05rem', fontWeight: 600, color: '#f3f4f6' }}>
                Selecciona un punto
              </h3>
              <p style={{ margin: 0, fontSize: '0.76rem', color: '#8b92a5', lineHeight: 1.45 }}>
                Explora la placa o utiliza el buscador (<span style={{ fontFamily: "Consolas, 'JetBrains Mono', monospace", color: '#cbd5e1' }}>Ctrl+K</span>).
              </p>
            </div>

            {resumenLineasSector.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ fontSize: '0.67rem', fontWeight: 700, letterSpacing: '0.08em', color: '#6b7280', textTransform: 'uppercase' }}>
                  Líneas principales del sector
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                  {resumenLineasSector.map((item) => {
                    const fam = detectarFamiliaSemanticaNet(item.netName, item.pad, themeColores);
                    return (
                      <button
                        key={item.netName}
                        type="button"
                        onClick={() => onSeleccionarPad && onSeleccionarPad(item.comp, item.pad)}
                        style={{
                          textAlign: 'left',
                          padding: '7px 10px',
                          borderRadius: '6px',
                          backgroundColor: '#161920',
                          border: '1px solid #1f242d',
                          color: '#e5e7eb',
                          cursor: 'pointer',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                          <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: fam.color, flexShrink: 0 }} />
                          <span style={{ fontFamily: "Consolas, 'JetBrains Mono', monospace", fontSize: '0.74rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.netName}
                          </span>
                        </div>
                        <span style={{ fontSize: '0.67rem', color: '#8b92a5', flexShrink: 0 }}>
                          {item.count} pads
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Detalle técnico de Selección */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {/* Cabecera Selección */}
            <div>
              <div style={{ fontSize: '0.67rem', fontWeight: 700, letterSpacing: '0.08em', color: '#6b7280', textTransform: 'uppercase' }}>
                SELECCIÓN
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '3px', flexWrap: 'wrap' }}>
                <span style={{ fontFamily: "Consolas, 'JetBrains Mono', monospace", fontSize: '1.15rem', fontWeight: 700, color: '#f3f4f6' }}>
                  {compActivo.nombre}.{padActivo.id}
                </span>
                {familiaInfo && (
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 600,
                      padding: '2px 8px',
                      borderRadius: '5px',
                      backgroundColor: '#162032',
                      border: `1px solid ${familiaInfo.color}55`,
                      color: familiaInfo.color
                    }}
                  >
                    {familiaInfo.nombre}
                  </span>
                )}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#8b92a5', marginTop: '3px' }}>
                Cara {compActivo.cara || 'A'} · Pin {padActivo.id}
              </div>
            </div>

            {/* Tarjeta VALOR DEL PAD (4 escalas) */}
            <div
              style={{
                backgroundColor: '#131822',
                border: '1px solid #222b3a',
                borderRadius: '8px',
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '0.66rem', fontWeight: 700, letterSpacing: '0.07em', color: '#60a5fa', textTransform: 'uppercase' }}>
                  Valor del pad
                </span>
                <div style={{ display: 'flex', gap: '2px', backgroundColor: '#090a0c', padding: '2px', borderRadius: '5px', border: '1px solid #1f242d' }}>
                  {ESCALAS_COMPACTAS.map((esc) => {
                    const act = activeScale === esc.id;
                    return (
                      <button
                        key={esc.id}
                        type="button"
                        onClick={() => onCambiarEscala && onCambiarEscala(esc.id)}
                        style={{
                          padding: '2px 6px',
                          borderRadius: '3px',
                          border: 'none',
                          fontSize: '0.64rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          backgroundColor: act ? '#1f2937' : 'transparent',
                          color: act ? '#f3f4f6' : '#6b7280'
                        }}
                      >
                        {esc.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px' }}>
                <span
                  style={{
                    fontFamily: "Consolas, 'JetBrains Mono', monospace",
                    fontSize: '1.25rem',
                    fontWeight: 700,
                    color: valSanoActual !== '---' ? '#34d399' : '#e5e7eb'
                  }}
                >
                  {valSanoActual !== '---' ? `${valSanoActual} ${escalaCfg.unidad}` : '—'}
                </span>
                <span style={{ fontSize: '0.68rem', color: '#8b92a5' }}>
                  {valSanoActual !== '---' ? 'Referencia placa sana' : 'Sin valor registrado'}
                </span>
              </div>

              {estadoPad && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '4px 8px',
                    borderRadius: '5px',
                    backgroundColor: estadoPad.bg,
                    fontSize: '0.69rem',
                    fontWeight: 600,
                    color: estadoPad.color
                  }}
                >
                  <span>{estadoPad.texto}</span>
                  {valMedidoActual !== '---' && (
                    <span style={{ fontFamily: "Consolas, 'JetBrains Mono', monospace" }}>
                      {valMedidoActual} {escalaCfg.unidad}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* LÍNEA */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', borderTop: '1px solid #1f242d', paddingTop: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '0.66rem', fontWeight: 700, letterSpacing: '0.07em', color: '#6b7280', textTransform: 'uppercase' }}>
                  Línea
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  {esRedValida && (onAnimarRed || onDetenerAnimacion) && (
                    <button
                      type="button"
                      onClick={() => (reproduccionActiva?.modo === 'red' ? onDetenerAnimacion?.() : onAnimarRed?.())}
                      style={{
                        padding: '3px 7px',
                        borderRadius: '5px',
                        border: '1px solid #1f242d',
                        backgroundColor: reproduccionActiva?.modo === 'red' ? '#2a1215' : '#161920',
                        color: reproduccionActiva?.modo === 'red' ? '#ef4444' : '#cbd5e1',
                        fontSize: '0.67rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                      title="Animar recorrido de esta línea"
                    >
                      {reproduccionActiva?.modo === 'red' ? <Square size={10} /> : <Play size={10} />}
                      {reproduccionActiva?.modo === 'red' ? 'Detener' : 'Animar'}
                    </button>
                  )}
                  {esRedValida && padsDeLaLinea.length > 1 && onVerTodaLaLinea && (
                    <button
                      type="button"
                      onClick={() => onVerTodaLaLinea(padsDeLaLinea)}
                      style={{
                        padding: '3px 8px',
                        borderRadius: '5px',
                        border: '1px solid #1f242d',
                        backgroundColor: '#161920',
                        color: '#e5e7eb',
                        fontSize: '0.67rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <Crosshair size={11} /> Ver toda la línea
                    </button>
                  )}
                </div>
              </div>
              <div style={{ fontFamily: "Consolas, 'JetBrains Mono', monospace", fontSize: '0.86rem', fontWeight: 700, color: '#f3f4f6', wordBreak: 'break-all' }}>
                {padActivo.netName || 'NC'}
              </div>
            </div>

            {/* COMPONENTE */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', borderTop: '1px solid #1f242d', paddingTop: '12px' }}>
              <span style={{ fontSize: '0.66rem', fontWeight: 700, letterSpacing: '0.07em', color: '#6b7280', textTransform: 'uppercase' }}>
                Componente {compActivo.nombre}
              </span>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#cbd5e1' }}>
                <span style={{ color: '#8b92a5' }}>Tipo</span>
                <span style={{ fontWeight: 600 }}>{compActivo.tipo}</span>
              </div>
            </div>

            {/* DÓNDE MEDIR */}
            {esRedValida && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', borderTop: '1px solid #1f242d', paddingTop: '12px' }}>
                <span style={{ fontSize: '0.66rem', fontWeight: 700, letterSpacing: '0.07em', color: '#6b7280', textTransform: 'uppercase' }}>
                  Dónde medir
                </span>
                {puntosDondeMedir.length === 0 ? (
                  <div style={{ fontSize: '0.72rem', color: '#6b7280', padding: '6px 0' }}>
                    Sin componentes pasivos o puntos de prueba accesibles en esta línea.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    {puntosDondeMedir.map(({ comp, pad, desc }) => {
                      const val = extraerValorPad(pad, activeScale, 'sano');
                      const esActual = compActivo.id === comp.id && padActivo.id === pad.id;
                      return (
                        <button
                          key={`dm_${comp.id}_${pad.id}`}
                          type="button"
                          onClick={() => onSeleccionarPad && onSeleccionarPad(comp, pad)}
                          style={{
                            textAlign: 'left',
                            padding: '7px 10px',
                            borderRadius: '6px',
                            backgroundColor: esActual ? '#221518' : '#161920',
                            border: esActual ? '1px solid #ef4444' : '1px solid #1f242d',
                            color: '#e5e7eb',
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '8px'
                          }}
                        >
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', minWidth: 0 }}>
                            <span style={{ fontFamily: "Consolas, 'JetBrains Mono', monospace", fontSize: '0.76rem', fontWeight: 600, color: esActual ? '#fca5a5' : '#f3f4f6' }}>
                              {comp.nombre}.{pad.id}
                            </span>
                            <span style={{ fontSize: '0.67rem', color: '#8b92a5' }}>
                              {desc}{(comp.cara && comp.cara !== (compActivo.cara || 'A')) ? ` · Cara ${comp.cara}` : ''}
                            </span>
                          </div>
                          <span style={{ fontFamily: "Consolas, 'JetBrains Mono', monospace", fontSize: '0.7rem', color: val !== '---' ? '#34d399' : '#6b7280', flexShrink: 0 }}>
                            {val !== '---' ? val : '—'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Acordeón CIRCUITOS INTEGRADOS Y CONECTORES */}
            {esRedValida && (
              <div style={{ borderTop: '1px solid #1f242d', paddingTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setAcordeonIcsAbierto(prev => !prev)}
                  style={{
                    width: '100%',
                    background: 'transparent',
                    border: 'none',
                    padding: '2px 0',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    cursor: 'pointer',
                    color: '#9ca3af'
                  }}
                >
                  <span style={{ fontSize: '0.66rem', fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    <Cpu size={11} /> Circuitos integrados y conectores ({icsYConectores.length})
                  </span>
                  {acordeonIcsAbierto ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </button>
                {acordeonIcsAbierto && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '8px' }}>
                    {icsYConectores.length === 0 ? (
                      <div style={{ fontSize: '0.71rem', color: '#6b7280' }}>No hay ICs ni conectores en esta línea.</div>
                    ) : (
                      icsYConectores.map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          disabled={!item.comp}
                          onClick={() => item.comp && item.pad && onSeleccionarPad && onSeleccionarPad(item.comp, item.pad)}
                          style={{
                            textAlign: 'left',
                            padding: '6px 9px',
                            borderRadius: '6px',
                            backgroundColor: '#161920',
                            border: '1px solid #1f242d',
                            color: '#e5e7eb',
                            cursor: item.comp ? 'pointer' : 'default',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          <span style={{ fontFamily: "Consolas, 'JetBrains Mono', monospace", fontSize: '0.74rem', fontWeight: 600 }}>
                            {item.titulo}
                          </span>
                          <span style={{ fontSize: '0.66rem', color: '#8b92a5' }}>{item.subtitulo}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Acordeón TODOS LOS PADS DE LA LÍNEA */}
            {esRedValida && (
              <div style={{ borderTop: '1px solid #1f242d', paddingTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setAcordeonTodosAbierto(prev => !prev)}
                  style={{
                    width: '100%',
                    background: 'transparent',
                    border: 'none',
                    padding: '2px 0',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    cursor: 'pointer',
                    color: '#9ca3af'
                  }}
                >
                  <span style={{ fontSize: '0.66rem', fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase' }}>
                    Todos los pads de la línea ({padsDeLaLinea.length})
                  </span>
                  {acordeonTodosAbierto ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </button>
                {acordeonTodosAbierto && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '8px', maxHeight: '220px', overflowY: 'auto' }}>
                    {padsDeLaLinea.map(({ comp, pad }) => {
                      const esActual = compActivo.id === comp.id && padActivo.id === pad.id;
                      return (
                        <button
                          key={`all_${comp.id}_${pad.id}`}
                          type="button"
                          onClick={() => onSeleccionarPad && onSeleccionarPad(comp, pad)}
                          style={{
                            textAlign: 'left',
                            padding: '5px 8px',
                            borderRadius: '5px',
                            backgroundColor: esActual ? '#221518' : '#161920',
                            border: esActual ? '1px solid #ef4444' : '1px solid #1f242d',
                            color: esActual ? '#fca5a5' : '#cbd5e1',
                            fontFamily: "Consolas, 'JetBrains Mono', monospace",
                            fontSize: '0.72rem',
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between'
                          }}
                        >
                          <span>{comp.nombre}.{pad.id}</span>
                          <span style={{ color: '#6b7280', fontSize: '0.66rem' }}>Cara {comp.cara || 'A'}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
