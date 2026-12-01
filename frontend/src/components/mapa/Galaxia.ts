// Motor del mapa del catálogo: 98 121 puntos en WebGL (con brillo aditivo) y, encima, un lienzo 2D
// para etiquetas de regiones, arcos de recomendación y resaltados. Sin dependencias externas.

export const COLORES_TIPO = ["#6FA8DC", "#E0A37A", "#4FC3C7", "#E8CB6A", "#B492E0", "#7CC48A", "#E07F76", "#8A9096"];

export type Arco = { desde: number | [number, number]; hasta: number; color: string; retraso: number };
export type Escena = {
  historial: number[];
  destacados: { i: number; color: string; retraso: number }[];
  arcos: Arco[];
  coincidencias: number[];
};
export type Etiqueta = { x: number; y: number; texto: string; color: string };

const ESCENA_VACIA: Escena = { historial: [], destacados: [], arcos: [], coincidencias: [] };

const VERT = `
attribute vec2 a_pos; attribute vec2 a_ini; attribute vec2 a_info;
uniform vec3 u_cam; uniform vec2 u_res; uniform float u_dpr; uniform float u_t; uniform float u_foco;
uniform float u_alfa[8]; uniform vec3 u_col[8]; uniform float u_base;
varying vec4 v_color;
void main() {
  float tipo = a_info.x; float tam = a_info.y;
  float retraso = fract(sin(dot(a_pos, vec2(12.9898, 78.233))) * 43758.5453) * 0.45;
  float e = clamp((u_t - retraso) / 0.55, 0.0, 1.0);
  e = 1.0 - pow(1.0 - e, 3.0);
  vec2 p = mix(a_ini, a_pos, e) - 0.5;
  float giro = (1.0 - e) * 2.4;
  p = vec2(p.x * cos(giro) - p.y * sin(giro), p.x * sin(giro) + p.y * cos(giro)) + 0.5;
  vec2 pant = (p - u_cam.xy) * u_cam.z;
  gl_Position = vec4(pant.x / (u_res.x * 0.5), -pant.y / (u_res.y * 0.5), 0.0, 1.0);
  int k = int(tipo + 0.5);
  float alfa = 0.0; vec3 col = vec3(0.0);
  for (int j = 0; j < 8; j++) { if (j == k) { alfa = u_alfa[j]; col = u_col[j]; } }
  float zoom = clamp(sqrt(u_cam.z / u_base), 1.0, 7.0);
  gl_PointSize = (1.3 + 2.6 * tam) * zoom * u_dpr * (0.6 + 0.4 * e);
  v_color = vec4(col, alfa * u_foco * (0.35 + 0.4 * tam) * (0.4 + 0.6 * e));
}`;
const FRAG = `
precision mediump float;
varying vec4 v_color;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.0, d);
  gl_FragColor = vec4(v_color.rgb, v_color.a * a * a);
}`;

const hexRgb = (h: string) => [1, 3, 5].map((o) => parseInt(h.slice(o, o + 2), 16) / 255);
const facilEntradaSalida = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

type Camara = { x: number; y: number; s: number };

export class Galaxia {
  private gl: WebGLRenderingContext;
  private prog: WebGLProgram;
  private ctx: CanvasRenderingContext2D;
  private n: number;
  private pos: Float32Array;
  private tipo: Int8Array;
  private cam: Camara = { x: 0.5, y: 0.5, s: 1 };
  private base = 1;
  private ancho = 1;
  private alto = 1;
  private dpr = 1;
  private inicio = performance.now();
  private vuelo: { desde: Camara; hasta: Camara; t0: number; ms: number } | null = null;
  private alfaTipo = new Float32Array(8).fill(1);
  private alfaObjetivo = new Float32Array(8).fill(1);
  private foco = 1;
  private focoObjetivo = 1;
  private escena: Escena = ESCENA_VACIA;
  private escenaT0 = 0;
  private etiquetas: Etiqueta[] = [];
  private hover: number | null = null;
  private elegido: number | null = null;
  private rejilla: { celdas: Int32Array; inicio: Int32Array; lado: number };
  private raf = 0;
  private obs: ResizeObserver;
  private quitarEventos: () => void;
  onHover: (i: number | null, x: number, y: number) => void = () => {};
  onClick: (i: number | null) => void = () => {};

