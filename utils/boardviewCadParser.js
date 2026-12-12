// utils/boardviewCadParser.js
// Lector 100% en navegador (0 costo servidor/Firestore) para formatos abiertos de Boardview CAD:
// - .bvr (BVRAW_FORMAT_1 / BVRAW_FORMAT_3)
// - .cad (Samsung ASCII CAD)
// - .brd (TopTest / Allegro ASCII texto)
// - .asc (PADS / Mentor ASCII)
// - .json (Boardview JSON normalizado)

/**
 * Normaliza coordenadas arbitrarias del archivo CAD a un lienzo cómodo (ej. ~1400px de ancho)
 * manteniendo proporciones exactas 1:1 y origen positivo.
 */
function normalizarGeometriaBoardview(componentesRaw, outlineRaw = []) {
  if (!componentesRaw || componentesRaw.length === 0) {
    return { componentes: [], outline: [], width: 1000, height: 800, stats: { pads: 0, nets: 0, componentes: 0 } };
  }

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  outlineRaw.forEach(pt => {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  });

  componentesRaw.forEach(c => {
    if (c.x < minX) minX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.x + c.w > maxX) maxX = c.x + c.w;
    if (c.y + c.h > maxY) maxY = c.y + c.h;
    (c.pads || []).forEach(p => {
      const px = c.x + p.x_rel;
      const py = c.y + p.y_rel;
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px + p.w > maxX) maxX = px + p.w;
      if (py + p.h > maxY) maxY = py + p.h;
    });
  });

  if (!Number.isFinite(minX)) {
    minX = 0; minY = 0; maxX = 1000; maxY = 800;
  }

  const spanX = Math.max(10, maxX - minX);
  const spanY = Math.max(10, maxY - minY);
  const targetWidth = 1400;
  const scale = targetWidth / spanX;
  const padMargin = 40;

  const tx = (val) => Math.round((val - minX) * scale + padMargin);
  const ty = (val) => Math.round((val - minY) * scale + padMargin);

  const outline = outlineRaw.map(pt => ({ x: tx(pt.x), y: ty(pt.y) }));

  const netsSet = new Set();
  let totalPads = 0;

  const componentes = componentesRaw.map((c, idx) => {
    const cx = tx(c.x);
    const cy = ty(c.y);
    const cw = Math.max(8, Math.round(c.w * scale));
    const ch = Math.max(8, Math.round(c.h * scale));

    const pads = (c.pads || []).map((p, pIdx) => {
      totalPads++;
      const net = String(p.netName || 'NC').trim() || 'NC';
      if (net !== 'NC' && net !== 'GND') netsSet.add(net.toUpperCase());
      const pw = Math.max(4, Math.round((p.w || 6) * scale));
      const ph = Math.max(4, Math.round((p.h || 6) * scale));
      const pxAbs = tx(c.x + p.x_rel);
      const pyAbs = ty(c.y + p.y_rel);

      return {
        id: String(p.id || pIdx + 1),
        netName: net,
        tipo: net.toUpperCase() === 'GND' ? 'GND' : (net.toUpperCase() === 'NC' ? 'NC' : 'DATA'),
        forma: p.forma || (c.tipo === 'TestPoint' || c.tipo === 'IC' ? 'circle' : 'rect'),
        x_rel: pxAbs - cx,
        y_rel: pyAbs - cy,
        w: pw,
        h: ph,
        valorSanoDiodo: p.valorSanoDiodo || '---',
        valorSanoVoltio: p.valorSanoVoltio || '---',
        valorSanoUa: p.valorSanoUa || '---',
        valorSanoOhmio: p.valorSanoOhmio || '---',
        valorActualDiodo: '---',
        valorActualVoltio: '---',
        valorActualUa: '---',
        valorActualOhmio: '---'
      };
    });

    return {
      id: c.id || `cad_${idx}_${Date.now()}`,
      nombre: c.nombre || `X${idx + 1}`,
      tipo: c.tipo || deducirTipoPorDesignador(c.nombre),
      cara: c.cara === 'B' ? 'B' : 'A',
      x: cx,
      y: cy,
      w: cw,
      h: ch,
      pads
    };
  });

  return {
    componentes,
    outline,
    width: Math.round(spanX * scale + padMargin * 2),
    height: Math.round(spanY * scale + padMargin * 2),
    stats: {
      pads: totalPads,
      nets: netsSet.size,
      componentes: componentes.length
    }
  };
}

