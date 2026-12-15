import * as THREE from 'three';
import { WebGLPathTracer, GradientEquirectTexture } from 'three-gpu-pathtracer';

/**
 * Photoreal mode (PROMPT-2 phase E): three-gpu-pathtracer accumulates samples while the camera is still,
 * giving bounce light, soft shadows and window light. Moving the camera shows the realtime view again.
 * The scene (with the current furniture layout) is rebuilt every time the mode is switched on.
 */
export class PathTrace {
  private pt: WebGLPathTracer;
  private sky = new GradientEquirectTexture();
  active = false;
  building = false;
  private lastCam = new THREE.Matrix4();
  private stillFor = 0;
  private envBackup: THREE.Texture | null = null;
  private expBackup = 1;
  exposure = 1.6;
  private bgBackup: THREE.Color | THREE.Texture | null = null;
  onProgress: (p: number) => void = () => {};

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene) {
    this.pt = new WebGLPathTracer(renderer);
    this.pt.bounces = 5;
    this.pt.transmissiveBounces = 6;
    this.pt.filterGlossyFactor = 0.5;
    this.pt.minSamples = 1;
    this.pt.renderDelay = 0;
    this.pt.fadeDuration = 300;
    this.pt.dynamicLowRes = true;
    this.pt.lowResScale = 0.25;
    this.pt.renderScale = Math.min(1, 1.5 / Math.min(2, devicePixelRatio));
    this.pt.tiles.set(2, 2);
  }

  get samples() { return this.pt.samples; }

  /** Sky dome from the current time of day (the path tracer has no HemisphereLight). */
  private setSky(top: THREE.Color, bottom: THREE.Color, intensity: number) {
    this.sky.topColor.copy(top).multiplyScalar(intensity);
    this.sky.bottomColor.copy(bottom).multiplyScalar(intensity * 0.6);
    this.sky.update();
  }

  async start(cam: THREE.Camera, sky: { top: THREE.Color; bottom: THREE.Color; day: number }) {
    if (this.building) return;
    this.building = true;
    this.envBackup = this.scene.environment;
    this.bgBackup = this.scene.background as THREE.Color;
    this.setSky(sky.top, sky.bottom, 0.2 + 5 * sky.day); // outdoor sky is many times brighter than the room
    this.scene.environment = this.sky;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.expBackup = this.renderer.toneMappingExposure;
    this.onProgress(0);
    await new Promise((r) => setTimeout(r, 30)); // let the status line paint before the synchronous BVH build
    this.pt.setScene(this.scene, cam);
    this.lastCam.copy(cam.matrixWorld);
    this.active = true; this.building = false; this.stillFor = 0;
  }

  stop() {
    this.active = false;
    if (this.envBackup) this.scene.environment = this.envBackup;
    if (this.bgBackup) this.scene.background = this.bgBackup;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.toneMappingExposure = this.expBackup;
    this.pt.reset();
  }

  /** Returns true when the path tracer drew this frame; false = caller renders the realtime view. */
  render(cam: THREE.Camera, dt: number) {
    if (!this.active) return false;
    if (!cam.matrixWorld.equals(this.lastCam)) {
      this.lastCam.copy(cam.matrixWorld); this.stillFor = 0; return false;
    }
    this.stillFor += dt;
    if (this.stillFor < 0.3) return false;
    if (this.stillFor - dt < 0.3) { this.pt.setCamera(cam); this.pt.updateCamera(); }
    const e = this.renderer.toneMappingExposure;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = this.exposure;
    this.pt.renderSample();
    this.renderer.toneMapping = THREE.NoToneMapping; this.renderer.toneMappingExposure = e;
    return true;
  }

  /** Lights moved (time of day / pool): refresh without rebuilding geometry. */
  refreshLights() { if (this.active) { this.pt.updateLights(); this.pt.reset(); } }
}
