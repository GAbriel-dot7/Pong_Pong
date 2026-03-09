/* ============================================================
   PONG BRASIL — game.js
   Versão 2.0 — Sistema completo com torneio e tema brasileiro

   Estrutura do arquivo:
     1.  CONFIG          — constantes e paleta de cores
     2.  GameObjects     — bola, raquetes
     3.  GameStateManager — máquina de estados central
     4.  ScoreManager    — pontuação estilo tênis de mesa
     5.  TournamentManager — chaveamento eliminatório
     6.  InputManager    — teclado
     7.  Renderer        — todas as funções draw*
     8.  Physics         — movimento, colisão, reflexo
     9.  GameLoop        — loop principal (requestAnimationFrame)
     10. Init            — ponto de entrada
   ============================================================ */


/* ============================================================
   1. CONFIG — Valores centralizados para gameplay e visual
   ============================================================ */

const CONFIG = {
  // Dimensões do canvas
  WIDTH:  800,
  HEIGHT: 400,

  // Bola
  BALL_RADIUS:         11,
  BALL_SPEED_X:        9,
  BALL_SPEED_Y:        9,
  BALL_SPEED_INCREMENT: 2,  // aceleração por rebatida

  // Raquetes
  PADDLE_WIDTH:  10,
  PADDLE_HEIGHT: 80,
  PADDLE_SPEED:  11,
  PADDLE_MARGIN: 20,

  // Pontuação — tênis de mesa
  POINTS_TO_WIN:    11,   // mínimo de pontos para vencer
  WIN_DIFFERENCE:    2,   // diferença mínima para vitória

  // Pausas (milissegundos)
  PAUSE_AFTER_POINT: 800,  // pausa antes de servir após ponto

  // Paleta brasileira
  COLOR: {
    BG_PAGE:   '#009739',   // verde — fundo do campo
    BG_FIELD:  '#006428',   // verde escuro — interior do canvas
    PADDLE:    '#FFDF00',   // amarelo — raquetes
    BALL:      '#FFFFFF',   // branco — bola
    DIVIDER:   '#002776',   // azul — linha central
    SCORE:     '#FFDF00',   // amarelo — placar
    TEXT:      '#FFFFFF',   // branco — textos gerais
    HIGHLIGHT: '#FFDF00',   // amarelo — destaques
    SHADOW:    '#002776',   // azul — sombras de texto
    OVERLAY:   'rgba(0, 20, 50, 0.72)', // overlay semitransparente azul
  },
};


/* ============================================================
   2. GAME OBJECTS — Estado físico da bola e raquetes
   ============================================================ */

const ball = {
  x:      CONFIG.WIDTH  / 2,
  y:      CONFIG.HEIGHT / 2,
  vx:     CONFIG.BALL_SPEED_X,
  vy:     CONFIG.BALL_SPEED_Y,
  radius: CONFIG.BALL_RADIUS,

  // Efeito visual ao marcar ponto
  flashTimer: 0,   // frames restantes de flash (>0 = piscando)
};

const paddleLeft = {
  x:      CONFIG.PADDLE_MARGIN,
  y:      CONFIG.HEIGHT / 2 - CONFIG.PADDLE_HEIGHT / 2,
  width:  CONFIG.PADDLE_WIDTH,
  height: CONFIG.PADDLE_HEIGHT,
  dy:     0,
};

const paddleRight = {
  x:      CONFIG.WIDTH - CONFIG.PADDLE_MARGIN - CONFIG.PADDLE_WIDTH,
  y:      CONFIG.HEIGHT / 2 - CONFIG.PADDLE_HEIGHT / 2,
  width:  CONFIG.PADDLE_WIDTH,
  height: CONFIG.PADDLE_HEIGHT,
  dy:     0,
};