export function deducirTipoPorDesignador(nombre = '') {
  const n = String(nombre).trim().toUpperCase();
  if (n.startsWith('U') || n.startsWith('IC')) return 'IC';
  if (n.startsWith('J') || n.startsWith('CN') || n.startsWith('CON') || n.startsWith('FPC')) return 'Conector';
  if (n.startsWith('TP')) return 'TestPoint';
  if (n.startsWith('L') || n.startsWith('FL') || n.startsWith('FB')) return 'Bobina';
  if (n.startsWith('D') || n.startsWith('ZD') || n.startsWith('TVS')) return 'Diodo';
  if (n.startsWith('Q')) return 'Transistor';
  if (n.startsWith('R')) return 'Resistencia';
  if (n.startsWith('C')) return 'Capacitor';
  return 'Capacitor';
}

function esArchivoBinarioCifrado(texto, buffer) {
  if (buffer && buffer.byteLength > 4) {
    const bytes = new Uint8Array(buffer.slice(0, 16));
    let nonPrintable = 0;
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if (b !== 9 && b !== 10 && b !== 13 && (b < 32 || b > 126)) nonPrintable++;
    }
    if (nonPrintable > 5) return true;
  }
  const head = texto.slice(0, 120);
  if (head.includes('XZZPCB') || head.includes('FZ_ENC')) return true;
  return false;
}

/**
 * Parser BVRAW (.bvr) usado por OpenBoardView
 */
function parseBvr(texto) {
  const lines = texto.split(/\r?\n/);
  const partsMap = new Map();
  const outline = [];
  let currentPart = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('PART_NAME')) {
      const nombre = line.replace('PART_NAME', '').trim();
      currentPart = {
        nombre,
        tipo: deducirTipoPorDesignador(nombre),
        cara: 'A',
        x: 0,
        y: 0,
        w: 10,
        h: 10,
        pads: []
      };
      partsMap.set(nombre, currentPart);
    } else if (line.startsWith('PART_SIDE') && currentPart) {
      const side = line.replace('PART_SIDE', '').trim().toUpperCase();
      currentPart.cara = (side === 'B' || side === 'BOTTOM' || side === '2') ? 'B' : 'A';
    } else if (line.startsWith('PART_ORIGIN') && currentPart) {
      const nums = line.replace('PART_ORIGIN', '').trim().split(/\s+/).map(Number);
      if (nums.length >= 2 && !Number.isNaN(nums[0])) {
        currentPart.x = nums[0];
        currentPart.y = nums[1];
      }
    } else if (line.startsWith('PIN_ID') && currentPart) {
      const pinId = line.replace('PIN_ID', '').trim();
      let px = currentPart.x;
      let py = currentPart.y;
      let netName = 'NC';
      let radius = 4;
      // Leer siguientes líneas del bloque PIN
      for (let j = i + 1; j < Math.min(i + 10, lines.length); j++) {
        const sub = lines[j].trim();
        if (sub.startsWith('PIN_ORIGIN')) {
          const coords = sub.replace('PIN_ORIGIN', '').trim().split(/\s+/).map(Number);
          if (coords.length >= 2) { px = coords[0]; py = coords[1]; }
        } else if (sub.startsWith('PIN_NET')) {
          netName = sub.replace('PIN_NET', '').trim() || 'NC';
        } else if (sub.startsWith('PIN_RADIUS')) {
          const r = parseFloat(sub.replace('PIN_RADIUS', '').trim());
          if (!Number.isNaN(r) && r > 0) radius = r * 2;
        } else if (sub.startsWith('PIN_ID') || sub.startsWith('PART_NAME') || sub.startsWith('PART_END')) {
          i = j - 1;
          break;
        }
      }
      currentPart.pads.push({ id: pinId, netName, xAbs: px, yAbs: py, w: radius, h: radius });
    } else if (line.startsWith('BOARD_OUTLINE')) {
      const pts = line.replace('BOARD_OUTLINE', '').trim().split(/\s+/).map(Number);
      for (let k = 0; k + 1 < pts.length; k += 2) {
        if (!Number.isNaN(pts[k]) && !Number.isNaN(pts[k + 1])) {
          outline.push({ x: pts[k], y: pts[k + 1] });
        }
      }
    }
  }

  const comps = Array.from(partsMap.values()).filter(p => p.pads.length > 0).map(p => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    p.pads.forEach(pad => {
      if (pad.xAbs < minX) minX = pad.xAbs;
      if (pad.yAbs < minY) minY = pad.yAbs;
      if (pad.xAbs + pad.w > maxX) maxX = pad.xAbs + pad.w;
      if (pad.yAbs + pad.h > maxY) maxY = pad.yAbs + pad.h;
    });
    return {
      nombre: p.nombre,
      tipo: p.tipo,
      cara: p.cara,
      x: minX,
      y: minY,
      w: Math.max(6, maxX - minX),
      h: Math.max(6, maxY - minY),
      pads: p.pads.map(pad => ({
        id: pad.id,
        netName: pad.netName,
        x_rel: pad.xAbs - minX,
        y_rel: pad.yAbs - minY,
        w: pad.w,
        h: pad.h
      }))
    };
  });

  return normalizarGeometriaBoardview(comps, outline);
}

