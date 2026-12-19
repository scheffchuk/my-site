@group(0) @binding(0) var<storage, read> fftInput: array<vec2<f32>>;
@group(0) @binding(1) var<storage, read_write> fftOutput: array<vec2<f32>>;

const TWO_PI: f32 = 6.28318530718;

var<workgroup> sharedRow: array<vec2<f32>, 256>;

@compute @workgroup_size(128, 1, 1)
fn cs_main(
  @builtin(workgroup_id) wgid: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let row = wgid.x;
  let field = wgid.y;
  let tid = lid.x;
  let fieldBase = field * 65536u;
  let rowBase = fieldBase + (row << 8u);

  let col0 = tid;
  let col1 = tid + 128u;
  let rev0 = reverseBits(col0) >> 24u;
  let rev1 = reverseBits(col1) >> 24u;

  sharedRow[rev0] = fftInput[rowBase + col0];
  sharedRow[rev1] = fftInput[rowBase + col1];
  workgroupBarrier();

  for (var stage = 0u; stage < 8u; stage++) {
    let halfSpan = 1u << stage;
    let group = tid >> stage;
    let k = tid & (halfSpan - 1u);
    let idxA = (group << (stage + 1u)) + k;
    let idxB = idxA + halfSpan;

    let angle = f32(k) * (TWO_PI / f32(halfSpan << 1u));
    let twiddle = vec2<f32>(cos(angle), sin(angle));

    let a = sharedRow[idxA];
    let b = sharedRow[idxB];
    let prod = vec2<f32>(
      b.x * twiddle.x - b.y * twiddle.y,
      b.x * twiddle.y + b.y * twiddle.x,
    );

    sharedRow[idxA] = a + prod;
    sharedRow[idxB] = a - prod;
    workgroupBarrier();
  }

  // Write transposed so a second pass transforms columns and restores row-major order
  fftOutput[fieldBase + (col0 << 8u) + row] = sharedRow[col0];
  fftOutput[fieldBase + (col1 << 8u) + row] = sharedRow[col1];
}
