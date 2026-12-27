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
    const lista = datos.resistores.map(([o, g], i) => ({ indice: i, nombre: `R${i + 1}`, ohmios: parseFloat(o), grupo: parseInt(g) || 1 }));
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

let dibujo = null; // { grupos, zonas } de lo que se ve ahora, para saber dónde se suelta un resistor

// Un solo grupo con varios resistores es un paralelo puro: se dibuja como escalera.
function dibujar(r, grupos) {
  const d = grupos.length === 1 && grupos[0].length > 1 ? trazarParalelo(r) : trazarEnLinea(grupos);
  const { xBat, yBat } = d;
  dibujo = { grupos: grupos.map(g => g.map(x => x.indice)), zonas: d.zonas };
  $('diagrama').innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${d.ancho} ${d.alto}" width="${d.ancho}" height="${d.alto}" role="img" aria-label="Diagrama del circuito">
    <rect width="100%" height="100%" fill="#fff"/>
    <g class="zonas"></g>
    <path d="${d.cables}" fill="none" stroke="#000" stroke-width="2.5" stroke-linejoin="round"/>
    ${d.nodos.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5"/>`).join('')}
    <path d="M${xBat - 22} ${yBat - 8} h44" stroke="#000080" stroke-width="3"/>
    <path d="M${xBat - 11} ${yBat + 8} h22" stroke="#000080" stroke-width="6"/>
    <g font-family="Courier New, monospace" font-size="15" fill="#000">${d.textos}
      <text x="${xBat - 38}" y="${yBat - 12}">+</text>
      <text x="${xBat - 28}" y="${yBat + 34}" text-anchor="end">${formatear(r.voltaje, 'V')}</text>
      ${d.piezas.join('')}
    </g></svg>`;
}

// Un resistor que se puede arrastrar: área invisible para agarrarlo, zigzag y textos.
function pieza(x, zona, trazo, textos) {
  return `<g class="pieza" data-indice="${x.indice}"><rect x="${zona[0]}" y="${zona[1]}" width="${zona[2]}" height="${zona[3]}" fill="none" pointer-events="all"/>
    <path d="${trazo}" fill="none" stroke="#000" stroke-width="2.5" stroke-linejoin="round"/>${textos}</g>`;
}

// Cada resistor es una rama vertical entre la línea de arriba y la de abajo.
function trazarParalelo(r) {
  const COL = 160, X0 = 260, ARRIBA = 50, ABAJO = 290, xBat = 120, yBat = (ARRIBA + ABAJO) / 2;
  const n = r.resistores.length, ultimo = X0 + (n - 1) * COL, paso = 80 / 12;
  const nodos = [], piezas = [];
  let cables = `M${xBat} ${yBat - 8} V${ARRIBA} H${ultimo} M${xBat} ${yBat + 8} V${ABAJO} H${ultimo}`;
  const textos = `<text x="${xBat + 12}" y="${ARRIBA - 14}">I = ${formatear(r.corriente, 'A')} →</text>`;
  r.resistores.forEach((x, i) => {
    const cx = X0 + i * COL, ini = yBat - 40;
    cables += `M${cx} ${ARRIBA} V${ini} M${cx} ${ini + 80} V${ABAJO}`;
    if (i < n - 1) nodos.push([cx, ARRIBA], [cx, ABAJO]);
    piezas.push(pieza(x, [cx - 20, ini - 10, 145, 100],
      `M${cx} ${ini} l-11 ${paso}` + ` l22 ${paso * 2} l-22 ${paso * 2}`.repeat(2) + ` l22 ${paso * 2} l-11 ${paso}`,
      `<text x="${cx + 22}" y="${yBat - 17}" font-weight="bold">${x.nombre}</text>
      <text x="${cx + 22}" y="${yBat + 4}">${formatear(x.ohmios, 'Ω')}</text>
      <text x="${cx + 22}" y="${yBat + 25}" fill="#000080">↓ ${formatear(x.corriente, 'A')}</text>`));
  });
  const zonas = [
    { tipo: 'serie', posicion: 0, x: 150, y: 24, w: 72, h: 292 },
    { tipo: 'serie', posicion: 1, x: ultimo + 124, y: 24, w: 54, h: 292 },
  ];
  return { cables, textos, piezas, nodos, zonas, xBat, yBat, ancho: ultimo + 184, alto: ABAJO + 40 };
}

// Grupos uno tras otro; las ramas de cada grupo se reparten arriba y abajo del cable principal.
function trazarEnLinea(grupos) {
  const COL = 180, FILA = 74, X0 = 180, xBat = 120, paso = 80 / 12;
  const filas = Math.max(...grupos.map(g => g.length));
  const eje = 50 + (filas - 1) * FILA / 2;
  const abajo = 50 + (filas - 1) * FILA + (filas > 1 ? 70 : 150);
  const yBat = (eje + abajo) / 2;
  const nodos = [], piezas = [], zonas = [];
  let cables = `M${xBat} ${yBat - 8} V${eje} H${X0}`;

  grupos.forEach((g, i) => {
    const izq = X0 + i * COL, der = izq + COL, nodoI = izq + 25, nodoD = der - 25;
    const primera = eje - (g.length - 1) * FILA / 2, ultima = eje + (g.length - 1) * FILA / 2;
    cables += `M${izq} ${eje} H${nodoI} M${nodoD} ${eje} H${der}`;
    if (g.length > 1) {
      cables += `M${nodoI} ${primera} V${ultima} M${nodoD} ${primera} V${ultima}`;
      nodos.push([nodoI, eje], [nodoD, eje]);
    }
    g.forEach((x, k) => {
      const y = primera + k * FILA, ini = izq + 50;
      cables += `M${nodoI} ${y} H${ini} M${ini + 80} ${y} H${nodoD}`;
      piezas.push(pieza(x, [izq + 26, y - 38, COL - 52, 58],
        `M${ini} ${y} l${paso} -11` + ` l${paso * 2} 22 l${paso * 2} -22`.repeat(2) + ` l${paso * 2} 22 l${paso} -11`,
        `<text x="${izq + COL / 2}" y="${y - 20}" text-anchor="middle">${x.nombre} · ${formatear(x.ohmios, 'Ω')}</text>`));
    });
    zonas.push({ tipo: 'serie', posicion: i, x: izq - 22, y: eje - 44, w: 44, h: 88 },
      { tipo: 'paralelo', grupo: i, x: izq + 26, y: primera - 44, w: COL - 52, h: ultima - primera + 74 });
  });
  const fin = X0 + grupos.length * COL;
  cables += `M${fin} ${eje} H${fin + 25} V${abajo} H${xBat} V${yBat + 8}`;
  zonas.push({ tipo: 'serie', posicion: grupos.length, x: fin - 22, y: eje - 44, w: 44, h: 88 });
  return { cables, textos: '', piezas, nodos, zonas, xBat, yBat, ancho: fin + 60, alto: abajo + 30 };
}

// ---- Arrastrar resistores en el diagrama ----
let arrastre = null;
const AYUDA = $('ayudaDiagrama').textContent;

function puntoEnDibujo(e) {
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(arrastre.svg.getScreenCTM().inverse());
  return [p.x, p.y];
}

function empezarArrastre(e) {
  const pieza = e.target.closest('.pieza');
  if (!pieza || e.button || arrastre) return;
  e.preventDefault();
  const svg = pieza.ownerSVGElement;
  arrastre = { pieza, svg, id: e.pointerId, indice: Number(pieza.dataset.indice), activo: false, zona: null };
  arrastre.inicio = puntoEnDibujo(e);
  $('diagrama').setPointerCapture(e.pointerId);
}

function moverArrastre(e) {
  if (e.pointerId !== arrastre?.id) return;
  arrastre.ultimo = e;
  const [x, y] = puntoEnDibujo(e), [x0, y0] = arrastre.inicio;
  if (!arrastre.activo) {
    if (Math.hypot(x - x0, y - y0) < 6) return;
    arrastre.activo = true;
    // Solo se ofrecen los lugares que de verdad cambian el circuito.
    const antes = JSON.stringify(dibujo.grupos);
    arrastre.zonas = dibujo.zonas.filter(z => JSON.stringify(moverResistor(dibujo.grupos, arrastre.indice, z)) !== antes);
    arrastre.svg.querySelector('.zonas').innerHTML = arrastre.zonas.map(z => `<rect class="${z.tipo}" x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}"/>`).join('');
    arrastre.copia = arrastre.pieza.cloneNode(true);
    arrastre.copia.classList.add('copia');
    arrastre.pieza.parentNode.append(arrastre.copia);
    arrastre.pieza.classList.add('origen');
    $('diagrama').classList.add('arrastrando');
    requestAnimationFrame(deslizar);
  }
  arrastre.copia.setAttribute('transform', `translate(${x - x0} ${y - y0})`);

  const lejos = z => Math.hypot(Math.max(z.x - x, 0, x - z.x - z.w), Math.max(z.y - y, 0, y - z.y - z.h));
  const cerca = arrastre.zonas.reduce((m, z) => (!m || lejos(z) < lejos(m) ? z : m), null);
  arrastre.zona = cerca && lejos(cerca) < 30 ? cerca : null;
  [...arrastre.svg.querySelectorAll('.zonas rect')].forEach((r, i) => r.classList.toggle('elegida', arrastre.zonas[i] === arrastre.zona));
  const yo = `R${arrastre.indice + 1}`, z = arrastre.zona;
  $('ayudaDiagrama').textContent = !z ? `Lleva ${yo} a una zona marcada`
    : z.tipo === 'serie' ? `Suelta para poner ${yo} en serie`
      : `Suelta para poner ${yo} en paralelo con ${dibujo.grupos[z.grupo].map(i => `R${i + 1}`).join(', ')}`;
}

