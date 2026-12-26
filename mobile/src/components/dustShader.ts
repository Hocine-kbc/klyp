// Désintégration en poussière (SkSL). Chaque grain appartient à une couche qui a sa propre
// trajectoire ; pour chaque pixel, on remonte le mouvement couche par couche jusqu'au grain d'origine.
export const DUST_SKSL = `
uniform shader image;
uniform float2 origin;
uniform float2 size;
uniform float progress;

const float GRAIN = 3.0;
const float RADIUS = 26.0;
const float SWEEP = 0.15;
const float STAGGER = 0.1;
const float LIFE = 0.75; // 1 - SWEEP - STAGGER : tout a disparu quand progress vaut 1
const int LAYERS = 20;

float hash(float2 p) {
  return fract(sin(dot(p, float2(12.9898, 78.233))) * 43758.5453);
}

float layerOf(float2 p) {
  return floor(hash(floor(p / GRAIN)) * float(LAYERS));
}

bool inCard(float2 p) {
  float2 q = abs(p - size * 0.5) - (size * 0.5 - RADIUS);
  return length(max(q, float2(0.0))) <= RADIUS;
}

half4 main(float2 xy) {
  float2 p = xy - origin;

  // Partie encore intacte : le front part de la gauche, côté corbeille.
  if (inCard(p) && progress <= layerOf(p) / float(LAYERS) * STAGGER + SWEEP * p.x / size.x) {
    return image.eval(xy);
  }

  float2 center = size * 0.5;
  for (int i = 0; i < LAYERS; i++) {
    float k = float(i);
    float start = k / float(LAYERS) * STAGGER;
    float t = (progress - start - SWEEP * clamp(p.x / size.x, 0.0, 1.0)) / LIFE;
    if (t <= 0.0 || t >= 1.0) continue;

    // Éclatement : chaque couche s'écarte du centre et part dans sa propre direction.
    float2 speed = float2(-130.0 + 260.0 * hash(float2(k, 1.0)), -160.0 + 280.0 * hash(float2(k, 2.0)));
    float burst = 1.0 + (0.2 + 0.7 * hash(float2(k, 3.0))) * t;
    float2 src = center + (p - center - speed * t) / burst;

    if (!inCard(src) || layerOf(src) != k) continue;
    if (length(fract(src / GRAIN) - 0.5) > mix(0.75, 0.25, t)) continue;
    return image.eval(src + origin) * (1.0 - t * t);
  }
  return half4(0.0);
}
`;
