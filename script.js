const $ = id => document.getElementById(id);
const MAXIMO = 10;
const CLAVE = 'circuitos-prima';
const EJEMPLOS = {
  serie: { voltaje: 12, tipo: 'serie', resistores: [[100, 1], [220, 2], [330, 3]] },
  paralelo: { voltaje: 9, tipo: 'paralelo', resistores: [[1000, 1], [2200, 1], [4700, 1]] },
  mixto: { voltaje: 24, tipo: 'mixto', resistores: [[100, 1], [300, 2], [600, 2], [150, 3]] },
};

function agregarFila(ohmios = '', grupo = $('resistores').children.length + 1) {
  if ($('resistores').children.length >= MAXIMO) return;
  const fila = document.createElement('div');
  fila.className = 'resistor';
  fila.innerHTML = `
    <label><span class="nombre"></span> <input class="ohmios" type="number" min="0" step="any" inputmode="decimal"> Ω</label>
    <label class="grupo">Grupo <input type="number" min="1" max="${MAXIMO}" step="1"></label>
    <button type="button" class="quitar">Quitar</button>`;
  fila.querySelector('.ohmios').value = ohmios;
  fila.querySelector('.grupo input').value = grupo;
  fila.querySelector('.quitar').onclick = () => { fila.remove(); actualizar(); };
  $('resistores').append(fila);
}

function leer() {
  return {
    voltaje: $('voltaje').value,
    tipo: $('tipo').value,
    resistores: [...$('resistores').children].map(f => [f.querySelector('.ohmios').value, f.querySelector('.grupo input').value]),
  };
}

function cargar(datos) {
  $('voltaje').value = datos.voltaje;
  $('tipo').value = datos.tipo;
  $('resistores').innerHTML = '';
  datos.resistores.forEach(([o, g]) => agregarFila(o, g));
  actualizar();
}

function actualizar() {
  const datos = leer();
  localStorage.setItem(CLAVE, JSON.stringify(datos));
  $('formulario').classList.toggle('mixto', datos.tipo === 'mixto');
  $('ayudaMixto').hidden = datos.tipo !== 'mixto';
  $('agregar').disabled = datos.resistores.length >= MAXIMO;
  [...$('resistores').children].forEach((f, i) => {
    f.querySelector('.nombre').textContent = `R${i + 1}`;
    f.querySelector('.quitar').setAttribute('aria-label', `Quitar R${i + 1}`);
  });

  try {
    const lista = datos.resistores.map(([o, g], i) => ({ nombre: `R${i + 1}`, ohmios: parseFloat(o), grupo: parseInt(g) || 1 }));
    const grupos = armarGrupos(datos.tipo, lista);
    const r = resolverCircuito(parseFloat(datos.voltaje), grupos);
    $('error').textContent = '';
    mostrar(r, grupos);
  } catch (e) {
    $('error').textContent = e.message;
    ['totales', 'filas', 'pasos', 'diagrama'].forEach(id => { $(id).innerHTML = ''; });
    $('descargar').disabled = true;
  }
}

function mostrar(r, grupos) {
  $('descargar').disabled = false;
  $('totales').innerHTML = [
    ['Resistencia equivalente', formatear(r.req, 'Ω')],
    ['Corriente total', formatear(r.corriente, 'A')],
    ['Potencia total', formatear(r.potencia, 'W')],
  ].map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join('');

  $('filas').innerHTML = r.resistores.map(x => `<tr><th scope="row">${x.nombre}</th><td>${formatear(x.ohmios, 'Ω')}</td>
    <td>${formatear(x.voltaje, 'V')}</td><td>${formatear(x.corriente, 'A')}</td><td>${formatear(x.potencia, 'W')}</td></tr>`).join('');

  $('pasos').innerHTML = procedimiento(r, grupos);
  dibujar(r, grupos);
}

const frac = (arriba, abajo) => `<span class="frac"><span>${arriba}</span><span class="oculto"> / </span><span>${abajo}</span></span>`;
const sub = (letra, indice) => `${letra}<sub>${indice}</sub>`;
const suma = lista => lista.map(x => `<span class="termino">${x}</span>`).join(' + ');

