// components/boardview/ModalColoresLineas.jsx
// Selector de paleta semántica para las 16 familias eléctricas (estándar IDE mate, cero AI slop).
// Persiste en localStorage (0 lecturas/escrituras en Firestore).
import React, { useState, useEffect } from 'react';
import { X, RotateCcw, Check } from 'lucide-react';
import {
  FAMILIAS_LINEAS_16,
  cargarTemaColoresLineas,
  guardarTemaColoresLineas,
  obtenerMapaColoresDefault,
  esColorReservado
} from '../../utils/lineColorTheme';

export default function ModalColoresLineas({ abierto, onCerrar, onGuardar }) {
  const [modo, setModo] = useState('clasico');
  const [colores, setColores] = useState(() => obtenerMapaColoresDefault('clasico'));
  const [avisoReservado, setAvisoReservado] = useState('');

  useEffect(() => {
    if (abierto) {
      const actual = cargarTemaColoresLineas();
      setModo(actual.modo);
      setColores(actual.colores);
      setAvisoReservado('');
    }
  }, [abierto]);

  if (!abierto) return null;

  const cambiarModo = (nuevoModo) => {
    setModo(nuevoModo);
    setColores(obtenerMapaColoresDefault(nuevoModo));
    setAvisoReservado('');
  };

  const cambiarColorFamilia = (famId, nuevoHex) => {
    if (esColorReservado(nuevoHex)) {
      setAvisoReservado('El rojo vivo queda reservado para la selección activa y el gris oscuro para GND.');
    } else {
      setAvisoReservado('');
    }
    setColores(prev => ({ ...prev, [famId]: nuevoHex }));
  };

  const restablecer = () => {
    setColores(obtenerMapaColoresDefault(modo));
    setAvisoReservado('');
  };

  const guardar = () => {
    const config = { modo, colores };
    guardarTemaColoresLineas(config);
    if (onGuardar) onGuardar(config);
    if (onCerrar) onCerrar();
  };

  // Muestras para la vista previa dual (placa oscura / esquema blanco)
  const muestrasPreview = [
    { label: 'PP_VDD_MAIN', famId: 'alimentacion' },
    { label: 'UART1_TXD', famId: 'uart' },
    { label: 'I2C0_SDA', famId: 'i2c' },
    { label: 'USB_DP', famId: 'usb' },
    { label: 'XTAL_24M', famId: 'reloj' }
  ];

  // Ordenar en 2 columnas de 8 filas como el estándar IDE
  const colIzq = ['alimentacion', 'i2c', 'usb', 'pcie', 'audio', 'reset', 'interrupcion', 'medida'];
  const colDer = ['uart', 'spi', 'mipi', 'rf', 'reloj', 'habilitacion', 'power_good', 'depuracion'];
  const ordenVisual = [];
  for (let i = 0; i < 8; i++) {
    const f1 = FAMILIAS_LINEAS_16.find(f => f.id === colIzq[i]);
    const f2 = FAMILIAS_LINEAS_16.find(f => f.id === colDer[i]);
    if (f1) ordenVisual.push(f1);
    if (f2) ordenVisual.push(f2);
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.72)',
        zIndex: 4600,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
      onClick={onCerrar}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '580px',
          backgroundColor: '#111317',
          border: '1px solid #1f242d',
          borderRadius: '10px',
          padding: '18px 20px',
          color: '#e5e7eb',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
          <div>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.08em', color: '#60a5fa', textTransform: 'uppercase' }}>
              COLORES
            </div>
            <h3 style={{ margin: '2px 0 4px 0', fontSize: '1.05rem', fontWeight: 600, color: '#f3f4f6' }}>
              Elige el color de cada tipo de línea
            </h3>
            <p style={{ margin: 0, fontSize: '0.75rem', color: '#8b92a5', lineHeight: 1.4 }}>
              Así se pintan en la placa cuando marcas un tipo o activas Buses. Se guarda localmente en tu navegador.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            <div style={{ display: 'flex', backgroundColor: '#090a0c', border: '1px solid #1f242d', borderRadius: '6px', padding: '2px' }}>
              <button
                type="button"
                onClick={() => cambiarModo('clasico')}
                style={{
                  padding: '4px 10px',
                  borderRadius: '4px',
                  border: 'none',
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  backgroundColor: modo === 'clasico' ? '#1e2430' : 'transparent',
                  color: modo === 'clasico' ? '#f3f4f6' : '#8b92a5'
                }}
              >
                Los de siempre
              </button>
              <button
                type="button"
                onClick={() => cambiarModo('familias')}
                style={{
                  padding: '4px 10px',
                  borderRadius: '4px',
                  border: 'none',
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  backgroundColor: modo === 'familias' ? '#1e2430' : 'transparent',
                  color: modo === 'familias' ? '#f3f4f6' : '#8b92a5'
                }}
              >
                Por familias
              </button>
            </div>
            <button
              type="button"
              onClick={onCerrar}
              style={{
                background: 'transparent',
                border: '1px solid #1f242d',
                borderRadius: '6px',
                color: '#8b92a5',
                cursor: 'pointer',
                padding: '4px',
                display: 'flex',
                alignItems: 'center'
              }}
              title="Cerrar"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Grilla 2x8 de las 16 familias */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px 16px' }}>
          {ordenVisual.map((fam) => {
            const hex = colores[fam.id] || fam.colorDefault;
            const esDefault = hex.toLowerCase() === (modo === 'familias' ? fam.colorFamilia : fam.colorDefault).toLowerCase();
            return (
              <div
                key={fam.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '4px 6px',
                  borderRadius: '6px',
                  backgroundColor: '#0d0f13',
                  border: '1px solid #1a1e26'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <label
                    style={{
                      position: 'relative',
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      backgroundColor: hex,
                      border: '1.5px solid #374151',
                      cursor: 'pointer',
                      flexShrink: 0,
                      overflow: 'hidden'
                    }}
                    title={`Cambiar color de ${fam.nombre}`}
                  >
                    <input
                      type="color"
                      value={hex}
                      onChange={(e) => cambiarColorFamilia(fam.id, e.target.value)}
                      style={{
                        position: 'absolute',
                        inset: '-4px',
                        opacity: 0,
                        cursor: 'pointer',
                        width: '30px',
                        height: '30px'
                      }}
                    />
                  </label>
                  <span style={{ fontSize: '0.78rem', color: '#e5e7eb', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {fam.nombre}
                  </span>
                </div>
                <span
                  style={{
                    fontSize: '0.66rem',
                    color: '#6b7280',
                    backgroundColor: '#161920',
                    border: '1px solid #1f242d',
                    borderRadius: '4px',
                    padding: '1px 6px',
                    fontFamily: "Consolas, 'JetBrains Mono', monospace"
                  }}
                >
                  {esDefault ? (modo === 'familias' ? 'familia' : 'de siempre') : hex.toUpperCase()}
                </span>
              </div>
            );
          })}
        </div>

        {avisoReservado && (
          <div style={{ fontSize: '0.72rem', color: '#f59e0b', backgroundColor: '#1a150b', border: '1px solid #3b2d12', borderRadius: '6px', padding: '6px 10px' }}>
            {avisoReservado}
          </div>
        )}

        {/* Vista previa dual: Sobre la placa (siempre oscura) + Sobre el esquema (blanco) */}
        <div style={{ border: '1px solid #1f242d', borderRadius: '8px', overflow: 'hidden' }}>
          <div style={{ backgroundColor: '#090a0c', padding: '12px 14px' }}>
            <svg width="100%" height="58" viewBox="0 0 520 58" preserveAspectRatio="none" style={{ display: 'block' }}>
              {muestrasPreview.map((m, idx) => {
                const y = 7 + idx * 11;
                const c = colores[m.famId] || '#a38452';
                const xSplit = 130 + idx * 12;
                const yShift = idx % 2 === 0 ? 4 : -3;
                return (
                  <polyline
                    key={m.famId}
                    fill="none"
                    stroke={c}
                    strokeWidth="2"
                    points={`0,${y} ${xSplit},${y} ${xSplit + 18},${y + yShift} 520,${y + yShift}`}
                  />
                );
              })}
            </svg>
          </div>
          <div
            style={{
              backgroundColor: '#f8fafc',
              padding: '9px 14px',
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              flexWrap: 'wrap',
              borderTop: '1px solid #e2e8f0'
            }}
          >
            {muestrasPreview.map((m) => {
              const c = colores[m.famId] || '#a38452';
              return (
                <span
                  key={m.famId}
                  style={{
                    fontFamily: "Consolas, 'JetBrains Mono', monospace",
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    color: '#0f172a',
                    borderBottom: `2px solid ${c}`,
                    paddingBottom: '1px'
                  }}
                >
                  {m.label}
                </span>
              );
            })}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.69rem', color: '#6b7280', marginTop: '-6px' }}>
          <span>Sobre la placa (siempre oscura)</span>
          <span>Sobre el esquema (blanco)</span>
        </div>

        {/* Pie */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #1f242d', paddingTop: '12px', gap: '10px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.7rem', color: '#8b92a5' }}>
            GND sigue gris y el rojo queda para la selección.
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={restablecer}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '6px 10px',
                borderRadius: '6px',
                border: '1px solid #1f242d',
                backgroundColor: '#161920',
                color: '#9ca3af',
                fontSize: '0.74rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              <RotateCcw size={13} /> Restablecer
            </button>
            <button
              type="button"
              onClick={onCerrar}
              style={{
                padding: '6px 12px',
                borderRadius: '6px',
                border: '1px solid #1f242d',
                backgroundColor: 'transparent',
                color: '#9ca3af',
                fontSize: '0.74rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={guardar}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '6px 14px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: '#f3f4f6',
                color: '#090a0c',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              <Check size={13} /> Guardar colores
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
