import { cannotDraw } from '../render/cannot_draw.ts';
import { words } from '../words/index.ts';

/** Says why there is nothing to see. */
export const NoPicture = () =>
  cannotDraw.value ? (
    <p class="problem" role="alert">
      {words.entry.noPicture}
    </p>
  ) : null;