// Si el diagrama no cabe, se desliza mientras el resistor esté cerca de la orilla.
function deslizar() {
  if (!arrastre?.activo) return;
  const d = $('diagrama'), caja = d.getBoundingClientRect(), x = arrastre.ultimo.clientX, antes = d.scrollLeft;
  if (x > caja.right - 36) d.scrollLeft += 5;
  if (x < caja.left + 36) d.scrollLeft -= 5;
  if (d.scrollLeft !== antes) moverArrastre(arrastre.ultimo);
  requestAnimationFrame(deslizar);
}

function terminarArrastre(e, soltar) {
  if (!arrastre || (e.pointerId !== undefined && e.pointerId !== arrastre.id)) return;
  const { activo, zona, indice, pieza, copia, svg } = arrastre;
  arrastre = null;
  if (!activo) return;
  $('diagrama').classList.remove('arrastrando');
  $('ayudaDiagrama').textContent = AYUDA;
  copia.remove();
  pieza.classList.remove('origen');
  svg.querySelector('.zonas').innerHTML = '';
  if (soltar && zona) aplicarGrupos(moverResistor(dibujo.grupos, indice, zona));
}

function aplicarGrupos(grupos) {
  const filas = $('resistores').children;
  grupos.forEach((g, n) => g.forEach(i => { filas[i].querySelector('.grupo input').value = n + 1; }));
  $('tipo').value = tipoDeGrupos(grupos);
  actualizar();
}

