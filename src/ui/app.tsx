import { characters } from '../render/looks.ts';
import { Chat } from './chat.tsx';
import { Entry } from './entry.tsx';
import { Lobby } from './lobby.tsx';
import { Match } from './match.tsx';
import { connection, isHost, leave, match, over, players, screen, tell } from './store.ts';

function Results() {
  const host = players.value.find((p) => p.host)?.name;
  return (
    <main class="results">
      <section class="card">
        <h1>這場結束了</h1>
        <ol>
          {over.value!.map((p) => (
            <li key={p.player} value={p.place} class={p.place === 1 ? 'first' : ''}>
              <b>{p.name}</b>
              <span>{characters[p.kind]!.name}</span>
            </li>
          ))}
        </ol>
        <div class="row">
          {isHost.value ? (
            <button type="button" class="main" onClick={tell.lobby}>
              回等待室
            </button>
          ) : (
            <p class="hint">等 {host} 帶大家回等待室。</p>
          )}
          <button type="button" onClick={leave}>
            離開
          </button>
        </div>
      </section>
      <section class="card talk">
        <Chat />
      </section>
    </main>
  );
}

const Screen = () => {
  switch (screen.value) {
    case 'match':
      return <Match client={match.value!} />;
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
        連線斷了，正在接回去…
      </p>
    )}
  </>
);