/**
 * Parser ASCII genérico para .brd (TopTest / Allegro texto) y .cad / .asc
 */
function parseBrdOrCadAscii(texto) {
  const lines = texto.split(/\r?\n/);
  let section = '';
  const parts = [];
  const pins = [];
  const outline = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw || raw.startsWith('#') || raw.startsWith('//') || raw.startsWith(';')) continue;

    const upper = raw.toUpperCase();
    if (upper === 'OUTLINE:' || upper === 'BOARD_OUTLINE:' || upper === '*OUTLINE*') { section = 'outline'; continue; }
    if (upper === 'PARTS:' || upper === 'COMPONENTS:' || upper === '*PART*') { section = 'parts'; continue; }
    if (upper === 'PINS:' || upper === 'NAILS:' || upper === '*PIN*') { section = 'pins'; continue; }
    if (upper.endsWith(':') && upper.length < 24) { section = upper.replace(':', ''); continue; }

    const cols = raw.split(/[\s,;]+/).filter(Boolean);
    if (section === 'outline' && cols.length >= 2) {
      const x = parseFloat(cols[0]);
      const y = parseFloat(cols[1]);
      if (!Number.isNaN(x) && !Number.isNaN(y)) outline.push({ x, y });
    } else if (section === 'parts' && cols.length >= 5) {
      const nombre = cols[0];
      const x1 = parseFloat(cols[1]);
      const y1 = parseFloat(cols[2]);
      const x2 = parseFloat(cols[3]);
      const y2 = parseFloat(cols[4]);
      const side = (cols[5] || '1').toUpperCase();
      if (!Number.isNaN(x1) && !Number.isNaN(y1)) {
        const minX = !Number.isNaN(x2) ? Math.min(x1, x2) : x1;
        const minY = !Number.isNaN(y2) ? Math.min(y1, y2) : y1;
        const w = !Number.isNaN(x2) ? Math.max(4, Math.abs(x2 - x1)) : 10;
        const h = !Number.isNaN(y2) ? Math.max(4, Math.abs(y2 - y1)) : 10;
        parts.push({
          nombre,
          tipo: deducirTipoPorDesignador(nombre),
          cara: (side === '2' || side === 'B' || side === 'BOTTOM') ? 'B' : 'A',
          x: minX,
          y: minY,
          w,
          h,
          pads: []
        });
      }
    } else if ((section === 'pins' || section === 'nails') && cols.length >= 4) {
      // Formato habitual: x y partIdx/partName pinNum netName
      const x = parseFloat(cols[0]);
      const y = parseFloat(cols[1]);
      const partRef = cols[2];
      const pinId = cols[3] || '1';
      const netName = cols[4] || 'NC';
      if (!Number.isNaN(x) && !Number.isNaN(y)) {
        pins.push({ x, y, partRef, pinId, netName });
      }
    }
  }

  // Asociar pines a partes
  const partsByName = new Map();
  parts.forEach(p => partsByName.set(p.nombre, p));

  pins.forEach((pin) => {
    let target = partsByName.get(pin.partRef);
    if (!target) {
      const idx = parseInt(pin.partRef, 10);
      if (!Number.isNaN(idx) && parts[idx]) target = parts[idx];
    }
    if (!target) {
      target = {
        nombre: pin.partRef || 'TP',
        tipo: deducirTipoPorDesignador(pin.partRef),
        cara: 'A',
        x: pin.x - 2,
        y: pin.y - 2,
        w: 6,
        h: 6,
        pads: []
      };
      partsByName.set(target.nombre, target);
      parts.push(target);
    }
    target.pads.push({
      id: String(pin.pinId),
      netName: pin.netName || 'NC',
      x_rel: pin.x - target.x,
      y_rel: pin.y - target.y,
      w: 5,
      h: 5
    });
  });

  const validos = parts.filter(p => p.pads.length > 0);
  return normalizarGeometriaBoardview(validos, outline);
}

/**
 * Punto de entrada principal para parsear un archivo local leído con FileReader.
 */
