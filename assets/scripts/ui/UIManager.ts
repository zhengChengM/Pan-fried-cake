/**
 * 界面层：HUD（顶部信息 + 底部按钮）、难度选择、过关弹窗、失败弹窗。
 * 全部由代码创建，不依赖预制体；GameScene 只负责调这里的方法。
 */

import { BlockInputEvents, Color, Graphics, Label, Node, Tween, tween, UITransform, Vec3 } from 'cc';
import { DIFFICULTIES, DifficultyConfig, DifficultyKey, GameMode } from '../core/PancakeGame';
import { loadBestStars } from '../core/Storage';
import { ButtonView, createLabel, createNode, createPanel, drawRoundRect, drawVerticalGradient, formatDuration, hexColor } from './UIFactory';
import { LeaderboardPanel } from './LeaderboardPanel';

const COLOR_BG_TOP = '#2A1E1A';
const COLOR_BG_BOTTOM = '#150E0C';
const COLOR_CARD = '#2E2521';
const COLOR_CARD_BORDER = '#4A3830';
const COLOR_TEXT = '#F6E9D8';
const COLOR_TEXT_DIM = '#B9A695';
const COLOR_PRIMARY = '#E0913F';
const COLOR_DANGER = '#D2555A';
const COLOR_STAR_ON = '#FFC94D';
const COLOR_STAR_OFF = '#4A3D37';
const COLOR_BLOCK = '#3A2F29';

export interface UIManagerCallbacks {
    onSelectDifficulty(diff: DifficultyKey, mode: GameMode): void;
    onBackToMenu(): void;
    onUndo(): void;
    onRestart(): void;
    onNextRound(): void;
    onRetry(): void;
}

/** 难度卡片 */
class DifficultyCard {
    readonly node: Node;
    private readonly nameLabel: Label;
    private readonly countLabel: Label;
    private readonly bestLabel: Label;
    private readonly accent: Color;

    constructor(parent: Node, cfg: DifficultyConfig, onPick: () => void) {
        const width = 312;
        const height = 168;
        this.accent = hexColor(cfg.accent);
        this.node = createPanel(parent, width, height, 24, hexColor(COLOR_CARD), hexColor(COLOR_CARD_BORDER));

        // 左侧色条，用难度强调色区分卡片
        const bar = createNode('Accent', this.node, 10, height - 48);
        const barGraphics = bar.addComponent(Graphics);
        drawRoundRect(barGraphics, 10, height - 48, 5, this.accent);
        bar.setPosition(new Vec3(-width / 2 + 22, 0, 0));

        // 文字块固定宽度 220、左对齐，保证三行文字左侧严格对齐
        const textX = 2;
        this.nameLabel = createLabel(this.node, cfg.name, 36, hexColor(COLOR_TEXT), { bold: true, align: 'left', width: 220 });
        this.nameLabel.node.setPosition(new Vec3(textX, 30, 0));

        this.countLabel = createLabel(this.node, `${cfg.minCount}–${cfg.maxCount} 个煎饼`, 22, hexColor(COLOR_TEXT_DIM), {
            align: 'left',
            width: 220,
        });
        this.countLabel.node.setPosition(new Vec3(textX, -16, 0));

        this.bestLabel = createLabel(this.node, '', 22, hexColor(COLOR_STAR_ON), { align: 'left', width: 220 });
        this.bestLabel.node.setPosition(new Vec3(textX, -52, 0));

        this.node.on(Node.EventType.TOUCH_END, onPick, this);
        this.refresh(0);
    }

    refresh(stars: number): void {
        if (stars <= 0) {
            this.bestLabel.string = '暂无记录';
            this.bestLabel.color = hexColor(COLOR_TEXT_DIM);
            return;
        }
        this.bestLabel.string = '★'.repeat(stars) + '☆'.repeat(3 - stars);
        this.bestLabel.color = hexColor(COLOR_STAR_ON);
    }
}

export class UIManager {
    callbacks: UIManagerCallbacks | null = null;

    private readonly root: Node;
    private width = 720;
    private height = 1280;

