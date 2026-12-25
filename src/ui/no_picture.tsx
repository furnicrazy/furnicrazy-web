import { cannotDraw } from '../render/cannot_draw.ts';

/** Says why there is nothing to see. */
export const NoPicture = () =>
  cannotDraw.value ? (
    <p class="problem" role="alert">
      這個瀏覽器畫不出立體畫面。請更新瀏覽器、打開硬體加速，或換一台手機、電腦。
    </p>
  ) : null;