/* ============================================================
   3. GameStateManager — Máquina de estados central
   
   Estados possíveis:
     MAIN_MENU         — menu inicial (Partida Rápida / Torneio)
     PLAYING           — partida em andamento
     POINT_PAUSE       — pausa breve após ponto antes de servir
     GAME_OVER         — alguém venceu a partida
     TOURNAMENT_BRACKET — exibe chaveamento entre partidas
     TOURNAMENT_CHAMPION — tela final do torneio
   ============================================================ */

const GameStateManager = (() => {
  // Estado atual da máquina
  let _state = 'MAIN_MENU';

  // Índice da opção selecionada no menu
  let _menuIndex = 0;
  const _menuOptions = ['Partida Rápida', 'Modo Torneio'];

  // Modo de jogo ativo
  let _mode = 'quick';   // 'quick' | 'tournament'

  return {
    /** Retorna o estado atual */
    get state() { return _state; },

    /** Transiciona para um novo estado */
    transition(newState) {
      _state = newState;
    },

    /** Menu: índice selecionado */
    get menuIndex() { return _menuIndex; },
    moveMenuUp()   { _menuIndex = Math.max(0, _menuIndex - 1); },
    moveMenuDown() { _menuIndex = Math.min(_menuOptions.length - 1, _menuIndex + 1); },
    get menuOptions() { return _menuOptions; },

    /** Modo de jogo */
    get mode() { return _mode; },
    setMode(m) { _mode = m; },
  };
})();


/* ============================================================
   4. ScoreManager — Pontuação estilo tênis de mesa
   
   Regras:
     - Vence quem chegar primeiro a 11 pontos
     - É necessário ter 2 pontos de diferença para vencer
     - Se 10-10, continua até alguém abrir 2 pontos
   ============================================================ */

const ScoreManager = (() => {
  let _p1 = 0;
  let _p2 = 0;

  return {
    get p1() { return _p1; },
    get p2() { return _p2; },

    /** Adiciona ponto ao jogador (1 ou 2) */
    addPoint(player) {
      if (player === 1) _p1++;
      else              _p2++;
    },

    /** Verifica se há um vencedor conforme regras do TT */
    getWinner() {
      const diff = Math.abs(_p1 - _p2);
      if (_p1 >= CONFIG.POINTS_TO_WIN && diff >= CONFIG.WIN_DIFFERENCE) return 1;
      if (_p2 >= CONFIG.POINTS_TO_WIN && diff >= CONFIG.WIN_DIFFERENCE) return 2;
      return null;  // partida ainda em aberto
    },

    /** Zera o placar para nova partida */
    reset() {
      _p1 = 0;
      _p2 = 0;
    },
  };
})();


/* ============================================================
   5. TournamentManager — Gerencia o chaveamento eliminatório
   
   Estrutura: 8 jogadores → quartas → semis → final (7 partidas)
   
   Cada partida: { p1, p2, winner: null | nome }
   ============================================================ */

