import { LayerExtension } from '@deck.gl/core';

export const HORIZON_GLSL = `
{
  vec3 gp = geometry.position.xyz;
  vec3 cam = project.cameraPosition;
  bool hide = dot(gp, cam - gp) <= 0.0;
  if (!hide) {
    float D = length(cam);
    float R = 256.0;
    vec3 ax = cam / D;
    vec3 ref = abs(ax.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
    vec3 ux = normalize(cross(ax, ref));
    float kk = R / D;
    vec3 limb = R * (kk * ax + sqrt(max(1.0 - kk * kk, 0.0)) * ux);
    vec4 cl = project_common_position_to_clipspace(vec4(limb, 1.0));
    vec4 c0 = project_common_position_to_clipspace(vec4(0.0, 0.0, 0.0, 1.0));
    vec2 vs = project.viewportSize;
    vec2 n0 = c0.xy / c0.w;
    float rl = length((cl.xy / cl.w - n0) * vs);
    vec2 off = project_pixel_size_to_clipspace(vec2(instancePixelOffset.x, -instancePixelOffset.y));
    vec4 ac = project_common_position_to_clipspace(vec4(gp, 1.0));
    vec2 sc = (ac.xy + off) / ac.w;
    hide = length((sc - n0) * vs) > rl - 1.0;
  }
  if (hide) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); }
}`;

export class GlobeHorizon extends LayerExtension {
  getShaders() {
    return { inject: { 'vs:#main-end': HORIZON_GLSL } };
  }
}
GlobeHorizon.extensionName = 'GlobeHorizon';
export const GLOBE_HORIZON = [new GlobeHorizon()];
