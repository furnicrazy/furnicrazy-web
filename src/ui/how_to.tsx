import { useState } from 'preact/hooks';
import { dialsOf, OWN, SHARED } from 'furnicrazy-core/content';
import { ACTIONS, keyName } from '../play/keys.ts';
import { published } from '../tuning/published.ts';
import { isNew } from './newcomer.ts';
import { bindings, isTouch, room, settings } from './store.ts';

/** The game in a few sentences. Whatever depends on numbers or keys says what holds right now. */
export function HowTo() {
  const [open] = useState(isNew);
  // A room may play with numbers of its own, which nobody but the host has.
  const isUsual = !room.value || settings.value.numbers !== OWN;
  const shared = Object.fromEntries(dialsOf(SHARED, published.value).map((d) => [d.key, d.value]));
  const key = (id: (typeof ACTIONS)[number]['id']) => <kbd>{keyName(bindings.value[id])}</kbd>;
  return (
    <details class="how-to" open={open}>
      <summary>怎麼玩</summary>
      <ol>
        <li>你是一件傢俱，混在一屋子一樣的假傢俱裡。最後留下的人獲勝。</li>
        <li>一動就會長出眼睛，看得到你的人都會發現。</li>
        <li>
          停下來{isTouch.value ? '按「躲」' : <>按 {key('hide')}</>}，{isUsual ? `${shared.hideSeconds} 秒` : '過一會兒'}
          後又跟假的一樣。中途移動或被打到就要重來。
        </li>
        <li>假傢俱打不壞，只會被推開。打得到、會受傷的就是玩家。</li>
        <li>記住每個房間有什麼。東西不見了，或突然多了一個，那就是人。</li>
      </ol>
      {isTouch.value ? (
        <p>手機橫著拿。左手拇指放在畫面左邊移動，右邊的按鈕是攻擊、特殊攻擊、跳和躲。</p>
      ) : (
        <p class="keys-line">
          移動 {key('up')} {key('down')} {key('left')} {key('right')}　攻擊 {key('attack')}　特殊攻擊 {key('skill')}　跳 {key('jump')}　拉門 {key('use')}
        </p>
      )}
      <ul>
        <li>站在高的地方，低處的人打不到你。</li>
        <li>{isUsual ? `從 ${shared.safeFall} 公尺以上掉下來會暈 ${shared.dizzySeconds} 秒。` : '從太高的地方掉下來會暈。'}</li>
        <li>拉門的時候，看不到門後面。</li>
      </ul>
    </details>
  );
}
