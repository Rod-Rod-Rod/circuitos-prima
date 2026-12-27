const test = require('node:test');
const assert = require('node:assert');
const { armarGrupos, moverResistor, tipoDeGrupos, resolverCircuito, formatear } = require('../calculo.js');
const R = (...v) => v.map(([ohmios, grupo], i) => ({ nombre: `R${i + 1}`, ohmios, grupo }));
const cerca = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('serie suma resistencias', () => {
  const r = resolverCircuito(12, armarGrupos('serie', R([100], [200], [300])));
  cerca(r.req, 600); cerca(r.corriente, 0.02); cerca(r.resistores[2].voltaje, 6);
});
test('paralelo comparte voltaje', () => {
  const r = resolverCircuito(10, armarGrupos('paralelo', R([10], [10])));
  cerca(r.req, 5); cerca(r.corriente, 2); cerca(r.resistores[0].voltaje, 10);
});
test('mixto cumple las leyes de Kirchhoff y conserva potencia', () => {
  const r = resolverCircuito(24, armarGrupos('mixto', R([100, 1], [300, 2], [600, 2], [150, 3])));
  cerca(r.req, 450);
  cerca(r.resistores[1].corriente + r.resistores[2].corriente, r.corriente);
  cerca(r.resistores[0].voltaje + r.resistores[1].voltaje + r.resistores[3].voltaje, 24);
  cerca(r.resistores.reduce((s, x) => s + x.potencia, 0), r.potencia);
});
test('rechaza datos inválidos', () => {
  assert.throws(() => resolverCircuito(0, [R([1])]));
  assert.throws(() => resolverCircuito(5, [R([0])]));
  assert.throws(() => resolverCircuito(5, []));
});
test('formatea con prefijos', () => {
  assert.equal(formatear(0.0025, 'A'), '2.5 mA');
  assert.equal(formatear(4700, 'Ω'), '4.7 kΩ');
  assert.equal(formatear(1, 'V'), '1 V');
});
test('arrastrar a otro grupo lo pone en paralelo', () => {
  const g = moverResistor([[0], [1], [2]], 0, { tipo: 'paralelo', grupo: 2 });
  assert.deepEqual(g, [[1], [2, 0]]); assert.equal(tipoDeGrupos(g), 'mixto');
  assert.equal(tipoDeGrupos(moverResistor([[0], [1]], 0, { tipo: 'paralelo', grupo: 1 })), 'paralelo');
});
test('arrastrar al cable lo pone en serie', () => {
  assert.deepEqual(moverResistor([[0, 1, 2]], 1, { tipo: 'serie', posicion: 1 }), [[0, 2], [1]]);
  assert.deepEqual(moverResistor([[0], [1], [2]], 2, { tipo: 'serie', posicion: 0 }), [[2], [0], [1]]);
  assert.deepEqual(moverResistor([[0], [1]], 0, { tipo: 'serie', posicion: 1 }), [[0], [1]]);
});
test('la serie respeta el orden arrastrado', () => {
  assert.deepEqual(armarGrupos('serie', R([1, 2], [2, 1])).map(g => g[0].nombre), ['R2', 'R1']);
});