export function parseBoardviewFile(fileName, textContent, arrayBuffer = null) {
  const ext = (fileName.split('.').pop() || '').toLowerCase();

  if (esArchivoBinarioCifrado(textContent, arrayBuffer)) {
    throw new Error(
      `El archivo "${fileName}" usa formato binario o cifrado propietario (ej. XinZhiZao .pcb o .fz encriptado). ` +
      `Carga un archivo abierto en texto (.bvr, .brd ASCII, .cad, .asc o .json).`
    );
  }

  if (ext === 'json') {
    const data = JSON.parse(textContent);
    const comps = Array.isArray(data) ? data : (data.componentes || []);
    return normalizarGeometriaBoardview(comps, data.outline || []);
  }

  if (textContent.includes('BVRAW_FORMAT') || textContent.includes('PART_NAME')) {
    return parseBvr(textContent);
  }

  const res = parseBrdOrCadAscii(textContent);
  if (res.componentes.length === 0) {
    throw new Error(`No se detectaron componentes/pines válidos en "${fileName}". Verifica que sea un .bvr, .brd ASCII, .cad, .asc o .json válido.`);
  }
  return res;
}

/**
 * Genera una placa móvil de demostración realista (SoC + PMIC + UFS + FPC Pantalla + FPC Batería + Pasivos)
 * 100% en memoria para probar Modo Consulta, Dónde Medir, Buscador Ctrl+K y 3D sin depender de archivos externos.
 */
