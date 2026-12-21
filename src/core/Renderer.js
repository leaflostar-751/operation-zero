import * as THREE from 'three';

/**
 * OZ-032: the LOW tier (phones and 4 GB laptops, i.e. the main target) renders straight to the canvas with no post-processing, so it
 * never got the colour grade and looked washed out (GOKU audit: contrast 34-44 at 7 of 8 markers). Three.js lets the tone-mapping
 * step itself be replaced, so the grade (ACES + a gentle S-curve in gamma space + saturation + split tone; unlike a linear contrast it never crushes shadows to pure black) runs inside the normal material shaders: zero extra
 * passes, zero extra draw calls. Tiers with post-processing keep plain ACES because the Cinema pass already grades them.
 */
const GRADED_TONEMAP = `vec3 CustomToneMapping( vec3 color ) {
	vec3 c = ACESFilmicToneMapping( color );
	float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	c = mix( vec3( l ), c, 1.10 );
	vec3 g = pow( max( c, vec3( 0.0001 ) ), vec3( 0.4545 ) );
	g = mix( g, g * g * ( 3.0 - 2.0 * g ), mix( vec3( 0.50 ), vec3( 0.74 ), smoothstep( 0.25, 0.6, g ) ) );   // S strength 0.55 -> 0.74 in the mids and highs only (G-13), the darks keep a gentle 0.50 so night and storm stay playable
	c = pow( g, vec3( 2.2 ) );
	c *= mix( vec3( 0.96, 0.99, 1.04 ), vec3( 1.03, 1.0, 0.96 ), smoothstep( 0.05, 0.7, l ) );
	return clamp( c, 0.0, 1.0 );
}`;
const TM_NEEDLE = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
export const GRADE_PATCHED = THREE.ShaderChunk.tonemapping_pars_fragment.includes(TM_NEEDLE);
if (GRADE_PATCHED) THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(TM_NEEDLE, GRADED_TONEMAP);
const toneMappingFor = (tier) => (tier.postProcessing || !GRADE_PATCHED ? THREE.ACESFilmicToneMapping : THREE.CustomToneMapping);

export class Renderer {
  constructor(container, initialTierConfig) {
    this.container = container;
    this.currentTier = initialTierConfig;

    this.instance = new THREE.WebGLRenderer({
      powerPreference: 'high-performance',
      antialias: initialTierConfig.name !== 'LOW',
      stencil: false,
      depth: true
    });

    // Post-processing renders several passes per frame; we reset the stats
    // manually once per frame so the F3 draw-call counter shows the real total.
    this.instance.info.autoReset = false;

    this.instance.outputColorSpace = THREE.SRGBColorSpace;
    this.instance.toneMapping = toneMappingFor(initialTierConfig);
    this.instance.toneMappingExposure = 1.05;

    this.instance.shadowMap.enabled = initialTierConfig.shadowsEnabled;
    this.instance.shadowMap.type = THREE.PCFSoftShadowMap;

    this.container.appendChild(this.instance.domElement);
    this.applyResize();
  }

  applyTier(tierConfig) {
    this.currentTier = tierConfig;
    this.instance.toneMapping = toneMappingFor(tierConfig);
    this.instance.shadowMap.enabled = tierConfig.shadowsEnabled;
    this.instance.shadowMap.needsUpdate = true;
    this.applyResize();
  }

  applyResize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const basePixelRatio = Math.min(window.devicePixelRatio || 1, this.currentTier.maxPixelRatio);
    const effectiveRatio = Math.max(0.5, basePixelRatio * this.currentTier.resolutionScale);

    this.instance.setPixelRatio(effectiveRatio);
    this.instance.setSize(width, height);
  }

  getMaxAnisotropy() {
    const hwMax = this.instance.capabilities.getMaxAnisotropy();
    return Math.min(hwMax, this.currentTier.maxAnisotropy);
  }
}
