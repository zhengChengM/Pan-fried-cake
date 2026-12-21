/**
 * 对局编排：把「逻辑层 PancakeGame」和「表现层 PancakeStackView / UIManager」串起来。
 * 所有输入都先过 StateMachine，动画期间统一锁输入。
 */

import { _decorator, Component, Graphics, Node, UITransform } from 'cc';
import { AudioManager } from '../audio/AudioManager';
import { DifficultyKey, GameMode, PancakeGame, generatePuzzle, getDifficulty } from '../core/PancakeGame';
import { StateMachine } from '../core/StateMachine';
import { saveBest } from '../core/Storage';
import { submitCloudBest, submitScore } from '../platform/LeaderboardService';
import { vibrateShort } from '../platform/PlatformAdapter';
import { createNode, drawVerticalGradient, hexColor } from '../ui/UIFactory';
import { UIManager } from '../ui/UIManager';
import { burstConfetti } from './Confetti';
import { PancakeStackView } from './PancakeStackView';

const { ccclass } = _decorator;

/** 顶部 HUD 占用的高度 */
const HUD_TOP_INSET = 172;
/** 底部按钮区占用的高度 */
const HUD_BOTTOM_INSET = 196;
/** 点击后高亮时长，随后才开始翻转 */
const HIGHLIGHT_TIME = 0.1;

@ccclass('GameScene')
export class GameScene extends Component {
    private ui!: UIManager;
    private stackView!: PancakeStackView;
    private fxLayer!: Node;
    private readonly fsm = new StateMachine();
    private game: PancakeGame | null = null;
    private lastPuzzle: number[] | null = null;
    private diff: DifficultyKey = 'easy';
    private mode: GameMode = 'classic';
    private sfx: AudioManager | null = null;
    private bg: Graphics | null = null;
    private width = 720;
    private height = 1280;

    /** 本局开始时间戳（毫秒），用于时间榜计时 */
    private roundStartMs = 0;
    /** 上一帧写入 HUD 的用时，避免每帧刷 Label */
    private hudTimeMs = -1;

    init(canvas: Node, sfx: AudioManager): void {
        this.sfx = sfx;
        const canvasSize = canvas.getComponent(UITransform)!.contentSize;
        const tr = this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform);
        tr.setContentSize(canvasSize.width, canvasSize.height);
        this.node.setPosition(0, 0, 0);

        const bgNode = createNode('Background', this.node);
        this.bg = bgNode.addComponent(Graphics);

        const stackNode = createNode('Stack', this.node);
        this.stackView = stackNode.addComponent(PancakeStackView);
        this.stackView.onTap = (k) => this.onTap(k);

        this.ui = new UIManager(this.node);
        this.ui.callbacks = {
            onSelectDifficulty: (diff, mode) => this.startRound(diff, mode),
            onBackToMenu: () => this.backToMenu(),
            onUndo: () => this.undo(),
            onRestart: () => this.restart(),
            onNextRound: () => this.startRound(this.diff, this.mode),
            onRetry: () => this.restart(),
        };

        // 撒花单独一层，保证盖在弹窗之上
        this.fxLayer = createNode('Fx', this.node);