const TournamentManager = (() => {
  // Nomes base dos 8 participantes
  const BASE_PLAYERS = [
    'Jogador 1', 'Jogador 2', 'Jogador 3', 'Jogador 4',
    'Jogador 5', 'Jogador 6', 'Jogador 7', 'Jogador 8',
  ];

  // Rodadas: array de arrays de partidas
  // Cada partida: { p1, p2, winner }
  let _rounds = [];
  let _currentRound   = 0;  // índice da rodada atual
  let _currentMatch   = 0;  // índice da partida dentro da rodada
  let _champion       = null;

  const ROUND_NAMES = ['QUARTAS DE FINAL', 'SEMIFINAL', 'FINAL'];

  /** Cria o chaveamento inicial com os 8 jogadores */
  function init() {
    _champion = null;
    _currentRound = 0;
    _currentMatch = 0;

    // Quartas de final: 4 partidas
    _rounds = [
      [
        { p1: BASE_PLAYERS[0], p2: BASE_PLAYERS[1], winner: null },
        { p1: BASE_PLAYERS[2], p2: BASE_PLAYERS[3], winner: null },
        { p1: BASE_PLAYERS[4], p2: BASE_PLAYERS[5], winner: null },
        { p1: BASE_PLAYERS[6], p2: BASE_PLAYERS[7], winner: null },
      ],
      // Semis e final serão preenchidas conforme avançamos
      [],
      [],
    ];
  }

  /** Retorna a partida atual */
  function currentMatch() {
    return _rounds[_currentRound][_currentMatch];
  }

  /** Registra vencedor e avança o torneio */
  function registerWinner(playerSide) {
    const match = currentMatch();
    match.winner = playerSide === 1 ? match.p1 : match.p2;

    // Tenta avançar para a próxima partida da mesma rodada
    _currentMatch++;

    if (_currentMatch >= _rounds[_currentRound].length) {
      // Rodada terminada — monta a próxima
      _buildNextRound();
      _currentRound++;
      _currentMatch = 0;
    }
  }

  /** Constrói as partidas da próxima rodada com os vencedores */
  function _buildNextRound() {
    const winners = _rounds[_currentRound].map(m => m.winner);

    // Monta pares de vencedores: 0v1, 2v3, ...
    const nextMatches = [];
    for (let i = 0; i < winners.length; i += 2) {
      nextMatches.push({ p1: winners[i], p2: winners[i + 1], winner: null });
    }

    // Se sobrar 1 vencedor (final resolvida), registra campeão
    if (nextMatches.length === 0) {
      _champion = winners[0];
    } else {
      _rounds[_currentRound + 1] = nextMatches;
    }
  }

  /** Verifica se o torneio acabou */
  function isOver() {
    return _champion !== null;
  }

  /** Após a final, registra campeão diretamente */
  function registerChampion(playerSide) {
    const match = currentMatch();
    _champion = playerSide === 1 ? match.p1 : match.p2;
    match.winner = _champion;
  }

  return {
    init,
    currentMatch,
    registerWinner,
    registerChampion,
    isOver,
    get champion()     { return _champion; },
    get rounds()       { return _rounds; },
    get currentRound() { return _currentRound; },
    get roundName()    { return ROUND_NAMES[_currentRound] || 'FINAL'; },
  };
})();


/* ============================================================
   6. InputManager — Gerenciamento de teclado
   
   Uso: InputManager.isPressed('ArrowUp')
        InputManager.consumeKey('Enter')  ← lê e limpa (evita repetição)
   ============================================================ */

