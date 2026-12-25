import { allFurniture } from 'furnicrazy-core/content';
import { local, nameOfPlayer, words } from '../words/index.ts';
import { Chat } from './chat.tsx';
import { Entry } from './entry.tsx';
import { Lobby } from './lobby.tsx';
import { Match } from './match.tsx';
import { connection, isHost, leave, match, over, players, practice, practise, screen, tell, trying, you } from './store.ts';

/** More names than this do not fit a heading. */
const MOST_NAMES = 3;
const w = words.results;
function verdict() {
  const first = over.value!.filter((p) => p.place === 1);
  const mine = first.some((p) => p.player === you.value);
  if (first.length === 1) return mine ? w.youWon : w.won(nameOfPlayer(first[0]!));
  if (mine) return w.youTied;
  return first.length <= MOST_NAMES ? w.tied(first.map(nameOfPlayer)) : w.manyTied(first.length);
}

function Results() {
  const host = players.value.find((p) => p.host)?.name;
  return (
    <main class="results">
      <section class="card">
        <h1>{verdict()}</h1>
        <ol>
          {over.value!.map((p) => (
            <li key={p.player} value={p.place} class={p.place === 1 ? 'first' : ''}>
              <b>
                {nameOfPlayer(p)}
                {!practice.value && p.player === you.value && w.isYou}
              </b>
              <strong>{words.points(p.points)}</strong>
              <small>
                {[
                  local(allFurniture.find((f) => f.id === p.kind)!).name,
                  ...(p.broke > 0 ? [w.broke(p.broke)] : []),
                  p.unbroken ? w.unbroken : p.survived ? w.survived : w.broken,
                ].join(words.between)}
              </small>
            </li>
          ))}
        </ol>
        <div class="row">
          {practice.value ? (
            <button type="button" class="main" onClick={practise}>
              {w.again}
            </button>
          ) : isHost.value ? (
            <button type="button" class="main" onClick={tell.lobby}>
              {w.toLobby}
            </button>
          ) : (
            <p class="hint">{w.waitForHost(host ?? words.somebody)}</p>
          )}
          <button type="button" onClick={leave}>
            {trying.value ? words.toWorkshop : practice.value ? w.toStart : words.leave}
          </button>
        </div>
      </section>
      {!practice.value && (
        <section class="card talk">
          <Chat />
        </section>
      )}
    </main>
  );
}

const Screen = () => {
  switch (screen.value) {
    case 'match':
      // A new match needs a new canvas: what drew on the old one has closed it for good.
      return <Match key={match.value} client={match.value!} />;
    case 'results':
      return <Results />;
    case 'lobby':
      return <Lobby />;
    default:
      return <Entry />;
  }
};
export const App = () => (
  <>
    <Screen />
    {connection.value === 'retrying' && (
      <p class="banner" role="alert">
        {words.retrying}
      </p>
    )}
  </>
);
