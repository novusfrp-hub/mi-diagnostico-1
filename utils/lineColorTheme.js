// utils/lineColorTheme.js
// Paleta semántica de 16 familias eléctricas estilo IDE (BoarDray)
// Regla estricta:
// - Gris (#4b5563) reservado exclusivamente para GND
// - Rojo coral (#ef4444) reservado exclusivamente para selección activa o alerta de corto
// - Cero lecturas/escrituras en Firestore: persistencia 100% en localStorage

export const STORAGE_KEY_COLORES = 'mhs_colores_lineas_v1';
export const COLOR_GND_RESERVADO = '#4b5563';
export const COLOR_SELECCION_RESERVADO = '#ef4444';
export const COLOR_NC_RESERVADO = '#334155';

export const FAMILIAS_LINEAS_16 = [
  {
    id: 'alimentacion',
    nombre: 'Alimentaciones',
    grupo: 'Energía',
    colorDefault: '#a38452',
    colorFamilia: '#a38452',
    ejemplos: ['PP_VDD_MAIN', 'VPH_PWR', 'VBAT', 'VBUS']
  },
  {
    id: 'uart',
    nombre: 'UART',
    grupo: 'Buses',
    colorDefault: '#f0883e',
    colorFamilia: '#6ee787',
    ejemplos: ['UART1_TXD', 'UART_RX']
  },
  {
    id: 'i2c',
    nombre: 'I2C',
    grupo: 'Buses',
    colorDefault: '#6ee787',
    colorFamilia: '#6ee787',
    ejemplos: ['I2C0_SDA', 'I2C_SCL', 'SMB_SDA']
  },
  {
    id: 'spi',
    nombre: 'SPI',
    grupo: 'Buses',
    colorDefault: '#eac54f',
    colorFamilia: '#6ee787',
    ejemplos: ['SPI_MOSI', 'SPI_MISO', 'TP_SPI2_CLK']
  },
  {
    id: 'usb',
    nombre: 'USB',
    grupo: 'Datos',
    colorDefault: '#56d4dd',
    colorFamilia: '#56d4dd',
    ejemplos: ['USB_DP', 'USB_DN', 'USB_CC1']
  },
  {
    id: 'mipi',
    nombre: 'MIPI',
    grupo: 'Datos',
    colorDefault: '#db7ff2',
    colorFamilia: '#56d4dd',
    ejemplos: ['MIPI_DSI', 'MIPI_CSI0']
  },
  {
    id: 'pcie',
    nombre: 'PCIe',
    grupo: 'Datos',
    colorDefault: '#79a6f6',
    colorFamilia: '#56d4dd',
    ejemplos: ['PCIE_TX_P', 'PCIE_CLKREQ']
  },
  {
    id: 'rf',
    nombre: 'RF / antena',
    grupo: 'RF',
    colorDefault: '#9bb85c',
    colorFamilia: '#9bb85c',
    ejemplos: ['RFFE_DATA', 'BPI_BUS10', 'ANT_MATCH']
  },
  {
    id: 'audio',
    nombre: 'Audio',
    grupo: 'Señales',
    colorDefault: '#c49bff',
    colorFamilia: '#c49bff',
    ejemplos: ['SPKR_OUT_P', 'RCV_N', 'AU_MICBIAS0']
  },
  {
    id: 'reloj',
    nombre: 'Reloj',
    grupo: 'Sincronización',
    colorDefault: '#4fd1b5',
    colorFamilia: '#4fd1b5',
    ejemplos: ['XTAL_24M', 'CLK_32K_IN', 'SYS_CLK']
  },
  {
    id: 'reset',
    nombre: 'Reset',
    grupo: 'Control',
    colorDefault: '#f47296',
    colorFamilia: '#eb8665',
    ejemplos: ['PMIC_TO_CPU_RESET', 'LCD_RST_CONN']
  },
  {
    id: 'habilitacion',
    nombre: 'Habilitación',
    grupo: 'Control',
    colorDefault: '#eb8665',
    colorFamilia: '#eb8665',
    ejemplos: ['EN_BL', 'LCM_CABC', 'ENABLE']
  },
  {
    id: 'interrupcion',
    nombre: 'Interrupción',
    grupo: 'Control',
    colorDefault: '#b4e365',
    colorFamilia: '#eb8665',
    ejemplos: ['CTP_EINT_X', 'INT_TOUCH', 'IRQ']
  },
  {
    id: 'power_good',
    nombre: 'Power good',
    grupo: 'Energía',
    colorDefault: '#8cd0f8',
    colorFamilia: '#a38452',
    ejemplos: ['PWRGD', 'PG_VDD', 'PMIC_PG']
  },
  {
    id: 'medida',
    nombre: 'Medida',
    grupo: 'Sensado',
    colorDefault: '#f5c469',
    colorFamilia: '#f5c469',
    ejemplos: ['PA_THERM_ADC', 'BATT_ISENSE', 'BOARD_ID']
  },
  {
    id: 'depuracion',
    nombre: 'Depuración',
    grupo: 'Diagnóstico',
    colorDefault: '#8b95a5',
    colorFamilia: '#8b95a5',
    ejemplos: ['JTAG_TMS', 'SWD_CLK', 'DBG_TX']
  }
];

