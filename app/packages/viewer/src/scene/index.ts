// installScene: the scene module of step FV (docs/fv/FV-DESIGN.md FV-3.5, FV-4, FV-5): looks, finishes, light, light
// fittings, saved views and presentation mode. TRACER (the scaffold FV0, 10 Dec 2026): thin but working. It installs nothing
// and answers null, so ctx.scenery stays null and a viewer behaves exactly as before; viewer.ts calls it in its place in the
// init order (after the models, before the replay) and the Viewer's new members delegate to what it returns. Owner from step
// FV2: this folder; the signature (contracts.ts InstallScene) stays.
import type { InstallScene } from '../contracts';

export const installScene: InstallScene = () => null;
