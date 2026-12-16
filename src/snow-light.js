/**
 * Snow light for the terrain viewers' land material: one ramp from a cool blue shade to a warm white, worked out per vertex, so a fragment pays one multiply and two mixes.
 * The ramp is levelled to the sun's height: 0.5 on flat ground, about 0.83 facing the sun of the viewers, 0 turned from it. That is what keeps a small tilt visible; an ordinary sun term is already near full on flat ground and the tone curve crushes the rest to white.
 * Values are linear light, so the caller adds haze and tone after.
 */
export const SNOW_VERT = /* glsl */ `
    uniform vec3 uSun; varying vec4 vSnowLit; varying vec3 vSnowShade;
    /* n: the unit normal; color: the vertex colour (its tint off white, such as ice, carries through); ao and sun: 1 is open and lit. */
    void lightSnow(vec3 n, vec3 color, float ao, float sun) {
      vec3 tint = pow(color, vec3(2.2)) / vec3(0.89, 0.93, 1.0) * mix(0.5, 1.0, ao);
      vSnowLit = vec4(vec3(2.3, 2.15, 1.95) * tint, clamp(0.5 * dot(n, uSun) / max(uSun.y, 0.25), 0.0, 1.0) * sun);
      vSnowShade = mix(vec3(0.11, 0.17, 0.33), vec3(0.2, 0.28, 0.46), n.y * n.y) * tint;
    }`
export const SNOW_FRAG = /* glsl */ `
    varying vec4 vSnowLit; varying vec3 vSnowShade;
    vec3 snowLight() { return mix(vSnowShade, vSnowLit.rgb, vSnowLit.a * vSnowLit.a); }`
