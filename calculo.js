// Cálculo puro del circuito, sin tocar la página.
// Un circuito es una lista de grupos en serie; dentro de cada grupo los resistores van en paralelo.

function armarGrupos(tipo, resistores) {
  if (tipo === 'serie') return [...resistores].sort((a, b) => (a.grupo || 0) - (b.grupo || 0)).map(r => [r]);
  if (tipo === 'paralelo') return [resistores];
  const porNumero = new Map();
  for (const r of resistores) {
    if (!porNumero.has(r.grupo)) porNumero.set(r.grupo, []);
    porNumero.get(r.grupo).push(r);
  }
  return [...porNumero.keys()].sort((a, b) => a - b).map(n => porNumero.get(n));
}

// Mueve un resistor dentro de la lista de grupos (cada grupo es una lista de índices).
// destino: { tipo: 'paralelo', grupo } lo une a ese grupo; { tipo: 'serie', posicion } lo pone solo antes de esa posición.
function moverResistor(grupos, indice, destino) {
  const nuevos = grupos.map(g => [...g]);
  const origen = nuevos.find(g => g.includes(indice));
  if (destino.tipo === 'paralelo') {
    if (nuevos[destino.grupo] === origen) return nuevos;
    nuevos[destino.grupo].push(indice);
  } else {
    nuevos.splice(destino.posicion, 0, [indice]);
  }
  origen.splice(origen.indexOf(indice), 1);
  return nuevos.filter(g => g.length);
}

function tipoDeGrupos(grupos) {
  if (grupos.every(g => g.length === 1)) return 'serie';
  return grupos.length === 1 ? 'paralelo' : 'mixto';
}

function resolverCircuito(voltaje, grupos) {
  if (!Number.isFinite(voltaje) || voltaje <= 0) throw new Error('El voltaje debe ser mayor que 0.');
  if (!grupos.length || grupos.some(g => !g.length)) throw new Error('Agrega al menos un resistor.');
  for (const r of grupos.flat()) {
    if (!Number.isFinite(r.ohmios) || r.ohmios <= 0) throw new Error(`${r.nombre} debe ser mayor que 0.`);
  }

  const equivalentes = grupos.map(g => 1 / g.reduce((s, r) => s + 1 / r.ohmios, 0));
  const req = equivalentes.reduce((a, b) => a + b, 0);
  const corriente = voltaje / req;
  const resistores = grupos.flatMap((g, i) => {
    const v = corriente * equivalentes[i];
    return g.map(r => ({ ...r, voltaje: v, corriente: v / r.ohmios, potencia: v * v / r.ohmios }));
  });
  return { voltaje, req, corriente, potencia: voltaje * corriente, equivalentes, resistores };
}

// 0.0025 A -> "2.5 mA"
function formatear(valor, unidad) {
  if (valor === 0) return `0 ${unidad}`;
  const escalas = [[1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n']];
  const abs = Math.abs(valor);
  const [factor, prefijo] = escalas.find(([f]) => abs >= f * 0.9999995) || escalas.at(-1);
  return `${Number((valor / factor).toPrecision(4))} ${prefijo}${unidad}`;
}

if (typeof module !== 'undefined') module.exports = { armarGrupos, moverResistor, tipoDeGrupos, resolverCircuito, formatear };
