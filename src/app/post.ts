import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect, SMAAEffect, ToneMappingEffect, ToneMappingMode, SMAAPreset } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';

export type Quality = 'high' | 'low';

/**
 * Post-processing chain: render -> N8AO ambient occlusion (perspective cameras only) -> bloom on bright emissives
 * -> SMAA -> ACES tone mapping. 'low' = half-res AO, fewer AO samples, lighter bloom (phones).
 */
export class Post {
  readonly composer: EffectComposer;
  private rp: RenderPass;
  private ao: any;
  private bloom: BloomEffect;
  private fx: EffectPass;
  private cam: THREE.Camera;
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
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    this.fx = new EffectPass(cam, this.bloom, new SMAAEffect({ preset: quality === 'high' ? SMAAPreset.HIGH : SMAAPreset.LOW }), tone);
    this.composer.addPass(this.rp);
    this.composer.addPass(this.ao);
    this.composer.addPass(this.fx);
  }

  setQuality(q: Quality) {
    this.quality = q;
    Object.assign(this.ao.configuration, { aoSamples: q === 'high' ? 16 : 8, denoiseSamples: q === 'high' ? 8 : 4, halfRes: q !== 'high' });
    this.bloom.intensity = q === 'high' ? 0.9 : 0.6;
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
    if (!this.enabled) { this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.render(this.scene, cam); this.renderer.toneMapping = THREE.NoToneMapping; return; }
    this.use(cam);
    this.ao.enabled = (cam as THREE.PerspectiveCamera).isPerspectiveCamera === true;
    this.composer.render(dt);
  }
}