    private readonly hudLayer: Node;
    private readonly menuLayer: Node;
    private readonly winLayer: Node;
    private readonly failLayer: Node;

    private difficultyLabel!: Label;
    private stepsLabel!: Label;
    private undoButton!: ButtonView;
    private restartButton!: ButtonView;
    private backButton!: ButtonView;
    private leaderboardButton!: ButtonView;
    private leaderboard!: LeaderboardPanel;

    /** HUD 当前数值，时间和步数都从这里拼字符串，避免互相覆盖 */
    private hudDiffName = '';
    private hudCount = 0;
    private hudMoves = 0;
    private hudOptimal = 0;
    private hudBudget = Number.POSITIVE_INFINITY;
    private hudTimeMs = 0;

    private mode: GameMode = 'classic';
    private modeButtons: { classic: ButtonView; limited: ButtonView } = {} as any;
    private cards: DifficultyCard[] = [];

    private winTitle!: Label;
    private winStars: Label[] = [];
    private winDetail!: Label;
    private winRecord!: Label;
    private failDetail!: Label;
    private winCard!: Node;
    private failCard!: Node;

    constructor(root: Node) {
        this.root = root;

        // HUD 不拦截点击，否则会挡住下面的煎饼；三个弹窗层需要拦截
        this.hudLayer = this.createLayer('HUD', false);
        this.menuLayer = this.createLayer('Menu', true);
        this.winLayer = this.createLayer('Win', true);
        this.failLayer = this.createLayer('Fail', true);

        this.buildHud();
        this.buildMenu();
        this.buildWinPanel();
        this.buildFailPanel();
        this.leaderboard = new LeaderboardPanel(this.root, this.width, this.height);

        this.hideMenu();
        this.hidePopups();
    }

    // ---------------------------------------------------------------- 布局

    relayout(width: number, height: number): void {
        this.width = width;
        this.height = height;
        for (const layer of [this.hudLayer, this.menuLayer, this.winLayer, this.failLayer]) {
            layer.getComponent(UITransform)?.setContentSize(width, height);
        }
        this.layoutHud();
        this.layoutMenu();
        this.leaderboard.relayout(width, height);
    }

    // ---------------------------------------------------------------- HUD

    /** 更新顶部信息；budget 为 Infinity 时只显示最优步数 */
    setHud(diffName: string, count: number, moves: number, optimal: number, budget: number): void {
        this.hudDiffName = diffName;
        this.hudCount = count;
        this.hudMoves = moves;
        this.hudOptimal = optimal;
        this.hudBudget = budget;
        this.renderHud();
    }

    /** 刷新本局用时（毫秒），由 GameScene 每十分之一秒调用一次 */
    setTime(timeMs: number): void {
        this.hudTimeMs = Math.max(0, timeMs);
        this.renderHud();
    }

    private renderHud(): void {
        this.difficultyLabel.string = `${this.hudDiffName} · ${this.hudCount} 个煎饼`;
        const timeText = `　用时 ${formatDuration(this.hudTimeMs)}`;
        if (Number.isFinite(this.hudBudget)) {
            this.stepsLabel.string = `步数 ${this.hudMoves} / 预算 ${this.hudBudget}　最优 ${this.hudOptimal}${timeText}`;
            this.stepsLabel.color = hexColor(this.hudMoves >= this.hudBudget ? COLOR_DANGER : COLOR_TEXT);
        } else {
            this.stepsLabel.string = `步数 ${this.hudMoves} / 最优 ${this.hudOptimal}${timeText}`;
            this.stepsLabel.color = hexColor(COLOR_TEXT);
        }
    }

    bounceSteps(): void {
        const node = this.stepsLabel.node;
        Tween.stopAllByTarget(node);
        node.setScale(1, 1, 1);
        tween(node)
            .to(0.08, { scale: new Vec3(1.16, 1.16, 1) }, { easing: 'quadOut' })
            .to(0.12, { scale: new Vec3(1, 1, 1) }, { easing: 'quadIn' })
            .start();
    }

    setUndoEnabled(enabled: boolean): void {
        this.undoButton.setEnabled(enabled);
    }