export function generarPlacaDemoCad() {
  const comps = [];

  // 1. SoC principal U1423 (BGA 8x8 = 64 pads)
  const socPads = [];
  const filas = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const netsSoc = ['PP_VDD_MAIN', 'VPH_PWR', 'I2C0_SDA', 'I2C0_SCL', 'USB_DP', 'USB_DN', 'MIPI_DSI_D0_P', 'PMIC_TO_CPU_RESET', 'XTAL_24M', 'SPI_AP_CLK', 'UART1_TXD', 'PA_THERM_ADC'];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const esGnd = (r + c) % 3 === 0;
      const net = esGnd ? 'GND' : netsSoc[(r * 8 + c) % netsSoc.length];
      socPads.push({
        id: `${filas[r]}${c + 1}`,
        netName: net,
        x_rel: 14 + c * 18,
        y_rel: 14 + r * 18,
        w: 11,
        h: 11,
        forma: 'circle',
        valorSanoDiodo: esGnd ? '0.000' : (0.32 + ((r + c) % 5) * 0.045).toFixed(3)
      });
    }
  }
  comps.push({ nombre: 'U1423', tipo: 'IC', cara: 'A', x: 180, y: 120, w: 168, h: 168, pads: socPads });

  // 2. PMIC U1400 (BGA 6x6 = 36 pads)
  const pmicPads = [];
  const netsPmic = ['PP_VDD_MAIN', 'VPH_PWR', 'VBAT', 'VBUS_USB', 'I2C0_SDA', 'I2C0_SCL', 'PMIC_TO_CPU_RESET', 'PWRGD_SYS', 'EN_BL', 'XTAL_24M'];
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const esGnd = (r === 2 && c === 2) || (r === 3 && c === 3) || (r + c) % 4 === 0;
      const net = esGnd ? 'GND' : netsPmic[(r * 6 + c) % netsPmic.length];
      pmicPads.push({
        id: `${filas[r]}${c + 1}`,
        netName: net,
        x_rel: 12 + c * 17,
        y_rel: 12 + r * 17,
        w: 10,
        h: 10,
        forma: 'circle',
        valorSanoDiodo: esGnd ? '0.000' : (0.35 + ((r * c) % 4) * 0.04).toFixed(3)
      });
    }
  }
  comps.push({ nombre: 'U1400', tipo: 'IC', cara: 'A', x: 420, y: 140, w: 120, h: 120, pads: pmicPads });

  // 3. Conector FPC Pantalla J1354 (16 pines en 2 filas)
  const fpcPads = [];
  const netsFpc = ['MIPI_DSI_D0_P', 'I2C0_SDA', 'I2C0_SCL', 'EN_BL', 'PP_VDD_MAIN', 'LCD_RST_CONN', 'GND', 'VPH_PWR'];
  for (let i = 0; i < 16; i++) {
    const col = Math.floor(i / 2);
    const row = i % 2;
    const net = netsFpc[i % netsFpc.length];
    fpcPads.push({
      id: `${i + 1}`,
      netName: net,
      x_rel: 10 + col * 18,
      y_rel: 8 + row * 28,
      w: 11,
      h: 16,
      forma: 'rect',
      valorSanoDiodo: net === 'GND' ? '0.000' : (0.38 + (i % 4) * 0.05).toFixed(3)
    });
  }
  comps.push({ nombre: 'J1354', tipo: 'Conector', cara: 'A', x: 600, y: 150, w: 160, h: 58, pads: fpcPads });

  // 4. Pasivos externos accesibles ("Dónde medir": Capacitores, Bobinas, Resistencias y TestPoints)
  const pasivos = [
    { nombre: 'C1401', tipo: 'Capacitor', x: 375, y: 155, w: 14, h: 28, net1: 'PP_VDD_MAIN', net2: 'GND', v1: '0.342' },
    { nombre: 'C1402', tipo: 'Capacitor', x: 375, y: 205, w: 14, h: 28, net1: 'VPH_PWR', net2: 'GND', v1: '0.365' },
    { nombre: 'C1403', tipo: 'Capacitor', x: 560, y: 150, w: 14, h: 28, net1: 'EN_BL', net2: 'GND', v1: '0.490' },
    { nombre: 'L1401', tipo: 'Bobina', x: 435, y: 285, w: 32, h: 20, net1: 'VPH_PWR', net2: 'PP_VDD_MAIN', v1: '0.365' },
    { nombre: 'L1402', tipo: 'Bobina', x: 485, y: 285, w: 32, h: 20, net1: 'VBAT', net2: 'VPH_PWR', v1: '0.388' },
    { nombre: 'R1401', tipo: 'Resistencia', x: 365, y: 270, w: 26, h: 12, net1: 'I2C0_SDA', net2: 'I2C0_SDA', v1: '0.445' },
    { nombre: 'R1402', tipo: 'Resistencia', x: 365, y: 295, w: 26, h: 12, net1: 'I2C0_SCL', net2: 'I2C0_SCL', v1: '0.448' },
    { nombre: 'R1403', tipo: 'Resistencia', x: 560, y: 220, w: 26, h: 12, net1: 'MIPI_DSI_D0_P', net2: 'MIPI_DSI_D0_P', v1: '0.512' }
  ];

  pasivos.forEach(p => {
    const horiz = p.w > p.h;
    comps.push({
      nombre: p.nombre,
      tipo: p.tipo,
      cara: 'A',
      x: p.x,
      y: p.y,
      w: p.w,
      h: p.h,
      pads: [
        {
          id: '1',
          netName: p.net1,
          x_rel: 0,
          y_rel: 0,
          w: horiz ? Math.round(p.w * 0.42) : p.w,
          h: horiz ? p.h : Math.round(p.h * 0.42),
          valorSanoDiodo: p.v1
        },
        {
          id: '2',
          netName: p.net2,
          x_rel: horiz ? Math.round(p.w * 0.58) : 0,
          y_rel: horiz ? 0 : Math.round(p.h * 0.58),
          w: horiz ? Math.round(p.w * 0.42) : p.w,
          h: horiz ? p.h : Math.round(p.h * 0.42),
          valorSanoDiodo: p.net2 === 'GND' ? '0.000' : p.v1
        }
      ]
    });
  });

  // 5. TestPoints en Cara A y Cara B
  [
    { nombre: 'TP1981', cara: 'A', x: 620, y: 250, net: 'PP_VDD_MAIN', v: '0.342' },
    { nombre: 'TP1982', cara: 'A', x: 650, y: 250, net: 'I2C0_SDA', v: '0.445' },
    { nombre: 'TP1983', cara: 'A', x: 680, y: 250, net: 'PMIC_TO_CPU_RESET', v: '0.530' },
    { nombre: 'TP2001', cara: 'B', x: 320, y: 200, net: 'USB_DP', v: '0.585' },
    { nombre: 'TP2002', cara: 'B', x: 350, y: 200, net: 'USB_DN', v: '0.587' }
  ].forEach(tp => {
    comps.push({
      nombre: tp.nombre,
      tipo: 'TestPoint',
      cara: tp.cara,
      x: tp.x,
      y: tp.y,
      w: 14,
      h: 14,
      pads: [{ id: '1', netName: tp.net, x_rel: 0, y_rel: 0, w: 14, h: 14, forma: 'circle', valorSanoDiodo: tp.v }]
    });
  });

  const outline = [
    { x: 140, y: 90 }, { x: 790, y: 90 }, { x: 790, y: 340 },
    { x: 540, y: 340 }, { x: 540, y: 370 }, { x: 140, y: 370 }, { x: 140, y: 90 }
  ];

  return normalizarGeometriaBoardview(comps, outline);
}
