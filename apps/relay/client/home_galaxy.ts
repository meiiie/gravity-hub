/**
 * Rotate only the galaxy's elliptical sky plane, not the photograph itself.
 * The soft boundary leaves the horizon, cat and foreground exactly untouched.
 * One reusable WebGL context; unsupported/lost contexts retain the static image.
 */
export function createGalaxyScene(image: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false });
  if (!gl) return undefined;

  const vertex = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vertex, `
    attribute vec2 position;
    varying vec2 uv;
    void main() {
      uv = position * 0.5 + 0.5;
      gl_Position = vec4(position, 0.0, 1.0);
    }
  `);
  gl.compileShader(vertex);
  const fragment = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(fragment, `
    precision mediump float;
    uniform sampler2D landscape;
    uniform sampler2D sky;
    uniform float turn;
    varying vec2 uv;
    void main() {
      vec4 still = texture2D(landscape, uv);
      vec2 center = vec2(0.51, 0.75);
      vec2 plane = uv - center;
      plane.y -= 0.12 * plane.x;
      vec2 axes = vec2(0.52, 0.14);
      vec2 orbit = plane / axes;
      float radius = length(orbit);
      float mask = 1.0 - smoothstep(0.8, 1.0, radius);
      float c = cos(turn);
      float s = sin(turn);
      vec2 source = mat2(c, -s, s, c) * orbit * axes;
      source.y += 0.12 * source.x;
      vec2 sampleUv = clamp(center + source, vec2(0.0, 0.59), vec2(1.0));
      // Remove the baked-in arm before adding the rotating light field.
      // Blending two full photographs would leave detached static crescents.
      vec3 light = max(texture2D(landscape, sampleUv).rgb - texture2D(sky, sampleUv).rgb, vec3(0.0));
      vec3 moving = texture2D(sky, uv).rgb + light * mask;
      // No movement at/below the mountain line. Preserve stars at the sky's top.
      float skyMask = smoothstep(0.59, 0.63, uv.y) * (1.0 - smoothstep(0.90, 0.97, uv.y));
      gl_FragColor = mix(still, vec4(moving, 1.0), skyMask);
    }
  `);
  gl.compileShader(fragment);
  const program = gl.createProgram()!;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    return undefined;
  }
  gl.useProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  const buffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  const turnUniform = gl.getUniformLocation(program, 'turn');
  gl.uniform1i(gl.getUniformLocation(program, 'landscape'), 0);
  const skyTexture = gl.createTexture()!;
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, skyTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.uniform1i(gl.getUniformLocation(program, 'sky'), 1);
  const skyImage = new Image();
  canvas.className = 'galaxy-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  image.after(canvas);

  let ready = false;
  let active = false;
  let angle = 0;
  let lastFrame = 0;
  function draw() {
    if (!ready || !active || gl!.isContextLost()) return;
    gl!.uniform1f(turnUniform, angle);
    gl!.drawArrays(gl!.TRIANGLES, 0, 6);
    canvas.classList.add('is-ready');
  }
  function load() {
    if (ready || gl!.isContextLost() || !image.complete || !image.naturalWidth || !skyImage.complete || !skyImage.naturalWidth) return;
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, texture);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGB, gl!.RGB, gl!.UNSIGNED_BYTE, image);
    gl!.activeTexture(gl!.TEXTURE1);
    gl!.bindTexture(gl!.TEXTURE_2D, skyTexture);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGB, gl!.RGB, gl!.UNSIGNED_BYTE, skyImage);
    ready = true;
    draw();
  }
  canvas.addEventListener('webglcontextlost', () => {
    ready = false;
    canvas.classList.remove('is-ready');
  });
  image.addEventListener('load', load, { once: true });
  skyImage.addEventListener('load', load, { once: true });
  skyImage.src = '/home-assets/neko-sky-base.webp';
  load();

  return {
    show() { active = true; draw(); },
    hide() { active = false; },
    getTurn() { return angle; },
    setTurn(value: number) {
      angle = value;
      const now = performance.now();
      // Keep the full-photo shader at <=30fps without changing GSAP's global ticker.
      if (now - lastFrame >= 1000 / 30) { lastFrame = now; draw(); }
    },
  };
}
