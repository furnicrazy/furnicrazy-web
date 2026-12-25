import { useMemo } from 'preact/hooks';
import { allFurniture, readyFurniture } from 'furnicrazy-core/content';
import { characters } from '../render/looks.ts';
import { thumbnails } from '../render/thumbnails.ts';
import { tell } from './store.ts';

export function FurniturePicker({ chosen, locked = false }: { chosen: string; locked?: boolean }) {
  const ids = readyFurniture();
  const pictures = useMemo(() => thumbnails(ids), []);
  const { attack, skill } = allFurniture.find((f) => f.id === chosen) ?? {};
  return (
    <fieldset class="picker" disabled={locked}>
      <legend>你要當哪一件傢俱</legend>
      {ids.map((id) => (
        <button type="button" key={id} aria-pressed={id === chosen} onClick={() => tell.pick(id)}>
          {pictures[id] && <img src={pictures[id]} alt="" width="76" height="76" />}
          {characters[id]!.name}
        </button>
      ))}
      <dl class="moves">
        {attack && (
          <div>
            <dt>攻擊</dt>
            <dd>{attack.about}</dd>
          </div>
        )}
        {skill && (
          <div>
            <dt>特殊攻擊</dt>
            <dd>{skill.about}</dd>
          </div>
        )}
      </dl>
    </fieldset>
  );
}