// 0.0000008 -> 8 × 10^-7
function decimal(x) {
  const [base, exp] = x.toExponential(3).split('e');
  return exp >= -4 && exp < 6 ? String(Number(x.toPrecision(4))) : `${Number(base)} × 10<sup>${Number(exp)}</sup>`;
}

// Cada paso es [izquierda, derecha]; entre uno y otro va una flecha.
function bloque(titulo, pasos) {
  return `<section class="bloque"><h3>${titulo}</h3><div class="ecuacion">${pasos.map(([izq, der], i) =>
    `${i ? '<span class="flecha" aria-hidden="true">↓</span>' : ''}<span class="izq">${izq}</span><span class="igual">=</span><span class="der">${der}</span>`).join('')}</div></section>`;
}

function procedimiento(r, grupos) {
  const nombre = x => sub('R', x.nombre.slice(1));
  const req = sub('R', 'eq');
  const bloques = [];
  const paralelo = (titulo, simbolo, g, eq) => {
    const inverso = frac(1, simbolo), total = g.reduce((s, x) => s + 1 / x.ohmios, 0);
    bloques.push(bloque(titulo, [
      [inverso, suma(g.map(x => frac(1, nombre(x))))],
      [inverso, suma(g.map(x => frac(1, x.ohmios)))],
      [inverso, decimal(total)],
      [simbolo, frac(1, decimal(total))],
      [simbolo, formatear(eq, 'Ω')],
    ]));
  };

  if (grupos.length === 1 && grupos[0].length > 1) {
    paralelo('Resistencia equivalente', req, grupos[0], r.req);
  } else {
    const simbolos = grupos.map((g, i) => {
      if (g.length === 1) return nombre(g[0]);
      const simbolo = sub('R', `g${g[0].grupo}`);
      paralelo(`Grupo ${g[0].grupo}, en paralelo`, simbolo, g, r.equivalentes[i]);
      return simbolo;
    });
    const pasos = [[req, suma(simbolos)]];
    if (grupos.length > 1) pasos.push([req, suma(r.equivalentes.map(e => formatear(e, 'Ω')))]);
    pasos.push([req, formatear(r.req, 'Ω')]);
    bloques.push(bloque('Resistencia equivalente', pasos));
  }

  const [v, ohmios, i] = [formatear(r.voltaje, 'V'), formatear(r.req, 'Ω'), formatear(r.corriente, 'A')];
  bloques.push(bloque('Corriente total', [['I', frac('V', req)], ['I', frac(v, ohmios)], ['I', i]]));
  bloques.push(bloque('Potencia total', [['P', 'V × I'], ['P', `${v} × ${i}`], ['P', formatear(r.potencia, 'W')]]));
  return bloques.join('');
}

