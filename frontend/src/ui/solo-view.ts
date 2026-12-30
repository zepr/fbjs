import { SOLO_LEVELS } from '../core/levels';
import { randomBubbleColor } from '../core/types';
import { GameScreen } from '../game/game-screen';
import { SoloGameTransport } from '../network/game-transport';
import type { ViewHandle } from './about-view';
import type { GameOverlayHost } from './game-overlay';
import type { ToastManager } from './helpers';

export function createSoloView(overlay: GameOverlayHost, toast: ToastManager): ViewHandle {
  const fragment = document.createElement('div');

  const content = document.createElement('div');
  content.id = 'content';

  const hero = document.createElement('img');
  hero.id = 'fbgr';
  hero.src = '/fb_graph.png';
  hero.alt = 'Frozen Bubble';

  const title = document.createElement('h2');
  title.textContent = 'Jeu solo';

  const desc = document.createElement('span');
  desc.textContent =
    "100 niveaux de difficulté progressive pour apprendre à maîtriser le jeu. Eliminez toutes les bulles d'un niveau pour passer au suivant!";

  content.append(hero, title, desc);

  const cards = document.createElement('section');
  cards.className = 'cards';

  const startCard = document.createElement('div');
  startCard.id = 'slot0';
  startCard.className = 'slot-card state-empty';
  const cardTitle = document.createElement('h1');
  cardTitle.textContent = 'Démarrer';
  startCard.appendChild(cardTitle);

  startCard.addEventListener('click', () => {
    const firstLevel = SOLO_LEVELS[0] ?? [];
    const transport = new SoloGameTransport();
    const screen = new GameScreen(
      {
        players: [{ token: '1', type: 'player', name: 'Joueur 1' }],
        currentBall: randomBubbleColor(),
        nextBall: randomBubbleColor(),
        pattern: firstLevel,
        chain: false,
        level: 0,
        soloLevels: SOLO_LEVELS,
      },
      transport,
      (msg) => {
        toast.show(msg);
      },
    );
    overlay.launch(screen);
  });

  cards.appendChild(startCard);
  fragment.append(content, cards);

  return { element: fragment };
}
