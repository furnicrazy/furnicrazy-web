import type { SceneFile } from 'furnicrazy-core';
import { ANY, houses, OWN, practiceHouse, type HouseFile, type SettingValue } from 'furnicrazy-core/content';
import { useMemo } from 'preact/hooks';
import { drawnHouse } from '../editor/drawn_house.ts';
import { floorColour, footprintOf, thingColour } from '../editor/house_file.ts';
import { local, words } from '../words/index.ts';
import { room, tell } from './store.ts';

const w = words.houses;
/** Between the storeys of a house, centimetres. */
const APART = 120;

/** A house from above, small: every storey beside the one below it. */
function Miniature({ house }: { house: SceneFile }) {
  const [width, depth] = house.size;
  return (
    <svg class="miniature" viewBox={`-20 -20 ${house.storeys.length * (width + APART) - APART + 40} ${depth + 40}`} aria-hidden="true">
      {house.storeys.map((storey, i) => (
        <g key={storey.id} transform={`translate(${i * (width + APART)} 0)`}>
          {house.surfaces
            .filter((s) => s.storey === storey.id)
            .map(({ id, area: [x, y, w, d], look }) => (
              <rect key={id} x={x} y={y} width={w} height={d} fill={floorColour(look)} />
            ))}
          {house.objects
            .filter((o) => o.storey === storey.id && o.object !== 'sliding_door' && o.object !== 'house_door')
            .map((o) => {
              const [x, y, w, d] = footprintOf(o);
              return <rect key={o.id} x={x} y={y} width={w} height={d} rx={8} fill={thingColour(o.object)} />;
            })}
          {house.walls
            .filter((w) => w.storey === storey.id)
            .flatMap((wall) => {
              const [[ax, ay], [bx, by]] = [wall.path[0]!, wall.path[1]!];
              const [dx, dy] = [Math.sign(bx - ax), Math.sign(by - ay)];
              const stops = [
                0,
                ...(wall.openings ?? []).toSorted((p, q) => p.from - q.from).flatMap((o) => [o.from, o.to]),
                Math.abs(bx - ax) + Math.abs(by - ay),
              ];
              return stops.flatMap((from, k) =>
                k % 2 === 0
                  ? [
                      <line
                        key={`${wall.id}.${k}`}
                        x1={ax + dx * from}
                        y1={ay + dy * from}
                        x2={ax + dx * stops[k + 1]!}
                        y2={ay + dy * stops[k + 1]!}
                        class={wall.height < 200 ? 'low' : ''}
                      />,
                    ]
                  : [],
              );
            })}
        </g>
      ))}
    </svg>
  );
}

const areaOf = (house: SceneFile) => Math.round(house.surfaces.reduce((sum, { area: [, , w, d] }) => sum + w * d, 0) / 10_000);

/** In Chinese a house is called what its scene is. */
export const nameOf = ({ scene, en }: Pick<HouseFile, 'scene' | 'en'>) => local({ name: scene.name, en }).name;

/** Whose drawings the houses follow. */
const Sources = () => (
  <details class="sources">
    <summary>{w.sources}</summary>
    <p>{w.sourcesAbout}</p>
    <ul>
      {houses.map(({ scene, source, ...house }) =>
        source ? (
          <li key={scene.id}>
            <b>{nameOf({ scene, ...house })}</b>
            {w.colon}
            <a href={source.page} target="_blank" rel="noreferrer">
              {local(source).building}
            </a>
            {w.stop}
            {local(source).credit}
            {w.stop}
            {source.licence.page ? (
              <a href={source.licence.page} target="_blank" rel="noreferrer">
                {local(source.licence).name}
              </a>
            ) : (
              local(source.licence).name
            )}
            {w.stop.trimEnd()}
          </li>
        ) : null,
      )}
    </ul>
  </details>
);

interface Card {
  value: string;
  name: string;
  about: string;
  scene: SceneFile | null;
  facts: string;
}
const cardOf = (house: HouseFile): Card => {
  const {
    scene,
    suits: [least, most],
  } = house;
  return {
    value: scene.id,
    name: nameOf(house),
    about: local(house).about,
    scene,
    facts: [w.suits(least, most), w.area(areaOf(scene)), ...(scene.storeys.length > 1 ? [w.storeys(scene.storeys.length)] : [])].join(words.between),
  };
};

/** Every house with its plan, so that one knows what one chooses. `own` is the name of a house that somebody has made. */
export function HousePicker({ value, locked, own }: { value: SettingValue | undefined; locked: boolean; own: string | null }) {
  const cards = useMemo(() => {
    const list = houses.map(cardOf);
    // By oneself, the small one is there as well.
    return room.value ? list : [cardOf(practiceHouse), ...list];
  }, [room.value]);
  const all: Card[] = [
    { value: ANY, name: w.random, about: w.randomAbout, scene: null, facts: w.randomFacts(houses.length) },
    ...cards,
    ...(own ? [{ value: OWN, name: own, about: w.ownAbout, scene: room.value ? null : drawnHouse.value, facts: w.ownFacts }] : []),
  ];
  const chosen = all.find((c) => c.value === value);
  return (
    <fieldset class="choice houses" disabled={locked}>
      <legend>{w.title}</legend>
      <div class="cards">
        {all.map((c) => (
          <button type="button" key={c.value} aria-pressed={c.value === value} onClick={() => tell.setting('house', c.value)}>
            {c.scene ? <Miniature house={c.scene} /> : <span class="miniature">{c.value === ANY ? '？' : '⌂'}</span>}
            <b>{c.name}</b>
            <small>{c.facts}</small>
          </button>
        ))}
      </div>
      {chosen && <p class="note">{chosen.about}</p>}
      <Sources />
    </fieldset>
  );
}
