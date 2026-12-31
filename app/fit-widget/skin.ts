// app/fit-widget/skin.ts
// Her skin close to (women's fitting room, 31 Dec 2026 reviews: "waxy face"): fine unevenness, a little colour that comes and goes (redder
// here, paler there), a soft uneven shine, and red light through the skin where it turns to the shade. Light and colour only: no point moves.
// Drawn after paintHairline (look.ts), whose vHead (the point's place on her, metres) it uses.
export function livingSkin(mat: import('three').MeshStandardMaterial) {
  if (mat.userData.living || !mat.userData.hairRoot) return;
  mat.userData.living = true;
  const bare = mat.userData.band ? '(1.0 - inBand)' : '1.0';   // her basic top is painted on the same skin (bandeau.ts): cloth has no pores
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    before.call(mat, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('varying vec3 vHead;', `varying vec3 vHead;
float skinHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float skinNoise(vec3 p) {
	vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(mix(skinHash(i), skinHash(i + vec3(1, 0, 0)), f.x), mix(skinHash(i + vec3(0, 1, 0)), skinHash(i + vec3(1, 1, 0)), f.x), f.y),
		mix(mix(skinHash(i + vec3(0, 0, 1)), skinHash(i + vec3(1, 0, 1)), f.x), mix(skinHash(i + vec3(0, 1, 1)), skinHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float skinPores(vec3 p) { return skinNoise(p * 1100.0) * 0.00009 + skinNoise(p * 420.0) * 0.00015; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	float skinNear = ${bare} * (1.0 - smoothstep(0.0006, 0.0018, length(fwidth(vHead))));   // from far off pores are not seen, only flicker
	if (skinNear > 0.0) { float e = 0.0004, h = skinPores(vHead); vec3 lean = vec3(skinPores(vHead + vec3(e, 0, 0)), skinPores(vHead + vec3(0, e, 0)), skinPores(vHead + vec3(0, 0, e))) - h;
		normal = normalize(normal - skinNear * mat3(viewMatrix) * (lean / e)); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
	float skinSpot = skinNoise(vHead * 95.0) * 0.6 + skinNoise(vHead * 260.0 + 7.0) * 0.4 - 0.5;
	diffuseColor.rgb *= vec3(1.0) + ${bare} * skinSpot * vec3(0.03, 0.12, 0.12);   // after the plain forehead skin, or it was painted over there`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
	#if NUM_DIR_LIGHTS > 0
	{
		vec3 sV = normalize(vViewPosition), sL = directionalLights[0].direction, sH = normalize(sL + sV); float sN = dot(normal, sL);
		float oil = ${bare} * pow(max(dot(normal, sH), 0.0), 22.0) * smoothstep(0.0, 0.3, sN) * (0.6 + 0.8 * skinNoise(vHead * 420.0));
		float sLight = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));   // on deep skin the same shine reads grey: less of it, and warmer
		reflectedLight.directSpecular += directionalLights[0].color * oil * mix(0.02, 0.055, smoothstep(0.03, 0.35, sLight)) * mix(vec3(1.25, 0.95, 0.75), vec3(1.0), smoothstep(0.03, 0.35, sLight));
		reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * ${bare} * vec3(0.05, 0.014, 0.007) * (1.0 - smoothstep(0.0, 0.28, abs(sN - 0.06)));
	}
	#endif`);
  };
  mat.customProgramCacheKey = () => `${key} living`; mat.needsUpdate = true;
}