  constructor(
    private lienzo: HTMLCanvasElement,
    private capa: HTMLCanvasElement,
    datos: { pos: Float32Array; tipo: Int8Array; popularidad: ArrayLike<number> },
  ) {
    const gl = lienzo.getContext("webgl", { antialias: false, alpha: false, premultipliedAlpha: false });
    if (!gl) throw new Error("WebGL no disponible");
    this.gl = gl;
    this.ctx = capa.getContext("2d")!;
    this.n = datos.pos.length / 2;
    this.pos = datos.pos;
    this.tipo = datos.tipo;
    this.prog = this.programa();
    this.cargarBuffers(datos.popularidad);
    this.rejilla = this.construirRejilla(128);
    this.obs = new ResizeObserver(() => this.ajustar());
    this.obs.observe(lienzo.parentElement!);
    this.ajustar();
    this.cam = { x: 0.5, y: 0.5, s: this.base };
    this.quitarEventos = this.eventos();
    this.raf = requestAnimationFrame(this.cuadro);
  }

  destruir() {
    cancelAnimationFrame(this.raf);
    this.obs.disconnect();
    this.quitarEventos();
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  // --- configuración ------------------------------------------------------------------------
  private programa() {
    const gl = this.gl;
    const sombreador = (tipo: number, src: string) => {
      const s = gl.createShader(tipo)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sombreador(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sombreador(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "programa");
    gl.useProgram(p);
    const col = new Float32Array(24);
    COLORES_TIPO.forEach((h, i) => col.set(hexRgb(h), i * 3));
    gl.uniform3fv(gl.getUniformLocation(p, "u_col"), col);
    return p;
  }

  private cargarBuffers(popularidad: ArrayLike<number>) {
    const gl = this.gl;
    let max = 1;
    for (let i = 0; i < this.n; i++) max = Math.max(max, popularidad[i]);
    const lmax = Math.log1p(max);
    const ini = new Float32Array(this.n * 2);
    const info = new Float32Array(this.n * 2);
    for (let i = 0; i < this.n; i++) {
      // punto de partida: un disco pequeño en el centro (el mapa "se despliega" al cargar)
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 0.06;
      ini[i * 2] = 0.5 + Math.cos(a) * r;
      ini[i * 2 + 1] = 0.5 + Math.sin(a) * r;
      info[i * 2] = this.tipo[i] < 0 ? 7 : this.tipo[i];
      info[i * 2 + 1] = Math.log1p(popularidad[i]) / lmax;
    }
    const atributo = (nombre: string, datos: Float32Array) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, datos, gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(this.prog, nombre);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    };
    atributo("a_pos", this.pos);
    atributo("a_ini", ini);
    atributo("a_info", info);
  }

  private construirRejilla(lado: number) {
    const cuenta = new Int32Array(lado * lado + 1);
    const celda = (i: number) =>
      Math.min(lado - 1, Math.floor(this.pos[i * 2] * lado)) * lado + Math.min(lado - 1, Math.floor(this.pos[i * 2 + 1] * lado));
    for (let i = 0; i < this.n; i++) cuenta[celda(i) + 1]++;
    for (let c = 0; c < lado * lado; c++) cuenta[c + 1] += cuenta[c];
    const lleno = cuenta.slice();
    const celdas = new Int32Array(this.n);
    for (let i = 0; i < this.n; i++) celdas[lleno[celda(i)]++] = i;
    return { celdas, inicio: cuenta, lado };
  }

  private ajustar() {
    const caja = this.lienzo.parentElement!.getBoundingClientRect();
    const proporcion = this.cam.s / this.base;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.ancho = Math.max(1, caja.width);
    this.alto = Math.max(1, caja.height);
    for (const c of [this.lienzo, this.capa]) {
      c.width = Math.round(this.ancho * this.dpr);
      c.height = Math.round(this.alto * this.dpr);
    }
    this.base = Math.min(this.ancho, this.alto) * 0.9;
    this.cam.s = this.base * (Number.isFinite(proporcion) ? proporcion : 1);
  }

  // --- API pública --------------------------------------------------------------------------
  posicion(i: number): [number, number] {
    return [this.pos[i * 2], this.pos[i * 2 + 1]];
  }
  aPantalla(x: number, y: number): [number, number] {
    return [(x - this.cam.x) * this.cam.s + this.ancho / 2, (y - this.cam.y) * this.cam.s + this.alto / 2];
  }
  aMundo(px: number, py: number): [number, number] {
    return [(px - this.ancho / 2) / this.cam.s + this.cam.x, (py - this.alto / 2) / this.cam.s + this.cam.y];
  }

  tiposVisibles(visibles: boolean[]) {
    visibles.forEach((v, i) => (this.alfaObjetivo[i] = v ? 1 : 0.04));
  }
  ponerEscena(e: Escena | null) {
    this.escena = e ?? ESCENA_VACIA;
    this.escenaT0 = performance.now();
    this.focoObjetivo = e && (e.historial.length || e.destacados.length || e.coincidencias.length) ? 0.32 : 1;
  }
  ponerEtiquetas(e: Etiqueta[]) {
    this.etiquetas = e;
  }
  elegir(i: number | null) {
    this.elegido = i;
  }

  /** Vuela la cámara para encuadrar los productos dados (o todo el mapa si no hay). */
  encuadrar(indices: number[], ms = 1100, margen = 0.22) {
    let destino: Camara;
    if (!indices.length) destino = { x: 0.5, y: 0.5, s: this.base };
    else {
      const xs = indices.map((i) => this.pos[i * 2]).sort((a, b) => a - b);
      const ys = indices.map((i) => this.pos[i * 2 + 1]).sort((a, b) => a - b);
      const q = (v: number[], p: number) => v[Math.min(v.length - 1, Math.max(0, Math.round((v.length - 1) * p)))];
      const recorte = indices.length > 40 ? 0.05 : 0;
      const [x0, x1, y0, y1] = [q(xs, recorte), q(xs, 1 - recorte), q(ys, recorte), q(ys, 1 - recorte)];
      const w = Math.max(x1 - x0, 0.04) * (1 + margen * 2);
      const h = Math.max(y1 - y0, 0.04) * (1 + margen * 2);
      // el panel lateral tapa parte de la derecha en pantallas anchas: se compensa
      const util = this.ancho > 900 ? this.ancho - 380 : this.ancho;
      const s = Math.min(util / w, this.alto / h, this.base * 40);
      const desplaz = this.ancho > 900 ? 190 / s : 0;
      destino = { x: (x0 + x1) / 2 + desplaz, y: (y0 + y1) / 2, s };
    }
    this.vuelo = { desde: { ...this.cam }, hasta: destino, t0: performance.now(), ms };
  }
  zoom(factor: number) {
    const s = this.limitar(this.cam.s * factor);
    this.vuelo = { desde: { ...this.cam }, hasta: { ...this.cam, s }, t0: performance.now(), ms: 380 };
  }

  private limitar(s: number) {
    return Math.min(this.base * 160, Math.max(this.base * 0.7, s));
  }

  /** Producto más cercano a un punto de la pantalla (entre los tipos visibles). */
  cercano(px: number, py: number, radioPx = 9): number | null {
    const [wx, wy] = this.aMundo(px, py);
    const r = radioPx / this.cam.s;
    const { lado, celdas, inicio } = this.rejilla;
    const c0 = Math.max(0, Math.floor((wx - r) * lado));
    const c1 = Math.min(lado - 1, Math.floor((wx + r) * lado));
    const f0 = Math.max(0, Math.floor((wy - r) * lado));
    const f1 = Math.min(lado - 1, Math.floor((wy + r) * lado));
    let mejor: number | null = null;
    let dMejor = r * r;
    for (let c = c0; c <= c1; c++)
      for (let f = f0; f <= f1; f++) {
        const k = c * lado + f;
        for (let a = inicio[k]; a < inicio[k + 1]; a++) {
          const i = celdas[a];
          const t = this.tipo[i] < 0 ? 7 : this.tipo[i];
          if (this.alfaObjetivo[t] < 0.5) continue;
          const dx = this.pos[i * 2] - wx;
          const dy = this.pos[i * 2 + 1] - wy;
          const d = dx * dx + dy * dy;
          if (d < dMejor) {
            dMejor = d;
            mejor = i;
          }
        }
      }
    return mejor;
  }

  // --- interacción ----------------------------------------------------------------------------
  private eventos() {
    const el = this.capa;
    const punteros = new Map<number, { x: number; y: number }>();
    let arrastre = 0;
    let distanciaPinza = 0;
    const local = (e: PointerEvent | WheelEvent | MouseEvent) => {
      const r = el.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as [number, number];
    };
    const abajo = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
      arrastre = 0;
      this.vuelo = null;
      if (punteros.size === 2) {
        const [a, b] = [...punteros.values()];
        distanciaPinza = Math.hypot(a.x - b.x, a.y - b.y);
      }
    };
    const mover = (e: PointerEvent) => {
      const [px, py] = local(e);
      const previo = punteros.get(e.pointerId);
      if (!previo) {
        if (e.pointerType === "mouse") {
          this.hover = this.cercano(px, py);
          el.style.cursor = this.hover !== null ? "pointer" : "grab";
          this.onHover(this.hover, px, py);
        }
        return;
      }
      const dx = e.clientX - previo.x;
      const dy = e.clientY - previo.y;
      punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (punteros.size === 1) {
        arrastre += Math.abs(dx) + Math.abs(dy);
        this.cam.x -= dx / this.cam.s;
        this.cam.y -= dy / this.cam.s;
        el.style.cursor = "grabbing";
        if (arrastre > 4 && this.hover !== null) {
          this.hover = null;
          this.onHover(null, px, py);
        }
      } else if (punteros.size === 2) {
        arrastre += 10;
        const [a, b] = [...punteros.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const r = el.getBoundingClientRect();
        this.zoomEn((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, d / (distanciaPinza || d));
        distanciaPinza = d;
      }
    };
    const arriba = (e: PointerEvent) => {
      const estaba = punteros.has(e.pointerId);
      punteros.delete(e.pointerId);
      el.style.cursor = "grab";
      if (estaba && punteros.size === 0 && arrastre < 6) {
        const [px, py] = local(e);
        this.onClick(this.cercano(px, py, e.pointerType === "mouse" ? 9 : 18));
      }
    };
    const rueda = (e: WheelEvent) => {
      e.preventDefault();
      this.vuelo = null;
      const [px, py] = local(e);
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      this.zoomEn(px, py, Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0018)));
    };
    const salir = () => {
      if (this.hover !== null) {
        this.hover = null;
        this.onHover(null, 0, 0);
      }
    };
    const dobleClic = (e: MouseEvent) => {
      const [px, py] = local(e);
      const [wx, wy] = this.aMundo(px, py);
      const s = this.limitar(this.cam.s * 2.2);
      this.vuelo = {
        desde: { ...this.cam },
        hasta: { s, x: wx - (px - this.ancho / 2) / s, y: wy - (py - this.alto / 2) / s },
        t0: performance.now(),
        ms: 450,
      };
    };
    el.addEventListener("pointerdown", abajo);
    el.addEventListener("pointermove", mover);
    el.addEventListener("pointerup", arriba);
    el.addEventListener("pointercancel", arriba);
    el.addEventListener("pointerleave", salir);
    el.addEventListener("wheel", rueda, { passive: false });
    el.addEventListener("dblclick", dobleClic);
    return () => {
      el.removeEventListener("pointerdown", abajo);
      el.removeEventListener("pointermove", mover);
      el.removeEventListener("pointerup", arriba);
      el.removeEventListener("pointercancel", arriba);
      el.removeEventListener("pointerleave", salir);
      el.removeEventListener("wheel", rueda);
      el.removeEventListener("dblclick", dobleClic);
    };
  }

  private zoomEn(px: number, py: number, factor: number) {
    const [wx, wy] = this.aMundo(px, py);
    this.cam.s = this.limitar(this.cam.s * factor);
    this.cam.x = wx - (px - this.ancho / 2) / this.cam.s;
    this.cam.y = wy - (py - this.alto / 2) / this.cam.s;
  }

  // --- dibujo ------------------------------------------------------------------------------------
  private cuadro = (ahora: number) => {
    this.raf = requestAnimationFrame(this.cuadro);
    if (this.vuelo) {
      const v = this.vuelo;
      const t = Math.min(1, (ahora - v.t0) / v.ms);
      const e = facilEntradaSalida(t);
      const ls = Math.log(v.desde.s) + (Math.log(v.hasta.s) - Math.log(v.desde.s)) * e;
      this.cam = { x: v.desde.x + (v.hasta.x - v.desde.x) * e, y: v.desde.y + (v.hasta.y - v.desde.y) * e, s: Math.exp(ls) };
      if (t >= 1) this.vuelo = null;
    }
    const suave = 0.12;
    for (let i = 0; i < 8; i++) this.alfaTipo[i] += (this.alfaObjetivo[i] - this.alfaTipo[i]) * suave;
    this.foco += (this.focoObjetivo - this.foco) * suave;
    this.dibujarPuntos(ahora);
    this.dibujarCapa(ahora);
  };

  private dibujarPuntos(ahora: number) {
    const gl = this.gl;
    const p = this.prog;
    gl.viewport(0, 0, this.lienzo.width, this.lienzo.height);
    gl.clearColor(0.027, 0.035, 0.05, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.uniform3f(gl.getUniformLocation(p, "u_cam"), this.cam.x, this.cam.y, this.cam.s);
    gl.uniform2f(gl.getUniformLocation(p, "u_res"), this.ancho, this.alto);
    gl.uniform1f(gl.getUniformLocation(p, "u_dpr"), this.dpr);
    gl.uniform1f(gl.getUniformLocation(p, "u_base"), this.base);
    gl.uniform1f(gl.getUniformLocation(p, "u_t"), Math.min(1, (ahora - this.inicio) / 2200));
    gl.uniform1f(gl.getUniformLocation(p, "u_foco"), this.foco);
    gl.uniform1fv(gl.getUniformLocation(p, "u_alfa"), this.alfaTipo);
    gl.drawArrays(gl.POINTS, 0, this.n);
  }

  private dibujarCapa(ahora: number) {
    const c = this.ctx;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.ancho, this.alto);
    const intro = Math.min(1, (ahora - this.inicio) / 2200);
    if (intro < 1) return;
    const te = (ahora - this.escenaT0) / 1000;

    // etiquetas de regiones (se ocultan al acercarse mucho o al enfocar una escena)
    const zoom = this.cam.s / this.base;
    const alfaEtq = Math.max(0, Math.min(1, (3.2 - zoom) / 1.2)) * (0.35 + 0.65 * this.foco) * Math.min(1, (ahora - this.inicio - 2200) / 600);
    if (alfaEtq > 0.02) {
      c.font = "600 11px -apple-system, BlinkMacSystemFont, 'Inter Variable', sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      const ocupado: [number, number, number, number][] = [];
      for (const e of this.etiquetas) {
        const [x, y] = this.aPantalla(e.x, e.y);
        const w = c.measureText(e.texto).width + 16;
        const caja: [number, number, number, number] = [x - w / 2, y - 10, x + w / 2, y + 10];
        if (caja[2] < 0 || caja[0] > this.ancho || caja[3] < 0 || caja[1] > this.alto) continue;
        if (ocupado.some((o) => !(caja[2] < o[0] || caja[0] > o[2] || caja[3] < o[1] || caja[1] > o[3]))) continue;
        ocupado.push(caja);
        c.globalAlpha = alfaEtq * 0.85;
        c.fillStyle = "rgba(7,9,12,0.55)";
        c.beginPath();
        c.roundRect(caja[0], caja[1], w, 20, 10);
        c.fill();
        c.fillStyle = e.color;
        c.fillText(e.texto, x, y + 0.5);
      }
      c.globalAlpha = 1;
    }

    const esc = this.escena;
    // coincidencias de búsqueda
    if (esc.coincidencias.length) {
      c.fillStyle = "rgba(255,255,255,0.9)";
      const r = Math.min(2.6, 1.2 + zoom * 0.25);
      const aparece = Math.min(1, te / 0.5);
      c.globalAlpha = aparece;
      for (const i of esc.coincidencias) {
        const [x, y] = this.aPantalla(this.pos[i * 2], this.pos[i * 2 + 1]);
        if (x < -4 || y < -4 || x > this.ancho + 4 || y > this.alto + 4) continue;
        c.fillRect(x - r / 2, y - r / 2, r, r);
      }
      c.globalAlpha = 1;
    }

    // arcos: origen → recomendación, se dibujan progresivamente
    for (const a of esc.arcos) {
      const avance = Math.max(0, Math.min(1, (te - a.retraso) / 0.9));
      if (avance <= 0) continue;
      const [x0, y0] = typeof a.desde === "number" ? this.aPantalla(...this.posicion(a.desde)) : this.aPantalla(...a.desde);
      const [x1, y1] = this.aPantalla(...this.posicion(a.hasta));
      const mx = (x0 + x1) / 2;
      const my = (y0 + y1) / 2;
      const d = Math.hypot(x1 - x0, y1 - y0);
      const cx = mx - ((y1 - y0) / (d || 1)) * d * 0.22;
      const cy = my + ((x1 - x0) / (d || 1)) * d * 0.22;
      const e = 1 - Math.pow(1 - avance, 3);
      c.beginPath();
      const pasos = 28;
      for (let k = 0; k <= pasos * e; k++) {
        const t = k / pasos;
        const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1;
        const y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1;
        if (k === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.strokeStyle = a.color;
      c.globalAlpha = 0.75;
      c.lineWidth = 1.4;
      c.stroke();
      // partícula viajando por el arco
      const tp = ((te * 0.45 + a.retraso) % 1) * e;
      const px = (1 - tp) * (1 - tp) * x0 + 2 * (1 - tp) * tp * cx + tp * tp * x1;
      const py = (1 - tp) * (1 - tp) * y0 + 2 * (1 - tp) * tp * cy + tp * tp * y1;
      c.globalAlpha = 0.9 * e;
      c.fillStyle = a.color;
      c.beginPath();
      c.arc(px, py, 1.8, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = 1;
    }

    // historial (anillos cálidos)
    for (const i of esc.historial) {
      const [x, y] = this.aPantalla(this.pos[i * 2], this.pos[i * 2 + 1]);
      this.punto(c, x, y, 3.2, "#F2C6A0", Math.min(1, te / 0.4));
    }
    // destacados (recomendaciones o selección)
    for (const d of esc.destacados) {
      const avance = Math.max(0, Math.min(1, (te - d.retraso) / 0.5));
      if (avance <= 0) continue;
      const [x, y] = this.aPantalla(this.pos[d.i * 2], this.pos[d.i * 2 + 1]);
      const pulso = 1 + 0.25 * Math.sin(te * 3 + d.retraso * 5);
      c.globalAlpha = 0.25 * avance;
      c.fillStyle = d.color;
      c.beginPath();
      c.arc(x, y, 11 * pulso * avance, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = 1;
      this.punto(c, x, y, 4.2 * (0.6 + 0.4 * avance), d.color, avance);
    }
    // elegido y cursor
    if (this.elegido !== null) this.anillo(c, this.elegido, "#ffffff", 9 + 2 * Math.sin(ahora / 260));
    if (this.hover !== null) this.anillo(c, this.hover, "rgba(255,255,255,0.85)", 7);
  }

  private punto(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alfa: number) {
    if (x < -20 || y < -20 || x > this.ancho + 20 || y > this.alto + 20) return;
    c.globalAlpha = alfa;
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 1.2;
    c.strokeStyle = "rgba(7,9,12,0.9)";
    c.stroke();
    c.globalAlpha = 1;
  }

  private anillo(c: CanvasRenderingContext2D, i: number, color: string, r: number) {
    const [x, y] = this.aPantalla(this.pos[i * 2], this.pos[i * 2 + 1]);
    c.strokeStyle = color;
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, 2.2, 0, Math.PI * 2);
    c.fill();
  }
}