    setRestartEnabled(enabled: boolean): void {
        this.restartButton.setEnabled(enabled);
    }

    setHudVisible(visible: boolean): void {
        this.hudLayer.active = visible;
    }

    // ---------------------------------------------------------------- 难度选择

    showMenu(): void {
        this.refreshCards();
        this.menuLayer.active = true;
        this.setMode(this.mode);
    }

    hideMenu(): void {
        this.menuLayer.active = false;
    }

    get menuVisible(): boolean {
        return this.menuLayer.active;
    }

    setMode(mode: GameMode): void {
        this.mode = mode;
        this.modeButtons.classic.setFill(mode === 'classic' ? COLOR_PRIMARY : COLOR_BLOCK);
        this.modeButtons.limited.setFill(mode === 'limited' ? COLOR_PRIMARY : COLOR_BLOCK);
    }

    // ---------------------------------------------------------------- 弹窗

    showWin(stars: number, moves: number, optimal: number, newRecord: boolean, timeMs: number): void {
        this.winTitle.string = stars > 0 ? '过关！' : '勉强过关';
        for (let i = 0; i < 3; i++) {
            const on = i < stars;
            this.winStars[i].string = on ? '★' : '☆';
            this.winStars[i].color = hexColor(on ? COLOR_STAR_ON : COLOR_STAR_OFF);
        }
        this.winDetail.string = `本局 ${moves} 步 · 用时 ${formatDuration(timeMs)}\n最优 ${optimal} 步`;
        this.winRecord.string = newRecord ? '刷新了最佳记录！' : '';
        this.winLayer.active = true;
        this.popIn(this.winCard);
    }

    showFail(optimal: number, budget: number): void {
        this.failDetail.string = `步数用尽（预算 ${budget} 步）\n最优解法只要 ${optimal} 步`;
        this.failLayer.active = true;
        this.popIn(this.failCard);
    }

    hidePopups(): void {
        this.winLayer.active = false;
        this.failLayer.active = false;
    }

