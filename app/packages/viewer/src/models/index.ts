// installModels: the model layer of step FV (docs/fv/FV-DESIGN.md FV-2.6): real furniture models in place of the coloured
// boxes. TRACER (the scaffold FV0, 10 Dec 2026): thin but working. It installs nothing and answers null, so ctx.models stays
// null and a viewer behaves exactly as before; viewer.ts calls it in its place in the init order (after the furniture, before
// the replay) and the Viewer's new members delegate to what it returns. Owner from step FV1: this folder (load, place,
// resolve, budget, import, GLB writer, preview); the signature (contracts.ts InstallModels) stays.
import type { InstallModels } from '../contracts';

export const installModels: InstallModels = () => null;
