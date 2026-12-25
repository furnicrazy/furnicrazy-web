import { useMemo } from 'preact/hooks';
import { allFurniture, readyFurniture } from 'furnicrazy-core/content';
import { thumbnails } from '../render/thumbnails.ts';
import { local, words } from '../words/index.ts';
import { tell } from './store.ts';

export function FurniturePicker({ chosen, locked = false }: { chosen: string; locked?: boolean }) {
  const ids = readyFurniture();
  const furniture = allFurniture.filter((f) => ids.includes(f.id)).map((f) => local(f));
  const pictures = useMemo(() => thumbnails(ids), []);
  const { attack, skill } = furniture.find((f) => f.id === chosen) ?? {};
  return (
    <fieldset class="picker" disabled={locked}>
      <legend>{words.picker}</legend>
      {furniture.map(({ id, name }) => (
        <button type="button" key={id} aria-pressed={id === chosen} onClick={() => tell.pick(id)}>
          {pictures[id] && <img src={pictures[id]} alt="" width="76" height="76" />}
          {name}
        </button>
      ))}
      <dl class="moves">
        {attack && (
          <div>
            <dt>{words.attack}</dt>
            <dd>{local(attack).about}</dd>
          </div>
        )}
        {skill && (
          <div>
            <dt>{words.skill}</dt>
            <dd>{local(skill).about}</dd>
          </div>
        )}
      </dl>
    </fieldset>
  );
}
