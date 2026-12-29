# ANGEL F3A GLB geometry inspection (source file preserved)

Source file: user-provided `ANGEL F3A.glb`
Inspection: trimesh 4.11.1, GLB scene load, raw mesh bounds.
The source GLB was not modified.

## Raw mesh findings
- Meshes: 1
- Geometry nodes: 1
- Vertices: 1,031,371
- Triangles: 1,999,084
- Raw bounds:
  - X: -0.590937 to 0.580102 (extent 1.171039)
  - Y: 0.000000 to 0.304126 (extent 0.304126)
  - Z: -0.590988 to 0.482243 (extent 1.073231)
- Bounding-box center: approximately (-0.005417, 0.152063, -0.054372)
- Geometry is not watertight. Its reported mesh volume is not suitable for a reliable mass-property calculation.

## Critical interpretation
The declared manufacturer wingspan is 1.219 m, while the two largest raw GLB axes are 1.171 m and 1.073 m. The aircraft axis/orientation and GLB unit scale have not yet been independently verified. Do not apply a scale correction automatically. A known dimension in the model or the actual CAD/export settings is required to identify the wing axis and unit scale.

The raw bounds are useful for inspection framing only. They are not sufficient to infer:
- aircraft mass distribution or center of gravity
- inertia tensor
- aerodynamic center / MAC station
- exact wing or tail planform area
- airfoil section
- movable control-surface geometry

## Next required model-preparation step
Separate the monolithic mesh into independently controllable ailerons, elevator, rudder, propeller and landing gear using CAD/source geometry or carefully reviewed geometric segmentation. Avoid automatic cuts that alter the source shape. Preserve an untouched copy of the original GLB.