    /** 弹窗卡片弹出动画 */
    private popIn(node: Node): void {
        Tween.stopAllByTarget(node);
        node.setScale(0.88, 0.88, 1);
        tween(node).to(0.2, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    }

    // ---------------------------------------------------------------- 构建

    private createLayer(name: string, blockInput: boolean): Node {
        const layer = createNode(name, this.root, this.width, this.height);
        if (blockInput) {
            layer.addComponent(BlockInputEvents);
        }
        return layer;
    }

    private buildHud(): void {
        this.difficultyLabel = createLabel(this.hudLayer, '', 34, hexColor(COLOR_TEXT), { bold: true });
        this.stepsLabel = createLabel(this.hudLayer, '', 26, hexColor(COLOR_TEXT_DIM));

        const bottom = createNode('BottomBar', this.hudLayer, this.width, 200);
        this.undoButton = new ButtonView(bottom, '撤销', 190, 88, { fill: COLOR_BLOCK, fontSize: 30 });
        this.undoButton.onClick(() => this.callbacks?.onUndo());

        this.restartButton = new ButtonView(bottom, '重开', 190, 88, { fill: COLOR_BLOCK, fontSize: 30 });
        this.restartButton.onClick(() => this.callbacks?.onRestart());

        this.backButton = new ButtonView(bottom, '返回', 190, 88, { fill: COLOR_BLOCK, fontSize: 30 });
        this.backButton.onClick(() => this.callbacks?.onBackToMenu());

        this.layoutHud();
    }

    private layoutHud(): void {
        const halfH = this.height / 2;
        this.difficultyLabel.node.setPosition(0, halfH - 70, 0);
        this.stepsLabel.node.setPosition(0, halfH - 126, 0);

        const bottom = this.hudLayer.getChildByName('BottomBar');
        if (bottom) {
            bottom.setPosition(0, -halfH + 100, 0);
            const gap = 26;
            const totalWidth = 190 * 3 + gap * 2;
            const startX = -totalWidth / 2 + 95;
            this.undoButton.node.setPosition(startX, 0, 0);
            this.restartButton.node.setPosition(startX + 190 + gap, 0, 0);
            this.backButton.node.setPosition(startX + (190 + gap) * 2, 0, 0);
        }
    }

    private buildMenu(): void {
        const bg = createNode('MenuBg', this.menuLayer, 0, 0);
        const g = bg.addComponent(Graphics);
        drawVerticalGradient(g, 900, 2200, hexColor(COLOR_BG_TOP, 250), hexColor(COLOR_BG_BOTTOM, 250));
        bg.setPosition(0, 0, 0);

        const title = createLabel(this.menuLayer, '煎饼排序', 72, hexColor(COLOR_TEXT), { bold: true });
        title.node.setPosition(0, 440, 0);

        const subtitle = createLabel(this.menuLayer, '点击一块煎饼，它和上面的会一起翻面', 24, hexColor(COLOR_TEXT_DIM));
        subtitle.node.setPosition(0, 372, 0);

        const tip = createLabel(this.menuLayer, '目标：从小到大，小的在上', 22, hexColor(COLOR_TEXT_DIM));
        tip.node.setPosition(0, 330, 0);

        const tabBar = createNode('Tabs', this.menuLayer, this.width, 100);
        const classic = new ButtonView(tabBar, '基础翻转', 260, 76, { fill: COLOR_PRIMARY, fontSize: 28 });
        classic.onClick(() => {
            this.setMode('classic');
            this.flashTabs();
        });
        const limited = new ButtonView(tabBar, '限步挑战', 260, 76, { fill: COLOR_BLOCK, fontSize: 28 });
        limited.onClick(() => {
            this.setMode('limited');
            this.flashTabs();
        });
        classic.node.setPosition(-140, 0, 0);
        limited.node.setPosition(140, 0, 0);
        this.modeButtons = { classic, limited };

        const grid = createNode('Cards', this.menuLayer, this.width, 0);
        for (let i = 0; i < DIFFICULTIES.length; i++) {
            const cfg = DIFFICULTIES[i];
            const card = new DifficultyCard(grid, cfg, () => {
                this.callbacks?.onSelectDifficulty(cfg.key, this.mode);
            });
            this.cards.push(card);
        }

        const footer = createLabel(this.menuLayer, '单局一般只要 10–30 秒，慢慢想也没关系', 20, hexColor(COLOR_TEXT_DIM));
        footer.node.setPosition(0, -this.height / 2 + 80, 0);
        footer.node.name = 'Footer';

        this.leaderboardButton = new ButtonView(this.menuLayer, '排行榜', 300, 84, { fill: COLOR_BLOCK, fontSize: 30 });
        this.leaderboardButton.onClick(() => this.leaderboard.show());
        this.leaderboardButton.node.name = 'LeaderboardBtn';

        this.layoutMenu();
    }

    private layoutMenu(): void {
        const halfH = this.height / 2;

        const labels = this.menuLayer.children.filter((c) => c.getComponent(Label) !== null);
        // 标题 / 副标题 / 提示 / 页脚，按创建顺序排布
        if (labels.length >= 4) {
            labels[0].setPosition(0, halfH - 190, 0);
            labels[1].setPosition(0, halfH - 262, 0);
            labels[2].setPosition(0, halfH - 306, 0);
            labels[3].setPosition(0, -halfH + 80, 0);
        }

        const tabs = this.menuLayer.getChildByName('Tabs');
        if (tabs) {
            tabs.setPosition(0, halfH - 400, 0);
        }

        const grid = this.menuLayer.getChildByName('Cards');
        if (grid) {
            const cardW = 312;
            const gapX = 24;
            const rowGap = 24;
            const firstRowY = halfH - 520;
            for (let i = 0; i < this.cards.length; i++) {
                const col = i % 2;
                const row = Math.floor(i / 2);
                this.cards[i].node.setPosition(-cardW / 2 - gapX / 2 + col * (cardW + gapX), firstRowY - row * (168 + rowGap), 0);
            }
        }

        if (this.leaderboardButton) {
            this.leaderboardButton.node.setPosition(0, -halfH + 200, 0);
        }

        const bg = this.menuLayer.getChildByName('MenuBg');
        if (bg) {
            const g = bg.getComponent(Graphics);
            if (g) {
                g.clear();
                drawVerticalGradient(g, this.width + 200, this.height + 200, hexColor(COLOR_BG_TOP, 252), hexColor(COLOR_BG_BOTTOM, 252));
            }
        }
    }

    private flashTabs(): void {
        for (const key of ['classic', 'limited'] as const) {
            const button = this.modeButtons[key];
            Tween.stopAllByTarget(button.node);
            button.node.setScale(1, 1, 1);
            tween(button.node)
                .to(0.07, { scale: new Vec3(0.94, 0.94, 1) })
                .to(0.1, { scale: new Vec3(1, 1, 1) })
                .start();
        }
    }

    private refreshCards(): void {
        for (let i = 0; i < this.cards.length; i++) {
            this.cards[i].refresh(loadBestStars(DIFFICULTIES[i].key));
        }
    }

    private buildWinPanel(): void {
        const dim = createNode('Dim', this.winLayer, 0, 0);
        const dimG = dim.addComponent(Graphics);
        dimG.fillColor = new Color(0, 0, 0, 170);
        dimG.rect(-2000, -2000, 4000, 4000);
        dimG.fill();

        const card = createPanel(this.winLayer, 580, 620, 32, hexColor('#312723'), hexColor(COLOR_CARD_BORDER));
        card.setPosition(0, 0, 0);
        this.winCard = card;

        this.winTitle = createLabel(card, '过关！', 54, hexColor(COLOR_TEXT), { bold: true });
        this.winTitle.node.setPosition(0, 240, 0);

        this.winStars = [];
        for (let i = 0; i < 3; i++) {
            const star = createLabel(card, '★', 76, hexColor(COLOR_STAR_OFF), { bold: true });
            star.node.setPosition(-110 + i * 110, 140, 0);
            this.winStars.push(star);
        }

        this.winDetail = createLabel(card, '', 28, hexColor(COLOR_TEXT));
        this.winDetail.node.setPosition(0, 34, 0);

        this.winRecord = createLabel(card, '', 24, hexColor(COLOR_STAR_ON));
        this.winRecord.node.setPosition(0, -14, 0);

        const next = new ButtonView(card, '再来一局', 460, 96, { fill: COLOR_PRIMARY, fontSize: 32 });
        next.onClick(() => this.callbacks?.onNextRound());
        next.node.setPosition(0, -130, 0);

        const home = new ButtonView(card, '返回选择', 460, 96, { fill: COLOR_BLOCK, fontSize: 32 });
        home.onClick(() => this.callbacks?.onBackToMenu());
        home.node.setPosition(0, -246, 0);
    }

    private buildFailPanel(): void {
        const dim = createNode('Dim', this.failLayer, 0, 0);
        const dimG = dim.addComponent(Graphics);
        dimG.fillColor = new Color(0, 0, 0, 170);
        dimG.rect(-2000, -2000, 4000, 4000);
        dimG.fill();

        const card = createPanel(this.failLayer, 580, 520, 32, hexColor('#312723'), hexColor(COLOR_CARD_BORDER));
        card.setPosition(0, 0, 0);
        this.failCard = card;

        const title = createLabel(card, '步数用尽', 48, hexColor(COLOR_DANGER), { bold: true });
        title.node.setPosition(0, 180, 0);

        this.failDetail = createLabel(card, '', 26, hexColor(COLOR_TEXT_DIM));
        this.failDetail.node.setPosition(0, 76, 0);

        const retry = new ButtonView(card, '再试一次', 460, 96, { fill: COLOR_PRIMARY, fontSize: 32 });
        retry.onClick(() => this.callbacks?.onRetry());
        retry.node.setPosition(0, -50, 0);

        const home = new ButtonView(card, '返回选择', 460, 96, { fill: COLOR_BLOCK, fontSize: 32 });
        home.onClick(() => this.callbacks?.onBackToMenu());
        home.node.setPosition(0, -166, 0);
    }
}
