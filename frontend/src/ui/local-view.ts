import { generateLocalPattern } from '../core/grid';
import { FAMOUS_ROBOTS } from '../core/levels';
import { generateSeed } from '../core/rng';
import { randomBubbleColor } from '../core/types';
import { GameScreen } from '../game/game-screen';
import { LocalGameTransport } from '../network/game-transport';
import type { GamePlayerType } from '../network/protocol';
import type { ViewHandle } from './about-view';
import type { GameOverlayHost } from './game-overlay';
import type { ToastManager } from './helpers';

interface LocalPreset {
  readonly label: string;
  readonly name1: string | null;
  readonly type1: GamePlayerType;
  readonly name2: string | null;
  readonly type2: GamePlayerType;
}

const LOCAL_PRESETS: readonly LocalPreset[] = [
  { label: 'Deux joueurs', name1: 'Joueur 1', type1: 'player', name2: 'Joueur 2', type2: 'player' },
  { label: 'Un joueur et un robot', name1: 'Joueur 1', type1: 'player', name2: null, type2: 'cpu' },
  { label: 'Deux robots', name1: null, type1: 'cpu', name2: 'Freile', type2: 'cpu' },
];

function pickRobotName(): string {
  return FAMOUS_ROBOTS[Math.floor(Math.random() * FAMOUS_ROBOTS.length)] ?? 'Robot';
}

function createControlsBlock(
  id: string,
  heading: string,
  upKey: string,
  leftKey: string,
  rightKey: string,
  legend: string,
): HTMLDivElement {
  const block = document.createElement('div');
  block.id = id;

  const title = document.createElement('div');
  title.className = 'center';
  title.textContent = heading;

  const row1 = document.createElement('div');
  row1.className = 'controls';
  const kUp = document.createElement('span');
  kUp.textContent = upKey;
  row1.appendChild(kUp);

  const row2 = document.createElement('div');
  row2.className = 'controls';
  const kLeft = document.createElement('span');
  kLeft.textContent = leftKey;
  const kGap = document.createElement('span');
  kGap.textContent = '\u00a0';
  const kRight = document.createElement('span');
  kRight.textContent = rightKey;
  row2.append(kLeft, kGap, kRight);

  const legendDiv = document.createElement('div');
  legendDiv.className = 'center';
  legendDiv.textContent = legend;

  block.append(title, row1, row2, legendDiv);
  return block;
}

export function createLocalView(overlay: GameOverlayHost, toast: ToastManager): ViewHandle {
  const fragment = document.createElement('div');

  const content = document.createElement('div');
  content.id = 'content';

  const hero = document.createElement('img');
  hero.id = 'fbgr';
  hero.src = '/fb_graph.png';
  hero.alt = 'Frozen Bubble';

  const title = document.createElement('h2');
  title.textContent = 'Jeu local';

  const desc = document.createElement('div');
  desc.textContent = 'Du "un contre un" sur un même clavier... ou contre la machine!';

  const controlsSection = document.createElement('section');
  const controlsTitle = document.createElement('h2');
  controlsTitle.textContent = 'Contrôles';
  controlsSection.append(
    controlsTitle,
    createControlsBlock(
      'p1',
      'Contrôles du joueur de gauche',
      'S',
      'W',
      'C',
      '[W/Z] = Tourner à gauche, [C] = Tourner à droite, [S] = Tirer',
    ),
    document.createElement('br'),
    createControlsBlock(
      'p2',
      'Contrôles du joueur de droite',
      '↑',
      '←',
      '→',
      '[←] = Tourner à gauche, [→] = Tourner à droite, [↑] = Tirer',
    ),
  );

  content.append(hero, title, desc, controlsSection);

  const cards = document.createElement('section');
  cards.className = 'cards';

  LOCAL_PRESETS.forEach((preset, index) => {
    const card = document.createElement('div');
    card.id = `slot${index}`;
    card.className = 'slot-card state-empty';

    const cardTitle = document.createElement('h1');
    cardTitle.textContent = preset.label;
    card.appendChild(cardTitle);

    card.addEventListener('click', () => {
      const transport = new LocalGameTransport();
      const screen = new GameScreen(
        {
          players: [
            { token: '1', type: preset.type1, name: preset.name1 ?? pickRobotName() },
            { token: '2', type: preset.type2, name: preset.name2 ?? pickRobotName() },
          ],
          currentBall: randomBubbleColor(),
          nextBall: randomBubbleColor(),
          pattern: generateLocalPattern(),
          chain: false,
          seed: generateSeed(),
        },
        transport,
        (msg) => {
          toast.show(msg);
        },
      );
      overlay.launch(screen);
    });

    cards.appendChild(card);
  });

  fragment.append(content, cards);

  return { element: fragment };
}