        this.relayout(canvasSize.width, canvasSize.height);
        this.ui.setHudVisible(false);
        this.ui.showMenu();
        this.fsm.set('menu');
    }

    /** 屏幕尺寸变化（全面屏/刘海屏、浏览器拉伸）时重新排版 */
    relayout(width: number, height: number): void {
        this.width = width;
        this.height = height;
        this.node.getComponent(UITransform)?.setContentSize(width, height);

        if (this.bg) {
            this.bg.clear();
            drawVerticalGradient(this.bg, width + 8, height + 8, hexColor('#2A1E1A'), hexColor('#150E0C'));
        }

        const areaTop = height / 2 - HUD_TOP_INSET;
        const areaBottom = -height / 2 + HUD_BOTTOM_INSET;
        const areaHeight = Math.max(260, areaTop - areaBottom);
        this.stackView.node.setPosition(0, (areaTop + areaBottom) / 2, 0);
        this.stackView.setArea(width, areaHeight);

        this.ui.relayout(width, height);
    }

    // ------------------------------------------------------------ 对局流程

    /** 计时：只在十分位变化时刷新 HUD，避免每帧重建 Label */
    update(_dt: number): void {
        const game = this.game;
        if (!game || game.solved || game.outOfBudget) {
            return;
        }
        const elapsed = Date.now() - this.roundStartMs;
        if (Math.floor(elapsed / 100) === Math.floor(this.hudTimeMs / 100)) {
            return;
        }
        this.hudTimeMs = elapsed;
        this.ui.setTime(elapsed);
    }

    startRound(diff: DifficultyKey, mode: GameMode): void {
        this.unscheduleAllCallbacks();
        this.diff = diff;
        this.mode = mode;

        this.game = new PancakeGame(generatePuzzle(diff, Math.random, this.lastPuzzle), mode);
        this.lastPuzzle = this.game.stack.slice();
        this.roundStartMs = Date.now();
        this.hudTimeMs = -1;
        this.stackView.build(this.game.stack);
        this.stackView.clearHighlight();
        this.stackView.setInteractive(true);

        this.ui.hideMenu();
        this.ui.hidePopups();
        this.ui.setHudVisible(true);
        this.ui.setUndoEnabled(false);
        this.ui.setRestartEnabled(true);
        this.ui.setTime(0);
        this.updateHud();
        this.fsm.set('idle');
    }

    private onTap(k: number): void {
        if (!this.game || !this.fsm.canInteract) {
            return;
        }
        // k = 1 表示点的是最顶上的煎饼，按规则不翻转、不计步
        if (k < 2) {
            return;
        }

        this.fsm.set('busy');
        this.stackView.setInteractive(false);
        this.stackView.highlightTop(k, true);
        this.scheduleOnce(() => this.performFlip(k), HIGHLIGHT_TIME);
    }

    private performFlip(k: number): void {
        const game = this.game;
        if (!game) {
            return;
        }
        if (!game.flip(k)) {
            this.stackView.clearHighlight();
            this.stackView.setInteractive(true);
            this.fsm.set('idle');
            return;
        }
        this.updateHud();
        this.ui.bounceSteps();
        this.ui.setUndoEnabled(false);
        this.sfx?.play('flip');
        vibrateShort();
        this.stackView.playFlip(k, () => this.afterMove());
    }

    private afterMove(): void {
        const game = this.game;
        if (!game) {
            return;
        }
        if (game.solved) {
            this.onSolved();
            return;
        }
        if (game.outOfBudget) {
            this.onFailed();
            return;
        }
        this.stackView.setInteractive(true);
        this.ui.setUndoEnabled(game.canUndo);
        this.fsm.set('idle');
    }

    private onSolved(): void {
        const game = this.game!;
        this.fsm.set('won');
        this.stackView.setInteractive(false);
        this.updateHud();

        // 结算用时：从开局到最后一翻完成
        const elapsedMs = Math.max(1, Date.now() - this.roundStartMs);
        this.hudTimeMs = elapsedMs;
        this.ui.setTime(elapsedMs);

        const newRecord = saveBest(this.diff, this.mode, { stars: game.stars, steps: game.moves, timeMs: elapsedMs });
        this.sfx?.play('win');
        vibrateShort();
        burstConfetti(this.fxLayer, this.width, this.height);

        // 云端榜单：上报失败静默，不阻塞结算；好友榜只在刷新本地记录时写关系链
        submitScore({ difficulty: this.diff, mode: this.mode, steps: game.moves, timeMs: elapsedMs }).catch(() => undefined);
        if (newRecord) {
            submitCloudBest(this.diff, this.mode, game.moves, elapsedMs).catch(() => undefined);
        }

        this.stackView.playWin(() => {
            this.ui.showWin(game.stars, game.moves, game.optimal, newRecord, elapsedMs);
        });
    }

    private onFailed(): void {
        const game = this.game!;
        this.fsm.set('failed');
        this.stackView.setInteractive(false);
        this.ui.setUndoEnabled(false);
        this.sfx?.play('fail');
        this.ui.showFail(game.optimal, game.budget);
    }

    private undo(): void {
        const game = this.game;
        if (!game || !this.fsm.canInteract || !game.canUndo) {
            return;
        }
        game.undo();
        this.stackView.build(game.stack);
        this.stackView.setInteractive(true);
        this.updateHud();
        this.ui.setUndoEnabled(game.canUndo);
        this.sfx?.play('tap');
    }

    private restart(): void {
        const game = this.game;
        if (!game) {
            return;
        }
        this.unscheduleAllCallbacks();
        this.ui.hidePopups();
        game.reset();
        this.roundStartMs = Date.now();
        this.hudTimeMs = -1;
        this.stackView.build(game.stack);
        this.stackView.clearHighlight();
        this.stackView.setInteractive(true);
        this.ui.setUndoEnabled(false);
        this.ui.setTime(0);
        this.updateHud();
        this.fsm.set('idle');
    }

    private backToMenu(): void {
        this.unscheduleAllCallbacks();
        this.game = null;
        this.fsm.set('menu');
        this.ui.hidePopups();
        this.ui.setHudVisible(false);
        this.stackView.build([]);
        this.ui.showMenu();
    }

    private updateHud(): void {
        const game = this.game;
        if (!game) {
            return;
        }
        const cfg = getDifficulty(this.diff);
        this.ui.setHud(cfg.name, game.size, game.moves, game.optimal, game.budget);
    }
}
