/**
 * What happens to the picture after the city is drawn (pmndrs/postprocessing: all effects share as few passes as possible).
 * high: ambient occlusion, bloom, speed blur, lens, SMAA. medium: the same without ambient occlusion. Weaker classes draw straight to the canvas with MSAA.
 */
import * as THREE from 'three';
import { BlendFunction, BloomEffect, DepthOfFieldEffect, EdgeDetectionMode, Effect, EffectComposer, EffectPass, RenderPass, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import type { Quality } from './quality';
import type { GraphicsSettings } from './types';

/** Streaks towards the edge of the picture at speed, and the slight darkening of a real lens. */
class LensEffect extends Effect {
  constructor() {
    super('LensEffect', /* glsl */ `
      uniform float uBlur;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec2 dir = uv - 0.5; float dist = length(dir); vec3 c = inputColor.rgb;
        if (uBlur > 0.001) {
          vec2 s = dir * uBlur * dist * 0.045;
          c = c * 0.36 + texture2D(inputBuffer, uv - s).rgb * 0.24 + texture2D(inputBuffer, uv - s * 2.0).rgb * 0.18 + texture2D(inputBuffer, uv - s * 3.0).rgb * 0.13 + texture2D(inputBuffer, uv - s * 4.0).rgb * 0.09;
        }
        outputColor = vec4(c * (1.0 - smoothstep(0.45, 1.08, dist) * 0.22), inputColor.a);
      }`, { blendFunction: BlendFunction.NORMAL, uniforms: new Map([['uBlur', new THREE.Uniform(0)]]) });
  }
  set blur(v: number) { this.uniforms.get('uBlur')!.value = v; }
}

export class PostPipeline {
  private composer: EffectComposer;
  private lens = new LensEffect();
  private bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.7, luminanceSmoothing: 0.4, intensity: 0.55, radius: 0.62 });
  private blur: EffectPass | null = null;
  private dof: DepthOfFieldEffect | null = null;

  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, private camera: THREE.PerspectiveCamera, q: Quality, w: number, h: number) {
    this.composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
    this.composer.addPass(new RenderPass(scene, camera));
    if (q.ao) {
      // grounds every wall, kerb, shoe and tyre
      const ao = new N8AOPostPass(scene, camera, w, h);
      ao.setQualityMode('Medium'); Object.assign(ao.configuration, { aoRadius: 1.6, distanceFalloff: 0.8, intensity: 3.2, gammaCorrection: false, halfRes: true });
      this.composer.addPass(ao);
    }
    this.composer.addPass(new EffectPass(camera, this.lens, this.bloom, new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })));
    // edges are searched in the finished picture, so this needs a pass of its own
    this.composer.addPass(new EffectPass(camera, new SMAAEffect({ preset: q.ao ? SMAAPreset.HIGH : SMAAPreset.MEDIUM, edgeDetectionMode: EdgeDetectionMode.COLOR })));
    this.composer.setSize(w, h, false);
  }

  apply(g: GraphicsSettings) { this.bloom.blendMode.opacity.value = g.bloom ? 1 : 0; }

  render(g: GraphicsSettings, speed: number, focus: number) {
    this.lens.blur = g.motionBlur ? speed * 0.52 : 0;
    if (g.dof && !this.blur) { this.dof = new DepthOfFieldEffect(this.camera, { worldFocusDistance: focus, worldFocusRange: 26, bokehScale: 2, resolutionScale: 0.5 }); this.composer.addPass(this.blur = new EffectPass(this.camera, this.dof), 1); }
    if (this.blur) { this.blur.enabled = g.dof; this.dof!.cocMaterial.focusDistance = focus; }
    this.composer.render();
  }

  /** after the canvas or its pixel ratio changed */
  resize(w: number, h: number) { this.composer.setSize(w, h, false); }
  dispose() { this.composer.dispose(); this.renderer.setRenderTarget(null); }
}
