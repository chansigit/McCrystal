// Getting the shaders ready. The browser builds a shader when it is first drawn with, and everything
// stands still until that is done: seconds, for the ground and the water, the first time after an
// update. So they are built while the player is still at the login screen: first handed over without asking
// for the result, which leaves the building to other threads, and then drawn with once, out of sight.
import { Container, RenderTexture, Sprite, Texture } from "pixi.js";

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/// <summary>Has programs built in the background; done when they are.</summary>
async function build(gl, programs) {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  if (!parallel) return () => {};
  const built = programs.map(({ vertex, fragment }) => {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader);
      gl.attachShader(program, shader); gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    return program;
  });
  for (let tries = 0; tries < 400 && !gl.isContextLost(); tries++) {
    if (built.every((program) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))) break;
    await pause(50);
  }
  return () => built.forEach((program) => gl.deleteProgram(program));
}

/// <summary>Readies filters (each with the filters it uses itself) and meshes.</summary>
export async function warm(renderer, filters, meshes) {
  if (!renderer.gl) return;
  const programs = new Set([...filters.flatMap(({ filter, parts }) => [filter, ...parts]).map((filter) => filter.glProgram),
    ...meshes.map((mesh) => mesh.shader.glProgram)]);
  const release = await build(renderer.gl, [...programs]);
  const target = RenderTexture.create({ width: 32, height: 32 });
  const draw = async (thing) => {
    const container = new Container();
    container.addChild(thing);
    renderer.render({ container, target });
    container.removeChild(thing);
    container.destroy();
    await pause(30);
  };
  for (const { filter } of filters) {
    const sprite = new Sprite(Texture.WHITE);
    sprite.setSize(32, 32);
    sprite.filters = [filter];
    await draw(sprite);
    sprite.filters = [];
    sprite.destroy();
  }
  for (const mesh of meshes) await draw(mesh);
  target.destroy(true);
  release();
}
