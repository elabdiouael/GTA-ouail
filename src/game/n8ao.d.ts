declare module 'n8ao' {
  import type { Camera, Color, Scene } from 'three';
  import { Pass as PostPass } from 'postprocessing';
  /** the same effect as a pass for pmndrs/postprocessing */
  export class N8AOPostPass extends PostPass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    configuration: { aoRadius: number; distanceFalloff: number; intensity: number; color: Color; gammaCorrection: boolean; halfRes: boolean; aoSamples: number; denoiseSamples: number; denoiseRadius: number; screenSpaceRadius: boolean };
    setQualityMode(mode: 'Performance' | 'Low' | 'Medium' | 'High' | 'Ultra'): void;
  }
}