const InputManager = (() => {
  const _held    = {};   // teclas mantidas pressionadas
  const _pressed = {};   // teclas que acabaram de ser pressionadas (one-shot)

  document.addEventListener('keydown', (e) => {
    if (!_held[e.key]) _pressed[e.key] = true;  // registra apenas a primeira vez
    _held[e.key] = true;

    // Evita scroll de página com setas e espaço
    if (['ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
  });

  document.addEventListener('keyup', (e) => {
    _held[e.key]    = false;
    _pressed[e.key] = false;
  });

  return {
    /** Verifica se a tecla está sendo mantida */
    isHeld(key)    { return !!_held[key]; },

    /** Verifica e consome um pressionamento único (one-shot) */
    consumeKey(key) {
      if (_pressed[key]) {
        _pressed[key] = false;
        return true;
      }
      return false;
    },
  };
})();


/* ============================================================
   7. Renderer — Todas as funções de desenho no canvas
   ============================================================ */

const canvas = document.getElementById('gameCanvas');
const ctx    = canvas.getContext('2d');

const Renderer = (() => {

  // ── Primitivas ──────────────────────────────────────────────

  /** Preenche o canvas com a cor de fundo do campo */
  function clearCanvas() {
    ctx.fillStyle = CONFIG.COLOR.BG_FIELD;
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
  }

  /** Linha divisória azul no centro */
  function drawDivider() {
    ctx.setLineDash([10, 14]);
    ctx.strokeStyle = CONFIG.COLOR.DIVIDER;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(CONFIG.WIDTH / 2, 0);
    ctx.lineTo(CONFIG.WIDTH / 2, CONFIG.HEIGHT);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  /** Bola branca com efeito de flash ao marcar ponto */
  function drawBall() {
    // Alterna cor durante o flash
    const flashing = ball.flashTimer > 0 && Math.floor(ball.flashTimer / 4) % 2 === 0;
    ctx.fillStyle = flashing ? CONFIG.COLOR.HIGHLIGHT : CONFIG.COLOR.BALL;

    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    ctx.fill();

    if (ball.flashTimer > 0) ball.flashTimer--;
  }

  /** Raquetes amarelas de ambos os jogadores */
  function drawPaddles() {
    ctx.fillStyle = CONFIG.COLOR.PADDLE;

    // Sombra suave nas raquetes para dar profundidade
    ctx.shadowColor  = CONFIG.COLOR.HIGHLIGHT;
    ctx.shadowBlur   = 8;

    ctx.fillRect(paddleLeft.x,  paddleLeft.y,  paddleLeft.width,  paddleLeft.height);
    ctx.fillRect(paddleRight.x, paddleRight.y, paddleRight.width, paddleRight.height);

    ctx.shadowBlur = 0;  // reseta sombra
  }

  /** Placar no topo: pontos de cada jogador */
  function drawScore() {
    ctx.fillStyle    = CONFIG.COLOR.SCORE;
    ctx.font         = 'bold 48px "Share Tech Mono", monospace';
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'top';

    // Sombra azul para estilo arcade
    ctx.shadowColor = CONFIG.COLOR.SHADOW;
    ctx.shadowBlur  = 0;
    ctx.shadowOffsetX = 2;
    ctx.shadowOffsetY = 2;

    ctx.fillText(ScoreManager.p1, CONFIG.WIDTH / 4, 14);
    ctx.fillText(ScoreManager.p2, (CONFIG.WIDTH / 4) * 3, 14);

    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  }

  // ── Helpers de texto ────────────────────────────────────────

  /**
   * Desenha texto centralizado com sombra azul (estilo arcade).
   * @param {string} text
   * @param {number} y     — posição vertical
   * @param {string} color — cor principal
   * @param {string} font  — fonte CSS
   */
  function _drawCenteredText(text, y, color, font) {
    ctx.font         = font;
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';

    // Sombra
    ctx.fillStyle = CONFIG.COLOR.SHADOW;
    ctx.fillText(text, CONFIG.WIDTH / 2 + 2, y + 2);

    // Texto principal
    ctx.fillStyle = color;
    ctx.fillText(text, CONFIG.WIDTH / 2, y);
  }

  /** Overlay semitransparente escuro sobre o canvas inteiro */
  function _drawOverlay() {
    ctx.fillStyle = CONFIG.COLOR.OVERLAY;
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
  }

  // ── Telas de estado ─────────────────────────────────────────

  /** Menu inicial com opções de modo de jogo */
  function drawMainMenu() {
    clearCanvas();
    drawDivider();

    // Título
    _drawCenteredText('PONG', CONFIG.HEIGHT / 2 - 90,
      CONFIG.COLOR.HIGHLIGHT, 'bold 64px "Share Tech Mono", monospace');

    // Subtítulo com as cores
    _drawCenteredText('B R A S I L', CONFIG.HEIGHT / 2 - 44,
      CONFIG.COLOR.BALL, '18px "Share Tech Mono", monospace');

    // Opções do menu
    const options = GameStateManager.menuOptions;
    options.forEach((option, i) => {
      const y       = CONFIG.HEIGHT / 2 + 20 + i * 44;
      const selected = i === GameStateManager.menuIndex;
      const color   = selected ? CONFIG.COLOR.HIGHLIGHT : '#aaccaa';
      const prefix  = selected ? '▶  ' : '   ';
      const font    = selected
        ? 'bold 22px "Share Tech Mono", monospace'
        : '20px "Share Tech Mono", monospace';

      _drawCenteredText(prefix + option, y, color, font);
    });

    // Rodapé
    _setFooter('↑ ↓ para navegar   ENTER para selecionar');
  }

  /** Tela de vitória ao fim de uma partida */
  function drawGameOver(winnerName) {
    clearCanvas();
    drawDivider();
    drawPaddles();
    drawScore();

    _drawOverlay();

    _drawCenteredText('🏓', CONFIG.HEIGHT / 2 - 60,
      CONFIG.COLOR.BALL, '48px serif');

    _drawCenteredText(winnerName + ' VENCEU!', CONFIG.HEIGHT / 2,
      CONFIG.COLOR.HIGHLIGHT, 'bold 28px "Share Tech Mono", monospace');

    const hint = GameStateManager.mode === 'tournament'
      ? 'Pressione ESPAÇO para avançar no torneio'
      : 'Pressione ESPAÇO para nova partida';

    _drawCenteredText(hint, CONFIG.HEIGHT / 2 + 50,
      CONFIG.COLOR.TEXT, '16px "Share Tech Mono", monospace');

    _setFooter('', true);
  }

  /**
   * Tela de chaveamento do torneio.
   * Exibe todas as partidas da rodada atual com seus resultados.
   */
  function drawTournamentBracket() {
    clearCanvas();
    drawDivider();
    _drawOverlay();

    const roundName = TournamentManager.roundName;
    const matches   = TournamentManager.rounds[TournamentManager.currentRound];
    const curMatchIdx = TournamentManager.currentRound === 0
      ? TournamentManager.rounds[0].filter(m => m.winner).length
      : TournamentManager.rounds[TournamentManager.currentRound - 1]
          ? TournamentManager.rounds[TournamentManager.currentRound].filter(m => m.winner).length
          : 0;

    // Título da rodada
    _drawCenteredText(roundName, 50,
      CONFIG.COLOR.HIGHLIGHT, 'bold 26px "Share Tech Mono", monospace');

    // Lista de partidas
    matches.forEach((match, i) => {
      const y = 110 + i * 60;

      // Indicador de partida atual
      const isCurrent = !match.winner && i === matches.filter(m => m.winner).length;
      const color     = match.winner ? '#779977' : (isCurrent ? CONFIG.COLOR.HIGHLIGHT : CONFIG.COLOR.TEXT);
      const prefix    = isCurrent ? '▶ ' : '  ';

      let line;
      if (match.winner) {
        line = `✓ ${match.winner}`;
      } else {
        line = `${prefix}${match.p1}  vs  ${match.p2}`;
      }

      _drawCenteredText(line, y, color, '18px "Share Tech Mono", monospace');
    });

    _setFooter('Pressione ENTER para iniciar a próxima partida', true);
  }

  /** Tela de campeão ao fim do torneio */
  function drawTournamentChampion() {
    clearCanvas();
    drawDivider();
    _drawOverlay();

    _drawCenteredText('🏆', CONFIG.HEIGHT / 2 - 80,
      CONFIG.COLOR.BALL, '56px serif');

    _drawCenteredText('CAMPEÃO DO TORNEIO', CONFIG.HEIGHT / 2 - 20,
      CONFIG.COLOR.HIGHLIGHT, 'bold 24px "Share Tech Mono", monospace');

    _drawCenteredText(TournamentManager.champion, CONFIG.HEIGHT / 2 + 30,
      CONFIG.COLOR.TEXT, 'bold 32px "Share Tech Mono", monospace');

    _drawCenteredText('🇧🇷  PARABÉNS  🇧🇷', CONFIG.HEIGHT / 2 + 80,
      CONFIG.COLOR.HIGHLIGHT, '18px "Share Tech Mono", monospace');

    _setFooter('Pressione ENTER para voltar ao menu', true);
  }

  /** Tela de campo em jogo: campo + bola + raquetes + placar */
  function drawGame() {
    clearCanvas();
    drawDivider();
    drawScore();
    drawPaddles();
    drawBall();
  }

  // ── Rodapé HTML ─────────────────────────────────────────────

  /** Atualiza o texto do rodapé HTML */
  function _setFooter(text, withBlink = false) {
    const el = document.getElementById('footerMessage');
    el.textContent = text;
    el.className = withBlink ? 'blink' : '';
  }

  /** Atualiza os labels dos jogadores no cabeçalho HTML */
  function updatePlayerLabels(name1, name2) {
    document.getElementById('labelP1').textContent = name1;
    document.getElementById('labelP2').textContent = name2;
  }

  // ── API pública ──────────────────────────────────────────────

  return {
    clearCanvas,
    drawGame,
    drawMainMenu,
    drawGameOver,
    drawTournamentBracket,
    drawTournamentChampion,
    updatePlayerLabels,
    _setFooter,
  };
})();


/* ============================================================
   8. Physics — Movimento, colisão e reset da bola/raquetes
   ============================================================ */

const Physics = (() => {

  /** Utilitário: limita valor entre min e max */
  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  /** Move raquetes conforme teclas pressionadas */
  function movePaddles() {
    // Jogador 1: W / S
    if (InputManager.isHeld('w') || InputManager.isHeld('W')) {
      paddleLeft.dy = -CONFIG.PADDLE_SPEED;
    } else if (InputManager.isHeld('s') || InputManager.isHeld('S')) {
      paddleLeft.dy =  CONFIG.PADDLE_SPEED;
    } else {
      paddleLeft.dy = 0;
    }

    // Jogador 2: ↑ / ↓
    if (InputManager.isHeld('ArrowUp')) {
      paddleRight.dy = -CONFIG.PADDLE_SPEED;
    } else if (InputManager.isHeld('ArrowDown')) {
      paddleRight.dy =  CONFIG.PADDLE_SPEED;
    } else {
      paddleRight.dy = 0;
    }

    // Aplica e limita ao canvas
    paddleLeft.y  = clamp(paddleLeft.y  + paddleLeft.dy,  0, CONFIG.HEIGHT - paddleLeft.height);
    paddleRight.y = clamp(paddleRight.y + paddleRight.dy, 0, CONFIG.HEIGHT - paddleRight.height);
  }

  /** Move a bola e rebate nas paredes superior/inferior */
  function moveBall() {
    ball.x += ball.vx;
    ball.y += ball.vy;

    if (ball.y - ball.radius <= 0) {
      ball.y  = ball.radius;
      ball.vy = Math.abs(ball.vy);
    }

    if (ball.y + ball.radius >= CONFIG.HEIGHT) {
      ball.y  = CONFIG.HEIGHT - ball.radius;
      ball.vy = -Math.abs(ball.vy);
    }
  }

  /**
   * Reflexo angular: inverte vx e ajusta vy pelo ponto de impacto.
   * Bateu na ponta → ângulo alto; centro → ângulo baixo.
   */
  function _reflectBall(paddle) {
    const hitPos   = (ball.y - (paddle.y + paddle.height / 2)) / (paddle.height / 2);
    const maxAngle = Math.PI / 3;  // 60°
    const angle    = hitPos * maxAngle;
    const speed    = Math.sqrt(ball.vx ** 2 + ball.vy ** 2) + CONFIG.BALL_SPEED_INCREMENT;
    const dir      = ball.vx < 0 ? 1 : -1;

    ball.vx = dir * speed * Math.cos(angle);
    ball.vy = speed * Math.sin(angle);
  }

  /**
   * Detecta colisão bola ↔ raquetes usando swept detection.
   *
   * O problema de "tunneling" ocorre quando a bola é rápida o suficiente
   * para atravessar a raquete inteira em um único frame — a checagem de
   * posição pontual não detecta porque a bola já passou para o outro lado.
   *
   * Solução: comparar a posição X do frame ANTERIOR (prevX) com a atual.
   * Se a bola cruzou o plano da raquete nesse intervalo, e o Y estava
   * dentro da altura da raquete, houve colisão — independente da velocidade.
   */
  function detectCollisions() {
    const prevX = ball.x - ball.vx;  // posição X no frame anterior

    // ── Raquete esquerda ──
    const leftEdge = paddleLeft.x + paddleLeft.width;
    if (
      ball.vx < 0 &&
      prevX - ball.radius >= leftEdge &&   // estava à direita no frame anterior
      ball.x - ball.radius <= leftEdge     // cruzou o plano agora
    ) {
      if (
        ball.y >= paddleLeft.y - ball.radius &&
        ball.y <= paddleLeft.y + paddleLeft.height + ball.radius
      ) {
        ball.x = leftEdge + ball.radius;
        _reflectBall(paddleLeft);
      }
    }

    // ── Raquete direita ──
    const rightEdge = paddleRight.x;
    if (
      ball.vx > 0 &&
      prevX + ball.radius <= rightEdge &&  // estava à esquerda no frame anterior
      ball.x + ball.radius >= rightEdge    // cruzou o plano agora
    ) {
      if (
        ball.y >= paddleRight.y - ball.radius &&
        ball.y <= paddleRight.y + paddleRight.height + ball.radius
      ) {
        ball.x = rightEdge - ball.radius;
        _reflectBall(paddleRight);
      }
    }
  }

  /**
   * Verifica se a bola saiu pelos lados.
   * Retorna 1 (ponto p1), 2 (ponto p2) ou null.
   */
  function checkScoring() {
    if (ball.x + ball.radius < 0)            return 2;  // bola saiu pela esquerda
    if (ball.x - ball.radius > CONFIG.WIDTH) return 1;  // bola saiu pela direita
    return null;
  }

  /** Reseta bola ao centro com direção aleatória */
  function resetBall() {
    ball.x = CONFIG.WIDTH  / 2;
    ball.y = CONFIG.HEIGHT / 2;

    const dir   = Math.random() < 0.5 ? 1 : -1;
    const angle = (Math.random() * Math.PI) / 4 - Math.PI / 8;

    ball.vx = dir * CONFIG.BALL_SPEED_X * Math.cos(angle);
    ball.vy = CONFIG.BALL_SPEED_Y * Math.sin(angle);
  }

  /** Reposiciona raquetes no centro */
  function resetPaddles() {
    paddleLeft.y  = CONFIG.HEIGHT / 2 - CONFIG.PADDLE_HEIGHT / 2;
    paddleRight.y = CONFIG.HEIGHT / 2 - CONFIG.PADDLE_HEIGHT / 2;
  }

  return { movePaddles, moveBall, detectCollisions, checkScoring, resetBall, resetPaddles };
})();


/* ============================================================
   9. GameLoop — Loop principal com máquina de estados
   ============================================================ */

/**
 * Variáveis internas do loop
 */
let _loopId         = null;    // ID do requestAnimationFrame ativo
let _pointPauseTimer = 0;      // frames restantes de pausa pós-ponto
let _gameWinner     = null;    // vencedor da partida atual (nome)

/**
 * Prepara uma nova partida: zera placar, reseta posições, atualiza labels.
 * @param {string} name1 — nome do Jogador 1 (esquerda)
 * @param {string} name2 — nome do Jogador 2 (direita)
 */
function prepareMatch(name1, name2) {
  ScoreManager.reset();
  Physics.resetBall();
  Physics.resetPaddles();
  _gameWinner = null;
  Renderer.updatePlayerLabels(name1, name2);
  Renderer._setFooter('Primeiro a 11 pontos (diferença de 2) vence');
}

/**
 * Loop principal chamado a cada frame.
 * Delega comportamento ao estado atual.
 */
function gameLoop() {
  const state = GameStateManager.state;

  // ── MAIN_MENU ──────────────────────────────────────────────
  if (state === 'MAIN_MENU') {
    if (InputManager.consumeKey('ArrowUp'))   GameStateManager.moveMenuUp();
    if (InputManager.consumeKey('ArrowDown')) GameStateManager.moveMenuDown();

    if (InputManager.consumeKey('Enter')) {
      const selected = GameStateManager.menuIndex;

      if (selected === 0) {
        // Partida rápida
        GameStateManager.setMode('quick');
        prepareMatch('JOGADOR 1', 'JOGADOR 2');
        GameStateManager.transition('PLAYING');
      } else {
        // Modo torneio
        GameStateManager.setMode('tournament');
        TournamentManager.init();
        GameStateManager.transition('TOURNAMENT_BRACKET');
      }
    }

    Renderer.drawMainMenu();
  }

  // ── PLAYING ────────────────────────────────────────────────
  else if (state === 'PLAYING') {
    // Pausa breve após ponto antes de servir novamente
    if (_pointPauseTimer > 0) {
      _pointPauseTimer--;
      Renderer.drawGame();
      _loopId = requestAnimationFrame(gameLoop);
      return;
    }

    // Atualiza física
    Physics.movePaddles();
    Physics.moveBall();
    Physics.detectCollisions();

    // Verifica pontuação
    const scorer = Physics.checkScoring();
    if (scorer !== null) {
      ScoreManager.addPoint(scorer);
      ball.flashTimer = 20;   // inicia efeito de flash

      const winner = ScoreManager.getWinner();
      if (winner !== null) {
        // Alguém venceu a partida
        const match = GameStateManager.mode === 'tournament'
          ? TournamentManager.currentMatch()
          : null;
        _gameWinner = match
          ? (winner === 1 ? match.p1 : match.p2)
          : `JOGADOR ${winner}`;
        GameStateManager.transition('GAME_OVER');
      } else {
        // Ponto marcado, partida continua — pausa breve
        _pointPauseTimer = Math.round(CONFIG.PAUSE_AFTER_POINT / 16.67);
        Physics.resetBall();
      }
    }

    Renderer.drawGame();
  }

  // ── GAME_OVER ──────────────────────────────────────────────
  else if (state === 'GAME_OVER') {
    Renderer.drawGameOver(_gameWinner);

    if (InputManager.consumeKey(' ')) {
      if (GameStateManager.mode === 'tournament') {
        // Registra vencedor no torneio
        const match = TournamentManager.currentMatch();
        const side  = _gameWinner === match.p1 ? 1 : 2;

        // Verifica se é a final (apenas 1 partida na rodada)
        const isFinal = TournamentManager.rounds[TournamentManager.currentRound].length === 1;

        if (isFinal) {
          TournamentManager.registerChampion(side);
          GameStateManager.transition('TOURNAMENT_CHAMPION');
        } else {
          TournamentManager.registerWinner(side);
          GameStateManager.transition('TOURNAMENT_BRACKET');
        }
      } else {
        // Partida rápida — reinicia
        prepareMatch('JOGADOR 1', 'JOGADOR 2');
        GameStateManager.transition('PLAYING');
      }
    }
  }

  // ── TOURNAMENT_BRACKET ─────────────────────────────────────
  else if (state === 'TOURNAMENT_BRACKET') {
    Renderer.drawTournamentBracket();

    if (InputManager.consumeKey('Enter')) {
      const match = TournamentManager.currentMatch();
      prepareMatch(match.p1, match.p2);
      GameStateManager.transition('PLAYING');
    }
  }

  // ── TOURNAMENT_CHAMPION ────────────────────────────────────
  else if (state === 'TOURNAMENT_CHAMPION') {
    Renderer.drawTournamentChampion();

    if (InputManager.consumeKey('Enter')) {
      GameStateManager.transition('MAIN_MENU');
    }
  }

  _loopId = requestAnimationFrame(gameLoop);
}


/* ============================================================
   10. INIT — Ponto de entrada: inicia o loop
   ============================================================ */

// Cancela qualquer loop anterior (precaução contra chamadas duplas)
if (_loopId) cancelAnimationFrame(_loopId);

// Renderização inicial do menu e início do loop
Renderer.drawMainMenu();
_loopId = requestAnimationFrame(gameLoop);