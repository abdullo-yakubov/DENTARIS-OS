# Attribution of `teeth.bin`

Source: **BodyParts3D 4.0**, © The Database Center for Life Science, licensed under
[CC Attribution 4.0 International](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html).
The credit line in the footer of the 3D viewer is required by the licence. Do not remove it.

Changes made by `frontend/tools/teeth3d/build.mjs`:
- outer surfaces of the right-hand permanent teeth remeshed, smoothed and scaled to average tooth dimensions; the left side is a mirror image;
- enamel, dentin, cementum, pulp and root canals are **modelled by us**; the source has outer surfaces only;
- third molars and primary teeth do not exist in the source; they are warped from the closest permanent tooth and flagged `derived`;
- gums, vessels and nerves are generated in the browser and are illustrative.

An average model for explanation, not a patient scan. Clinical status: `UNVALIDATED`. Number sources: `docs/research/SOURCES.md`.