export function obtenerMapaColoresDefault(modo = 'clasico') {
  const mapa = {};
  FAMILIAS_LINEAS_16.forEach(fam => {
    mapa[fam.id] = modo === 'familias' ? fam.colorFamilia : fam.colorDefault;
  });
  return mapa;
}

export function cargarTemaColoresLineas() {
  const base = { modo: 'clasico', colores: obtenerMapaColoresDefault('clasico') };
  if (typeof window === 'undefined') return base;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_COLORES);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    const modo = parsed?.modo === 'familias' ? 'familias' : 'clasico';
    const defaults = obtenerMapaColoresDefault(modo);
    return {
      modo,
      colores: {
        ...defaults,
        ...(parsed?.colores && typeof parsed.colores === 'object' ? parsed.colores : {})
      }
    };
  } catch (e) {
    return base;
  }
}

export function guardarTemaColoresLineas(config) {
  if (typeof window === 'undefined') return;
  try {
    const payload = {
      modo: config?.modo === 'familias' ? 'familias' : 'clasico',
      colores: config?.colores || obtenerMapaColoresDefault('clasico')
    };
    localStorage.setItem(STORAGE_KEY_COLORES, JSON.stringify(payload));
    window.dispatchEvent(new CustomEvent('mhs-colores-lineas-actualizados', { detail: payload }));
  } catch (e) {
    // Ignorar errores de cuota localStorage
  }
}

/**
 * Detecta si un color hexadecimal está demasiado cerca del rojo reservado para selección
 * o del gris reservado para GND.
 */
