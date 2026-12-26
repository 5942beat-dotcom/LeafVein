import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {
  AGY_LAYOUT_PRESETS,
  listAgyLayoutPresets,
  applyAgyLayoutPreset,
  detectActiveAgyPreset
} from '../agy/layout-presets.js';

const layers = ['portrait', 'logo', 'meter'];
const layerKeys = ['x', 'y', 'size', 'opacity', 'show'];
const model = runInNewContext(
  readFileSync(new URL('../studio/layout-model.js', import.meta.url), 'utf8') + '\nleafLayoutModel()'
);

function assertValidLayout(layout) {
  assert.deepEqual(Object.keys(layout), ['v', 'protect', 'pair', ...layers]);
  assert.equal(layout.v, 1);
  assert.equal(typeof layout.protect, 'boolean');
  assert.equal(typeof layout.pair, 'boolean');
  for (const layer of layers) {
    assert.deepEqual(Object.keys(layout[layer]), layerKeys);
    assert.ok(Number.isInteger(layout[layer].x));
    assert.ok(layout[layer].x >= -4096 && layout[layer].x <= 4096);
    assert.ok(Number.isInteger(layout[layer].y));
    assert.ok(layout[layer].y >= -4096 && layout[layer].y <= 4096);
    assert.ok(Number.isInteger(layout[layer].size));
    assert.ok(layout[layer].size >= 40 && layout[layer].size <= 175);
    assert.ok(Number.isInteger(layout[layer].opacity));
    assert.ok(layout[layer].opacity >= 5 && layout[layer].opacity <= 100);
    assert.equal(typeof layout[layer].show, 'boolean');
  }
}

test('exports four frozen AGY v1 presets with bounded layouts', () => {
  assert.equal(AGY_LAYOUT_PRESETS.length, 4);
  assert.ok(Object.isFrozen(AGY_LAYOUT_PRESETS));
  assert.deepEqual(AGY_LAYOUT_PRESETS.map(({id, label}) => [id, label]), [
    ['classic', '经典双侧'],
    ['overview-friendly', '概览避让'],
    ['focus-meters', '左侧仪表'],
    ['portrait-only', '极简立绘']
  ]);

  for (const preset of AGY_LAYOUT_PRESETS) {
    assert.ok(Object.isFrozen(preset));
    assert.ok(Object.isFrozen(preset.layout));
    for (const layer of layers) assert.ok(Object.isFrozen(preset.layout[layer]));
    assertValidLayout(preset.layout);
  }

  assert.deepEqual(AGY_LAYOUT_PRESETS[0].layout, {
    v: 1,
    protect: true,
    pair: true,
    portrait: {x: 0, y: 0, size: 100, opacity: 100, show: true},
    logo: {x: 0, y: 0, size: 100, opacity: 100, show: true},
    meter: {x: 0, y: 0, size: 100, opacity: 100, show: true}
  });
  assert.deepEqual(AGY_LAYOUT_PRESETS[1].layout.portrait, {
    x: 0, y: 160, size: 82, opacity: 95, show: true
  });
  assert.equal(AGY_LAYOUT_PRESETS[2].layout.portrait.show, false);
  assert.equal(AGY_LAYOUT_PRESETS[3].layout.logo.show, false);
  assert.equal(AGY_LAYOUT_PRESETS[3].layout.meter.show, false);
});

test('every preset layout is strictly accepted by leafLayoutModel v1', () => {
  for (const preset of AGY_LAYOUT_PRESETS) {
    assert.deepEqual(structuredClone(model.read(preset.layout)), preset.layout);
    assert.deepEqual(
      structuredClone(model.read(listAgyLayoutPresets().find(item => item.id === preset.id).layout)),
      preset.layout
    );
  }
});

test('list returns deep clones and mutations do not alter frozen presets', () => {
  const listed = listAgyLayoutPresets();
  assert.notEqual(listed, AGY_LAYOUT_PRESETS);
  assert.deepEqual(listed.map(({id, label, description}) => ({id, label, description})),
    AGY_LAYOUT_PRESETS.map(({id, label, description}) => ({id, label, description})));

  listed[0].label = 'changed';
  listed[0].layout.portrait.x = 123;
  listed[0].layout.logo.show = false;
  assert.equal(AGY_LAYOUT_PRESETS[0].label, '经典双侧');
  assert.equal(AGY_LAYOUT_PRESETS[0].layout.portrait.x, 0);
  assert.equal(AGY_LAYOUT_PRESETS[0].layout.logo.show, true);
});

test('apply returns fresh validated layouts and handles unknown IDs', () => {
  const first = applyAgyLayoutPreset('classic');
  const second = applyAgyLayoutPreset('classic');
  assertValidLayout(first);
  assert.notEqual(first, second);
  assert.notEqual(first.portrait, second.portrait);
  first.portrait.x = 321;
  assert.equal(second.portrait.x, 0);
  assert.equal(AGY_LAYOUT_PRESETS[0].layout.portrait.x, 0);

  const current = applyAgyLayoutPreset('classic');
  current.portrait.x = -900;
  const applied = applyAgyLayoutPreset('overview-friendly', current);
  assertValidLayout(applied);
  assert.equal(applied.portrait.x, 0);
  assert.equal(applied.portrait.y, 160);
  assert.equal(current.portrait.x, -900);

  assert.equal(applyAgyLayoutPreset('missing'), null);
  assert.equal(applyAgyLayoutPreset('__proto__'), null);
  assert.equal(applyAgyLayoutPreset(null), null);
});

test('rejects non-string and prototype-property preset IDs', () => {
  for (const id of [null, undefined, 0, false, {}, [], Symbol('classic'),
    'missing', 'toString', 'constructor', 'prototype', '__proto__']) {
    assert.equal(applyAgyLayoutPreset(id), null);
  }
});

test('detect returns custom for malformed or non-v1 layouts', () => {
  const valid = applyAgyLayoutPreset('classic');
  const malformed = [
    {...valid, portrait: undefined},
    {...valid, logo: {...valid.logo, x: '0'}},
    {...valid, meter: {...valid.meter, size: '100'}},
    {...valid, v: 2},
    {...valid, v: '1'},
    {...valid, protect: 1},
    {...valid, pair: null}
  ];
  for (const layout of malformed) assert.equal(detectActiveAgyPreset(layout), 'custom');
});

test('detect matches exact presets and rejects drifted or invalid layouts', () => {
  for (const preset of AGY_LAYOUT_PRESETS) {
    const listed = listAgyLayoutPresets().find(item => item.id === preset.id);
    assert.equal(detectActiveAgyPreset(listed.layout), preset.id);
  }

  const drifted = applyAgyLayoutPreset('classic');
  drifted.portrait.x = 1;
  assert.equal(detectActiveAgyPreset(drifted), 'custom');
  drifted.portrait.x = 0;
  drifted.portrait.show = false;
  drifted.logo.x = 1;
  assert.equal(detectActiveAgyPreset(drifted), 'custom');

  assert.equal(detectActiveAgyPreset(null), 'custom');
  assert.equal(detectActiveAgyPreset({v: 1}), 'custom');
  const extra = applyAgyLayoutPreset('classic');
  extra.extra = true;
  assert.equal(detectActiveAgyPreset(extra), 'custom');
});
