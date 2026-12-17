import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect, SMAAEffect, ToneMappingEffect, ToneMappingMode, SMAAPreset, Effect } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';

export type Quality = 'high' | 'low';

/** Camera white balance: per-channel gain in scene-linear light, before tone mapping (as Blender's view white balance). */
class WhiteBalance extends Effect {
  constructor() {
    super('WhiteBalance', `uniform vec3 gain;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) { outputColor = vec4(inputColor.rgb * gain, inputColor.a); }`,
    { uniforms: new Map([['gain', new THREE.Uniform(new THREE.Vector3(1, 1, 1))]]) });
  }
  get gain() { return this.uniforms.get('gain')!.value as THREE.Vector3; }
}

/**
 * Post-processing chain: render -> N8AO ambient occlusion (perspective cameras only) -> bloom on bright emissives
 * -> white balance -> SMAA -> AgX tone mapping (same view transform as the Blender renders, data/render-settings.json). 'low' = half-res AO, fewer AO samples, lighter bloom (phones).
 */
export class Post {
  readonly composer: EffectComposer;
  private rp: RenderPass;
  private ao: any;
  private bloom: BloomEffect;
  private fx: EffectPass;
  private cam: THREE.Camera;
  readonly wb = new WhiteBalance();
  private baked = false;
  enabled = true;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, cam: THREE.Camera, public quality: Quality) {
    this.cam = cam;
    renderer.toneMapping = THREE.NoToneMapping; // tone mapping happens in the effect pass
    this.composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
    this.rp = new RenderPass(scene, cam);
    this.ao = new N8AOPostPass(scene, cam as THREE.PerspectiveCamera, 1, 1);
    Object.assign(this.ao.configuration, {
      aoRadius: 0.6, distanceFalloff: 0.5, intensity: 2.2, color: new THREE.Color('#1c1410'),
      aoSamples: quality === 'high' ? 16 : 8, denoiseSamples: quality === 'high' ? 8 : 4, denoiseRadius: 10,
      halfRes: quality !== 'high', gammaCorrection: false,
    });
    this.bloom = new BloomEffect({ luminanceThreshold: 2.2, luminanceSmoothing: 0.4, intensity: quality === 'high' ? 0.9 : 0.6, mipmapBlur: true, radius: 0.6 });
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
    this.fx = new EffectPass(cam, this.wb, this.bloom, new SMAAEffect({ preset: quality === 'high' ? SMAAPreset.HIGH : SMAAPreset.LOW }), tone);
    this.composer.addPass(this.rp);
    this.composer.addPass(this.ao);
    this.composer.addPass(this.fx);
  }

  setQuality(q: Quality) {
    this.quality = q;
    Object.assign(this.ao.configuration, { aoSamples: q === 'high' ? 16 : 8, denoiseSamples: q === 'high' ? 8 : 4, halfRes: q !== 'high' });
    this.bloom.intensity = q === 'high' ? 0.9 : 0.6;
  }

  /** Baked light carries its own occlusion: screen-space AO only adds contact shadow (gizmo note: never apply AO twice). */
  get isBaked() { return this.baked; }
  setBaked(on: boolean) {
    this.baked = on;
    Object.assign(this.ao.configuration, on ? { aoRadius: 0.35, intensity: 1.1 } : { aoRadius: 0.6, intensity: 2.2 });
  }

  private use(cam: THREE.Camera) {
    if (cam === this.cam) return;
    this.cam = cam;
    this.composer.setMainCamera(cam);
    (this.ao as any).camera = cam;
  }

  setSize(w: number, h: number) { this.composer.setSize(w, h, false); }

  /** Render one frame; AO only for perspective views (walk / eye renders), plan and iso stay crisp. */
  render(cam: THREE.Camera, dt = 0) {
    // bloom runs on scene-linear light before exposure: keep its threshold at the same *displayed* brightness
    this.bloom.luminanceMaterial.threshold = (this.isBaked ? 6 : 2.2) / Math.max(1e-4, this.renderer.toneMappingExposure);
    if (!this.enabled) { this.renderer.toneMapping = THREE.AgXToneMapping; this.renderer.render(this.scene, cam); this.renderer.toneMapping = THREE.NoToneMapping; return; }
    this.use(cam);
    this.ao.enabled = (cam as THREE.PerspectiveCamera).isPerspectiveCamera === true;
    this.composer.render(dt);
  }
}
