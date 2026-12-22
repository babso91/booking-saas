// The WebGL 2 kit every universe is written with: programs whose uniforms are
// set by name, textures, half-float targets, and the shared GLSL.

export const GLSL = /* glsl */ `
float hash(vec2 p){ p=fract(p*vec2(234.34,435.345)); p+=dot(p,p+34.23); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
vec3 lin(vec3 c){ return pow(max(c,0.),vec3(2.2)); }
vec3 srgb(vec3 c){ return pow(clamp(c,0.,1.),vec3(1./2.2)); }
/** Keeps the palette exact up to .8, then rolls highlights off instead of clipping. */
vec3 shoulder(vec3 c){ vec3 o=max(c-.8,0.); return min(c,.8)+.2*(1.-exp(-o*2.2)); }
float box(vec2 p, vec2 c, vec2 s, float soft){ vec2 d=abs(p-c)-s; return 1.-smoothstep(-soft,soft,max(d.x,d.y)); }
/** A photo studio: a wide softbox above, a strip on the side, a low bounce. y is up. */
float studio(vec3 r){
  vec2 p=r.xy/(1.25+r.z);
  return 1.5*box(p,vec2(-.18,.62),vec2(.42,.16),.05)+.95*box(p,vec2(.74,.05),vec2(.07,.5),.05)+.85*box(p,vec2(-.52,-.08),vec2(.055,.62),.05)+.22*smoothstep(-.2,-1.,r.y);
}
`;

const HEAD =
  "#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D;\n";

export function makeKit(canvas) {
  const gl = canvas.getContext("webgl2", {
    antialias: true,
    alpha: true,
    premultipliedAlpha: true,
    powerPreference: "high-performance",
  });
  if (!gl) return null;
  const floats =
    gl.getExtension("EXT_color_buffer_float") ||
    gl.getExtension("EXT_color_buffer_half_float");
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const made = [];

  const shader = (type, source) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, HEAD + source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      const log = gl.getShaderInfoLog(s);
      throw new Error(
        log +
          "\n" +
          (HEAD + source).split("\n")[(/0:(\d+)/.exec(log)?.[1] || 1) - 1],
      );
    }
    return s;
  };

  /** `feedback`: what the vertex shader writes back into a buffer, for a swarm that moves itself. */
  function program(vertex, fragment, feedback) {
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, vertex));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fragment));
    if (feedback)
      gl.transformFeedbackVaryings(p, feedback, gl.INTERLEAVED_ATTRIBS);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(gl.getProgramInfoLog(p));
    const uniforms = {};
    let unit = 0;
    for (
      let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
      i < n;
      i++
    ) {
      const { name, type, size } = gl.getActiveUniform(p, i),
        key = name.replace("[0]", "");
      uniforms[key] = {
        at: gl.getUniformLocation(p, name),
        type,
        unit: type === gl.SAMPLER_2D ? (unit += size) - size : 0,
        size,
      };
    }
    made.push(() => gl.deleteProgram(p));
    return {
      /** Sets uniforms by name; textures find their own unit. Names the shader dropped are ignored. */
      use(values) {
        gl.useProgram(p);
        for (const key in values) {
          const u = uniforms[key],
            v = values[key];
          if (!u) continue;
          if (u.type === gl.SAMPLER_2D) {
            const list = Array.isArray(v) ? v : [v];
            list.forEach((tex, i) => {
              gl.activeTexture(gl.TEXTURE0 + u.unit + i);
              gl.bindTexture(gl.TEXTURE_2D, tex);
            });
            gl.uniform1iv(
              u.at,
              list.map((_, i) => u.unit + i),
            );
          } else if (u.type === gl.FLOAT)
            gl.uniform1fv(u.at, typeof v === "number" ? [v] : v);
          else if (u.type === gl.FLOAT_VEC2) gl.uniform2fv(u.at, v);
          else if (u.type === gl.FLOAT_VEC3) gl.uniform3fv(u.at, v);
          else if (u.type === gl.FLOAT_VEC4) gl.uniform4fv(u.at, v);
          else if (u.type === gl.FLOAT_MAT3)
            gl.uniformMatrix3fv(u.at, false, v);
          else gl.uniform1i(u.at, v);
        }
        return this;
      },
    };
  }

  const blank = gl.createVertexArray();
  made.push(() => gl.deleteVertexArray(blank));

  function texture({ mips = false, repeat = false } = {}) {
    const t = gl.createTexture(),
      wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array(4),
    );
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    made.push(() => gl.deleteTexture(t));
    return t;
  }

  return {
    gl,
    program,
    texture,
    floats: Boolean(floats),
    /** A canvas or an image into a texture. */
    fill(t, source, mips = false) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        source,
      );
      if (mips) gl.generateMipmap(gl.TEXTURE_2D);
      return t;
    },
    /** Float data (4 channels) into a half-float texture. */
    data(t, w, h, array) {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA16F,
        w,
        h,
        0,
        gl.RGBA,
        gl.FLOAT,
        array,
      );
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      return t;
    },
    /** A half-float target to simulate in; null when the phone cannot. */
    target(w, h) {
      if (!floats) return null;
      const t = texture(),
        f = gl.createFramebuffer();
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA16F,
        w,
        h,
        0,
        gl.RGBA,
        gl.HALF_FLOAT,
        null,
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        t,
        0,
      );
      const ok =
        gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.clearColor(0, 0, 0, 0);
      if (ok) gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      made.push(() => gl.deleteFramebuffer(f));
      return ok ? { t, f, w, h } : null;
    },
    /** A mesh from named attributes: { name location, size, data, each (instanced) }. */
    mesh(attributes, index) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      attributes.forEach(({ size, data, each }, at) => {
        const b = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
        if (each) gl.vertexAttribDivisor(at, 1);
        made.push(() => gl.deleteBuffer(b));
      });
      const i = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      made.push(() => {
        gl.deleteVertexArray(vao);
        gl.deleteBuffer(i);
      });
      return (count = 1) => {
        gl.bindVertexArray(vao);
        gl.drawElementsInstanced(
          gl.TRIANGLES,
          index.length,
          gl.UNSIGNED_SHORT,
          0,
          count,
        );
      };
    },
    /** A grid of (n+1)×(m+1) points in 0..1, as mesh data. */
    grid(n, m) {
      const points = new Float32Array((n + 1) * (m + 1) * 2),
        index = new Uint16Array(n * m * 6);
      for (let y = 0, i = 0; y <= m; y++)
        for (let x = 0; x <= n; x++) {
          points[i++] = x / n;
          points[i++] = y / m;
        }
      for (let y = 0, i = 0; y < m; y++)
        for (let x = 0; x < n; x++) {
          const a = y * (n + 1) + x,
            b = a + n + 1;
          index.set([a, b, a + 1, a + 1, b, b + 1], i);
          i += 6;
        }
      return { points, index };
    },
    /** Draws 4 corners made in the vertex shader from gl_VertexID. */
    quad() {
      gl.bindVertexArray(blank);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    free() {
      made.splice(0).forEach((f) => f());
    },
  };
}

export const FULL = `out vec2 uv; void main(){ vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1); uv=p; gl_Position=vec4(p*2.-1.,0,1); }`;
export const rgb = (hex) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** Linear light, as the shaders compute in. */
export const light = (hex) => rgb(hex).map((c) => c ** 2.2);