$('diagrama').addEventListener('pointerdown', empezarArrastre);
$('diagrama').addEventListener('pointermove', moverArrastre);
$('diagrama').addEventListener('pointerup', e => terminarArrastre(e, true));
$('diagrama').addEventListener('pointercancel', e => terminarArrastre(e, false));
// En pantallas táctiles, tocar un resistor lo arrastra en vez de desplazar la página.
$('diagrama').addEventListener('touchstart', e => { if (e.target.closest('.pieza')) e.preventDefault(); }, { passive: false });
addEventListener('keydown', e => { if (e.key === 'Escape') terminarArrastre({}, false); });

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

$('tipo').addEventListener('input', () => {
  if ($('tipo').value === 'mixto') return;
  [...$('resistores').children].forEach((f, i) => { f.querySelector('.grupo input').value = $('tipo').value === 'serie' ? i + 1 : 1; });
});
$('formulario').addEventListener('input', actualizar);
$('formulario').addEventListener('submit', e => e.preventDefault());
$('agregar').onclick = () => { agregarFila(); actualizar(); $('resistores').lastElementChild.querySelector('input').focus(); };
$('reiniciar').onclick = () => cargar({ voltaje: '', tipo: 'serie', resistores: [['', 1]] });
$('descargar').onclick = descargar;
document.querySelectorAll('[data-ejemplo]').forEach(b => { b.onclick = () => cargar(EJEMPLOS[b.dataset.ejemplo]); });

let guardado = null;
try { guardado = JSON.parse(localStorage.getItem(CLAVE)); } catch { /* dato dañado: se usa el ejemplo */ }
cargar(guardado?.resistores ? guardado : EJEMPLOS.mixto);