export function esColorReservado(hex) {
  if (!hex || typeof hex !== 'string') return false;
  const limpio = hex.replace('#', '').trim();
  if (limpio.length !== 6) return false;
  const r = parseInt(limpio.slice(0, 2), 16);
  const g = parseInt(limpio.slice(2, 4), 16);
  const b = parseInt(limpio.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;

  // Rojo puro/coral reservado para selección
  if (r > 190 && g < 95 && b < 95) return true;
  // Gris neutro oscuro reservado para GND
  if (Math.abs(r - g) < 16 && Math.abs(g - b) < 16 && r < 115) return true;
  return false;
}

/**
 * Clasifica un netName / pad en una de las 16 familias semánticas o GND/NC.
 * Mantiene 100% compatibilidad hacia atrás con categorías legacy de Mi Diagnóstico.
 */
export function detectarFamiliaSemanticaNet(netName, pad = null, themeConfig = null) {
  const n = String(netName || pad?.netName || '').toUpperCase().trim();
  const cfg = themeConfig || cargarTemaColoresLineas();
  const colores = cfg.colores || obtenerMapaColoresDefault(cfg.modo);

  if (!n && !pad?.tipo) {
    return { id: 'generico', nombre: 'Sin asignar', color: '#eab308', esGnd: false, esNc: false };
  }

  if (n === 'GND' || n === 'GROUND' || n === 'AGND' || n === 'DGND' || n.startsWith('GND_') || n.endsWith('_GND') || pad?.tipo === 'GND') {
    return { id: 'tierra', nombre: 'Tierra (GND)', color: COLOR_GND_RESERVADO, esGnd: true, esNc: false };
  }

  if (n === 'NC' || n === 'NO_CONNECT' || pad?.tipo === 'NC') {
    return { id: 'nc', nombre: 'No Conectado (NC)', color: COLOR_NC_RESERVADO, esGnd: false, esNc: true };
  }

  let famId = null;

  if (/(I2C|SDA|SCL|SMB_)/i.test(n)) famId = 'i2c';
  else if (/(UART|TXD|RXD)/i.test(n)) famId = 'uart';
  else if (/(SPI|MOSI|MISO|SCLK)/i.test(n)) famId = 'spi';
  else if (/(MIPI|DSI|CSI)/i.test(n)) famId = 'mipi';
  else if (/(PCIE|PCI_E)/i.test(n)) famId = 'pcie';
  else if (/(USB|VBUS_USB|USB_DP|USB_DN|_DP$|_DN$|^CC[12]$|_CC[12]$|SBU[12])/i.test(n)) famId = 'usb';
  else if (/(RFFE|BPI_|ANT_|RF_|SAR_|SWI)/i.test(n)) famId = 'rf';
  else if (/(SPKR|SPEAKER|SPK_|RCV|EAR|LINE_OUT|HP_L|HP_R|HAP_|HAPTIC|VIB|MOTOR|BUZZER|AU_|MIC|I2S)/i.test(n)) famId = 'audio';
  else if (/(CLK|CLOCK|XTAL|OSC|32K|19M2|24M)/i.test(n)) famId = 'reloj';
  else if (/(RESET|RST)/i.test(n)) famId = 'reset';
  else if (/(PWRGD|POWER_GOOD|PGOOD|_PG$|^PG_)/i.test(n)) famId = 'power_good';
  else if (/(ENABLE|_EN$|^EN_|CABC|PWM)/i.test(n)) famId = 'habilitacion';
  else if (/(EINT|INT_|_INT$|IRQ)/i.test(n)) famId = 'interrupcion';
  else if (/(JTAG|SWD|DBG|DEBUG|TDO|TDI|TMS|TCK)/i.test(n)) famId = 'depuracion';
  else if (/(THERM|_THM|THM_|TEMP|SENSE|ISENSE|CSENSE|_ADC$|ADC_|JACK_DET|EAR_DET|BOARD_ID|NTC|BATT_ID|BATT_DET)/i.test(n)) famId = 'medida';
  else if (/(LEDA|LED_A|LEDK|LED_K|ANODE|ANODO|CATODO|CATHODE|VBOOST|BOOST|VBAT|VPH|VDD|VBUS|VREG|VCC|CHARGER|CHG|BATT|VLED|AVDD|ELVDD|ELVSS|VSP|VSN|VIO|VBIAS|MICBIAS|VFE|HV_|PP_|_PWR|POWER|VOLT|VOUT|VIN|LDO|BUCK)/i.test(n)) famId = 'alimentacion';

  // Fallback legacy de Mi Diagnóstico si la regex no coincide
  if (!famId && pad?.categoria) {
    const c = String(pad.categoria).toLowerCase().trim();
    if (c === 'alimentacion') famId = 'alimentacion';
    else if (c === 'actuadores') famId = 'audio';
    else if (c === 'sensado') famId = 'medida';
    else if (c === 'control') famId = 'habilitacion';
    else if (c === 'comunicacion') famId = 'i2c';
  }

  if (famId) {
    const def = FAMILIAS_LINEAS_16.find(f => f.id === famId);
    return {
      id: famId,
      nombre: def?.nombre || famId,
      color: colores[famId] || def?.colorDefault || '#a38452',
      esGnd: false,
      esNc: false
    };
  }

  // Señal genérica sin familia explícita (NewNetxxx o nombre propio)
  return { id: 'senal', nombre: 'Señal', color: '#3b82f6', esGnd: false, esNc: false };
}

export function obtenerColorSemanticoPad(netName, pad = null, themeConfig = null) {
  return detectarFamiliaSemanticaNet(netName, pad, themeConfig).color;
}
