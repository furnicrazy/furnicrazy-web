import { characters } from '../render/looks.ts';
import { Chat } from './chat.tsx';
import { Entry } from './entry.tsx';
import { Lobby } from './lobby.tsx';
import { Match } from './match.tsx';
import { connection, isHost, leave, match, over, players, practice, practise, screen, tell, trying, you } from './store.ts';

function verdict() {
  const first = over.value!.filter((p) => p.place === 1);
  const mine = first.some((p) => p.player === you.value);
  if (first.length > 1) return mine ? '你撐到最後，並列第一！' : `${first.map((p) => p.name).join('、')} 並列第一`;
  return mine ? '你贏了！' : `${first[0]?.name ?? '沒有人'}贏了`;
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
                {p.name}
                {!practice.value && p.player === you.value && '（你）'}
              </b>
              <span>{characters[p.kind]!.name}</span>
            </li>
          ))}
        </ol>
        <div class="row">
          {practice.value ? (
            <button type="button" class="main" onClick={practise}>
              再練習一次
            </button>
          ) : isHost.value ? (
            <button type="button" class="main" onClick={tell.lobby}>
              回等待室
            </button>
          ) : (
            <p class="hint">等 {host} 帶大家回等待室。</p>
          )}
          <button type="button" onClick={leave}>
            {trying.value ? '回後台' : practice.value ? '回首頁' : '離開'}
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
