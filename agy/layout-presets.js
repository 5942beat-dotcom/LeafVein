const LAYERS = Object.freeze(['portrait', 'logo', 'meter']);
const LAYOUT_KEYS = Object.freeze(['v', 'protect', 'pair', ...LAYERS]);
const LAYER_KEYS = Object.freeze(['x', 'y', 'size', 'opacity', 'show']);

const LIMITS = Object.freeze({
  x: Object.freeze([-4096, 4096]),
  y: Object.freeze([-4096, 4096]),
  size: Object.freeze([40, 175]),
  opacity: Object.freeze([5, 100])
});

function makeLayer(overrides = {}) {
  return Object.freeze({
    x: overrides.x ?? 0,
    y: overrides.y ?? 0,
    size: overrides.size ?? 100,
    opacity: overrides.opacity ?? 100,
    show: overrides.show ?? true
  });
}

function makeLayout(overrides = {}) {
  return Object.freeze({
    v: 1,
    protect: overrides.protect ?? true,
    pair: overrides.pair ?? true,
    portrait: makeLayer(overrides.portrait),
    logo: makeLayer(overrides.logo),
    meter: makeLayer(overrides.meter)
  });
}

const AGY_LAYOUT_PRESETS = Object.freeze([
  Object.freeze({
    id: 'classic',
    label: '经典双侧',
    description: '左右两侧均衡显示立绘、标志和仪表。',
    layout: makeLayout()
  }),
  Object.freeze({
    id: 'overview-friendly',
    label: '概览避让',
    description: '将立绘下移并略微淡化，避开右上方的浮动概览面板。',
    layout: makeLayout({
      portrait: {y: 160, size: 82, opacity: 95}
    })
  }),
  Object.freeze({
    id: 'focus-meters',
    label: '左侧仪表',
    description: '隐藏立绘，保持标志和仪表清晰可见。',
    layout: makeLayout({
      portrait: {show: false}
    })
  }),
  Object.freeze({
    id: 'portrait-only',
    label: '极简立绘',
    description: '隐藏标志和仪表，仅显示干净的立绘。',
    layout: makeLayout({
      logo: {show: false},
      meter: {show: false}
    })
  })
]);

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function ownValue(value, key) {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  return descriptor?.value;
}

function hasExactKeys(value, keys) {
  const actual = Reflect.ownKeys(value);
  return actual.length === keys.length && keys.every(key => actual.includes(key));
}

function validInteger(value, [lower, upper]) {
  return Number.isInteger(value) && value >= lower && value <= upper;
}

function normalizeLayer(value) {
  if (!isRecord(value) || !hasExactKeys(value, LAYER_KEYS)) return null;
  const layer = {
    x: ownValue(value, 'x'),
    y: ownValue(value, 'y'),
    size: ownValue(value, 'size'),
    opacity: ownValue(value, 'opacity'),
    show: ownValue(value, 'show')
  };
  if (!validInteger(layer.x, LIMITS.x) || !validInteger(layer.y, LIMITS.y) ||
      !validInteger(layer.size, LIMITS.size) || !validInteger(layer.opacity, LIMITS.opacity) ||
      typeof layer.show !== 'boolean') return null;
  return layer;
}

function normalizeLayout(value) {
  try {
    if (!isRecord(value) || !hasExactKeys(value, LAYOUT_KEYS) || ownValue(value, 'v') !== 1 ||
        typeof ownValue(value, 'protect') !== 'boolean' || typeof ownValue(value, 'pair') !== 'boolean') {
      return null;
    }
    const layout = {
      v: 1,
      protect: ownValue(value, 'protect'),
      pair: ownValue(value, 'pair')
    };
    for (const layer of LAYERS) {
      layout[layer] = normalizeLayer(ownValue(value, layer));
      if (!layout[layer]) return null;
    }
    return layout;
  } catch {
    return null;
  }
}

function cloneLayout(layout) {
  const result = {
    v: layout.v,
    protect: layout.protect,
    pair: layout.pair
  };
  for (const layer of LAYERS) result[layer] = {...layout[layer]};
  return result;
}

function layoutsEqual(left, right) {
  if (left.v !== right.v || left.protect !== right.protect || left.pair !== right.pair) return false;
  for (const layer of LAYERS) {
    for (const key of LAYER_KEYS) {
      if (left[layer][key] !== right[layer][key]) return false;
    }
  }
  return true;
}

function listAgyLayoutPresets() {
  return AGY_LAYOUT_PRESETS.map(({id, label, description, layout}) => ({
    id,
    label,
    description,
    layout: cloneLayout(layout)
  }));
}

function applyAgyLayoutPreset(id, currentLayout = null) {
  if (typeof id !== 'string') return null;
  const preset = AGY_LAYOUT_PRESETS.find(item => item.id === id);
  if (!preset) return null;

  // The selected preset supplies every layer's visual fields. Preserve only
  // valid top-level v1 flags from the current layout, then clone everything.
  const current = normalizeLayout(currentLayout);
  const result = cloneLayout(preset.layout);
  if (current) {
    result.protect = current.protect;
    result.pair = current.pair;
  }
  return result;
}

function detectActiveAgyPreset(layout) {
  const normalized = normalizeLayout(layout);
  if (!normalized) return 'custom';
  for (const preset of AGY_LAYOUT_PRESETS) {
    if (layoutsEqual(normalized, preset.layout)) return preset.id;
  }
  return 'custom';
}

export {
  AGY_LAYOUT_PRESETS,
  listAgyLayoutPresets,
  applyAgyLayoutPreset,
  detectActiveAgyPreset
};