// Un solo grupo con varios resistores es un paralelo puro: se dibuja como escalera.
function dibujar(r, grupos) {
  const d = grupos.length === 1 && grupos[0].length > 1 ? trazarParalelo(r) : trazarEnLinea(grupos);
  const { xBat, yBat } = d;
  $('diagrama').innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${d.ancho} ${d.alto}" width="${d.ancho}" height="${d.alto}" role="img" aria-label="Diagrama del circuito">
    <rect width="100%" height="100%" fill="#fff"/>
    <path d="${d.cables}" fill="none" stroke="#000" stroke-width="2.5" stroke-linejoin="round"/>
    ${d.nodos.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5"/>`).join('')}
    <path d="M${xBat - 22} ${yBat - 8} h44" stroke="#000080" stroke-width="3"/>
    <path d="M${xBat - 11} ${yBat + 8} h22" stroke="#000080" stroke-width="6"/>
    <g font-family="Courier New, monospace" font-size="15" fill="#000">${d.textos}
      <text x="${xBat - 38}" y="${yBat - 12}">+</text>
      <text x="${xBat - 28}" y="${yBat + 34}" text-anchor="end">${formatear(r.voltaje, 'V')}</text>
    </g></svg>`;
}

// Cada resistor es una rama vertical entre la línea de arriba y la de abajo.
function trazarParalelo(r) {
  const COL = 160, X0 = 240, ARRIBA = 50, ABAJO = 290, xBat = 120, yBat = (ARRIBA + ABAJO) / 2;
  const n = r.resistores.length, ultimo = X0 + (n - 1) * COL;
  const nodos = [];
  let cables = `M${xBat} ${yBat - 8} V${ARRIBA} H${ultimo} M${xBat} ${yBat + 8} V${ABAJO} H${ultimo}`;
  let textos = `<text x="${xBat + 12}" y="${ARRIBA - 14}">I = ${formatear(r.corriente, 'A')} →</text>`;
  r.resistores.forEach((x, i) => {
    const cx = X0 + i * COL, ini = yBat - 40, paso = 80 / 12;
    cables += `M${cx} ${ARRIBA} V${ini} l-11 ${paso}` + ` l22 ${paso * 2} l-22 ${paso * 2}`.repeat(2) + ` l22 ${paso * 2} l-11 ${paso} V${ABAJO}`;
    if (i < n - 1) nodos.push([cx, ARRIBA], [cx, ABAJO]);
    textos += `<text x="${cx + 22}" y="${yBat - 17}" font-weight="bold">${x.nombre}</text>
      <text x="${cx + 22}" y="${yBat + 4}">${formatear(x.ohmios, 'Ω')}</text>
      <text x="${cx + 22}" y="${yBat + 25}" fill="#000080">↓ ${formatear(x.corriente, 'A')}</text>`;
  });
  return { cables, textos, nodos, xBat, yBat, ancho: ultimo + 150, alto: ABAJO + 40 };
}

// Grupos uno tras otro; las ramas de cada grupo se reparten arriba y abajo del cable principal.
function trazarEnLinea(grupos) {
  const COL = 170, FILA = 74, X0 = 180, xBat = 120;
  const filas = Math.max(...grupos.map(g => g.length));
  const eje = 50 + (filas - 1) * FILA / 2;
  const abajo = 50 + (filas - 1) * FILA + (filas > 1 ? 70 : 150);
  const yBat = (eje + abajo) / 2;
  const nodos = [];
  let cables = `M${xBat} ${yBat - 8} V${eje} H${X0}`;
  let textos = '';

  grupos.forEach((g, i) => {
    const izq = X0 + i * COL, der = izq + COL, nodoI = izq + 20, nodoD = der - 20;
    const primera = eje - (g.length - 1) * FILA / 2, ultima = eje + (g.length - 1) * FILA / 2;
    cables += `M${izq} ${eje} H${nodoI} M${nodoD} ${eje} H${der}`;
    if (g.length > 1) {
      cables += `M${nodoI} ${primera} V${ultima} M${nodoD} ${primera} V${ultima}`;
      nodos.push([nodoI, eje], [nodoD, eje]);
    }
    g.forEach((x, k) => {
      const y = primera + k * FILA, paso = 80 / 12;
      cables += `M${nodoI} ${y} H${izq + 45} l${paso} -11` + ` l${paso * 2} 22 l${paso * 2} -22`.repeat(2) + ` l${paso * 2} 22 l${paso} -11 H${nodoD}`;
      textos += `<text x="${izq + COL / 2}" y="${y - 20}" text-anchor="middle">${x.nombre} · ${formatear(x.ohmios, 'Ω')}</text>`;
    });
  });
  const fin = X0 + grupos.length * COL;
  cables += `M${fin} ${eje} H${fin + 25} V${abajo} H${xBat} V${yBat + 8}`;
  return { cables, textos, nodos, xBat, yBat, ancho: fin + 60, alto: abajo + 30 };
}

function descargar() {
  const svg = $('diagrama').querySelector('svg');
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = svg.width.baseVal.value * 2;
    c.height = svg.height.baseVal.value * 2;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = 'circuito.png';
    a.click();
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
}

$('formulario').addEventListener('input', actualizar);
$('formulario').addEventListener('submit', e => e.preventDefault());
$('agregar').onclick = () => { agregarFila(); actualizar(); $('resistores').lastElementChild.querySelector('input').focus(); };
$('reiniciar').onclick = () => cargar({ voltaje: '', tipo: 'serie', resistores: [['', 1]] });
$('descargar').onclick = descargar;
document.querySelectorAll('[data-ejemplo]').forEach(b => { b.onclick = () => cargar(EJEMPLOS[b.dataset.ejemplo]); });

let guardado = null;
try { guardado = JSON.parse(localStorage.getItem(CLAVE)); } catch { /* dato dañado: se usa el ejemplo */ }
cargar(guardado?.resistores ? guardado : EJEMPLOS.mixto);
